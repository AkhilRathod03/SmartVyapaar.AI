import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  analyzeCallTurnWithAI,
  CORS_HEADERS,
  createOrderFromReceptionistCall,
  getServiceClient,
  normalizePhoneDigits,
  ParsedCallItem,
  ReceptionistConfigRow,
} from "./receptionistCore.ts";

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function twimlResponse(xmlBody: string): Response {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n${xmlBody}\n</Response>`, {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "text/xml; charset=utf-8",
    },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(req.url);
  const shopId = url.searchParams.get("shopId") || "shop-1";

  // Health / webhook verification GET endpoint
  if (req.method === "GET") {
    return new Response(
      JSON.stringify({
        ok: true,
        service: "impulx-24x7-twilio-receptionist",
        shopId,
        webhookUrl: `${url.origin}${url.pathname}?shopId=${shopId}`,
      }),
      { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }

  try {
    const rawBody = await req.text();
    const form = new URLSearchParams(rawBody);

    // Optional AccountSid check if TWILIO_ACCOUNT_SID is configured
    const expectedAccountSid = Deno.env.get("TWILIO_ACCOUNT_SID");
    const incomingAccountSid = form.get("AccountSid");
    if (expectedAccountSid && incomingAccountSid && incomingAccountSid !== expectedAccountSid) {
      return new Response("Forbidden: Invalid AccountSid", { status: 403 });
    }

    const callSid = form.get("CallSid") || `twilio-${Date.now()}`;
    const callerPhone = form.get("From") || "Unknown";
    const speechResult = (form.get("SpeechResult") || "").trim();
    const callStatus = (form.get("CallStatus") || "").toLowerCase();

    const supabase = getServiceClient();

    // Handle call completion callback
    if (callStatus === "completed" || callStatus === "canceled" || callStatus === "failed") {
      await supabase
        .from("receptionist_calls")
        .update({
          status: callStatus === "failed" ? "failed" : "completed",
          ended_at: new Date().toISOString(),
        })
        .eq("call_sid", callSid);
      return twimlResponse("<Hangup/>");
    }

    const [{ data: shop }, { data: configData }] = await Promise.all([
      supabase.from("shops").select("*").eq("id", shopId).single(),
      supabase.from("receptionist_config").select("*").eq("shop_id", shopId).single(),
    ]);

    if (!shop) {
      return twimlResponse(
        `<Say voice="Polly.Aditi" language="en-IN">Sorry, this store could not be found. Goodbye.</Say><Hangup/>`
      );
    }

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

    // Check 24/7 Live status & blocked caller privacy list
    const callerDigits = normalizePhoneDigits(callerPhone);
    const isBlocked = (config.blocked_numbers || []).some(
      (b) => normalizePhoneDigits(b) === callerDigits && callerDigits.length >= 6
    );

    if (!config.is_live || isBlocked) {
      await supabase.from("receptionist_calls").upsert(
        {
          shop_id: shopId,
          call_sid: callSid,
          caller_phone: callerPhone,
          channel: "twilio_phone",
          status: "offline_rejected",
          ended_at: new Date().toISOString(),
        },
        { onConflict: "call_sid" }
      );
      const offlineMsg = isBlocked
        ? "Thank you for calling. We are unable to take your call right now."
        : `Thank you for calling ${shop.name}. Our 24 7 AI receptionist is currently offline. Please call back later.`;
      return twimlResponse(
        `<Say voice="Polly.Aditi" language="${escapeXml(config.greeting_language)}">${escapeXml(offlineMsg)}</Say><Hangup/>`
      );
    }

    if (!config.allow_after_hours_orders && !shop.is_open) {
      return twimlResponse(
        `<Say voice="Polly.Aditi" language="${escapeXml(config.greeting_language)}">${escapeXml(
          `${shop.name} is currently closed and after-hours orders are disabled. Please call during store hours: ${shop.opening_hours}.`
        )}</Say><Hangup/>`
      );
    }

    const actionUrl = `${url.origin}${url.pathname}?shopId=${encodeURIComponent(shopId)}`;

    // First ring: greet caller and gather speech
    if (!speechResult) {
      await supabase.from("receptionist_calls").upsert(
        {
          shop_id: shopId,
          call_sid: callSid,
          caller_phone: callerPhone,
          caller_name: "Phone Caller",
          channel: "twilio_phone",
          status: "in_progress",
          language: config.greeting_language,
          transcript: [],
          parsed_items: [],
        },
        { onConflict: "call_sid" }
      );

      const greeting = `Namaste! Welcome to ${shop.name}. I am your 24 7 AI receptionist. Please tell me what items and quantities you would like to order.`;
      return twimlResponse(
        `<Gather input="speech" language="${escapeXml(
          config.greeting_language
        )}" speechTimeout="auto" action="${escapeXml(actionUrl)}" method="POST">
  <Say voice="Polly.Aditi" language="${escapeXml(config.greeting_language)}">${escapeXml(greeting)}</Say>
