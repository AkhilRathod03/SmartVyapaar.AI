import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  MessageSquare,
  X,
  Send,
  PhoneCall,
  Store,
  Clock,
  ArrowRight,
  ShieldCheck,
  HelpCircle,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  ShoppingBag,
  Sparkles,
  CheckCircle2,
  FileText,
  Compass,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { aiService } from '../../services/aiService';
import { storage } from '../../services/storageService';
import { pdfService } from '../../services/pdfService';
import { useLanguage } from '../../context/LanguageContext';

interface Message {
  id: string;
  sender: 'bot' | 'user';
  text: string;
  time: string;
  suggestedActions?: { label: string; action: string; data?: any }[];
  stagedOrder?: any;
}

export const AIReceptionistWidget: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [interimSpeech, setInterimSpeech] = useState('');
  const [isSoundMuted, setIsSoundMuted] = useState(false);
  const [stagedOrder, setStagedOrder] = useState<any>(null);
  const { t, language } = useLanguage();

  const primaryShop = storage.getShopById('shop-1') || storage.getShops()[0];

  const recognitionRef = useRef<any>(null);
  const isRecognitionRunningRef = useRef<boolean>(false);
  const isSpeakingRef = useRef<boolean>(false);
  const isVoiceActiveRef = useRef<boolean>(false);
  const silenceTimerRef = useRef<any>(null);
  const transcriptRef = useRef<string>('');
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const getGreeting = () => {
    if (language === 'te') {
      return `నమస్కారం! నేను మీ 24/7 AI అసిస్టెంట్. మీరు నేరుగా వాయిస్ ద్వారా మాట్లాడి సరుకులు ఆర్డర్ చేయవచ్చు, లేదా ఏదైనా ప్రశ్న అడగవచ్చు. క్రింద ఉన్న మైక్ బటన్ నొక్కండి లేదా టైప్ చేయండి! 🎙️`;
    }
    if (language === 'hi') {
      return `नमस्ते! मैं आपका 24/7 AI असिस्टेंट हूँ। आप सीधे बोलकर किराने का सामान ऑर्डर कर सकते हैं, या दुकान की जानकारी ले सकते हैं। माइक दबाएं या लिखें! 🎙️`;
    }
    return `Hello! I'm your 24/7 AI Voice Assistant. Speak directly to place grocery orders hands-free, track deliveries, or ask anything! 🎙️`;
  };

  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'msg-init',
      sender: 'bot',
      text: getGreeting(),
      time: 'Just now',
      suggestedActions: [
        { label: language === 'te' ? '🎙️ 2 ప్యాకెట్ల పాలు, 1 బ్రెడ్ ఆర్డర్' : language === 'hi' ? '🎙️ 2 पैकेट दूध, 1 ब्रेड ऑर्डर' : '🎙️ Order 2 milk, 1 bread', action: 'ask', data: '2 packets milk, 1 bread kavali' },
        { label: language === 'te' ? '📦 నా ఆర్డర్ ఎక్కడుంది?' : language === 'hi' ? '📦 मेरा ऑर्डर कहाँ है?' : "📦 Where is my order?", action: 'ask', data: "What's my order status?" },
        { label: language === 'te' ? '📄 నా ఖాతా స్టేట్‌మెంట్ PDF' : language === 'hi' ? '📄 खाता स्टेटमेंट PDF' : '📄 My Khata PDF', action: 'get_khata_pdf' },
        { label: language === 'te' ? '📞 దుకాణదారుడితో మాట్లాడండి' : language === 'hi' ? '📞 दुकानदार को कॉल' : '📞 Call Store Owner', action: 'talk_shopkeeper' },
      ],
    },
  ]);

  const [showShopkeeperModal, setShowShopkeeperModal] = useState(false);

  useEffect(() => {
    if (isOpen) {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  // TTS Helper for Voice feedback
  const speakAI = useCallback(
    (text: string, onEnd?: () => void, targetLangCode?: string) => {
      if (isSoundMuted || !('speechSynthesis' in window)) {
        onEnd?.();
        return;
      }
      try {
        window.speechSynthesis.cancel();
        if (recognitionRef.current && isRecognitionRunningRef.current) {
          try {
            recognitionRef.current.abort();
          } catch {}
          isRecognitionRunningRef.current = false;
        }

        const utterance = new SpeechSynthesisUtterance(text);
        const lang = targetLangCode || (language === 'te' ? 'te-IN' : language === 'hi' ? 'hi-IN' : 'en-IN');
        utterance.lang = lang;
        utterance.rate = 0.95;

        const voices = window.speechSynthesis.getVoices();
        const preferredVoice = voices.find(
          (v) => v.lang.startsWith(lang.slice(0, 2)) || v.lang.includes('IN')
        );
        if (preferredVoice) utterance.voice = preferredVoice;

        isSpeakingRef.current = true;

        const handleDone = () => {
          isSpeakingRef.current = false;
          onEnd?.();
          if (isVoiceActiveRef.current) {
            setTimeout(() => {
              startListening();
            }, 250);
          }
        };

        utterance.onend = handleDone;
        utterance.onerror = handleDone;
        window.speechSynthesis.speak(utterance);
      } catch {
        isSpeakingRef.current = false;
        onEnd?.();
      }
    },
    [isSoundMuted, language]
  );

  // Speech Recognition management
  const startListening = useCallback(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    try {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {}
      }

      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = language === 'te' ? 'te-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
      recognitionRef.current = recognition;

      recognition.onstart = () => {
        isRecognitionRunningRef.current = true;
        setIsListening(true);
      };

      recognition.onresult = (event: any) => {
        if (isSpeakingRef.current) return;

        let interim = '';
        let final = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            final += event.results[i][0].transcript;
          } else {
            interim += event.results[i][0].transcript;
          }
        }

        const currentText = (final || interim).trim();
        if (currentText) {
          transcriptRef.current = currentText;
          setInterimSpeech(currentText);

          if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
          silenceTimerRef.current = setTimeout(() => {
            if (transcriptRef.current.trim().length > 1) {
              handleProcessCustomerSpeech(transcriptRef.current.trim());
            }
          }, 700);
        }
      };

      recognition.onerror = (e: any) => {
        isRecognitionRunningRef.current = false;
        if (e.error === 'not-allowed') {
          setIsVoiceActive(false);
          isVoiceActiveRef.current = false;
        }
      };

      recognition.onend = () => {
        isRecognitionRunningRef.current = false;
        setIsListening(false);
        if (isVoiceActiveRef.current && !isSpeakingRef.current) {
          setTimeout(() => {
            if (isVoiceActiveRef.current && !isSpeakingRef.current) {
              startListening();
            }
          }, 180);
        }
      };

      recognition.start();
      isRecognitionRunningRef.current = true;
      setIsListening(true);
    } catch {
      isRecognitionRunningRef.current = false;
    }
  }, [language]);

  const stopListening = useCallback(() => {
    isVoiceActiveRef.current = false;
    setIsVoiceActive(false);
    setIsListening(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {}
      recognitionRef.current = null;
    }
  }, []);

  const toggleVoiceMode = () => {
    if (isVoiceActive) {
      stopListening();
    } else {
      isVoiceActiveRef.current = true;
      setIsVoiceActive(true);
      startListening();
    }
  };

  // Process customer voice utterances
  const handleProcessCustomerSpeech = (spokenText: string) => {
    const raw = spokenText.trim();
    if (!raw) return;
    const lower = raw.toLowerCase();

    // 1. Confirm Order Intent
    const isConfirm =
      lower.includes('confirm order') ||
      lower.includes('order pettu') ||
      lower.includes('place order') ||
      lower.includes('place this order') ||
      lower.includes('ha order pettu') ||
      lower.includes('bhej do') ||
      lower.includes('order confirm') ||
      lower.includes('ఖాయం') ||
      lower.includes('ఆర్డర్ పెట్టు') ||
      lower.includes('ऑर्डर लगाओ') ||
      lower.includes('हाँ ऑर्डर लगाओ') ||
      lower === 'yes' ||
      lower === 'confirm' ||
      lower === 'ok' ||
      lower === 'sare' ||
      lower === 'avunu';

    if (isConfirm && stagedOrder) {
      const createdOrder = aiService.finalizeVoiceOrder(
        stagedOrder,
        'Akhil Kumar',
        '+91 98765 43210',
        'Flat 302, Sai Residency, Lingampally'
      );

      setStagedOrder(null);
      setInterimSpeech('');

      const confirmText =
        language === 'te'
          ? `మీ ఆర్డర్ #${createdOrder.orderNumber} విజయవంతంగా నమోదైంది! దుకాణదారుడు సరుకులను ప్యాక్ చేస్తున్నారు. లైవ్ ట్రాకింగ్ పేజీకి వెళ్తున్నాం... 🛵`
          : language === 'hi'
          ? `आपका ऑर्डर #${createdOrder.orderNumber} सफलतापूर्वक दर्ज हो गया है! दुकानदार सामान पैक कर रहा है। लाइव ट्रैकिंग पेज खोल रहे हैं... 🛵`
          : `Order #${createdOrder.orderNumber} placed successfully! The store is preparing your items. Redirecting to live tracking... 🛵`;

      const botMsg: Message = {
        id: `bot-${Date.now()}`,
        sender: 'bot',
        text: confirmText,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        suggestedActions: [
          { label: '🛵 View Order Status', action: 'track_order', data: createdOrder.id },
        ],
      };

      setMessages((prev) => [...prev, { id: `user-${Date.now()}`, sender: 'user', text: raw, time: 'Just now' }, botMsg]);

      speakAI(confirmText, () => {
        navigate(`/order-status/${createdOrder.id}`);
        setIsOpen(false);
      });
      return;
    }

    // 2. Navigation Intent
    const isNav =
      lower.includes('open khata') ||
      lower.includes('my khata') ||
      lower.includes('khata book') ||
      lower.includes('orders') ||
      lower.includes('my orders') ||
      lower.includes('search') ||
      lower.includes('shops') ||
      lower.includes('home');

    if (isNav) {
      setInterimSpeech('');
      let path = '/';
      let navMsg = 'Navigating...';

      if (lower.includes('khata')) {
        path = '/my-khata';
        navMsg = language === 'te' ? 'మీ ఖాతా పేజీకి వెళ్తున్నాం... 📖' : 'Opening your Khata balance... 📖';
      } else if (lower.includes('order')) {
        path = '/orders';
        navMsg = language === 'te' ? 'మీ ఆర్డర్ల పేజీకి వెళ్తున్నాం... 🛍️' : 'Opening your orders history... 🛍️';
      } else if (lower.includes('shop')) {
        path = '/shops';
        navMsg = language === 'te' ? 'దగ్గర్లోని షాపుల జాబితా తెరుస్తున్నాం... 🏪' : 'Showing neighborhood shops... 🏪';
      } else if (lower.includes('search')) {
        path = '/search';
        navMsg = language === 'te' ? 'సరుకుల సెర్చ్ పేజీకి వెళ్తున్నాం... 🔍' : 'Opening search... 🔍';
      }

      speakAI(navMsg, () => {
        navigate(path);
        setIsOpen(false);
      });
      return;
    }

    // 3. Customer Statement PDF Intent
    if (lower.includes('pdf') || lower.includes('statement') || lower.includes('పిడిఎఫ్')) {
      const customers = storage.getCustomers();
      const akhil = customers.find((c) => c.name.toLowerCase().includes('akhil')) || customers[0];
      if (akhil) {
        const txns = storage.getKhata('shop-1', akhil.id);
        pdfService.generateCustomerStatement(akhil, txns, primaryShop);

        const reply =
          language === 'te'
            ? `మీ ఖాతా స్టేట్‌మెంట్ PDF విజయవంతంగా డౌన్‌లోడ్ చేయబడింది (బకాయి ₹${akhil.khataBalance}). 📄`
            : language === 'hi'
            ? `आपका खाता स्टेटमेंट PDF डाउनलोड हो गया है (बाकी ₹${akhil.khataBalance})। 📄`
            : `Downloaded your Khata statement PDF (Balance: ₹${akhil.khataBalance}). 📄`;

        setMessages((prev) => [
          ...prev,
          { id: `user-${Date.now()}`, sender: 'user', text: raw, time: 'Just now' },
          { id: `bot-${Date.now()}`, sender: 'bot', text: reply, time: 'Just now' },
        ]);
        speakAI(reply);
        return;
      }
    }

    // 4. Voice Grocery Order Parsing
    const orderParsed = aiService.parseCustomerVoiceOrder(raw, primaryShop.id);
    if (orderParsed.success && orderParsed.items.length > 0) {
      setStagedOrder({
        shopId: orderParsed.shop.id,
        shopName: orderParsed.shop.name,
        items: orderParsed.items,
        subtotal: orderParsed.subtotal,
        deliveryFee: orderParsed.deliveryFee,
        total: orderParsed.total,
      });

      const userMsg: Message = {
        id: `user-${Date.now()}`,
        sender: 'user',
        text: raw,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      const botMsg: Message = {
        id: `bot-${Date.now()}`,
        sender: 'bot',
        text: orderParsed.spokenReply,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        stagedOrder: {
          shopName: orderParsed.shop.name,
          items: orderParsed.items,
          total: orderParsed.total,
        },
        suggestedActions: [
          { label: language === 'te' ? '✅ ఆర్డర్ కన్ఫర్మ్ చేయండి' : language === 'hi' ? '✅ ऑर्डर कन्फर्म करें' : '✅ Confirm & Place Order', action: 'confirm_voice_order' },
          { label: '❌ Cancel', action: 'cancel_voice_order' },
        ],
      };

      setMessages((prev) => [...prev, userMsg, botMsg]);
      speakAI(orderParsed.ttsAudioText || orderParsed.spokenReply, undefined, orderParsed.targetLangCode);
      return;
    }

    // 5. General AI Q&A Fallback
    handleSend(raw);
  };

  const handleSend = (textToSend?: string) => {
    const query = (textToSend || input).trim();
    if (!query) return;

    const userMsg: Message = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: query,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');

    setTimeout(() => {
      const response = aiService.answerCustomerQuestion(query);
      const botMsg: Message = {
        id: `bot-${Date.now()}`,
        sender: 'bot',
        text: response.answer,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        suggestedActions: response.suggestedActions,
      };
      setMessages((prev) => [...prev, botMsg]);
    }, 350);
  };

  const handleActionClick = (action: { label: string; action: string; data?: any }) => {
    if (action.action === 'ask') {
      handleProcessCustomerSpeech(action.data);
    } else if (action.action === 'view_shop') {
      navigate(`/shop/${action.data}`);
      setIsOpen(false);
    } else if (action.action === 'search') {
      navigate(`/search?q=${encodeURIComponent(action.data || '')}`);
      setIsOpen(false);
    } else if (action.action === 'track_order') {
      navigate(`/order-status/${action.data}`);
      setIsOpen(false);
    } else if (action.action === 'talk_shopkeeper') {
      setShowShopkeeperModal(true);
    } else if (action.action === 'get_khata_pdf') {
      handleProcessCustomerSpeech('download my khata statement pdf');
    } else if (action.action === 'confirm_voice_order') {
      handleProcessCustomerSpeech('confirm order');
    } else if (action.action === 'cancel_voice_order') {
      setStagedOrder(null);
      const cancelReply = language === 'te' ? 'ఆర్డర్ రద్దు చేయబడింది.' : 'Order draft cancelled.';
      setMessages((prev) => [
        ...prev,
        { id: `bot-${Date.now()}`, sender: 'bot', text: cancelReply, time: 'Just now' },
      ]);
    }
  };

  return (
    <>
      {/* Floating 24/7 AI Voice & Support Pill */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 right-6 z-40 bg-slate-900 hover:bg-slate-800 text-white pl-3.5 pr-4 py-2.5 rounded-full shadow-2xl transition-all flex items-center gap-2.5 border-2 border-emerald-500/70 group scale-100 hover:scale-105"
          title="Open 24/7 Live AI Voice Assistant"
        >
          <div className="w-7 h-7 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center font-bold text-xs shadow-md">
            <Mic className="w-4 h-4 text-slate-950 animate-pulse" />
          </div>
          <div className="text-left">
            <span className="font-extrabold text-xs block text-white leading-tight">
              {language === 'te' ? 'వాయిస్ ఆర్డర్ & AI' : language === 'hi' ? 'वॉइस ऑर्डर & AI' : 'Live Voice Order AI'}
            </span>
            <span className="text-[10px] text-emerald-400 font-semibold block leading-tight">
              ● 24/7 Live
            </span>
          </div>
        </button>
      )}

      {/* Expanded Support & Live Voice Drawer */}
      {isOpen && (
        <div className="fixed bottom-5 right-5 z-50 w-full sm:w-[410px] h-[580px] max-h-[88vh] bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-slideUp">
          {/* Header */}
          <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center font-bold">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="font-bold text-sm">
                    {language === 'te' ? '24/7 AI వాయిస్ అసిస్టెంట్' : language === 'hi' ? '24/7 AI वॉइस असिस्टेंट' : '24/7 Live Voice Copilot'}
                  </h3>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                </div>
                <p className="text-[11px] text-slate-300">
                  {primaryShop.name} ({primaryShop.locality})
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setIsSoundMuted(!isSoundMuted)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
                title={isSoundMuted ? 'Unmute voice' : 'Mute voice'}
              >
                {isSoundMuted ? <VolumeX className="w-4 h-4 text-amber-400" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                onClick={() => {
                  stopListening();
                  setIsOpen(false);
                }}
                className="text-slate-400 hover:text-white p-1.5 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* 24/7 Live Voice Order Bar */}
          <div className="p-3 bg-gradient-to-r from-emerald-900 via-slate-900 to-slate-900 text-white border-b border-emerald-800/40 flex items-center justify-between gap-3">
            <button
              onClick={toggleVoiceMode}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold transition shadow-md ${
                isVoiceActive
                  ? 'bg-emerald-500 text-slate-950 animate-pulse'
                  : 'bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/40'
              }`}
            >
              {isVoiceActive ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              <span>
                {isVoiceActive
                  ? language === 'te'
                    ? '● లైవ్ వింటున్నాను...'
                    : language === 'hi'
                    ? '● लाइव सुन रहे हैं...'
                    : '● Live Voice Active'
                  : language === 'te'
                  ? 'వాయిస్ మైక్ ఆన్ చేయండి'
                  : language === 'hi'
                  ? 'वॉइस माइक चालू करें'
                  : 'Start Live Voice Order'}
              </span>
            </button>

            <span className="text-[11px] text-slate-300 font-medium truncate">
              {isVoiceActive ? (interimSpeech ? `"${interimSpeech}"` : 'సరుకుల పేర్లు చెప్పండి...') : 'బోల్కర్ ఆర్డర్ చేయండి'}
            </span>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/70">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl p-3 text-xs sm:text-sm leading-relaxed ${
                    msg.sender === 'user'
                      ? 'bg-emerald-600 text-white rounded-br-none shadow-sm font-semibold'
                      : 'bg-white text-slate-800 rounded-bl-none border border-slate-200 shadow-sm'
                  }`}
                >
                  <p className="whitespace-pre-line font-medium">{msg.text}</p>

                  {/* Staged Order Card Preview */}
                  {msg.stagedOrder && (
                    <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-2 text-slate-800">
                      <div className="font-bold text-slate-900 border-b border-slate-200 pb-1 flex items-center justify-between">
                        <span>📦 {msg.stagedOrder.shopName}</span>
                        <span className="text-emerald-700 font-black">₹{msg.stagedOrder.total}</span>
                      </div>
                      <div className="space-y-1">
                        {msg.stagedOrder.items.map((it: any, i: number) => (
                          <div key={i} className="flex justify-between text-slate-600">
                            <span>{it.quantity} × {it.productName.split('(')[0]}</span>
                            <span className="font-bold text-slate-900">₹{it.totalPrice}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <span className="text-[10px] text-slate-400 mt-1 px-1">{msg.time}</span>

                {/* Suggested Action Buttons if present */}
                {msg.suggestedActions && (
                  <div className="mt-2 flex flex-wrap gap-1.5 max-w-[90%]">
                    {msg.suggestedActions.map((action, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleActionClick(action)}
                        className={`text-xs font-bold px-3 py-1.5 rounded-xl border transition flex items-center gap-1.5 ${
                          action.action === 'confirm_voice_order'
                            ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700 shadow-sm'
                            : action.action === 'talk_shopkeeper'
                            ? 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200'
                            : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100 shadow-sm'
                        }`}
                      >
                        <span>{action.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <div ref={chatBottomRef} />
          </div>

          {/* Quick Direct Call & Khata Bar */}
          <div className="px-3 py-2 bg-amber-50 border-t border-amber-200/80 flex items-center justify-between text-xs">
            <span className="font-bold text-amber-900">
              {primaryShop.name} ({primaryShop.ownerName})
            </span>
            <a
              href={`tel:${primaryShop.phone}`}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1 transition text-[11px]"
            >
              <PhoneCall className="w-3 h-3" />
              <span>Call</span>
            </a>
          </div>

          {/* Input Area */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleProcessCustomerSpeech(input);
              setInput('');
            }}
            className="p-3 bg-white border-t border-slate-200 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={toggleVoiceMode}
              className={`p-2.5 rounded-xl border transition shrink-0 ${
                isVoiceActive
                  ? 'bg-emerald-600 text-white border-emerald-600 animate-pulse'
                  : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
              }`}
              title={isVoiceActive ? 'Stop mic' : 'Enable voice mic'}
            >
              {isVoiceActive ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                language === 'te'
                  ? 'సరుకులు చెప్పండి లేదా టైప్ చేయండి...'
                  : language === 'hi'
                  ? 'सामान बोलें या लिखें...'
                  : 'Speak items or type a message...'
              }
              className="flex-1 bg-slate-100 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />

            <button
              type="submit"
              disabled={!input.trim()}
              className="w-10 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white flex items-center justify-center transition shrink-0 shadow-sm"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Talk to Human Shopkeeper Modal */}
      {showShopkeeperModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 text-center">
            <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto mb-4">
              <PhoneCall className="w-7 h-7" />
            </div>
            <h3 className="font-extrabold text-slate-900 text-lg">
              {language === 'te' ? 'దుకాణ యజమానికి కాల్' : language === 'hi' ? 'दुकानदार से संपर्क' : 'Call Store Owner'}
            </h3>
            <p className="text-xs text-slate-500 mt-1 mb-5">
              {primaryShop.name} ({primaryShop.ownerName})
            </p>

            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 text-left mb-5 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>{language === 'te' ? 'దుకాణదారుడు:' : language === 'hi' ? 'दुकानदार:' : 'Shopkeeper:'}</span>
                <span className="font-bold text-slate-900">{primaryShop.ownerName}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{language === 'te' ? 'ఫోన్ నంబర్:' : language === 'hi' ? 'फोन નંબર:' : 'Phone:'}</span>
                <span className="font-bold text-emerald-700">{primaryShop.phone}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{language === 'te' ? 'పని వేళలు:' : language === 'hi' ? 'समय:' : 'Hours:'}</span>
                <span className="font-medium text-slate-800">{primaryShop.openingHours}</span>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => setShowShopkeeperModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold"
              >
                {language === 'te' ? 'మూసివేయి' : language === 'hi' ? 'बंद करें' : 'Close'}
              </button>
              <a
                href={`tel:${primaryShop.phone}`}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                <span>{language === 'te' ? 'ఇప్పుడే కాల్ చేయండి' : language === 'hi' ? 'कॉल करें' : 'Call Now'}</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
