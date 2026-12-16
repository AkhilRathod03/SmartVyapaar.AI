import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  Trash2,
  Plus,
  Minus,
  Edit3,
  X,
  Truck,
  Store,
  MapPin,
  AlertTriangle,
  Download,
  Printer,
  Share2,
  ArrowRight,
  Receipt,
  CreditCard,
  QrCode,
  BookOpen,
  UserCheck,
} from 'lucide-react';
import { Customer, InvoiceRecord, Order, Shop, UnifiedDraftBill } from '../../types';
import { pdfService } from '../../services/pdfService';
import { qrService } from '../../services/qrService';
import { storage } from '../../services/storageService';

export interface SpotBillConfirmationResult {
  mode: 'mode_a' | 'mode_b';
  order: Order;
  invoice?: InvoiceRecord;
  orderQrDataUrl?: string;
  khataQrDataUrl?: string;
  khataQrReference?: string;
  paidAmount?: number;
  remainingKhataBalance?: number;
  isSpotQRBill?: boolean;
}

interface UnifiedDraftBillCardProps {
  draft: UnifiedDraftBill;
  shop: Shop;
  billAccepted?: boolean;
  spokenPaidPreset?: number | null;
  onAcceptTotalBill?: () => void;
  onResetBillAcceptance?: () => void;
  onChangeCustomer?: (customerId: string, customerName: string, customerPhone: string) => void;
  onUpdateQuantity: (index: number, delta: number) => void;
  onRemoveItem: (index: number) => void;
  onChangeOrderType: (orderType: 'delivery' | 'pickup') => void;
  onChangeAddress: (address: string) => void;
  onChangeInstructions: (instructions: string) => void;
  onChangePaymentMethod: (method: 'cash' | 'upi' | 'qr' | 'online') => void;
  onChangeDiscount?: (discount: number) => void;
  onFinalizeSpotQRBill: (paidNowAmount: number) => void;
  onConfirmHomeOrder?: (paymentVerifiedOnline: boolean) => void;
  onCancelOrder: () => void;
  isSubmitting?: boolean;
  confirmedResult?: SpotBillConfirmationResult | null;
  onNavigateTrack?: (orderId: string) => void;
  onStartNewOrder?: () => void;
}

