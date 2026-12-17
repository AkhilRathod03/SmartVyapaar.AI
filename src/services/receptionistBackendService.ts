import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabaseClient';
import { Order, OrderStatus } from '../types';

export interface ReceptionistConfig {
  shop_id: string;
  is_live: boolean;
  greeting_language: 'en-IN' | 'te-IN' | 'hi-IN';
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

export interface ReceptionistBackendStatus {
  databaseConnected: boolean;
  hasGeminiKey: boolean;
  hasTwilioConfig: boolean;
  twilioPhoneDisplay: string | null;
  webhookUrl: string;
}

export interface ReceptionistCallRecord {
  id: string;
  shop_id: string;
  call_sid: string;
  caller_phone: string;
  caller_name: string;
  channel: 'twilio_phone' | 'web_voice';
  status: 'ringing' | 'in_progress' | 'completed' | 'offline_rejected' | 'failed';
  language: string;
  transcript: Array<{ role: 'customer' | 'ai'; text: string; timestamp: string }>;
  parsed_items: Array<{
    productId: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    unit: string;
    availableQuantity: number;
    inStock: boolean;
  }>;
  created_order_id?: string | null;
  started_at: string;
  ended_at?: string | null;
}

async function callEdgeFunction<T>(fnName: string, payload: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${fnName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Edge function ${fnName} failed (${res.status})`);
  }
  return data as T;
}

export function mapCloudOrderRowToOrder(row: any): Order {
  const createdDate = row.created_at ? new Date(row.created_at) : new Date();
  const createdLabel = `Today, ${createdDate.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })}`;

  return {
    id: row.id,
    orderNumber: row.order_number,
    shopId: row.shop_id,
    shopName: row.shop_name,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    deliveryAddress: row.delivery_address || undefined,
    orderType: row.order_type === 'pickup' ? 'pickup' : 'delivery',
    items: Array.isArray(row.items) ? row.items : [],
    subtotal: Number(row.subtotal || 0),
    deliveryFee: Number(row.delivery_fee || 0),
    total: Number(row.total || 0),
    status: (row.status || 'request_sent') as OrderStatus,
    createdAt: createdLabel,
    estimatedTime: row.estimated_time || 'Waiting for store confirmation',
    notes: row.notes || undefined,
    statusNotes: row.status_notes || undefined,
    prepDurationMinutes: row.prep_duration_minutes || undefined,
    prepDeadline: row.prep_deadline ? Number(row.prep_deadline) : undefined,
    waitingPartnerStartTime: row.waiting_partner_start_time
      ? Number(row.waiting_partner_start_time)
      : undefined,
    paymentMethod: row.payment_method || 'cash',
    paymentStatus: row.payment_status || 'pending',
    orderSource: row.order_source || 'IMPULX AI Voice/Text',
    statusHistory: Array.isArray(row.status_history) ? row.status_history : [],
    voiceLog: Array.isArray(row.voice_log) ? row.voice_log : [],
  };
}

class ReceptionistBackendService {
  public async getStatus(shopId: string): Promise<{
    config: ReceptionistConfig | null;
    backendStatus: ReceptionistBackendStatus;
  }> {
    return callEdgeFunction('receptionist-control', {
      action: 'get_status',
      shopId,
    });
  }

  public async toggleLive(shopId: string, isLive: boolean): Promise<ReceptionistConfig> {
    const res = await callEdgeFunction<{ ok: boolean; config: ReceptionistConfig }>(
      'receptionist-control',
      {
        action: 'toggle_live',
        shopId,
        isLive,
      }
    );
    return res.config;
  }

  public async updatePrivacySettings(
    shopId: string,
    updates: Partial<Omit<ReceptionistConfig, 'shop_id' | 'is_live'>>
  ): Promise<ReceptionistConfig> {
    const res = await callEdgeFunction<{ ok: boolean; config: ReceptionistConfig }>(
      'receptionist-control',
      {
        action: 'update_privacy',
        shopId,
        ...updates,
      }
    );
    return res.config;
  }

  public async fetchCalls(shopId: string): Promise<ReceptionistCallRecord[]> {
    const { data, error } = await supabase
      .from('receptionist_calls')
      .select('*')
      .eq('shop_id', shopId)
      .order('started_at', { ascending: false })
      .limit(25);
    if (error) {
      console.error('Failed to fetch receptionist calls:', error);
      return [];
    }
    return (data || []) as ReceptionistCallRecord[];
  }

  public async fetchOrders(shopId: string): Promise<Order[]> {
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('shop_id', shopId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) {
      console.error('Failed to fetch cloud orders:', error);
      return [];
    }
    return (data || []).map(mapCloudOrderRowToOrder);
  }

  public async fetchInventory(
    shopId: string
  ): Promise<Array<{ id: string; quantity: number; status: 'in_stock' | 'low_stock' | 'out_of_stock' }>> {
    const { data, error } = await supabase
      .from('inventory_items')
      .select('id, quantity, status')
      .eq('shop_id', shopId);
    if (error) return [];
    return (data || []) as Array<{
      id: string;
      quantity: number;
      status: 'in_stock' | 'low_stock' | 'out_of_stock';
    }>;
  }

  public async syncOrderStatusToCloud(params: {
    orderId: string;
    status: OrderStatus;
    spokenText?: string;
    prepMinutes?: number;
    rejectReason?: string;
  }): Promise<{ ok: boolean; smsSent?: boolean }> {
    try {
      return await callEdgeFunction('receptionist-control', {
        action: 'shopkeeper_order_action',
        ...params,
      });
    } catch (err) {
      console.warn('Cloud order sync skipped/failed:', err);
      return { ok: false };
    }
  }

  public async startWebCall(params: {
    shopId: string;
    callSid: string;
    callerName: string;
    callerPhone: string;
  }): Promise<{ ok: boolean; offline?: boolean; blocked?: boolean; replyText: string; callSid: string }> {
    return callEdgeFunction('receptionist-ai-turn', {
      action: 'start_call',
      ...params,
    });
  }

  public async sendWebCallTurn(params: {
    shopId: string;
    callSid: string;
    callerName: string;
    callerPhone: string;
    spokenText: string;
  }): Promise<{
    ok: boolean;
    offline?: boolean;
    blocked?: boolean;
    callSid: string;
    intent?: string;
    usedGemini?: boolean;
    items?: ReceptionistCallRecord['parsed_items'];
    replyText: string;
    createdOrder?: any;
  }> {
    return callEdgeFunction('receptionist-ai-turn', {
      action: 'speech_turn',
      ...params,
    });
  }

  public async endWebCall(params: { shopId: string; callSid: string }): Promise<void> {
    await callEdgeFunction('receptionist-ai-turn', {
      action: 'end_call',
      ...params,
    });
  }

  public subscribeRealtime(
    shopId: string,
    handlers: {
      onConfigChange?: (config: ReceptionistConfig) => void;
      onCallChange?: (call: ReceptionistCallRecord) => void;
      onOrderUpsert?: (order: Order, eventType: 'INSERT' | 'UPDATE') => void;
      onInventoryChange?: () => void;
    }
  ): () => void {
    const channel = supabase
      .channel(`impulx-24x7-${shopId}-${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'receptionist_config',
          filter: `shop_id=eq.${shopId}`,
        },
        (payload) => {
          if (payload.new) {
            handlers.onConfigChange?.(payload.new as ReceptionistConfig);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'receptionist_calls',
          filter: `shop_id=eq.${shopId}`,
        },
        (payload) => {
          if (payload.new) {
            handlers.onCallChange?.(payload.new as ReceptionistCallRecord);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `shop_id=eq.${shopId}`,
        },
        (payload) => {
          if (payload.new && (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE')) {
            handlers.onOrderUpsert?.(
              mapCloudOrderRowToOrder(payload.new),
              payload.eventType
            );
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'inventory_items',
          filter: `shop_id=eq.${shopId}`,
        },
        () => {
          handlers.onInventoryChange?.();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }
}

export const receptionistBackend = new ReceptionistBackendService();
