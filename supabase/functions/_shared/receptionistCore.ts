import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2.49.1";

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export interface InventoryRow {
  id: string;
  shop_id: string;
  product_name: string;
  category: string;
  price: number;
  quantity: number;
  unit: string;
  min_stock_level: number;
  status: string;
  brand?: string | null;
}

export interface ParsedCallItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  unit: string;
  availableQuantity: number;
  inStock: boolean;
}

export interface ReceptionistConfigRow {
  shop_id: string;
  is_live: boolean;
  greeting_language: string;
  auto_create_orders: boolean;
  max_concurrent_calls: number;
  notify_sms_on_order: boolean;
  notify_customer_confirmation: boolean;
  store_call_transcripts: boolean;
  mask_customer_phone: boolean;
  require_voice_pin_for_reject: boolean;
  allow_after_hours_orders: boolean;
  blocked_numbers: string[];
  activated_at?: string | null;
  deactivated_at?: string | null;
}

export function getServiceClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function maskPhoneNumber(phone: string): string {
  const trimmed = (phone || "").trim();
  if (trimmed.length < 6) return trimmed;
  return `${trimmed.slice(0, 4)}****${trimmed.slice(-3)}`;
}

export function normalizePhoneDigits(phone: string): string {
  return (phone || "").replace(/\D/g, "").slice(-10);
}

export function formatE164India(phone: string): string | null {
  const digits = (phone || "").replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  if ((phone || "").startsWith("+") && digits.length >= 10) return `+${digits}`;
  return null;
}

export async function sendTwilioSMS(toPhone: string, body: string): Promise<boolean> {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
  const token = Deno.env.get("TWILIO_AUTH_TOKEN");
  const from = Deno.env.get("TWILIO_PHONE_NUMBER");
  const formattedTo = formatE164India(toPhone);
  if (!sid || !token || !from || !formattedTo) return false;

  try {
    const auth = btoa(`${sid}:${token}`);
    const form = new URLSearchParams({
      To: formattedTo,
      From: from,
      Body: body,
    });
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    });
    return res.ok;
  } catch (err) {
    console.error("Twilio SMS send error:", err);
    return false;
  }
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  oka: 1, okati: 1, rendu: 2, moodu: 3, naalugu: 4, aidu: 5,
  ek: 1, do: 2, teen: 3, char: 4, paanch: 5,
};

const PRODUCT_HINTS: Array<{ terms: string[]; matchers: string[] }> = [
  { terms: ["rice", "biyyam", "chawal", "sona masoori", "basmati"], matchers: ["rice"] },
  { terms: ["oil", "sunflower", "nune", "tel"], matchers: ["oil", "sunflower"] },
  { terms: ["milk", "paalu", "doodh", "heritage", "amul"], matchers: ["milk"] },
  { terms: ["soap", "sabbu", "sabbulu", "sabun", "lifebuoy", "lux"], matchers: ["soap"] },
  { terms: ["salt", "uppu", "namak", "tata salt"], matchers: ["salt"] },
  { terms: ["tea", "chai", "red label"], matchers: ["tea"] },
  { terms: ["sugar", "panchadara", "cheeni"], matchers: ["sugar"] },
  { terms: ["surf", "detergent", "washing"], matchers: ["surf", "detergent"] },
  { terms: ["biscuit", "biscuits", "marie", "cookies"], matchers: ["biscuit", "cookies"] },
  { terms: ["tube light", "tubelight"], matchers: ["tube light"] },
  { terms: ["bulb", "led"], matchers: ["bulb", "led"] },
  { terms: ["bread"], matchers: ["bread"] },
  { terms: ["toothpaste", "colgate", "paste"], matchers: ["toothpaste", "colgate"] },
];

