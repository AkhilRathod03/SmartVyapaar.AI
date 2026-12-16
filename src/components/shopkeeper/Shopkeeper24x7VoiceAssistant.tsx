import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Radio,
  Sparkles,
  ShoppingBag,
  CheckCircle2,
  Package,
  Truck,
  Clock,
  Globe,
  ChevronDown,
  X,
  Play,
  Bot,
  ShieldCheck,
  ShieldAlert,
  Lock,
  AudioWaveform,
  UserCheck,
  UserX,
} from 'lucide-react';
import { storage } from '../../services/storageService';
import { aiService } from '../../services/aiService';
import {
  voiceBiometrics,
  LiveAudioMetrics,
  AnalyzedVoiceCommand,
} from '../../services/voiceBiometricsService';
import { Order, ShopkeeperVoiceProfile, SpeakerVerificationResult } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { useNavigate } from 'react-router-dom';
import { VoiceEnrollmentModal } from './VoiceEnrollmentModal';

// Product name localization for UI pill tags
export const getLocalizedProductName = (
  productName: string,
  lang: 'te-IN' | 'hi-IN' | 'en-IN'
): string => {
  const p = productName.toLowerCase();
  const isTe = lang === 'te-IN';
  const isHi = lang === 'hi-IN';

  if (p.includes('tube light')) {
    if (isTe) return 'ఫిలిప్స్ ట్యూబ్ లైట్ (Philips T5 Tube Light)';
    if (isHi) return 'फिलिप्स ट्यूब लाइट (Philips Tube Light)';
  }
  if (p.includes('led') || p.includes('bulb')) {
    if (isTe) return 'ఫిలిప్స్ ఎల్‌ఈడీ బల్బ్ (Philips LED Bulb 9W)';
    if (isHi) return 'फिलिप्स एलईडी बल्ब (Philips LED Bulb 9W)';
  }
  if (p.includes('surf excel') || p.includes('detergent') || p.includes('quick wash')) {
    if (isTe) return 'సర్ఫ్ ఎక్సెల్ సర్ఫ్ పౌడర్ (Surf Excel 1kg)';
    if (isHi) return 'सर्फ एक्सेल वॉशिंग पाउडर (Surf Excel 1kg)';
  }
  if (p.includes('oil') || p.includes('sunflower')) {
    if (isTe) return 'ఫ్రీడమ్ సన్‌ఫ్లవర్ నూనె (Sunflower Oil 1L)';
    if (isHi) return 'सनफ्लावर तेल (Sunflower Oil 1L)';
  }
  if (p.includes('rice') || p.includes('sona masoori')) {
    if (isTe) return 'సోనా మసూరి బియ్యం (Sona Masoori Rice 25kg)';
    if (isHi) return 'सोना मसूरी चावल (Sona Masoori Rice 25kg)';
  }
  if (p.includes('soap') || p.includes('lifebuoy') || p.includes('lux')) {
    if (p.includes('lux')) {
      if (isTe) return 'లక్స్ సబ్బు (Lux Glow Soap)';
      if (isHi) return 'लक्स साबुन (Lux Soap)';
    }
    if (isTe) return 'లైఫ్‌బాయ్ సబ్బులు (Lifebuoy Soaps)';
    if (isHi) return 'लाइफबॉय साबुन (Lifebuoy Soap)';
  }
  if (p.includes('milk') || p.includes('heritage')) {
    if (isTe) return 'హెరిటేజ్ టోన్డ్ పాలు (Heritage Milk 500ml)';
    if (isHi) return 'दूध पैकेट (Heritage Milk 500ml)';
  }
  if (p.includes('tea') || p.includes('red label') || p.includes('chai')) {
    if (isTe) return 'రెడ్ లేబుల్ టీ పొడి (Red Label Tea 250g)';
    if (isHi) return 'रेड लेबल चाय पत्ती (Red Label Tea 250g)';
  }
  if (p.includes('salt') || p.includes('tata salt')) {
    if (isTe) return 'టాటా ఉప్పు (Tata Salt 1kg)';
    if (isHi) return 'टाटा नमक (Tata Salt 1kg)';
  }
  if (p.includes('biscuit') || p.includes('marie gold') || p.includes('parle')) {
    if (isTe) return 'బ్రిటానియా బిస్కెట్లు (Marie Gold Biscuits)';
    if (isHi) return 'ब्रिटानिया बिस्कुट (Marie Gold Biscuits)';
  }
  return productName;
};

// Conversational product names for natural spoken Telugu/Hindi audio
export const getSpokenProductName = (
  productName: string,
  lang: 'te-IN' | 'hi-IN' | 'en-IN'
): string => {
  const p = productName.toLowerCase();
  if (lang === 'te-IN') {
    if (p.includes('tube light')) return 'ట్యూబ్ లైట్లు';
    if (p.includes('led') || p.includes('bulb')) return 'ఎల్‌ఈడీ బల్బులు';
    if (p.includes('surf excel') || p.includes('detergent') || p.includes('quick wash')) return 'సర్ఫ్ ఎక్సెల్ సర్ఫ్ ప్యాకెట్';
    if (p.includes('oil') || p.includes('sunflower')) return 'సన్‌ఫ్లవర్ నూనె';
    if (p.includes('rice')) return 'బియ్యం బస్తా';
    if (p.includes('lux')) return 'లక్స్ సబ్బులు';
    if (p.includes('soap') || p.includes('lifebuoy')) return 'సబ్బులు';
    if (p.includes('milk')) return 'పాల ప్యాకెట్లు';
    if (p.includes('tea') || p.includes('chai')) return 'టీ పొడి';
    if (p.includes('salt')) return 'ఉప్పు ప్యాకెట్';
    if (p.includes('biscuit')) return 'బిస్కెట్లు';
  }
  if (lang === 'hi-IN') {
    if (p.includes('tube light')) return 'ट्यूब लाइट';
    if (p.includes('led') || p.includes('bulb')) return 'एलईडी बल्ब';
    if (p.includes('surf excel')) return 'सर्फ एक्सेल पैकेट';
    if (p.includes('oil')) return 'तेल पैकेट';
    if (p.includes('rice')) return 'चावल बोरी';
    if (p.includes('soap')) return 'साबुन';
    if (p.includes('milk')) return 'दूध';
    if (p.includes('tea') || p.includes('chai')) return 'चाय पत्ती';
    if (p.includes('salt')) return 'नमक';
    if (p.includes('biscuit')) return 'बिस्कुट';
  }
  return productName;
};

interface Shopkeeper24x7VoiceAssistantProps {
  shopId?: string;
}

