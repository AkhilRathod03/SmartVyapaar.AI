import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  analyzeCallTurnWithAI,
  answerCopilotWithGemini,
  CORS_HEADERS,
  createOrderFromReceptionistCall,
  getServiceClient,
  interpretBillingTurnWithGemini,
  normalizePhoneDigits,
  ParsedCallItem,
  ReceptionistConfigRow,
} from "./receptionistCore.ts";

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  try {
    const body = await req.json();
    const action = body.action as
      | "start_call"
      | "speech_turn"
      | "end_call"
      | "interpret_billing_turn"
      | "copilot_query"
      | "verify_qr_payment";
    const shopId = String(body.shopId || "shop-1");
    const callSid = String(body.callSid || `web-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
    const callerPhone = String(body.callerPhone || "+91 98765 43210");
    const callerName = String(body.callerName || "Customer");
    const spokenText = String(body.spokenText || "").trim();

    const supabase = getServiceClient();

    // Action 1 (Extension): Conversational Gemini Voice-to-Bill NLU for existing AIReceptionistWidget
    if (action === "interpret_billing_turn") {
      if (!spokenText) {
        return jsonResponse({ error: "spokenText is required" }, 400);
      }
      const { data: shopRow } = await supabase.from("shops").select("*").eq("id", shopId).single();
      const { data: dbInv } = await supabase.from("inventory_items").select("*").eq("shop_id", shopId);
      const clientInventory = Array.isArray(body.inventory)
        ? body.inventory.map((i: any) => ({
            id: String(i.id || ""),
            shop_id: shopId,
            product_name: String(i.productName || i.product_name || ""),
            category: String(i.category || "Groceries"),
            price: Number(i.price || 0),
            quantity: Number(i.quantity || 0),
            unit: String(i.unit || "piece"),
            min_stock_level: Number(i.minStockLevel || 5),
            status: String(i.status || "in_stock"),
          }))
        : [];
      const mergedInventory = clientInventory.length > 0 ? clientInventory : dbInv || [];

      const interpreted = await interpretBillingTurnWithGemini({
        spokenText,
        shopName: String(body.shopName || shopRow?.name || "IMPULX Store"),
        mode: body.mode === "mode_a" ? "mode_a" : "mode_b",
        language: String(body.language || "en"),
        inventory: mergedInventory,
        draftItems: Array.isArray(body.draftItems) ? body.draftItems : [],
        customerNames: Array.isArray(body.customerNames) ? body.customerNames : [],
      });

      return jsonResponse(interpreted);
    }

    // Action 2 (Extension): Mana-AI Business Copilot server-side Gemini assist (keeps API key on server)
    if (action === "copilot_query") {
      const question = String(body.question || spokenText || "").trim();
      if (!question) return jsonResponse({ error: "question is required" }, 400);
      const copilotRes = await answerCopilotWithGemini({
        question,
        shopName: String(body.shopName || "IMPULX Store"),
        language: String(body.language || "en"),
        contextSummary: String(body.contextSummary || ""),
      });
      return jsonResponse(copilotRes);
    }

    // Action 3 (Extension): Smart QR Payment Verification & Cloud Khata Ledger Sync
    if (action === "verify_qr_payment") {
      const nowIso = new Date().toISOString();
      const verificationId = String(body.id || `qrv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
      const paymentReference = String(body.paymentReference || `IMPX-${Date.now().toString().slice(-6)}`);
      const totalBill = Number(body.totalBill || 0);
      const paidAmount = Number(body.paidAmount || 0);
      const cashChange = Number(body.cashChange || 0);
      const remainingKhata = Number(body.remainingKhata || 0);
      const isVerified = Boolean(body.verified ?? true);
      const verificationStatus =
        remainingKhata > 0 ? "partial_khata" : isVerified ? "verified" : "pending";

      const { error: verErr } = await supabase.from("qr_payment_verifications").upsert({
        id: verificationId,
        shop_id: shopId,
        order_id: body.orderId || null,
        order_number: body.orderNumber || null,
        customer_id: body.customerId || null,
        customer_name: body.customerName || null,
        payment_reference: paymentReference,
        utr_number: body.utrNumber || null,
        payment_method: String(body.paymentMethod || "upi"),
        total_bill: totalBill,
        paid_amount: paidAmount,
        cash_change: cashChange,
        remaining_khata: remainingKhata,
        verification_status: verificationStatus,
        verified_at: isVerified ? nowIso : null,
      });

      if (body.orderId) {
        await supabase
          .from("orders")
          .update({
            paid_amount: paidAmount,
            remaining_khata_balance: remainingKhata,
            payment_reference: paymentReference,
            payment_verified: isVerified,
            payment_status: remainingKhata > 0 ? "partial" : isVerified ? "paid" : "pending",
          })
          .eq("id", String(body.orderId));
      }

      if (body.khataEntry && body.khataEntry.id) {
        await supabase.from("khata_cloud_entries").upsert({
          id: String(body.khataEntry.id),
          shop_id: shopId,
          customer_id: String(body.khataEntry.customerId || body.customerId || "cust-1"),
          customer_name: String(body.khataEntry.customerName || body.customerName || "Customer"),
          bill_number: body.khataEntry.billNumber || body.orderNumber || null,
          order_id: body.orderId || null,
          qr_reference: body.khataEntry.qrReference || paymentReference,
          debit: Number(body.khataEntry.debit || 0),
          credit: Number(body.khataEntry.credit || 0),
          remaining_balance: Number(body.khataEntry.remainingBalance || 0),
          payment_status: String(body.khataEntry.paymentStatus || "due"),
          payment_method: body.khataEntry.paymentMethod || body.paymentMethod || "upi",
          notes: body.khataEntry.notes || null,
        });
      }

      return jsonResponse({
        ok: !verErr,
        verificationId,
        paymentReference,
        verificationStatus,
        verified: isVerified,
        verifiedAt: isVerified ? nowIso : null,
      });
    }

    const [{ data: shop }, { data: configData }] = await Promise.all([
      supabase.from("shops").select("*").eq("id", shopId).single(),
      supabase.from("receptionist_config").select("*").eq("shop_id", shopId).single(),
    ]);

    if (!shop) return jsonResponse({ error: "Shop not found" }, 404);

    const config: ReceptionistConfigRow = configData || {
      shop_id: shopId,
      is_live: false,
      greeting_language: "en-IN",
      auto_create_orders: true,
      max_concurrent_calls: 5,
      notify_sms_on_order: true,
      notify_customer_confirmation: true,
      store_call_transcripts: true,
      mask_customer_phone: false,
      require_voice_pin_for_reject: false,
      allow_after_hours_orders: true,
      blocked_numbers: [],
    };

    const callerDigits = normalizePhoneDigits(callerPhone);
    const isBlocked = (config.blocked_numbers || []).some(
      (b) => normalizePhoneDigits(b) === callerDigits && callerDigits.length >= 6
    );

    if (!config.is_live) {
      return jsonResponse({
        ok: false,
        offline: true,
        callSid,
        replyText: `${shop.name}'s 24/7 AI Receptionist is currently Offline. Please activate Live mode on the shopkeeper dashboard.`,
      });
    }

    if (isBlocked) {
      return jsonResponse({
        ok: false,
        blocked: true,
        callSid,
        replyText: "Caller number is blocked by store privacy settings.",
      });
    }

    if (action === "start_call") {
      const greeting = `Namaste! Welcome to ${shop.name}. I am your 24/7 AI receptionist. Tell me what items and quantities you need.`;
      const nowIso = new Date().toISOString();
      await supabase.from("receptionist_calls").upsert(
        {
          shop_id: shopId,
          call_sid: callSid,
          caller_phone: callerPhone,
          caller_name: callerName,
          channel: "web_voice",
          status: "in_progress",
          language: config.greeting_language,
          transcript: config.store_call_transcripts
            ? [{ role: "ai", text: greeting, timestamp: nowIso }]
            : [],
          parsed_items: [],
        },
        { onConflict: "call_sid" }
      );
      return jsonResponse({ ok: true, callSid, replyText: greeting, items: [] });
    }

    if (action === "end_call") {
      await supabase
        .from("receptionist_calls")
        .update({ status: "completed", ended_at: new Date().toISOString() })
        .eq("call_sid", callSid);
      return jsonResponse({ ok: true, callSid });
    }

    if (!spokenText) {
      return jsonResponse({ error: "spokenText is required" }, 400);
    }

    const [{ data: existingCall }, { data: inventory }] = await Promise.all([
      supabase.from("receptionist_calls").select("*").eq("call_sid", callSid).single(),
      supabase.from("inventory_items").select("*").eq("shop_id", shopId),
    ]);

    const prevItems: ParsedCallItem[] = Array.isArray(existingCall?.parsed_items)
      ? existingCall.parsed_items
      : [];
    const prevTranscript: Array<{ role: string; text: string; timestamp: string }> = Array.isArray(
      existingCall?.transcript
    )
      ? existingCall.transcript
      : [];

    const aiTurn = await analyzeCallTurnWithAI({
      spokenText,
      shopName: shop.name,
      inventory: inventory || [],
      existingItems: prevItems,
      language: config.greeting_language,
    });

    const nextItems = aiTurn.items.length > 0 ? aiTurn.items : prevItems;
    const nowIso = new Date().toISOString();
    const updatedTranscript = config.store_call_transcripts
      ? [
          ...prevTranscript,
          { role: "customer", text: spokenText, timestamp: nowIso },
          { role: "ai", text: aiTurn.replyText, timestamp: nowIso },
        ]
      : [];

    let createdOrder: any = null;
    if (aiTurn.shouldPlaceOrder && nextItems.some((i) => i.inStock) && config.auto_create_orders) {
      createdOrder = await createOrderFromReceptionistCall({
        supabase,
        shop,
        config,
        callSid,
        callerPhone,
        callerName: aiTurn.customerName || callerName,
        orderType: aiTurn.orderType,
        deliveryAddress: aiTurn.deliveryAddress,
        items: nextItems,
        spokenText,
      });
    }

    await supabase.from("receptionist_calls").upsert(
      {
        shop_id: shopId,
        call_sid: callSid,
        caller_phone: callerPhone,
        caller_name: aiTurn.customerName || callerName,
        channel: "web_voice",
        status: createdOrder || aiTurn.intent === "cancel_order" ? "completed" : "in_progress",
        language: config.greeting_language,
        parsed_items: aiTurn.intent === "cancel_order" ? [] : nextItems,
        transcript: updatedTranscript,
        created_order_id: createdOrder?.id || existingCall?.created_order_id || null,
        ended_at: createdOrder || aiTurn.intent === "cancel_order" ? nowIso : null,
      },
      { onConflict: "call_sid" }
    );

    const finalReply = createdOrder
      ? `Order #${createdOrder.order_number} confirmed at ${shop.name} for ₹${createdOrder.total}! Sent directly to the shopkeeper dashboard.`
      : aiTurn.replyText;

    return jsonResponse({
      ok: true,
      callSid,
      intent: aiTurn.intent,
      usedGemini: aiTurn.usedGemini,
      items: nextItems,
      replyText: finalReply,
      createdOrder,
    });
  } catch (err) {
    console.error("receptionist-ai-turn error:", err);
    return jsonResponse({ error: String(err) }, 500);
  }
});
