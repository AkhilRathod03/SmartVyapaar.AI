import { aiService } from './aiService';
import { BillingTurnAIResult } from './conversationalBillingService';
import { storage } from './storageService';
import { voiceBiometrics } from './voiceBiometricsService';
import {
  InventoryItem,
  ParsedProductRequest,
  Shop,
  ShopSearchResult,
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
    | 'place_home_order_now'
    | 'direct_book_with_qr'
    | 'partial_spot_payment'
    | 'confirmed'
    | 'cancelled'
    | 'qa_response'
    | 'track_order'
    | 'khata_pdf'
    | 'clarification_needed';
  spokenPaidAmount?: number;
  cashTendered?: number;
  paymentMethodHint?: 'cash' | 'upi';
  finalizeWithKhataQr?: boolean;
  availableShopResults?: ShopSearchResult[];
  requestedProducts?: ParsedProductRequest[];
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
    const defaultCustomer = storage.getCustomers()[0];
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
      customerId: defaultCustomer?.id || 'cust-1',
      customerName: defaultCustomer?.name || 'Akhil Kumar',
      customerPhone: defaultCustomer?.phone || '+91 98765 43210',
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
  private findCatalogMatch(
    inventory: InventoryItem[],
    canonicalOrRaw: string,
    preferredUnit?: string
  ): InventoryItem | undefined {
    const q = canonicalOrRaw.toLowerCase().trim();
    const tokens = q.split(/\s+/).filter((t) => t.length >= 3);

    // 1. Direct aiService matcher (prefer matching unit like 1kg retail over 25kg bags)
    const directMatches = inventory.filter((inv) => aiService.isProductMatching(inv, canonicalOrRaw));
    if (directMatches.length > 0) {
      if (preferredUnit) {
        const unitMatched =
          directMatches.find(
            (inv) => inv.quantity > 0 && inv.unit.toLowerCase() === preferredUnit.toLowerCase()
          ) || directMatches.find((inv) => inv.unit.toLowerCase() === preferredUnit.toLowerCase());
        if (unitMatched) return unitMatched;
      }
      return (
        directMatches.find((inv) => inv.quantity > 0 && inv.unit.toLowerCase() !== 'bag') ||
        directMatches.find((inv) => inv.quantity > 0) ||
        directMatches[0]
      );
    }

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

    // 0. Identify particular customer mentioned in live conversation (e.g. "for Ramesh", "Ramesh khata", "Lakshmi")
    const allCustomers = storage.getCustomers();
    let matchedCustomerNameOnly: string | null = null;
    for (const c of allCustomers) {
      const firstName = c.name.toLowerCase().split(/\s+/)[0];
      const fullLower = c.name.toLowerCase();
      if (
        lower.includes(fullLower) ||
        (firstName.length >= 4 && new RegExp(`\\b${firstName}\\b`, 'i').test(lower))
      ) {
        draft.customerId = c.id;
        draft.customerName = c.name;
        draft.customerPhone = c.phone;
        matchedCustomerNameOnly = c.name;
        break;
      }
    }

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

    // 1. Check if user is asking which shops have items available right now (24/7 availability lookup)
    const shopMatch = this.resolveShopFromText(raw);
    const isShopAvailabilityQuery =
      !shopMatch.exactShop &&
      (/\b(?:which|what|any)\s+(?:shops?|stores?)\b/i.test(lower) ||
        (/\b(?:available|availability|in\s+stock)\b/i.test(lower) &&
          /\b(?:right\s+now|currently|nearby|shops?|stores?)\b/i.test(lower)) ||
        /\bwhere\s+(?:can\s+i|to)\s+(?:find|get|buy|order)\b/i.test(lower));

    if (isShopAvailabilityQuery) {
      const qa = aiService.answerCustomerQuestion(raw);
      return {
        draft,
        actionHint: 'qa_response',
        langCode,
        availableShopResults: qa.availableShopResults,
        requestedProducts: qa.requestedProducts,
        replyEn: qa.answer,
        replyTe: qa.answer,
        replyHi: qa.answer,
        ttsText:
          qa.availableShopResults && qa.availableShopResults.length > 0
            ? `${qa.availableShopResults.length} shops have this available right now. Top match is ${qa.availableShopResults[0].shop.name} at ${qa.availableShopResults[0].totalBasketPrice} rupees.`
            : qa.answer,
      };
    }

    // 1b. Check if user named a specific shop (strictly isolated, never mixes stores)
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

    // 3. Explicit Cancel / Clear Cart
    if (
      lower === 'cancel' ||
      lower.includes('cancel order') ||
      lower.includes('cancel bill') ||
      lower.includes('clear order') ||
      lower.includes('clear cart') ||
      lower.includes('empty cart') ||
      lower.includes('remove all items') ||
      lower.includes('రద్దు') ||
      lower.includes('रद्द')
    ) {
      const cleared = this.createEmptyDraft(activeShop, draft.mode, draft.deliveryAddress);
      cleared.status = 'cancelled';
      return {
        draft: cleared,
        actionHint: 'cancelled',
        langCode,
        replyEn: 'Cart cleared. Let me know anytime what you would like to order.',
        replyTe: 'కార్ట్ ఖాళీ చేయబడింది. మళ్లీ ఏం ఆర్డర్ చేయాలో చెప్పండి.',
        replyHi: 'कार्ट खाली कर दिया गया है। बताएं आपको क्या ऑर्डर करना है।',
        ttsText: 'Cart cleared.',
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

    // 4b. Partial Spot Payment, Cash Change & "Add Remaining Amount in My Khata with QR"
    const isPartialOrKhataSpeech =
      draft.items.length > 0 &&
      (lower.includes('remaining') ||
        lower.includes('rest to khata') ||
        lower.includes('rest in khata') ||
        lower.includes('put in khata') ||
        lower.includes('add to khata') ||
        lower.includes('in my khata') ||
        lower.includes('khata lo') ||
        lower.includes('udhaar') ||
        lower.includes('baaki') ||
        lower.includes('cash change') ||
        lower.includes('return change') ||
        /\bpaid\s*(?:rs\.?|₹)?\s*\d+/i.test(lower) ||
        /\bpaying\s*(?:rs\.?|₹)?\s*\d+/i.test(lower) ||
        /\bgave\s*(?:rs\.?|₹)?\s*\d+/i.test(lower) ||
        /\b\d+\s*(?:rupees|rs)?\s*cash\b/i.test(lower));

    if (isPartialOrKhataSpeech) {
      const paidMatch =
        lower.match(/(?:paid|paying|pay|given|gave|scanned|scan|cash|upi|rs\.?|₹)\s*(\d+)/i) ||
        lower.match(/(\d+)\s*(?:rupees|rs|paid|cash|upi)/i);
      const isCashMentioned = lower.includes('cash') || lower.includes('change');
      const wantsKhataWithQr =
        (lower.includes('khata') || lower.includes('remaining')) &&
        (lower.includes('with qr') || lower.includes('qr'));
      const tendered = paidMatch ? Math.max(0, parseInt(paidMatch[1], 10)) : undefined;

      if (tendered !== undefined && tendered > draft.total && isCashMentioned) {
        const cashChange = tendered - draft.total;
        draft.paymentMethod = 'cash';
        draft.status = 'awaiting_customer_confirmation';
        const next = recalcDraft(draft, shops);
        return {
          draft: next,
          actionHint: 'partial_spot_payment',
          spokenPaidAmount: draft.total,
          cashTendered: tendered,
          paymentMethodHint: 'cash',
          langCode,
          replyEn: `Cash received: ₹${tendered} for ₹${next.total} bill. Return cash change: ₹${cashChange}. Ready to confirm QR bill.`,
          replyTe: `₹${next.total} బిల్లుకు ₹${tendered} నగదు వచ్చింది. కస్టమర్‌కు ఇవ్వాల్సిన చిల్లర: ₹${cashChange}.`,
          replyHi: `₹${next.total} बिल के लिए ₹${tendered} नकद प्राप्त हुए। वापस करने का छुट्टा: ₹${cashChange}।`,
          ttsText: `Received ${tendered} rupees cash. Return ${cashChange} rupees change.`,
        };
      }

      const rawPaid =
        tendered !== undefined
          ? Math.min(draft.total, tendered)
          : lower.includes('full khata') || lower.includes('all in khata')
          ? 0
          : undefined;
      const effectivePaid = rawPaid ?? 0;
      const remKhata = Math.max(0, draft.total - effectivePaid);
      draft.paymentMethod = isCashMentioned ? 'cash' : 'upi';
      draft.status = 'awaiting_customer_confirmation';
      const next = recalcDraft(draft, shops);
      return {
        draft: next,
        actionHint: 'partial_spot_payment',
        spokenPaidAmount: rawPaid,
        paymentMethodHint: isCashMentioned ? 'cash' : 'upi',
        finalizeWithKhataQr: wantsKhataWithQr,
        langCode,
        replyEn:
          rawPaid !== undefined
            ? `Recorded ₹${effectivePaid} ${isCashMentioned ? 'cash' : 'QR scan'} payment for ${next.customerName}. Remaining ₹${remKhata} added to ${next.customerName}'s Khata with a unique Khata QR.`
            : `Adding remaining balance to ${next.customerName}'s Khata with a unique Khata QR code.`,
        replyTe:
          rawPaid !== undefined
            ? `${next.customerName}: ₹${effectivePaid} చెల్లింపు, మిగిలిన ₹${remKhata} ఖాతాలోకి ప్రత్యేక QR తో నమోదు.`
            : `${next.customerName} ఖాతాలోకి మిగిలిన బాకీని ప్రత్యేక QR కోడ్‌తో చేరుస్తున్నాము.`,
        replyHi:
          rawPaid !== undefined
            ? `${next.customerName}: ₹${effectivePaid} भुगतान, शेष ₹${remKhata} खाते में यूनिक QR के साथ।`
            : `${next.customerName} के खाते में शेष राशि यूनिक QR कोड के साथ जोड़ी जा रही है।`,
        ttsText:
          rawPaid !== undefined
            ? `Paid ${effectivePaid} rupees. Remaining ${remKhata} rupees going to ${next.customerName} Khata with unique QR.`
            : `Adding remaining balance to ${next.customerName} Khata with unique QR code.`,
      };
    }

    // 5. Explicit Autonomous Order Submission vs Confirmation QR
    const isDirectOrderPlace =
      draft.mode === 'mode_b' &&
      draft.items.length > 0 &&
      (lower.includes('order the items') ||
        lower.includes('order items') ||
        lower.includes('order all') ||
        lower.includes('order now') ||
        lower.includes('place order') ||
        lower.includes('place my order') ||
        lower.includes('send order') ||
        lower.includes('submit order') ||
        lower.includes('confirm order') ||
        lower.includes('order pettu') ||
        lower.includes('bhej do') ||
        lower.includes('ఆర్డర్ పెట్టు') ||
        lower.includes('ऑर्डर लगाओ'));

    if (isDirectOrderPlace) {
      draft.status = 'confirmed';
      const next = recalcDraft(draft, shops);
      return {
        draft: next,
        actionHint: 'place_home_order_now',
        langCode,
        replyEn: `Placing your order for ${next.items.length} item(s) (Total ₹${next.total}) with ${activeShop.name} now...`,
        replyTe: `${activeShop.name} లో ${next.items.length} సరుకుల ఆర్డర్ (₹${next.total}) ఇప్పుడు పంపబడుతోంది...`,
        replyHi: `${activeShop.name} में ${next.items.length} सामान का ऑर्डर (₹${next.total}) अभी भेजा जा रहा है...`,
        ttsText: `Placing your order with ${activeShop.name} for ${next.total} rupees now.`,
      };
    }

    const isConfirmSpeech =
      lower.includes('confirm bill') ||
      lower.includes('accept bill') ||
      lower.includes('make bill') ||
      lower.includes('prepare bill') ||
      lower.includes('prepare my order') ||
      lower.includes("that's fine") ||
      lower.includes('ఖాయం') ||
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
            ? `Draft bill ready for ₹${next.total}. Please confirm payment method or spot QR below.`
            : `Order bill ready for ${activeShop.name} (Total: ₹${next.total}). Scan Spot QR or say "Order the items" to submit.`,
        replyTe:
          draft.mode === 'mode_a'
            ? `₹${next.total} డ్రాఫ్ట్ బిల్లు సిద్ధంగా ఉంది. క్రింద QR లేదా నిర్ధారణ నొక్కండి.`
            : `${activeShop.name} కోసం ₹${next.total} బిల్లు సిద్ధంగా ఉంది. "ఆర్డర్ పెట్టు" అని చెప్పండి.`,
        replyHi:
          draft.mode === 'mode_a'
            ? `₹${next.total} का ड्राफ्ट बिल तैयार है। नीचे पुष्टि करें।`
            : `${activeShop.name} के लिए ₹${next.total} का बिल तैयार है। भेजने के लिए "ऑर्डर लगाओ" बोलें।`,
        ttsText: `Bill total is ${next.total} rupees. Say order the items to place, or scan QR.`,
      };
    }

    // 6. Item Removal / Subtraction ("remove this item from cart", "remove oil from cart", "remove 1 soap", "hata do", "teeseyi")
    const isRemoval =
      lower.includes('remove ') ||
      lower.includes('delete ') ||
      lower.includes('without ') ||
      lower.includes('drop ') ||
      lower.includes('minus ') ||
      lower.includes('reduce ') ||
      lower.includes('no need ') ||
      (lower.includes('cancel ') && !lower.includes('cancel order') && !lower.includes('cancel bill')) ||
      lower.includes('teeseyi') ||
      lower.includes('hata do') ||
      lower.includes('తీసేయి') ||
      lower.includes('हटा दो');

    let removedSummary = '';
    if (isRemoval) {
      const cleanedRemovalRaw = raw
        .replace(/\b(?:from\s+(?:the\s+|my\s+)?cart|from\s+(?:the\s+|my\s+)?basket|from\s+(?:the\s+|my\s+)?order)\b/gi, ' ')
        .trim();
      const removalClause =
        cleanedRemovalRaw.toLowerCase().split(/\band\s+(?:add|give|put|i need|need)\b/i)[0] ||
        cleanedRemovalRaw;
      const reqs = aiService.parseCustomerRequest(removalClause);
      const nextItems: UnifiedDraftItem[] = [];
      const removedNames: string[] = [];

      const isGenericThisOrLast =
        draft.items.length > 0 &&
        reqs.length === 0 &&
        /\b(?:this item|that item|it|last item|the item|this one|last one|this)\b/i.test(removalClause);

      if (isGenericThisOrLast) {
        const lastRemoved = draft.items[draft.items.length - 1];
        draft.items = draft.items.slice(0, -1);
        const next = recalcDraft(draft, shops);
        return {
          draft: next,
          actionHint: 'items_updated',
          langCode,
          replyEn: `Removed ${lastRemoved.productName} from your cart. Updated total: ₹${next.total}.`,
          replyTe: `కార్ట్ నుండి ${lastRemoved.productName} తొలగించబడింది. కొత్త మొత్తం: ₹${next.total}.`,
          replyHi: `कार्ट से ${lastRemoved.productName} हटा दिया गया है। नया कुल: ₹${next.total}।`,
          ttsText: `Removed ${lastRemoved.productName} from cart. Total is ${next.total} rupees.`,
        };
      }

      for (const existing of draft.items) {
        const exLower = existing.productName.toLowerCase();
        const matchedReq = reqs.find(
          (r) =>
            exLower.includes(r.canonicalName.toLowerCase()) ||
            removalClause.toLowerCase().includes(r.canonicalName.toLowerCase())
        );
        const tokenMatch = exLower
          .split(/[\s()-]+/)
          .some((tok) => tok.length >= 4 && removalClause.toLowerCase().includes(tok));

        if (matchedReq || tokenMatch) {
          const hasExplicitMinusQty = /\b(?:\d+|one|two|three|four|five|oka|rendu|ek|do)\b/i.test(removalClause);
          if (hasExplicitMinusQty && matchedReq && matchedReq.quantity > 0 && matchedReq.quantity < existing.quantity) {
            const updatedQty = existing.quantity - matchedReq.quantity;
            nextItems.push({
              ...existing,
              quantity: updatedQty,
              totalPrice: existing.unitPrice * updatedQty,
            });
            removedNames.push(`-${matchedReq.quantity} ${existing.productName}`);
          } else {
            removedNames.push(existing.productName);
          }
        } else {
          nextItems.push(existing);
        }
      }

      if (removedNames.length > 0) {
        draft.items = nextItems;
        removedSummary = `Removed ${removedNames.join(', ')} from cart.`;
        const alsoAdding = /\b(?:and|plus)\s+(?:add|give|need|want|put)\b/i.test(lower);
        if (!alsoAdding) {
          const next = recalcDraft(draft, shops);
          return {
            draft: next,
            actionHint: 'items_updated',
            langCode,
            replyEn: `${removedSummary} Updated total at ${activeShop.name}: ₹${next.total}.`,
            replyTe: `కార్ట్ నుండి తొలగించబడింది: ${removedNames.join(', ')}. కొత్త మొత్తం: ₹${next.total}.`,
            replyHi: `कार्ट से हटाया गया: ${removedNames.join(', ')}। नया कुल: ₹${next.total}।`,
            ttsText: `Removed from cart. New total is ${next.total} rupees.`,
          };
        }
      }
    }

    // 7. Correction / Exact "Only This Much Quantity" Update
    // Handles: "actually make it 3 kg", "i want 2 soaps only", "i want this much quantity 2 only", "keep 1 only"
    const isCorrection =
      lower.includes('actually') ||
      lower.includes('make it') ||
      lower.includes('change ') ||
      lower.includes('instead') ||
      lower.includes('update ') ||
      lower.includes('badle') ||
      lower.includes('only') ||
      lower.includes('just ') ||
      lower.includes('keep ') ||
      lower.includes('set ') ||
      lower.includes('this much') ||
      lower.includes('quantity only') ||
      lower.includes('matram') ||
      lower.includes('sirf');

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
    const addClause =
      isRemoval && /\b(?:and|plus)\s+(?:add|give|need|want|put)\b/i.test(lower)
        ? raw.replace(/^.*?\b(?:and|plus)\s+(?=(?:add|give|need|want|put)\b)/i, '')
        : raw;
    const parsedRequests = aiService.parseCustomerRequest(addClause);

    // Handle "Actually make it 3 kg" or "I want 2 quantity only" when user didn't repeat the product name -> update the LAST added item!
    if (isCorrection && parsedRequests.length === 0 && draft.items.length > 0) {
      const normalizedQtyStr = lower
        .replace(/\b(one|oka|ek)\b/gi, '1')
        .replace(/\b(two|rendu|do)\b/gi, '2')
        .replace(/\b(three|moodu|teen)\b/gi, '3')
        .replace(/\b(four|naalugu|char)\b/gi, '4')
        .replace(/\b(five|aidu|paanch)\b/gi, '5')
        .replace(/\b(six|aaru|chhe)\b/gi, '6')
        .replace(/\b(seven|edu|saat)\b/gi, '7')
        .replace(/\b(eight|enimidi|aath)\b/gi, '8')
        .replace(/\b(nine|tommidi|nau)\b/gi, '9')
        .replace(/\b(ten|padi|das)\b/gi, '10');
      const qtyMatch = normalizedQtyStr.match(/\b(\d+(?:\.\d+)?)\b/);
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
        const match = this.findCatalogMatch(shopInventory, req.canonicalName, req.unit);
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

      // Direct booking phrase with named shop: e.g. "I want to book 4 kg rice from Sri Balaji Kirana and General Stores"
      const isDirectBookWithShop =
        (Boolean(shopMatch.exactShop) || selectedShopExplicitly) &&
        next.items.length > 0 &&
        /\b(?:book|booking|reserve)\b/i.test(lower);

      if (isDirectBookWithShop) {
        next.status = 'confirmed';
        return {
          draft: next,
          detectedShop: shopJustChanged ? activeShop : null,
          actionHint: 'direct_book_with_qr',
          langCode,
          replyEn: `Booked ${addedOrUpdated.join(', ')} from ${activeShop.name} (Total: ₹${next.total}). Showing your QR bill below.`,
          replyTe: `${activeShop.name} నుండి ${addedOrUpdated.join(', ')} బుక్ చేయబడింది (మొత్తం ₹${next.total}). మీ QR బిల్లు క్రింద ఉంది.`,
          replyHi: `${activeShop.name} से ${addedOrUpdated.join(', ')} बुक हो गया है (कुल ₹${next.total})। आपका QR बिल नीचे है।`,
          ttsText: `Booked from ${activeShop.name} for ${next.total} rupees. Showing your QR bill.`,
        };
      }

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
        (removedSummary ? `${removedSummary} ` : '') +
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

    // 10. Shop selection OR Customer attribution confirmation without products yet
    if (matchedCustomerNameOnly && !shopJustChanged) {
      const next = recalcDraft(draft, shops);
      return {
        draft: next,
        actionHint: 'items_updated',
        langCode,
        replyEn: `Assigned customer account to ${matchedCustomerNameOnly}. Any unpaid Khata balance will go directly to ${matchedCustomerNameOnly}'s Khata with a unique QR code.`,
        replyTe: `కస్టమర్ ${matchedCustomerNameOnly} ఎంచుకోబడ్డారు. మిగిలిన బాకీ వారి ఖాతాలోకి ప్రత్యేక QR కోడ్‌తో వెళుతుంది.`,
        replyHi: `ग्राहक ${matchedCustomerNameOnly} चुन लिया गया है। शेष राशि उनके खाते में यूनिक QR कोड के साथ दर्ज होगी।`,
        ttsText: `Customer set to ${matchedCustomerNameOnly}.`,
      };
    }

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
      availableShopResults: qa.availableShopResults,
      requestedProducts: qa.requestedProducts,
      replyEn: qa.answer,
      replyTe: qa.answer,
      replyHi: qa.answer,
      ttsText: qa.answer,
    };
  }

  /**
   * Merges live Gemini Edge Function NLU interpretation onto the existing UnifiedDraftBill
   * without disturbing offline regex fallbacks or live stock constraints.
   */
  public applyCloudBillingResult(params: {
    aiResult: BillingTurnAIResult;
    draft: UnifiedDraftBill;
    language: 'en' | 'te' | 'hi';
  }): UnifiedProcessResult | null {
    const { aiResult, language } = params;
    if (!aiResult || !aiResult.usedGemini) return null;

    const shops = storage.getShops();
    const activeShop = shops.find((s) => s.id === params.draft.shopId) || shops[0];
    const inventory = storage.getInventory(activeShop.id);
    const invById = new Map(inventory.map((i) => [i.id, i]));
    const draft: UnifiedDraftBill = {
      ...params.draft,
      items: params.draft.items.map((it) => ({ ...it })),
      missingItems: [...params.draft.missingItems],
    };

    const langCode: 'en-IN' | 'te-IN' | 'hi-IN' =
      language === 'te' ? 'te-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';

    if (aiResult.customerName) {
      const cust = storage
        .getCustomers()
        .find((c) => c.name.toLowerCase().includes(aiResult.customerName!.toLowerCase()));
      if (cust) {
        draft.customerId = cust.id;
        draft.customerName = cust.name;
        draft.customerPhone = cust.phone;
      } else {
        draft.customerName = aiResult.customerName;
      }
    }

    if (aiResult.orderType) {
      draft.orderType = draft.mode === 'mode_a' ? 'pickup' : aiResult.orderType;
    }
    if (aiResult.paymentMethod) {
      draft.paymentMethod = aiResult.paymentMethod;
    }

    // Apply item removals
    if (aiResult.itemsToRemove.length > 0) {
      draft.items = draft.items.filter(
        (existing) =>
          !aiResult.itemsToRemove.some((rem) =>
            existing.productName.toLowerCase().includes(rem.toLowerCase())
          )
      );
    }

    // Apply item additions strictly matched to live shop inventory
    let itemsModified = aiResult.itemsToRemove.length > 0;
    const warnings: string[] = [];
    for (const add of aiResult.itemsToAdd) {
      const inv = invById.get(add.productId);
      if (!inv || inv.quantity <= 0) {
        warnings.push(`${add.productName} is out of stock at ${activeShop.name}`);
        continue;
      }
      const existingIdx = draft.items.findIndex((i) => i.productId === inv.id);
      const currentQty = existingIdx >= 0 ? draft.items[existingIdx].quantity : 0;
      const desiredQty = currentQty + Math.max(1, add.quantity);
      const finalQty = Math.min(desiredQty, inv.quantity);
      const itemObj: UnifiedDraftItem = {
        productId: inv.id,
        productName: inv.productName,
        brand: extractBrand(inv.productName),
        quantity: finalQty,
        unit: inv.unit,
        unitPrice: inv.price,
        totalPrice: inv.price * finalQty,
        availableStock: inv.quantity,
        isAvailable: true,
      };
      if (existingIdx >= 0) {
        draft.items[existingIdx] = itemObj;
      } else {
        draft.items.push(itemObj);
      }
      itemsModified = true;
    }

    if (warnings.length > 0) {
      draft.missingItems = warnings;
    }

    const next = recalcDraft(draft, shops);

    let actionHint: UnifiedProcessResult['actionHint'] = 'qa_response';
    if (aiResult.intent === 'direct_book_with_qr' && next.items.length > 0) {
      actionHint = 'direct_book_with_qr';
    } else if (aiResult.intent === 'confirm_order' && next.items.length > 0) {
      actionHint = next.mode === 'mode_b' ? 'place_home_order_now' : 'awaiting_confirmation';
    } else if (
      (aiResult.intent === 'partial_payment' ||
        aiResult.intent === 'khata_request' ||
        aiResult.spokenPaidAmount !== undefined ||
        aiResult.cashTendered !== undefined) &&
      next.items.length > 0
    ) {
      actionHint = 'partial_spot_payment';
    } else if (aiResult.intent === 'accept_bill' && next.items.length > 0) {
      actionHint = 'awaiting_confirmation';
    } else if (itemsModified || next.items.length > 0) {
      actionHint = 'items_updated';
    }

    const fallbackEn =
      next.items.length > 0
        ? `Updated bill at ${activeShop.name}: ${next.items
            .map((i) => `${i.quantity} ${i.unit} ${i.productName}`)
            .join(', ')}. Total ₹${next.total}.`
        : aiResult.replyEn;

    return {
      draft: next,
      actionHint,
      spokenPaidAmount: aiResult.spokenPaidAmount,
      cashTendered: aiResult.cashTendered,
      paymentMethodHint: aiResult.paymentMethod,
      finalizeWithKhataQr: aiResult.intent === 'khata_request',
      langCode,
      replyEn: aiResult.replyEn || fallbackEn,
      replyTe: aiResult.replyTe || aiResult.replyEn || fallbackEn,
      replyHi: aiResult.replyHi || aiResult.replyEn || fallbackEn,
      ttsText:
        language === 'te'
          ? aiResult.replyTe || fallbackEn
          : language === 'hi'
          ? aiResult.replyHi || fallbackEn
          : aiResult.replyEn || fallbackEn,
    };
  }
}

export const unifiedVoiceEngine = new UnifiedVoiceEngine();
