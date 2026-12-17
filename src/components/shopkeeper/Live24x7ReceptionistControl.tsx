import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  PhoneCall,
  Power,
  Shield,
  Radio,
  Mic,
  MicOff,
  X,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  ExternalLink,
  Users,
  Lock,
  Send,
  Volume2,
  Plus,
  Trash2,
  Database,
  AlertTriangle,
} from 'lucide-react';
import {
  receptionistBackend,
  ReceptionistBackendStatus,
  ReceptionistCallRecord,
  ReceptionistConfig,
} from '../../services/receptionistBackendService';
import { storage } from '../../services/storageService';
import { executeOrderVoiceCommand } from '../../services/orderVoiceService';

interface Live24x7ReceptionistControlProps {
  shopId: string;
}

export const Live24x7ReceptionistControl: React.FC<Live24x7ReceptionistControlProps> = ({
  shopId,
}) => {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [activePanelTab, setActivePanelTab] = useState<'calls' | 'privacy'>('calls');
  const [config, setConfig] = useState<ReceptionistConfig | null>(null);
  const [backendStatus, setBackendStatus] = useState<ReceptionistBackendStatus | null>(null);
  const [calls, setCalls] = useState<ReceptionistCallRecord[]>([]);
  const [isToggling, setIsToggling] = useState(false);
  const [isSavingPrivacy, setIsSavingPrivacy] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [blockedInput, setBlockedInput] = useState('');
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Concurrent live customer call simulator / web-voice tester (hits real Supabase Edge Function + Postgres)
  const [testCallSid, setTestCallSid] = useState<string | null>(null);
  const [testCallerName, setTestCallerName] = useState('Ramesh Kumar');
  const [testCallerPhone, setTestCallerPhone] = useState('+91 98490 23456');
  const [testCallerInput, setTestCallerInput] = useState('');
  const [isSendingTurn, setIsSendingTurn] = useState(false);
  const [isCallerMicActive, setIsCallerMicActive] = useState(false);

  // Shopkeeper quick voice command inside drawer
  const [isShopkeeperMicOn, setIsShopkeeperMicOn] = useState(false);
  const [shopkeeperVoiceResult, setShopkeeperVoiceResult] = useState<string | null>(null);

  const callerRecognitionRef = useRef<any>(null);
  const shopkeeperRecognitionRef = useRef<any>(null);

  const loadAll = useCallback(async () => {
    try {
      const [{ config: cfg, backendStatus: bs }, callRows, cloudOrders, cloudInv] =
        await Promise.all([
          receptionistBackend.getStatus(shopId),
          receptionistBackend.fetchCalls(shopId),
          receptionistBackend.fetchOrders(shopId),
          receptionistBackend.fetchInventory(shopId),
        ]);
      if (cfg) setConfig(cfg);
      setBackendStatus(bs);
      setCalls(callRows);
      if (cloudOrders.length > 0) {
        storage.syncCloudOrders(cloudOrders);
      }
      if (cloudInv.length > 0) {
        storage.syncCloudInventory(shopId, cloudInv);
      }
    } catch (err) {
      console.warn('Initial 24/7 receptionist backend sync failed:', err);
    }
  }, [shopId]);

  useEffect(() => {
    void loadAll();
    const unsub = receptionistBackend.subscribeRealtime(shopId, {
      onConfigChange: (nextCfg) => setConfig(nextCfg),
      onCallChange: (callRow) => {
        setCalls((prev) => {
          const exists = prev.some((c) => c.call_sid === callRow.call_sid);
          if (exists) {
            return prev.map((c) => (c.call_sid === callRow.call_sid ? callRow : c));
          }
          return [callRow, ...prev].slice(0, 25);
        });
      },
      onOrderUpsert: (order, eventType) => {
        storage.syncCloudOrders([order]);
        if (eventType === 'INSERT') {
          setStatusBanner(
            `New 24/7 AI Order #${order.orderNumber} from ${order.customerName} (₹${order.total})`
          );
          if ('speechSynthesis' in window) {
            try {
              const u = new SpeechSynthesisUtterance(
                `New order ${order.orderNumber} received from ${order.customerName} for ${order.total} rupees.`
              );
              u.lang = 'en-IN';
              window.speechSynthesis.speak(u);
            } catch {}
          }
        }
      },
      onInventoryChange: async () => {
        const inv = await receptionistBackend.fetchInventory(shopId);
        storage.syncCloudInventory(shopId, inv);
      },
    });
    return () => unsub();
  }, [shopId, loadAll]);

  useEffect(() => {
    return () => {
      try {
        callerRecognitionRef.current?.abort();
        shopkeeperRecognitionRef.current?.abort();
      } catch {}
    };
  }, []);

  const isLive = Boolean(config?.is_live);
  const activeCallsCount = calls.filter((c) => c.status === 'in_progress' || c.status === 'ringing').length;

  const handleToggleLive = async () => {
    if (isToggling) return;
    setIsToggling(true);
    try {
      const updated = await receptionistBackend.toggleLive(shopId, !isLive);
      setConfig(updated);
      setStatusBanner(
        updated.is_live
          ? '24/7 AI Receptionist is LIVE — stays active even when website is closed.'
          : '24/7 AI Receptionist set to Offline.'
      );
    } catch (err: any) {
      setStatusBanner(err?.message || 'Failed to update receptionist status.');
    } finally {
      setIsToggling(false);
    }
  };

  const handleUpdatePrivacy = async (
    patch: Partial<Omit<ReceptionistConfig, 'shop_id' | 'is_live'>>
  ) => {
    setIsSavingPrivacy(true);
    try {
      const updated = await receptionistBackend.updatePrivacySettings(shopId, patch);
      setConfig(updated);
    } catch (err: any) {
      setStatusBanner(err?.message || 'Failed to save privacy settings.');
    } finally {
      setIsSavingPrivacy(false);
    }
  };

  const handleStartConcurrentCall = async () => {
    const newSid = `web-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setIsSendingTurn(true);
    try {
      const res = await receptionistBackend.startWebCall({
        shopId,
        callSid: newSid,
        callerName: testCallerName.trim() || 'Customer',
        callerPhone: testCallerPhone.trim() || '+91 98490 23456',
      });
      setTestCallSid(newSid);
      setStatusBanner(res.replyText);
      const refreshed = await receptionistBackend.fetchCalls(shopId);
      setCalls(refreshed);
    } catch (err: any) {
      setStatusBanner(err?.message || 'Could not start call.');
    } finally {
      setIsSendingTurn(false);
    }
  };

  const handleSendCallerTurn = async (textOverride?: string) => {
    const text = (textOverride ?? testCallerInput).trim();
    if (!text || isSendingTurn) return;
    let sid = testCallSid;
    if (!sid) {
      sid = `web-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setTestCallSid(sid);
    }
    setIsSendingTurn(true);
    setTestCallerInput('');
    try {
      const res = await receptionistBackend.sendWebCallTurn({
        shopId,
        callSid: sid,
        callerName: testCallerName.trim() || 'Customer',
        callerPhone: testCallerPhone.trim() || '+91 98490 23456',
        spokenText: text,
      });
      setStatusBanner(res.replyText);
      if ('speechSynthesis' in window && res.replyText) {
        try {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(res.replyText);
          u.lang = config?.greeting_language || 'en-IN';
          window.speechSynthesis.speak(u);
        } catch {}
      }
      if (res.createdOrder) {
        setTestCallSid(null);
        const cloudOrders = await receptionistBackend.fetchOrders(shopId);
        storage.syncCloudOrders(cloudOrders);
      }
      const refreshed = await receptionistBackend.fetchCalls(shopId);
      setCalls(refreshed);
    } catch (err: any) {
      setStatusBanner(err?.message || 'Call turn failed.');
    } finally {
      setIsSendingTurn(false);
    }
  };

  const handleToggleCallerMic = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;
    if (isCallerMicActive) {
      try {
        callerRecognitionRef.current?.abort();
      } catch {}
      setIsCallerMicActive(false);
      return;
    }
    const rec = new SpeechRecognition();
    rec.lang = config?.greeting_language || 'en-IN';
    rec.interimResults = false;
    rec.onstart = () => setIsCallerMicActive(true);
    rec.onresult = (evt: any) => {
      const spoken = evt.results?.[0]?.[0]?.transcript || '';
      if (spoken) void handleSendCallerTurn(spoken);
    };
    rec.onend = () => setIsCallerMicActive(false);
    rec.onerror = () => setIsCallerMicActive(false);
    callerRecognitionRef.current = rec;
    rec.start();
  };

  const handleShopkeeperQuickVoice = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;
    if (isShopkeeperMicOn) {
      try {
        shopkeeperRecognitionRef.current?.abort();
      } catch {}
      setIsShopkeeperMicOn(false);
      return;
    }
    const rec = new SpeechRecognition();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onstart = () => setIsShopkeeperMicOn(true);
    rec.onresult = (evt: any) => {
      const spoken = evt.results?.[0]?.[0]?.transcript || '';
      if (spoken) {
        const res = executeOrderVoiceCommand({
          spokenText: spoken,
          shopId,
          activeTab: 'new',
        });
        setShopkeeperVoiceResult(
          res.success ? `✓ ${res.actionSummary}` : `Heard "${spoken}" — ${res.actionSummary}`
        );
      }
    };
    rec.onend = () => setIsShopkeeperMicOn(false);
    rec.onerror = () => setIsShopkeeperMicOn(false);
    shopkeeperRecognitionRef.current = rec;
    rec.start();
  };

  const formatPhoneForDisplay = (phone: string) => {
    if (!config?.mask_customer_phone) return phone;
    const t = phone.trim();
    if (t.length < 6) return t;
    return `${t.slice(0, 4)}****${t.slice(-3)}`;
  };

  const currentTestCall = calls.find((c) => c.call_sid === testCallSid);

  return (
    <>
      {/* PERMANENTLY VISIBLE 24/7 LIVE AI RECEPTIONIST BAR ON SHOPKEEPER DASHBOARD */}
      <div className="bg-slate-900 text-white px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2.5 sticky top-0 md:static z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setIsDrawerOpen(true)}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl font-black text-xs border transition shadow-sm ${
              isLive
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300 hover:bg-emerald-500/30'
                : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <span className="relative flex h-2.5 w-2.5">
              {isLive && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              )}
              <span
                className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                  isLive ? 'bg-emerald-400' : 'bg-slate-500'
                }`}
              />
            </span>
            <PhoneCall className="w-3.5 h-3.5" />
            <span>24/7 Live AI Receptionist</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-black uppercase ${
                isLive ? 'bg-emerald-500 text-slate-950' : 'bg-slate-700 text-slate-300'
              }`}
            >
              {isLive ? 'LIVE' : 'OFFLINE'}
            </span>
          </button>

          {activeCallsCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[11px] font-black animate-pulse">
              <Users className="w-3 h-3" />
              <span>{activeCallsCount} Active Call(s)</span>
            </span>
          )}

          {statusBanner && (
            <span className="text-[11px] text-slate-300 truncate max-w-md hidden lg:inline">
              {statusBanner}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isToggling}
            onClick={handleToggleLive}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-black text-xs transition shadow-sm ${
              isLive
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{isToggling ? 'Updating...' : isLive ? 'Stop 24/7' : 'Start 24/7'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActivePanelTab('privacy');
              setIsDrawerOpen(true);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition"
            title="24/7 Receptionist Privacy & Call Settings"
          >
            <Shield className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Privacy</span>
          </button>
        </div>
      </div>

      {/* 24/7 LIVE AI RECEPTIONIST CONSOLE MODAL */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-slate-950 text-white border border-emerald-500/40 rounded-3xl max-w-4xl w-full shadow-2xl overflow-hidden my-auto flex flex-col max-h-[92vh]">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-950 via-emerald-950/60 to-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
                    isLive
                      ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  <Radio className={`w-5 h-5 ${isLive ? 'animate-pulse' : ''}`} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-black text-white">
                      24/7 Cloud AI Call Receptionist
                    </h2>
                    <span
                      className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                        isLive
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                          : 'bg-slate-800 text-slate-400 border border-slate-700'
                      }`}
                    >
                      {isLive ? '● LIVE (Runs When Site Closed)' : '○ OFFLINE'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    Answers incoming calls 24/7 via Supabase Edge Functions, Postgres &amp; Gemini AI — even with phone screen off.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isToggling}
                  onClick={handleToggleLive}
                  className={`px-3.5 py-2 rounded-xl font-black text-xs flex items-center gap-1.5 transition ${
                    isLive
                      ? 'bg-rose-600 hover:bg-rose-500 text-white'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  }`}
                >
                  <Power className="w-4 h-4" />
                  <span>{isLive ? 'Stop Receptionist' : 'Start 24/7 Receptionist'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
                  aria-label="Close 24/7 AI Receptionist"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Sub-tabs */}
            <div className="px-4 pt-3 pb-2 bg-slate-900/70 border-b border-slate-800 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setActivePanelTab('calls')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition ${
                    activePanelTab === 'calls'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  Live Calls &amp; Concurrent Queue ({calls.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActivePanelTab('privacy')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition ${
                    activePanelTab === 'privacy'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Privacy &amp; Call Rules</span>
                </button>
              </div>

              <div className="flex items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-emerald-300 font-bold">
                  <Database className="w-3 h-3" />
                  <span>Postgres Realtime</span>
                </span>
                {backendStatus && (
                  <>
                    <span
                      className={`px-2 py-1 rounded-lg border font-bold ${
                        backendStatus.hasGeminiKey
                          ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                          : 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                      }`}
                    >
                      {backendStatus.hasGeminiKey ? 'Gemini AI ✓' : 'Gemini Key Missing'}
                    </span>
                    <span
                      className={`px-2 py-1 rounded-lg border font-bold ${
                        backendStatus.hasTwilioConfig
                          ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                          : 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                      }`}
                    >
                      {backendStatus.hasTwilioConfig
                        ? `Twilio ${backendStatus.twilioPhoneDisplay || '✓'}`
                        : 'Twilio Keys Needed'}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {activePanelTab === 'calls' ? (
                <>
                  {/* Twilio Webhook & Secrets Setup Strip */}
                  {backendStatus && (
                    <div className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-extrabold text-emerald-300">
                          Twilio Incoming Voice Webhook (Always-On Cloud Endpoint):
                        </span>
                        {(!backendStatus.hasGeminiKey || !backendStatus.hasTwilioConfig) && (
                          <a
                            href="https://supabase.com/dashboard/project/xyvbmjaohyhnfsnywrio/settings/functions"
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 hover:underline"
                          >
                            <span>Add Secrets in Supabase Dashboard</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 bg-slate-950 border border-slate-800 px-3 py-2 rounded-xl text-[11px] text-cyan-300 truncate">
                          {backendStatus.webhookUrl}
                        </code>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(backendStatus.webhookUrl);
                              setCopiedWebhook(true);
                              setTimeout(() => setCopiedWebhook(false), 2000);
                            } catch {}
                          }}
                          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-[11px] flex items-center gap-1 shrink-0"
                        >
                          {copiedWebhook ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedWebhook ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                      {(!backendStatus.hasGeminiKey || !backendStatus.hasTwilioConfig) && (
                        <p className="text-[11px] text-amber-200/90 flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                          <span>
                            Set Edge Function secrets <code>GEMINI_API_KEY</code>,{' '}
                            <code>TWILIO_ACCOUNT_SID</code>, <code>TWILIO_AUTH_TOKEN</code>, and{' '}
                            <code>TWILIO_PHONE_NUMBER</code> in Supabase, then point your Twilio Voice number webhook (HTTP POST) to the URL above.
                          </span>
                        </p>
                      )}
                    </div>
                  )}

                  {/* Two-column Grid: Live Call Simulator + Shopkeeper Voice Action */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Left: Live Cloud Call Interface (Hitting Real Edge Function + Postgres) */}
                    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-black uppercase tracking-wider text-emerald-300">
                          Live Customer Call Line (Real Cloud Backend)
                        </h3>
                        {!testCallSid ? (
                          <button
                            type="button"
                            disabled={!isLive || isSendingTurn}
                            onClick={handleStartConcurrentCall}
                            className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black text-[11px]"
                          >
                            Start Call
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (testCallSid) void receptionistBackend.endWebCall({ shopId, callSid: testCallSid });
                              setTestCallSid(null);
                            }}
                            className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px]"
                          >
                            End Call
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={testCallerName}
                          onChange={(e) => setTestCallerName(e.target.value)}
                          placeholder="Caller Name"
                          className="bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-white"
                        />
                        <input
                          type="text"
                          value={testCallerPhone}
                          onChange={(e) => setTestCallerPhone(e.target.value)}
                          placeholder="Caller Phone"
                          className="bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-white"
                        />
                      </div>

                      {currentTestCall && currentTestCall.transcript?.length > 0 && (
                        <div className="max-h-36 overflow-y-auto space-y-1.5 p-2 rounded-xl bg-slate-950 border border-slate-800 text-[11px]">
                          {currentTestCall.transcript.map((t, i) => (
                            <div key={i} className={t.role === 'ai' ? 'text-emerald-300' : 'text-slate-200'}>
                              <strong className="uppercase text-[10px] mr-1">
                                {t.role === 'ai' ? 'AI:' : 'Caller:'}
                              </strong>
                              <span>{t.text}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSendCallerTurn();
                        }}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          disabled={!isLive}
                          value={testCallerInput}
                          onChange={(e) => setTestCallerInput(e.target.value)}
                          placeholder={
                            isLive
                              ? 'Speak or type request (e.g., "4 kg rice, confirm")'
                              : 'Activate Start 24/7 above first...'
                          }
                          className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white disabled:opacity-50"
                        />
                        <button
                          type="button"
                          disabled={!isLive}
                          onClick={handleToggleCallerMic}
                          className={`p-2 rounded-xl border ${
                            isCallerMicActive
                              ? 'bg-rose-600 border-rose-400 text-white animate-pulse'
                              : 'bg-slate-800 border-slate-700 text-emerald-400'
                          } disabled:opacity-40`}
                          title="Speak as customer"
                        >
                          {isCallerMicActive ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                        </button>
                        <button
                          type="submit"
                          disabled={!isLive || !testCallerInput.trim() || isSendingTurn}
                          className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black text-xs"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      </form>
                    </div>

                    {/* Right: Shopkeeper Voice Control for Incoming Orders */}
                    <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3 flex flex-col justify-between">
                      <div className="space-y-2">
                        <h3 className="text-xs font-black uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                          <Volume2 className="w-4 h-4" />
                          <span>Shopkeeper Voice Order Action</span>
                        </h3>
                        <p className="text-[11px] text-slate-400">
                          Accept, reject, or update incoming 24/7 AI orders hands-free while serving walk-in customers. Updates sync to Postgres &amp; notify customers.
                        </p>
                      </div>

                      {shopkeeperVoiceResult && (
                        <div className="p-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200 font-bold">
                          {shopkeeperVoiceResult}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={handleShopkeeperQuickVoice}
                        className={`w-full py-2.5 px-4 rounded-xl font-black text-xs flex items-center justify-center gap-2 transition ${
                          isShopkeeperMicOn
                            ? 'bg-rose-600 text-white animate-pulse'
                            : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                        }`}
                      >
                        <Mic className="w-4 h-4" />
                        <span>
                          {isShopkeeperMicOn
                            ? 'Listening... Say "Accept this order" or "Reject this order"'
                            : 'Speak Order Command (Accept / Reject / Start Packing)'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Concurrent Calls Feed */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
                      Recent &amp; Concurrent Customer Calls ({calls.length})
                    </h3>
                    {calls.length === 0 ? (
                      <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 text-center text-xs text-slate-400">
                        No calls recorded yet. Activate 24/7 mode above and place a call via Twilio or the live line.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {calls.map((c) => (
                          <div
                            key={c.id || c.call_sid}
                            className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800 text-xs space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2">
                                <span className="font-black text-white">{c.caller_name}</span>
                                <span className="text-slate-400 font-semibold">
                                  {formatPhoneForDisplay(c.caller_phone)}
                                </span>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300">
                                  {c.channel === 'twilio_phone' ? '📞 Phone' : '🌐 Web Voice'}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                {c.created_order_id && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                                    ✓ Order Created
                                  </span>
                                )}
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                                    c.status === 'in_progress'
                                      ? 'bg-amber-500/20 text-amber-300'
                                      : c.status === 'completed'
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-rose-500/20 text-rose-300'
                                  }`}
                                >
                                  {c.status.replace(/_/g, ' ')}
                                </span>
                              </div>
                            </div>

                            {Array.isArray(c.parsed_items) && c.parsed_items.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {c.parsed_items.map((it, idx) => (
                                  <span
                                    key={idx}
                                    className="px-2 py-0.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-emerald-300 font-bold"
                                  >
                                    {it.quantity} {it.unit} {it.productName} (₹{it.totalPrice})
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                /* PRIVACY & CALL SETTINGS PANEL */
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                        <Lock className="w-4 h-4" />
                        <span>Call Recording &amp; Data Privacy Controls</span>
                      </h3>
                      {isSavingPrivacy && (
                        <span className="text-[11px] text-emerald-400 font-bold">Saving...</span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {[
                        {
                          key: 'store_call_transcripts' as const,
                          label: 'Store Call Transcripts',
                          desc: 'Save caller conversation logs in Postgres for review.',
                          val: config?.store_call_transcripts ?? true,
                        },
                        {
                          key: 'mask_customer_phone' as const,
                          label: 'Mask Customer Phone Numbers',
                          desc: 'Hide middle digits in dashboard call logs.',
                          val: config?.mask_customer_phone ?? false,
                        },
                        {
                          key: 'allow_after_hours_orders' as const,
                          label: 'Allow After-Hours Orders',
                          desc: 'Accept AI receptionist orders even when shop is marked closed.',
                          val: config?.allow_after_hours_orders ?? true,
                        },
                        {
                          key: 'auto_create_orders' as const,
                          label: 'Auto-Create Confirmed Orders',
                          desc: 'Send confirmed call orders directly to Orders dashboard.',
                          val: config?.auto_create_orders ?? true,
                        },
                        {
                          key: 'notify_sms_on_order' as const,
                          label: 'SMS Alert When Screen Off',
                          desc: 'Send Twilio SMS to shopkeeper phone on new AI orders.',
                          val: config?.notify_sms_on_order ?? true,
                        },
                        {
                          key: 'notify_customer_confirmation' as const,
                          label: 'Customer SMS Confirmations',
                          desc: 'Notify caller via SMS when order is booked or updated.',
                          val: config?.notify_customer_confirmation ?? true,
                        },
                      ].map((item) => (
                        <label
                          key={item.key}
                          className="flex items-start justify-between gap-3 p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer"
                        >
                          <div>
                            <span className="font-bold text-white block">{item.label}</span>
                            <span className="text-[11px] text-slate-400">{item.desc}</span>
                          </div>
                          <input
                            type="checkbox"
                            checked={item.val}
                            onChange={(e) =>
                              void handleUpdatePrivacy({ [item.key]: e.target.checked })
                            }
                            className="mt-1 rounded text-emerald-500 focus:ring-emerald-500"
                          />
                        </label>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                        <label className="text-[11px] font-bold text-slate-300 block mb-1.5">
                          Default Receptionist Greeting Language
                        </label>
                        <select
                          value={config?.greeting_language || 'en-IN'}
                          onChange={(e) =>
                            void handleUpdatePrivacy({
                              greeting_language: e.target.value as 'en-IN' | 'te-IN' | 'hi-IN',
                            })
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white"
                        >
                          <option value="en-IN">English (India)</option>
                          <option value="te-IN">తెలుగు (Telugu)</option>
                          <option value="hi-IN">हिंदी (Hindi)</option>
                        </select>
                      </div>

                      <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                        <label className="text-[11px] font-bold text-slate-300 block mb-1.5">
                          Blocked Caller Numbers
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={blockedInput}
                            onChange={(e) => setBlockedInput(e.target.value)}
                            placeholder="+91 98..."
                            className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const num = blockedInput.trim();
                              if (!num) return;
                              const next = [...(config?.blocked_numbers || []), num];
                              setBlockedInput('');
                              void handleUpdatePrivacy({ blocked_numbers: next });
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-xs flex items-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Block</span>
                          </button>
                        </div>
                        {(config?.blocked_numbers || []).length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {(config?.blocked_numbers || []).map((num) => (
                              <span
                                key={num}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-950/70 border border-rose-500/40 text-rose-200 text-[10px] font-bold"
                              >
                                <span>{num}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleUpdatePrivacy({
                                      blocked_numbers: (config?.blocked_numbers || []).filter(
                                        (n) => n !== num
                                      ),
                                    })
                                  }
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
