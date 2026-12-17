import React, { useState, useEffect, useMemo } from 'react';
import {
  ShoppingBag,
  CheckCircle2,
  Clock,
  PhoneCall,
  XCircle,
  Truck,
  RotateCw,
  ArrowRight,
  Filter,
  Search,
  QrCode,
  Download,
  UserCheck,
  MapPin,
  Calendar,
  AlertCircle,
  Sparkles,
  ChevronDown,
  DollarSign,
  ShieldCheck,
  Eye,
  ExternalLink,
  PlusCircle,
} from 'lucide-react';
import { storage } from '../../services/storageService';
import { qrService } from '../../services/qrService';
import { pdfService } from '../../services/pdfService';
import { Order, OrderStatus, DeliveryPartner } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { OrdersVoiceControlBar } from '../../components/shopkeeper/OrdersVoiceControlBar';
import { OrderVoiceExecutionResult } from '../../services/orderVoiceService';
import { receptionistBackend } from '../../services/receptionistBackendService';

export const OrdersManagement: React.FC = () => {
  const shop = storage.getShopById('shop-1') || storage.getShops()[0];
  const { language } = useLanguage();

  // All storage data
  const [orders, setOrders] = useState<Order[]>(() => storage.getOrders(shop.id));
  const [deliveryPartners, setDeliveryPartners] = useState<DeliveryPartner[]>(() =>
    storage.getDeliveryPartners()
  );

  // Active section tab: 'new' | 'active' | 'completed'
  const [activeTab, setActiveTab] = useState<'new' | 'active' | 'completed'>('new');
  const [focusedOrderId, setFocusedOrderId] = useState<string | null>(null);

  // Archive filters
  const [dateFilter, setDateFilter] = useState<'today' | 'yesterday' | 'week' | 'month' | 'all'>('today');
  const [searchQuery, setSearchQuery] = useState('');

  // Selected Order for QR modal view
  const [selectedQRModal, setSelectedQRModal] = useState<{
    order: Order;
    qrDataUrl: string;
  } | null>(null);

  // Complete Order confirmation modal
  const [orderToComplete, setOrderToComplete] = useState<Order | null>(null);
  const [completionPaymentMethod, setCompletionPaymentMethod] = useState<'cash' | 'upi'>('upi');

  // Reject order modal
  const [orderToReject, setOrderToReject] = useState<Order | null>(null);
  const [rejectReason, setRejectReason] = useState('Out of stock items');

  // Global second-based timer ticker for live countdowns & waiting tickers
  const [currentTime, setCurrentTime] = useState<number>(Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Subscribe to storage changes
  useEffect(() => {
    const update = () => {
      setOrders(storage.getOrders(shop.id));
      setDeliveryPartners(storage.getDeliveryPartners());
    };
    update();
    const unsub = storage.subscribe(update);
    return () => unsub();
  }, [shop.id]);

  // Segregated order lists
  const newOrders = useMemo(
    () => orders.filter((o) => o.status === 'request_sent'),
    [orders]
  );

  const activeOrders = useMemo(
    () =>
      orders.filter((o) =>
        [
          'shop_accepted',
          'preparing',
          'ready',
          'waiting_for_partner',
          'partner_assigned',
          'picked_up',
          'out_for_delivery',
        ].includes(o.status)
      ),
    [orders]
  );

  const completedOrders = useMemo(
    () => orders.filter((o) => o.status === 'completed'),
    [orders]
  );

  // Filtered completed archive
  const filteredArchive = useMemo(() => {
    return completedOrders.filter((order) => {
      // Search matching
      const q = searchQuery.toLowerCase().trim();
      if (q) {
        const matchesId = order.orderNumber.toLowerCase().includes(q);
        const matchesName = order.customerName.toLowerCase().includes(q);
        const matchesPhone = order.customerPhone.includes(q);
        const matchesItem = order.items.some((i) =>
          i.productName.toLowerCase().includes(q)
        );
        if (!matchesId && !matchesName && !matchesPhone && !matchesItem) {
          return false;
        }
      }

      // Date filtering
      if (dateFilter === 'today') {
        const created = order.createdAt.toLowerCase();
        const completed = (order.completedAt || '').toLowerCase();
        return (
          created.includes('today') ||
          created.includes('just now') ||
          completed.includes('today')
        );
      }
      if (dateFilter === 'yesterday') {
        return order.createdAt.toLowerCase().includes('yesterday') || order.completedAt?.toLowerCase().includes('yesterday');
      }
      return true;
    });
  }, [completedOrders, searchQuery, dateFilter]);

  // Audio doorbell chime on demand
  const playAlertSound = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.6);
    } catch {}
  };

  // Actions
  const handleSimulateNewOrder = () => {
    playAlertSound();
    const newOrd = storage.simulateIncomingCustomerOrder(shop.id);
    setActiveTab('new');
  };

  const handleAcceptNewOrder = (orderId: string, durationMinutes: number = 5) => {
    storage.acceptOrder(orderId);
    storage.startPackingOrder(orderId, durationMinutes);
    setActiveTab('active');
    void receptionistBackend.syncOrderStatusToCloud({
      orderId,
      status: 'preparing',
      prepMinutes: durationMinutes,
    });
  };

  const handleStartPacking = (orderId: string, durationMinutes: number) => {
    storage.startPackingOrder(orderId, durationMinutes);
    void receptionistBackend.syncOrderStatusToCloud({
      orderId,
      status: 'preparing',
      prepMinutes: durationMinutes,
    });
  };

  const handleMarkReady = (orderId: string) => {
    storage.markOrderReady(orderId);
    void receptionistBackend.syncOrderStatusToCloud({
      orderId,
      status: 'ready',
    });
  };

  const handleAssignPartner = (orderId: string, partnerId: string) => {
    storage.assignDeliveryPartner(orderId, partnerId);
  };

  const handleMarkPartnerArrived = (orderId: string) => {
    storage.markPartnerArrived(orderId);
  };

  const handleHandOver = (orderId: string) => {
    storage.handOverOrder(orderId);
    void receptionistBackend.syncOrderStatusToCloud({
      orderId,
      status: 'out_for_delivery',
    });
  };

  const handleOpenCompleteModal = (order: Order) => {
    setOrderToComplete(order);
    setCompletionPaymentMethod(order.paymentMethod === 'cash' ? 'cash' : 'upi');
  };

  const handleConfirmCompletion = async () => {
    if (!orderToComplete) return;
    const { dataUrl } = await qrService.generateOrderQR(orderToComplete.orderNumber);
    storage.completeOrder(orderToComplete.id, completionPaymentMethod, dataUrl);
    setOrderToComplete(null);
    setActiveTab('completed');
  };

  const handleOpenRejectModal = (order: Order) => {
    setOrderToReject(order);
  };

  const handleConfirmReject = () => {
    if (!orderToReject) return;
    const rejectedId = orderToReject.id;
    const reason = rejectReason;
    storage.rejectOrder(rejectedId, reason);
    setOrderToReject(null);
    void receptionistBackend.syncOrderStatusToCloud({
      orderId: rejectedId,
      status: 'rejected',
      rejectReason: reason,
    });
  };

  const handleDownloadInvoice = async (order: Order) => {
    let qrUrl = order.qrCodeDataUrl;
    if (!qrUrl) {
      const generated = await qrService.generateOrderQR(order.orderNumber);
      qrUrl = generated.dataUrl;
    }
    pdfService.generateOrderInvoicePDF(order, shop, qrUrl);
  };

  const handleOpenQRModal = async (order: Order) => {
    let qrDataUrl = order.qrCodeDataUrl;
    if (!qrDataUrl) {
      const gen = await qrService.generateOrderQR(order.orderNumber);
      qrDataUrl = gen.dataUrl;
    }
    setSelectedQRModal({ order, qrDataUrl });
  };

  // Helper calculation for preparation timer
  const getTimerRemaining = (deadline?: number) => {
    if (!deadline) return 0;
    const remainingMs = deadline - currentTime;
    return Math.max(0, Math.floor(remainingMs / 1000));
  };

  const formatSeconds = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Helper calculation for partner waiting time
  const getWaitingDuration = (startTime?: number) => {
    if (!startTime) return '00:00';
    const elapsedSec = Math.max(0, Math.floor((currentTime - startTime) / 1000));
    return formatSeconds(elapsedSec);
  };

  // Archive statistics
  const archiveRevenue = completedOrders.reduce((sum, o) => sum + o.total, 0);
  const avgOrderValue = completedOrders.length > 0 ? Math.round(archiveRevenue / completedOrders.length) : 0;

  return (
    <div className="space-y-6">
      {/* Top Header & Simulation Trigger */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-black text-slate-900">
              {language === 'te'
                ? 'రియల్-టైమ్ ఆర్డర్ మేనేజ్‌మెంట్'
                : language === 'hi'
                ? 'रीयल-टाइम ऑर्डर संचालन'
                : 'Real-Time Order Operating System'}
            </h1>
            <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-ping"></span>
              Live Synced
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {language === 'te'
              ? 'ప్రత్యేక విభాగాలతో లైవ్ ఆర్డర్లు, ఇండిపెండెంట్ ప్యాకింగ్ టైమర్లు, డెలివరీ పార్ట్నర్ల ట్రాకింగ్ & కంప్లీటెడ్ ఆర్డర్ క్యూఆర్ ఆర్కైవ్.'
              : 'Live 3-section order pipeline, independent preparation countdowns, delivery tracking & verified archive.'}
          </p>
        </div>

        <button
          onClick={handleSimulateNewOrder}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-extrabold text-xs shadow-md transition self-start sm:self-auto"
        >
          <PlusCircle className="w-4 h-4" />
          <span>{language === 'te' ? '+ కస్టమర్ ఆర్డర్ సిమ్యులేట్ చేయండి' : '+ Simulate Customer Order'}</span>
        </button>
      </div>

      {/* Continuous AI Voice Control Bar */}
      <OrdersVoiceControlBar
        shopId={shop.id}
        activeTab={activeTab}
        focusedOrderId={focusedOrderId}
        defaultLang={language}
        onTabChange={setActiveTab}
        onOrderUpdated={(result: OrderVoiceExecutionResult) => {
          setOrders(storage.getOrders(shop.id));
          setDeliveryPartners(storage.getDeliveryPartners());
          if (result.order) {
            setFocusedOrderId(result.order.id);
          }
          if (result.recommendedTab) {
            setActiveTab(result.recommendedTab);
          }
        }}
      />

      {/* 3 STRICTLY SEPARATE SECTIONS TABS */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 bg-slate-200/80 rounded-2xl border border-slate-300">
        {/* TAB 1: NEW ORDERS */}
        <button
          onClick={() => setActiveTab('new')}
          className={`flex-1 min-w-[140px] flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold transition shadow-sm ${
            activeTab === 'new'
              ? 'bg-amber-500 text-slate-950 shadow-md ring-2 ring-amber-300'
              : 'bg-white/70 hover:bg-white text-slate-700'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <AlertCircle className={`w-4 h-4 ${newOrders.length > 0 ? 'animate-bounce text-amber-950' : ''}`} />
            <span>1. NEW ORDERS</span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
              activeTab === 'new'
                ? 'bg-slate-950 text-amber-400'
                : newOrders.length > 0
                ? 'bg-amber-500 text-slate-950 animate-pulse'
                : 'bg-slate-200 text-slate-600'
            }`}
          >
            {newOrders.length}
          </span>
        </button>

        {/* TAB 2: ACTIVE ORDERS */}
        <button
          onClick={() => setActiveTab('active')}
          className={`flex-1 min-w-[140px] flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold transition shadow-sm ${
            activeTab === 'active'
              ? 'bg-emerald-600 text-white shadow-md ring-2 ring-emerald-300'
              : 'bg-white/70 hover:bg-white text-slate-700'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <Clock className="w-4 h-4" />
            <span>2. ACTIVE ORDERS</span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
              activeTab === 'active' ? 'bg-white text-emerald-800' : 'bg-slate-200 text-slate-600'
            }`}
          >
            {activeOrders.length}
          </span>
        </button>

        {/* TAB 3: COMPLETED ORDERS */}
        <button
          onClick={() => setActiveTab('completed')}
          className={`flex-1 min-w-[140px] flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold transition shadow-sm ${
            activeTab === 'completed'
              ? 'bg-slate-900 text-white shadow-md ring-2 ring-slate-400'
              : 'bg-white/70 hover:bg-white text-slate-700'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>3. COMPLETED ORDERS ARCHIVE</span>
          </span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
              activeTab === 'completed' ? 'bg-slate-800 text-slate-200' : 'bg-slate-200 text-slate-600'
            }`}
          >
            {completedOrders.length}
          </span>
        </button>
      </div>

      {/* SECTION 1: NEW ORDERS CONTENT */}
      {activeTab === 'new' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse"></span>
              Incoming Customer Orders Waiting for Shopkeeper Action ({newOrders.length})
            </h2>
          </div>

          {newOrders.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 shadow-sm space-y-3">
              <ShoppingBag className="w-12 h-12 text-slate-300 mx-auto" />
              <h3 className="font-extrabold text-slate-900 text-base">No New Incoming Orders</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                When customers place requests or voice orders, they will instantly appear here with an incoming audio chime and voice announcement.
              </p>
              <button
                onClick={handleSimulateNewOrder}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition"
              >
                <PlusCircle className="w-3.5 h-3.5 text-amber-400" />
                <span>Simulate Sample Customer Request</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {newOrders.map((order) => (
                <div
                  key={order.id}
                  onClick={() => setFocusedOrderId(order.id)}
                  className={`bg-white rounded-3xl p-6 border-2 shadow-md transition space-y-4 ${
                    focusedOrderId === order.id
                      ? 'border-emerald-500 ring-4 ring-emerald-100'
                      : 'border-amber-400 ring-4 ring-amber-100'
                  }`}
                >
                  {/* Order Top Banner */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                    <div className="flex items-center gap-3">
                      <span className="font-black text-slate-900 text-lg">#{order.orderNumber}</span>
                      <span className="px-3 py-1 rounded-full text-xs font-black bg-amber-500 text-slate-950 uppercase tracking-wide animate-pulse">
                        ● NEW ORDER REQUEST
                      </span>
                      {order.orderSource && (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-blue-100 text-blue-800 border border-blue-200">
                          {order.orderSource}
                        </span>
                      )}
                      <span className="text-xs text-slate-400 font-semibold">• {order.createdAt}</span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-xs font-extrabold text-slate-600 bg-slate-100 px-3 py-1 rounded-xl">
                        {order.orderType === 'delivery' ? '🛵 Home Delivery' : '🛍️ Store Pickup'}
                      </span>
                      <span className="text-lg font-black text-slate-900">₹{order.total}</span>
                    </div>
                  </div>

                  {/* Customer Details & Location */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Customer Information</span>
                      <div className="font-black text-slate-900 text-sm">{order.customerName}</div>
                      <div className="text-xs text-slate-600 flex items-center gap-1.5 mt-0.5">
                        <PhoneCall className="w-3.5 h-3.5 text-emerald-600" />
                        <a href={`tel:${order.customerPhone}`} className="hover:underline font-bold text-emerald-700">
                          {order.customerPhone}
                        </a>
                      </div>
                    </div>

                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Delivery Address</span>
                      <div className="text-xs font-bold text-slate-800 flex items-start gap-1.5 mt-0.5">
                        <MapPin className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
                        <span>{order.deliveryAddress || 'Direct Store Pickup (Lingampally)'}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1">
                        Payment Mode: <strong className="text-slate-800 uppercase">{order.paymentMethod || 'Cash on Delivery'}</strong>
                        {order.deliveryInstructions && (
                          <span className="block text-emerald-700 font-semibold mt-0.5">
                            Note: {order.deliveryInstructions}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Itemized Order Products */}
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block mb-2">Itemized Products Requested</span>
                    <div className="space-y-1.5">
                      {order.items.map((item, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-slate-200 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="w-5 h-5 rounded-lg bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center text-[10px]">
                              {idx + 1}
                            </span>
                            <span className="font-extrabold text-slate-800">{item.productName}</span>
                            <span className="text-slate-500">
                              ({item.quantity} {item.unit || 'unit'})
                            </span>
                          </div>
                          <span className="font-black text-slate-900">₹{item.totalPrice}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Independent Order Actions */}
                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                    <button
                      onClick={() => handleOpenRejectModal(order)}
                      className="px-4 py-2.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold transition flex items-center gap-1.5"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Reject Order</span>
                    </button>

                    <button
                      onClick={() => handleAcceptNewOrder(order.id, 5)}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-md transition flex items-center gap-2"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Accept Order (Start 5m Packing)</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: ACTIVE ORDERS CONTENT (INDEPENDENT ACTIONS & TIMERS) */}
      {activeTab === 'active' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
              Live Ongoing Orders in Preparation & Delivery Pipeline ({activeOrders.length})
            </h2>
          </div>

          {activeOrders.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 shadow-sm space-y-3">
              <Clock className="w-12 h-12 text-slate-300 mx-auto" />
              <h3 className="font-extrabold text-slate-900 text-base">No Active Orders</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Accept incoming orders from the "NEW ORDERS" tab to start preparation timers, assign delivery partners, and fulfill them.
              </p>
              <button
                onClick={() => setActiveTab('new')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-extrabold hover:bg-amber-400 transition"
              >
                <span>View New Orders</span>
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {activeOrders.map((order) => {
                const isPreparing = order.status === 'preparing';
                const isAccepted = order.status === 'shop_accepted';
                const isWaitingForPartner = order.status === 'waiting_for_partner';
                const isReady = order.status === 'ready' || isWaitingForPartner;
                const isPartnerAssigned = order.status === 'partner_assigned';
                const isOutForDelivery = order.status === 'out_for_delivery';

                const timerSeconds = getTimerRemaining(order.prepDeadline);
                const timerFormatted = formatSeconds(timerSeconds);
                const isTimerOverdue = isPreparing && timerSeconds === 0;

                const assignedPartner = order.deliveryPartner;

                return (
                  <div
                    key={order.id}
                    onClick={() => setFocusedOrderId(order.id)}
                    className={`bg-white rounded-3xl p-6 border shadow-sm hover:shadow-md transition space-y-5 ${
                      focusedOrderId === order.id
                        ? 'border-emerald-500 ring-2 ring-emerald-200'
                        : 'border-slate-200'
                    }`}
                  >
                    {/* Header Row */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                      <div className="flex items-center gap-3">
                        <span className="font-black text-slate-900 text-lg">#{order.orderNumber}</span>
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-extrabold uppercase ${
                            isPreparing
                              ? 'bg-blue-100 text-blue-800'
                              : isReady
                              ? 'bg-teal-100 text-teal-800'
                              : isPartnerAssigned
                              ? 'bg-purple-100 text-purple-800'
                              : isOutForDelivery
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-800'
                          }`}
                        >
                          ● {order.status.replace(/_/g, ' ')}
                        </span>
                        <span className="text-xs text-slate-400 font-semibold">• Placed: {order.createdAt}</span>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-xs font-bold text-slate-500">
                          {order.customerName} ({order.customerPhone})
                        </span>
                        <span className="text-lg font-black text-slate-900">₹{order.total}</span>
                      </div>
                    </div>

                    {/* INDEPENDENT WORKFLOW PIPELINE GRID */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                      {/* CARD 1: PREPARATION & TIMER */}
                      <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex flex-col justify-between space-y-3">
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                              <Clock className="w-4 h-4 text-emerald-600" />
                              1. Preparation & Packing
                            </span>
                            {isPreparing && (
                              <span
                                className={`text-xs font-black px-2 py-0.5 rounded-lg ${
                                  isTimerOverdue ? 'bg-red-500 text-white animate-pulse' : 'bg-blue-600 text-white'
                                }`}
                              >
                                {isTimerOverdue ? 'Time Up!' : timerFormatted}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-1">
                            {isPreparing
                              ? `Packing in progress (Deadline: ${order.prepDurationMinutes || 5} mins)`
                              : isReady || isPartnerAssigned || isOutForDelivery
                              ? 'Packing completed & ready ✅'
                              : 'Accepted. Select packing duration to start.'}
                          </p>
                        </div>

                        {/* Timer Duration Selection / Action */}
                        {isAccepted && (
                          <div className="space-y-2">
                            <span className="text-[10px] uppercase font-bold text-slate-400 block">Set Prep Duration:</span>
                            <div className="flex gap-2">
                              <button
                                onClick={() => handleStartPacking(order.id, 5)}
                                className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                              >
                                5 Mins
                              </button>
                              <button
                                onClick={() => handleStartPacking(order.id, 10)}
                                className="flex-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs"
                              >
                                10 Mins
                              </button>
                              <button
                                onClick={() => handleStartPacking(order.id, 15)}
                                className="flex-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs"
                              >
                                15 Mins
                              </button>
                            </div>
                          </div>
                        )}

                        {isPreparing && (
                          <button
                            onClick={() => handleMarkReady(order.id)}
                            className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-extrabold text-xs shadow-sm transition flex items-center justify-center gap-1.5"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Mark Ready for Pickup</span>
                          </button>
                        )}
                      </div>

                      {/* CARD 2: DELIVERY PARTNER & WAITING DURATION */}
                      <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex flex-col justify-between space-y-3">
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                              <Truck className="w-4 h-4 text-purple-600" />
                              2. Delivery Partner
                            </span>
                            {isReady && !assignedPartner && (
                              <span className="text-xs font-black text-purple-700 bg-purple-100 px-2 py-0.5 rounded-lg">
                                Waiting: {getWaitingDuration(order.waitingPartnerStartTime)}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-1">
                            {assignedPartner
                              ? `Partner: ${assignedPartner.partnerName} (${assignedPartner.status.toUpperCase()})`
                              : isReady
                              ? 'Order packed. Assign an available delivery partner.'
                              : 'Will be assigned once items are packed.'}
                          </p>
                        </div>

                        {/* Partner Assignment Controls */}
                        {(isReady || isAccepted || isPreparing) && !assignedPartner && (
                          <div className="space-y-2">
                            <label className="text-[10px] uppercase font-bold text-slate-400 block">
                              Assign Delivery Driver:
                            </label>
                            <select
                              defaultValue=""
                              onChange={(e) => {
                                if (e.target.value) handleAssignPartner(order.id, e.target.value);
                              }}
                              className="w-full text-xs font-bold p-2 rounded-xl bg-white border border-slate-300 focus:outline-none focus:ring-2 focus:ring-purple-500"
                            >
                              <option value="" disabled>
                                Select Available Partner...
                              </option>
                              {deliveryPartners.map((dp) => (
                                <option key={dp.id} value={dp.id}>
                                  {dp.name} ({dp.vehicle} • {dp.status === 'available' ? 'Available' : 'Busy'})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        {assignedPartner && isPartnerAssigned && (
                          <div className="space-y-2">
                            <div className="text-xs text-slate-700 font-bold">
                              <div>{assignedPartner.partnerName} • {assignedPartner.vehicle}</div>
                              <div className="text-slate-500 text-[11px]">{assignedPartner.partnerPhone}</div>
                            </div>
                            <div className="flex gap-2">
                              <button
                                onClick={() => handleMarkPartnerArrived(order.id)}
                                className="flex-1 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs"
                              >
                                Driver Arrived
                              </button>
                              <button
                                onClick={() => handleHandOver(order.id)}
                                className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                              >
                                Hand Over Order
                              </button>
                            </div>
                          </div>
                        )}

                        {assignedPartner && isOutForDelivery && (
                          <div className="text-xs text-emerald-800 font-extrabold bg-emerald-50 p-2.5 rounded-xl border border-emerald-200">
                            🛵 On the way with {assignedPartner.partnerName} ({assignedPartner.partnerPhone})
                          </div>
                        )}
                      </div>

                      {/* CARD 3: ORDER COMPLETION & VERIFICATION */}
                      <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex flex-col justify-between space-y-3">
                        <div>
                          <span className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-emerald-600" />
                            3. Finalize & Digital Invoice
                          </span>
                          <p className="text-[11px] text-slate-500 mt-1">
                            Verify payment collection and issue verified digital QR invoice to customer and archive.
                          </p>
                        </div>

                        <div className="space-y-2">
                          <button
                            onClick={() => handleOpenCompleteModal(order)}
                            className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs shadow-md transition flex items-center justify-center gap-1.5"
                          >
                            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                            <span>Complete & Archive Order</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Item Pills */}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">Items:</span>
                      {order.items.map((i, idx) => (
                        <span
                          key={idx}
                          className="text-[11px] font-semibold bg-slate-100 text-slate-800 px-2.5 py-1 rounded-lg border border-slate-200"
                        >
                          {i.productName} × {i.quantity}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: COMPLETED ORDERS ARCHIVE & SCANNABLE QR RETRIEVAL */}
      {activeTab === 'completed' && (
        <div className="space-y-5">
          {/* Metrics Overview */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-400 uppercase">Total Completed</span>
                <div className="text-2xl font-black text-slate-900 mt-1">{completedOrders.length} Orders</div>
              </div>
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-400 uppercase">Archived Sales</span>
                <div className="text-2xl font-black text-emerald-700 mt-1">₹{archiveRevenue.toLocaleString('en-IN')}</div>
              </div>
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold">
                <DollarSign className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-400 uppercase">Average Order Value</span>
                <div className="text-2xl font-black text-slate-900 mt-1">₹{avgOrderValue.toLocaleString('en-IN')}</div>
              </div>
              <div className="w-10 h-10 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center font-bold">
                <Sparkles className="w-5 h-5 text-amber-500" />
              </div>
            </div>
          </div>

          {/* Search & Date Filters */}
          <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
            {/* Search Input */}
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Order ID, Customer, Phone..."
                className="w-full pl-10 pr-4 py-2 text-xs font-bold rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900"
              />
            </div>

            {/* Date Filters */}
            <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto text-xs">
              <button
                onClick={() => setDateFilter('today')}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${
                  dateFilter === 'today' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Today
              </button>
              <button
                onClick={() => setDateFilter('yesterday')}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${
                  dateFilter === 'yesterday' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Yesterday
              </button>
              <button
                onClick={() => setDateFilter('week')}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${
                  dateFilter === 'week' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                This Week
              </button>
              <button
                onClick={() => setDateFilter('month')}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${
                  dateFilter === 'month' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                This Month
              </button>
              <button
                onClick={() => setDateFilter('all')}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${
                  dateFilter === 'all' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                All Orders
              </button>
            </div>
          </div>

          {/* Completed Orders List */}
          {filteredArchive.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 shadow-sm space-y-2">
              <ShoppingBag className="w-12 h-12 text-slate-300 mx-auto" />
              <h3 className="font-extrabold text-slate-900 text-base">No Completed Orders Found</h3>
              <p className="text-xs text-slate-500">
                Orders completed and archived will be cataloged here with permanent QR invoices.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredArchive.map((order) => (
                <div
                  key={order.id}
                  className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition flex flex-col justify-between space-y-4"
                >
                  {/* Card Header */}
                  <div>
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                      <div className="flex items-center gap-2">
                        <span className="font-black text-slate-900 text-base">#{order.orderNumber}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                          VERIFIED COMPLETED
                        </span>
                      </div>
                      <span className="font-black text-slate-900 text-base">₹{order.total}</span>
                    </div>

                    {/* Customer & Timestamp */}
                    <div className="mt-3 space-y-1 text-xs">
                      <div className="font-bold text-slate-800">
                        {order.customerName} • <span className="text-slate-500">{order.customerPhone}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {order.deliveryAddress || 'Store Pickup'}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Completed At: <strong className="text-slate-600">{order.completedAt || order.createdAt}</strong> • Payment: <strong className="text-emerald-700 uppercase">{order.paymentMethod || 'UPI'}</strong>
                      </div>
                    </div>

                    {/* Items Summary */}
                    <div className="mt-3 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-[11px] text-slate-700 space-y-1">
                      {order.items.map((i, idx) => (
                        <div key={idx} className="flex justify-between">
                          <span>{i.productName} × {i.quantity}</span>
                          <span className="font-bold">₹{i.totalPrice}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* QR Code Action & PDF Download Button */}
                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 gap-2">
                    <button
                      onClick={() => handleOpenQRModal(order)}
                      className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition flex items-center gap-1.5"
                      title="View Verified Scannable QR Code"
                    >
                      <QrCode className="w-4 h-4 text-emerald-600" />
                      <span>View Order QR</span>
                    </button>

                    <button
                      onClick={() => handleDownloadInvoice(order)}
                      className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold shadow-sm transition flex items-center gap-1.5"
                    >
                      <Download className="w-4 h-4 text-emerald-400" />
                      <span>Invoice PDF</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* QR MODAL FOR ORDER VERIFICATION */}
      {selectedQRModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-slate-200 text-center space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="font-black text-slate-900 text-sm">
                Verified Order #{selectedQRModal.order.orderNumber}
              </span>
              <button
                onClick={() => setSelectedQRModal(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-800"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 inline-block">
              <img
                src={selectedQRModal.qrDataUrl}
                alt="Order QR Code"
                className="w-56 h-56 mx-auto rounded-xl shadow-sm"
              />
            </div>

            <div className="text-xs text-slate-600">
              <p className="font-extrabold text-slate-900">{selectedQRModal.order.customerName}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Scan with any smartphone camera or UPI app to view verified digital receipt.
              </p>
            </div>

            <div className="flex gap-2 pt-2">
              <a
                href={qrService.getOrderURL(selectedQRModal.order.orderNumber)}
                target="_blank"
                rel="noreferrer"
                className="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open URL</span>
              </a>
              <button
                onClick={() => handleDownloadInvoice(selectedQRModal.order)}
                className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Save PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM ORDER COMPLETION MODAL */}
      {orderToComplete && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-black text-slate-900 text-base">Complete & Archive Order</h3>
              <button onClick={() => setOrderToComplete(null)} className="p-1 rounded text-slate-400">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 text-xs space-y-1.5">
              <div className="flex justify-between font-bold text-slate-800">
                <span>Order ID:</span>
                <span>#{orderToComplete.orderNumber}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Customer:</span>
                <span>{orderToComplete.customerName}</span>
              </div>
              <div className="flex justify-between text-base font-black text-slate-900 pt-2 border-t border-slate-200">
                <span>Total Amount:</span>
                <span className="text-emerald-700">₹{orderToComplete.total}</span>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1.5">
                Confirm Payment Collection Mode:
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setCompletionPaymentMethod('upi')}
                  className={`p-3 rounded-2xl border-2 text-xs font-extrabold transition flex items-center justify-center gap-2 ${
                    completionPaymentMethod === 'upi'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <QrCode className="w-4 h-4 text-emerald-600" />
                  <span>UPI / QR Received</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCompletionPaymentMethod('cash')}
                  className={`p-3 rounded-2xl border-2 text-xs font-extrabold transition flex items-center justify-center gap-2 ${
                    completionPaymentMethod === 'cash'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  <DollarSign className="w-4 h-4 text-emerald-600" />
                  <span>Cash Collected</span>
                </button>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setOrderToComplete(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 font-bold text-xs text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmCompletion}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-md transition flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirm & Archive</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* REJECT ORDER MODAL */}
      {orderToReject && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-black text-red-600 text-base">Reject Customer Order</h3>
              <button onClick={() => setOrderToReject(null)} className="p-1 rounded text-slate-400">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Are you sure you want to reject Order #{orderToReject.orderNumber}? The customer will be informed and items returned to stock.
            </p>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Reason for Rejection:</label>
              <select
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full text-xs font-bold p-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:outline-none"
              >
                <option value="Out of stock items">Out of stock items</option>
                <option value="Store temporarily closed / busy">Store temporarily closed / busy</option>
                <option value="Delivery partner unavailable">Delivery partner unavailable</option>
                <option value="Customer request cancellation">Customer requested cancellation</option>
              </select>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setOrderToReject(null)}
                className="flex-1 py-2 rounded-xl border border-slate-300 font-bold text-xs text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmReject}
                className="flex-1 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs shadow-md transition"
              >
                Reject Order
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
