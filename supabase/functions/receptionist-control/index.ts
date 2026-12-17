import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  CORS_HEADERS,
  getServiceClient,
  maskPhoneNumber,
  sendTwilioSMS,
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
    const action = String(body.action || "get_status");
    const shopId = String(body.shopId || "shop-1");
    const supabase = getServiceClient();

    if (action === "get_status") {
      const { data: config } = await supabase
        .from("receptionist_config")
        .select("*")
        .eq("shop_id", shopId)
        .single();

      const twilioNum = Deno.env.get("TWILIO_PHONE_NUMBER") || "";
      const url = new URL(req.url);
      const webhookUrl = `${url.origin}/functions/v1/receptionist-twilio-voice?shopId=${encodeURIComponent(shopId)}`;

      return jsonResponse({
        ok: true,
        config,
        backendStatus: {
          databaseConnected: true,
          hasGeminiKey: Boolean(Deno.env.get("GEMINI_API_KEY")),
          hasTwilioConfig: Boolean(
            Deno.env.get("TWILIO_ACCOUNT_SID") &&
              Deno.env.get("TWILIO_AUTH_TOKEN") &&
              twilioNum
          ),
          twilioPhoneDisplay: twilioNum ? maskPhoneNumber(twilioNum) : null,
          webhookUrl,
        },
      });
    }

    if (action === "toggle_live") {
      const isLive = Boolean(body.isLive);
      const nowIso = new Date().toISOString();
      const patch = isLive
        ? { is_live: true, activated_at: nowIso }
        : { is_live: false, deactivated_at: nowIso };

      const { data, error } = await supabase
        .from("receptionist_config")
        .upsert({ shop_id: shopId, ...patch }, { onConflict: "shop_id" })
        .select()
        .single();

      if (error) return jsonResponse({ error: error.message }, 500);
      return jsonResponse({ ok: true, config: data });
    }

    if (action === "update_privacy") {
      const allowedFields: Record<string, unknown> = {};
      const keys = [
        "greeting_language",
        "auto_create_orders",
        "max_concurrent_calls",
        "notify_sms_on_order",
        "notify_customer_confirmation",
        "store_call_transcripts",
        "mask_customer_phone",
        "require_voice_pin_for_reject",
        "allow_after_hours_orders",
        "blocked_numbers",
      ];
      for (const k of keys) {
        if (body[k] !== undefined) allowedFields[k] = body[k];
      }

      const { data, error } = await supabase
        .from("receptionist_config")
        .upsert({ shop_id: shopId, ...allowedFields }, { onConflict: "shop_id" })
        .select()
        .single();

      if (error) return jsonResponse({ error: error.message }, 500);
      return jsonResponse({ ok: true, config: data });
    }

    if (action === "shopkeeper_order_action") {
      const orderId = String(body.orderId || "");
      const status = String(body.status || "");
      const spokenText = String(body.spokenText || "");
      const prepMinutes = Number(body.prepMinutes || 5);
      const rejectReason = String(body.rejectReason || "Rejected by shopkeeper voice command");

      const { data: order, error: fetchErr } = await supabase
        .from("orders")
        .select("*")
        .eq("id", orderId)
        .single();

      if (fetchErr || !order) return jsonResponse({ error: "Order not found" }, 404);

      const nowIso = new Date().toISOString();
      const history = Array.isArray(order.status_history) ? [...order.status_history] : [];
      history.push({ status, timestamp: nowIso, note: `Updated via shopkeeper voice: ${status}` });

      const voiceLog = Array.isArray(order.voice_log) ? [...order.voice_log] : [];
      if (spokenText) {
        voiceLog.push({ timestamp: nowIso, speaker: "shopkeeper", text: spokenText, verifiedSpeaker: true });
      }

      const patch: Record<string, unknown> = {
        status,
        status_history: history,
        voice_log: voiceLog,
      };
      if (status === "preparing") {
        patch.prep_duration_minutes = prepMinutes;
        patch.prep_deadline = Date.now() + prepMinutes * 60 * 1000;
        patch.estimated_time = `Packing in progress (${prepMinutes} mins)`;
      } else if (status === "ready") {
        patch.waiting_partner_start_time = Date.now();
        patch.estimated_time = "Packed & ready for pickup";
      } else if (status === "waiting_for_partner") {
        patch.waiting_partner_start_time = order.waiting_partner_start_time || Date.now();
        patch.estimated_time = "Packed & waiting for delivery partner";
      } else if (status === "completed") {
        patch.payment_status = "completed";
        patch.estimated_time = "Handed over to customer ✅";
      } else if (status === "rejected") {
        patch.status_notes = rejectReason;
        patch.estimated_time = "Cancelled by store";
      }

      const { data: updated, error: updErr } = await supabase
        .from("orders")
        .update(patch)
        .eq("id", orderId)
        .select()
        .single();

      if (updErr) return jsonResponse({ error: updErr.message }, 500);

      // Notify customer via Postgres + Twilio SMS if enabled
      const { data: config } = await supabase
        .from("receptionist_config")
        .select("notify_customer_confirmation")
        .eq("shop_id", order.shop_id)
        .single();

      const msgText = `Update on Order #${order.order_number} from ${order.shop_name}: Status is now ${status.replace(/_/g, " ")}.`;
      let smsSent = false;
      if (config?.notify_customer_confirmation !== false && order.customer_phone) {
        smsSent = await sendTwilioSMS(order.customer_phone, msgText);
      }

      await supabase.from("customer_notifications").insert({
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        order_id: order.id,
        order_number: order.order_number,
        shop_id: order.shop_id,
        shop_name: order.shop_name,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone,
        type: status === "rejected" ? "rejected" : "general",
        title: `Order #${order.order_number} ${status.replace(/_/g, " ")}`,
        message_en: msgText,
        message_te: msgText,
        message_hi: msgText,
        sms_sent: smsSent,
      });

      return jsonResponse({ ok: true, order: updated, smsSent });
    }

    return jsonResponse({ error: `Unknown action: ${action}` }, 400);
  } catch (err) {
    console.error("receptionist-control error:", err);
    return jsonResponse({ error: String(err) }, 500);
  }
});