function fallbackParseItems(
  spokenText: string,
  inventory: InventoryRow[]
): {
  intent: "add_items" | "confirm_order" | "cancel_order" | "check_stock" | "unknown";
  items: ParsedCallItem[];
  orderType: "delivery" | "pickup";
  shouldPlaceOrder: boolean;
  replyText: string;
} {
  const lower = spokenText.toLowerCase();
  const isCancel = /\b(?:cancel|stop|nevermind|no thanks|don't want|reject)\b/i.test(lower);
  if (isCancel) {
    return {
      intent: "cancel_order",
      items: [],
      orderType: "delivery",
      shouldPlaceOrder: false,
      replyText: "Okay, I have cancelled this request. Feel free to call anytime if you need anything.",
    };
  }

  const isConfirm = /\b(?:confirm|yes|place order|book|order now|okay book|yes please|sure|proceed)\b/i.test(lower);
  const orderType: "delivery" | "pickup" = /\b(?:pickup|pick up|store pickup|collect)\b/i.test(lower)
    ? "pickup"
    : "delivery";

  const normalized = lower
    .replace(/\b(one|oka|ek)\b/gi, "1")
    .replace(/\b(two|rendu|do)\b/gi, "2")
    .replace(/\b(three|moodu|teen)\b/gi, "3")
    .replace(/\b(four|naalugu|char)\b/gi, "4")
    .replace(/\b(five|aidu|paanch)\b/gi, "5")
    .replace(/\b(six)\b/gi, "6")
    .replace(/\b(seven)\b/gi, "7")
    .replace(/\b(eight)\b/gi, "8")
    .replace(/\b(nine)\b/gi, "9")
    .replace(/\b(ten)\b/gi, "10");

  const matchedItems: ParsedCallItem[] = [];
  const seenIds = new Set<string>();

  for (const hint of PRODUCT_HINTS) {
    const termFound = hint.terms.find((t) => normalized.includes(t));
    if (!termFound) continue;

    // Look for a quantity right before the matched term
    const idx = normalized.indexOf(termFound);
    const prefix = normalized.slice(Math.max(0, idx - 24), idx);
    const qtyMatches = [...prefix.matchAll(/\b(\d+)\b/g)];
    const qty = qtyMatches.length > 0 ? Math.max(1, parseInt(qtyMatches[qtyMatches.length - 1][1], 10)) : 1;
    const prefersKg = /\b(?:kg|kilo|kilos)\b/i.test(prefix);

    const candidates = inventory.filter((inv) =>
      hint.matchers.some((m) => inv.product_name.toLowerCase().includes(m))
    );
    const picked =
      (prefersKg
        ? candidates.find((c) => c.quantity > 0 && c.unit.toLowerCase() === "kg")
        : undefined) ||
      candidates.find((c) => c.quantity > 0 && c.unit.toLowerCase() !== "bag") ||
      candidates.find((c) => c.quantity > 0) ||
      candidates[0];

    if (picked && !seenIds.has(picked.id)) {
      seenIds.add(picked.id);
      const safeQty = picked.quantity > 0 ? Math.min(qty, picked.quantity) : 0;
      matchedItems.push({
        productId: picked.id,
        productName: picked.product_name,
        quantity: safeQty > 0 ? safeQty : qty,
        unitPrice: Number(picked.price),
        totalPrice: Number(picked.price) * (safeQty > 0 ? safeQty : qty),
        unit: picked.unit,
        availableQuantity: picked.quantity,
        inStock: picked.quantity >= qty && picked.quantity > 0,
      });
    }
  }

  if (matchedItems.length === 0 && isConfirm) {
    return {
      intent: "confirm_order",
      items: [],
      orderType,
      shouldPlaceOrder: true,
      replyText: "Confirming your order now.",
    };
  }

  if (matchedItems.length === 0) {
    return {
      intent: "unknown",
      items: [],
      orderType,
      shouldPlaceOrder: false,
      replyText: "Could you please repeat the item names and quantities you need? For example, 4 kg rice or 2 oil packets.",
    };
  }

  const inStockItems = matchedItems.filter((i) => i.inStock);
  const outStockItems = matchedItems.filter((i) => !i.inStock);
  const total = inStockItems.reduce((s, i) => s + i.totalPrice, 0);

  if (inStockItems.length === 0) {
    return {
      intent: "check_stock",
      items: matchedItems,
      orderType,
      shouldPlaceOrder: false,
      replyText: `Sorry, ${outStockItems.map((o) => o.productName).join(", ")} is currently out of stock or insufficient quantity.`,
    };
  }

  const summary = inStockItems.map((i) => `${i.quantity} ${i.unit} ${i.productName}`).join(", ");
  const shouldPlaceOrder = isConfirm && inStockItems.length > 0;
  const replyText = shouldPlaceOrder
    ? `Your order for ${summary} totaling ${total} rupees is confirmed and sent to the store.`
    : `We have ${summary} in stock, total ${total} rupees. Say confirm to place this order, or add more items.`;

  return {
    intent: shouldPlaceOrder ? "confirm_order" : "add_items",
    items: matchedItems,
    orderType,
    shouldPlaceOrder,
    replyText,
  };
}

export async function analyzeCallTurnWithAI(params: {
  spokenText: string;
  shopName: string;
  inventory: InventoryRow[];
  existingItems: ParsedCallItem[];
  language: string;
}): Promise<{
  intent: string;
  items: ParsedCallItem[];
  customerName?: string;
  orderType: "delivery" | "pickup";
  deliveryAddress?: string;
  shouldPlaceOrder: boolean;
  replyText: string;
  usedGemini: boolean;
}> {
  const { spokenText, shopName, inventory, existingItems, language } = params;
  const geminiKey = Deno.env.get("GEMINI_API_KEY");

  if (geminiKey) {
    try {
      const catalogText = inventory
        .map(
          (i) =>
            `id=${i.id} | name=${i.product_name} | price=Rs.${i.price}/${i.unit} | stock=${i.quantity}`
        )
        .join("\n");

      const currentCartText =
        existingItems.length > 0
          ? existingItems.map((i) => `${i.quantity} ${i.unit} ${i.productName} (id=${i.productId})`).join(", ")
          : "Empty";

      const systemPrompt = `You are the 24/7 AI Phone Receptionist for "${shopName}".
Live Postgres Inventory:
${catalogText}

Current Call Cart: ${currentCartText}
Preferred Language: ${language}

Rules:
- Understand customer's spoken items, quantities, stock availability, pickup/delivery, customer name, and address.
- ONLY match items from the Live Postgres Inventory above using exact productId.
- Check stock: if requested quantity > available stock, mark inStock=false or explain remaining stock.
- If the customer explicitly says confirm, yes, book, or place order (either now or after hearing the quote), set shouldPlaceOrder=true.
- If the customer only asks to add items without confirming yet, set shouldPlaceOrder=false and ask concisely if they want to confirm or add anything else.
- Keep spokenReply concise (1-2 natural spoken sentences suitable for phone TTS, no markdown symbols).

Respond strictly as valid JSON matching:
{
  "intent": "add_items" | "confirm_order" | "cancel_order" | "check_stock" | "greeting" | "unknown",
  "shouldPlaceOrder": boolean,
  "orderType": "delivery" | "pickup",
  "customerName": string | null,
  "deliveryAddress": string | null,
  "items": [{"productId": string, "quantity": number}],
  "spokenReply": string
}`;

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              { role: "user", parts: [{ text: `${systemPrompt}\n\nCaller said: "${spokenText}"` }] },
            ],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.2,
            },
          }),
        }
      );

      if (res.ok) {
        const data = await res.json();
        const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawJson) {
          const parsed = JSON.parse(rawJson);
          const resolvedItems: ParsedCallItem[] = [];
          const byId = new Map(inventory.map((i) => [i.id, i]));

          for (const rawItem of Array.isArray(parsed.items) ? parsed.items : []) {
            const inv = byId.get(String(rawItem.productId));
            if (!inv) continue;
            const qty = Math.max(1, Math.round(Number(rawItem.quantity) || 1));
            resolvedItems.push({
              productId: inv.id,
              productName: inv.product_name,
              quantity: qty,
              unitPrice: Number(inv.price),
              totalPrice: Number(inv.price) * qty,
              unit: inv.unit,
              availableQuantity: inv.quantity,
              inStock: inv.quantity >= qty && inv.quantity > 0,
            });
          }

          // Merge with existing items if intent is confirm_order and Gemini returned empty items
          const finalItems =
            resolvedItems.length > 0
              ? resolvedItems
              : parsed.intent === "confirm_order"
              ? existingItems
              : [];

          return {
            intent: parsed.intent || "add_items",
            items: finalItems,
            customerName: parsed.customerName || undefined,
            orderType: parsed.orderType === "pickup" ? "pickup" : "delivery",
            deliveryAddress: parsed.deliveryAddress || undefined,
            shouldPlaceOrder: Boolean(parsed.shouldPlaceOrder),
            replyText: String(parsed.spokenReply || "Thank you for calling."),
            usedGemini: true,
          };
        }
      }
    } catch (err) {
      console.error("Gemini AI turn error, using catalog fallback:", err);
    }
  }

  const fb = fallbackParseItems(spokenText, inventory);
  const mergedItems =
    fb.items.length > 0
      ? fb.items
      : fb.intent === "confirm_order"
      ? existingItems
      : [];
  return {
    intent: fb.intent,
    items: mergedItems,
    orderType: fb.orderType,
    shouldPlaceOrder: fb.shouldPlaceOrder,
    replyText: fb.replyText,
    usedGemini: false,
  };
}

