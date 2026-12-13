import { aiService } from './aiService';
import { storage } from './storageService';
import { voiceBiometrics } from './voiceBiometricsService';
import {
  InventoryItem,
  Shop,
  UnifiedDraftBill,
  UnifiedDraftItem,
  UnifiedOrderingMode,
} from '../types';

export interface UnifiedProcessResult {
  draft: UnifiedDraftBill;
  replyEn: string;
  replyTe: string;
  replyHi: string;
  ttsText: string;
  langCode: 'en-IN' | 'te-IN' | 'hi-IN';
  detectedShop?: Shop | null;
  ambiguousShops?: Shop[];
  actionHint?:
    | 'shop_selected'
    | 'ask_shop'
    | 'items_updated'
    | 'awaiting_confirmation'
    | 'confirmed'
    | 'cancelled'
    | 'qa_response'
    | 'track_order'
    | 'khata_pdf'
    | 'clarification_needed';
  orderToTrackId?: string;
}

const KNOWN_BRANDS = [
  'India Gate',
  'Freedom',
  'Fortune',
  'Tata',
  'Heritage',
  'Amul',
  'Red Label',
  'Brooke Bond',
  'Lifebuoy',
  'Lux',
  'Dove',
  'Britannia',
  'Parle',
  'Surf Excel',
  'Ariel',
  'Philips',
  'Aashirvaad',
  'Daawat',
  'Saffola',
];

function extractBrand(productName: string): string | undefined {
  const lower = productName.toLowerCase();
  return KNOWN_BRANDS.find((b) => lower.includes(b.toLowerCase()));
}

function recalcDraft(draft: UnifiedDraftBill, shops: Shop[]): UnifiedDraftBill {
  const shop = shops.find((s) => s.id === draft.shopId) || shops[0];
  const subtotal = draft.items.reduce((sum, it) => sum + it.totalPrice, 0);
  const effectiveOrderType: 'delivery' | 'pickup' =
    draft.mode === 'mode_a'
      ? 'pickup'
      : draft.orderType === 'delivery' && shop?.isDeliveryAvailable
      ? 'delivery'
      : 'pickup';

  const deliveryFee =
    effectiveOrderType === 'delivery' && draft.items.length > 0 && subtotal > 0
      ? shop?.deliveryMinOrder && subtotal >= shop.deliveryMinOrder
        ? 0
        : shop?.deliveryFee || 0
      : 0;

  const discount = Math.min(subtotal, Math.max(0, draft.discount || 0));
  const taxableBase = Math.max(0, subtotal - discount);
  const tax = Math.round(taxableBase * 0); // Kirana essentials configured at 0% default GST unless configured
  const total = Math.max(0, taxableBase + tax + deliveryFee);

  return {
    ...draft,
    orderType: effectiveOrderType,
    subtotal,
    discount,
    tax,
    deliveryFee,
    total,
  };
}

class UnifiedVoiceEngine {
  public createEmptyDraft(
    shop: Shop,
    mode: UnifiedOrderingMode,
    customerAddress: string = 'Flat 302, Sai Residency, Lingampally'
  ): UnifiedDraftBill {
    return {
      draftId: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      shopId: shop.id,
      shopName: shop.name,
      mode,
      items: [],
      missingItems: [],
      subtotal: 0,
      discount: 0,
      tax: 0,
      deliveryFee: 0,
      total: 0,
      orderType: mode === 'mode_a' ? 'pickup' : shop.isDeliveryAvailable ? 'delivery' : 'pickup',
      customerName: 'Akhil Kumar',
      customerPhone: '+91 98765 43210',
      deliveryAddress: customerAddress,
      deliveryInstructions: '',
      paymentMethod: mode === 'mode_a' ? 'cash' : 'cash',
      status: 'draft',
    };
  }

