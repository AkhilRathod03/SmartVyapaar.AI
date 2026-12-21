import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './supabaseClient';
import { InventoryItem, KhataTransaction, UnifiedOrderingMode } from '../types';

export interface BillingTurnAIResult {
  ok: boolean;
  usedGemini: boolean;
  intent:
    | 'add_items'
    | 'remove_items'
    | 'accept_bill'
    | 'partial_payment'
    | 'confirm_order'
    | 'direct_book_with_qr'
    | 'khata_request'
    | 'qa_response'
    | 'unknown';
  itemsToAdd: Array<{ productId: string; productName: string; quantity: number }>;
  itemsToRemove: string[];
  customerName?: string;
  spokenPaidAmount?: number;
  cashTendered?: number;
  paymentMethod?: 'cash' | 'upi';
  orderType?: 'delivery' | 'pickup';
  replyEn: string;
  replyTe: string;
  replyHi: string;
}

export interface QRVerificationSyncResult {
  ok: boolean;
  verificationId: string;
  paymentReference: string;
  verificationStatus: 'pending' | 'verified' | 'partial_khata';
  verified: boolean;
  verifiedAt?: string | null;
}

async function postAiTurn<T>(payload: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/receptionist-ai-turn`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Edge function failed (${res.status})`);
  }
  return data as T;
}

class ConversationalBillingService {
  /**
   * Calls the live Gemini 2.5 Flash Edge Function (server-side API key) to interpret
   * complex conversational Hindi, Telugu, or English billing requests against live inventory.
   */
  public async interpretBillingTurn(params: {
    spokenText: string;
    shopId: string;
    shopName: string;
    mode: UnifiedOrderingMode;
    language: 'en' | 'te' | 'hi';
    inventory: InventoryItem[];
    draftItems: Array<{ productName: string; quantity: number; unit: string; unitPrice: number }>;
    customerNames?: string[];
  }): Promise<BillingTurnAIResult | null> {
    try {
      return await postAiTurn<BillingTurnAIResult>({
        action: 'interpret_billing_turn',
        shopId: params.shopId,
        shopName: params.shopName,
        mode: params.mode,
        language: params.language,
        spokenText: params.spokenText,
        inventory: params.inventory.map((i) => ({
          id: i.id,
          productName: i.productName,
          category: i.category,
          price: i.price,
          quantity: i.quantity,
          unit: i.unit,
          minStockLevel: i.minStockLevel,
          status: i.status,
        })),
        draftItems: params.draftItems,
        customerNames: params.customerNames || [],
      });
    } catch (err) {
      console.warn('Cloud Gemini billing turn unavailable, preserving local engine:', err);
      return null;
    }
  }

  /**
   * Server-side Gemini query for Mana-AI Copilot when no local browser key is configured.
   */
  public async queryCopilotCloud(params: {
    question: string;
    shopId: string;
    shopName: string;
    language: 'en' | 'te' | 'hi';
    contextSummary: string;
  }): Promise<{ ok: boolean; usedGemini: boolean; answer: string } | null> {
    try {
      return await postAiTurn<{ ok: boolean; usedGemini: boolean; answer: string }>({
        action: 'copilot_query',
        shopId: params.shopId,
        shopName: params.shopName,
        language: params.language,
        question: params.question,
        contextSummary: params.contextSummary,
      });
    } catch (err) {
      console.warn('Cloud Copilot query unavailable, falling back to Smart Local Brain:', err);
      return null;
    }
  }

  /**
   * Records and verifies Smart QR payments and Khata balances cleanly in Supabase Postgres.
   */
  public async syncQrVerificationAndKhata(params: {
    id?: string;
    shopId: string;
    orderId?: string;
    orderNumber?: string;
    customerId?: string;
    customerName?: string;
    paymentReference: string;
    utrNumber?: string;
    paymentMethod: 'cash' | 'upi' | 'qr' | 'online';
    totalBill: number;
    paidAmount: number;
    cashChange?: number;
    remainingKhata?: number;
    verified: boolean;
    khataTxn?: KhataTransaction;
    khataQrReference?: string;
  }): Promise<QRVerificationSyncResult | null> {
    try {
      return await postAiTurn<QRVerificationSyncResult>({
        action: 'verify_qr_payment',
        id: params.id,
        shopId: params.shopId,
        orderId: params.orderId,
        orderNumber: params.orderNumber,
        customerId: params.customerId,
        customerName: params.customerName,
        paymentReference: params.paymentReference,
        utrNumber: params.utrNumber,
        paymentMethod: params.paymentMethod,
        totalBill: params.totalBill,
        paidAmount: params.paidAmount,
        cashChange: params.cashChange || 0,
        remainingKhata: params.remainingKhata || 0,
        verified: params.verified,
        khataEntry: params.khataTxn
          ? {
              id: params.khataTxn.id,
              customerId: params.khataTxn.customerId,
              customerName: params.khataTxn.customerName,
              billNumber: params.khataTxn.billNumber,
              qrReference: params.khataQrReference || params.paymentReference,
              debit: params.khataTxn.debit,
              credit: params.khataTxn.credit,
              remainingBalance: params.khataTxn.remainingBalance,
              paymentStatus: params.khataTxn.paymentStatus,
              paymentMethod: params.khataTxn.paymentMethod,
              notes: params.khataTxn.notes,
            }
          : undefined,
      });
    } catch (err) {
      console.warn('Cloud QR verification sync skipped (offline fallback preserved):', err);
      return null;
    }
  }
}

export const conversationalBilling = new ConversationalBillingService();