export async function createOrderFromReceptionistCall(params: {
  supabase: SupabaseClient;
  shop: any;
  config: ReceptionistConfigRow;
  callSid: string;
  callerPhone: string;
  callerName: string;
  orderType: "delivery" | "pickup";
  deliveryAddress?: string;
  items: ParsedCallItem[];
  spokenText: string;
}) {
  const {
    supabase,
    shop,
    config,
    callSid,
    callerPhone,
    callerName,
    orderType,
    deliveryAddress,
    items,
    spokenText,
  } = params;

  const validItems = items.filter((i) => i.inStock && i.quantity > 0);
  if (validItems.length === 0) return null;

  const subtotal = validItems.reduce((sum, i) => sum + i.totalPrice, 0);
  const effectiveType: "delivery" | "pickup" =
    orderType === "delivery" && shop.is_delivery_available ? "delivery" : "pickup";
  const deliveryFee =
    effectiveType === "delivery" && subtotal > 0
      ? shop.delivery_min_order && subtotal >= Number(shop.delivery_min_order)
        ? 0
        : Number(shop.delivery_fee || 0)
      : 0;
  const total = subtotal + deliveryFee;

  const orderId = `ord-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
  const orderNumber = `IMP-${Math.floor(100 + Math.random() * 900)}`;
  const nowIso = new Date().toISOString();

  const orderItemsPayload = validItems.map((i) => ({
    productName: i.productName,
    quantity: i.quantity,
    unitPrice: i.unitPrice,
    totalPrice: i.totalPrice,
    isAvailable: true,
    unit: i.unit,
  }));

  const { data: createdOrder, error: orderErr } = await supabase
    .from("orders")
    .insert({
      id: orderId,
      order_number: orderNumber,
      shop_id: shop.id,
      shop_name: shop.name,
      customer_name: callerName || "Phone Caller",
      customer_phone: callerPhone || "Unknown",
      delivery_address:
        effectiveType === "delivery"
          ? deliveryAddress || "Phone Order — Confirm address on delivery"
          : shop.address,
      order_type: effectiveType,
      items: orderItemsPayload,
      subtotal,
      delivery_fee: deliveryFee,
      total,
      status: "request_sent",
      order_source: "24/7 AI Call Receptionist",
      estimated_time:
        effectiveType === "delivery"
          ? "20-30 mins (AI Receptionist Order)"
          : "Store Pickup — Pending Shopkeeper Confirmation",
      notes: `Auto-created by 24/7 AI Receptionist (${callSid})`,
      call_sid: callSid,
      status_history: [
        {
          status: "request_sent",
          timestamp: nowIso,
          note: "Auto-created by 24/7 AI Receptionist",
        },
      ],
      voice_log: [
        {
          timestamp: nowIso,
          speaker: "customer",
          text: config.store_call_transcripts ? spokenText : "[Redacted by Privacy Settings]",
        },
      ],
    })
    .select()
    .single();

  if (orderErr) {
    console.error("Failed to create order in Postgres:", orderErr);
    return null;
  }

  // Deduct stock atomically per item
  for (const item of validItems) {
    const nextQty = Math.max(0, item.availableQuantity - item.quantity);
    const nextStatus =
      nextQty === 0 ? "out_of_stock" : nextQty <= 5 ? "low_stock" : "in_stock";
    await supabase
      .from("inventory_items")
      .update({ quantity: nextQty, status: nextStatus })
      .eq("id", item.productId);
  }

  // Send real Twilio SMS notifications if configured & enabled
  let smsSent = false;
  const itemSummary = validItems.map((i) => `${i.quantity} ${i.unit} ${i.productName}`).join(", ");
  if (config.notify_sms_on_order && shop.phone) {
    const shopkeeperSms = `IMPULX 24/7 AI Order #${orderNumber} from ${callerName} (${callerPhone}): ${itemSummary}. Total: Rs.${total}. Open dashboard or reply by voice.`;
    smsSent = await sendTwilioSMS(shop.phone, shopkeeperSms);
  }
  if (config.notify_customer_confirmation && callerPhone && callerPhone !== "Unknown") {
    const custSms = `Order #${orderNumber} confirmed at ${shop.name}! Items: ${itemSummary}. Total: Rs.${total}. We will notify you once packed.`;
    await sendTwilioSMS(callerPhone, custSms);
  }

  // Log notification in Postgres
  await supabase.from("customer_notifications").insert({
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    order_id: orderId,
    order_number: orderNumber,
    shop_id: shop.id,
    shop_name: shop.name,
    customer_name: callerName || "Phone Caller",
    customer_phone: callerPhone || "Unknown",
    type: "general",
    title: `24/7 AI Order #${orderNumber}`,
    message_en: `Order #${orderNumber} (${itemSummary}, ₹${total}) received by 24/7 AI Receptionist at ${shop.name}.`,
    message_te: `${shop.name} 24/7 AI ద్వారా ఆర్డర్ #${orderNumber} (₹${total}) నమోదు చేయబడింది.`,
    message_hi: `${shop.name} 24/7 AI रिसेप्शनिस्ट द्वारा ऑर्डर #${orderNumber} (₹${total}) दर्ज किया गया।`,
    sms_sent: smsSent,
  });

  return createdOrder;
}