  /**
   * Resolves a particular shop strictly from existing database shops.
   * Never guesses blindly when multiple stores match weakly.
   */
  public resolveShopFromText(text: string): {
    exactShop: Shop | null;
    ambiguousShops: Shop[];
  } {
    const lower = text.toLowerCase();
    const shops = storage.getShops();
    const stopTokens = new Set(['sri', 'and', 'the', 'store', 'stores', 'general', 'kirana', 'super', 'market', 'provisions', 'shop']);

    const exactPhrase = shops.find((s) => lower.includes(s.name.toLowerCase()));
    if (exactPhrase) {
      return { exactShop: exactPhrase, ambiguousShops: [] };
    }

    const scored = shops
      .map((s) => {
        const tokens = s.name
          .toLowerCase()
          .split(/[\s,&-]+/)
          .filter((t) => t.length >= 3 && !stopTokens.has(t));
        const locTokens = s.locality
          .toLowerCase()
          .split(/[\s,()-]+/)
          .filter((t) => t.length >= 4);

        let score = 0;
        for (const t of tokens) {
          if (lower.includes(t)) score += 3;
        }
        for (const lt of locTokens) {
          if (lower.includes(lt)) score += 2;
        }
        return { shop: s, score };
      })
      .filter((x) => x.score >= 3)
      .sort((a, b) => b.score - a.score);

    if (scored.length === 0) {
      // Check if user only typed generic "sri" or "lakshmi" etc.
      if (lower.includes('lakshmi') || lower.includes('sri ')) {
        const partialMatches = shops.filter(
          (s) =>
            (lower.includes('lakshmi') && s.name.toLowerCase().includes('lakshmi')) ||
            (lower.includes('balaji') && s.name.toLowerCase().includes('balaji'))
        );
        if (partialMatches.length === 1) {
          return { exactShop: partialMatches[0], ambiguousShops: [] };
        }
        if (partialMatches.length > 1) {
          return { exactShop: null, ambiguousShops: partialMatches };
        }
      }
      return { exactShop: null, ambiguousShops: [] };
    }

    if (scored.length > 1 && scored[0].score === scored[1].score) {
      return {
        exactShop: null,
        ambiguousShops: scored.filter((s) => s.score === scored[0].score).map((s) => s.shop),
      };
    }

    return { exactShop: scored[0].shop, ambiguousShops: [] };
  }

  /**
   * Speaker Diarization for Mode A live conversation.
   * Uses enrolled shopkeeper biometrics when available + dialogue clues.
   * Never assumes first speaker is always shopkeeper.
   */
  public classifySpeakerRole(
    text: string,
    shopId: string
  ): {
    speaker: 'Shopkeeper' | 'Customer' | 'Other';
    confidence: number;
  } {
    const lower = text.toLowerCase();
    const bio = voiceBiometrics.verifyLiveSpeaker(shopId);

    const shopkeeperCues = [
      'anything else',
      'hello sir',
      'hello madam',
      'what do you need',
      'what would you like',
      'rupees',
      'total is',
      'each is',
      'discount',
      'em kavali',
      'inkem',
      'kya chahiye',
      'aur kya',
      'bill is',
    ];
    const customerCues = [
      'i need',
      'give me',
      'i want',
      'please prepare',
      "that's fine",
      'actually make it',
      'instead',
      'remove',
      'how much',
      'kavali',
      'chahiye',
      'de do',
      'ivvandi',
      'confirm',
    ];

    const skHits = shopkeeperCues.filter((c) => lower.includes(c)).length;
    const cuHits = customerCues.filter((c) => lower.includes(c)).length;

    // Also match spoken price pattern like "rice is 120" -> typical shopkeeper quote
    const isQuotingPrice =
      /\b(?:is|rupees|rs\.?|₹)\s*\d+/i.test(lower) || /\d+\s*(?:rupees|rs)\b/i.test(lower);

    if (skHits > cuHits || isQuotingPrice) {
      return {
        speaker: 'Shopkeeper',
        confidence: bio.isEnrolled ? Math.max(bio.confidenceScore, 78) : 76,
      };
    }

    if (bio.isEnrolled && bio.speakerCategory === 'shopkeeper' && bio.confidenceScore >= 76 && cuHits === 0) {
      return { speaker: 'Shopkeeper', confidence: bio.confidenceScore };
    }

    if (cuHits > 0) {
      return { speaker: 'Customer', confidence: bio.isEnrolled && bio.speakerCategory === 'bystander_or_customer' ? 84 : 74 };
    }

    if (bio.isEnrolled && bio.speakerCategory === 'bystander_or_customer') {
      return { speaker: 'Customer', confidence: bio.confidenceScore };
    }

    return { speaker: 'Other', confidence: 55 };
  }