export const Shopkeeper24x7VoiceAssistant: React.FC<Shopkeeper24x7VoiceAssistantProps> = ({
  shopId = 'shop-1',
}) => {
  const { language, t } = useLanguage();
  const navigate = useNavigate();
  const shop = storage.getShopById(shopId) || storage.getShops()[0];

  const [orders, setOrders] = useState<Order[]>(() => storage.getOrders(shop.id));
  const [activeVoiceOrder, setActiveVoiceOrder] = useState<Order | null>(null);

  // Voice Engine States
  const [isListening, setIsListening] = useState(false);
  const [isVoiceActive, setIsVoiceActive] = useState(true);
  const [isSoundMuted, setIsSoundMuted] = useState(false);
  const [micPermissionNeeded, setMicPermissionNeeded] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [assistantStatus, setAssistantStatus] = useState<string>(
    '● Live 2-Way AI Conversation Active — Speak in Telugu, Hindi or English anytime!'
  );
  const [lastSpokenText, setLastSpokenText] = useState<string>('');
  const [isDismissedManual, setIsDismissedManual] = useState(false);
  const [conversationFeed, setConversationFeed] = useState<
    Array<{
      id: string;
      spoken: string;
      reply: string;
      time: string;
      intent?: string;
      speakerBadge?: 'shopkeeper' | 'customer_ignored' | 'uncertain' | 'security_pin';
      confidence?: number;
      targetOrderNumber?: string;
    }>
  >([]);

  // Voice Identification, Noise Cancellation & Security Verification State
  const [voiceProfile, setVoiceProfile] = useState<ShopkeeperVoiceProfile | null>(() =>
    voiceBiometrics.getProfile(shop.id)
  );
  const [isEnrollmentOpen, setIsEnrollmentOpen] = useState(false);
  const [audioMetrics, setAudioMetrics] = useState<LiveAudioMetrics>(() =>
    voiceBiometrics.getLatestMetrics()
  );
  const [lastVerification, setLastVerification] = useState<{
    result: SpeakerVerificationResult;
    targetOrderNumber?: string;
    actionTaken: string;
  } | null>(null);
  const [pendingAuthAction, setPendingAuthAction] = useState<{
    spokenText: string;
    analyzed: AnalyzedVoiceCommand;
    dialect: { langCode: 'te-IN' | 'hi-IN' | 'en-IN'; dialect: 'te' | 'tenglish' | 'hi' | 'hinglish' | 'en' };
  } | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  // Selected Speech recognition language (defaults to Telugu for local Kirana experience)
  const [voiceLang, setVoiceLang] = useState<'te-IN' | 'hi-IN' | 'en-IN'>(() => {
    try {
      const saved = localStorage.getItem('impulx_shopkeeper_voice_lang');
      if (saved === 'te-IN' || saved === 'hi-IN' || saved === 'en-IN') return saved;
    } catch { }
    // Default to Telugu for local Kirana shopkeeper
    return language === 'hi' ? 'hi-IN' : language === 'en' ? 'te-IN' : 'te-IN';
  });

  const recognitionRef = useRef<any>(null);
  const isRecognitionRunningRef = useRef<boolean>(false);
  const announcedOrderIdsRef = useRef<Set<string>>(new Set());
  const transcriptRef = useRef<string>('');
  const silenceTimerRef = useRef<any>(null);
  const isSpeakingRef = useRef<boolean>(false);

  // Robust references to prevent race conditions on pause/mute
  const isVoiceActiveRef = useRef<boolean>(true);
  const isManuallyPausedRef = useRef<boolean>(false);
  const externalMicHoldersRef = useRef<Set<string>>(new Set());

  // Persist voice language strictly for Voice Engine without altering navbar/sidebar UI language
  const handleSelectVoiceLang = (newLang: 'te-IN' | 'hi-IN' | 'en-IN') => {
    setVoiceLang(newLang);
    try {
      localStorage.setItem('impulx_shopkeeper_voice_lang', newLang);
    } catch { }
    // IMPORTANT: Do NOT call setLanguage()! Keeps sidebar language independent!

    const greeting =
      newLang === 'te-IN'
        ? 'తెలుగు వాయిస్ అసిస్టెంట్ ఆన్ అయ్యింది'
        : newLang === 'hi-IN'
          ? 'हिंदी वॉइस असिस्टेंट सक्रिय है'
          : 'English voice assistant activated';
    speakAI(greeting, undefined, newLang);
  };

  // Sound Chime using Web Audio API
  const playKiranaDoorbellChime = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc1.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.15); // A5

      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(880, ctx.currentTime + 0.15);
      osc2.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.35); // D6

      gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);

      osc1.connect(gainNode);
      osc2.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc1.start(ctx.currentTime);
      osc2.start(ctx.currentTime + 0.15);
      osc1.stop(ctx.currentTime + 0.8);
      osc2.stop(ctx.currentTime + 0.8);
    } catch { }
  };

  // Text-To-Speech with Dynamic Language Voice and Automatic 2-Way Resume
  const speakAI = (text: string, onEnd?: () => void, targetLangCode?: 'te-IN' | 'hi-IN' | 'en-IN') => {
    if (isSoundMuted || !('speechSynthesis' in window)) {
      onEnd?.();
      if (isVoiceActiveRef.current && !isManuallyPausedRef.current) {
        startListening();
      }
      return;
    }
    try {
      window.speechSynthesis.cancel();
      // Stop recognition while speaking so mic does not pick up its own voice
      if (recognitionRef.current && isRecognitionRunningRef.current) {
        try {
          recognitionRef.current.abort();
        } catch { }
        isRecognitionRunningRef.current = false;
      }

      const utterance = new SpeechSynthesisUtterance(text);
      const targetLang = targetLangCode || voiceLang;
      utterance.lang = targetLang;
      utterance.rate = 0.95;
      utterance.pitch = 1.05;

      const voices = window.speechSynthesis.getVoices();
      if (targetLang === 'te-IN') {
        const teluguVoice = voices.find(
          (v) => v.lang.startsWith('te') || v.name.toLowerCase().includes('telugu')
        );
        if (teluguVoice) {
          utterance.voice = teluguVoice;
        } else {
          const indicVoice = voices.find(
            (v) => v.lang.includes('IN') || v.name.toLowerCase().includes('india') || v.name.toLowerCase().includes('heera') || v.name.toLowerCase().includes('ravi')
          );
          if (indicVoice) utterance.voice = indicVoice;
        }
      } else if (targetLang === 'hi-IN') {
        const hindiVoice = voices.find(
          (v) => v.lang.startsWith('hi') || v.name.toLowerCase().includes('hindi')
        );
        if (hindiVoice) {
          utterance.voice = hindiVoice;
        } else {
          const indicVoice = voices.find(
            (v) => v.lang.includes('IN') || v.name.toLowerCase().includes('india') || v.name.toLowerCase().includes('heera') || v.name.toLowerCase().includes('ravi')
          );
          if (indicVoice) utterance.voice = indicVoice;
        }
      } else {
        const indicVoice = voices.find(
          (v) => v.lang.includes('IN') || v.name.toLowerCase().includes('india')
        );
        if (indicVoice) utterance.voice = indicVoice;
      }

      isSpeakingRef.current = true;
      setLastSpokenText(text);

      let isDone = false;
      const handleDone = () => {
        if (isDone) return;
        isDone = true;
        isSpeakingRef.current = false;
        onEnd?.();
        // Immediately resume listening for unbroken 2-way continuous talk
        if (isVoiceActiveRef.current && !isManuallyPausedRef.current) {
          setTimeout(() => {
            startListening();
          }, 200);
        }
      };

      utterance.onend = handleDone;
      utterance.onerror = handleDone;

      // Safety timer if browser speechSynthesis onend hangs
      const expectedMs = Math.max(2200, (text.length / 8) * 1000);
      setTimeout(handleDone, expectedMs);

      window.speechSynthesis.speak(utterance);
    } catch {
      isSpeakingRef.current = false;
      onEnd?.();
      if (isVoiceActiveRef.current && !isManuallyPausedRef.current) {
        startListening();
      }
    }
  };

  // Stop listening cleanly without reviving
  const stopListening = () => {
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch { }
    }
    isRecognitionRunningRef.current = false;
    setIsListening(false);
  };

  // Start continuous speech recognition
  const startListening = () => {
    // If user has manually paused the mic, AI is speaking, or another tab modal holds the mic, never start listening!
    if (
      !isVoiceActiveRef.current ||
      isManuallyPausedRef.current ||
      isSpeakingRef.current ||
      externalMicHoldersRef.current.size > 0
    ) {
      setIsListening(false);
      return;
    }

    if (isRecognitionRunningRef.current) {
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) return;

    try {
      transcriptRef.current = '';
      setInterimTranscript('');

      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 3;
      recognition.lang = voiceLang;
      recognitionRef.current = recognition;

      recognition.onstart = () => {
        isRecognitionRunningRef.current = true;
        setMicPermissionNeeded(false);
        setIsListening(true);
      };

      recognition.onresult = (event: any) => {
        // Ignore speech while AI itself is speaking
        if (isSpeakingRef.current) return;

        let interim = '';
        let final = '';
        const finalAlternatives: string[] = [];

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const res = event.results[i];
          if (res.isFinal) {
            final += res[0].transcript;
            for (let k = 0; k < res.length; k++) {
              const alt = (res[k]?.transcript || '').trim();
              if (alt) finalAlternatives.push(alt);
            }
          } else {
            interim += res[0].transcript;
          }
        }

        // In noisy rush-public shops, pick the speech hypothesis that cleanly matches a command
        let chosenText = (final || interim).trim();
        if (final && finalAlternatives.length > 1) {
          const liveOrders = storage.getOrders(shop.id);
          let bestAlt = chosenText;
          let bestScore = -1;
          for (const alt of finalAlternatives) {
            const probe = voiceBiometrics.analyzeUtteranceContext({
              spokenText: alt,
              shopId: shop.id,
              orders: liveOrders,
            });
            const score = probe.isOrderAction ? probe.intentSequence.length * 10 + 5 : 0;
            if (score > bestScore) {
              bestScore = score;
              bestAlt = alt;
            }
          }
          chosenText = bestAlt;
        }

        if (chosenText) {
          transcriptRef.current = chosenText;
          setInterimTranscript(chosenText);

          // Fast debounce (600ms) for snappy response even in busy rush crowds
          if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = setTimeout(() => {
            const spokenBatch = transcriptRef.current.trim();
            transcriptRef.current = '';
            setInterimTranscript('');
            if (spokenBatch.length > 1) {
              handleProcessShopkeeperVoice(spokenBatch);
            }
          }, 600);
        }
      };

      recognition.onerror = (e: any) => {
        if (e.error === 'not-allowed') {
          setMicPermissionNeeded(true);
          setIsListening(false);
        } else if (e.error === 'no-speech') {
          // Keep live 2-way connection active across quiet intervals
        }
        isRecognitionRunningRef.current = false;
      };

      recognition.onend = () => {
        isRecognitionRunningRef.current = false;
        setIsListening(false);
        // Unbroken 24/7 continuous listening: always restart as long as mic is not manually paused or claimed by another tab!
        if (
          isVoiceActiveRef.current &&
          !isManuallyPausedRef.current &&
          !isSpeakingRef.current &&
          externalMicHoldersRef.current.size === 0
        ) {
          setTimeout(() => {
            try {
              if (
                isVoiceActiveRef.current &&
                !isManuallyPausedRef.current &&
                !isSpeakingRef.current &&
                externalMicHoldersRef.current.size === 0
              ) {
                startListening();
              }
            } catch { }
          }, 150);
        }
      };

      recognition.start();
      isRecognitionRunningRef.current = true;
      setIsListening(true);
    } catch {
      isRecognitionRunningRef.current = false;
    }
  };

  // Start / Resume Live 2-Way AI Conversation
  const handleStartLiveAI = async () => {
    isVoiceActiveRef.current = true;
    isManuallyPausedRef.current = false;
    setIsVoiceActive(true);
    setMicPermissionNeeded(false);

    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
        await new Promise((r) => setTimeout(r, 60));
      }
    } catch (err) {
      console.warn('getUserMedia prompt check:', err);
    }

    setAssistantStatus(
      voiceLang === 'te-IN'
        ? '● లైవ్ 2-వే AI సంభాషణ ఆన్ లో ఉంది — మాట్లాడండి...'
        : voiceLang === 'hi-IN'
          ? '● लाइव 2-वे AI बातचीत सक्रिय है — बोलिए...'
          : '● Live 2-Way AI Conversation Active — Speak anytime...'
    );
    voiceBiometrics.startAudioMonitor(shop.id, setAudioMetrics);
    startListening();
  };

  // Toggle Mic Button: pause or resume live conversation
  const handleToggleMic = () => {
    if (isListening || isVoiceActive) {
      isVoiceActiveRef.current = false;
      isManuallyPausedRef.current = true;
      setIsVoiceActive(false);
      stopListening();
      voiceBiometrics.stopAudioMonitor();
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      isSpeakingRef.current = false;
      setAssistantStatus('Microphone paused (Tap Start Live AI to connect)');
    } else {
      handleStartLiveAI();
    }
  };

  // Auto-start continuous 2-way listening & DSP noise monitor on mount
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      if (active && isVoiceActiveRef.current && !isManuallyPausedRef.current) {
        voiceBiometrics.startAudioMonitor(shop.id, setAudioMetrics);
        startListening();
      }
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const syncProfile = () => {
      setVoiceProfile(voiceBiometrics.getProfile(shop.id));
    };
    window.addEventListener('impulx_voiceprint_updated', syncProfile);
    return () => window.removeEventListener('impulx_voiceprint_updated', syncProfile);
  }, [shop.id]);

  // Subscribe to storage orders
  useEffect(() => {
    const checkOrders = () => {
      const allOrders = storage.getOrders(shop.id);
      setOrders(allOrders);

      // Check for an actionable order prioritizing new incoming request_sent first, newest first
      const newIncomingOrders = allOrders.filter((o) => o.status === 'request_sent');
      const pendingOrder =
        newIncomingOrders.length > 0
          ? newIncomingOrders[0]
          : allOrders.find(
            (o) =>
              o.status === 'shop_accepted' ||
              o.status === 'preparing' ||
              o.status === 'ready' ||
              o.status === 'waiting_for_partner'
          );

      if (pendingOrder) {
        setActiveVoiceOrder(pendingOrder);
        setIsDismissedManual(false);

        // If it's a new incoming order (request_sent) and hasn't been spoken yet
        if (pendingOrder.status === 'request_sent' && !announcedOrderIdsRef.current.has(pendingOrder.id)) {
          announcedOrderIdsRef.current.add(pendingOrder.id);
          playKiranaDoorbellChime();

          const spokenItemsSummary = pendingOrder.items
            .map((i) => {
              const spokenName = getSpokenProductName(i.productName, voiceLang);
              return `${i.quantity} ${spokenName}`;
            })
            .join(', ');

          const promptText =
            voiceLang === 'te-IN'
              ? `నమస్కారం అండి! ${pendingOrder.customerName} నుండి కొత్త ఆర్డర్ వచ్చింది. కావాల్సినవి: ${spokenItemsSummary}. మొత్తం ₹${pendingOrder.total}. మీ దగ్గర ఈ సరుకులు అందుబాటులో ఉన్నాయా? ఆర్డర్ అంగీకరిస్తారా?`
              : voiceLang === 'hi-IN'
                ? `नमस्ते जी! ${pendingOrder.customerName} से नया ऑर्डर आया है: ${spokenItemsSummary}। कुल राशि ₹${pendingOrder.total}। क्या यह सामान उपलब्ध है? क्या आप ऑर्डर स्वीकार करते हैं?`
                : `Hey! You got a new order from ${pendingOrder.customerName} for ${spokenItemsSummary}. Total ₹${pendingOrder.total}. Are these items available with you and ready to accept?`;

          setAssistantStatus(
            voiceLang === 'te-IN'
              ? 'కొత్త ఆర్డర్ వచ్చింది! మీ సమాధానం కోసం వింటున్నాను...'
              : voiceLang === 'hi-IN'
                ? 'नया ऑर्डर आया! आपके जवाब का इंतजार है...'
                : 'New order received! Waiting for your voice confirmation...'
          );

          // Speak prompt aloud, then start listening only if not manually paused
          speakAI(promptText, () => {
            if (isVoiceActiveRef.current && !isManuallyPausedRef.current) {
              startListening();
            }
          }, voiceLang);
        }
      } else {
        setActiveVoiceOrder(null);
      }
    };

    checkOrders();
    const unsub = storage.subscribe(checkOrders);
    return () => unsub();
  }, [shop.id, voiceLang]);

  // Coordinate cross-tab microphone ownership & clean up timers/speech on unmount
  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel('impulx_voice_coordinator');
        channel.onmessage = (event) => {
          const data = event?.data;
          if (!data || !data.owner) return;
          if (data.type === 'CLAIM_MIC') {
            externalMicHoldersRef.current.add(data.owner);
            stopListening();
          } else if (data.type === 'RELEASE_MIC') {
            externalMicHoldersRef.current.delete(data.owner);
            if (
              externalMicHoldersRef.current.size === 0 &&
              isVoiceActiveRef.current &&
              !isManuallyPausedRef.current &&
              !isSpeakingRef.current
            ) {
              setTimeout(() => startListening(), 200);
            }
          }
        };
      } catch { }
    }

    return () => {
      try {
        channel?.close();
      } catch { }
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
      voiceBiometrics.stopAudioMonitor();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch { }
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Helper: Detect Dialect / Language of the spoken utterance
  const detectSpokenDialect = (
    text: string
  ): { langCode: 'te-IN' | 'hi-IN' | 'en-IN'; dialect: 'te' | 'tenglish' | 'hi' | 'hinglish' | 'en' } => {
    const lower = text.toLowerCase();

    const hasTeluguScript = /[\u0C00-\u0C7F]/.test(text);
    const hasHindiScript = /[\u0900-\u097F]/.test(text);

    const teluguKeywords = [
      'vachayi',
      'vachadu',
      'vachindu',
      'vachesadu',
      'unnayi',
      'unnaayi',
      'unnai',
      'undi',
      'vundi',
      'cheyi',
      'chestanu',
      'kavali',
      'pampinchanu',
      'pampina',
      'pampinchesa',
      'ayipoyindi',
      'aipoindi',
      'ayindi',
      'babu',
      'anna',
      'avunu',
      'sare',
      'ledu',
      'ivvu',
      'anta',
      'cheppandi',
      'pack chestanu',
      'na items',
      'items unnai',
      'nae gara',
      'na degara',
      'naa daggara',
      'daggara',
      'back cheshna',
      'pack cheshna',
      'back chesina',
      'pack chesina',
      'pak chesina',
      'bag chesna',
      'pack chesesa',
      'pack chesa',
      'chesina',
      'cheshna',
      'chesa',
      'ready undi',
      'ready ga undi',
      'delivery ready',
      'tayaru',
      'ichesanu',
      'icheshna',
      'icheyandi',
      'cherchu',
      'pettu',
      'teeseyi',
      'biyyam',
      'sabbulu',
      'noone',
      'tagginchu',
      'icharu',
      'eeroju',
      'ninna',
      'ammudu',
      'tarvatha',
      'dabbulu',
      'baaki',
    ];

    const hindiKeywords = [
      'karo',
      'kar do',
      'kar',
      'kardo',
      'kijiye',
      'accept karo',
      'order accept karo',
      'hai',
      'hain',
      'aaya',
      'aaye',
      'bhej',
      'bhejo',
      'diya',
      'de diya',
      'de do',
      'kar raha',
      'kar rahe',
      'ho gaya',
      'samaan',
      'theek',
      'nahin',
      'nahi',
      'bhai',
      'dost',
      'pack kar raha',
      'pack kar diya',
      'nikal gaya',
      'rakho',
      'daalo',
      'chahiye',
      'kitna',
      'kitne',
      'kya',
      'dikhao',
      'batao',
      'banao',
      'jodo',
      'hata do',
      'kam karo',
      'udhaar',
      'baad mein',
      'dega',
      'shukriya',
      'dhanyawad',
      'chawal',
      'doodh',
      'cheeni',
      'tel',
      'sabun',
      'chhoot',
    ];

    const englishKeywords = [
      'yes',
      'available',
      'accept',
      'pack',
      'packed',
      'partner',
      'delivery',
      'sent',
      'order',
      'minutes',
      'ready',
      'stock',
      'items',
      'waiting',
      'arrived',
      'shipped',
    ];

    const matchedTelugu = teluguKeywords.filter((k) => lower.includes(k)).length;
    const matchedHindi = hindiKeywords.filter((k) => lower.includes(k)).length;
    const matchedEnglish = englishKeywords.filter((k) => lower.includes(k)).length;

    // Prioritize user's selected voice language for consistent Kirana dialogue
    if (hasTeluguScript || matchedTelugu > 0 || (voiceLang === 'te-IN' && !hasHindiScript && matchedHindi === 0)) {
      return {
        langCode: 'te-IN',
        dialect: matchedTelugu > 0 && !hasTeluguScript ? 'tenglish' : hasTeluguScript ? 'te' : 'tenglish',
      };
    }

    if (hasHindiScript || matchedHindi > 0 || (voiceLang === 'hi-IN' && !hasTeluguScript && matchedTelugu === 0)) {
      return {
        langCode: 'hi-IN',
        dialect: matchedHindi > 0 && !hasHindiScript ? 'hinglish' : hasHindiScript ? 'hi' : 'hinglish',
      };
    }

    if (voiceLang === 'te-IN') {
      return {
        langCode: 'te-IN',
        dialect: 'tenglish',
      };
    }

    if (voiceLang === 'hi-IN') {
      return {
        langCode: 'hi-IN',
        dialect: 'hinglish',
      };
    }

    return {
      langCode: 'en-IN',
      dialect: 'en',
    };
  };

  // Execute an authorized order action (single or multi-step sequence) against the exact target order and notify customer (voice + text)
  const executeVerifiedOrderAction = (
    analyzed: AnalyzedVoiceCommand,
    spokenText: string,
    detected: { langCode: 'te-IN' | 'hi-IN' | 'en-IN'; dialect: 'te' | 'tenglish' | 'hi' | 'hinglish' | 'en' }
  ) => {
    const targetOrder = analyzed.targetOrder;
    if (!targetOrder) return;

    const voiceMeta = {
      verifiedByVoice: true,
      speakerConfidence: analyzed.verification.confidenceScore,
      spokenText,
    };

    const steps =
      analyzed.intentSequence && analyzed.intentSequence.length > 0
        ? analyzed.intentSequence
        : [analyzed.intent];

    const replyTag = `#${targetOrder.orderNumber} (${targetOrder.customerName})`;
    const completedSummaries: string[] = [];
    let aiReply = '';
    let ttsAudio = '';

    stopListening();

    for (const step of steps) {
      if (step === 'accept_order') {
        storage.acceptOrder(targetOrder.id, voiceMeta);
        completedSummaries.push('Accepted');
      } else if (step === 'start_preparing') {
        const mins = analyzed.prepMinutes || 5;
        storage.startPackingOrder(targetOrder.id, mins, voiceMeta);
        completedSummaries.push(`Packing (${mins} mins)`);
      } else if (step === 'ready_for_handover') {
        storage.markOrderReady(targetOrder.id, voiceMeta);
        completedSummaries.push('Packed & Ready');
      } else if (step === 'waiting_for_partner') {
        storage.markWaitingForPartner(targetOrder.id, voiceMeta);
        completedSummaries.push('Waiting for Delivery Partner');
      } else if (step === 'assign_partner') {
        const partners = storage.getDeliveryPartners();
        const matchedPartner =
          (analyzed.partnerNameHint &&
            partners.find((p) =>
              p.name.toLowerCase().includes(analyzed.partnerNameHint!.toLowerCase())
            )) ||
          partners.find((p) => p.status === 'available') ||
          partners[0];
        if (matchedPartner) {
          storage.assignDeliveryPartner(targetOrder.id, matchedPartner.id);
          completedSummaries.push(`Partner ${matchedPartner.name} Assigned`);
        } else {
          completedSummaries.push('No Partner Free');
        }
      } else if (step === 'handover_shipped') {
        storage.handOverOrder(targetOrder.id, voiceMeta);
        completedSummaries.push('Handed Over to Delivery Partner');
      } else if (step === 'handover_to_customer') {
        storage.handOverToCustomer(targetOrder.id, voiceMeta);
        completedSummaries.push('Handed Over to Customer');
      } else if (step === 'complete_order') {
        storage.completeOrder(targetOrder.id, 'cash', undefined, voiceMeta);
        completedSummaries.push('Completed');
      } else if (step === 'reject_order') {
        storage.rejectOrder(targetOrder.id, 'Cancelled after security verification', voiceMeta);
        completedSummaries.push('Cancelled');
      }
    }

    if (steps.length > 1) {
      const joined = completedSummaries.join(' → ');
      if (detected.dialect === 'te') {
        aiReply = `${replyTag}: ${joined}. అన్ని అప్‌డేట్ల నోటిఫికేషన్లు కస్టమర్‌కు వాయిస్ & టెక్స్ట్ రూపంలో పంపబడ్డాయి! ✅`;
        ttsAudio = `Order ${targetOrder.orderNumber} updated: ${joined}. Customer notification sent.`;
      } else if (detected.dialect === 'tenglish') {
        aiReply = `${replyTag}: ${joined}. Customer ki anni live notifications pampam! ✅`;
        ttsAudio = `Order ${targetOrder.orderNumber}: ${joined}. Customer ki notification pampam.`;
      } else if (detected.dialect === 'hi' || detected.dialect === 'hinglish') {
        aiReply = `ऑर्डर ${replyTag}: ${joined}। ग्राहक को सभी सूचनाएं वॉइस और टेक्स्ट में भेज दी गई हैं! ✅`;
        ttsAudio = `Order ${targetOrder.orderNumber}: ${joined}. Customer ko notification bhej diya gaya hai.`;
      } else {
        aiReply = `Order ${replyTag} updated (${joined}). Customer notified via voice & text! ✅`;
        ttsAudio = aiReply;
      }
    } else {
      const onlyStep = steps[0];
      if (onlyStep === 'handover_to_customer') {
        aiReply =
          detected.dialect === 'te'
            ? `${replyTag} ఆర్డర్ కస్టమర్‌కు అందజేయబడింది! కస్టమర్‌కు వాయిస్ & టెక్స్ట్ నోటిఫికేషన్ పంపబడింది. ✅`
            : detected.dialect === 'tenglish'
              ? `${replyTag} customer ki ichesamu! Customer ki completion notification pampam. ✅`
              : detected.dialect === 'hi' || detected.dialect === 'hinglish'
                ? `ऑर्डर ${replyTag} ग्राहक को सौंप दिया गया है। ग्राहक को वॉइस और टेक्स्ट सूचना भेज दी गई है! ✅`
                : `Order ${replyTag} handed over to customer! Completion notification sent via voice & text. ✅`;
      } else if (onlyStep === 'waiting_for_partner') {
        aiReply =
          detected.dialect === 'te'
            ? `${replyTag} ప్యాకింగ్ పూర్తయి డెలివరీ పార్టనర్ కోసం వేచి ఉంది. కస్టమర్‌కు నోటిఫికేషన్ పంపాను! 🛵`
            : detected.dialect === 'tenglish'
              ? `${replyTag} packed & waiting for delivery partner! Customer ki notification pampam.`
              : detected.dialect === 'hi' || detected.dialect === 'hinglish'
                ? `ऑर्डर ${replyTag} पैक होकर डिलीवरी पार्टनर का इंतजार कर रहा है। ग्राहक को सूचित कर दिया गया है!`
                : `Order ${replyTag} marked Waiting for Delivery Partner! Customer notified via voice & text.`;
      } else if (onlyStep === 'handover_shipped') {
        aiReply =
          detected.dialect === 'te'
            ? `${replyTag} ఆర్డర్ డెలివరీ పార్టనర్‌కు ఇవ్వబడింది. కస్టమర్‌కు వాయిస్ మరియు టెక్స్ట్ నోటిఫికేషన్ పంపబడింది! 🛵`
            : detected.dialect === 'tenglish'
              ? `${replyTag} dispatch ayindi! Customer ki voice & text notification pampam. 🛵`
              : detected.dialect === 'hi' || detected.dialect === 'hinglish'
                ? `ऑर्डर ${replyTag} डिलीवरी पार्टनर को सौंप दिया गया है। ग्राहक को वॉइस और टेक्स्ट सूचना भेज दी गई है! 🛵`
                : `Order ${replyTag} handed over for delivery! Customer notified via voice & text. 🛵`;
      } else if (onlyStep === 'ready_for_handover') {
        aiReply =
          detected.dialect === 'te'
            ? `${replyTag} ప్యాకింగ్ పూర్తయింది — హ్యాండోవర్ / డెలివరీ కోసం సిద్ధంగా ఉందని కస్టమర్‌కు వాయిస్ & టెక్స్ట్ అప్‌డేట్ పంపాను.`
            : detected.dialect === 'tenglish'
              ? `${replyTag} pack ayipoyindi! Ready for handover ani customer ki notification pampam.`
              : detected.dialect === 'hi' || detected.dialect === 'hinglish'
                ? `ऑर्डर ${replyTag} पैक होकर हैंडओवर के लिए तैयार है। ग्राहक को वॉइस और टेक्स्ट अलर्ट भेज दिया गया है।`
                : `Order ${replyTag} marked ready for handover! Customer notified via voice & text.`;
      } else if (onlyStep === 'start_preparing') {
        const mins = analyzed.prepMinutes || 5;
        aiReply =
          detected.dialect === 'te'
            ? `${replyTag} ప్యాకింగ్ (${mins} నిమిషాల టైమర్) మొదలైంది. కస్టమర్‌కు వాయిస్ మరియు టెక్స్ట్ ద్వారా తెలియజేశాను.`
            : detected.dialect === 'tenglish'
              ? `${replyTag} packing start ayindi (${mins} mins)! Customer ki live update pampam.`
              : detected.dialect === 'hi' || detected.dialect === 'hinglish'
                ? `ऑर्डर ${replyTag} की पैकिंग (${mins} मिनट) शुरू हो गई है। ग्राहक को वॉइस और टेक्स्ट से सूचित कर दिया गया है।`
                : `Started packing order ${replyTag} (${mins} mins timer). Customer notified via voice & text.`;
      } else if (onlyStep === 'accept_order') {
        if (detected.dialect === 'te') {
          aiReply = `${replyTag} ఆర్డర్ అంగీకరించబడింది! కస్టమర్‌కు వాయిస్ & టెక్స్ట్ నోటిఫికేషన్ పంపాను. ✅`;
          ttsAudio = `Order ${targetOrder.orderNumber} accept chesam! Customer ki notification pampam.`;
        } else if (detected.dialect === 'tenglish') {
          aiReply = `${replyTag} accept chesam! Customer ki notification pampam. ✅`;
          ttsAudio = aiReply;
        } else if (detected.dialect === 'hi' || detected.dialect === 'hinglish') {
          aiReply = `ऑर्डर ${replyTag} स्वीकार कर लिया गया है! ग्राहक को वॉइस और टेक्स्ट अपडेट भेज दिया गया है। ✅`;
          ttsAudio = `Order ${targetOrder.orderNumber} accept kar liya hai! Customer ko update bhej diya hai.`;
        } else {
          aiReply = `Order ${replyTag} accepted! Customer notified via voice & text. ✅`;
          ttsAudio = aiReply;
        }
      } else if (onlyStep === 'assign_partner') {
        aiReply = completedSummaries[0]?.includes('No Partner Free')
          ? `No delivery partner currently available for Order #${targetOrder.orderNumber}.`
          : `Delivery partner assigned to Order #${targetOrder.orderNumber}! Customer notified.`;
      } else if (onlyStep === 'complete_order') {
        aiReply = `Order ${replyTag} completed and archived! Sales ledger & customer receipt updated.`;
      } else if (onlyStep === 'reject_order') {
        aiReply =
          detected.dialect === 'te' || detected.dialect === 'tenglish'
            ? `ఆర్డర్ ${replyTag} రద్దు చేయబడింది. కస్టమర్‌కు తెలియజేశాను.`
            : detected.dialect === 'hi' || detected.dialect === 'hinglish'
              ? `ऑर्डर ${replyTag} रद्द कर दिया गया है।`
              : `Order ${replyTag} cancelled. Customer notified.`;
      }
    }

    setLastVerification({
      result: analyzed.verification,
      targetOrderNumber: targetOrder.orderNumber,
      actionTaken: steps.map((s) => s.replace(/_/g, ' ').toUpperCase()).join(' → '),
    });
    setAssistantStatus(aiReply.substring(0, 95));
    setConversationFeed((prev) => [
      ...prev.slice(-8),
      {
        id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        spoken: spokenText,
        reply: aiReply,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        intent: analyzed.intent,
        speakerBadge: 'shopkeeper',
        confidence: analyzed.verification.confidenceScore,
        targetOrderNumber: targetOrder.orderNumber,
      },
    ]);

    speakAI(
      ttsAudio || aiReply,
      () => {
        if (isVoiceActiveRef.current && !isManuallyPausedRef.current) startListening();
      },
      detected.langCode
    );
  };

  const handleConfirmPendingAction = () => {
    if (!pendingAuthAction) return;
    const { analyzed, spokenText, dialect } = pendingAuthAction;
    if (analyzed.authorization === 'needs_pin') {
      const expectedPin = voiceProfile?.securityPin || '1234';
      if (pinInput.trim() !== expectedPin) {
        setPinError(`Incorrect Security PIN (Default: ${expectedPin}). Check PIN in Voice ID settings.`);
        return;
      }
    }
    setPinError(null);
    setPinInput('');
    setPendingAuthAction(null);
    executeVerifiedOrderAction(analyzed, spokenText, dialect);
  };

  const handleCancelPendingAction = () => {
    setPendingAuthAction(null);
    setPinInput('');
    setPinError(null);
    setAssistantStatus('Action cancelled — listening continuously.');
  };

  // Process Shopkeeper Spoken Voice with Acoustic Speaker ID + Busy-Shop Noise Filtering
  const handleProcessShopkeeperVoice = (
    spokenText: string,
    overrideScenario?: 'shopkeeper' | 'customer' | 'noisy_shop'
  ) => {
    const trimmed = spokenText.trim();
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();
    const detected = detectSpokenDialect(spokenText);

    // Handle verbal confirmation / cancellation if waiting on an uncertain/noisy order prompt
    if (pendingAuthAction) {
      const isSpokenCancel =
        lower === 'cancel' || lower === 'no' || lower.includes('వద్దు') || lower.includes('नहीं');
      const isSpokenConfirm =
        lower.includes('confirm') ||
        lower === 'yes' ||
        lower.includes('avunu') ||
        lower.includes('haan') ||
        lower.includes('అవును') ||
        lower.includes('हाँ');

      if (isSpokenCancel) {
        handleCancelPendingAction();
        speakAI('Cancelled.', undefined, detected.langCode);
        return;
      }

      if (isSpokenConfirm && pendingAuthAction.analyzed.authorization === 'needs_confirmation') {
        handleConfirmPendingAction();
        return;
      }
    }

    const allShopOrders = storage.getOrders(shop.id);
    const analyzed = voiceBiometrics.analyzeUtteranceContext({
      spokenText: trimmed,
      shopId: shop.id,
      orders: allShopOrders,
      activeOrderFallback: activeVoiceOrder,
      overrideScenario,
    });

    // 1. CUSTOMER CHATTER OR UNAUTHORIZED BYSTANDER VOICE DETECTED -> DO NOT EXECUTE ORDER ACTIONS!
    if (analyzed.authorization === 'ignored_other_speaker') {
      const ignoreReply = analyzed.isCustomerOrBystanderChatter
        ? 'Ignored: In-store customer conversation detected (no order changes made).'
        : `Blocked: Speaker voice (${analyzed.verification.confidenceScore}%) did not match registered shopkeeper. Only enrolled shopkeeper voice can update orders.`;

      setLastVerification({
        result: analyzed.verification,
        targetOrderNumber: analyzed.targetOrder?.orderNumber,
        actionTaken: analyzed.isCustomerOrBystanderChatter
          ? 'CUSTOMER CHATTER FILTERED'
          : 'UNAUTHORIZED VOICE BLOCKED',
      });

      setAssistantStatus(ignoreReply.substring(0, 95));
      setConversationFeed((prev) => [
        ...prev.slice(-8),
        {
          id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          spoken: trimmed,
          reply: ignoreReply,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          intent: analyzed.intent,
          speakerBadge: 'customer_ignored',
          confidence: analyzed.verification.confidenceScore,
        },
      ]);

      // Only warn verbally if an unauthorized voice specifically attempted an order command
      if (!analyzed.isCustomerOrBystanderChatter && analyzed.isOrderAction) {
        speakAI(
          'Speaker not verified as registered shopkeeper. Order was not changed.',
          () => {
            if (isVoiceActiveRef.current && !isManuallyPausedRef.current) startListening();
          },
          detected.langCode
        );
      }
      return;
    }

    // 2. AMBIGUOUS ORDER, CROWD NOISE OVERLAP, OR SENSITIVE ACTION -> ASK CONFIRMATION / PIN
    if (
      (analyzed.authorization === 'needs_confirmation' || analyzed.authorization === 'needs_pin') &&
      analyzed.targetOrder
    ) {
      const pendingOrder = analyzed.targetOrder;
      stopListening();
      setPendingAuthAction({ spokenText: trimmed, analyzed, dialect: detected });
      setPinError(null);

      const promptMsg =
        analyzed.authorization === 'needs_pin'
          ? `Security check required before ${analyzed.intent.replace(/_/g, ' ')} on Order #${pendingOrder.orderNumber}. Please enter your shopkeeper PIN to confirm.`
          : `Background voices or multiple orders detected. Say "Confirm" to apply "${analyzed.intent.replace(/_/g, ' ')}" to Order #${pendingOrder.orderNumber} (${pendingOrder.customerName}).`;

      setLastVerification({
        result: analyzed.verification,
        targetOrderNumber: pendingOrder.orderNumber,
        actionTaken:
          analyzed.authorization === 'needs_pin'
            ? 'SECURITY PIN REQUIRED'
            : 'CONFIRMATION NEEDED',
      });
      setAssistantStatus(promptMsg.substring(0, 95));
      setConversationFeed((prev) => [
        ...prev.slice(-8),
        {
          id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          spoken: trimmed,
          reply: promptMsg,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          intent: analyzed.intent,
          speakerBadge: analyzed.authorization === 'needs_pin' ? 'security_pin' : 'uncertain',
          confidence: analyzed.verification.confidenceScore,
          targetOrderNumber: pendingOrder.orderNumber,
        },
      ]);

      speakAI(
        promptMsg,
        () => {
          if (isVoiceActiveRef.current && !isManuallyPausedRef.current) startListening();
        },
        detected.langCode
      );
      return;
    }

    // 3. VERIFIED SHOPKEEPER ORDER LIFECYCLE COMMAND
    if (analyzed.isOrderAction && analyzed.targetOrder && analyzed.authorization === 'authorized') {
      executeVerifiedOrderAction(analyzed, trimmed, detected);
      return;
    }

    // 4. GENERAL STORE / ANALYTICS / NAVIGATION VOICE QUERY
    stopListening();
    const result = aiService.handleMultilingualShopkeeperIntent(trimmed, shop.id, voiceLang);

    if (result.navigateTo) {
      navigate(result.navigateTo);
    }

    if (result.switchLang) {
      setVoiceLang(result.switchLang);
      try {
        localStorage.setItem('impulx_shopkeeper_voice_lang', result.switchLang);
      } catch { }
    }

    setLastVerification({
      result: analyzed.verification,
      actionTaken: 'GENERAL COPILOT QUERY',
    });
    setAssistantStatus(result.reply.substring(0, 95));
    setLastSpokenText(result.reply);

    setConversationFeed((prev) => [
      ...prev.slice(-8),
      {
        id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        spoken: trimmed,
        reply: result.reply,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        intent: result.intent,
        speakerBadge: 'shopkeeper',
        confidence: analyzed.verification.confidenceScore,
      },
    ]);

    const audioTextToSpeak = result.ttsAudioText || result.reply;

    speakAI(
      audioTextToSpeak,
      () => {
        if (isVoiceActiveRef.current && !isManuallyPausedRef.current) {
          startListening();
        }
      },
      result.targetLangCode
    );
  };

  const handleSimulateNewCustomerOrder = () => {
    storage.simulateIncomingCustomerOrder(shop.id);
  };

  const handleManualAction = (action: 'accept' | 'packing' | 'packed' | 'sent' | 'customer') => {
    if (!activeVoiceOrder) return;
    if (action === 'accept') {
      handleProcessShopkeeperVoice(`Accept order ${activeVoiceOrder.orderNumber}`, 'shopkeeper');
    } else if (action === 'packing') {
      handleProcessShopkeeperVoice(`5 minutes for packing order ${activeVoiceOrder.orderNumber}`, 'shopkeeper');
    } else if (action === 'packed') {
      handleProcessShopkeeperVoice(`Order ${activeVoiceOrder.orderNumber} waiting for delivery partner`, 'shopkeeper');
    } else if (action === 'sent') {
      handleProcessShopkeeperVoice(`Handover order ${activeVoiceOrder.orderNumber}`, 'shopkeeper');
    } else if (action === 'customer') {
      handleProcessShopkeeperVoice(`Order ${activeVoiceOrder.orderNumber} handed over to customer`, 'shopkeeper');
    }
  };

  const activeCount = orders.filter(
    (o) =>
      o.status === 'request_sent' ||
      o.status === 'shop_accepted' ||
      o.status === 'preparing' ||
      o.status === 'ready'
  ).length;

  return (
    <>
      {/* 24/7 AI Persistent Voice Dock at Top of Merchant Screen */}
      {/* 24/7 AI Persistent Voice Dock at Top of Merchant Screen */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 text-white rounded-2xl p-3 sm:p-4 mb-4 border border-emerald-500/30 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="relative flex items-center justify-center">
            <span className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-400 flex items-center justify-center font-bold">
              <Radio className="w-5 h-5 animate-pulse text-emerald-400" />
            </span>
            <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-emerald-400 ring-2 ring-slate-900 animate-ping"></span>
            <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-emerald-500"></span>
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-black tracking-tight flex items-center gap-1.5">
                <span>impulx.ai 24/7 Live AI Assistant</span>
                {isListening ? (
                  <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 font-black px-2.5 py-0.5 rounded-full uppercase flex items-center gap-1 animate-pulse">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
                    <span>● LIVE 2-WAY AI</span>
                  </span>
                ) : (
                  <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-400/40 font-bold px-2 py-0.5 rounded-full uppercase">
                    AI Standby
                  </span>
                )}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 flex items-center gap-1.5 mt-0.5">
              <span>{assistantStatus}</span>
              {activeCount > 0 && (
                <span className="font-bold text-amber-300">
                  • {activeCount} active order(s)
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Controls: Voice Language, Sound, Live Connection Toggle, & Simulate Order */}
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          {/* Language Dropdown */}
          <div className="relative inline-flex items-center">
            <Globe className="w-3.5 h-3.5 text-emerald-400 absolute left-2.5 pointer-events-none" />
            <select
              value={voiceLang}
              onChange={(e) => handleSelectVoiceLang(e.target.value as any)}
              className="appearance-none bg-slate-800 text-white text-xs font-bold pl-8 pr-7 py-1.5 rounded-xl border border-slate-700 hover:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer shadow-sm"
              title="Change 24/7 AI Speech Language"
            >
              <option value="te-IN">తెలుగు (Telugu & Tenglish)</option>
              <option value="hi-IN">हिंदी (Hindi & Hinglish)</option>
              <option value="en-IN">English (EN)</option>
            </select>
            <ChevronDown className="w-3 h-3 text-slate-400 absolute right-2 pointer-events-none" />
          </div>

          {/* Sound Toggle */}
          <button
            onClick={() => {
              setIsSoundMuted(!isSoundMuted);
              if (!isSoundMuted && 'speechSynthesis' in window) {
                window.speechSynthesis.cancel();
              }
            }}
            className={`p-2 rounded-xl border transition ${isSoundMuted
                ? 'bg-slate-800 border-slate-700 text-slate-400'
                : 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
              }`}
            title={isSoundMuted ? 'Unmute AI Voice' : 'Mute AI Voice'}
          >
            {isSoundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {/* LIVE AI Connection Controls */}
          {isListening ? (
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-bold text-xs shadow-sm">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
                </span>
                <span>LIVE</span>
              </div>
              <button
                onClick={handleToggleMic}
                className="px-2.5 py-1.5 rounded-xl border border-slate-700 bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-white font-semibold text-xs flex items-center gap-1.5 transition"
                title="Pause microphone for privacy"
              >
                <MicOff className="w-3.5 h-3.5 text-slate-400" />
                <span>Pause</span>
              </button>
            </div>
          ) : (
            <button
              onClick={handleStartLiveAI}
              className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs flex items-center gap-2 transition shadow-lg shadow-emerald-500/25 animate-pulse shrink-0"
              title="Start 2-Way Live AI Conversation"
            >
              <Play className="w-3.5 h-3.5 fill-slate-950" />
              <span>Start LIVE AI</span>
            </button>
          )}

          {/* Voice Biometrics & Enrollment Button */}
          <button
            onClick={() => setIsEnrollmentOpen(true)}
            className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 border transition shrink-0 ${
              voiceProfile
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30'
                : 'bg-amber-500/20 border-amber-400/50 text-amber-200 hover:bg-amber-500/30'
            }`}
            title="Shopkeeper Voice Enrollment & Speaker Identification Security"
          >
            {voiceProfile ? (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <AudioWaveform className="w-3.5 h-3.5 text-amber-300" />
            )}
            <span>{voiceProfile ? 'Voice ID Active' : 'Enroll Voice ID'}</span>
          </button>

          {/* Simulate Customer Order Button */}
          <button
            onClick={handleSimulateNewCustomerOrder}
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-slate-950 font-black text-xs flex items-center gap-1.5 transition shadow-sm shrink-0"
            title="Simulate a customer placing an order to test the 24/7 AI voice lifecycle immediately"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Simulate Order</span>
          </button>
        </div>
      </div>

      {/* Busy-Shop Acoustic Shield & Speaker Verification HUD */}
      <div className="bg-slate-900/95 text-slate-200 rounded-2xl px-3.5 py-2.5 mb-4 border border-slate-700/80 flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center flex-wrap gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-emerald-300">
            <AudioWaveform className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              DSP Noise Cancel: {audioMetrics.noiseSuppressionActive ? 'ON (100Hz–3.8kHz)' : 'Ready'}
            </span>
          </span>

          <span
            className={`inline-flex items-center gap-1 font-bold px-2.5 py-1 rounded-lg border ${
              audioMetrics.noiseCondition === 'crowded_overlapping'
                ? 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                : audioMetrics.noiseCondition === 'busy_shop'
                ? 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                : 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
            }`}
          >
            <span>
              SNR: {audioMetrics.snrDb} dB (
              {audioMetrics.noiseCondition === 'crowded_overlapping'
                ? 'Overlapping Voices'
                : audioMetrics.noiseCondition === 'busy_shop'
                ? 'Busy Shop'
                : 'Clear Audio'}
              )
            </span>
          </span>

          {lastVerification ? (
            <span
              className={`inline-flex items-center gap-1.5 font-bold px-2.5 py-1 rounded-lg border ${
                lastVerification.result.speakerCategory === 'shopkeeper'
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                  : lastVerification.result.speakerCategory === 'uncertain'
                  ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                  : 'bg-rose-500/15 border-rose-400/40 text-rose-300'
              }`}
            >
              {lastVerification.result.speakerCategory === 'shopkeeper' ? (
                <UserCheck className="w-3.5 h-3.5" />
              ) : lastVerification.result.speakerCategory === 'uncertain' ? (
                <ShieldAlert className="w-3.5 h-3.5" />
              ) : (
                <UserX className="w-3.5 h-3.5" />
              )}
              <span>
                {lastVerification.result.speakerCategory === 'shopkeeper'
                  ? `Shopkeeper Verified (${lastVerification.result.confidenceScore}%)`
                  : lastVerification.result.speakerCategory === 'uncertain'
                  ? `Unclear / Noisy (${lastVerification.result.confidenceScore}%)`
                  : `Customer/Other Voice Filtered (${lastVerification.result.confidenceScore}%)`}
                {lastVerification.targetOrderNumber ? ` • #${lastVerification.targetOrderNumber}` : ''}
              </span>
            </span>
          ) : (
            <span className="text-slate-400">
              {voiceProfile
                ? `Voiceprint: ${voiceProfile.shopkeeperName} (${voiceProfile.pitchHz} Hz)`
                : 'Tip: Enroll Voice ID so customer chatter is automatically ignored.'}
            </span>
          )}
        </div>

        {/* Busy-Shop Verification Quick Tests */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-slate-400 font-semibold">Test Filter:</span>
          <button
            type="button"
            onClick={() =>
              handleProcessShopkeeperVoice(
                activeVoiceOrder
                  ? `Accept order ${activeVoiceOrder.orderNumber}`
                  : 'Order accepted',
                'shopkeeper'
              )
            }
            className="px-2 py-1 rounded-lg bg-emerald-900/70 hover:bg-emerald-800 text-emerald-200 border border-emerald-600/40 font-bold transition"
          >
            Verified Owner
          </button>
          <button
            type="button"
            onClick={() =>
              handleProcessShopkeeperVoice(
                'Anna 2 kilo rice entha? Give me 1 soap packet',
                'customer'
              )
            }
            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 font-bold transition"
          >
            Customer Chatter
          </button>
          <button
            type="button"
            onClick={() =>
              handleProcessShopkeeperVoice(
                activeVoiceOrder
                  ? `Ready for handover order ${activeVoiceOrder.orderNumber}`
                  : 'Ready for handover',
                'noisy_shop'
              )
            }
            className="px-2 py-1 rounded-lg bg-amber-900/60 hover:bg-amber-800 text-amber-200 border border-amber-600/40 font-bold transition"
          >
            Crowd Overlap
          </button>
        </div>
      </div>

      {/* Pending Confirmation / Security PIN Verification Gate */}
      {pendingAuthAction && pendingAuthAction.analyzed.targetOrder && (
        <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-400 shadow-md mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fadeIn">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              {pendingAuthAction.analyzed.authorization === 'needs_pin' ? (
                <Lock className="w-5 h-5" />
              ) : (
                <ShieldAlert className="w-5 h-5" />
              )}
            </div>
            <div>
              <h4 className="text-xs font-black text-amber-950 uppercase tracking-wide">
                {pendingAuthAction.analyzed.authorization === 'needs_pin'
                  ? 'Security PIN Required (Sensitive Action)'
                  : 'Voice Confirmation Required (Busy Shop / Ambiguous)'}
              </h4>
              <p className="text-xs text-amber-900 font-semibold mt-0.5">
                {pendingAuthAction.analyzed.reason}
              </p>
              <p className="text-[11px] text-amber-800 mt-1">
                Action: <strong>{pendingAuthAction.analyzed.intent.replace(/_/g, ' ')}</strong> on{' '}
                <strong>
                  Order #{pendingAuthAction.analyzed.targetOrder.orderNumber} (
                  {pendingAuthAction.analyzed.targetOrder.customerName})
                </strong>
              </p>
              {pinError && <p className="text-[11px] text-rose-700 font-bold mt-1">{pinError}</p>}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {pendingAuthAction.analyzed.authorization === 'needs_pin' && (
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="PIN (1234)"
                maxLength={6}
                className="w-24 px-3 py-1.5 rounded-xl border border-amber-300 bg-white text-xs font-black tracking-widest focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            )}
            <button
              type="button"
              onClick={handleConfirmPendingAction}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition shadow-sm"
            >
              {pendingAuthAction.analyzed.authorization === 'needs_pin' ? 'Authorize PIN' : 'Confirm'}
            </button>
            <button
              type="button"
              onClick={handleCancelPendingAction}
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold transition"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Real-time Voice Hearing Pill */}
      {interimTranscript && (
        <div className="p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-2xl text-xs text-emerald-950 dark:text-emerald-200 font-bold flex items-center gap-2 mb-4 animate-fadeIn shadow-sm">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping"></span>
          <span>Hearing: "{interimTranscript}"</span>
        </div>
      )}

      {/* LIVE 2-WAY AI CONVERSATION FEED & STORE DETAILS BAR */}
      <div className="bg-white rounded-3xl p-4 border border-slate-200 shadow-sm mb-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
              <Bot className="w-4 h-4 text-emerald-700" />
            </div>
            <div>
              <h4 className="text-xs font-black text-slate-900 tracking-tight flex items-center gap-2">
                <span>Live 2-Way Kirana Copilot</span>
                <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full">
                  Two-Way Active
                </span>
              </h4>
              <p className="text-[11px] text-slate-500">
                {voiceLang === 'te-IN'
                  ? 'మీరు ఏదైనా మాట్లాడండి — స్టాక్, అమ్మకాలు, ఖాతా బాకీలు, ధరలు ఏ వివరమైనా AI సమాధానం ఇస్తుంది.'
                  : voiceLang === 'hi-IN'
                    ? 'आप बोलकर कुछ भी पूछें — स्टॉक, दैनिक बिक्री, उधारी, दाम आदि की पूरी जानकारी AI तुरंत देगा।'
                    : 'Speak naturally anytime — ask about sales, low stock, customer khata dues, prices, or orders.'}
              </p>
            </div>
          </div>

          {conversationFeed.length > 0 && (
            <button
              onClick={() => setConversationFeed([])}
              className="text-[10px] font-bold text-slate-400 hover:text-slate-600 transition self-end sm:self-auto"
            >
              Clear Feed
            </button>
          )}
        </div>

        {/* Recent Conversation Turns Feed */}
        {conversationFeed.length > 0 ? (
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {conversationFeed.map((c) => (
              <div
                key={c.id}
                className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1.5 animate-fadeIn"
              >
                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span className="font-bold text-slate-700 flex items-center gap-1.5 flex-wrap">
                    <span className="text-emerald-700">🗣️</span>
                    <span>
                      {c.speakerBadge === 'customer_ignored'
                        ? 'Customer / Other Speaker (Ignored)'
                        : c.speakerBadge === 'uncertain'
                        ? 'Uncertain Speaker (Confirm Asked)'
                        : c.speakerBadge === 'security_pin'
                        ? 'Shopkeeper (PIN Gate)'
                        : 'Verified Shopkeeper'}
                    </span>
                    {typeof c.confidence === 'number' && (
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold ${
                          c.speakerBadge === 'customer_ignored'
                            ? 'bg-rose-100 text-rose-700'
                            : c.speakerBadge === 'uncertain' || c.speakerBadge === 'security_pin'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {c.confidence}% match
                      </span>
                    )}
                    {c.targetOrderNumber && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 font-bold">
                        #{c.targetOrderNumber}
                      </span>
                    )}
                  </span>
                  <span>{c.time}</span>
                </div>
                <p className="font-extrabold text-slate-900 pl-4 border-l-2 border-slate-300">
                  "{c.spoken}"
                </p>
                <div className="pt-1.5 border-t border-slate-200/80 flex items-start gap-1.5 text-emerald-950 font-medium bg-emerald-50/70 p-2.5 rounded-xl border border-emerald-200">
                  <span className="font-black text-emerald-700 shrink-0">🤖 AI:</span>
                  <span className="leading-relaxed">{c.reply}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-3 rounded-2xl bg-slate-50 border border-dashed border-slate-200 flex items-center gap-2 text-xs text-slate-500">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>
              {voiceLang === 'te-IN'
                ? 'AI మీ మాట వినడానికి సిద్ధంగా ఉంది. క్రింది బటన్లను నొక్కండి లేదా మైక్రోఫోన్‌లో నేరుగా మాట్లాడండి.'
                : voiceLang === 'hi-IN'
                  ? 'AI आपकी बात सुनने के लिए तैयार है। नीचे दिए गए बटन दबाएं या सीधे बोलें।'
                  : 'Live 2-way AI is listening. Speak your query aloud or tap any sample below.'}
            </span>
          </div>
        )}

        {/* Quick Clickable Store Voice Prompts */}
        <div className="pt-1 flex items-center gap-2 flex-wrap text-xs">
          <span className="text-[11px] font-bold text-slate-400 shrink-0">
            {voiceLang === 'te-IN' ? 'నమూనా ప్రశ్నలు:' : voiceLang === 'hi-IN' ? 'पूछें:' : 'Ask anytime:'}
          </span>
          <button
            onClick={() => handleProcessShopkeeperVoice('ఈరోజు సేల్స్ ఎంత')}
            className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-emerald-50 hover:border-emerald-300 border border-slate-200 text-slate-800 font-bold transition flex items-center gap-1 shadow-2xs"
          >
            💰 <span>{voiceLang === 'te-IN' ? 'ఈరోజు సేల్స్ ఎంత?' : voiceLang === 'hi-IN' ? 'आज की बिक्री?' : "Today's Sales"}</span>
          </button>
          <button
            onClick={() => handleProcessShopkeeperVoice('స్టాక్ తక్కువ ఉన్నవి చూపించు')}
            className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-amber-50 hover:border-amber-300 border border-slate-200 text-slate-800 font-bold transition flex items-center gap-1 shadow-2xs"
          >
            📦 <span>{voiceLang === 'te-IN' ? 'స్టాక్ చెక్ చేయి' : voiceLang === 'hi-IN' ? 'कम स्टॉक?' : 'Check Low Stock'}</span>
          </button>
          <button
            onClick={() => handleProcessShopkeeperVoice('కస్టమర్ల ఖాతా బాకీ ఎంత')}
            className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-purple-50 hover:border-purple-300 border border-slate-200 text-slate-800 font-bold transition flex items-center gap-1 shadow-2xs"
          >
            📖 <span>{voiceLang === 'te-IN' ? 'ఖాతా బాకీ ఎంత?' : voiceLang === 'hi-IN' ? 'उधार कितना?' : 'Customer Dues'}</span>
          </button>
          <button
            onClick={() => handleProcessShopkeeperVoice('ఆర్డర్లు ఎన్ని ఉన్నాయి')}
            className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-blue-50 hover:border-blue-300 border border-slate-200 text-slate-800 font-bold transition flex items-center gap-1 shadow-2xs"
          >
            🛵 <span>{voiceLang === 'te-IN' ? 'ఆర్డర్లు ఎన్ని?' : voiceLang === 'hi-IN' ? 'कितने ऑर्डर हैं?' : 'Active Orders'}</span>
          </button>
        </div>
      </div>

      {/* ACTIVE ORDER LIVE CONVERSATION MODAL / BANNER */}
      {activeVoiceOrder && !isDismissedManual && (
        <div className="bg-white rounded-3xl p-5 border-2 border-emerald-500 shadow-xl mb-6 relative animate-fadeIn overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-600 animate-pulse"></div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-black">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black text-slate-900">
                    Order #{activeVoiceOrder.orderNumber}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${activeVoiceOrder.status === 'request_sent'
                        ? 'bg-amber-100 text-amber-900'
                        : activeVoiceOrder.status === 'preparing'
                          ? 'bg-blue-100 text-blue-900'
                          : 'bg-emerald-100 text-emerald-900'
                      }`}
                  >
                    {activeVoiceOrder.status.replace('_', ' ')}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Customer: <strong>{activeVoiceOrder.customerName}</strong> ({activeVoiceOrder.customerPhone}) • {activeVoiceOrder.deliveryAddress}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto">
              <span className="text-base font-black text-emerald-700">₹{activeVoiceOrder.total}</span>
              <button
                onClick={() => setIsDismissedManual(true)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-600"
                title="Dismiss banner"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Ordered items chips with localized language support */}
          <div className="py-3 flex flex-wrap gap-2 border-b border-slate-100">
            {activeVoiceOrder.items.map((it, idx) => {
              const localizedTitle = getLocalizedProductName(it.productName, voiceLang);
              const localizedUnit =
                voiceLang === 'te-IN'
                  ? it.unit === 'piece' ? 'పీసులు' : it.unit === 'packet' ? 'ప్యాకెట్' : it.unit || 'యూనిట్లు'
                  : voiceLang === 'hi-IN'
                    ? it.unit === 'piece' ? 'पीस' : it.unit === 'packet' ? 'पैकेट' : it.unit || 'यूनिट'
                    : `${it.quantity > 1 && it.unit === 'piece' ? 'pieces' : it.unit || 'units'}`;

              return (
                <span
                  key={idx}
                  className="text-xs font-bold bg-slate-100 text-slate-800 px-3 py-1.5 rounded-xl border border-slate-200 shadow-sm"
                >
                  {localizedTitle} × {it.quantity} {localizedUnit} (₹{it.totalPrice})
                </span>
              );
            })}
          </div>

          {/* Live Voice Status Card & Microphone Prompt */}
          <div className="mt-4 p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="relative flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-600"></span>
                </span>
                <span className="text-xs font-black text-slate-900 uppercase tracking-wide">
                  {voiceLang === 'te-IN'
                    ? 'impulx.ai లైవ్ వాయిస్ గైడెన్స్ (చెప్పండి):'
                    : voiceLang === 'hi-IN'
                      ? 'impulx.ai लाइव वॉइस मार्गदर्शन (बोलें):'
                      : 'impulx.ai Live Voice Guidance (Just speak):'}
                </span>
              </div>

              {isListening ? (
                <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full flex items-center gap-1 animate-pulse">
                  <Mic className="w-3.5 h-3.5" /> Listening for shopkeeper...
                </span>
              ) : (
                <span className="text-[11px] font-bold text-slate-500 bg-slate-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <MicOff className="w-3.5 h-3.5" /> Mic Paused
                </span>
              )}
            </div>

            {/* WHAT TO SAY INSTRUCTIONS FOR EVERY STEP */}
            <div className="text-xs font-medium text-slate-700 bg-white p-3 rounded-xl border border-slate-200">
              {activeVoiceOrder.status === 'request_sent' && (
                <div>
                  <div className="font-extrabold text-slate-900 mb-1 flex items-center gap-1.5">
                    <span className="text-emerald-700 text-sm">🗣️</span>
                    <span>
                      {voiceLang === 'te-IN'
                        ? 'ఆర్డర్ అంగీకరించడానికి ఇలా చెప్పండి (తెలుగు, Tenglish లేదా English):'
                        : voiceLang === 'hi-IN'
                          ? 'ऑर्डर स्वीकारने के लिए ऐसे बोलें (हिंदी, Hinglish या English):'
                          : 'To accept, speak naturally in Telugu, Hindi, or English:'}
                    </span>
                  </div>
                  <p className="text-emerald-950 font-bold text-sm bg-emerald-50/70 p-2 rounded-lg border border-emerald-200">
                    "{voiceLang === 'te-IN'
                      ? 'ఆర్డర్ ని యాక్సెప్ట్ చెయ్ (or: Yes accept, order ni accept chey)'
                      : voiceLang === 'hi-IN'
                        ? 'ऑर्डर स्वीकार करो (or: Yes accept, सामान उपलब्ध है)'
                        : 'Order ni accept chey / Yes accept / In stock'}"
                  </p>
                </div>
              )}

              {activeVoiceOrder.status === 'shop_accepted' && (
                <div>
                  <div className="font-extrabold text-slate-900 mb-1 flex items-center gap-1.5">
                    <span className="text-emerald-700 text-sm">🗣️</span>
                    <span>
                      {voiceLang === 'te-IN'
                        ? 'ఆర్డర్ యాక్సెప్ట్ అయ్యింది! ప్యాకింగ్ మొదలుపెట్టాక ఇలా చెప్పండి:'
                        : voiceLang === 'hi-IN'
                          ? 'ऑर्डर स्वीकार हो गया! पैकिंग शुरू करने पर ऐसे बोलें:'
                          : 'Order accepted! When you begin packing, say:'}
                    </span>
                  </div>
                  <p className="text-emerald-950 font-bold text-sm bg-emerald-50/70 p-2 rounded-lg border border-emerald-200">
                    "{voiceLang === 'te-IN'
                      ? 'ప్యాకింగ్ చేస్తున్నాను (or: Packing the order, pack chestunna)'
                      : voiceLang === 'hi-IN'
                        ? 'सामान पैक कर रहा हूँ (or: Packing the order)'
                        : 'Packing the order / pack chestunna'}"
                  </p>
                </div>
              )}

              {activeVoiceOrder.status === 'preparing' && (
                <div>
                  <div className="font-extrabold text-slate-900 mb-1 flex items-center gap-1.5">
                    <span className="text-emerald-700 text-sm">🗣️</span>
                    <span>
                      {voiceLang === 'te-IN'
                        ? 'ప్యాకింగ్ పూర్తయ్యాక ఇలా చెప్పండి:'
                        : voiceLang === 'hi-IN'
                          ? 'पैकिंग पूरी होने पर ऐसे बोलें:'
                          : 'When packed, say:'}
                    </span>
                  </div>
                  <p className="text-emerald-950 font-bold text-sm bg-emerald-50/70 p-2 rounded-lg border border-emerald-200">
                    "{voiceLang === 'te-IN'
                      ? 'ఆర్డర్ రెడీగా ఉంది (or: Order ready, ready undi, packed)'
                      : voiceLang === 'hi-IN'
                        ? 'सामान पैक हो गया है (or: Order ready, ready hai)'
                        : 'Order ready / Pack ayipoyindi / Ready for partner'}"
                  </p>
                </div>
              )}

              {(activeVoiceOrder.status === 'ready' || activeVoiceOrder.status === 'waiting_for_partner') && (
                <div>
                  <div className="font-extrabold text-slate-900 mb-1 flex items-center gap-1.5">
                    <span className="text-emerald-700 text-sm">🗣️</span>
                    <span>
                      {voiceLang === 'te-IN'
                        ? 'డెలివరీ బాయ్ లేదా కస్టమర్‌కు ఇచ్చాక ఇలా చెప్పండి:'
                        : voiceLang === 'hi-IN'
                          ? 'डिलीवरी पार्टनर या ग्राहक को देने के बाद बोलें:'
                          : 'When handed over to delivery partner or customer, say:'}
                    </span>
                  </div>
                  <p className="text-emerald-950 font-bold text-sm bg-emerald-50/70 p-2 rounded-lg border border-emerald-200">
                    "{voiceLang === 'te-IN'
                      ? 'కస్టమర్ కి ఇచ్చేశాను / డెలివరీ బాయ్ వచ్చాడు, ఆర్డర్ పంపించేశాను'
                      : voiceLang === 'hi-IN'
                        ? 'ग्राहक को दे दिया / डिलीवरी पार्टनर आ गया, सामान भेज दिया है'
                        : 'Handed over to customer / Handed over to delivery partner'}"
                  </p>
                </div>
              )}
            </div>

            {/* Interim live voice transcript indicator */}
            {interimTranscript && (
              <div className="p-2.5 bg-emerald-100/90 rounded-xl border border-emerald-300 text-xs text-emerald-950 font-bold flex items-center gap-2 animate-fadeIn">
                <span className="w-2 h-2 rounded-full bg-emerald-600 animate-ping"></span>
                <span>Recognized: "{interimTranscript}"</span>
              </div>
            )}

            {/* Tap button fallbacks for convenience across all 4 stages */}
            <div className="flex items-center gap-2 pt-1 flex-wrap">
              <span className="text-[11px] font-bold text-slate-400">Or Tap:</span>
              {activeVoiceOrder.status === 'request_sent' && (
                <button
                  onClick={() => handleManualAction('accept')}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1 transition shadow-sm"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{voiceLang === 'te-IN' ? 'ఆర్డర్ యాక్సెప్ట్ (Accept)' : 'Accept Order (In Stock)'}</span>
                </button>
              )}
              {activeVoiceOrder.status === 'shop_accepted' && (
                <button
                  onClick={() => handleManualAction('packing')}
                  className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center gap-1 transition shadow-sm"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{voiceLang === 'te-IN' ? '5 నిమిషాలు ప్యాకింగ్ (5 mins Packing)' : '5 Minutes for Packing'}</span>
                </button>
              )}
              {activeVoiceOrder.status === 'preparing' && (
                <button
                  onClick={() => handleManualAction('packed')}
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1 transition shadow-sm"
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>{voiceLang === 'te-IN' ? 'డెలివరీ పార్టనర్ కోసం సిద్ధం (Waiting)' : 'Waiting for Delivery Partner'}</span>
                </button>
              )}
              {(activeVoiceOrder.status === 'ready' || activeVoiceOrder.status === 'waiting_for_partner') && (
                <>
                  <button
                    onClick={() => handleManualAction('sent')}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1 transition shadow-sm"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>{voiceLang === 'te-IN' ? 'డెలివరీకి పంపించాను (Partner)' : 'Handed to Delivery Partner'}</span>
                  </button>
                  <button
                    onClick={() => handleManualAction('customer')}
                    className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1 transition shadow-sm"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{voiceLang === 'te-IN' ? 'కస్టమర్ కి ఇచ్చేశాను' : 'Handed Over to Customer'}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Shopkeeper Voice Enrollment & Security Modal */}
      <VoiceEnrollmentModal
        isOpen={isEnrollmentOpen}
        onClose={() => setIsEnrollmentOpen(false)}
        shopId={shop.id}
        shopkeeperName={shop.ownerName}
        onProfileUpdated={(updated) => setVoiceProfile(updated)}
      />
    </>
  );
};