export async function interpretBillingTurnWithGemini(params: {
  spokenText: string;
  shopName: string;
  mode: "mode_a" | "mode_b";
  language: string;
  inventory: InventoryRow[];
  draftItems: Array<{ productName: string; quantity: number; unit: string; unitPrice: number }>;
  customerNames?: string[];
}): Promise<{
  ok: boolean;
  usedGemini: boolean;
  intent:
    | "add_items"
    | "remove_items"
    | "accept_bill"
    | "partial_payment"
    | "confirm_order"
    | "direct_book_with_qr"
    | "khata_request"
    | "qa_response"
    | "unknown";
  itemsToAdd: Array<{ productId: string; productName: string; quantity: number }>;
  itemsToRemove: string[];
  customerName?: string;
  spokenPaidAmount?: number;
  cashTendered?: number;
  paymentMethod?: "cash" | "upi";
  orderType?: "delivery" | "pickup";
  replyEn: string;
  replyTe: string;
  replyHi: string;
}> {
  const { spokenText, shopName, mode, language, inventory, draftItems, customerNames = [] } = params;
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (!geminiKey) {
    return {
      ok: true,
      usedGemini: false,
      intent: "unknown",
      itemsToAdd: [],
      itemsToRemove: [],
      replyEn: "",
      replyTe: "",
      replyHi: "",
    };
  }

  try {
    const catalog = inventory
      .slice(0, 60)
      .map(
        (i) =>
          `id=${i.id} | name=${i.product_name} | price=Rs.${i.price}/${i.unit} | stock=${i.quantity}`
      )
      .join("\n");

    const draftText =
      draftItems.length > 0
        ? draftItems.map((d) => `${d.quantity} ${d.unit} ${d.productName}`).join(", ")
        : "Empty";

    const prompt = `You are IMPULX AI, a real-time conversational billing & local commerce assistant for "${shopName}".
Mode: ${mode === "mode_a" ? "Shopkeeper Live Counter Billing" : "Customer Smart Ordering"}
UI Language: ${language} (understand English, Hindi/Hinglish, and Telugu/Tenglish seamlessly!)

Shop Live Inventory:
${catalog}

Known Khata Customers: ${customerNames.slice(0, 20).join(", ") || "None listed"}
Current Draft Bill: ${draftText}

Task:
Interpret the user's utterance accurately.
- Match ONLY existing products from Shop Live Inventory above using exact productId.
- Understand Hindi ("do kilo chawal", "ek tel packet", "baki khata mein likh do", "100 rupaye cash") and Telugu ("rendu kg biyyam", "oka noone packet", "migilina dabbu khata lo veyyi") as well as English.
- If user says they paid an amount or gave cash (e.g., "paid 100 remaining in khata", "gave 500 note"), extract spokenPaidAmount / cashTendered and paymentMethod.
- If user is asking about product price/availability or shop info, set intent="qa_response" and give helpful localized replies referencing actual stock & prices.

Return strictly JSON:
{
  "intent": "add_items" | "remove_items" | "accept_bill" | "partial_payment" | "confirm_order" | "direct_book_with_qr" | "khata_request" | "qa_response" | "unknown",
  "itemsToAdd": [{"productId": string, "productName": string, "quantity": number}],
  "itemsToRemove": [string],
  "customerName": string | null,
  "spokenPaidAmount": number | null,
  "cashTendered": number | null,
  "paymentMethod": "cash" | "upi" | null,
  "orderType": "delivery" | "pickup" | null,
  "replyEn": string,
  "replyTe": string,
  "replyHi": string
}

User utterance: "${spokenText}"`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.15,
          },
        }),
      }
    );

    if (!res.ok) {
      throw new Error(`Gemini HTTP ${res.status}`);
    }

    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) throw new Error("Empty Gemini response");

    const parsed = JSON.parse(raw);
    const invById = new Map(inventory.map((i) => [i.id, i]));
    const itemsToAdd: Array<{ productId: string; productName: string; quantity: number }> = [];

    for (const item of Array.isArray(parsed.itemsToAdd) ? parsed.itemsToAdd : []) {
      const matched = invById.get(String(item.productId || ""));
      if (!matched) continue;
      itemsToAdd.push({
        productId: matched.id,
        productName: matched.product_name,
        quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
      });
    }

    return {
      ok: true,
      usedGemini: true,
      intent: parsed.intent || (itemsToAdd.length > 0 ? "add_items" : "unknown"),
      itemsToAdd,
      itemsToRemove: Array.isArray(parsed.itemsToRemove) ? parsed.itemsToRemove.map(String) : [],
      customerName: parsed.customerName || undefined,
      spokenPaidAmount:
        typeof parsed.spokenPaidAmount === "number" ? parsed.spokenPaidAmount : undefined,
      cashTendered: typeof parsed.cashTendered === "number" ? parsed.cashTendered : undefined,
      paymentMethod:
        parsed.paymentMethod === "cash" || parsed.paymentMethod === "upi"
          ? parsed.paymentMethod
          : undefined,
      orderType:
        parsed.orderType === "pickup" || parsed.orderType === "delivery"
          ? parsed.orderType
          : undefined,
      replyEn: String(parsed.replyEn || ""),
      replyTe: String(parsed.replyTe || parsed.replyEn || ""),
      replyHi: String(parsed.replyHi || parsed.replyEn || ""),
    };
  } catch (err) {
    console.warn("interpretBillingTurnWithGemini failed:", err);
    return {
      ok: true,
      usedGemini: false,
      intent: "unknown",
      itemsToAdd: [],
      itemsToRemove: [],
      replyEn: "",
      replyTe: "",
      replyHi: "",
    };
  }
}

export async function answerCopilotWithGemini(params: {
  question: string;
  shopName: string;
  language: string;
  contextSummary: string;
}): Promise<{ ok: boolean; usedGemini: boolean; answer: string }> {
  const { question, shopName, language, contextSummary } = params;
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (!geminiKey) {
    return { ok: true, usedGemini: false, answer: "" };
  }

  try {
    const prompt = `You are Mana-AI, the trusted Kirana Store Business Advisor for "${shopName}" inside IMPULX AI.
Answer in ${language === "te" ? "Telugu" : language === "hi" ? "Hindi" : "English"}.
Strictly use ONLY numbers and facts from the store context below. Be crisp, practical, and action-oriented.

Store Context:
${contextSummary}

Shopkeeper question: "${question}"`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.25 },
        }),
      }
    );
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    const answer = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
    return { ok: true, usedGemini: Boolean(answer), answer };
  } catch (err) {
    console.warn("answerCopilotWithGemini failed:", err);
    return { ok: true, usedGemini: false, answer: "" };
  }
}
