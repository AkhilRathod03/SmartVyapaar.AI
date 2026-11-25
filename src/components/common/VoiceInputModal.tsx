import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Mic,
  MicOff,
  X,
  Volume2,
  ArrowRight,
  Globe,
  ChevronDown,
  AlertCircle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

interface VoiceInputModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectVoiceQuery: (query: string) => void;
}

const VOICE_CHANNEL_NAME = 'impulx_voice_coordinator';
const VOICE_OWNER_ID = 'customer_voice_modal';

const VOICE_PRESETS = [
  {
    langBadge: 'తెలుగు (Telugu)',
    text: 'నాకు ఒక ఆయిల్ ప్యాకెట్, రెండు ట్యూబ్ లైట్లు, ఐదు సబ్బులు కావాలి',
    meaning: '1 oil packet, 2 tube lights and 5 soaps',
  },
  {
    langBadge: 'हिंदी (Hindi)',
    text: '1 तेल पैकेट, 2 ट्यूब लाइट और 5 साबुन चाहिए',
    meaning: '1 oil packet, 2 tube lights and 5 soaps',
  },
  {
    langBadge: 'English',
    text: '1 oil packet, 2 tube lights and 5 soaps',
    meaning: 'Multi-product basket discovery',
  },
  {
    langBadge: 'తెలుగు (Provisions)',
    text: 'రెండు ప్యాకెట్ల పాలు, ఒక బ్రెడ్ మరియు టీ పొడి',
    meaning: '2 milk packets, 1 bread and tea powder',
  },
  {
    langBadge: 'हिंदी (Kirana)',
    text: '2 पैकेट दूध, 1 ब्रेड और चाय पत्ती',
    meaning: '2 milk, 1 bread and tea',
  },
];

