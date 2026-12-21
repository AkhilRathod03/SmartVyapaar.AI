import React, { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  BookOpen,
  ArrowRight,
  PhoneCall,
  QrCode,
  CheckCircle2,
  AlertCircle,
  Store,
  DollarSign,
  Calendar,
  CreditCard,
  X,
  Share2,
  Clock,
  Sparkles,
  Download,
  Receipt,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react';
import { storage } from '../../services/storageService';
import { qrService } from '../../services/qrService';
import { pdfService } from '../../services/pdfService';
import { Customer, KhataTransaction, Shop } from '../../types';
import { useLanguage } from '../../context/LanguageContext';

export const CustomerKhataPage: React.FC = () => {
  const { language, t } = useLanguage();
  const [searchParams] = useSearchParams();
  const customerParam = searchParams.get('customer');
  const txnParam = searchParams.get('txn');
  const dueParam = searchParams.get('due');
  const refParam = searchParams.get('ref');

  const [customers, setCustomers] = useState<Customer[]>(() => storage.getCustomers());
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    customerParam || 'cust-1'
  );
  const [khataRecords, setKhataRecords] = useState<KhataTransaction[]>([]);
  const [shops, setShops] = useState<Shop[]>(() => storage.getShops());

  // Segregated Tab: 'all' | 'due' | 'paid'
  const [activeTab, setActiveTab] = useState<'due' | 'paid' | 'all'>('due');

  // Customer Khata QR Code
  const [customerQRDataUrl, setCustomerQRDataUrl] = useState<string>('');
  const [showQRModal, setShowQRModal] = useState(false);

  // Settlement Modal
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedShopForPayment, setSelectedShopForPayment] = useState<Shop | null>(null);
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'cash' | 'bank_transfer'>('upi');
  const [paymentSuccessMsg, setPaymentSuccessMsg] = useState<string | null>(null);

  const activeCustomer =
    customers.find((c) => c.id === selectedCustomerId) || customers[0];

  const primaryShop = shops[0] || storage.getShops()[0];

  const refreshData = () => {
    setCustomers(storage.getCustomers());
    setShops(storage.getShops());
    if (activeCustomer) {
      setKhataRecords(storage.getKhata(undefined, activeCustomer.id));
    }
  };

  useEffect(() => {
    if (customerParam) {
      setSelectedCustomerId(customerParam);
    }
  }, [customerParam]);

  useEffect(() => {
    refreshData();
    const unsub = storage.subscribe(refreshData);
    return () => unsub();
  }, [selectedCustomerId, activeCustomer?.id]);

  // Generate Customer Khata QR
  useEffect(() => {
    let active = true;
    if (activeCustomer) {
      qrService.generateCustomerKhataQR(activeCustomer.id).then((res) => {
        if (active) setCustomerQRDataUrl(res.dataUrl);
      });
    }
    return () => {
      active = false;
    };
  }, [activeCustomer?.id]);

  // Segregated lists
  const dueTransactions = khataRecords.filter((r) => r.debit > 0 && r.paymentStatus !== 'paid');
  const paidTransactions = khataRecords.filter((r) => r.credit > 0 || r.paymentStatus === 'paid');

  const displayedTransactions =
    activeTab === 'due'
      ? dueTransactions
      : activeTab === 'paid'
      ? paidTransactions
      : khataRecords;

  const totalDebit = khataRecords.reduce((sum, r) => sum + r.debit, 0);
  const totalCredit = khataRecords.reduce((sum, r) => sum + r.credit, 0);
  const totalOutstanding = activeCustomer ? activeCustomer.khataBalance : 0;

  // Open Payment modal
  const handleOpenPayment = (shop: Shop, balance: number) => {
    setSelectedShopForPayment(shop);
    setPaymentAmount(balance > 0 ? balance : 500);
    setShowPaymentModal(true);
  };

  // Confirm payment settlement
  const handleConfirmSettlement = () => {
    if (!activeCustomer || paymentAmount <= 0) return;
    const targetShop = selectedShopForPayment || primaryShop;

    const receipt = storage.recordKhataPayment(
      targetShop.id,
      activeCustomer.id,
      paymentAmount,
      paymentMethod,
      `Settled via Customer Khata Portal (${paymentMethod.toUpperCase()})`
    );

    setShowPaymentModal(false);
    setPaymentSuccessMsg(
      language === 'te'
        ? `₹${paymentAmount} చెల్లింపు విజయవంతంగా రికార్డ్ చేయబడింది! రసీదు: ${receipt.receiptNumber}`
        : `Payment of ₹${paymentAmount} recorded! Receipt: ${receipt.receiptNumber}. Remaining balance updated.`
    );

    setTimeout(() => {
      setPaymentSuccessMsg(null);
    }, 5000);
  };

  const handleDownloadPDF = () => {
    if (!activeCustomer) return;
    pdfService.generateCustomerStatement(activeCustomer, khataRecords, primaryShop);
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Top Header Card */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 text-white rounded-3xl p-6 sm:p-8 shadow-md border border-slate-700/60 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 text-slate-950 flex items-center justify-center font-black shadow-lg shrink-0">
              <BookOpen className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black tracking-tight">
                  {language === 'te' ? 'డిజిటల్ ఖాతా పుస్తకం & చెల్లింపులు' : 'Customer Digital Khata & Pay'}
                </h1>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded-full">
                  Verified
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1 max-w-xl leading-relaxed">
                Check itemized credit purchases, separate paid vs due transactions, and settle balances instantly via UPI or Cash.
              </p>
            </div>
          </div>

          {/* Account Profile Switcher */}
          <div className="bg-slate-800/90 border border-slate-700 p-2.5 rounded-2xl self-start md:self-auto min-w-[220px]">
            <span className="text-[10px] text-slate-400 uppercase font-black block mb-1">
              Customer Account:
            </span>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="w-full bg-slate-900 text-white text-xs font-bold py-1.5 px-2.5 rounded-xl border border-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.locality} • ₹{c.khataBalance} Due)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Scanned Unique Khata QR Reference Banner */}
        {(refParam || txnParam) && activeCustomer && (
          <div className="p-4 bg-purple-50 border-2 border-purple-400 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-purple-950 shadow-sm">
            <div className="flex items-start gap-3">
              <QrCode className="w-5 h-5 text-purple-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-black text-sm text-purple-900">
                  Verified Khata QR Bill {refParam ? `• ${refParam}` : ''}
                </div>
                <p className="text-purple-800 mt-0.5">
                  Account: <strong>{activeCustomer.name}</strong>
                  {dueParam ? ` • Bill Due: ₹${dueParam}` : ''} • Total Outstanding: ₹
                  {totalOutstanding.toLocaleString('en-IN')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                handleOpenPayment(
                  primaryShop,
                  dueParam ? Math.max(1, Number(dueParam) || totalOutstanding) : totalOutstanding
                )
              }
              className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-black text-xs transition shrink-0"
            >
              Settle Scanned Khata Due →
            </button>
          </div>
        )}

        {/* Payment Success Alert */}
        {paymentSuccessMsg && (
          <div className="p-4 bg-emerald-50 border-2 border-emerald-400 rounded-2xl flex items-center gap-3 text-xs text-emerald-950 font-bold shadow-sm animate-fadeIn">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span className="flex-1">{paymentSuccessMsg}</span>
          </div>
        )}

        {/* CUSTOMER KHATA QR & OUTSTANDING CARD */}
        <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-5">
            <div className="relative group cursor-pointer" onClick={() => setShowQRModal(true)}>
              {customerQRDataUrl ? (
                <img
                  src={customerQRDataUrl}
                  alt="Customer Khata QR"
                  className="w-24 h-24 rounded-2xl p-1 bg-slate-50 border border-slate-200 shadow-sm"
                />
              ) : (
                <div className="w-24 h-24 rounded-2xl bg-slate-100 flex items-center justify-center text-xs font-bold">
                  Loading QR
                </div>
              )}
              <div className="absolute inset-0 bg-slate-900/40 rounded-2xl opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white text-[10px] font-bold">
                Tap to Zoom
              </div>
            </div>

            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Customer Digital Ledger Profile
              </span>
              <h2 className="text-xl font-black text-slate-900">{activeCustomer.name}</h2>
              <p className="text-xs text-slate-500">
                {activeCustomer.phone} • {activeCustomer.locality}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <button
                  onClick={() => setShowQRModal(true)}
                  className="text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg border border-emerald-200 flex items-center gap-1 transition"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>View Scannable QR</span>
                </button>
                <button
                  onClick={handleDownloadPDF}
                  className="text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-lg flex items-center gap-1 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>PDF Statement</span>
                </button>
              </div>
            </div>
          </div>

          <div className="text-right self-stretch md:self-auto flex flex-col justify-center items-end bg-rose-50/60 p-4 rounded-2xl border border-rose-100">
            <span className="text-xs font-bold text-slate-500 uppercase">Total Outstanding Balance</span>
            <div className="text-3xl font-black text-rose-600 my-0.5">
              ₹{totalOutstanding.toLocaleString('en-IN')}
            </div>
            <button
              onClick={() => handleOpenPayment(primaryShop, totalOutstanding)}
              className="mt-2 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-md transition flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Settle / Make Payment</span>
            </button>
          </div>
        </div>

        {/* 3 Metric Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Total Credit Given (Debits)
              </span>
              <div className="text-2xl font-black text-slate-900 mt-1">₹{totalDebit.toLocaleString('en-IN')}</div>
              <span className="text-[10px] text-slate-400 font-medium">{dueTransactions.length} pending items</span>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
              <ArrowDownLeft className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Total Paid / Settled (Credits)
              </span>
              <div className="text-2xl font-black text-emerald-600 mt-1">₹{totalCredit.toLocaleString('en-IN')}</div>
              <span className="text-[10px] text-slate-400 font-medium">{paidTransactions.length} payments recorded</span>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
              <ArrowUpRight className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Net Remaining Balance
              </span>
              <div className="text-2xl font-black text-rose-600 mt-1">₹{totalOutstanding.toLocaleString('en-IN')}</div>
              <span className="text-[10px] text-slate-400 font-medium">To be cleared</span>
            </div>
            <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center font-bold">
              <CreditCard className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* STRICTLY SEPARATE TRANSACTION TABS: DUE vs PAID */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="font-black text-slate-900 text-base">Transaction Ledger</h3>
              <p className="text-xs text-slate-500">
                Itemized view of credit purchases and official payment settlements.
              </p>
            </div>

            <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
              <button
                onClick={() => setActiveTab('due')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black transition ${
                  activeTab === 'due'
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                DUE TRANSACTIONS ({dueTransactions.length})
              </button>

              <button
                onClick={() => setActiveTab('paid')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black transition ${
                  activeTab === 'paid'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                PAID TRANSACTIONS ({paidTransactions.length})
              </button>

              <button
                onClick={() => setActiveTab('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  activeTab === 'all'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ALL ({khataRecords.length})
              </button>
            </div>
          </div>

          {/* Transactions List */}
          {displayedTransactions.length === 0 ? (
            <div className="py-12 text-center text-slate-400 space-y-2">
              <Receipt className="w-10 h-10 mx-auto text-slate-300" />
              <p className="text-xs font-bold">No transactions in this view</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {displayedTransactions.map((tx) => {
                const isDebit = tx.debit > 0 && tx.credit === 0;

                return (
                  <div
                    key={tx.id}
                    className={`p-3.5 rounded-2xl border transition flex items-center justify-between gap-4 ${
                      isDebit
                        ? 'bg-rose-50/40 border-rose-200'
                        : 'bg-emerald-50/40 border-emerald-200'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center font-black shrink-0 ${
                          isDebit ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {isDebit ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                      </div>

                      <div>
                        <div className="font-bold text-slate-900 text-xs">
                          {tx.itemDescription}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                          <span>{tx.date}</span>
                          {tx.receiptNumber && (
                            <span className="font-semibold text-emerald-800 bg-emerald-100/70 px-1.5 py-0.2 rounded">
                              Receipt: #{tx.receiptNumber}
                            </span>
                          )}
                          {tx.notes && <span>• {tx.notes}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`font-black text-sm ${
                          isDebit ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {isDebit ? `+ ₹${tx.debit}` : `- ₹${tx.credit}`}
                      </div>
                      <span className="text-[10px] text-slate-400 block font-semibold">
                        Bal: ₹{tx.remainingBalance}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* CUSTOMER KHATA QR MODAL */}
      {showQRModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-slate-200 text-center space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="font-black text-slate-900 text-sm">Customer Khata QR</span>
              <button onClick={() => setShowQRModal(false)} className="p-1 rounded text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 inline-block">
              {customerQRDataUrl && (
                <img
                  src={customerQRDataUrl}
                  alt={`${activeCustomer.name} Khata QR`}
                  className="w-56 h-56 mx-auto rounded-xl shadow-sm"
                />
              )}
            </div>

            <div className="text-xs text-slate-600">
              <p className="font-extrabold text-slate-900">{activeCustomer.name}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Scan with any phone camera to view live digital khata ledger and outstanding balance.
              </p>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => {
                  if (customerQRDataUrl) {
                    const link = document.createElement('a');
                    link.href = customerQRDataUrl;
                    link.download = `Khata_QR_${activeCustomer.name.replace(/\s+/g, '_')}.png`;
                    link.click();
                  }
                }}
                className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Save QR</span>
              </button>
              <button
                onClick={handleDownloadPDF}
                className="flex-1 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Save Statement</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PAYMENT SETTLEMENT MODAL */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h3 className="font-black text-slate-900 text-base">Khata Payment Settlement</h3>
                <p className="text-xs text-slate-500">{activeCustomer.name}</p>
              </div>
              <button onClick={() => setShowPaymentModal(false)} className="p-1 rounded text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 flex justify-between items-center text-xs">
              <span className="font-bold text-slate-600">Current Outstanding:</span>
              <span className="font-black text-rose-600 text-base">₹{totalOutstanding}</span>
            </div>

            {/* Amount input & Quick buttons */}
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Enter Payment Amount (₹):
              </label>
              <input
                type="number"
                min="1"
                max={totalOutstanding}
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(Number(e.target.value))}
                className="w-full p-2.5 rounded-xl border border-slate-300 font-black text-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <div className="flex gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => setPaymentAmount(totalOutstanding)}
                  className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[11px]"
                >
                  Pay Full (₹{totalOutstanding})
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentAmount(500)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px]"
                >
                  ₹500
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentAmount(1000)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px]"
                >
                  ₹1,000
                </button>
              </div>
            </div>

            {/* Payment Method */}
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Select Payment Mode:
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('upi')}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                    paymentMethod === 'upi'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <QrCode className="w-4 h-4 text-emerald-600" />
                  <span>UPI / QR Scan</span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod('cash')}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                    paymentMethod === 'cash'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <DollarSign className="w-4 h-4 text-emerald-600" />
                  <span>Cash Handover</span>
                </button>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setShowPaymentModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 font-bold text-xs text-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmSettlement}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-md transition flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirm Settlement</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