</Gather>
<Say voice="Polly.Aditi" language="${escapeXml(config.greeting_language)}">I did not hear anything. Please call again anytime. Goodbye.</Say>
<Hangup/>`
      );
    }

    // Subsequent spoken turn: load call record & live inventory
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
      spokenText: speechResult,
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
          { role: "customer", text: speechResult, timestamp: nowIso },
          { role: "ai", text: aiTurn.replyText, timestamp: nowIso },
        ]
      : [];

    // Cancel call
    if (aiTurn.intent === "cancel_order") {
      await supabase
        .from("receptionist_calls")
        .update({
          status: "completed",
          transcript: updatedTranscript,
          parsed_items: [],
          ended_at: nowIso,
        })
        .eq("call_sid", callSid);
      return twimlResponse(
        `<Say voice="Polly.Aditi" language="${escapeXml(config.greeting_language)}">${escapeXml(
          aiTurn.replyText
        )}</Say><Hangup/>`
      );
    }

    // Auto-create order in Postgres when confirmed
    if (aiTurn.shouldPlaceOrder && nextItems.some((i) => i.inStock) && config.auto_create_orders) {
      const createdOrder = await createOrderFromReceptionistCall({
        supabase,
        shop,
        config,
        callSid,
        callerPhone,
        callerName: aiTurn.customerName || existingCall?.caller_name || "Phone Caller",
        orderType: aiTurn.orderType,
        deliveryAddress: aiTurn.deliveryAddress,
        items: nextItems,
        spokenText: speechResult,
      });

      await supabase
        .from("receptionist_calls")
        .update({
          status: "completed",
          caller_name: aiTurn.customerName || existingCall?.caller_name || "Phone Caller",
          parsed_items: nextItems,
          transcript: updatedTranscript,
          created_order_id: createdOrder?.id || null,
          ended_at: nowIso,
        })
        .eq("call_sid", callSid);

      const confirmMsg = createdOrder
        ? `Thank you! Your order number ${createdOrder.order_number} at ${shop.name} for total ${createdOrder.total} rupees is confirmed and sent to the shopkeeper. You will receive updates shortly. Goodbye!`
        : aiTurn.replyText;

      return twimlResponse(
        `<Say voice="Polly.Aditi" language="${escapeXml(config.greeting_language)}">${escapeXml(
          confirmMsg
        )}</Say><Hangup/>`
      );
    }

    // Otherwise update call state and continue listening for confirmation or more items
    await supabase
      .from("receptionist_calls")
      .upsert(
        {
          shop_id: shopId,
          call_sid: callSid,
          caller_phone: callerPhone,
          caller_name: aiTurn.customerName || existingCall?.caller_name || "Phone Caller",
          channel: "twilio_phone",
          status: "in_progress",
          language: config.greeting_language,
          parsed_items: nextItems,
          transcript: updatedTranscript,
        },
        { onConflict: "call_sid" }
      );

    return twimlResponse(
      `<Gather input="speech" language="${escapeXml(
        config.greeting_language
      )}" speechTimeout="auto" action="${escapeXml(actionUrl)}" method="POST">
  <Say voice="Polly.Aditi" language="${escapeXml(config.greeting_language)}">${escapeXml(
        aiTurn.replyText
      )}</Say>
</Gather>
<Say voice="Polly.Aditi" language="${escapeXml(config.greeting_language)}">Thank you for calling ${escapeXml(
        shop.name
      )}. Goodbye.</Say>
<Hangup/>`
    );
  } catch (err) {
    console.error("receptionist-twilio-voice error:", err);
    return twimlResponse(
      `<Say voice="Polly.Aditi" language="en-IN">Sorry, there was a temporary issue. Please try again shortly.</Say><Hangup/>`
    );
  }
});
