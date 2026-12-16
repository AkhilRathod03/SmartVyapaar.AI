import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Search,
  ArrowRight,
  Store,
  MapPin,
  Clock,
  ShieldCheck,
  CheckCircle2,
  PhoneCall,
  Users,
  Package,
  X,
  QrCode,
} from 'lucide-react';
import { VoiceInputModal } from '../../components/common/VoiceInputModal';
import {
  UnifiedDraftBillCard,
  SpotBillConfirmationResult,
} from '../../components/common/UnifiedDraftBillCard';
import { storage } from '../../services/storageService';
import { aiService } from '../../services/aiService';
import { unifiedVoiceEngine } from '../../services/unifiedVoiceEngine';
import { Shop, UnifiedDraftBill } from '../../types';
import { useLanguage } from '../../context/LanguageContext';

export const LandingPage: React.FC = () => {
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);
  const [isHoldingSpeak, setIsHoldingSpeak] = useState(false);
  const [holdTranscript, setHoldTranscript] = useState('');
  const [holdHint, setHoldHint] = useState<string | null>(null);
  const [impulxBookedModal, setImpulxBookedModal] = useState<{
    shop: Shop;
    draft: UnifiedDraftBill;
    bookedOrderId: string;
    confirmedResult: SpotBillConfirmationResult | null;
    billAccepted: boolean;
    isSubmitting: boolean;
  } | null>(null);

  const navigate = useNavigate();
  const { t, language } = useLanguage();

  const holdRecognitionRef = useRef<any>(null);
  const holdTranscriptRef = useRef('');
  const isHoldingRef = useRef(false);
  const holdStartedAtRef = useRef(0);
  const releaseTimerRef = useRef<any>(null);

  const locationState = storage.getLocation();
  const shops = storage.getShops().slice(0, 4);

  useEffect(() => {
    return () => {
      if (releaseTimerRef.current) clearTimeout(releaseTimerRef.current);
      if (holdRecognitionRef.current) {
        try {
          holdRecognitionRef.current.abort();
        } catch {}
      }
    };
  }, []);

  const stopHoldRecognition = (shouldAbort: boolean = false) => {
    if (holdRecognitionRef.current) {
      try {
        if (shouldAbort) holdRecognitionRef.current.abort();
        else holdRecognitionRef.current.stop();
      } catch {}
    }
  };

  const handleHoldStart = (e?: React.PointerEvent<HTMLButtonElement>) => {
    if (isHoldingRef.current) return;
    if (e) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
    }

    if (releaseTimerRef.current) clearTimeout(releaseTimerRef.current);
    isHoldingRef.current = true;
    holdStartedAtRef.current = Date.now();
    holdTranscriptRef.current = '';
    setHoldTranscript('');
    setHoldHint(null);
    setIsHoldingSpeak(true);

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      isHoldingRef.current = false;
      setIsHoldingSpeak(false);
      setIsVoiceOpen(true);
      return;
    }

    try {
      stopHoldRecognition(true);
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = language === 'te' ? 'te-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
      holdRecognitionRef.current = recognition;

      recognition.onresult = (event: any) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i][0].transcript + ' ';
        }
        const cleaned = combined.trim();
        if (cleaned) {
          holdTranscriptRef.current = cleaned;
          setHoldTranscript(cleaned);
        }
      };

      recognition.onerror = (err: any) => {
        if (err?.error === 'not-allowed' || err?.error === 'service-not-allowed') {
          isHoldingRef.current = false;
          setIsHoldingSpeak(false);
          setHoldHint('Microphone access needed. Tap below to enable mic or choose a sample.');
          setIsVoiceOpen(true);
        }
      };

      recognition.start();
    } catch {
      isHoldingRef.current = false;
      setIsHoldingSpeak(false);
      setIsVoiceOpen(true);
    }
  };

  const handleImpulxVoiceQuery = async (spoken: string) => {
    const trimmed = spoken.trim();
    if (!trimmed) return;

    // Check if customer asked to book/order items from a specific shop via the IMPULX Hold & Speak button
    const hasBookingIntent = /\b(?:book|booking|reserve|order|buy)\b/i.test(trimmed);
    const { shopQuery, matchedShops } = aiService.extractShopFromQuery(trimmed);
    const resolved = unifiedVoiceEngine.resolveShopFromText(trimmed);
    const targetShop = resolved.exactShop || (matchedShops.length === 1 ? matchedShops[0] : null);
    const parsedItems = aiService.parseCustomerRequest(trimmed);

    if (hasBookingIntent && targetShop && parsedItems.length > 0) {
      const searchRes = aiService.searchAndRankShops(parsedItems, {
        shopQuery: shopQuery || targetShop.name,
      });
      const shopMatch = searchRes.completeMatches[0] || searchRes.partialMatches[0];

      if (shopMatch && shopMatch.availableItems.length > 0) {
        const baseDraft = unifiedVoiceEngine.createEmptyDraft(shopMatch.shop, 'mode_b');
        const draftItems = shopMatch.availableItems.map((it) => ({
          productId: it.product.id,
          productName: it.product.productName,
          quantity: Math.min(it.requestedQuantity, Math.max(1, it.availableQuantity)),
          unit: it.product.unit,
          unitPrice: it.unitPrice,
          totalPrice: it.unitPrice * Math.min(it.requestedQuantity, Math.max(1, it.availableQuantity)),
          availableStock: it.availableQuantity,
          isAvailable: true,
        }));
        const subtotal = draftItems.reduce((sum, i) => sum + i.totalPrice, 0);
        const orderType: 'delivery' | 'pickup' = shopMatch.shop.isDeliveryAvailable ? 'delivery' : 'pickup';
        const deliveryFee =
          orderType === 'delivery' && subtotal > 0
            ? shopMatch.shop.deliveryMinOrder && subtotal >= shopMatch.shop.deliveryMinOrder
              ? 0
              : shopMatch.shop.deliveryFee
            : 0;
        const draft: UnifiedDraftBill = {
          ...baseDraft,
          orderType,
          items: draftItems,
          missingItems: shopMatch.missingItems.map((m) => m.canonicalName),
          subtotal,
          deliveryFee,
          total: subtotal + deliveryFee,
          status: 'confirmed',
        };

        const booked = await storage.createDirectVoiceBookingWithQR(draft);
        setImpulxBookedModal({
          shop: shopMatch.shop,
          draft,
          bookedOrderId: booked.order.id,
          billAccepted: false,
          isSubmitting: false,
          confirmedResult: {
            mode: 'mode_b',
            order: booked.order,
            invoice: booked.invoice,
            orderQrDataUrl: booked.orderQrDataUrl,
            spotPayQrDataUrl: booked.spotPayQrDataUrl,
            isDirectBookingWithQR: true,
          },
        });

        if ('speechSynthesis' in window) {
          try {
            window.speechSynthesis.cancel();
            const msg = `Booked ${draftItems.map((i) => `${i.quantity} ${i.unit} ${i.productName}`).join(', ')} from ${shopMatch.shop.name}. Total bill ${booked.order.total} rupees. Your QR bill is ready.`;
            const u = new SpeechSynthesisUtterance(msg);
            u.lang = language === 'te' ? 'te-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
            window.speechSynthesis.speak(u);
          } catch {}
        }
        return;
      }
    }

    navigate(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  const handleHoldEnd = () => {
    if (!isHoldingRef.current) return;
    isHoldingRef.current = false;
    setIsHoldingSpeak(false);
    const heldDuration = Date.now() - holdStartedAtRef.current;

    stopHoldRecognition(false);

    releaseTimerRef.current = setTimeout(() => {
      const spoken = holdTranscriptRef.current.trim();
      if (spoken.length >= 2) {
        void handleImpulxVoiceQuery(spoken);
      } else if (heldDuration < 320) {
        setIsVoiceOpen(true);
      } else {
        setHoldHint(
          language === 'te'
            ? 'మాట్లాడేటప్పుడు IMPULX బటన్‌ను నొక్కి ఉంచండి (ఉదా: "I want 1kg rice from Sri Vasavi kirana and general stores").'
            : language === 'hi'
            ? 'बोलते समय IMPULX बटन दबाए रखें (जैसे: "I want 1kg rice from Sri Vasavi kirana and general stores")।'
            : 'Keep holding IMPULX while speaking (e.g. "I want 1kg rice from Sri Vasavi kirana and general stores").'
        );
      }
    }, 220);
  };

  const handleQuickPrompt = (promptText: string) => {
    navigate(`/search?q=${encodeURIComponent(promptText)}`);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* HERO SECTION */}
      <section className="relative overflow-hidden bg-gradient-to-b from-slate-900 via-slate-900 to-slate-800 text-white pt-12 pb-16 sm:pt-16 sm:pb-24">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          {/* Location Badge */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-800/90 border border-slate-700 text-slate-200 text-xs font-semibold mb-6">
            <MapPin className="w-3.5 h-3.5 text-emerald-400" />
            <span>{locationState.locality}, {locationState.city}</span>
          </div>

          {/* Simple Headline */}
          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight text-white max-w-3xl mx-auto leading-tight sm:leading-[1.15]">
            {t('heroTitle')}{' '}
            <span className="text-emerald-400">
              {t('heroTitleHighlight')}
            </span>
          </h1>

          {/* Subheading */}
          <p className="mt-4 text-sm sm:text-lg text-slate-300 max-w-2xl mx-auto font-normal leading-relaxed">
            {t('heroSubtitle')}
          </p>

          {/* Organic Layered IMPULX Hold-to-Speak Button */}
          <div className="mt-8 flex flex-col items-center select-none">
            <button
              type="button"
              onPointerDown={handleHoldStart}
              onPointerUp={handleHoldEnd}
              onPointerCancel={handleHoldEnd}
              onContextMenu={(e) => e.preventDefault()}
              onKeyDown={(e) => {
                if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
                  e.preventDefault();
                  handleHoldStart();
                }
              }}
              onKeyUp={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                  handleHoldEnd();
                }
              }}
              title="Hold IMPULX button and speak your order"
              aria-label="IMPULX — Hold to Speak"
              className={`impulx-blob-float group relative w-[310px] sm:w-[380px] h-[162px] sm:h-[196px] flex items-center justify-center focus:outline-none cursor-pointer transition-transform duration-200 touch-none ${
                isHoldingSpeak ? 'scale-[1.06]' : 'hover:scale-[1.03] active:scale-[0.98]'
              }`}
            >
              {/* Layered Organic SVG Silhouette & Glow */}
              <svg
                viewBox="0 0 420 220"
                className={`absolute inset-0 w-full h-full overflow-visible transition-all duration-300 ${
                  isHoldingSpeak
                    ? 'drop-shadow-[0_0_52px_rgba(16,185,129,0.9)]'
                    : 'drop-shadow-[0_0_28px_rgba(16,185,129,0.45)] group-hover:drop-shadow-[0_0_40px_rgba(20,184,166,0.7)]'
                }`}
                aria-hidden="true"
              >
                <defs>
                  {/* Back translucent glass halo gradients */}
                  <linearGradient id="impulxBackGrad1" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.42" />
                    <stop offset="55%" stopColor="#0f766e" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#134e4a" stopOpacity="0.2" />
                  </linearGradient>
                  <linearGradient id="impulxBackGrad2" x1="15%" y1="100%" x2="85%" y2="0%">
                    <stop offset="0%" stopColor="#14b8a6" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#5eead4" stopOpacity="0.36" />
                  </linearGradient>

                  {/* Main glossy emerald-to-deep-teal body gradient */}
                  <linearGradient id="impulxMainGrad" x1="6%" y1="35%" x2="96%" y2="75%">
                    <stop offset="0%" stopColor="#34f5b2" />
                    <stop offset="28%" stopColor="#10b981" />
                    <stop offset="68%" stopColor="#047857" />
                    <stop offset="100%" stopColor="#033b35" />
                  </linearGradient>

                  {/* Bright cyan-mint left-lobe inner aura */}
                  <radialGradient id="impulxLeftGlow" cx="25%" cy="48%" r="48%">
                    <stop offset="0%" stopColor="#a7f3d0" stopOpacity="0.72" />
                    <stop offset="55%" stopColor="#10b981" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#047857" stopOpacity="0" />
                  </radialGradient>

                  {/* Glossy specular top-left rim highlight */}
                  <linearGradient id="impulxRimGrad" x1="10%" y1="0%" x2="90%" y2="100%">
                    <stop offset="0%" stopColor="#ecfdf5" stopOpacity="0.98" />
                    <stop offset="35%" stopColor="#6ee7b7" stopOpacity="0.8" />
                    <stop offset="75%" stopColor="#14b8a6" stopOpacity="0.4" />
                    <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.55" />
                  </linearGradient>
                </defs>

                {/* Back Halo Layer 1: Left-high organic crest + bottom cradle */}
                <path
                  d="M 28 118 C 28 66, 76 18, 134 18 C 186 18, 224 44, 276 44 C 334 44, 390 74, 390 120 C 390 166, 336 186, 276 186 C 230 186, 198 206, 146 206 C 78 206, 28 168, 28 118 Z"
                  fill="url(#impulxBackGrad1)"
                  stroke="#5eead4"
                  strokeOpacity="0.18"
                  strokeWidth="1"
                />

                {/* Back Halo Layer 2: Right-shifted translucent glass lobe */}
                <path
                  d="M 42 114 C 42 68, 86 40, 142 40 C 194 40, 232 32, 294 32 C 356 32, 398 72, 398 116 C 398 164, 348 192, 286 192 C 238 192, 194 176, 140 176 C 84 176, 42 158, 42 114 Z"
                  fill="url(#impulxBackGrad2)"
                  stroke="#99f6e4"
                  strokeOpacity="0.22"
                  strokeWidth="1"
                />

                {/* Main Organic Double-Lobe Blob */}
                <path
                  d="M 38 118 C 38 74, 66 42, 114 42 C 160 42, 184 58, 214 58 C 244 58, 278 48, 314 48 C 358 48, 384 78, 384 116 C 384 154, 356 180, 316 180 C 276 180, 246 168, 214 168 C 182 168, 156 184, 114 184 C 66 184, 38 156, 38 118 Z"
                  fill="url(#impulxMainGrad)"
                />
                {/* Inner radial glow */}
                <path
                  d="M 38 118 C 38 74, 66 42, 114 42 C 160 42, 184 58, 214 58 C 244 58, 278 48, 314 48 C 358 48, 384 78, 384 116 C 384 154, 356 180, 316 180 C 276 180, 246 168, 214 168 C 182 168, 156 184, 114 184 C 66 184, 38 156, 38 118 Z"
                  fill="url(#impulxLeftGlow)"
                />
                {/* Glossy specular edge stroke */}
                <path
                  d="M 38 118 C 38 74, 66 42, 114 42 C 160 42, 184 58, 214 58 C 244 58, 278 48, 314 48 C 358 48, 384 78, 384 116 C 384 154, 356 180, 316 180 C 276 180, 246 168, 214 168 C 182 168, 156 184, 114 184 C 66 184, 38 156, 38 118 Z"
                  fill="none"
                  stroke="url(#impulxRimGrad)"
                  strokeWidth="3.2"
                />

                {/* Top-right 3 glowing cyan accent dashes */}
                <g stroke="#22d3ee" strokeWidth="4.5" strokeLinecap="round" className="drop-shadow-[0_0_8px_rgba(34,211,238,0.95)]">
                  <line x1="342" y1="30" x2="345" y2="12" />
                  <line x1="358" y1="36" x2="371" y2="21" />
                  <line x1="369" y1="49" x2="387" y2="43" />
                </g>
              </svg>

              {/* Foreground Crisp Icon + Divider + Text */}
              <div className="relative z-10 flex items-center justify-center gap-4 sm:gap-5 px-7 pt-1">
                {/* Classic Bold Microphone Vector matching reference */}
                <svg
                  viewBox="0 0 48 64"
                  className="w-10 h-12 sm:w-12 sm:h-14 text-white drop-shadow-[0_2px_10px_rgba(255,255,255,0.45)] group-hover:scale-105 transition-transform shrink-0"
                  fill="none"
                  aria-hidden="true"
                >
                  {/* Mic Capsule */}
                  <rect x="15" y="5" width="18" height="31" rx="9" fill="currentColor" />
                  {/* Mic Cradle U-Arc */}
                  <path
                    d="M9 28 C9 37.5, 15.7 44.5, 24 44.5 C 32.3 44.5, 39 37.5, 39 28"
                    stroke="currentColor"
                    strokeWidth="4.2"
                    strokeLinecap="round"
                  />
                  {/* Stem */}
                  <line x1="24" y1="44.5" x2="24" y2="55" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" />
                  {/* Stand Base */}
                  <line x1="14" y1="55.5" x2="34" y2="55.5" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
                </svg>

                {/* Crisp Vertical Divider */}
                <span
                  aria-hidden="true"
                  className="w-[1.5px] h-14 sm:h-16 bg-white/55 rounded-full shrink-0"
                />

                {/* Right Text Block */}
                <div className="text-left">
                  <span className="block text-[24px] sm:text-[30px] font-black tracking-wider uppercase text-white leading-none drop-shadow-sm">
                    IMPULX
                  </span>
                  <span className="block text-sm sm:text-[17px] font-semibold text-emerald-100/95 mt-1.5 tracking-normal">
                    {isHoldingSpeak
                      ? language === 'te'
                        ? '● వింటున్నాను... మాట్లాడండి'
                        : language === 'hi'
                        ? '● सुन रहे हैं... बोलिए'
                        : '● Listening... Release to Find'
                      : language === 'te'
                      ? 'నొక్కి పట్టుకుని మాట్లాడండి'
                      : language === 'hi'
                      ? 'दबाकर बोलें'
                      : 'Hold to Speak'}
                  </span>
                </div>
              </div>
            </button>

            {/* Live Hold-to-Speak Status & Transcript Bar */}
            {isHoldingSpeak && (
              <div className="mt-3 px-4 py-2.5 rounded-2xl bg-emerald-950/90 border border-emerald-400/60 text-emerald-100 text-xs sm:text-sm font-bold flex items-center gap-2.5 shadow-lg max-w-xl animate-fadeIn">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping shrink-0" />
                <span>
                  {holdTranscript
                    ? `"${holdTranscript}"`
                    : 'Listening... Speak your item & shop (e.g. "I want 1kg rice from Sri Vasavi kirana and general stores")'}
                </span>
              </div>
            )}

            {!isHoldingSpeak && holdHint && (
              <div className="mt-3 flex flex-col items-center gap-1.5 text-xs text-amber-300 font-semibold max-w-xl">
                <span>{holdHint}</span>
                <button
                  type="button"
                  onClick={() => setIsVoiceOpen(true)}
                  className="text-emerald-300 underline font-bold hover:text-emerald-200"
                >
                  Open Voice Picker / Try Sample Voice Queries
                </button>
              </div>
            )}
          </div>

          {/* Quick sample chips in local languages */}
          <div className="mt-6 max-w-2xl mx-auto">
            <div className="flex items-center justify-center flex-wrap gap-2 text-xs">
              <span className="text-slate-400 font-semibold">{t('popularQueries')}</span>
              <button
                onClick={() => handleQuickPrompt('I want 1kg rice from Sri Vasavi kirana and general stores')}
                className="px-3 py-1.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-700 hover:bg-emerald-900 transition font-semibold"
              >
                "1kg rice from Sri Vasavi Kirana"
              </button>
              <button
                onClick={() => handleQuickPrompt('నాకు ఒక ఆయిల్ ప్యాకెట్, రెండు ట్యూబ్ లైట్లు, ఐదు సబ్బులు కావాలి')}
                className="px-3 py-1.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800 hover:bg-emerald-900 transition font-medium"
              >
                తెలుగు: "1 ఆయిల్, 2 ట్యూబ్ లైట్లు, 5 సబ్బులు"
              </button>
              <button
                onClick={() => handleQuickPrompt('1 तेल पैकेट, 2 ट्यूब लाइट और 5 साबुन चाहिए')}
                className="px-3 py-1.5 rounded-full bg-slate-800 text-teal-300 border border-slate-700 hover:bg-slate-700 transition font-medium"
              >
                हिंदी: "1 तेल, 2 ट्यूब लाइट, 5 साबुन"
              </button>
              <button
                onClick={() => handleQuickPrompt('1 oil packet, 2 tube lights and 5 soaps')}
                className="px-3 py-1.5 rounded-full bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 transition"
              >
                English: "1 oil, 2 tube lights, 5 soaps"
              </button>
            </div>
          </div>

          {/* Action CTAs */}
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              to="/search"
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition shadow-lg flex items-center justify-center gap-2"
            >
              <Search className="w-4 h-4" />
              <span>{t('findProducts')}</span>
            </Link>
            <Link
              to="/shopkeeper"
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-sm transition flex items-center justify-center gap-2"
            >
              <Store className="w-4 h-4 text-emerald-400" />
              <span>{t('shopkeeperMode')}</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 3 SIMPLE STEPS */}
      <section className="py-14 bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-xl mx-auto mb-10">
            <h2 className="text-2xl font-black text-slate-900">
              {t('howItWorksTitle')}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-slate-50 p-6 rounded-3xl border border-slate-200 text-center">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 font-black text-lg flex items-center justify-center mx-auto mb-4">
                1
              </div>
              <h3 className="font-extrabold text-slate-900 text-base mb-1.5">
                {t('step1Title')}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {t('step1Desc')}
              </p>
            </div>

            <div className="bg-slate-50 p-6 rounded-3xl border border-slate-200 text-center">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 font-black text-lg flex items-center justify-center mx-auto mb-4">
                2
              </div>
              <h3 className="font-extrabold text-slate-900 text-base mb-1.5">
                {t('step2Title')}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {t('step2Desc')}
              </p>
            </div>

            <div className="bg-slate-50 p-6 rounded-3xl border border-slate-200 text-center">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 font-black text-lg flex items-center justify-center mx-auto mb-4">
                3
              </div>
              <h3 className="font-extrabold text-slate-900 text-base mb-1.5">
                {t('step3Title')}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {t('step3Desc')}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* TWO SIDES: CUSTOMER & SHOPKEEPER */}
      <section className="py-14 bg-slate-50 border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* Customer Box */}
            <div className="bg-white p-7 rounded-3xl border border-slate-200 shadow-sm flex flex-col justify-between">
              <div>
                <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-2.5 py-1 rounded-md uppercase tracking-wider">
                  {language === 'te' ? 'కస్టమర్ల కోసం' : language === 'hi' ? 'ग्राहकों के लिए' : 'For Customers'}
                </span>
                <h3 className="text-xl font-black text-slate-900 mt-3 mb-2">
                  {language === 'te' ? 'షాపుల వెంట తిరగకుండా సరుకులు కనుక్కోండి' : language === 'hi' ? 'दुकानों के चक्कर लगाए बिना सामान ढूंढें' : 'No more running from shop to shop'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mb-4">
                  {language === 'te'
                    ? 'మొత్తం సరుకుల లిస్ట్ ఏ షాపులో దొరుకుతుందో, మొత్తం ఖరీదు ఎంతో ముందే తెలుసుకోండి.'
                    : language === 'hi'
                    ? 'पता करें कि पूरा सामान किस दुकान में मिलेगा और कुल कितना खर्च आएगा।'
                    : 'Search your whole basket in one go and see total prices across neighborhood shops.'}
                </p>
              </div>

              <Link
                to="/search"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs sm:text-sm hover:bg-emerald-700 transition w-fit"
              >
                <span>{t('findProducts')}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            {/* Shopkeeper Box */}
            <div className="bg-white p-7 rounded-3xl border border-slate-200 shadow-sm flex flex-col justify-between">
              <div>
                <span className="text-xs font-bold text-slate-800 bg-slate-100 px-2.5 py-1 rounded-md uppercase tracking-wider">
                  {language === 'te' ? 'దుకాణదారుల కోసం' : language === 'hi' ? 'दुकानदारों के लिए' : 'For Local Shopkeepers'}
                </span>
                <h3 className="text-xl font-black text-slate-900 mt-3 mb-2">
                  {language === 'te' ? 'కష్టమైన సాఫ్ట్‌వేర్ లేకుండా మీ దుకాణం నడపండి' : language === 'hi' ? 'बिना कंप्यूटर सीखे दुकान का हिसाब रखें' : 'Manage your shop without complicated software'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mb-4">
                  {language === 'te'
                    ? 'ఫోన్ లో చెప్పండి — సరుకులు రావడం, కస్టమర్ల ఖాతా ఉధార్ లెక్కలు మరియు ఖర్చులు ఆటోమేటిక్ గా రికార్డు అవుతాయి.'
                    : language === 'hi'
                    ? 'बोलकर दर्ज करें — सामान आना, ग्राहकों का उधार खाता और दैनिक खर्च तुरंत सेव होगा।'
                    : 'Speak to restock, log customer credit (Khata), and view simple daily reports.'}
                </p>
              </div>

              <Link
                to="/shopkeeper"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white font-bold text-xs sm:text-sm hover:bg-slate-800 transition w-fit"
              >
                <span>{t('shopkeeperMode')}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* LOCAL STORES LIST */}
      <section className="py-14 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900">
                {t('nearbyShops')} ({locationState.locality})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {language === 'te' ? 'మీ పరిసరాల్లోని నమ్మకమైన కిరాణా దుకాణాలు' : language === 'hi' ? 'आपके इलाके की भरोसेमंद दुकानें' : 'Verified local neighborhood stores'}
              </p>
            </div>
            <Link
              to="/shops"
              className="text-emerald-700 hover:text-emerald-800 text-xs sm:text-sm font-bold flex items-center gap-1"
            >
              <span>View all ({storage.getShops().length})</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            {shops.map((shop) => (
              <div
                key={shop.id}
                className="bg-slate-50 rounded-2xl border border-slate-200 p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-1 mb-2">
                    <h4 className="font-bold text-slate-900 text-sm truncate">{shop.name}</h4>
                    <span className="text-xs font-bold text-slate-800 bg-white px-1.5 py-0.5 rounded border border-slate-200 shrink-0">
                      ★ {shop.rating}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{shop.locality} • <strong>{shop.distanceKm} km</strong></span>
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-between text-xs">
                  <span className="text-[11px] text-slate-500">
                    {shop.isDeliveryAvailable ? '🛵 Delivery' : '🏪 Pickup'}
                  </span>
                  <Link
                    to={`/shop/${shop.id}`}
                    className="font-bold text-emerald-700 hover:text-emerald-800"
                  >
                    {t('viewShopButton')} →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Voice Input Modal */}
      <VoiceInputModal
        isOpen={isVoiceOpen}
        onClose={() => setIsVoiceOpen(false)}
        onSelectVoiceQuery={(text) => {
          void handleImpulxVoiceQuery(text);
        }}
      />

      {/* IMPULX Direct Voice Booking & QR Bill Modal */}
      {impulxBookedModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-950 rounded-3xl border border-emerald-500/50 max-w-md w-full shadow-2xl overflow-hidden my-auto">
            <div className="px-4 py-3 bg-gradient-to-r from-emerald-950 via-slate-900 to-blue-950 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-white">
                <QrCode className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-black uppercase tracking-wide">
                  IMPULX Direct Booking &amp; QR Bill
                </span>
              </div>
              <button
                type="button"
                onClick={() => setImpulxBookedModal(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                aria-label="Close booked QR bill"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 max-h-[82vh] overflow-y-auto">
              <UnifiedDraftBillCard
                draft={impulxBookedModal.draft}
                shop={impulxBookedModal.shop}
                billAccepted={impulxBookedModal.billAccepted}
                confirmedResult={impulxBookedModal.confirmedResult}
                isSubmitting={impulxBookedModal.isSubmitting}
                onChangeCustomer={(customerId, customerName, customerPhone) =>
                  setImpulxBookedModal((prev) =>
                    prev
                      ? {
                          ...prev,
                          draft: { ...prev.draft, customerId, customerName, customerPhone },
                        }
                      : prev
                  )
                }
                onUpdateQuantity={() => {}}
                onRemoveItem={() => {}}
                onChangeOrderType={() => {}}
                onChangeAddress={() => {}}
                onChangeInstructions={() => {}}
                onChangePaymentMethod={(pm) =>
                  setImpulxBookedModal((prev) =>
                    prev ? { ...prev, draft: { ...prev.draft, paymentMethod: pm } } : prev
                  )
                }
                onAcceptTotalBill={() =>
                  setImpulxBookedModal((prev) =>
                    prev ? { ...prev, billAccepted: true, confirmedResult: null } : prev
                  )
                }
                onFinalizeSpotQRBill={async (paidNowAmount, cashTendered) => {
                  if (!impulxBookedModal || impulxBookedModal.isSubmitting) return;
                  setImpulxBookedModal((prev) => (prev ? { ...prev, isSubmitting: true } : prev));
                  const res = await storage.finalizeSpotBillWithPartialAndKhata({
                    draft: impulxBookedModal.draft,
                    paidNowAmount,
                    cashTendered,
                    existingOrderId: impulxBookedModal.bookedOrderId,
                    paymentMethod: impulxBookedModal.draft.paymentMethod || 'upi',
                  });
                  setImpulxBookedModal((prev) =>
                    prev
                      ? {
                          ...prev,
                          isSubmitting: false,
                          billAccepted: false,
                          confirmedResult: {
                            mode: 'mode_b',
                            order: res.order,
                            invoice: res.invoice,
                            orderQrDataUrl: res.orderQrDataUrl,
                            khataQrDataUrl: res.khataQrDataUrl,
                            khataQrReference: res.khataQrReference,
                            paidAmount: res.paidAmount,
                            cashChange: res.cashChange,
                            remainingKhataBalance: res.remainingKhataBalance,
                            isSpotQRBill: true,
                          },
                        }
                      : prev
                  );
                }}
                onCancelOrder={() => setImpulxBookedModal(null)}
                onNavigateTrack={(orderId) => {
                  setImpulxBookedModal(null);
                  navigate(`/order-status/${orderId}`);
                }}
                onStartNewOrder={() => setImpulxBookedModal(null)}
              />

              {impulxBookedModal.confirmedResult?.isDirectBookingWithQR && (
                <button
                  type="button"
                  onClick={() =>
                    setImpulxBookedModal((prev) =>
                      prev ? { ...prev, confirmedResult: null, billAccepted: true } : prev
                    )
                  }
                  className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/40 font-bold text-xs transition"
                >
                  Scan &amp; Pay Partial / Cash Change / Add Remaining to Khata (QR)
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
