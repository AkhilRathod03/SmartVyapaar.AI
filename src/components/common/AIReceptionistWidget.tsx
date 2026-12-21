import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  Send,
  PhoneCall,
  Store,
  Clock,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Sparkles,
  CheckCircle2,
  Pause,
  Play,
  Square,
  RotateCcw,
  Search,
  ChevronDown,
  MapPin,
  ShieldCheck,
  Receipt,
  Package,
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { storage } from '../../services/storageService';
import { pdfService } from '../../services/pdfService';
import { unifiedVoiceEngine } from '../../services/unifiedVoiceEngine';
import { conversationalBilling } from '../../services/conversationalBillingService';
import { useLanguage } from '../../context/LanguageContext';
import {
  ConversationSegment,
  LiveSessionStatus,
  ParsedProductRequest,
  Shop,
  ShopSearchResult,
  UnifiedDraftBill,
  UnifiedOrderingMode,
} from '../../types';
import {
  UnifiedDraftBillCard,
  SpotBillConfirmationResult,
} from './UnifiedDraftBillCard';

interface ChatMessage {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  time: string;
  availableShopResults?: ShopSearchResult[];
  requestedProducts?: ParsedProductRequest[];
  suggestedActions?: { label: string; action: string; data?: any }[];
}

export const AIReceptionistWidget: React.FC = () => {
  const { language, setLanguage } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const isShopkeeperRoute = location.pathname.startsWith('/shopkeeper');

  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<UnifiedOrderingMode>(isShopkeeperRoute ? 'mode_a' : 'mode_b');
  const [shops, setShops] = useState<Shop[]>(() => storage.getShops());
  const [selectedShopId, setSelectedShopId] = useState<string>(
    () => storage.getShops()[0]?.id || 'shop-1'
  );
  const [selectedShopExplicitly, setSelectedShopExplicitly] = useState(false);
  const [showShopPicker, setShowShopPicker] = useState(false);
  const [showShopCatalog, setShowShopCatalog] = useState(false);
  const [shopSearchTerm, setShopSearchTerm] = useState('');

  const selectedShop = shops.find((s) => s.id === selectedShopId) || shops[0];
  const shopInventory = storage.getInventory(selectedShop.id);

  // Unified Voice & Session States
  const [sessionStatus, setSessionStatus] = useState<LiveSessionStatus>('ready');
  const [consentGranted, setConsentGranted] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [interimSpeech, setInterimSpeech] = useState('');
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [isSoundMuted, setIsSoundMuted] = useState(false);
  const [speechVolume, setSpeechVolume] = useState(1);

  // Conversation, Draft & Confirmed States
  const [input, setInput] = useState('');
  const [segments, setSegments] = useState<ConversationSegment[]>([]);
  const [draft, setDraft] = useState<UnifiedDraftBill>(() =>
    unifiedVoiceEngine.createEmptyDraft(selectedShop, isShopkeeperRoute ? 'mode_a' : 'mode_b')
  );
  const [ambiguousShopChoices, setAmbiguousShopChoices] = useState<Shop[]>([]);
  const [billAccepted, setBillAccepted] = useState(false);
  const [spokenPaidPreset, setSpokenPaidPreset] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedResult, setConfirmedResult] = useState<SpotBillConfirmationResult | null>(null);
  const [showShopkeeperModal, setShowShopkeeperModal] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'msg-init',
      sender: 'bot',
      text:
        language === 'te'
          ? `నమస్కారం! నేను మీ IMPULX AI 24/7 అసిస్టెంట్. ముందుగా షాప్ ఎంచుకొని వాయిస్ లేదా టెక్స్ట్ ద్వారా ఆర్డర్ చేయండి.`
          : language === 'hi'
            ? `नमस्ते! मैं आपका IMPULX AI 24/7 असिस्टेंट हूँ। अपनी दुकान चुनें और बोलकर या लिखकर ऑर्डर करें।`
            : `Welcome to IMPULX AI! Select any local shop above, then tap "Speak Your Order" or type what you need.`,
      time: 'Just now',
      suggestedActions: [
        { label: '🛒 Order 1kg Rice, 2 Oil, 5 Soaps', action: 'ask', data: 'I need 1 kg rice, 2 litres oil and 5 soaps' },
        { label: '📦 Order Status', action: 'ask', data: 'Where is my order?' },
        { label: '📄 My Khata PDF', action: 'get_khata_pdf' },
        { label: '📞 Call Store', action: 'talk_shopkeeper' },
      ],
    },
  ]);

  const recognitionRef = useRef<any>(null);
  const isRecognitionRunningRef = useRef(false);
  const wantListeningRef = useRef(false);
  const isPausedRef = useRef(false);
  const isOpenRef = useRef(isOpen);
  const isSpeakingRef = useRef(false);
  const silenceTimerRef = useRef<any>(null);
  const deferredReplyTimerRef = useRef<any>(null);
  const processedResultIdxRef = useRef<number>(0);
  const transcriptRef = useRef('');
  const draftRef = useRef(draft);
  const modeRef = useRef(mode);
  const languageRef = useRef(language);
  const selectedShopExplicitRef = useRef(selectedShopExplicitly);
  const sessionIdempotencyRef = useRef(`idem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  const scrollRef = useRef<HTMLDivElement>(null);

  draftRef.current = draft;
  modeRef.current = mode;
  languageRef.current = language;
  isOpenRef.current = isOpen;
  isPausedRef.current = isPaused;
  selectedShopExplicitRef.current = selectedShopExplicitly;

  // Sync shops & inventory when storage updates
  useEffect(() => {
    const sync = () => setShops(storage.getShops());
    const unsub = storage.subscribe(sync);
    return () => unsub();
  }, []);

  // Listen for Shopkeeper Mode "Live IMPULX" button click to open Live Counter Billing directly
  useEffect(() => {
    const handleOpenLiveBilling = (evt: Event) => {
      const detail = (evt as CustomEvent<{ mode?: UnifiedOrderingMode; shopId?: string }>).detail || {};
      const nextMode: UnifiedOrderingMode = detail.mode || 'mode_a';
      const targetShop =
        (detail.shopId ? shops.find((s) => s.id === detail.shopId) : undefined) || selectedShop;
      setMode(nextMode);
      setConsentGranted(true);
      if (detail.shopId && targetShop && targetShop.id !== selectedShopId) {
        setSelectedShopId(targetShop.id);
        setSelectedShopExplicitly(true);
        setDraft(unifiedVoiceEngine.createEmptyDraft(targetShop, nextMode));
      } else {
        setDraft((prev) => ({
          ...prev,
          mode: nextMode,
          orderType: nextMode === 'mode_a' ? 'pickup' : prev.orderType,
        }));
      }
      setIsOpen(true);
      wantListeningRef.current = true;
      isPausedRef.current = false;
      setIsPaused(false);
    };
    window.addEventListener('impulx:open-live-billing', handleOpenLiveBilling);
    return () => window.removeEventListener('impulx:open-live-billing', handleOpenLiveBilling);
  }, [shops, selectedShop, selectedShopId]);

  // Sync draft <-> active store basket & yield ShopDetailPage mic when widget drawer opens
  const syncDraftToShopBasket = useCallback((nextDraft: UnifiedDraftBill) => {
    const nextBasket: Record<string, number> = {};
    for (const it of nextDraft.items) {
      if (it.productId && it.quantity > 0) {
        nextBasket[it.productId] = it.quantity;
      }
    }
    storage.setShopBasket(nextDraft.shopId, nextBasket, 'ai_widget');
  }, []);

  const hydrateDraftFromShopBasket = useCallback(
    (targetShopId: string, basketMap: Record<string, number>) => {
      const targetShop = shops.find((s) => s.id === targetShopId);
      if (!targetShop) return;
      const inv = storage.getInventory(targetShop.id);
      const items = Object.entries(basketMap)
        .map(([itemId, qty]) => {
          const match = inv.find((i) => i.id === itemId);
          if (!match || qty <= 0) return null;
          return {
            productId: match.id,
            productName: match.productName,
            quantity: Math.min(qty, Math.max(1, match.quantity)),
            unit: match.unit,
            unitPrice: match.price,
            totalPrice: match.price * Math.min(qty, Math.max(1, match.quantity)),
            availableStock: match.quantity,
            isAvailable: match.quantity > 0,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      setDraft((prev) => {
        const subtotal = items.reduce((s, it) => s + it.totalPrice, 0);
        const deliveryFee =
          prev.mode === 'mode_b' && prev.orderType === 'delivery' && subtotal > 0
            ? targetShop.deliveryMinOrder && subtotal >= targetShop.deliveryMinOrder
              ? 0
              : targetShop.deliveryFee
            : 0;
        return {
          ...prev,
          shopId: targetShop.id,
          shopName: targetShop.name,
          items,
          subtotal,
          deliveryFee,
          total: Math.max(0, subtotal - prev.discount + prev.tax + deliveryFee),
        };
      });
    },
    [shops]
  );

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('impulx:widget-mic-state', { detail: { active: isOpen } }));
    if (isOpen && location.pathname.startsWith('/shop/')) {
      const routeShopId = location.pathname.replace('/shop/', '').split('/')[0];
      const routeShop = shops.find((s) => s.id === routeShopId);
      if (routeShop) {
        if (routeShop.id !== selectedShopId) {
          setSelectedShopId(routeShop.id);
          setSelectedShopExplicitly(true);
        }
        const liveBasket = storage.getShopBasket(routeShop.id);
        hydrateDraftFromShopBasket(routeShop.id, liveBasket);
      }
    }
  }, [isOpen, location.pathname, shops, selectedShopId, hydrateDraftFromShopBasket]);

  useEffect(() => {
    const onBasketSync = (evt: Event) => {
      const detail = (evt as CustomEvent<{ shopId: string; basket: Record<string, number>; source: string }>).detail;
      if (!detail || detail.source === 'ai_widget') return;
      if (detail.shopId === draftRef.current.shopId || detail.shopId === selectedShopId) {
        hydrateDraftFromShopBasket(detail.shopId, detail.basket);
      }
    };
    window.addEventListener('impulx:basket-sync', onBasketSync);
    return () => window.removeEventListener('impulx:basket-sync', onBasketSync);
  }, [selectedShopId, hydrateDraftFromShopBasket]);

  // Auto-sync default mode when switching between Customer & Shopkeeper routes while closed
  useEffect(() => {
    if (!isOpen) {
      const targetMode: UnifiedOrderingMode = isShopkeeperRoute ? 'mode_a' : 'mode_b';
      setMode(targetMode);
      setDraft((prev) => ({
        ...prev,
        mode: targetMode,
        orderType: targetMode === 'mode_a' ? 'pickup' : prev.orderType,
      }));
    }
  }, [isShopkeeperRoute, isOpen]);

  // Conversation timer while Mode A listening is active
  useEffect(() => {
    if (!isListening || isPaused) return;
    const interval = window.setInterval(() => {
      setSessionSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isListening, isPaused]);

  useEffect(() => {
    if (isOpen) {
      scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, segments, draft, confirmedResult, isOpen]);

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  // Switch Mode explicitly (preserve permanent live mic seamlessly if active)
  const handleSwitchMode = (nextMode: UnifiedOrderingMode) => {
    const wasListening = wantListeningRef.current && !isPausedRef.current;
    setMode(nextMode);
    setBillAccepted(false);
    setConfirmedResult(null);
    sessionIdempotencyRef.current = `idem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setDraft(unifiedVoiceEngine.createEmptyDraft(selectedShop, nextMode));
    setSessionSeconds(0);
    setSessionStatus(wasListening ? 'listening' : 'ready');
  };

  // Strict Isolated Shop Selection
  const handleSelectShop = (shop: Shop) => {
    setSelectedShopId(shop.id);
    setSelectedShopExplicitly(true);
    setShowShopPicker(false);
    setAmbiguousShopChoices([]);
    setBillAccepted(false);
    setConfirmedResult(null);
    sessionIdempotencyRef.current = `idem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    setDraft((prev) => ({
      ...unifiedVoiceEngine.createEmptyDraft(shop, prev.mode, prev.deliveryAddress),
    }));

    const welcomeMsg =
      language === 'te'
        ? `స్వాగతం! ${shop.name} (${shop.locality}) ఎంచుకోబడింది. మీకు ఏ సరుకులు కావాలో చెప్పండి లేదా టైప్ చేయండి.`
        : language === 'hi'
          ? `स्वागत है! ${shop.name} (${shop.locality}) चुन लिया गया है। आपको क्या ऑर्डर करना है?`
          : `Welcome! ${shop.name} (${shop.locality}) is selected. What would you like to order?`;

    setMessages((prev) => [
      ...prev,
      { id: `bot-${Date.now()}`, sender: 'bot', text: welcomeMsg, time: 'Just now' },
    ]);
  };

  // Permanent Foreground Speech Recognition + Safety Resume + Watchdog (no repeated tapping)
  const startSpeechRecognition = useCallback(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSessionStatus('connection_lost');
      return;
    }

    if (!isOpenRef.current || !wantListeningRef.current || isPausedRef.current || isSpeakingRef.current) {
      return;
    }

    if (isRecognitionRunningRef.current && recognitionRef.current) {
      return;
    }

    try {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch { }
      }

      processedResultIdxRef.current = 0;
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 3;
      const activeLang = languageRef.current;
      recognition.lang = activeLang === 'te' ? 'te-IN' : activeLang === 'hi' ? 'hi-IN' : 'en-IN';
      recognitionRef.current = recognition;

      recognition.onstart = () => {
        isRecognitionRunningRef.current = true;
        processedResultIdxRef.current = 0;
        setIsListening(true);
        isPausedRef.current = false;
        setIsPaused(false);
        setSessionStatus((prev) =>
          prev === 'draft_ready' || prev === 'waiting_confirmation' || prev === 'bill_generated'
            ? prev
            : 'listening'
        );
      };

      recognition.onresult = (event: any) => {
        if (isSpeakingRef.current) return;

        // If user is speaking continuously, cancel any pending deferred voice confirmation so mic isn't aborted mid-item!
        if (deferredReplyTimerRef.current) {
          clearTimeout(deferredReplyTimerRef.current);
          deferredReplyTimerRef.current = null;
        }

        let interim = '';
        const newFinals: string[] = [];

        for (let i = Math.max(event.resultIndex, processedResultIdxRef.current); i < event.results.length; ++i) {
          const res = event.results[i];
          if (res.isFinal) {
            processedResultIdxRef.current = i + 1;
            const alts: string[] = [];
            for (let k = 0; k < res.length; k++) {
              const tAlt = (res[k]?.transcript || '').trim();
              if (tAlt) alts.push(tAlt);
            }
            let bestAlt = alts[0] || '';
            if (alts.length > 1) {
              let bestScore = -1;
              for (const alt of alts) {
                const probe = unifiedVoiceEngine.processUnifiedInput({
                  text: alt,
                  draft: draftRef.current,
                  language: languageRef.current,
                  selectedShopExplicitly: selectedShopExplicitRef.current,
                });
                const addedCount = probe.draft.items.length - draftRef.current.items.length;
                const score =
                  (probe.detectedShop ? 5 : 0) +
                  (probe.actionHint === 'awaiting_confirmation' ? 8 : 0) +
                  Math.max(0, addedCount) * 4 +
                  (probe.actionHint === 'items_updated' ? 3 : 0);
                if (score > bestScore) {
                  bestScore = score;
                  bestAlt = alt;
                }
              }
            }
            if (bestAlt) newFinals.push(bestAlt);
          } else {
            interim += res[0].transcript;
          }
        }

        if (newFinals.length > 0) {
          if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
          transcriptRef.current = '';
          setInterimSpeech('');
          for (const chunk of newFinals) {
            if (chunk.length > 1) {
              handleUnifiedSubmission(chunk, true);
            }
          }
          return;
        }

        const liveInterim = interim.trim();
        if (liveInterim) {
          transcriptRef.current = liveInterim;
          setInterimSpeech(liveInterim);

          // Fallback commit if browser holds an interim segment without finalizing after 1.3s
          if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = setTimeout(() => {
            const committed = transcriptRef.current.trim();
            transcriptRef.current = '';
            setInterimSpeech('');
            if (committed.length > 1) {
              handleUnifiedSubmission(committed, true);
            }
          }, 1300);
        }
      };

      recognition.onerror = (e: any) => {
        isRecognitionRunningRef.current = false;
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          setSessionStatus('connection_lost');
          wantListeningRef.current = false;
          setIsListening(false);
          return;
        }
        // Recover automatically from transient 'no-speech', 'network', 'aborted', or 'audio-capture' blips!
        if (wantListeningRef.current && !isPausedRef.current && !isSpeakingRef.current && isOpenRef.current) {
          setTimeout(() => startSpeechRecognition(), 400);
        }
      };

      recognition.onend = () => {
        isRecognitionRunningRef.current = false;
        if (wantListeningRef.current && !isPausedRef.current && !isSpeakingRef.current && isOpenRef.current) {
          setTimeout(() => {
            startSpeechRecognition();
          }, 120);
        } else if (!wantListeningRef.current || isPausedRef.current) {
          setIsListening(false);
        }
      };

      recognition.start();
    } catch {
      isRecognitionRunningRef.current = false;
      if (wantListeningRef.current && !isPausedRef.current && isOpenRef.current) {
        setTimeout(() => startSpeechRecognition(), 500);
      } else {
        setSessionStatus('connection_lost');
      }
    }
  }, []);

  // Text-To-Speech Output with guaranteed safety unlock + automatic mic resume
  const speakAI = useCallback(
    (text: string, onEnd?: () => void, targetLangCode?: string) => {
      if (isSoundMuted || !('speechSynthesis' in window)) {
        onEnd?.();
        if (wantListeningRef.current && !isPausedRef.current && isOpenRef.current) {
          setTimeout(() => startSpeechRecognition(), 120);
        }
        return;
      }
      try {
        window.speechSynthesis.cancel();
        if (recognitionRef.current && isRecognitionRunningRef.current) {
          try {
            recognitionRef.current.abort();
          } catch { }
          isRecognitionRunningRef.current = false;
        }

        const utterance = new SpeechSynthesisUtterance(text);
        const lang =
          targetLangCode ||
          (languageRef.current === 'te' ? 'te-IN' : languageRef.current === 'hi' ? 'hi-IN' : 'en-IN');
        utterance.lang = lang;
        utterance.volume = speechVolume;
        utterance.rate = 0.98;

        const voices = window.speechSynthesis.getVoices();
        const preferred = voices.find(
          (v) => v.lang.startsWith(lang.slice(0, 2)) || v.lang.includes('IN')
        );
        if (preferred) utterance.voice = preferred;

        isSpeakingRef.current = true;
        let finished = false;
        const done = () => {
          if (finished) return;
          finished = true;
          isSpeakingRef.current = false;
          onEnd?.();
          if (wantListeningRef.current && !isPausedRef.current && isOpenRef.current) {
            setTimeout(() => startSpeechRecognition(), 180);
          }
        };
        utterance.onend = done;
        utterance.onerror = done;

        // Safety fallback so browser TTS hang never leaves the permanent mic locked
        const expectedMs = Math.max(1800, (text.length / 8) * 1000 + 1200);
        setTimeout(done, expectedMs);

        window.speechSynthesis.speak(utterance);
      } catch {
        isSpeakingRef.current = false;
        onEnd?.();
        if (wantListeningRef.current && !isPausedRef.current && isOpenRef.current) {
          setTimeout(() => startSpeechRecognition(), 200);
        }
      }
    },
    [isSoundMuted, speechVolume, startSpeechRecognition]
  );

  const stopVoiceSession = useCallback(() => {
    wantListeningRef.current = false;
    isPausedRef.current = false;
    setIsListening(false);
    setIsPaused(false);
    setInterimSpeech('');
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    if (deferredReplyTimerRef.current) clearTimeout(deferredReplyTimerRef.current);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch { }
      recognitionRef.current = null;
    }
    isRecognitionRunningRef.current = false;
    setSessionStatus((prev) => (prev === 'listening' ? 'ready' : prev));
  }, []);

  const handleStartLiveVoice = useCallback(() => {
    if (modeRef.current === 'mode_a' && !consentGranted) {
      return;
    }
    wantListeningRef.current = true;
    isPausedRef.current = false;
    setIsPaused(false);
    startSpeechRecognition();
  }, [consentGranted, startSpeechRecognition]);

  const handlePauseListening = () => {
    isPausedRef.current = true;
    setIsPaused(true);
    wantListeningRef.current = false;
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    if (deferredReplyTimerRef.current) clearTimeout(deferredReplyTimerRef.current);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch { }
    }
    isRecognitionRunningRef.current = false;
    setIsListening(false);
    setSessionStatus('ready');
  };

  const handleResumeListening = () => {
    wantListeningRef.current = true;
    isPausedRef.current = false;
    setIsPaused(false);
    startSpeechRecognition();
  };

  // Auto-start permanent live mic when Live Voice Order AI drawer opens, and maintain watchdog heartbeat
  useEffect(() => {
    if (!isOpen) {
      stopVoiceSession();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      return;
    }

    if (modeRef.current !== 'mode_a' || consentGranted) {
      wantListeningRef.current = true;
      isPausedRef.current = false;
      setIsPaused(false);
      const startTimer = setTimeout(() => startSpeechRecognition(), 180);
      const watchdog = setInterval(() => {
        if (
          isOpenRef.current &&
          wantListeningRef.current &&
          !isPausedRef.current &&
          !isSpeakingRef.current &&
          !isRecognitionRunningRef.current
        ) {
          startSpeechRecognition();
        }
      }, 1200);
      return () => {
        clearTimeout(startTimer);
        clearInterval(watchdog);
      };
    }
  }, [isOpen, consentGranted, startSpeechRecognition, stopVoiceSession]);

  // Restart SpeechRecognition cleanly on language switch if live
  useEffect(() => {
    if (isOpenRef.current && wantListeningRef.current && !isPausedRef.current) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch { }
      }
      isRecognitionRunningRef.current = false;
      setTimeout(() => startSpeechRecognition(), 180);
    }
  }, [language, startSpeechRecognition]);

  useEffect(() => {
    return () => {
      stopVoiceSession();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, [stopVoiceSession]);

  // Unified Processor for BOTH Voice and Typing across Mode A & Mode B
  const handleUnifiedSubmission = (rawText: string, fromVoice: boolean = false) => {
    const cleaned = rawText.trim();
    if (!cleaned) return;
    setSessionStatus('processing');

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // Record speaker segment in Mode A
    if (modeRef.current === 'mode_a') {
      const speakerInfo = unifiedVoiceEngine.classifySpeakerRole(cleaned, draftRef.current.shopId);
      const seg: ConversationSegment = {
        id: `seg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        speaker: speakerInfo.speaker,
        speakerConfidence: speakerInfo.confidence,
        text: cleaned,
        timestamp: nowTime,
      };
      setSegments((prev) => [...prev, seg]);
    } else {
      setMessages((prev) => [
        ...prev,
        { id: `user-${Date.now()}`, sender: 'user', text: cleaned, time: nowTime },
      ]);
    }

    const res = unifiedVoiceEngine.processUnifiedInput({
      text: cleaned,
      draft: draftRef.current,
      language,
      selectedShopExplicitly: selectedShopExplicitRef.current,
    });

    // When local regex NLU cannot resolve complex/mixed Hindi-Telugu-English conversational phrasing
    // (or finds no products/shop availability match), seamlessly enhance with Live Gemini NLU Edge Function
    const shouldTryCloudGemini =
      (res.actionHint === 'clarification_needed' ||
        (res.actionHint === 'qa_response' && !res.availableShopResults?.length)) &&
      cleaned.length >= 3;

    if (shouldTryCloudGemini) {
      const currentDraftSnapshot = draftRef.current;
      const currentShopObj =
        shops.find((s) => s.id === currentDraftSnapshot.shopId) || selectedShop;
      conversationalBilling
        .interpretBillingTurn({
          spokenText: cleaned,
          shopId: currentShopObj.id,
          shopName: currentShopObj.name,
          mode: currentDraftSnapshot.mode,
          language,
          inventory: storage.getInventory(currentShopObj.id),
          draftItems: currentDraftSnapshot.items.map((it) => ({
            productName: it.productName,
            quantity: it.quantity,
            unit: it.unit,
            unitPrice: it.unitPrice,
          })),
          customerNames: storage.getCustomers().map((c) => c.name),
        })
        .then((aiRes) => {
          if (!aiRes || !aiRes.usedGemini || aiRes.intent === 'unknown') return;
          const upgraded = unifiedVoiceEngine.applyCloudBillingResult({
            aiResult: aiRes,
            draft: draftRef.current,
            language: languageRef.current,
          });
          if (!upgraded) return;

          setDraft(upgraded.draft);
          if (upgraded.actionHint === 'items_updated') {
            syncDraftToShopBasket(upgraded.draft);
            setSessionStatus('draft_ready');
          } else if (upgraded.actionHint === 'awaiting_confirmation') {
            setBillAccepted(true);
            setSessionStatus('waiting_confirmation');
          } else if (upgraded.actionHint === 'partial_spot_payment') {
            const nextPreset = upgraded.cashTendered ?? upgraded.spokenPaidAmount;
            if (nextPreset !== undefined) setSpokenPaidPreset(nextPreset);
            setBillAccepted(true);
            setSessionStatus('waiting_confirmation');
          }

          const cloudReply =
            languageRef.current === 'te'
              ? upgraded.replyTe
              : languageRef.current === 'hi'
              ? upgraded.replyHi
              : upgraded.replyEn;
          if (modeRef.current === 'mode_b' && cloudReply) {
            setMessages((prev) => [
              ...prev,
              {
                id: `bot-gemini-${Date.now()}`,
                sender: 'bot',
                text: cloudReply,
                time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              },
            ]);
          }
          if (fromVoice && cloudReply) {
            speakAI(upgraded.ttsText || cloudReply, undefined, upgraded.langCode);
          }
        })
        .catch(() => {
          // Local response already handled safely
        });
    }

    // Update shop if explicitly named by user
    if (res.detectedShop) {
      setSelectedShopId(res.detectedShop.id);
      setSelectedShopExplicitly(true);
    }

    if (res.ambiguousShops && res.ambiguousShops.length > 0) {
      setAmbiguousShopChoices(res.ambiguousShops);
    } else {
      setAmbiguousShopChoices([]);
    }

    setDraft(res.draft);
    if (
      res.actionHint === 'items_updated' ||
      res.actionHint === 'cancelled' ||
      res.actionHint === 'shop_selected'
    ) {
      syncDraftToShopBasket(res.draft);
    }

    // Direct booking with QR Bill ("I want to book 4 kg rice from Sri Balaji Kirana and General Stores")
    if (res.actionHint === 'direct_book_with_qr' && res.draft.items.length > 0 && !isSubmitting) {
      setIsSubmitting(true);
      setSessionStatus('order_confirmed');
      const targetShopObj = shops.find((s) => s.id === res.draft.shopId) || selectedShop;
      storage
        .createDirectVoiceBookingWithQR(res.draft, sessionIdempotencyRef.current)
        .then((booked) => {
          storage.setShopBasket(targetShopObj.id, {}, 'ai_widget');
          setConfirmedResult({
            mode: 'mode_b',
            order: booked.order,
            invoice: booked.invoice,
            orderQrDataUrl: booked.orderQrDataUrl,
            spotPayQrDataUrl: booked.spotPayQrDataUrl,
            isDirectBookingWithQR: true,
          });
          setBillAccepted(false);
          setSessionStatus('bill_generated');
          setTimeout(() => setSessionStatus('saved'), 400);
          const msgText =
            language === 'te'
              ? `${targetShopObj.name} లో ఆర్డర్ #${booked.order.orderNumber} (₹${booked.order.total}) బుక్ చేయబడింది! క్రింద QR బిల్లు చూడండి.`
              : language === 'hi'
              ? `${targetShopObj.name} से ऑर्डर #${booked.order.orderNumber} (₹${booked.order.total}) बुक हो गया है! नीचे QR बिल देखें।`
              : `Booked Order #${booked.order.orderNumber} from ${targetShopObj.name} (Total: ₹${booked.order.total}). Your QR bill is shown below.`;
          setMessages((prev) => [
            ...prev,
            {
              id: `bot-direct-book-${Date.now()}`,
              sender: 'bot',
              text: msgText,
              time: nowTime,
              suggestedActions: [
                { label: '🛵 View Live Order Status', action: 'track_order', data: booked.order.id },
              ],
            },
          ]);
          if (fromVoice) speakAI(res.ttsText || msgText, undefined, res.langCode);
          setIsSubmitting(false);
        });
      return;
    }

    // Autonomous voice order placement when customer says "order the items" / "place my order"
    if (res.actionHint === 'place_home_order_now' && res.draft.items.length > 0 && !isSubmitting) {
      setIsSubmitting(true);
      setSessionStatus('order_confirmed');
      const targetShopObj = shops.find((s) => s.id === res.draft.shopId) || selectedShop;
      const placed = storage.createHomeVoiceOrder(res.draft, sessionIdempotencyRef.current);
      storage.setShopBasket(targetShopObj.id, {}, 'ai_widget');
      setConfirmedResult({ mode: 'mode_b', order: placed });
      setBillAccepted(false);
      setSessionStatus('saved');
      const orderDoneVoice = `Your order #${placed.orderNumber} for ${placed.total} rupees has been placed and sent to ${targetShopObj.name}.`;
      setMessages((prev) => [
        ...prev,
        {
          id: `bot-auto-order-${Date.now()}`,
          sender: 'bot',
          text:
            language === 'te'
              ? `${targetShopObj.name} కు మీ ఆర్డర్ #${placed.orderNumber} (₹${placed.total}) విజయవంతంగా పంపబడింది!`
              : language === 'hi'
                ? `आपका ऑर्डर #${placed.orderNumber} (₹${placed.total}) ${targetShopObj.name} को सफलतापूर्वक भेजा गया है!`
                : orderDoneVoice,
          time: nowTime,
          suggestedActions: [{ label: '🛵 View Live Order Status', action: 'track_order', data: placed.id }],
        },
      ]);
      if (fromVoice) speakAI(orderDoneVoice, undefined, res.langCode);
      setIsSubmitting(false);
      return;
    }

    if (res.draft.items.length > 0) {
      if (res.actionHint === 'partial_spot_payment') {
        const nextPreset = res.cashTendered ?? res.spokenPaidAmount;
        if (nextPreset !== undefined) {
          setSpokenPaidPreset(nextPreset);
        }
        setBillAccepted(true);
        setSessionStatus('waiting_confirmation');

        if (res.finalizeWithKhataQr) {
          const paidAmt =
            res.spokenPaidAmount !== undefined
              ? res.spokenPaidAmount
              : spokenPaidPreset !== null && spokenPaidPreset < res.draft.total
              ? spokenPaidPreset
              : 0;
          handleFinalizeSpotQRBill(paidAmt, res.cashTendered, res.draft);
        }
      } else {
        const isSpokenBillAcceptance =
          res.actionHint === 'awaiting_confirmation' ||
          /^(yes|ok|okay|accept|accept bill|accept total|sare|avunu|haan|ठीक है)$/i.test(cleaned);
        if (isSpokenBillAcceptance) {
          setBillAccepted(true);
          setSessionStatus('waiting_confirmation');
        } else {
          setBillAccepted(false);
          setSpokenPaidPreset(null);
          setSessionStatus('draft_ready');
        }
      }
    } else {
      setBillAccepted(false);
      setSpokenPaidPreset(null);
      setSessionStatus(isListening ? 'listening' : 'ready');
    }

    // Handle special actions (Khata PDF / Track Order)
    if (res.actionHint === 'khata_pdf') {
      const customers = storage.getCustomers();
      const targetCust = customers.find((c) => c.name.toLowerCase().includes('akhil')) || customers[0];
      if (targetCust) {
        const txns = storage.getKhata(selectedShop.id, targetCust.id);
        pdfService.generateCustomerStatement(targetCust, txns, selectedShop);
      }
    }

    const localizedReply =
      language === 'te' ? res.replyTe : language === 'hi' ? res.replyHi : res.replyEn;

    if (modeRef.current === 'mode_b') {
      setMessages((prev) => [
        ...prev,
        {
          id: `bot-${Date.now()}`,
          sender: 'bot',
          text: localizedReply,
          time: nowTime,
          availableShopResults: res.availableShopResults,
          requestedProducts: res.requestedProducts,
          suggestedActions:
            res.actionHint === 'track_order' && res.orderToTrackId
              ? [{ label: '🛵 Open Live Tracking', action: 'track_order', data: res.orderToTrackId }]
              : undefined,
        },
      ]);
    }

    if (fromVoice) {
      if (deferredReplyTimerRef.current) {
        clearTimeout(deferredReplyTimerRef.current);
        deferredReplyTimerRef.current = null;
      }

      if (res.actionHint === 'items_updated') {
        // Keep mic uninterrupted while user dictates multiple items; speak concise total after 2.0s pause
        const itemCount = res.draft.items.length;
        const crispTotalSpeech = `Added. ${itemCount} item${itemCount > 1 ? 's' : ''}, total ${res.draft.total} rupees.`;
        deferredReplyTimerRef.current = setTimeout(() => {
          speakAI(crispTotalSpeech, undefined, res.langCode);
        }, 2000);
      } else {
        speakAI(res.ttsText || localizedReply, undefined, res.langCode);
      }
    }
  };

  const handleAcceptTotalBill = () => {
    if (draft.items.length === 0) return;
    setBillAccepted(true);
    setSessionStatus('waiting_confirmation');
    speakAI(`Total amount ${draft.total} rupees accepted. Scan the QR code on screen to pay full or partial amount on the spot.`);
  };

  // Customer accepted total bill & completed spot payment (full or partial + remaining to Khata with unique QR)
  const handleFinalizeSpotQRBill = async (
    paidNowAmount: number,
    cashTendered?: number,
    overrideDraft?: UnifiedDraftBill,
    verification?: { utrNumber?: string; paymentVerified?: boolean; paymentReference?: string }
  ) => {
    const activeDraft = overrideDraft || draft;
    if (activeDraft.items.length === 0 || isSubmitting) return;
    setIsSubmitting(true);
    setSessionStatus('order_confirmed');

    const shop = shops.find((s) => s.id === activeDraft.shopId) || selectedShop;
    const idempotencyKey = sessionIdempotencyRef.current;

    const result = await storage.finalizeSpotBillWithPartialAndKhata({
      draft: activeDraft,
      paidNowAmount,
      cashTendered,
      paymentMethod: activeDraft.paymentMethod || 'upi',
      idempotencyKey,
      paymentVerified: verification?.paymentVerified,
      utrNumber: verification?.utrNumber,
      paymentReference: verification?.paymentReference,
    });

    setConfirmedResult({
      mode: activeDraft.mode,
      order: result.order,
      invoice: result.invoice,
      orderQrDataUrl: result.orderQrDataUrl,
      khataQrDataUrl: result.khataQrDataUrl,
      khataQrReference: result.khataQrReference,
      paidAmount: result.paidAmount,
      cashChange: result.cashChange,
      remainingKhataBalance: result.remainingKhataBalance,
      isSpotQRBill: true,
    });
    setBillAccepted(false);
    setSessionStatus('bill_generated');
    setTimeout(() => setSessionStatus('saved'), 400);

    const speechSummary =
      result.remainingKhataBalance > 0
        ? `Paid ${result.paidAmount} rupees on spot. Remaining ${result.remainingKhataBalance} rupees added to your Khata with unique QR. Completed bill saved to ${shop.name} sales report.`
        : result.cashChange > 0
        ? `Received ${cashTendered} rupees cash for ${activeDraft.total} rupees bill. Returned ${result.cashChange} rupees change. Completed bill saved to ${shop.name} sales report.`
        : `Paid ${result.paidAmount} rupees in full. Completed bill #${result.invoice.invoiceNumber} saved to ${shop.name} sales report.`;

    setMessages((prev) => [
      ...prev,
      {
        id: `bot-spot-${Date.now()}`,
        sender: 'bot',
        text: speechSummary,
        time: 'Just now',
        suggestedActions: [
          { label: '🛵 Open Scannable Bill', action: 'track_order', data: result.order.id },
        ],
      },
    ]);

    speakAI(speechSummary);
    setIsSubmitting(false);
  };

  // Standard Home Order Request (Pay on Delivery / Store Approval)
  const handleConfirmUnifiedOrder = (_paymentVerifiedOnline: boolean) => {
    if (draft.items.length === 0 || isSubmitting) return;
    setIsSubmitting(true);
    setSessionStatus('order_confirmed');

    const shop = shops.find((s) => s.id === draft.shopId) || selectedShop;
    const idempotencyKey = sessionIdempotencyRef.current;

    const order = storage.createHomeVoiceOrder(draft, idempotencyKey);
    storage.setShopBasket(shop.id, {}, 'ai_widget');
    setConfirmedResult({ mode: 'mode_b', order });
    setSessionStatus('saved');

    const confirmVoice = `Your order has been sent to ${shop.name}.`;
    setMessages((prev) => [
      ...prev,
      {
        id: `bot-confirm-${Date.now()}`,
        sender: 'bot',
        text:
          language === 'te'
            ? `${shop.name} కు మీ ఆర్డర్ #${order.orderNumber} విజయవంతంగా పంపబడింది! మొత్తం ₹${order.total}.`
            : language === 'hi'
              ? `आपका ऑर्डर #${order.orderNumber} ${shop.name} को सफलतापूर्वक भेज दिया गया है! कुल ₹${order.total}।`
              : `Your order request #${order.orderNumber} has been successfully sent to ${shop.name}.`,
        time: 'Just now',
        suggestedActions: [{ label: '🛵 View Live Order Status', action: 'track_order', data: order.id }],
      },
    ]);
    speakAI(confirmVoice);
    setIsSubmitting(false);
  };

  const handleUpdateDraftQty = (idx: number, delta: number) => {
    setDraft((prev) => {
      const items = [...prev.items];
      const item = items[idx];
      if (!item) return prev;
      const nextQty = item.quantity + delta;
      if (nextQty <= 0) {
        items.splice(idx, 1);
      } else {
        const capped = Math.min(nextQty, Math.max(1, item.availableStock));
        items[idx] = { ...item, quantity: capped, totalPrice: item.unitPrice * capped };
      }
      const subtotal = items.reduce((s, it) => s + it.totalPrice, 0);
      const deliveryFee =
        prev.mode === 'mode_b' && prev.orderType === 'delivery' && subtotal > 0
          ? selectedShop.deliveryMinOrder && subtotal >= selectedShop.deliveryMinOrder
            ? 0
            : selectedShop.deliveryFee
          : 0;
      const total = Math.max(0, subtotal - prev.discount + prev.tax + deliveryFee);
      const updated = { ...prev, items, subtotal, deliveryFee, total };
      syncDraftToShopBasket(updated);
      return updated;
    });
  };

  const handleRemoveDraftItem = (idx: number) => {
    setDraft((prev) => {
      const items = prev.items.filter((_, i) => i !== idx);
      const subtotal = items.reduce((s, it) => s + it.totalPrice, 0);
      const deliveryFee =
        prev.mode === 'mode_b' && prev.orderType === 'delivery' && subtotal > 0
          ? selectedShop.deliveryMinOrder && subtotal >= selectedShop.deliveryMinOrder
            ? 0
            : selectedShop.deliveryFee
          : 0;
      const total = Math.max(0, subtotal - prev.discount + prev.tax + deliveryFee);
      const updated = { ...prev, items, subtotal, deliveryFee, total };
      syncDraftToShopBasket(updated);
      return updated;
    });
  };

  const handleClearConversation = () => {
    setSegments([]);
    setBillAccepted(false);
    setSpokenPaidPreset(null);
    setConfirmedResult(null);
    setSessionSeconds(0);
    setSessionStatus(wantListeningRef.current && !isPausedRef.current ? 'listening' : 'ready');
    sessionIdempotencyRef.current = `idem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const fresh = unifiedVoiceEngine.createEmptyDraft(selectedShop, mode);
    setDraft(fresh);
    storage.setShopBasket(selectedShop.id, {}, 'ai_widget');
  };

  const filteredShops = shops.filter(
    (s) =>
      s.name.toLowerCase().includes(shopSearchTerm.toLowerCase()) ||
      s.locality.toLowerCase().includes(shopSearchTerm.toLowerCase())
  );

  const statusLabelMap: Record<LiveSessionStatus, { text: string; tone: string }> = {
    ready: { text: 'Ready', tone: 'bg-slate-800 text-slate-300 border-slate-700' },
    listening: { text: 'Listening', tone: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50 animate-pulse' },
    processing: { text: 'Processing', tone: 'bg-blue-500/20 text-blue-300 border-blue-400/50' },
    draft_ready: { text: 'Draft Ready', tone: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/50' },
    waiting_confirmation: { text: 'Waiting Confirmation', tone: 'bg-amber-500/20 text-amber-300 border-amber-400/50' },
    order_confirmed: { text: 'Order Confirmed', tone: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50' },
    bill_generated: { text: 'Bill Generated', tone: 'bg-emerald-500/25 text-emerald-200 border-emerald-400' },
    saved: { text: 'Saved Successfully', tone: 'bg-emerald-600 text-white border-emerald-400' },
    connection_lost: { text: 'Connection Lost', tone: 'bg-rose-500/20 text-rose-300 border-rose-400/50' },
  };

  return (
    <>
      {/* EXISTING SINGLE FLOATING VOICE ORDER AI BUTTON (Preserved Identity + Subtle Animations) */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className={`impulx-voice-pill fixed ${isShopkeeperRoute ? 'bottom-20 md:bottom-6' : 'bottom-6'
            } right-4 sm:right-6 z-40 bg-slate-900 hover:bg-slate-800 text-white pl-3.5 pr-4 py-2.5 rounded-full transition-all flex items-center gap-2.5 border-2 border-emerald-500/70 group scale-100 hover:scale-105 active:scale-95 overflow-hidden`}
          title="Open 24/7 Live AI Voice Assistant"
          aria-label="Live Voice Order AI — 24/7 Live"
        >
          {/* Subtle diagonal glass light reflection */}
          <span
            aria-hidden="true"
            className="impulx-voice-pill-sheen absolute inset-y-0 w-10 bg-gradient-to-r from-transparent via-white/15 to-transparent pointer-events-none"
          />

          <div className="relative w-7 h-7 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center font-bold text-xs shadow-md shrink-0">
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-emerald-400/50 animate-ping motion-reduce:animate-none"
            />
            <Mic className="relative w-4 h-4 text-slate-950" />
          </div>

          <div className="relative text-left">
            <span className="font-extrabold text-xs block text-white leading-tight">
              {isShopkeeperRoute
                ? 'IMPULX Live Billing'
                : language === 'te'
                  ? 'వాయిస్ ఆర్డర్ & AI'
                  : language === 'hi'
                    ? 'वॉइस ऑर्डर & AI'
                    : 'Live Voice Order AI'}
            </span>
            <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1.5 leading-tight">
              <span>{isShopkeeperRoute ? '● Live Counter Mic' : '● 24/7 Live'}</span>
              {/* Subtle sound-wave movement */}
              <span aria-hidden="true" className="inline-flex items-end gap-[2px] h-2.5">
                <span className="impulx-wave-bar-1 w-[2px] h-2 bg-emerald-400 rounded-full origin-bottom" />
                <span className="impulx-wave-bar-2 w-[2px] h-2.5 bg-emerald-300 rounded-full origin-bottom" />
                <span className="impulx-wave-bar-3 w-[2px] h-1.5 bg-emerald-400 rounded-full origin-bottom" />
              </span>
            </span>
          </div>
        </button>
      )}

      {/* UNIFIED IMPULX AI LIVE VOICE, RECEPTIONIST & ORDERING DRAWER */}
      {isOpen && (
        <div
          className={`fixed ${isShopkeeperRoute ? 'bottom-16 md:bottom-5' : 'bottom-4 sm:bottom-5'
            } right-3 sm:right-5 z-50 w-[calc(100vw-24px)] sm:w-[465px] h-[650px] max-h-[90vh] bg-slate-950 text-white rounded-3xl shadow-2xl border border-blue-500/40 flex flex-col overflow-hidden animate-slideUp`}
        >
          {/* 1. Header: IMPULX AI Identity, Language, Volume, Mute & Close */}
          <div className="p-3.5 sm:p-4 bg-gradient-to-r from-slate-950 via-blue-950 to-slate-900 border-b border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-blue-500 text-slate-950 flex items-center justify-center font-black shadow-md">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="font-black text-sm tracking-tight text-white">IMPULX AI</h3>
                    <span className="text-[9px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 px-2 py-0.5 rounded-full">
                      ● 24/7 Unified
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-300">
                    Voice Ordering, Live Shop Billing & AI Receptionist
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as any)}
                  className="bg-slate-800 text-white text-[10px] font-bold px-2 py-1 rounded-lg border border-slate-700 cursor-pointer"
                  aria-label="Assistant Language"
                >
                  <option value="en">EN</option>
                  <option value="te">తెలుగు</option>
                  <option value="hi">हिंदी</option>
                </select>

                <button
                  type="button"
                  onClick={() => setSpeechVolume((v) => (v >= 1 ? 0.5 : 1))}
                  className="text-[10px] font-bold px-1.5 py-1 rounded-lg bg-slate-800 text-slate-300 hover:text-white border border-slate-700"
                  title="Toggle Voice Volume (50% / 100%)"
                >
                  {Math.round(speechVolume * 100)}%
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsSoundMuted(!isSoundMuted);
                    if (!isSoundMuted && 'speechSynthesis' in window) window.speechSynthesis.cancel();
                  }}
                  className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
                  title={isSoundMuted ? 'Unmute Voice Notifications' : 'Mute Voice Notifications'}
                >
                  {isSoundMuted ? <VolumeX className="w-4 h-4 text-amber-400" /> : <Volume2 className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    stopVoiceSession();
                    setIsOpen(false);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                  aria-label="Close AI Assistant"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Unified Workflow Mode Switcher: Mode B (Home Order) vs Mode A (In-Shop Billing) */}
            <div className="grid grid-cols-2 gap-1.5 bg-slate-900/90 p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => handleSwitchMode('mode_b')}
                className={`py-1.5 px-2.5 rounded-lg text-[11px] font-black transition flex items-center justify-center gap-1.5 ${mode === 'mode_b'
                  ? 'bg-gradient-to-r from-blue-600 to-emerald-500 text-white shadow'
                  : 'text-slate-400 hover:text-white'
                  }`}
              >
                <span>Mode B: Home Order</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('mode_a')}
                className={`py-1.5 px-2.5 rounded-lg text-[11px] font-black transition flex items-center justify-center gap-1.5 ${mode === 'mode_a'
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
                  }`}
              >
                <span>Mode A: Live Shop Billing</span>
              </button>
            </div>
          </div>

          {/* 2. Particular Shop Selection Bar (Strict Shop Isolation) */}
          <div className="px-3.5 py-2.5 bg-slate-900 border-b border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Store className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-black text-white truncate">{selectedShop.name}</span>
                    <span className="text-[10px] font-bold text-amber-300 shrink-0">★ {selectedShop.rating}</span>
                  </div>
                  <p className="text-[10px] text-slate-400 truncate">
                    {selectedShop.locality} • Owner: {selectedShop.ownerName} •{' '}
                    {selectedShop.isDeliveryAvailable ? '🚚 Delivery + Pickup' : '🏪 Pickup Only'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setShowShopCatalog(!showShopCatalog);
                    setShowShopPicker(false);
                  }}
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-cyan-300 border border-slate-700 flex items-center gap-1"
                >
                  <Package className="w-3 h-3" />
                  <span>Items ({shopInventory.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowShopPicker(!showShopPicker);
                    setShowShopCatalog(false);
                  }}
                  className="px-2 py-1 rounded-lg bg-blue-600/30 hover:bg-blue-600/50 text-[10px] font-bold text-blue-200 border border-blue-400/40 flex items-center gap-1"
                >
                  <span>Change</span>
                  <ChevronDown className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Ambiguous Shop Clarification Chips */}
            {ambiguousShopChoices.length > 0 && (
              <div className="p-2 rounded-xl bg-amber-950/60 border border-amber-500/40 space-y-1.5">
                <span className="text-[10px] font-bold text-amber-200 block">
                  Select exact shop to keep catalog & prices isolated:
                </span>
                <div className="flex flex-wrap gap-1">
                  {ambiguousShopChoices.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectShop(s)}
                      className="px-2 py-1 rounded-lg bg-amber-500 text-slate-950 text-[10px] font-black hover:bg-amber-400"
                    >
                      {s.name} ({s.locality})
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Searchable Shop Switcher */}
            {showShopPicker && (
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-700 space-y-2 max-h-52 overflow-y-auto">
                <div className="flex items-center gap-2 bg-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-700">
                  <Search className="w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={shopSearchTerm}
                    onChange={(e) => setShopSearchTerm(e.target.value)}
                    placeholder="Search shop name or area..."
                    className="w-full bg-transparent text-xs text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  {filteredShops.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectShop(s)}
                      className={`w-full text-left p-2 rounded-xl border transition text-[11px] flex items-center justify-between ${s.id === selectedShop.id
                        ? 'bg-emerald-950/70 border-emerald-500 text-white'
                        : 'bg-slate-900/70 border-slate-800 hover:border-slate-600 text-slate-200'
                        }`}
                    >
                      <div>
                        <span className="font-bold block">{s.name}</span>
                        <span className="text-[10px] text-slate-400 flex items-center gap-1">
                          <MapPin className="w-2.5 h-2.5 text-emerald-400" />
                          {s.locality} • {s.isDeliveryAvailable ? 'Delivery' : 'Pickup Only'}
                        </span>
                      </div>
                      <span className="text-[10px] font-bold text-amber-300">★ {s.rating}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Live Selected Shop Catalog Inspector */}
            {showShopCatalog && (
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-700 space-y-1.5 max-h-48 overflow-y-auto">
                <div className="flex items-center justify-between text-[10px] font-bold text-emerald-300">
                  <span>{selectedShop.name} Live Catalog & Stock</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigate(`/shop/${selectedShop.id}`);
                      setIsOpen(false);
                    }}
                    className="underline text-cyan-300"
                  >
                    Open Full Store
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-1">
                  {shopInventory.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex items-center justify-between px-2 py-1 rounded-lg bg-slate-900 text-[10px]"
                    >
                      <span className="text-slate-200 truncate pr-2">
                        {inv.productName} ({inv.quantity} {inv.unit})
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUnifiedSubmission(`Add 1 ${inv.productName}`, false)}
                        className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold shrink-0"
                      >
                        ₹{inv.price} +
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 3. WORKFLOW BODY */}
          {mode === 'mode_a' ? (
            /* ================= MODE A: IN-SHOP LIVE CONVERSATION & AUTOMATIC BILLING ================= */
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-950/90">
              {/* Consent & Live Microphone Control Deck */}
              <div className="p-3 rounded-2xl bg-slate-900 border border-emerald-500/30 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${statusLabelMap[sessionStatus].tone}`}
                  >
                    {statusLabelMap[sessionStatus].text}
                  </span>
                  <div className="flex items-center gap-2 text-[11px] font-bold text-slate-300">
                    <Clock className="w-3.5 h-3.5 text-cyan-400" />
                    <span>{formatTimer(sessionSeconds)}</span>
                  </div>
                </div>

                {/* Explicit Recording Consent Checkbox */}
                <label className="flex items-start gap-2 p-2 rounded-xl bg-slate-950/70 border border-slate-800 text-[10px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentGranted}
                    onChange={(e) => setConsentGranted(e.target.checked)}
                    className="mt-0.5 rounded text-emerald-500"
                  />
                  <span>
                    <strong className="text-emerald-300">Customer Recording Notice & Consent:</strong> Visible mic stays active in foreground only during this session. Speaker labels are advisory — always verify bill before saving.
                  </span>
                </label>

                {/* Live Controls: Start / Pause / Resume / Stop / Generate Draft / Clear */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {!isListening && !isPaused ? (
                    <button
                      type="button"
                      disabled={!consentGranted}
                      onClick={handleStartLiveVoice}
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 transition"
                    >
                      <Mic className="w-3.5 h-3.5" />
                      <span>Start Live Conversation</span>
                    </button>
                  ) : isListening ? (
                    <button
                      type="button"
                      onClick={handlePauseListening}
                      className="flex-1 py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 transition"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause Listening</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleResumeListening}
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 transition"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume Listening</span>
                    </button>
                  )}

                  {(isListening || isPaused) && (
                    <button
                      type="button"
                      onClick={stopVoiceSession}
                      className="py-2 px-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-1 transition"
                      title="Stop Listening"
                    >
                      <Square className="w-3.5 h-3.5" />
                      <span>Stop</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleClearConversation}
                    className="py-2 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs flex items-center gap-1 border border-slate-700"
                    title="Clear Conversation & Draft"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Live Animated Waveform when recording */}
                {isListening && (
                  <div className="p-2 rounded-xl bg-emerald-950/50 border border-emerald-500/40 flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2 text-emerald-300 font-bold">
                      <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                      <span>LIVE RECORDING ACTIVE</span>
                    </div>
                    <div className="flex items-end gap-1 h-4">
                      <span className="impulx-wave-bar-1 w-1 h-3 bg-emerald-400 rounded-full origin-bottom" />
                      <span className="impulx-wave-bar-2 w-1 h-4 bg-cyan-300 rounded-full origin-bottom" />
                      <span className="impulx-wave-bar-3 w-1 h-2.5 bg-emerald-400 rounded-full origin-bottom" />
                      <span className="impulx-wave-bar-1 w-1 h-3.5 bg-cyan-300 rounded-full origin-bottom" />
                    </div>
                  </div>
                )}

                {interimSpeech && (
                  <div className="p-2 rounded-xl bg-blue-950/60 border border-blue-400/40 text-[11px] text-cyan-200 font-semibold">
                    Hearing: "{interimSpeech}"
                  </div>
                )}
              </div>

              {/* Live Diarized Conversation Segments */}
              {segments.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase px-1">
                    <span>Live Shop Transcript (Speaker Diarization)</span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((d) => ({ ...d, status: 'awaiting_customer_confirmation' }))
                      }
                      className="text-emerald-400 hover:underline flex items-center gap-1"
                    >
                      <Receipt className="w-3 h-3" />
                      <span>Generate Draft Bill</span>
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {segments.map((seg) => (
                      <div
                        key={seg.id}
                        className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-[11px] space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px]">
                          <span
                            className={`font-black px-2 py-0.5 rounded-full ${seg.speaker === 'Shopkeeper'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : seg.speaker === 'Customer'
                                ? 'bg-blue-500/20 text-blue-300'
                                : 'bg-slate-700 text-slate-300'
                              }`}
                          >
                            {seg.speaker}
                            {seg.speakerConfidence ? ` (${seg.speakerConfidence}%)` : ''}
                          </span>
                          <span className="text-slate-500">{seg.timestamp}</span>
                        </div>
                        <p className="text-slate-200 font-medium">"{seg.text}"</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Mode A Draft Bill & Approval */}
              <UnifiedDraftBillCard
                draft={draft}
                shop={selectedShop}
                billAccepted={billAccepted}
                spokenPaidPreset={spokenPaidPreset}
                onAcceptTotalBill={handleAcceptTotalBill}
                onResetBillAcceptance={() => setBillAccepted(false)}
                onChangeCustomer={(customerId, customerName, customerPhone) =>
                  setDraft((d) => ({ ...d, customerId, customerName, customerPhone }))
                }
                onUpdateQuantity={handleUpdateDraftQty}
                onRemoveItem={handleRemoveDraftItem}
                onChangeOrderType={(ot) => setDraft((d) => ({ ...d, orderType: ot }))}
                onChangeAddress={(addr) => setDraft((d) => ({ ...d, deliveryAddress: addr }))}
                onChangeInstructions={(inst) => setDraft((d) => ({ ...d, deliveryInstructions: inst }))}
                onChangePaymentMethod={(pm) => setDraft((d) => ({ ...d, paymentMethod: pm }))}
                onChangeDiscount={(disc) =>
                  setDraft((d) => ({
                    ...d,
                    discount: disc,
                    total: Math.max(0, d.subtotal - disc + d.tax),
                  }))
                }
                onFinalizeSpotQRBill={(paid, tendered, verification) =>
                  handleFinalizeSpotQRBill(paid, tendered, undefined, verification)
                }
                onCancelOrder={handleClearConversation}
                isSubmitting={isSubmitting}
                confirmedResult={confirmedResult}
                onNavigateTrack={(orderId) => {
                  navigate(`/order-status/${orderId}`);
                  setIsOpen(false);
                }}
                onStartNewOrder={handleClearConversation}
              />

              <div ref={scrollRef} />
            </div>
          ) : (
            /* ================= MODE B: CUSTOMER HOME ORDERING (VOICE + TEXT) & 24/7 RECEPTIONIST ================= */
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-950/90">
              {/* Permanent Live Mic Control Bar (No Repeated Tapping) */}
              <div className="p-3 rounded-2xl bg-gradient-to-r from-blue-950 via-slate-900 to-emerald-950 border border-emerald-500/35 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={isListening ? handlePauseListening : handleStartLiveVoice}
                    className={`flex-1 py-2.5 px-3.5 rounded-xl font-black text-xs flex items-center justify-center gap-2 transition shadow-md ${isListening
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-white text-slate-950 hover:bg-emerald-50'
                      }`}
                  >
                    {isListening ? (
                      <>
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping" />
                        <Mic className="w-4 h-4" />
                        <span>LIVE PERMANENT MIC ON — Speak Items Continuously</span>
                      </>
                    ) : (
                      <>
                        <MicOff className="w-4 h-4 text-emerald-700" />
                        <span>Mic Paused — Tap to Resume Live Mic</span>
                      </>
                    )}
                  </button>

                  <span
                    className={`text-[10px] font-bold px-2.5 py-1 rounded-full border shrink-0 ${statusLabelMap[sessionStatus].tone}`}
                  >
                    {statusLabelMap[sessionStatus].text}
                  </span>
                </div>

                {interimSpeech ? (
                  <p className="text-[11px] text-emerald-300 font-bold truncate">
                    Recognizing: "{interimSpeech}"
                  </p>
                ) : (
                  <p className="text-[10px] text-slate-300">
                    Try: &quot;Add 2 soaps&quot;, &quot;Remove this item from cart&quot;, &quot;1 kg rice only&quot;, &quot;Order the items&quot;
                  </p>
                )}
              </div>

              {/* Conversation Thread */}
              <div className="space-y-2.5">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl p-3 text-xs leading-relaxed ${msg.sender === 'user'
                        ? 'bg-blue-600 text-white rounded-br-none font-semibold shadow-sm'
                        : 'bg-slate-900 text-slate-100 rounded-bl-none border border-slate-800'
                        }`}
                    >
                      <p className="whitespace-pre-line">{msg.text}</p>
                    </div>
                    <span className="text-[9px] text-slate-500 mt-0.5 px-1">{msg.time}</span>

                    {msg.availableShopResults && msg.availableShopResults.length > 0 && (
                      <div className="mt-2 space-y-2 w-full max-w-[95%]">
                        {msg.availableShopResults.slice(0, 5).map((shopRes) => (
                          <div
                            key={shopRes.shop.id}
                            className="p-2.5 rounded-xl bg-slate-900/95 border border-emerald-500/40 text-[11px] space-y-1.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <span className="font-black text-white block">{shopRes.shop.name}</span>
                                <span className="text-[10px] text-slate-400">
                                  {shopRes.shop.locality} • {shopRes.distanceKm} km • ★ {shopRes.shop.rating} •{' '}
                                  {shopRes.deliveryAvailable ? 'Delivery + Pickup' : 'Pickup Only'}
                                </span>
                              </div>
                              <span className="font-black text-emerald-400 text-xs shrink-0">
                                ₹{shopRes.totalBasketPrice}
                              </span>
                            </div>

                            <div className="space-y-0.5 text-[10px] text-slate-300 bg-slate-950/70 p-2 rounded-lg border border-slate-800">
                              {shopRes.availableItems.map((it, i) => (
                                <div key={i} className="flex justify-between gap-2">
                                  <span>
                                    ✓ {it.product.productName} ({it.requestedQuantity} {it.product.unit} × ₹
                                    {it.unitPrice})
                                  </span>
                                  <span className="text-emerald-300 font-bold shrink-0">
                                    Stock: {it.availableQuantity} {it.product.unit}
                                  </span>
                                </div>
                              ))}
                            </div>

                            <div className="flex items-center gap-1.5 pt-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const nextDraft = {
                                    ...unifiedVoiceEngine.createEmptyDraft(shopRes.shop, 'mode_b', draft.deliveryAddress),
                                    items: shopRes.availableItems.map((it) => ({
                                      productId: it.product.id,
                                      productName: it.product.productName,
                                      quantity: it.requestedQuantity,
                                      unit: it.product.unit,
                                      unitPrice: it.unitPrice,
                                      totalPrice: it.itemTotal,
                                      availableStock: it.availableQuantity,
                                      isAvailable: true,
                                    })),
                                    subtotal: shopRes.totalBasketPrice,
                                  };
                                  const deliveryFee =
                                    nextDraft.orderType === 'delivery' && shopRes.shop.isDeliveryAvailable
                                      ? shopRes.shop.deliveryMinOrder && nextDraft.subtotal >= shopRes.shop.deliveryMinOrder
                                        ? 0
                                        : shopRes.shop.deliveryFee
                                      : 0;
                                  const finalizedDraft = {
                                    ...nextDraft,
                                    deliveryFee,
                                    total: nextDraft.subtotal + deliveryFee,
                                  };
                                  setSelectedShopId(shopRes.shop.id);
                                  setSelectedShopExplicitly(true);
                                  setDraft(finalizedDraft);
                                  setConfirmedResult(null);
                                  setBillAccepted(false);
                                  setSessionStatus('draft_ready');
                                }}
                                className="flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[10px] transition"
                              >
                                Select &amp; Add to Bill
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const itemsSummary = shopRes.availableItems
                                    .map((it) => `${it.requestedQuantity} ${it.product.unit} ${it.product.productName}`)
                                    .join(', ');
                                  handleUnifiedSubmission(
                                    `I want to book ${itemsSummary} from ${shopRes.shop.name}`,
                                    false
                                  );
                                }}
                                className="py-1.5 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/40 font-bold text-[10px] transition"
                              >
                                Book + QR Bill
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {msg.suggestedActions && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5 max-w-[95%]">
                        {msg.suggestedActions.map((act, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              if (act.action === 'ask') handleUnifiedSubmission(act.data, false);
                              else if (act.action === 'get_khata_pdf')
                                handleUnifiedSubmission('download my khata statement pdf', false);
                              else if (act.action === 'talk_shopkeeper') setShowShopkeeperModal(true);
                              else if (act.action === 'track_order') {
                                navigate(`/order-status/${act.data}`);
                                setIsOpen(false);
                              }
                            }}
                            className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 transition"
                          >
                            {act.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Mode B Draft Summary & Spot QR Checkout */}
              <UnifiedDraftBillCard
                draft={draft}
                shop={selectedShop}
                billAccepted={billAccepted}
                spokenPaidPreset={spokenPaidPreset}
                onAcceptTotalBill={handleAcceptTotalBill}
                onResetBillAcceptance={() => setBillAccepted(false)}
                onChangeCustomer={(customerId, customerName, customerPhone) =>
                  setDraft((d) => ({ ...d, customerId, customerName, customerPhone }))
                }
                onUpdateQuantity={handleUpdateDraftQty}
                onRemoveItem={handleRemoveDraftItem}
                onChangeOrderType={(ot) =>
                  setDraft((prev) => {
                    const deliveryFee =
                      ot === 'delivery' && selectedShop.isDeliveryAvailable && prev.subtotal > 0
                        ? selectedShop.deliveryMinOrder && prev.subtotal >= selectedShop.deliveryMinOrder
                          ? 0
                          : selectedShop.deliveryFee
                        : 0;
                    return {
                      ...prev,
                      orderType: ot,
                      deliveryFee,
                      total: Math.max(0, prev.subtotal - prev.discount + prev.tax + deliveryFee),
                    };
                  })
                }
                onChangeAddress={(addr) => setDraft((d) => ({ ...d, deliveryAddress: addr }))}
                onChangeInstructions={(inst) => setDraft((d) => ({ ...d, deliveryInstructions: inst }))}
                onChangePaymentMethod={(pm) => setDraft((d) => ({ ...d, paymentMethod: pm }))}
                onFinalizeSpotQRBill={(paid, tendered, verification) =>
                  handleFinalizeSpotQRBill(paid, tendered, undefined, verification)
                }
                onConfirmHomeOrder={handleConfirmUnifiedOrder}
                onCancelOrder={handleClearConversation}
                isSubmitting={isSubmitting}
                confirmedResult={confirmedResult}
                onNavigateTrack={(orderId) => {
                  navigate(`/order-status/${orderId}`);
                  setIsOpen(false);
                }}
                onStartNewOrder={handleClearConversation}
              />

              <div ref={scrollRef} />
            </div>
          )}

          {/* 4. TYPE TO ORDER / SIMULATE CONVERSATION BAR (Shared Same Engine) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleUnifiedSubmission(input, false);
              setInput('');
            }}
            className="p-3 bg-slate-900 border-t border-slate-800 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                mode === 'mode_a'
                  ? 'Type or speak conversation turn (e.g., Give me 2 litres oil)...'
                  : 'Type your order here... Example: 1 kg rice, 2 litres oil and 5 soaps.'
              }
              className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />

            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Send"
              className="px-3.5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black text-xs flex items-center gap-1 transition shrink-0 shadow-sm"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </button>
          </form>
        </div>
      )}

      {/* Store Owner Direct Call Modal */}
      {showShopkeeperModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 text-center">
            <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto mb-4">
              <PhoneCall className="w-7 h-7" />
            </div>
            <h3 className="font-extrabold text-slate-900 text-lg">Call Store Owner</h3>
            <p className="text-xs text-slate-500 mt-1 mb-5">
              {selectedShop.name} ({selectedShop.ownerName})
            </p>
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 text-left mb-5 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Shopkeeper:</span>
                <span className="font-bold text-slate-900">{selectedShop.ownerName}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Phone:</span>
                <span className="font-bold text-emerald-700">{selectedShop.phone}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Hours:</span>
                <span className="font-medium text-slate-800">{selectedShop.openingHours}</span>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setShowShopkeeperModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold"
              >
                Close
              </button>
              <a
                href={`tel:${selectedShop.phone}`}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                <span>Call Now</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