export const VoiceInputModal: React.FC<VoiceInputModalProps> = ({
  isOpen,
  onClose,
  onSelectVoiceQuery,
}) => {
  const { language } = useLanguage();
  const [isListening, setIsListening] = useState(false);
  const [isInitializing, setIsInitializing] = useState(false);
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [selectedVoiceLang, setSelectedVoiceLang] = useState<'te-IN' | 'hi-IN' | 'en-IN'>(
    language === 'te' ? 'te-IN' : language === 'hi' ? 'hi-IN' : 'en-IN'
  );

  const recognitionRef = useRef<any>(null);
  const sessionIdRef = useRef<number>(0);
  const transcriptRef = useRef<string>('');
  const silenceTimerRef = useRef<any>(null);
  const startTimerRef = useRef<any>(null);
  const wantListeningRef = useRef<boolean>(false);
  const isOpenRef = useRef<boolean>(isOpen);
  const hasCommittedRef = useRef<boolean>(false);
  const noSpeechRetryCountRef = useRef<number>(0);
  const lastStartAtRef = useRef<number>(0);
  const claimedMicRef = useRef<boolean>(false);
  const selectedVoiceLangRef = useRef<'te-IN' | 'hi-IN' | 'en-IN'>(selectedVoiceLang);
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);

  isOpenRef.current = isOpen;
  selectedVoiceLangRef.current = selectedVoiceLang;

  useEffect(() => {
    setSelectedVoiceLang(language === 'te' ? 'te-IN' : language === 'hi' ? 'hi-IN' : 'en-IN');
  }, [language]);

  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        broadcastChannelRef.current = new BroadcastChannel(VOICE_CHANNEL_NAME);
      } catch {}
    }
    return () => {
      try {
        broadcastChannelRef.current?.close();
      } catch {}
      broadcastChannelRef.current = null;
    };
  }, []);

  const broadcastMicClaim = (claim: boolean) => {
    if (claim) {
      claimedMicRef.current = true;
      try {
        broadcastChannelRef.current?.postMessage({ type: 'CLAIM_MIC', owner: VOICE_OWNER_ID });
      } catch {}
    } else if (claimedMicRef.current) {
      claimedMicRef.current = false;
      try {
        broadcastChannelRef.current?.postMessage({ type: 'RELEASE_MIC', owner: VOICE_OWNER_ID });
      } catch {}
    }
  };

  const getLocalizedError = (
    code: 'unsupported' | 'denied' | 'no-device' | 'network' | 'immediate-stop' | 'start-failed' | string
  ): string => {
    if (code === 'unsupported') {
      return language === 'te'
        ? 'ఈ బ్రౌజర్‌లో వాయిస్ సెర్చ్ సపోర్ట్ లేదు. Google Chrome లేదా Edge ఉపయోగించండి.'
        : language === 'hi'
        ? 'इस ब्राउज़र में वॉइस सर्च समर्थित नहीं है। कृपया Google Chrome या Edge का उपयोग करें।'
        : 'Voice input requires Google Chrome or Microsoft Edge.';
    }
    if (code === 'denied') {
      return language === 'te'
        ? 'మైక్రోఫోన్ అనుమతి నిరాకరించబడింది. అడ్రస్ బార్ పక్కన 🔒 ఐకాన్ నొక్కి Microphone ను Allow చేసి మళ్లీ ప్రయత్నించండి.'
        : language === 'hi'
        ? 'माइक्रोफ़ोन की अनुमति बंद है। एड्रेस बार के पास 🔒 आइकन दबाकर Microphone Allow करें और फिर कोशिश करें।'
        : 'Microphone access is blocked. Click the lock/mic icon in your browser address bar, set Microphone to Allow, then click Enable Mic.';
    }
    if (code === 'no-device') {
      return language === 'te'
        ? 'మైక్రోఫోన్ కనెక్ట్ కాలేదు లేదా మరో యాప్ ఉపయోగిస్తోంది. దయచేసి మైక్ తనిఖీ చేయండి.'
        : language === 'hi'
        ? 'माइक्रोफ़ोन नहीं मिला या किसी दूसरे ऐप द्वारा उपयोग में है। कृपया माइक्रोफ़ोन जांचें।'
        : 'No active microphone found or it is busy in another application. Check your mic settings and retry.';
    }
    if (code === 'network') {
      return language === 'te'
        ? 'బ్రౌజర్ వాయిస్ సర్వర్‌కు కనెక్ట్ కాలేకపోయింది (నెట్‌వర్క్ లోపం). ఇంటర్నెట్ తనిఖీ చేయండి లేదా క్రింది నమూనాలను ఎంచుకోండి.'
        : language === 'hi'
        ? 'ब्राउज़र वॉइस सेवा से जुड़ नहीं पा रहा है (नेटवर्क त्रुटि)। इंटरनेट जांचें या नीचे दिए गए विकल्प चुनें।'
        : 'Browser speech service could not be reached (network error). Check your connection or tap a sample query below.';
    }
    if (code === 'immediate-stop' || code === 'start-failed') {
      return language === 'te'
        ? 'మైక్రోఫోన్ ప్రారంభం కాలేదు. మైక్ బటన్ నొక్కి అనుమతి ఇవ్వండి లేదా మరో ట్యాబ్‌లో వాయిస్ ఆపండి.'
        : language === 'hi'
        ? 'माइक्रोफ़ोन चालू नहीं हो सका। Enable बटन दबाएं और जांचें कि ब्राउज़र पर माइक्रोफ़ोन अनुमति है।'
        : 'Microphone could not stay active. Ensure Chrome microphone permission is allowed and tap Enable Mic to retry.';
    }
    return language === 'te'
      ? `వాయిస్ లోపం (${code}). మళ్లీ ప్రయత్నించండి.`
      : language === 'hi'
      ? `वॉइस त्रुटि (${code})। कृपया पुनः प्रयास करें।`
      : `Voice input stopped (${code}). Tap Enable Mic to try again.`;
  };

  const cleanupRecognition = useCallback((abortInstance = true) => {
    sessionIdRef.current += 1;
    if (startTimerRef.current) {
      clearTimeout(startTimerRef.current);
      startTimerRef.current = null;
    }
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try {
        rec.onstart = null;
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        if (abortInstance) {
          rec.abort();
        } else {
          rec.stop();
        }
      } catch {}
    }
  }, []);

  const commitQuery = useCallback(
    (textToCommit?: string) => {
      if (hasCommittedRef.current) return;
      const query = (textToCommit || transcriptRef.current || '').trim();
      if (query) {
        hasCommittedRef.current = true;
        wantListeningRef.current = false;
        cleanupRecognition(false);
        setIsListening(false);
        setIsInitializing(false);
        broadcastMicClaim(false);
        onSelectVoiceQuery(query);
        onClose();
      }
    },
    [cleanupRecognition, onClose, onSelectVoiceQuery]
  );

  const ensureMicrophonePermission = async (): Promise<'ok' | 'denied' | 'no-device'> => {
    try {
      if (navigator.permissions && navigator.permissions.query) {
        const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        if (status.state === 'denied') {
          return 'denied';
        }
        if (status.state === 'granted') {
          return 'ok';
        }
      }
    } catch {
      // Safari / Firefox / some Chromium configs may throw on 'microphone' query
    }

    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        // Release hardware stream immediately so SpeechRecognition can capture it
        stream.getTracks().forEach((track) => track.stop());
        await new Promise((resolve) => setTimeout(resolve, 60));
        return 'ok';
      } catch (err: any) {
        const name = err?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
          return 'denied';
        }
        if (
          name === 'NotFoundError' ||
          name === 'DevicesNotFoundError' ||
          name === 'NotReadableError' ||
          name === 'TrackStartError'
        ) {
          return 'no-device';
        }
      }
    }

    return 'ok';
  };

  const startListening = useCallback(
    async (isAutoRetry = false) => {
      if (!isOpenRef.current) return;

      wantListeningRef.current = true;
      hasCommittedRef.current = false;
      setSpeechError(null);
      setIsInitializing(true);

      if (!isAutoRetry) {
        noSpeechRetryCountRef.current = 0;
        transcriptRef.current = '';
        setLiveTranscript('');
      }

      broadcastMicClaim(true);

      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

      if (!SpeechRecognition) {
        wantListeningRef.current = false;
        setIsInitializing(false);
        setIsListening(false);
        setSpeechError(getLocalizedError('unsupported'));
        return;
      }

      const hadExistingRec = Boolean(recognitionRef.current);
      cleanupRecognition(true);
      const mySessionId = sessionIdRef.current;

      if (hadExistingRec) {
        await new Promise((resolve) => setTimeout(resolve, 120));
      }

      if (sessionIdRef.current !== mySessionId || !isOpenRef.current || !wantListeningRef.current) {
        return;
      }

      const permState = await ensureMicrophonePermission();
      if (sessionIdRef.current !== mySessionId || !isOpenRef.current || !wantListeningRef.current) {
        return;
      }

      if (permState !== 'ok') {
        wantListeningRef.current = false;
        setIsInitializing(false);
        setIsListening(false);
        setSpeechError(getLocalizedError(permState));
        return;
      }

      try {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;
        recognition.lang = selectedVoiceLangRef.current;
        recognitionRef.current = recognition;

        let sessionHadSpeech = false;
        let sessionError: string | null = null;
        lastStartAtRef.current = Date.now();

        recognition.onstart = () => {
          if (sessionIdRef.current !== mySessionId) return;
          setIsInitializing(false);
          setIsListening(true);
          setSpeechError(null);
        };

        recognition.onresult = (event: any) => {
          if (sessionIdRef.current !== mySessionId) return;
          sessionHadSpeech = true;
          noSpeechRetryCountRef.current = 0;

          let finalTranscript = '';
          let interimTranscript = '';

          for (let i = 0; i < event.results.length; ++i) {
            const res = event.results[i];
            if (res.isFinal) {
              finalTranscript += res[0].transcript + ' ';
            } else {
              interimTranscript += res[0].transcript;
            }
          }

          const currentText = (finalTranscript + interimTranscript).trim();
          if (currentText) {
            transcriptRef.current = currentText;
            setLiveTranscript(currentText);

            if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
            silenceTimerRef.current = setTimeout(() => {
              if (
                sessionIdRef.current === mySessionId &&
                transcriptRef.current.trim().length >= 2 &&
                !hasCommittedRef.current
              ) {
                commitQuery(transcriptRef.current.trim());
              }
            }, 1300);
          }
        };

        recognition.onerror = (event: any) => {
          if (sessionIdRef.current !== mySessionId) return;
          const errCode = event?.error || 'unknown';
          sessionError = errCode;
          console.warn('VoiceInputModal SpeechRecognition error:', errCode);

          if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
            wantListeningRef.current = false;
            setIsInitializing(false);
            setIsListening(false);
            setSpeechError(getLocalizedError('denied'));
          } else if (errCode === 'audio-capture') {
            wantListeningRef.current = false;
            setIsInitializing(false);
            setIsListening(false);
            setSpeechError(getLocalizedError('no-device'));
          } else if (errCode === 'network') {
            wantListeningRef.current = false;
            setIsInitializing(false);
            setIsListening(false);
            setSpeechError(getLocalizedError('network'));
          } else if (errCode === 'no-speech') {
            // Keep mic enabled gracefully when user pauses before speaking
          } else if (errCode !== 'aborted') {
            wantListeningRef.current = false;
            setIsInitializing(false);
            setIsListening(false);
            setSpeechError(getLocalizedError(errCode));
          }
        };

        recognition.onend = () => {
          if (sessionIdRef.current !== mySessionId) return;
          recognitionRef.current = null;

          if (!wantListeningRef.current || !isOpenRef.current || hasCommittedRef.current) {
            setIsInitializing(false);
            setIsListening(false);
            return;
          }

          if (sessionHadSpeech && transcriptRef.current.trim().length >= 2) {
            commitQuery(transcriptRef.current.trim());
            return;
          }

          const elapsedMs = Date.now() - lastStartAtRef.current;

          // Keep mic active smoothly if user hasn't spoken yet
          if (sessionError === 'no-speech' || (!sessionError && elapsedMs >= 1500)) {
            if (noSpeechRetryCountRef.current < 8) {
              noSpeechRetryCountRef.current += 1;
              startTimerRef.current = setTimeout(() => {
                if (wantListeningRef.current && isOpenRef.current && sessionIdRef.current === mySessionId) {
                  startListening(true);
                }
              }, 160);
              return;
            }
          }

          // Momentary browser abort (e.g. another tab just yielding mic) -> single clean retry
          if ((sessionError === 'aborted' || !sessionError) && elapsedMs < 1500 && noSpeechRetryCountRef.current < 2) {
            noSpeechRetryCountRef.current += 1;
            startTimerRef.current = setTimeout(() => {
              if (wantListeningRef.current && isOpenRef.current && sessionIdRef.current === mySessionId) {
                startListening(true);
              }
            }, 250);
            return;
          }

          wantListeningRef.current = false;
          setIsInitializing(false);
          setIsListening(false);
          if (!sessionError && elapsedMs < 1500) {
            setSpeechError(getLocalizedError('immediate-stop'));
          }
        };

        recognition.start();
      } catch (err) {
        console.error('Failed to start SpeechRecognition:', err);
        wantListeningRef.current = false;
        setIsInitializing(false);
        setIsListening(false);
        setSpeechError(getLocalizedError('start-failed'));
      }
    },
    [cleanupRecognition, commitQuery, language]
  );

  const stopListening = () => {
    wantListeningRef.current = false;
    cleanupRecognition(false);
    setIsInitializing(false);
    setIsListening(false);
    if (transcriptRef.current.trim().length >= 2) {
      commitQuery(transcriptRef.current.trim());
    }
  };

  const handleCloseModal = () => {
    wantListeningRef.current = false;
    cleanupRecognition(true);
    setIsInitializing(false);
    setIsListening(false);
    setSpeechError(null);
    setLiveTranscript('');
    transcriptRef.current = '';
    broadcastMicClaim(false);
    onClose();
  };

  useEffect(() => {
    if (!isOpen) {
      wantListeningRef.current = false;
      cleanupRecognition(true);
      setIsInitializing(false);
      setIsListening(false);
      setSpeechError(null);
      setLiveTranscript('');
      transcriptRef.current = '';
      broadcastMicClaim(false);
      return;
    }

    hasCommittedRef.current = false;
    setIsInitializing(true);
    setSpeechError(null);
    broadcastMicClaim(true);

    // Slight delay avoids React StrictMode double-mount abort/start collision
    // and allows any background shopkeeper tab to release the mic cleanly.
    startTimerRef.current = setTimeout(() => {
      if (isOpenRef.current) {
        startListening(false);
      }
    }, 100);

    const handlePageHide = () => {
      broadcastMicClaim(false);
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      wantListeningRef.current = false;
      cleanupRecognition(true);
      broadcastMicClaim(false);
    };
  }, [isOpen, selectedVoiceLang]);

  if (!isOpen) return null;

  const handleLangDropdownChange = (newLang: 'te-IN' | 'hi-IN' | 'en-IN') => {
    setSelectedVoiceLang(newLang);
    // Voice language changes in this modal must NOT affect navbar/sidebar language!
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-100 overflow-hidden">
        {/* Header with Language Dropdown */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50 gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
              <Mic className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm">
                {language === 'te' ? 'వాయిస్ ద్వారా వెతకండి' : language === 'hi' ? 'बोलकर सामान खोजें' : 'Speak to Find Items'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {language === 'te' ? 'సరుకుల పేర్లు చెప్పండి, క్షణాల్లో వెతుకుతుంది' : language === 'hi' ? 'सामान बोलें, तुरंत खोजेगा' : 'Voice search with hands-free auto-commit'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Language Dropdown */}
            <div className="relative inline-flex items-center">
              <Globe className="w-3 h-3 text-emerald-600 absolute left-2 pointer-events-none" />
              <select
                value={selectedVoiceLang}
                onChange={(e) => handleLangDropdownChange(e.target.value as any)}
                className="appearance-none bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-bold pl-6 pr-6 py-1 rounded-xl border border-slate-200 hover:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer transition shadow-sm"
                aria-label="Select voice language"
              >
                <option value="te-IN">తెలుగు (TE)</option>
                <option value="hi-IN">हिंदी (HI)</option>
                <option value="en-IN">English (EN)</option>
              </select>
              <ChevronDown className="w-3 h-3 text-slate-400 absolute right-1.5 pointer-events-none" />
            </div>

            <button
              type="button"
              onClick={handleCloseModal}
              className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 flex items-center justify-center shrink-0"
              aria-label="Close voice search"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Big Mic Button / Listening Visualizer */}
        <div className="p-6 text-center border-b border-slate-100 bg-gradient-to-b from-slate-50 to-white">
          <button
            type="button"
            disabled={isInitializing}
            onClick={isListening ? stopListening : () => startListening(false)}
            className={`w-24 h-24 rounded-full mx-auto flex items-center justify-center transition-all ${
              isListening
                ? 'bg-emerald-600 text-white shadow-xl shadow-emerald-500/30 scale-105 animate-pulse'
                : isInitializing
                ? 'bg-emerald-100 text-emerald-700 border-2 border-emerald-400 cursor-wait'
                : 'bg-emerald-50 text-emerald-700 border-2 border-emerald-400 hover:bg-emerald-100 hover:scale-105'
            }`}
            title={isListening ? 'Click to stop' : isInitializing ? 'Enabling microphone...' : 'Click to enable microphone'}
          >
            {isInitializing && !isListening ? (
              <Loader2 className="w-10 h-10 animate-spin" />
            ) : isListening ? (
              <Mic className="w-10 h-10" />
            ) : (
              <MicOff className="w-10 h-10" />
            )}
          </button>

          <h4 className="text-base font-bold text-slate-900 mt-4">
            {isListening
              ? language === 'te'
                ? 'వినబడుతోంది... మాట్లాడండి'
                : language === 'hi'
                ? 'सुन रहे हैं... बोलिए'
                : 'Listening... Speak now'
              : isInitializing
              ? language === 'te'
                ? 'మైక్ ఆన్ అవుతోంది...'
                : language === 'hi'
                ? 'माइक चालू हो रहा है...'
                : 'Enabling microphone...'
              : language === 'te'
              ? 'మైక్ ఆఫ్‌లో ఉంది — ఆన్ చేయడానికి నొక్కండి'
              : language === 'hi'
              ? 'माइक बंद है — चालू करने के लिए क्लिक करें'
              : 'Microphone is off — Tap to Enable Mic'}
          </h4>

          {!isListening && !isInitializing && (
            <button
              type="button"
              onClick={() => startListening(false)}
              className="mt-2.5 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>
                {language === 'te'
                  ? 'మైక్రోఫోన్ ఆన్ చేయండి'
                  : language === 'hi'
                  ? 'माइक चालू करें'
                  : 'Enable Microphone'}
              </span>
            </button>
          )}

          {speechError && (
            <div className="mt-3 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2 text-left">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{speechError}</span>
            </div>
          )}

          {liveTranscript ? (
            <div className="mt-4 p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl animate-fadeIn">
              <p className="text-xs text-emerald-800 font-bold mb-1 flex items-center justify-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
                <span>{language === 'te' ? 'గుర్తించిన మాటలు (ఆటో-సెర్చ్ అవుతుంది):' : language === 'hi' ? 'पहचाना गया:' : 'Recognized:'}</span>
              </p>
              <p className="text-sm font-extrabold text-emerald-950">"{liveTranscript}"</p>
              <button
                type="button"
                onClick={() => commitQuery(liveTranscript)}
                className="mt-3 inline-flex items-center gap-1.5 px-5 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition shadow-sm"
              >
                <span>{language === 'te' ? 'ఇప్పుడే వెతకండి' : language === 'hi' ? 'सामान खोजें' : 'Search Now'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-400 mt-2 max-w-xs mx-auto">
              {language === 'te'
                ? 'ఉదా: "ఒక ఆయిల్ ప్యాకెట్ మరియు రెండు సబ్బులు" అని చెప్పండి.'
                : language === 'hi'
                ? 'उदा: "1 तेल पैकेट और 2 साबुन" बोलें।'
                : 'Say products and quantities naturally (e.g., "1 oil packet and 2 soaps").'}
            </p>
          )}
        </div>

        {/* Clickable Voice Samples */}
        <div className="p-5">
          <span className="text-xs font-bold text-slate-700 block mb-2.5">
            {language === 'te' ? 'నమూనా మాటలను నొక్కండి:' : language === 'hi' ? 'नमूना वाक्य (क्लिक करें):' : 'Tap a sample voice query to test:'}
          </span>

          <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
            {VOICE_PRESETS.map((preset, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => commitQuery(preset.text)}
                className="w-full text-left p-3 rounded-2xl border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/40 transition flex items-center justify-between gap-3 group"
              >
                <div>
                  <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded">
                    {preset.langBadge}
                  </span>
                  <p className="text-xs font-bold text-slate-800 group-hover:text-emerald-900 mt-1">
                    "{preset.text}"
                  </p>
                </div>
                <div className="w-7 h-7 rounded-lg bg-slate-100 group-hover:bg-emerald-600 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                  <Volume2 className="w-3.5 h-3.5" />
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

