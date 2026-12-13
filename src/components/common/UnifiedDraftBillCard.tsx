import React, { useState } from 'react';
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
} from 'lucide-react';
import { InvoiceRecord, Order, Shop, UnifiedDraftBill } from '../../types';
import { pdfService } from '../../services/pdfService';

interface UnifiedDraftBillCardProps {
  draft: UnifiedDraftBill;
  shop: Shop;
  onUpdateQuantity: (index: number, delta: number) => void;
  onRemoveItem: (index: number) => void;
  onChangeOrderType: (orderType: 'delivery' | 'pickup') => void;
  onChangeAddress: (address: string) => void;
  onChangeInstructions: (instructions: string) => void;
  onChangePaymentMethod: (method: 'cash' | 'upi' | 'qr' | 'online') => void;
  onChangeDiscount?: (discount: number) => void;
  onConfirmOrder: (paymentVerifiedOnline: boolean) => void;
  onCancelOrder: () => void;
  isSubmitting?: boolean;
  confirmedResult?: {
    mode: 'mode_a' | 'mode_b';
    order: Order;
    invoice?: InvoiceRecord;
  } | null;
  onNavigateTrack?: (orderId: string) => void;
  onStartNewOrder?: () => void;
}

export const UnifiedDraftBillCard: React.FC<UnifiedDraftBillCardProps> = ({
  draft,
  shop,
  onUpdateQuantity,
  onRemoveItem,
  onChangeOrderType,
  onChangeAddress,
  onChangeInstructions,
  onChangePaymentMethod,
  onChangeDiscount,
  onConfirmOrder,
  onCancelOrder,
  isSubmitting = false,
  confirmedResult,
  onNavigateTrack,
  onStartNewOrder,
}) => {
  const [isEditMode, setIsEditMode] = useState(false);
  const [onlineVerifiedChecked, setOnlineVerifiedChecked] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  if (confirmedResult) {
    const { order, invoice, mode } = confirmedResult;
    const handleShare = async () => {
      const summary = `${shop.name} | ${
        invoice ? `Invoice #${invoice.invoiceNumber}` : `Order #${order.orderNumber}`
      } | Items: ${order.items
        .map((i) => `${i.quantity}x ${i.productName}`)
        .join(', ')} | Total: Rs. ${order.total}`;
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
      <div className="p-3.5 rounded-2xl bg-emerald-950/90 border border-emerald-400/50 text-white space-y-3 shadow-lg">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-black tracking-wide uppercase text-emerald-300">
                {mode === 'mode_a' ? 'Bill Generated & Sale Saved' : 'Order Request Sent Successfully'}
              </h4>
              <p className="text-[11px] text-slate-200 font-bold">
                {invoice ? `Invoice #${invoice.invoiceNumber} • ` : ''}Order #{order.orderNumber}
              </p>
            </div>
          </div>
          <span className="text-sm font-black text-emerald-300">₹{order.total}</span>
        </div>

        <div className="text-[11px] bg-slate-900/80 rounded-xl p-2.5 border border-slate-800 space-y-1 text-slate-200">
          <div className="flex justify-between">
            <span>Store:</span>
            <span className="font-bold text-white">{order.shopName}</span>
          </div>
          <div className="flex justify-between">
            <span>Payment Status:</span>
            <span className="font-bold text-emerald-300 uppercase">
              {(order.paymentMethod || 'cash').toUpperCase()} ({order.paymentStatus || 'pending'})
            </span>
          </div>
          <div className="flex justify-between">
            <span>Source:</span>
            <span className="font-semibold text-cyan-300">{order.orderSource || 'IMPULX AI Voice/Text'}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => pdfService.generateOrderInvoicePDF(order, shop)}
            className="flex-1 py-2 px-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] flex items-center justify-center gap-1 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Invoice PDF</span>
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
          {mode === 'mode_b' && onNavigateTrack && (
            <button
              type="button"
              onClick={() => onNavigateTrack(order.id)}
              className="flex-1 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center gap-1 transition"
            >
              <span>Track Live Order</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {onStartNewOrder && (
            <button
              type="button"
              onClick={onStartNewOrder}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition"
            >
              New Session
            </button>
          )}
        </div>
      </div>
    );
  }

  if (draft.items.length === 0 && draft.missingItems.length === 0) {
    return null;
  }

  const requiresOnlineConfirmation =
    draft.mode === 'mode_a' && (draft.paymentMethod === 'upi' || draft.paymentMethod === 'online');

  return (
    <div className="rounded-2xl bg-slate-900 text-white border border-blue-500/40 shadow-xl overflow-hidden text-xs">
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-gradient-to-r from-blue-950 via-slate-900 to-emerald-950 border-b border-slate-700/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Receipt className="w-4 h-4 text-emerald-400 shrink-0" />
          <div>
            <span className="font-black text-[11px] tracking-wider uppercase text-emerald-300 block">
              {draft.mode === 'mode_a' ? 'Customer Order Summary (Draft Bill)' : 'Customer Home Order Summary'}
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
          <span>{isEditMode ? 'Done' : 'Edit Order'}</span>
        </button>
      </div>

      {/* Items Table */}
      <div className="p-3 space-y-2.5">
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
                    <span className="text-[9px] text-slate-400">
                      {it.brand ? `${it.brand} • ` : ''}
                      {it.unit}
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
              <strong>{draft.missingItems.join(', ')}</strong>. Switch stores above or pick another item.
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
                  placeholder="Delivery note (optional, e.g. leave at gate)"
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
                <span>Payment:</span>
              </span>
              <div className="flex gap-1 flex-wrap">
                {(
                  [
                    { id: 'cash', label: draft.mode === 'mode_a' ? 'Cash at Shop' : 'COD / Cash' },
                    { id: 'upi', label: 'UPI' },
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

            {requiresOnlineConfirmation && (
              <label className="flex items-start gap-2 p-2 rounded-xl bg-blue-950/60 border border-blue-500/40 text-[10px] text-blue-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlineVerifiedChecked}
                  onChange={(e) => setOnlineVerifiedChecked(e.target.checked)}
                  className="mt-0.5 rounded text-emerald-500"
                />
                <span>
                  Confirm payment provider receipt verified (never treat verbal claim alone as proof of payment).
                </span>
              </label>
            )}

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
              {draft.tax > 0 && (
                <div className="flex justify-between text-slate-300">
                  <span>Tax</span>
                  <span>₹{draft.tax}</span>
                </div>
              )}
              {draft.mode === 'mode_b' && draft.orderType === 'delivery' && (
                <div className="flex justify-between text-slate-300">
                  <span>Delivery Fee</span>
                  <span>{draft.deliveryFee === 0 ? 'FREE' : `₹${draft.deliveryFee}`}</span>
                </div>
              )}
              <div className="flex justify-between items-center pt-1.5 border-t border-slate-800 text-sm font-black text-white">
                <span>Final Payable</span>
                <span className="text-emerald-400">₹{draft.total}</span>
              </div>
            </div>

            {/* Confirm / Cancel Buttons */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isSubmitting || (requiresOnlineConfirmation && !onlineVerifiedChecked)}
                onClick={() => onConfirmOrder(onlineVerifiedChecked)}
                className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-md transition"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isSubmitting
                    ? 'Saving...'
                    : draft.mode === 'mode_a'
                    ? 'Confirm Order & Generate Bill'
                    : 'Confirm & Send Order'}
                </span>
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
          </div>
        )}
      </div>
    </div>
  );
};
