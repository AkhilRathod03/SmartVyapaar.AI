import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Mic,
  MicOff,
  Pause,
  Play,
  Square,
  Volume2,
  VolumeX,
  CheckCircle2,
  AlertCircle,
  Globe,
} from 'lucide-react';
import {
  executeOrderVoiceCommand,
  normalizeVoiceTranscript,
  OrderVoiceExecutionResult,
} from '../../services/orderVoiceService';
import { voiceBiometrics } from '../../services/voiceBiometricsService';

export type VoiceSessionState = 'listening' | 'paused' | 'stopped';

interface OrdersVoiceControlBarProps {
  shopId: string;
  activeTab: 'new' | 'active' | 'completed';
  focusedOrderId: string | null;
  defaultLang?: 'en' | 'te' | 'hi';
  onTabChange: (tab: 'new' | 'active' | 'completed') => void;
  onOrderUpdated: (result: OrderVoiceExecutionResult) => void;
}

export const OrdersVoiceControlBar: React.FC<OrdersVoiceControlBarProps> = ({
  shopId,
  activeTab,
  focusedOrderId,
  defaultLang = 'en',
  onTabChange,
  onOrderUpdated,
}) => {
  const [sessionState, setSessionState] = useState<VoiceSessionState>('stopped');
  const [isMicOpen, setIsMicOpen] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'te-IN' | 'hi-IN'>(() =>
    defaultLang === 'te' ? 'te-IN' : defaultLang === 'hi' ? 'hi-IN' : 'en-IN'
  );
  const [interimText, setInterimText] = useState('');
  const [lastSpoken, setLastSpoken] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'info' | 'warning';
    text: string;
  } | null>(null);
  const [micUnsupported, setMicUnsupported] = useState(false);

  // Refs to prevent stale closures inside Web Speech API event handlers
  const sessionStateRef = useRef<VoiceSessionState>('stopped');
  const activeTabRef = useRef(activeTab);
  const focusedOrderIdRef = useRef(focusedOrderId);
  const shopIdRef = useRef(shopId);
  const voiceLangRef = useRef(voiceLang);
  const isMutedRef = useRef(isMuted);
  const onTabChangeRef = useRef(onTabChange);
  const onOrderUpdatedRef = useRef(onOrderUpdated);

  activeTabRef.current = activeTab;
  focusedOrderIdRef.current = focusedOrderId;
  shopIdRef.current = shopId;
  voiceLangRef.current = voiceLang;
  isMutedRef.current = isMuted;
  onTabChangeRef.current = onTabChange;
  onOrderUpdatedRef.current = onOrderUpdated;

  const recognitionRef = useRef<any>(null);
  const isRunningRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const externalMicHeldRef = useRef(false);
  const processedIdxRef = useRef(0);
  const interimTimerRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const ttsResumeTimerRef = useRef<number | null>(null);
  const lastExecutedRef = useRef<{ text: string; ts: number }>({ text: '', ts: 0 });

  const clearTimers = useCallback(() => {
    if (interimTimerRef.current !== null) {
      window.clearTimeout(interimTimerRef.current);
      interimTimerRef.current = null;
    }
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (ttsResumeTimerRef.current !== null) {
      window.clearTimeout(ttsResumeTimerRef.current);
      ttsResumeTimerRef.current = null;
    }
  }, []);

  const stopRecognitionEngine = useCallback(() => {
    clearTimers();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onstart = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch {
        // ignore abort errors
      }
      recognitionRef.current = null;
    }
    isRunningRef.current = false;
    setIsMicOpen(false);
    setInterimText('');
  }, [clearTimers]);

  const startRecognitionEngine = useCallback(() => {
    if (
      sessionStateRef.current !== 'listening' ||
      isRunningRef.current ||
      isSpeakingRef.current ||
      externalMicHeldRef.current
    ) {
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setMicUnsupported(true);
      sessionStateRef.current = 'stopped';
      setSessionState('stopped');
      setFeedback({
        type: 'warning',
        text: 'Speech recognition is not supported in this browser.',
      });
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 5;
      recognition.lang = voiceLangRef.current;
      processedIdxRef.current = 0;
      recognitionRef.current = recognition;

      recognition.onstart = () => {
        isRunningRef.current = true;
        processedIdxRef.current = 0;
        setIsMicOpen(true);
      };

      recognition.onresult = (event: any) => {
        if (isSpeakingRef.current || sessionStateRef.current !== 'listening') return;

        let latestInterim = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (!result) continue;

          if (result.isFinal) {
            if (i < processedIdxRef.current) continue;
            processedIdxRef.current = i + 1;

            if (interimTimerRef.current !== null) {
              window.clearTimeout(interimTimerRef.current);
              interimTimerRef.current = null;
            }

            const alts: string[] = [];
            for (let k = 0; k < result.length; k++) {
              const t = (result[k]?.transcript || '').trim();
              if (t) alts.push(t);
            }
            const primary = alts[0] || '';
            setInterimText('');
            if (primary) {
              handleTranscript(primary, alts);
            }
          } else {
            latestInterim += (result[0]?.transcript || '') + ' ';
          }
        }

        const trimmedInterim = latestInterim.trim();
        if (trimmedInterim) {
          setInterimText(trimmedInterim);
          if (interimTimerRef.current !== null) {
            window.clearTimeout(interimTimerRef.current);
          }
          interimTimerRef.current = window.setTimeout(() => {
            if (sessionStateRef.current !== 'listening' || isSpeakingRef.current) return;
            setInterimText('');
            handleTranscript(trimmedInterim, [trimmedInterim]);
          }, 1150);
        }
      };

      recognition.onerror = (e: any) => {
        isRunningRef.current = false;
        setIsMicOpen(false);
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          sessionStateRef.current = 'stopped';
          setSessionState('stopped');
          voiceBiometrics.stopAudioMonitor();
          setFeedback({
            type: 'warning',
            text: 'Microphone access needed. Allow mic permission and click Start Voice Control.',
          });
        } else if (e.error === 'network' || e.error === 'audio-capture') {
          if (sessionStateRef.current === 'listening' && !externalMicHeldRef.current) {
            restartTimerRef.current = window.setTimeout(() => {
              startRecognitionEngine();
            }, 600);
          }
        }
      };

      recognition.onend = () => {
        isRunningRef.current = false;
        setIsMicOpen(false);
        if (
          sessionStateRef.current === 'listening' &&
          !isSpeakingRef.current &&
          !externalMicHeldRef.current
        ) {
          restartTimerRef.current = window.setTimeout(() => {
            startRecognitionEngine();
          }, 150);
        }
      };

      recognition.start();
    } catch {
      isRunningRef.current = false;
      setIsMicOpen(false);
    }
  }, []);

  const speakFeedback = useCallback(
    (text: string) => {
      if (!text || isMutedRef.current || !('speechSynthesis' in window)) {
        return;
      }
      try {
        window.speechSynthesis.cancel();
        if (recognitionRef.current && isRunningRef.current) {
          try {
            recognitionRef.current.abort();
          } catch {
            // ignore
          }
          isRunningRef.current = false;
          setIsMicOpen(false);
        }

        isSpeakingRef.current = true;
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = voiceLangRef.current;
        utterance.rate = 1.02;
        utterance.pitch = 1.0;

        let settled = false;
        const finishSpeaking = () => {
          if (settled) return;
          settled = true;
          isSpeakingRef.current = false;
          if (
            sessionStateRef.current === 'listening' &&
            !externalMicHeldRef.current
          ) {
            ttsResumeTimerRef.current = window.setTimeout(() => {
              startRecognitionEngine();
            }, 220);
          }
        };

        utterance.onend = finishSpeaking;
        utterance.onerror = finishSpeaking;
        window.setTimeout(finishSpeaking, Math.max(2000, text.length * 85));
        window.speechSynthesis.speak(utterance);
      } catch {
        isSpeakingRef.current = false;
      }
    },
    [startRecognitionEngine]
  );

  const handlePause = useCallback(() => {
    sessionStateRef.current = 'paused';
    setSessionState('paused');
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    isSpeakingRef.current = false;
    stopRecognitionEngine();
    voiceBiometrics.stopAudioMonitor();
    setFeedback({
      type: 'info',
      text: 'Voice control paused. Tap Resume whenever you are ready.',
    });
  }, [stopRecognitionEngine]);

  const handleStop = useCallback(() => {
    sessionStateRef.current = 'stopped';
    setSessionState('stopped');
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    isSpeakingRef.current = false;
    stopRecognitionEngine();
    voiceBiometrics.stopAudioMonitor();
    setLastSpoken('');
    setFeedback({
      type: 'info',
      text: 'Voice control session stopped.',
    });
  }, [stopRecognitionEngine]);

  const handleStartOrResume = useCallback(
    async (options?: { silentFail?: boolean }) => {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SpeechRecognition) {
        setMicUnsupported(true);
        sessionStateRef.current = 'stopped';
        setSessionState('stopped');
        return;
      }

      voiceBiometrics.stopAudioMonitor();
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          // Probe microphone permission then release immediately so SpeechRecognition
          // has exclusive hardware mic access on mobile & desktop browsers.
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach((t) => t.stop());
          await new Promise((r) => setTimeout(r, 60));
        } catch {
          if (options?.silentFail) {
            sessionStateRef.current = 'stopped';
            setSessionState('stopped');
            return;
          }
          setFeedback({
            type: 'warning',
            text: 'Microphone permission denied. Please allow mic access in browser settings.',
          });
          sessionStateRef.current = 'stopped';
          setSessionState('stopped');
          return;
        }
      }

      sessionStateRef.current = 'listening';
      setSessionState('listening');
      setFeedback(null);
      startRecognitionEngine();
    },
    [startRecognitionEngine]
  );

  const handleTranscript = (rawText: string, alternatives: string[]) => {
    const normalized = normalizeVoiceTranscript(rawText);
    const now = Date.now();
    if (
      normalized === lastExecutedRef.current.text &&
      now - lastExecutedRef.current.ts < 1800
    ) {
      return;
    }

    const result = executeOrderVoiceCommand({
      spokenText: rawText,
      alternatives,
      shopId: shopIdRef.current,
      activeTab: activeTabRef.current,
      focusedOrderId: focusedOrderIdRef.current,
    });

    setLastSpoken(rawText);

    if (result.controlAction === 'pause') {
      lastExecutedRef.current = { text: normalized, ts: now };
      handlePause();
      return;
    }

    if (result.controlAction === 'stop') {
      lastExecutedRef.current = { text: normalized, ts: now };
      handleStop();
      return;
    }

    if (result.controlAction === 'switch_tab' && result.recommendedTab) {
      lastExecutedRef.current = { text: normalized, ts: now };
      onTabChangeRef.current(result.recommendedTab);
      setFeedback({ type: 'info', text: result.actionSummary });
      speakFeedback(result.spokenConfirmation);
      return;
    }

    if (result.blockedReason) {
      setFeedback({ type: 'warning', text: result.blockedReason });
      return;
    }

    if (result.success && result.order) {
      lastExecutedRef.current = { text: normalized, ts: now };
      setFeedback({
        type: 'success',
        text: result.actionSummary,
      });
      onOrderUpdatedRef.current(result);
      speakFeedback(result.spokenConfirmation);
    } else if (result.intent !== 'unknown') {
      setFeedback({
        type: 'warning',
        text: result.actionSummary,
      });
    }
  };

  // Auto-start voice control session on entering the Orders dashboard
  useEffect(() => {
    const timer = window.setTimeout(() => {
      handleStartOrResume({ silentFail: true });
    }, 300);

    return () => {
      window.clearTimeout(timer);
      sessionStateRef.current = 'stopped';
      stopRecognitionEngine();
      voiceBiometrics.stopAudioMonitor();
      if ('speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [handleStartOrResume, stopRecognitionEngine]);

  // Coordinate cleanly with IMPULX Live Billing widget if opened
  useEffect(() => {
    const handleWidgetMic = (evt: Event) => {
      const active = Boolean((evt as CustomEvent<{ active?: boolean }>).detail?.active);
      externalMicHeldRef.current = active;
      if (active) {
        stopRecognitionEngine();
      } else if (sessionStateRef.current === 'listening') {
        window.setTimeout(() => startRecognitionEngine(), 250);
      }
    };

    window.addEventListener('impulx:widget-mic-state', handleWidgetMic);
    return () => {
      window.removeEventListener('impulx:widget-mic-state', handleWidgetMic);
    };
  }, [startRecognitionEngine, stopRecognitionEngine]);

  const handleLanguageChange = (nextLang: 'en-IN' | 'te-IN' | 'hi-IN') => {
    setVoiceLang(nextLang);
    voiceLangRef.current = nextLang;
    if (sessionStateRef.current === 'listening') {
      stopRecognitionEngine();
      window.setTimeout(() => startRecognitionEngine(), 150);
    }
  };

  return (
    <div className="bg-white px-4 py-3 rounded-2xl border border-slate-200 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
      {/* Left: Live Status, Transcript & Execution Feedback */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
            sessionState === 'listening'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
              : sessionState === 'paused'
              ? 'bg-amber-50 border-amber-200 text-amber-600'
              : 'bg-slate-100 border-slate-200 text-slate-500'
          }`}
        >
          {sessionState === 'listening' ? (
            <Mic className={`w-4 h-4 ${isMicOpen ? 'animate-pulse' : ''}`} />
          ) : (
            <MicOff className="w-4 h-4" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-black text-slate-900">AI Voice Control</span>
            {sessionState === 'listening' && (
              <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-ping" />
                <span>{isMicOpen ? 'Listening Continuously' : 'Active'}</span>
              </span>
            )}
            {sessionState === 'paused' && (
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                Paused
              </span>
            )}
            {sessionState === 'stopped' && (
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                Stopped
              </span>
            )}

            {interimText && (
              <span className="text-[11px] font-bold text-emerald-700 truncate">
                Hearing: "{interimText}"
              </span>
            )}
          </div>

          {/* Feedback / Command Hint */}
          {feedback ? (
            <p
              className={`text-[11px] font-bold mt-0.5 flex items-center gap-1 truncate ${
                feedback.type === 'success'
                  ? 'text-emerald-700'
                  : feedback.type === 'warning'
                  ? 'text-amber-700'
                  : 'text-slate-500'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : feedback.type === 'warning' ? (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              ) : null}
              <span className="truncate">{feedback.text}</span>
              {lastSpoken && feedback.type === 'success' && (
                <span className="text-slate-400 font-medium hidden sm:inline">
                  — "{lastSpoken}"
                </span>
              )}
            </p>
          ) : (
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">
              {micUnsupported
                ? 'Speech recognition is unavailable in this browser.'
                : 'Say: "Accept this order", "Reject this order", "Start packing", "Packing completed", "Waiting for delivery partner", or "Handed over to customer"'}
            </p>
          )}
        </div>
      </div>

      {/* Right: Language, Mute, Pause & Stop Controls */}
      <div className="flex items-center gap-2 flex-wrap shrink-0">
        <div className="relative inline-flex items-center">
          <Globe className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
          <select
            value={voiceLang}
            onChange={(e) => handleLanguageChange(e.target.value as 'en-IN' | 'te-IN' | 'hi-IN')}
            aria-label="Voice recognition language"
            className="appearance-none bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold pl-7 pr-6 py-1.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
          >
            <option value="en-IN">EN</option>
            <option value="te-IN">TE</option>
            <option value="hi-IN">HI</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            const next = !isMuted;
            setIsMuted(next);
            if (next && 'speechSynthesis' in window) {
              try {
                window.speechSynthesis.cancel();
              } catch {
                // ignore
              }
              isSpeakingRef.current = false;
            }
          }}
          className={`p-2 rounded-xl border text-xs font-bold transition ${
            isMuted
              ? 'bg-slate-100 border-slate-200 text-slate-500 hover:bg-slate-200'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
          }`}
          title={isMuted ? 'Unmute voice confirmations' : 'Mute voice confirmations'}
          aria-label={isMuted ? 'Unmute voice confirmations' : 'Mute voice confirmations'}
        >
          {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>

        {sessionState === 'listening' && (
          <>
            <button
              type="button"
              onClick={handlePause}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold transition"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>Pause</span>
            </button>
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-bold transition"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Stop</span>
            </button>
          </>
        )}

        {sessionState === 'paused' && (
          <>
            <button
              type="button"
              onClick={() => handleStartOrResume()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-sm"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Resume</span>
            </button>
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-bold transition"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Stop</span>
            </button>
          </>
        )}

        {sessionState === 'stopped' && (
          <button
            type="button"
            disabled={micUnsupported}
            onClick={() => handleStartOrResume()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold transition shadow-sm"
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Start Voice Control</span>
          </button>
        )}
      </div>
    </div>
  );
};