export const UnifiedDraftBillCard: React.FC<UnifiedDraftBillCardProps> = ({
  draft,
  shop,
  billAccepted = false,
  spokenPaidPreset,
  onAcceptTotalBill,
  onResetBillAcceptance,
  onChangeCustomer,
  onUpdateQuantity,
  onRemoveItem,
  onChangeOrderType,
  onChangeAddress,
  onChangeInstructions,
  onChangePaymentMethod,
  onChangeDiscount,
  onFinalizeSpotQRBill,
  onConfirmHomeOrder,
  onCancelOrder,
  isSubmitting = false,
  confirmedResult,
  onNavigateTrack,
  onStartNewOrder,
}) => {
  const [isEditMode, setIsEditMode] = useState(false);
  const [spotPayMode, setSpotPayMode] = useState<'full' | 'partial' | 'khata'>('full');
  const [partialAmountInput, setPartialAmountInput] = useState<string>('');
  const [spotQrDataUrl, setSpotQrDataUrl] = useState<string>('');
  const [shareCopied, setShareCopied] = useState(false);
  const customers: Customer[] = storage.getCustomers();

  useEffect(() => {
    if (spokenPaidPreset !== undefined && spokenPaidPreset !== null) {
      if (spokenPaidPreset <= 0) {
        setSpotPayMode('khata');
        setPartialAmountInput('0');
      } else if (spokenPaidPreset < draft.total) {
        setSpotPayMode('partial');
        setPartialAmountInput(String(spokenPaidPreset));
      } else {
        setSpotPayMode('full');
      }
    }
  }, [spokenPaidPreset, draft.total]);

  const effectivePaidNow =
    spotPayMode === 'full'
      ? draft.total
      : spotPayMode === 'khata'
      ? 0
      : Math.min(draft.total, Math.max(0, Number(partialAmountInput) || 0));

  const effectiveRemainingKhata = Math.max(0, draft.total - effectivePaidNow);

  useEffect(() => {
    if (!billAccepted || draft.total <= 0) return;
    const qrAmount = effectivePaidNow > 0 ? effectivePaidNow : draft.total;
    qrService
      .generateBillPaymentQR({
        shopName: shop.name,
        phone: shop.phone,
        amount: qrAmount,
        billNumber: draft.draftId.slice(-6).toUpperCase(),
      })
      .then((res) => setSpotQrDataUrl(res.dataUrl));
  }, [billAccepted, draft.total, draft.draftId, effectivePaidNow, shop.name, shop.phone]);

  // STAGE 3: CONFIRMED BILL + ORDER QR + REMAINING KHATA QR
  if (confirmedResult) {
    const {
      order,
      invoice,
      mode,
      orderQrDataUrl,
      khataQrDataUrl,
      khataQrReference,
      paidAmount,
      remainingKhataBalance,
      isSpotQRBill,
    } = confirmedResult;

    const actualPaid = paidAmount !== undefined ? paidAmount : order.paidAmount ?? order.total;
    const actualRemaining =
      remainingKhataBalance !== undefined
        ? remainingKhataBalance
        : order.remainingKhataBalance || 0;

    const handleShare = async () => {
      const summary = `${shop.name} | ${
        invoice ? `Invoice #${invoice.invoiceNumber}` : `Order #${order.orderNumber}`
      } | Total: Rs. ${order.total} | Paid: Rs. ${actualPaid}${
        actualRemaining > 0 ? ` | Remaining Khata: Rs. ${actualRemaining}` : ''
      }`;
      if (navigator.share) {
        try {
          await navigator.share({
            title: invoice ? `Invoice #${invoice.invoiceNumber}` : `Order #${order.orderNumber}`,
            text: summary,
          });
          return;
        } catch {}
      }
      try {
        await navigator.clipboard.writeText(summary);
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 2000);
      } catch {}
    };

    return (
      <div className="p-3.5 rounded-2xl bg-emerald-950/95 border border-emerald-400/60 text-white space-y-3 shadow-lg">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-black tracking-wide uppercase text-emerald-300">
                {isSpotQRBill
                  ? 'Completed Bill Saved to Shopkeeper Sales'
                  : mode === 'mode_a'
                  ? 'Bill Generated & Sale Saved'
                  : 'Order Request Sent'}
              </h4>
              <p className="text-[11px] text-slate-200 font-bold">
                {invoice ? `Invoice #${invoice.invoiceNumber} • ` : ''}Order #{order.orderNumber}
              </p>
            </div>
          </div>
          <span className="text-sm font-black text-emerald-300">₹{order.total}</span>
        </div>

        {/* Paid vs Remaining Breakdown */}
        <div className="text-[11px] bg-slate-900/90 rounded-xl p-2.5 border border-slate-800 space-y-1 text-slate-200">
          <div className="flex justify-between">
            <span>Store:</span>
            <span className="font-bold text-white">{order.shopName}</span>
          </div>
          <div className="flex justify-between">
            <span>Total Amount Bill:</span>
            <span className="font-bold text-white">₹{order.total}</span>
          </div>
          <div className="flex justify-between">
            <span>Amount Paid on Spot:</span>
            <span className="font-black text-emerald-400">₹{actualPaid}</span>
          </div>
          {actualRemaining > 0 && (
            <div className="flex justify-between pt-1 border-t border-slate-800 text-purple-300 font-black">
              <span>Remaining Balance → Khata:</span>
              <span>₹{actualRemaining}</span>
            </div>
          )}
        </div>

        {/* Scannable Verified Order QR (Links directly to live bill showing Total Paid) */}
        {(orderQrDataUrl || order.qrCodeDataUrl) && (
          <div className="p-2.5 rounded-xl bg-white text-slate-900 flex items-center gap-3">
            <img
              src={orderQrDataUrl || order.qrCodeDataUrl}
              alt="Completed Order QR"
              className="w-20 h-20 rounded-lg border border-slate-200 shrink-0"
            />
            <div className="text-[11px] space-y-0.5">
              <span className="font-black text-emerald-800 uppercase block">
                Verified Order Bill QR
              </span>
              <p className="text-slate-600 leading-snug">
                Scan anytime to inspect itemized bill & confirm <strong>₹{actualPaid}</strong> paid.
              </p>
              <span className="text-[10px] font-bold text-slate-400 block">
                Ref: {order.qrReference || order.orderNumber}
              </span>
            </div>
          </div>
        )}

        {/* Unique Remaining Balance Khata QR Code */}
        {actualRemaining > 0 && khataQrDataUrl && (
          <div className="p-2.5 rounded-xl bg-purple-950/90 border border-purple-400/60 text-white flex items-center gap-3">
            <img
              src={khataQrDataUrl}
              alt="Unique Khata Balance QR"
              className="w-20 h-20 rounded-lg border border-purple-300 bg-white p-0.5 shrink-0"
            />
            <div className="text-[11px] space-y-0.5">
              <span className="font-black text-purple-200 uppercase flex items-center gap-1">
                <BookOpen className="w-3.5 h-3.5 text-purple-300" />
                <span>Unique Khata Balance QR</span>
              </span>
              <p className="text-purple-100 leading-snug">
                Remaining <strong>₹{actualRemaining}</strong> added to{' '}
                <strong>{order.customerName}'s</strong> Khata. Scan to view &amp; settle balance.
              </p>
              {khataQrReference && (
                <span className="text-[10px] font-bold text-purple-300 block">
                  {khataQrReference}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Sales PDF, Print & Share */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() =>
              pdfService.generateOrderInvoicePDF(
                order,
                shop,
                orderQrDataUrl || order.qrCodeDataUrl
              )
            }
            className="flex-1 py-2 px-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] flex items-center justify-center gap-1 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Sales Bill PDF (with QR)</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="py-2 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-[11px] flex items-center gap-1 border border-slate-700 transition"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="py-2 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-[11px] flex items-center gap-1 border border-slate-700 transition"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>{shareCopied ? 'Copied' : 'Share'}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 pt-1">
          {onNavigateTrack && (
            <button
              type="button"
              onClick={() => onNavigateTrack(order.id)}
              className="flex-1 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center gap-1 transition"
            >
              <span>Open Scannable Bill Page</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {onStartNewOrder && (
            <button
              type="button"
              onClick={onStartNewOrder}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition"
            >
              New Order
            </button>
          )}
        </div>
      </div>
    );
  }

  if (draft.items.length === 0 && draft.missingItems.length === 0) {
    return null;
  }

  // STAGE 2: CUSTOMER ACCEPTED TOTAL BILL -> SHOW ON-THE-SPOT SCAN & PAY QR + PARTIAL/KHATA OPTIONS
  if (billAccepted && draft.items.length > 0) {
    return (
      <div className="rounded-2xl bg-slate-900 text-white border-2 border-emerald-500/70 shadow-2xl overflow-hidden text-xs">
        <div className="px-3.5 py-2.5 bg-gradient-to-r from-emerald-900 via-slate-900 to-blue-950 border-b border-slate-700 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <span className="font-black text-[11px] uppercase tracking-wider text-emerald-300 block">
                Bill Accepted — Scan & Pay on the Spot
              </span>
              <span className="text-[10px] text-slate-300">{shop.name}</span>
            </div>
          </div>
          {onResetBillAcceptance && (
            <button
              type="button"
              onClick={onResetBillAcceptance}
              className="text-[10px] font-bold text-slate-300 hover:text-white underline"
            >
              Edit Items
            </button>
          )}
        </div>

        <div className="p-3.5 space-y-3">
          {/* Particular Customer Selector (so unpaid remainder goes to THIS customer's Khata) */}
          {onChangeCustomer && customers.length > 0 && (
            <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-300 shrink-0">
                <UserCheck className="w-3.5 h-3.5 text-purple-400" />
                <span>Khata Account:</span>
              </div>
              <select
                value={draft.customerId || customers[0].id}
                onChange={(e) => {
                  const picked = customers.find((c) => c.id === e.target.value);
                  if (picked) onChangeCustomer(picked.id, picked.name, picked.phone);
                }}
                className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold text-white focus:outline-none focus:ring-1 focus:ring-purple-400 cursor-pointer"
                aria-label="Select customer for Khata"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone}) • Existing Khata: ₹{c.khataBalance}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Spot Payment Mode Selector: Full / Partial / Full Khata */}
          <div className="space-y-1.5">
            <span className="text-[10px] font-bold text-slate-400 uppercase block">
              Select Spot Payment Amount (Total Bill: ₹{draft.total}):
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setSpotPayMode('full')}
                className={`py-2 px-2 rounded-xl font-black text-[11px] border transition ${
                  spotPayMode === 'full'
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                Pay Full ₹{draft.total}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSpotPayMode('partial');
                  if (!partialAmountInput) {
                    setPartialAmountInput(String(Math.max(10, Math.floor(draft.total / 2))));
                  }
                }}
                className={`py-2 px-2 rounded-xl font-black text-[11px] border transition ${
                  spotPayMode === 'partial'
                    ? 'bg-purple-600 text-white border-purple-400'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                Pay Partial + Khata
              </button>
              <button
                type="button"
                onClick={() => setSpotPayMode('khata')}
                className={`py-2 px-2 rounded-xl font-black text-[11px] border transition ${
                  spotPayMode === 'khata'
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                ₹0 Now (Khata)
              </button>
            </div>
          </div>

          {spotPayMode === 'partial' && (
            <div className="p-2.5 rounded-xl bg-purple-950/60 border border-purple-500/40 space-y-1.5">
              <label className="text-[11px] font-bold text-purple-200 block">
                Enter Amount Paying Now on the Spot (₹):
              </label>
              <input
                type="number"
                min={1}
                max={Math.max(1, draft.total - 1)}
                value={partialAmountInput}
                onChange={(e) => setPartialAmountInput(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-purple-400 text-white font-black text-sm focus:outline-none focus:ring-2 focus:ring-purple-400"
              />
              <p className="text-[10px] text-purple-200">
                Remaining <strong>₹{effectiveRemainingKhata}</strong> will be recorded in Customer Khata with a unique Khata QR code.
              </p>
            </div>
          )}

          {/* Live Scannable Spot Payment QR Code */}
          {effectivePaidNow > 0 && spotQrDataUrl && (
            <div className="bg-white rounded-2xl p-3 text-slate-900 flex flex-col items-center text-center space-y-1.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
                Scan QR to Pay ₹{effectivePaidNow} on the Spot
              </span>
              <img
                src={spotQrDataUrl}
                alt="Spot Bill Payment QR"
                className="w-40 h-40 rounded-xl border border-slate-200 shadow-sm"
              />
              <span className="text-[11px] font-bold text-slate-700">
                {shop.name} • UPI / Cash Counter
              </span>
            </div>
          )}

          {/* Summary Strip */}
          <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1 text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-400">Accepted Total Bill:</span>
              <span className="font-bold text-white">₹{draft.total}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-emerald-300 font-bold">Paying Now on Spot:</span>
              <span className="font-black text-emerald-400">₹{effectivePaidNow}</span>
            </div>
            {effectiveRemainingKhata > 0 && (
              <div className="flex justify-between text-purple-300 font-bold">
                <span>Remaining → Khata (+ Unique QR):</span>
                <span>₹{effectiveRemainingKhata}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => onFinalizeSpotQRBill(effectivePaidNow)}
              className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-md transition"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {isSubmitting
                  ? 'Saving Bill & Sales PDF...'
                  : effectiveRemainingKhata > 0
                  ? `Confirm Paid ₹${effectivePaidNow} & Send ₹${effectiveRemainingKhata} to Khata`
                  : `Confirm Paid ₹${effectivePaidNow} & Save Sales Bill`}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // STAGE 1: PREPARED LIST OF ITEMS + TOTAL AMOUNT (Customer must explicitly ACCEPT before billing/QR)
  return (
    <div className="rounded-2xl bg-slate-900 text-white border border-blue-500/40 shadow-xl overflow-hidden text-xs">
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-gradient-to-r from-blue-950 via-slate-900 to-emerald-950 border-b border-slate-700/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Receipt className="w-4 h-4 text-emerald-400 shrink-0" />
          <div>
            <span className="font-black text-[11px] tracking-wider uppercase text-emerald-300 block">
              Prepared Order List & Total Bill
            </span>
            <span className="text-[10px] text-slate-300 truncate block max-w-[230px]">
              {shop.name}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsEditMode(!isEditMode)}
          className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold flex items-center gap-1 border border-slate-700 transition"
        >
          <Edit3 className="w-3 h-3 text-cyan-300" />
          <span>{isEditMode ? 'Done' : 'Edit Items'}</span>
        </button>
      </div>

      {/* Items Table */}
      <div className="p-3 space-y-2.5">
        {onChangeCustomer && customers.length > 0 && (
          <div className="p-2 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-300 shrink-0">
              <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Customer:</span>
            </div>
            <select
              value={draft.customerId || customers[0].id}
              onChange={(e) => {
                const picked = customers.find((c) => c.id === e.target.value);
                if (picked) onChangeCustomer(picked.id, picked.name, picked.phone);
              }}
              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-bold text-white focus:outline-none focus:ring-1 focus:ring-emerald-400 cursor-pointer"
              aria-label="Select Customer"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (Khata Due: ₹{c.khataBalance})
                </option>
              ))}
            </select>
          </div>
        )}

        {draft.items.length > 0 && (
          <div className="rounded-xl bg-slate-950/60 border border-slate-800 overflow-hidden">
            <div className="grid grid-cols-12 px-2.5 py-1.5 text-[10px] font-bold text-slate-400 border-b border-slate-800 uppercase">
              <span className="col-span-5">Product</span>
              <span className="col-span-3 text-center">Qty</span>
              <span className="col-span-2 text-right">Rate</span>
              <span className="col-span-2 text-right">Total</span>
            </div>
            <div className="divide-y divide-slate-800/80 max-h-36 overflow-y-auto">
              {draft.items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 items-center px-2.5 py-2 text-[11px] gap-1">
                  <div className="col-span-5 pr-1">
                    <span className="font-bold text-white block leading-tight">
                      {it.productName.split('(')[0].trim()}
                    </span>
                    <span className="text-[9px] text-emerald-400">
                      Stock: {it.availableStock} {it.unit}
                    </span>
                  </div>

                  <div className="col-span-3 flex items-center justify-center gap-1">
                    {isEditMode ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(idx, -1)}
                          className="w-5 h-5 rounded bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-white"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-black text-emerald-300 w-5 text-center">
                          {it.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(idx, 1)}
                          disabled={it.quantity >= it.availableStock}
                          className="w-5 h-5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 flex items-center justify-center text-white"
                          aria-label="Increase quantity"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </>
                    ) : (
                      <span className="font-bold text-slate-200">
                        {it.quantity} {it.unit}
                      </span>
                    )}
                  </div>

                  <span className="col-span-2 text-right text-slate-300">₹{it.unitPrice}</span>
                  <div className="col-span-2 flex items-center justify-end gap-1">
                    <span className="font-black text-emerald-300">₹{it.totalPrice}</span>
                    {isEditMode && (
                      <button
                        type="button"
                        onClick={() => onRemoveItem(idx)}
                        className="text-rose-400 hover:text-rose-300 p-0.5"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Unavailable items warning */}
        {draft.missingItems.length > 0 && (
          <div className="p-2 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-200 text-[11px] flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Not available in <strong>{shop.name}</strong>'s live stock:{' '}
              <strong>{draft.missingItems.join(', ')}</strong>.
            </span>
          </div>
        )}

        {/* Mode B Delivery / Pickup + Address */}
        {draft.mode === 'mode_b' && draft.items.length > 0 && (
          <div className="p-2.5 rounded-xl bg-slate-800/70 border border-slate-700 space-y-2">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!shop.isDeliveryAvailable}
                onClick={() => onChangeOrderType('delivery')}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 border transition ${
                  draft.orderType === 'delivery'
                    ? 'bg-emerald-600 text-white border-emerald-500'
                    : 'bg-slate-900 text-slate-300 border-slate-700 disabled:opacity-40'
                }`}
              >
                <Truck className="w-3.5 h-3.5" />
                <span>{shop.isDeliveryAvailable ? 'Home Delivery' : 'No Delivery'}</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeOrderType('pickup')}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 border transition ${
                  draft.orderType === 'pickup'
                    ? 'bg-blue-600 text-white border-blue-500'
                    : 'bg-slate-900 text-slate-300 border-slate-700'
                }`}
              >
                <Store className="w-3.5 h-3.5" />
                <span>Store Pickup</span>
              </button>
            </div>

            {draft.orderType === 'delivery' ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1 text-[10px] text-slate-300">
                  <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                  <input
                    type="text"
                    value={draft.deliveryAddress}
                    onChange={(e) => onChangeAddress(e.target.value)}
                    placeholder="Enter delivery address..."
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
                <input
                  type="text"
                  value={draft.deliveryInstructions || ''}
                  onChange={(e) => onChangeInstructions(e.target.value)}
                  placeholder="Delivery note (optional)"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[10px] text-slate-200 focus:outline-none"
                />
              </div>
            ) : (
              <p className="text-[10px] text-slate-300 flex items-start gap-1.5">
                <MapPin className="w-3 h-3 text-blue-400 shrink-0 mt-0.5" />
                <span>Pickup Address: {shop.address}</span>
              </p>
            )}
          </div>
        )}

        {/* Payment Method & Totals Breakdown */}
        {draft.items.length > 0 && (
          <div className="space-y-2 pt-1 border-t border-slate-800">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                <CreditCard className="w-3 h-3 text-cyan-400" />
                <span>Method:</span>
              </span>
              <div className="flex gap-1 flex-wrap">
                {(
                  [
                    { id: 'upi', label: 'UPI / QR Spot' },
                    { id: 'cash', label: 'Cash' },
                    { id: 'online', label: 'Online' },
                  ] as const
                ).map((pm) => (
                  <button
                    key={pm.id}
                    type="button"
                    onClick={() => onChangePaymentMethod(pm.id)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
                      draft.paymentMethod === pm.id
                        ? 'bg-blue-600 text-white border-blue-400'
                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                    }`}
                  >
                    {pm.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Financials */}
            <div className="bg-slate-950/70 rounded-xl p-2.5 border border-slate-800 space-y-1 text-[11px]">
              <div className="flex justify-between text-slate-300">
                <span>Subtotal</span>
                <span>₹{draft.subtotal}</span>
              </div>
              {(draft.discount > 0 || (isEditMode && draft.mode === 'mode_a')) && (
                <div className="flex justify-between items-center text-emerald-300">
                  <span>Discount</span>
                  {isEditMode && draft.mode === 'mode_a' && onChangeDiscount ? (
                    <input
                      type="number"
                      min={0}
                      max={draft.subtotal}
                      value={draft.discount}
                      onChange={(e) => onChangeDiscount(Number(e.target.value) || 0)}
                      className="w-16 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-right text-[11px] text-white"
                    />
                  ) : (
                    <span>-₹{draft.discount}</span>
                  )}
                </div>
              )}
              {draft.mode === 'mode_b' && draft.orderType === 'delivery' && (
                <div className="flex justify-between text-slate-300">
                  <span>Delivery Fee</span>
                  <span>{draft.deliveryFee === 0 ? 'FREE' : `₹${draft.deliveryFee}`}</span>
                </div>
              )}
              <div className="flex justify-between items-center pt-1.5 border-t border-slate-800 text-sm font-black text-white">
                <span>Total Amount</span>
                <span className="text-emerald-400">₹{draft.total}</span>
              </div>
            </div>

            {/* Customer Must Accept Total Amount Bill First */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => onAcceptTotalBill?.()}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-md transition"
                >
                  <QrCode className="w-4 h-4" />
                  <span>Accept ₹{draft.total} Bill & Prepare QR</span>
                </button>
                <button
                  type="button"
                  onClick={onCancelOrder}
                  className="p-2.5 rounded-xl bg-slate-800 hover:bg-rose-950/80 text-slate-300 hover:text-rose-300 border border-slate-700 transition"
                  title="Cancel Order Draft"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {draft.mode === 'mode_b' && onConfirmHomeOrder && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => onConfirmHomeOrder(false)}
                  className="w-full py-1.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[11px] border border-slate-700 transition"
                >
                  Or Send as Store Approval Request (Pay on Delivery)
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