  /**
   * Finds matching product strictly inside a specific shop's real inventory.
   */
  private findCatalogMatch(inventory: InventoryItem[], canonicalOrRaw: string): InventoryItem | undefined {
    const q = canonicalOrRaw.toLowerCase().trim();
    const tokens = q.split(/\s+/).filter((t) => t.length >= 3);

    // 1. Direct aiService matcher
    const direct = inventory.find((inv) => aiService.isProductMatching(inv, canonicalOrRaw));
    if (direct) return direct;

    // 2. Fallback token overlap in THAT shop's catalog only
    return inventory.find((inv) => {
      const name = inv.productName.toLowerCase();
      return tokens.some((t) => name.includes(t));
    });
  }

  /**
   * Core Unified Voice + Text Engine for both Mode A & Mode B.
   */
  public processUnifiedInput(params: {
    text: string;
    draft: UnifiedDraftBill;
    language: 'en' | 'te' | 'hi';
    selectedShopExplicitly: boolean;
  }): UnifiedProcessResult {
    const { text, language, selectedShopExplicitly } = params;
    const shops = storage.getShops();
    let draft: UnifiedDraftBill = {
      ...params.draft,
      items: params.draft.items.map((i) => ({ ...i })),
      missingItems: [...params.draft.missingItems],
    };

    const raw = text.trim();
    const lower = raw.toLowerCase();

    const hasTe =
      /[\u0C00-\u0C7F]/.test(raw) ||
      ['kavali', 'paalu', 'biyyam', 'sabbulu', 'oka', 'rendu', 'mudu', 'teeseyi', 'pettu'].some((w) =>
        lower.includes(w)
      );
    const hasHi =
      /[\u0900-\u097F]/.test(raw) ||
      ['chahiye', 'doodh', 'cheeni', 'chawal', 'tel', 'sabun', 'hata do', 'kardo', 'kitna'].some((w) =>
        lower.includes(w)
      );

    const langCode: 'en-IN' | 'te-IN' | 'hi-IN' = hasTe
      ? 'te-IN'
      : hasHi
      ? 'hi-IN'
      : language === 'te'
      ? 'te-IN'
      : language === 'hi'
      ? 'hi-IN'
      : 'en-IN';

    // 1. Check if user named a specific shop (strictly isolated, never mixes stores)
    const shopMatch = this.resolveShopFromText(raw);
    if (shopMatch.ambiguousShops.length > 1) {
      const names = shopMatch.ambiguousShops.map((s) => s.name).join(', ');
      return {
        draft,
        ambiguousShops: shopMatch.ambiguousShops,
        actionHint: 'ask_shop',
        langCode,
        replyEn: `Multiple stores match your request (${names}). Please tap the exact shop you want to order from.`,
        replyTe: `మీరు చెప్పిన పేరుతో ఒకటి కంటే ఎక్కువ షాపులు ఉన్నాయి (${names}). దయచేసి సరైన షాపును ఎంచుకోండి.`,
        replyHi: `इस नाम से एक से अधिक दुकानें मिली हैं (${names})। कृपया सही दुकान चुनें।`,
        ttsText: `Multiple shops match. Please select the exact shop from the list.`,
      };
    }

    let shopJustChanged = false;
    if (shopMatch.exactShop && shopMatch.exactShop.id !== draft.shopId) {
      // Switch draft cleanly to the explicitly requested shop and re-price existing items ONLY against that shop's real catalog
      const newShop = shopMatch.exactShop;
      const newInventory = storage.getInventory(newShop.id);
      const repriced: UnifiedDraftItem[] = [];
      const newMissing: string[] = [];

      for (const item of draft.items) {
        const match = this.findCatalogMatch(newInventory, item.productName);
        if (match && match.quantity > 0) {
          const qty = Math.min(item.quantity, match.quantity);
          repriced.push({
            productId: match.id,
            productName: match.productName,
            brand: extractBrand(match.productName),
            quantity: qty,
            unit: match.unit,
            unitPrice: match.price,
            totalPrice: match.price * qty,
            availableStock: match.quantity,
            isAvailable: true,
          });
        } else {
          newMissing.push(item.productName);
        }
      }

      draft = {
        ...draft,
        shopId: newShop.id,
        shopName: newShop.name,
        items: repriced,
        missingItems: newMissing,
      };
      shopJustChanged = true;
    }

    const activeShop = shops.find((s) => s.id === draft.shopId) || shops[0];
    const shopInventory = storage.getInventory(activeShop.id);

    // 2. Delivery / Pickup preference spoken cues in Mode B
    if (draft.mode === 'mode_b') {
      if (lower.includes('pickup') || lower.includes('store pickup') || lower.includes('pick up')) {
        draft.orderType = 'pickup';
      } else if (lower.includes('home delivery') || lower.includes('deliver')) {
        if (activeShop.isDeliveryAvailable) {
          draft.orderType = 'delivery';
        } else {
          draft.orderType = 'pickup';
          const noDel = `${activeShop.name} currently offers Store Pickup only (home delivery is not enabled for this store). Switched to Store Pickup at ${activeShop.address}.`;
          return {
            draft: recalcDraft(draft, shops),
            actionHint: 'clarification_needed',
            langCode,
            replyEn: noDel,
            replyTe: `${activeShop.name} లో ప్రస్తుతం హోమ్ డెలివరీ అందుబాటులో లేదు, కేవలం స్టోర్ పికప్ మాత్రమే ఉంది.`,
            replyHi: `${activeShop.name} में अभी होम डिलीवरी उपलब्ध नहीं है, केवल स्टोर पिकअप उपलब्ध है।`,
            ttsText: noDel,
          };
        }
      }
    }

    // 3. Explicit Cancel Draft
    if (
      lower === 'cancel' ||
      lower.includes('cancel order') ||
      lower.includes('cancel bill') ||
      lower.includes('clear order') ||
      lower.includes('రద్దు') ||
      lower.includes('रद्द')
    ) {
      const cleared = this.createEmptyDraft(activeShop, draft.mode, draft.deliveryAddress);
      cleared.status = 'cancelled';
      return {
        draft: cleared,
        actionHint: 'cancelled',
        langCode,
        replyEn: 'Order draft cancelled. Let me know anytime if you need anything else.',
        replyTe: 'ఆర్డర్ డ్రాఫ్ట్ రద్దు చేయబడింది. మళ్లీ ఆర్డర్ చేయాలంటే చెప్పండి.',
        replyHi: 'ऑर्डर ड्राफ्ट रद्द कर दिया गया है। कुछ और चाहिए तो बताएं।',
        ttsText: 'Order cancelled.',
      };
    }

    // 4. Mode A: Spoken Discount Extraction (e.g. "10% discount" or "20 rupees discount")
    const pctDisc = lower.match(/(\d+)\s*%\s*(?:discount|off|chhoot)/i);
    const flatDisc = lower.match(/(?:rs\.?|₹|discount|off)\s*(\d+)/i);
    if (draft.mode === 'mode_a' && (pctDisc || (lower.includes('discount') && flatDisc))) {
      const sub = draft.items.reduce((s, i) => s + i.totalPrice, 0);
      if (pctDisc) {
        draft.discount = Math.round((sub * parseInt(pctDisc[1], 10)) / 100);
      } else if (flatDisc) {
        draft.discount = parseInt(flatDisc[1], 10);
      }
      const next = recalcDraft(draft, shops);
      return {
        draft: next,
        actionHint: 'items_updated',
        langCode,
        replyEn: `Applied ₹${next.discount} discount. Updated payable total: ₹${next.total}.`,
        replyTe: `₹${next.discount} డిస్కౌంట్ వర్తించబడింది. మొత్తం బిల్లు: ₹${next.total}.`,
        replyHi: `₹${next.discount} की छूट लागू की गई। नया कुल बिल: ₹${next.total}।`,
        ttsText: `Applied discount of ${next.discount} rupees. Total is ${next.total} rupees.`,
      };
    }

    // 5. Explicit Confirmation Intent ("yes, that's fine. prepare my order" / "confirm order")
    const isConfirmSpeech =
      lower.includes('confirm order') ||
      lower.includes('confirm bill') ||
      lower.includes('place order') ||
      lower.includes('place my order') ||
      lower.includes('prepare my order') ||
      lower.includes("that's fine") ||
      lower.includes('order pettu') ||
      lower.includes('bhej do') ||
      lower.includes('ఖాయం') ||
      lower.includes('ఆర్డర్ పెట్టు') ||
      lower.includes('ऑर्डर लगाओ') ||
      lower === 'confirm' ||
      lower === 'yes confirm';

    if (isConfirmSpeech && draft.items.length > 0) {
      draft.status = 'awaiting_customer_confirmation';
      const next = recalcDraft(draft, shops);
      return {
        draft: next,
        actionHint: 'awaiting_confirmation',
        langCode,
        replyEn:
          draft.mode === 'mode_a'
            ? `Draft bill ready for ₹${next.total}. Please tap "Confirm Order" after customer reviews the summary to finalize the invoice and save the sale.`
            : `Order summary ready for ${activeShop.name} (Total: ₹${next.total}). Please tap "Confirm & Send Order" below to submit your request.`,
        replyTe:
          draft.mode === 'mode_a'
            ? `₹${next.total} డ్రాఫ్ట్ బిల్లు సిద్ధంగా ఉంది. కస్టమర్ నిర్ధారించిన తర్వాత "Confirm Order" బటన్ నొక్కండి.`
            : `${activeShop.name} కోసం ₹${next.total} ఆర్డర్ సిద్ధంగా ఉంది. పంపడానికి "Confirm Order" నొక్కండి.`,
        replyHi:
          draft.mode === 'mode_a'
            ? `₹${next.total} का ड्राफ्ट बिल तैयार है। ग्राहक की पुष्टि के बाद "Confirm Order" दबाएं।`
            : `${activeShop.name} के लिए ₹${next.total} का ऑर्डर तैयार है। भेजने के लिए "Confirm Order" दबाएं।`,
        ttsText: `Draft total is ${next.total} rupees. Please confirm on screen to finalize.`,
      };
    }

    // 6. Item Removal ("remove oil", "delete rice", "hata do", "teeseyi")
    const isRemoval =
      lower.includes('remove ') ||
      lower.includes('delete ') ||
      lower.includes('without ') ||
      lower.includes('teeseyi') ||
      lower.includes('hata do') ||
      lower.includes('తీసేయి') ||
      lower.includes('हटा दो');

    if (isRemoval) {
      const reqs = aiService.parseCustomerRequest(raw);
      const beforeCount = draft.items.length;
      draft.items = draft.items.filter((existing) => {
        const exLower = existing.productName.toLowerCase();
        const matchesParsed = reqs.some(
          (r) =>
            exLower.includes(r.canonicalName.toLowerCase()) ||
            lower.includes(r.canonicalName.toLowerCase())
        );
        const tokenMatch = exLower
          .split(/[\s()-]+/)
          .some((tok) => tok.length >= 4 && lower.includes(tok));
        return !(matchesParsed || tokenMatch);
      });

      if (draft.items.length < beforeCount) {
        const next = recalcDraft(draft, shops);
        return {
          draft: next,
          actionHint: 'items_updated',
          langCode,
          replyEn: `Removed item(s) from your list. Updated total at ${activeShop.name}: ₹${next.total}.`,
          replyTe: `మీరు చెప్పిన సరుకు జాబితా నుండి తొలగించబడింది. కొత్త మొత్తం: ₹${next.total}.`,
          replyHi: `सामान लिस्ट से हटा दिया गया है। नया कुल: ₹${next.total}।`,
          ttsText: `Updated your order. New total is ${next.total} rupees.`,
        };
      }
    }

    // 7. Correction / Quantity Update ("actually make it 3 kg", "change rice to 3", "make it 2")
    const isCorrection =
      lower.includes('actually') ||
      lower.includes('make it') ||
      lower.includes('change ') ||
      lower.includes('instead') ||
      lower.includes('update ') ||
      lower.includes('badle');

    // 8. Check order status or Khata PDF intents in Mode B
    if (
      (lower.includes('where is my order') ||
        lower.includes('order status') ||
        lower.includes('track order') ||
        lower.includes('నా ఆర్డర్')) &&
      draft.items.length === 0
    ) {
      const orders = storage.getOrders();
      const latest = orders[0];
      if (latest) {
        return {
          draft,
          actionHint: 'track_order',
          orderToTrackId: latest.id,
          langCode,
          replyEn: `Your latest order #${latest.orderNumber} from ${latest.shopName} is currently "${latest.status.replace(
            /_/g,
            ' '
          )}" (${latest.estimatedTime}).`,
          replyTe: `మీ తాజా ఆర్డర్ #${latest.orderNumber} (${latest.shopName}) ప్రస్తుతం "${latest.status.replace(
            /_/g,
            ' '
          )}" స్థితిలో ఉంది.`,
          replyHi: `आपका ताज़ा ऑर्डर #${latest.orderNumber} (${latest.shopName}) अभी "${latest.status.replace(
            /_/g,
            ' '
          )}" स्थिति में है।`,
          ttsText: `Your latest order ${latest.orderNumber} is ${latest.status.replace(/_/g, ' ')}.`,
        };
      }
    }

    if (lower.includes('khata') && (lower.includes('pdf') || lower.includes('statement') || lower.includes('balance'))) {
      return {
        draft,
        actionHint: 'khata_pdf',
        langCode,
        replyEn: 'Preparing your Khata balance & statement PDF.',
        replyTe: 'మీ ఖాతా స్టేట్‌మెంట్ PDF సిద్ధం చేస్తున్నాను.',
        replyHi: 'आपका खाता स्टेटमेंट PDF तैयार कर रहे हैं।',
        ttsText: 'Preparing your Khata statement PDF.',
      };
    }

    // 9. Extract products & quantities (strictly from activeShop's real catalog!)
    const parsedRequests = aiService.parseCustomerRequest(raw);

    // Handle "Actually make it 3 kg" when user didn't repeat the product name -> update the LAST added item!
    if (isCorrection && parsedRequests.length === 0 && draft.items.length > 0) {
      const qtyMatch = lower.match(/\b(\d+(?:\.\d+)?)\b/);
      if (qtyMatch) {
        const newQty = Math.max(1, Math.round(parseFloat(qtyMatch[1])));
        const lastIdx = draft.items.length - 1;
        const targetItem = draft.items[lastIdx];
        if (targetItem.availableStock > 0 && newQty > targetItem.availableStock) {
          return {
            draft,
            actionHint: 'clarification_needed',
            langCode,
            replyEn: `Only ${targetItem.availableStock} ${targetItem.unit} of ${targetItem.productName} is currently in stock at ${activeShop.name}.`,
            replyTe: `${activeShop.name} లో ప్రస్తుతం ${targetItem.productName} కేవలం ${targetItem.availableStock} మాత్రమే నిల్వ ఉంది.`,
            replyHi: `${activeShop.name} में ${targetItem.productName} केवल ${targetItem.availableStock} ही उपलब्ध है।`,
            ttsText: `Only ${targetItem.availableStock} available in stock.`,
          };
        }
        draft.items[lastIdx] = {
          ...targetItem,
          quantity: newQty,
          totalPrice: targetItem.unitPrice * newQty,
        };
        const next = recalcDraft(draft, shops);
        return {
          draft: next,
          actionHint: 'items_updated',
          langCode,
          replyEn: `Updated ${targetItem.productName} to ${newQty} ${targetItem.unit}. New total: ₹${next.total}.`,
          replyTe: `${targetItem.productName} పరిమాణాన్ని ${newQty} కు మార్చాను. మొత్తం: ₹${next.total}.`,
          replyHi: `${targetItem.productName} की मात्रा ${newQty} कर दी गई है। कुल राशि: ₹${next.total}।`,
          ttsText: `Updated ${targetItem.productName} to ${newQty}. New total is ${next.total} rupees.`,
        };
      }
    }

    // Handle Mode A shopkeeper quoting price aloud: e.g. "Rice is ₹120, oil is ₹280"
    if (draft.mode === 'mode_a' && /\b(?:is|rupees|rs\.?|₹)\s*\d+/i.test(lower)) {
      const clauses = raw.split(/,|and/i);
      let priceUpdated = false;
      for (const clause of clauses) {
        const numMatch = clause.match(/(?:is|₹|rs\.?)\s*(\d+)/i);
        if (!numMatch) continue;
        const quotedTotal = parseInt(numMatch[1], 10);
        if (quotedTotal <= 0) continue;

        const matchItem = draft.items.find((it) => {
          const words = it.productName.toLowerCase().split(/[\s()-]+/).filter((w) => w.length >= 3);
          return words.some((w) => clause.toLowerCase().includes(w));
        });

        if (matchItem) {
          // Verify quoted price: update unitPrice proportionally if shopkeeper explicitly quoted bill price
          matchItem.unitPrice = Math.round(quotedTotal / Math.max(1, matchItem.quantity));
          matchItem.totalPrice = quotedTotal;
          priceUpdated = true;
        }
      }
      if (priceUpdated) {
        const next = recalcDraft(draft, shops);
        return {
          draft: next,
          actionHint: 'items_updated',
          langCode,
          replyEn: `Updated draft bill rates from shopkeeper quote. Draft subtotal: ₹${next.subtotal}. Ask customer to confirm when ready.`,
          replyTe: `దుకాణదారుడు చెప్పిన ధరలతో డ్రాఫ్ట్ బిల్లు అప్‌డేట్ అయ్యింది. మొత్తం: ₹${next.total}.`,
          replyHi: `दुकानदार के बताए दाम से ड्राफ्ट बिल अपडेट हो गया है। कुल राशि: ₹${next.total}।`,
          ttsText: `Updated bill prices. Draft total is ${next.total} rupees.`,
        };
      }
    }

    if (parsedRequests.length > 0) {
      // Price inquiry only ("how much is", "price of", "entha", "kitna") when NOT adding to order
      const isPriceCheckOnly =
        (lower.includes('how much') ||
          lower.includes('price') ||
          lower.includes('rate') ||
          lower.includes('entha') ||
          lower.includes('kitna') ||
          lower.includes('do you have')) &&
        !lower.includes('need') &&
        !lower.includes('want') &&
        !lower.includes('give') &&
        !lower.includes('order') &&
        !lower.includes('add') &&
        !lower.includes('kavali') &&
        !lower.includes('chahiye');

      if (isPriceCheckOnly) {
        const lines: string[] = [];
        for (const req of parsedRequests) {
          const m = this.findCatalogMatch(shopInventory, req.canonicalName);
          if (m) {
            lines.push(`${m.productName}: ₹${m.price}/${m.unit} (${m.quantity} in stock)`);
          } else {
            lines.push(`${req.canonicalName}: Not available at ${activeShop.name}`);
          }
        }
        const summary = lines.join(' • ');
        return {
          draft,
          actionHint: 'qa_response',
          langCode,
          replyEn: `At ${activeShop.name}: ${summary}`,
          replyTe: `${activeShop.name} లో ధరలు: ${summary}`,
          replyHi: `${activeShop.name} में दाम: ${summary}`,
          ttsText: `At ${activeShop.name}: ${summary}`,
        };
      }

      // Add or update items in-place without duplicates!
      const addedOrUpdated: string[] = [];
      const missingNow: string[] = [];
      const lowStockWarnings: string[] = [];

      for (const req of parsedRequests) {
        const match = this.findCatalogMatch(shopInventory, req.canonicalName);
        if (!match) {
          missingNow.push(req.canonicalName);
          continue;
        }
        if (match.quantity <= 0) {
          missingNow.push(`${match.productName} (Out of stock)`);
          continue;
        }

        const existingIndex = draft.items.findIndex(
          (it) =>
            it.productId === match.id ||
            it.productName.toLowerCase() === match.productName.toLowerCase()
        );

        let finalQty = req.quantity;
        if (existingIndex >= 0 && !isCorrection && !lower.includes('replace')) {
          finalQty = draft.items[existingIndex].quantity + req.quantity;
        }

        if (finalQty > match.quantity) {
          lowStockWarnings.push(
            `${match.productName}: requested ${finalQty}, only ${match.quantity} available`
          );
          finalQty = match.quantity;
        }

        const draftItem: UnifiedDraftItem = {
          productId: match.id,
          productName: match.productName,
          brand: extractBrand(match.productName),
          quantity: finalQty,
          unit: match.unit || req.unit || 'unit',
          unitPrice: match.price,
          totalPrice: match.price * finalQty,
          availableStock: match.quantity,
          isAvailable: true,
        };

        if (existingIndex >= 0) {
          draft.items[existingIndex] = draftItem;
        } else {
          draft.items.push(draftItem);
        }
        addedOrUpdated.push(`${finalQty} × ${match.productName} (₹${draftItem.totalPrice})`);
      }

      draft.missingItems = missingNow;
      const next = recalcDraft(draft, shops);

      const parts: string[] = [];
      if (addedOrUpdated.length > 0) {
        parts.push(
          `${activeShop.name} (${selectedShopExplicitly || shopJustChanged ? 'Selected Store' : 'Active Store'}): ${addedOrUpdated.join(', ')}. Total: ₹${next.total}.`
        );
      }
      if (missingNow.length > 0) {
        parts.push(`Not available at ${activeShop.name}: ${missingNow.join(', ')}.`);
      }
      if (lowStockWarnings.length > 0) {
        parts.push(`Stock adjusted: ${lowStockWarnings.join('; ')}.`);
      }

      const fullEn =
        parts.join(' ') +
        (next.items.length > 0 ? ' Review the draft summary below and tap Confirm Order when ready.' : '');

      return {
        draft: next,
        detectedShop: shopJustChanged ? activeShop : null,
        actionHint: next.items.length > 0 ? 'items_updated' : 'clarification_needed',
        langCode,
        replyEn: fullEn,
        replyTe:
          addedOrUpdated.length > 0
            ? `${activeShop.name} లో అందుబాటులో ఉన్నాయి: ${addedOrUpdated.join(', ')}. మొత్తం ₹${next.total}. ${
                missingNow.length > 0 ? `లభ్యం లేనివి: ${missingNow.join(', ')}. ` : ''
              }క్రింద సారాంశాన్ని చూసి Confirm చేయండి.`
            : `${activeShop.name} లో ఈ సరుకులు అందుబాటులో లేవు: ${missingNow.join(', ')}.`,
        replyHi:
          addedOrUpdated.length > 0
            ? `${activeShop.name} में उपलब्ध सामान: ${addedOrUpdated.join(', ')}। कुल ₹${next.total}। ${
                missingNow.length > 0 ? `उपलब्ध नहीं: ${missingNow.join(', ')}। ` : ''
              }नीचे देखकर Confirm करें।`
            : `${activeShop.name} में यह सामान उपलब्ध नहीं है: ${missingNow.join(', ')}।`,
        ttsText: fullEn,
      };
    }

    // 10. Shop selection confirmation without products yet
    if (shopJustChanged) {
      const next = recalcDraft(draft, shops);
      return {
        draft: next,
        detectedShop: activeShop,
        actionHint: 'shop_selected',
        langCode,
        replyEn: `Welcome! ${activeShop.name} (${activeShop.locality}) is selected. What would you like to order?`,
        replyTe: `స్వాగతం! ${activeShop.name} ఎంచుకోబడింది. మీకు ఏ సరుకులు కావాలో చెప్పండి లేదా టైప్ చేయండి?`,
        replyHi: `स्वागत है! ${activeShop.name} चुन लिया गया है। आपको क्या सामान ऑर्डर करना है?`,
        ttsText: `${activeShop.name} is selected. What would you like to order?`,
      };
    }

    // 11. General 24/7 AI Receptionist Q&A fallback using existing database answers
    const qa = aiService.answerCustomerQuestion(raw);
    return {
      draft,
      actionHint: 'qa_response',
      langCode,
      replyEn: qa.answer,
      replyTe: qa.answer,
      replyHi: qa.answer,
      ttsText: qa.answer,
    };
  }
}

export const unifiedVoiceEngine = new UnifiedVoiceEngine();
