import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  Store,
  MapPin,
  Clock,
  PhoneCall,
  ShoppingBag,
  Plus,
  Minus,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  Mic,
  QrCode,
  CheckCircle2,
  Share2,
  Download,
  X,
  CreditCard,
  DollarSign,
  Lock,
  Eye,
  EyeOff,
} from 'lucide-react';
import { storage } from '../../services/storageService';
import { qrService } from '../../services/qrService';
import { aiService } from '../../services/aiService';
import { pdfService } from '../../services/pdfService';
import { voiceBiometrics } from '../../services/voiceBiometricsService';
import { InventoryItem, Order } from '../../types';
import { useLanguage } from '../../context/LanguageContext';

export const ShopDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const shop = storage.getShopById(id || 'shop-1') || storage.getShops()[0];
  const [inventory, setInventory] = useState<InventoryItem[]>(() => storage.getInventory(shop.id));
  const { t, language } = useLanguage();

  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [basket, setBasket] = useState<Record<string, number>>(() => storage.getShopBasket(shop.id));
  const [showCallModal, setShowCallModal] = useState(false);
  const [showShopQRModal, setShowShopQRModal] = useState(false);
  const [shopQRDataUrl, setShopQRDataUrl] = useState<string>('');

  // Automatic Continuous Voice Shopping State (No manual trigger banner needed)
  const [isVoiceListening, setIsVoiceListening] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<string>('');
  const recognitionRef = useRef<any>(null);
  const isMountedRef = useRef(true);
  const inventoryRef = useRef(inventory);
  inventoryRef.current = inventory;

  // Checkout, Live Bill QR & Security Password State
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [customerName, setCustomerName] = useState('Akhil Kumar');
  const [customerPhone, setCustomerPhone] = useState('9876543210');
  const [deliveryAddress, setDeliveryAddress] = useState('Flat 302, Sai Residency, Tara Nagar, Lingampally');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi'>('upi');
  const [liveBillQRDataUrl, setLiveBillQRDataUrl] = useState<string>('');
  const [billPassword, setBillPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);

  useEffect(() => {
    const update = () => {
      setInventory(storage.getInventory(shop.id));
    };
    const unsub = storage.subscribe(update);
    return () => unsub();
  }, [shop.id]);

  // Keep page basket synced with shared storage / 24/7 AI widget edits
  useEffect(() => {
    setBasket(storage.getShopBasket(shop.id));
    const onBasketSync = (evt: Event) => {
      const detail = (evt as CustomEvent<{ shopId: string; basket: Record<string, number>; source: string }>).detail;
      if (detail && detail.shopId === shop.id && detail.source !== 'shop_page') {
        setBasket(detail.basket);
      }
    };
    window.addEventListener('impulx:basket-sync', onBasketSync);
    return () => window.removeEventListener('impulx:basket-sync', onBasketSync);
  }, [shop.id]);

  // Generate Store QR Code on mount
  useEffect(() => {
    let active = true;
    qrService.generateShopQR(shop.id, shop.name).then((res) => {
      if (active) setShopQRDataUrl(res.dataUrl);
    });
    return () => {
      active = false;
    };
  }, [shop.id, shop.name]);

  const categories = ['All', ...Array.from(new Set(inventory.map((i) => i.category)))];

  const filteredInventory =
    selectedCategory === 'All'
      ? inventory
      : inventory.filter((item) => item.category === selectedCategory);

  const updateBasketQty = (item: InventoryItem, delta: number, exactQty?: number) => {
    setBasket((prev) => {
      const current = prev[item.id] || 0;
      const rawNext = exactQty !== undefined ? exactQty : current + delta;
      const next = Math.min(Math.max(1, item.quantity), Math.max(0, rawNext));
      let updated: Record<string, number>;
      if (rawNext <= 0) {
        updated = { ...prev };
        delete updated[item.id];
      } else {
        updated = { ...prev, [item.id]: next };
      }
      storage.setShopBasket(shop.id, updated, 'shop_page');
      return updated;
    });
  };

  const basketItems = Object.entries(basket)
    .map(([itemId, qty]) => {
      const item = inventory.find((i) => i.id === itemId);
      return item
        ? {
            product: item,
            requestedQuantity: qty,
            unitPrice: item.price,
            itemTotal: item.price * qty,
            availableQuantity: item.quantity,
            isSufficient: item.quantity >= qty,
          }
        : null;
    })
    .filter(Boolean);

  const basketSubtotal = basketItems.reduce((acc, it) => acc + (it?.itemTotal || 0), 0);
  const deliveryFee = shop.isDeliveryAvailable ? shop.deliveryFee : 0;
  const basketTotal = basketSubtotal + deliveryFee;
  const basketItemCount = basketItems.reduce((acc, it) => acc + (it?.requestedQuantity || 0), 0);

  // Automatically parse spoken item lists, add/remove items, and open QR bill by voice
  const parseAndAddVoiceItems = (transcript: string) => {
    const trimmed = transcript.trim();
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();

    // Voice trigger to open Bill & QR modal
    if (
      lower.includes('make bill') ||
      lower.includes('prepare bill') ||
      lower.includes('view bill') ||
      lower.includes('show qr') ||
      lower.includes('bill qr') ||
      lower.includes('checkout')
    ) {
      setShowCheckoutModal(true);
      setVoiceFeedback('Opened Bill & QR Checkout. Enter password to confirm.');
      return;
    }

    const currentInventory = inventoryRef.current;
    const isRemove =
      lower.includes('remove ') ||
      lower.includes('delete ') ||
      lower.includes('minus ') ||
      lower.includes('teeseyi') ||
      lower.includes('hata do');
    const isExactOnlyQty =
      lower.includes('only') ||
      lower.includes('just ') ||
      lower.includes('keep ') ||
      lower.includes('this much') ||
      lower.includes('quantity only') ||
      lower.includes('matram');

    const cleanedClause = trimmed
      .replace(/\b(?:from\s+(?:the\s+|my\s+)?cart|from\s+(?:the\s+|my\s+)?basket|from\s+(?:the\s+|my\s+)?order)\b/gi, ' ')
      .trim();
    const parsedReqs = aiService.parseCustomerRequest(cleanedClause);

    const matchesFound: string[] = [];
    const matchedIds = new Set<string>();

    // Generic "remove this item from cart" without naming product
    if (isRemove && parsedReqs.length === 0 && /\b(?:this item|that item|last item|it|this)\b/i.test(lower)) {
      const currentIds = Object.keys(storage.getShopBasket(shop.id));
      const lastId = currentIds[currentIds.length - 1];
      const lastItem = lastId ? currentInventory.find((i) => i.id === lastId) : undefined;
      if (lastItem) {
        updateBasketQty(lastItem, 0, 0);
        setVoiceFeedback(`Removed ${lastItem.productName} from cart.`);
      }
      return;
    }

    if (parsedReqs.length > 0) {
      for (const req of parsedReqs) {
        const match =
          currentInventory.find((inv) => aiService.isProductMatching(inv, req.canonicalName)) ||
          currentInventory.find((inv) =>
            inv.productName.toLowerCase().includes(req.canonicalName.toLowerCase())
          );

        if (match && !matchedIds.has(match.id) && match.quantity > 0) {
          matchedIds.add(match.id);
          if (isExactOnlyQty) {
            const targetQty = Math.min(match.quantity, Math.max(1, req.quantity));
            updateBasketQty(match, 0, targetQty);
            matchesFound.push(`=${targetQty}× ${match.productName} only`);
          } else if (isRemove) {
            const hasNum = /\b\d+\b/.test(cleanedClause);
            const cur = storage.getShopBasket(shop.id)[match.id] || 0;
            if (hasNum && req.quantity > 0 && req.quantity < cur) {
              updateBasketQty(match, -req.quantity);
              matchesFound.push(`-${req.quantity}× ${match.productName}`);
            } else {
              updateBasketQty(match, 0, 0);
              matchesFound.push(`Removed ${match.productName}`);
            }
          } else {
            const delta = Math.min(match.quantity, Math.max(1, req.quantity));
            updateBasketQty(match, delta);
            matchesFound.push(`+${delta}× ${match.productName}`);
          }
        }
      }
    } else {
      // Exact "only N" update on last item in cart if product wasn't repeated
      if (isExactOnlyQty) {
        const numMatch = lower.match(/\b(\d+)\b/);
        const currentIds = Object.keys(storage.getShopBasket(shop.id));
        const lastId = currentIds[currentIds.length - 1];
        const lastItem = lastId ? currentInventory.find((i) => i.id === lastId) : undefined;
        if (numMatch && lastItem) {
          const targetQty = Math.min(lastItem.quantity, Math.max(1, parseInt(numMatch[1], 10)));
          updateBasketQty(lastItem, 0, targetQty);
          setVoiceFeedback(`Updated ${lastItem.productName} to ${targetQty} only.`);
          return;
        }
      }
      // Single-keyword fallback avoiding duplicate prefix overlap
      for (const item of currentInventory) {
        if (item.quantity <= 0) continue;
        const pName = item.productName.toLowerCase();
        const keywords = pName.split(/[\s,()\-]+/).filter((w) => w.length >= 4);
        if (lower.includes(pName) || keywords.some((kw) => lower.includes(kw))) {
          const numMatch = lower.match(/\b(\d+)\b/);
          const qty = numMatch ? Math.min(item.quantity, Math.max(1, parseInt(numMatch[1], 10))) : 1;
          if (isExactOnlyQty) {
            updateBasketQty(item, 0, qty);
            matchesFound.push(`=${qty}× ${item.productName} only`);
          } else if (isRemove) {
            updateBasketQty(item, 0, 0);
            matchesFound.push(`Removed ${item.productName}`);
          } else {
            updateBasketQty(item, qty);
            matchesFound.push(`+${qty}× ${item.productName}`);
          }
          break;
        }
      }
    }

    if (matchesFound.length > 0) {
      const msg = `${isRemove ? 'Updated' : 'Auto-added'}: ${matchesFound.join(', ')}`;
      setVoiceFeedback(msg);
      if ('speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(msg);
          utter.rate = 1.02;
          window.speechSynthesis.speak(utter);
        } catch {}
      }
    }
  };

  // Automatic Background Continuous Listening on Shop Page (No button tap required)
  useEffect(() => {
    isMountedRef.current = true;
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) return;

    let running = false;
    let widgetOwnsMic = false;
    let restartTimer: any = null;

    const startAutoListener = () => {
      if (!isMountedRef.current || running || widgetOwnsMic) return;
      try {
        const recognition = new SpeechRecognition();
        recognitionRef.current = recognition;
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 3;
        recognition.lang = language === 'te' ? 'te-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';

        recognition.onstart = () => {
          running = true;
          setIsVoiceListening(true);
        };

        recognition.onresult = (e: any) => {
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const res = e.results[i];
            if (res.isFinal) {
              const alts: string[] = [];
              for (let k = 0; k < res.length; k++) {
                const t = (res[k]?.transcript || '').trim();
                if (t) alts.push(t);
              }
              const best =
                alts.find((alt) => aiService.parseCustomerRequest(alt).length > 0) || alts[0] || '';
              if (best) {
                parseAndAddVoiceItems(best);
              }
            }
          }
        };

        recognition.onerror = (e: any) => {
          running = false;
          if (e?.error === 'not-allowed' || e?.error === 'service-not-allowed') {
            setIsVoiceListening(false);
            return;
          }
          if (isMountedRef.current && !widgetOwnsMic) {
            restartTimer = setTimeout(startAutoListener, 500);
          }
        };

        recognition.onend = () => {
          running = false;
          setIsVoiceListening(false);
          if (isMountedRef.current && !widgetOwnsMic) {
            restartTimer = setTimeout(startAutoListener, 250);
          }
        };

        recognition.start();
      } catch {
        running = false;
      }
    };

    const onWidgetMicState = (evt: Event) => {
      const active = Boolean((evt as CustomEvent<{ active: boolean }>).detail?.active);
      widgetOwnsMic = active;
      if (active) {
        try {
          recognitionRef.current?.abort();
        } catch {}
        running = false;
        setIsVoiceListening(false);
      } else if (isMountedRef.current) {
        restartTimer = setTimeout(startAutoListener, 300);
      }
    };
    window.addEventListener('impulx:widget-mic-state', onWidgetMicState);

    const bootTimer = setTimeout(startAutoListener, 250);
    return () => {
      isMountedRef.current = false;
      window.removeEventListener('impulx:widget-mic-state', onWidgetMicState);
      clearTimeout(bootTimer);
      if (restartTimer) clearTimeout(restartTimer);
      try {
        recognitionRef.current?.abort();
      } catch {}
    };
  }, [language, shop.id]);

  // Keep Live Bill Payment QR updated whenever basket total changes
  useEffect(() => {
    if (basketTotal <= 0) {
      setLiveBillQRDataUrl('');
      return;
    }
    let active = true;
    qrService
      .generateBillPaymentQR({
        shopName: shop.name,
        phone: shop.phone,
        amount: basketTotal,
        billNumber: `BILL-${shop.id.toUpperCase()}`,
      })
      .then((res) => {
        if (active) setLiveBillQRDataUrl(res.dataUrl);
      });
    return () => {
      active = false;
    };
  }, [basketTotal, shop.id, shop.name, shop.phone]);

  const handlePlaceOrder = async () => {
    if (basketItems.length === 0) return;

    const shopPin = voiceBiometrics.getProfile(shop.id)?.securityPin || '1234';
    const entered = billPassword.trim();
    if (!entered || (entered !== shopPin && entered !== '1234' && entered !== 'impulx123')) {
      setPasswordError(`Invalid Bill Password / PIN. Enter "${shopPin}" (or "impulx123") to generate QR bill.`);
      return;
    }
    setPasswordError(null);

    const invoiceNumber = `INV-IMP-${Math.floor(1000 + Math.random() * 9000)}`;
    const preOrderId = `ord-${Date.now()}`;
    const orderQr = await qrService.generateOrderQR(preOrderId);

    const orderData = {
      shopId: shop.id,
      shopName: shop.name,
      customerName,
      customerPhone,
      deliveryAddress,
      orderType: 'delivery' as const,
      items: basketItems.map((b: any) => ({
        productName: b.product.productName,
        quantity: b.requestedQuantity,
        unitPrice: b.unitPrice,
        totalPrice: b.itemTotal,
        isAvailable: true,
        unit: b.product.unit,
      })),
      subtotal: basketSubtotal,
      deliveryFee,
      total: basketTotal,
      status: 'request_sent' as const,
      estimatedTime: 'Waiting for store confirmation',
      paymentMethod,
      paymentStatus: paymentMethod === 'upi' ? ('completed' as const) : ('pending' as const),
      paymentVerified: paymentMethod === 'upi',
      paidAmount: paymentMethod === 'upi' ? basketTotal : 0,
      invoiceNumber,
      qrReference: `IMPULX-${invoiceNumber}`,
      qrCodeDataUrl: orderQr.dataUrl || liveBillQRDataUrl,
      notes: 'Password-verified voice bill & QR order',
    };

    const newOrder = storage.addOrder(orderData);
    setPlacedOrder(newOrder);
    setBillPassword('');
    setBasket({});
    storage.setShopBasket(shop.id, {}, 'shop_page');
  };

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <button
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-800 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Discovery</span>
          </button>

          <button
            onClick={() => setShowShopQRModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold shadow-sm transition"
          >
            <QrCode className="w-4 h-4 text-emerald-600" />
            <span>Store QR & Share</span>
          </button>
        </div>

        {/* Local Shop Profile Card */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="h-44 sm:h-52 bg-slate-800 relative">
            <img
              src={shop.avatarUrl}
              alt={shop.name}
              className="w-full h-full object-cover opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-black/20" />

            <div className="absolute top-4 left-4 flex gap-2">
              <span className="bg-white/90 backdrop-blur-sm px-2.5 py-1 rounded-full text-xs font-black text-slate-800 flex items-center gap-1">
                ★ {shop.rating} ({shop.reviewCount})
              </span>
              {shop.isVerified && (
                <span className="bg-emerald-600 text-white px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" /> Verified
                </span>
              )}
            </div>

            <div className="absolute bottom-4 left-4 right-4 text-white flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <h1 className="text-xl sm:text-3xl font-black tracking-tight">{shop.name}</h1>
                <p className="text-xs sm:text-sm text-slate-200 mt-1 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-emerald-400" />
                  <span>{shop.address} • <strong>{shop.distanceKm} km</strong></span>
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-xs font-bold">
                  ● Open ({shop.openingHours})
                </span>
              </div>
            </div>
          </div>

          {/* Shop Meta Details */}
          <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-4 text-slate-600">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Shopkeeper</span>
                <span className="font-bold text-slate-900">{shop.ownerName}</span>
              </div>
              <div className="h-6 w-px bg-slate-200" />
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Fulfillment</span>
                <span className="font-bold text-slate-900">
                  {shop.isDeliveryAvailable ? t('deliveryAvailable') : t('pickupOnly')}
                </span>
              </div>
              <div className="h-6 w-px bg-slate-200" />
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">Delivery Fee</span>
                <span className="font-bold text-slate-900">₹{shop.deliveryFee}</span>
              </div>
            </div>

            <button
              onClick={() => setShowCallModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl border border-slate-200 hover:bg-slate-100 bg-white text-slate-800 text-xs font-bold transition"
            >
              <PhoneCall className="w-4 h-4 text-emerald-600" />
              <span>{t('callButton')}</span>
            </button>
          </div>
        </div>

        {/* INVENTORY / CATALOG (Voice Assist banner & manual button removed — auto-listens continuously) */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-black text-slate-900">
                  {language === 'te' ? 'దుకాణంలోని సరుకులు & ధరలు' : language === 'hi' ? 'दुकान का सामान और दाम' : 'Store Products & Shelf Stock'}
                </h2>
                {isVoiceListening && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-800 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-full">
                    <Mic className="w-3 h-3 text-emerald-600 animate-pulse" />
                    <span>Auto-Listening Live</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                {voiceFeedback || 'Speak items anytime to add automatically to your bill (say "make bill" when done).'}
              </p>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition ${
                    selectedCategory === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Product Items Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {filteredInventory.map((item) => {
              const qtyInBasket = basket[item.id] || 0;
              const isOutOfStock = item.status === 'out_of_stock' || item.quantity <= 0;

              return (
                <div
                  key={item.id}
                  className={`bg-white rounded-3xl p-4 border transition flex flex-col justify-between ${
                    isOutOfStock
                      ? 'border-slate-200 opacity-60'
                      : 'border-slate-200 hover:border-emerald-400 hover:shadow-sm'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-1.5">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">
                        {item.category}
                      </span>
                      {isOutOfStock ? (
                        <span className="text-[10px] font-bold text-red-700 bg-red-50 px-2 py-0.5 rounded-full">
                          {t('outOfStock')}
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full">
                          {t('inStock')} ({item.quantity} {item.unit})
                        </span>
                      )}
                    </div>

                    <h4 className="font-bold text-slate-900 text-sm leading-snug">
                      {item.productName}
                    </h4>
                    {item.brand && (
                      <p className="text-[11px] text-slate-400 mt-0.5">{item.brand}</p>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                    <div>
                      <span className="text-base font-black text-slate-900">₹{item.price}</span>
                      <span className="text-[11px] text-slate-400 ml-1">/{item.unit}</span>
                    </div>

                    {/* Basket Controls */}
                    {isOutOfStock ? (
                      <span className="text-xs text-slate-400 italic">Unavailable</span>
                    ) : qtyInBasket > 0 ? (
                      <div className="flex items-center gap-1.5 bg-emerald-50 border border-emerald-300 rounded-xl p-0.5">
                        <button
                          onClick={() => updateBasketQty(item, -1)}
                          className="w-7 h-7 flex items-center justify-center text-emerald-800 hover:bg-emerald-200/60 rounded-lg transition"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-6 text-center font-black text-xs text-emerald-950">
                          {qtyInBasket}
                        </span>
                        <button
                          onClick={() => updateBasketQty(item, 1)}
                          className="w-7 h-7 flex items-center justify-center text-emerald-800 hover:bg-emerald-200/60 rounded-lg transition"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => updateBasketQty(item, 1)}
                        className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold transition flex items-center gap-1 shadow-sm"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Floating Basket Action Bar */}
        {basketItemCount > 0 && !showCheckoutModal && (
          <div className="fixed bottom-6 left-4 right-4 z-30 max-w-xl mx-auto bg-slate-900 text-white rounded-3xl p-4 shadow-2xl flex items-center justify-between border border-slate-700 animate-slideUp">
            <div>
              <span className="text-xs text-emerald-400 font-bold block">
                {basketItemCount} items selected
              </span>
              <span className="text-base font-black text-white">Total: ₹{basketTotal}</span>
            </div>

            <button
              onClick={() => setShowCheckoutModal(true)}
              className="px-5 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm flex items-center gap-2 transition shadow-md"
            >
              <span>View Bill & Order</span>
              <ShoppingBag className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* CHECKOUT & DIGITAL BILL QR MODAL */}
      {showCheckoutModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-black text-slate-900 text-base">Instant Order & Bill Checkout</h3>
                <p className="text-xs text-slate-500">{shop.name}</p>
              </div>
              <button
                onClick={() => {
                  setShowCheckoutModal(false);
                  setPlacedOrder(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {placedOrder ? (
              <div className="text-center py-4 space-y-4">
                <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full mb-1">
                    <Lock className="w-3 h-3" />
                    <span>Password Verified &amp; Bill Locked</span>
                  </span>
                  <h4 className="text-lg font-black text-slate-900">Verified Bill &amp; QR Ready!</h4>
                  <p className="text-xs text-slate-600 mt-1">
                    {placedOrder.invoiceNumber || `Order #${placedOrder.orderNumber}`} generated for {shop.name}.
                  </p>
                </div>

                {placedOrder.qrCodeDataUrl && (
                  <div className="p-3 bg-slate-50 rounded-2xl border border-emerald-200 inline-flex flex-col items-center space-y-1.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
                      Scan Verified Order &amp; Bill QR
                    </span>
                    <img
                      src={placedOrder.qrCodeDataUrl}
                      alt="Verified Bill QR"
                      className="w-40 h-40 rounded-xl border border-white shadow-sm bg-white p-1"
                    />
                    <span className="text-[10px] font-bold text-slate-500">
                      {placedOrder.qrReference || placedOrder.orderNumber} • ₹{placedOrder.total}
                    </span>
                  </div>
                )}

                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 text-left text-xs space-y-1">
                  <div className="flex justify-between font-bold">
                    <span>Order Total:</span>
                    <span className="text-emerald-700 font-black">₹{placedOrder.total}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Payment:</span>
                    <span className="uppercase">{placedOrder.paymentMethod}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Delivery To:</span>
                    <span>{placedOrder.deliveryAddress}</span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      pdfService.generateOrderInvoicePDF(placedOrder, shop, placedOrder.qrCodeDataUrl)
                    }
                    className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-4 h-4 text-emerald-400" />
                    <span>Download Bill PDF (with QR)</span>
                  </button>
                  <button
                    onClick={() => {
                      setShowCheckoutModal(false);
                      setPlacedOrder(null);
                    }}
                    className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
                  >
                    Close
                  </button>
                  <Link
                    to={`/order-status/${placedOrder.id}`}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5"
                  >
                    <span>Track Live Status</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Itemized Bill Calculation */}
                <div>
                  <span className="text-xs font-extrabold text-slate-700 block mb-2">Itemized Bill Breakdown</span>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {basketItems.map((item: any, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                      >
                        <div>
                          <span className="font-bold text-slate-800">{item.product.productName}</span>
                          <span className="text-slate-400 ml-1">× {item.requestedQuantity}</span>
                        </div>
                        <span className="font-black text-slate-900">₹{item.itemTotal}</span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-100 space-y-1 text-xs">
                    <div className="flex justify-between text-slate-500">
                      <span>Subtotal:</span>
                      <span>₹{basketSubtotal}</span>
                    </div>
                    <div className="flex justify-between text-slate-500">
                      <span>Delivery Fee:</span>
                      <span>₹{deliveryFee}</span>
                    </div>
                    <div className="flex justify-between text-base font-black text-slate-900 pt-1 border-t border-slate-200">
                      <span>Total Payable:</span>
                      <span className="text-emerald-700">₹{basketTotal}</span>
                    </div>
                  </div>
                </div>

                {/* Delivery Information */}
                <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
                  <span className="font-extrabold text-slate-700 block">Customer Information</span>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Your Full Name"
                      className="p-2 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                    />
                    <input
                      type="text"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="Mobile Number"
                      className="p-2 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                    />
                  </div>
                  <input
                    type="text"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="Delivery Address (Flat / House, Colony)"
                    className="w-full p-2 rounded-xl bg-slate-50 border border-slate-200 font-bold"
                  />
                </div>

                {/* Payment Option */}
                <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
                  <span className="font-extrabold text-slate-700 block">Payment Method</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('upi')}
                      className={`p-2.5 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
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
                      className={`p-2.5 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                        paymentMethod === 'cash'
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      <DollarSign className="w-4 h-4 text-emerald-600" />
                      <span>Cash on Delivery</span>
                    </button>
                  </div>
                </div>

                {/* Live Scannable Bill Payment QR */}
                {liveBillQRDataUrl && basketTotal > 0 && (
                  <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex items-center gap-3">
                    <img
                      src={liveBillQRDataUrl}
                      alt="Bill Payment QR Code"
                      className="w-24 h-24 rounded-xl border border-white bg-white p-1 shadow-sm shrink-0"
                    />
                    <div className="text-xs space-y-1">
                      <span className="font-black text-emerald-900 uppercase text-[10px] tracking-wider block">
                        Scannable Bill QR Ready
                      </span>
                      <p className="text-slate-700 font-bold">
                        Total: <span className="text-emerald-700 font-black">₹{basketTotal}</span> • {shop.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Scan QR to pay on the spot or unlock below with your Security Password.
                      </p>
                    </div>
                  </div>
                )}

                {/* Security Password / PIN Required to Finalize Bill & Lock QR */}
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <label className="font-extrabold text-slate-800 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Bill Security Password / PIN</span>
                    </label>
                    <span className="text-[10px] text-slate-400 font-semibold">
                      Default PIN: {voiceBiometrics.getProfile(shop.id)?.securityPin || '1234'}
                    </span>
                  </div>
                  <div className="relative flex items-center">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={billPassword}
                      onChange={(e) => {
                        setBillPassword(e.target.value);
                        if (passwordError) setPasswordError(null);
                      }}
                      placeholder="Enter password / PIN to generate Bill QR"
                      className="w-full p-2.5 pr-9 rounded-xl bg-white border border-slate-300 font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2.5 text-slate-400 hover:text-slate-700"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {passwordError && (
                    <p className="text-[11px] font-bold text-rose-600">{passwordError}</p>
                  )}
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    onClick={() => setShowCheckoutModal(false)}
                    className="flex-1 py-2.5 rounded-xl border border-slate-300 font-bold text-xs text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handlePlaceOrder}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-md transition flex items-center justify-center gap-1.5"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Confirm Password &amp; Bill QR</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* STORE QR STANDEE MODAL */}
      {showShopQRModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl border border-slate-200 text-center space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="font-black text-slate-900 text-sm">Official Store QR Standee</span>
              <button onClick={() => setShowShopQRModal(false)} className="p-1 rounded text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 inline-block">
              {shopQRDataUrl && (
                <img
                  src={shopQRDataUrl}
                  alt={`${shop.name} QR`}
                  className="w-56 h-56 mx-auto rounded-xl shadow-sm"
                />
              )}
            </div>

            <div className="text-xs text-slate-600">
              <p className="font-extrabold text-slate-900">{shop.name}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Scan with any smartphone camera to open live catalog and smart voice ordering.
              </p>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => {
                  if (shopQRDataUrl) {
                    const link = document.createElement('a');
                    link.href = shopQRDataUrl;
                    link.download = `${shop.name.replace(/\s+/g, '_')}_QR.png`;
                    link.click();
                  }
                }}
                className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Save QR PNG</span>
              </button>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(window.location.href);
                  alert('Store Link copied to clipboard!');
                }}
                className="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Copy Link</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Call Modal */}
      {showCallModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 text-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto mb-3">
              <PhoneCall className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-900 text-base">{shop.name}</h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              {shop.ownerName} • {shop.locality}
            </p>

            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 text-base font-black text-slate-800 mb-5">
              {shop.phone}
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => setShowCallModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold"
              >
                Close
              </button>
              <a
                href={`tel:${shop.phone}`}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <PhoneCall className="w-3.5 h-3.5" /> Call Store
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
