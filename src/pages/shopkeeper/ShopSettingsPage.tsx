import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Settings,
  Mic,
  ShieldCheck,
  ShieldAlert,
  Lock,
  AudioWaveform,
  Sliders,
  Bell,
  Clock,
  Store,
  CheckCircle2,
  Loader2,
  Radio,
  Trash2,
  ArrowRight,
  Volume2,
} from 'lucide-react';
import { storage } from '../../services/storageService';
import { voiceBiometrics } from '../../services/voiceBiometricsService';
import { ShopkeeperVoiceProfile } from '../../types';
import { Shopkeeper24x7VoiceAssistant } from '../../components/shopkeeper/Shopkeeper24x7VoiceAssistant';
import { useLanguage } from '../../context/LanguageContext';

interface StoreAudioPreferences {
  doorbellChime: boolean;
  customerVoiceNotifications: boolean;
  defaultPrepMinutes: 5 | 10 | 15;
  crowdProtectionLevel: 'strict' | 'balanced';
}

const PREFS_KEY_PREFIX = 'impulx_shop_settings_';

const ENROLLMENT_PROMPTS = [
  'IMPULX AI, order accepted, items are in stock',
  'Start preparing order, packing for 5 minutes',
  'Order ready for handover to delivery partner',
];

export const ShopSettingsPage: React.FC = () => {
  const shop = storage.getShopById('shop-1') || storage.getShops()[0];
  const { language } = useLanguage();

  const [profile, setProfile] = useState<ShopkeeperVoiceProfile | null>(() =>
    voiceBiometrics.getProfile(shop.id)
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [isRecordingSample, setIsRecordingSample] = useState(false);
  const [capturedSamples, setCapturedSamples] = useState<
    Array<{
      pitchHz: number;
      spectralCentroidHz: number;
      bandProfile: number[];
      speechRms: number;
      ambientNoiseFloor: number;
      isHardwareSampled: boolean;
    }>
  >([]);

  const [securityPin, setSecurityPin] = useState(profile?.securityPin || '1234');
  const [strictMode, setStrictMode] = useState(profile?.strictMode ?? true);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [prefs, setPrefs] = useState<StoreAudioPreferences>(() => {
    try {
      const saved = localStorage.getItem(`${PREFS_KEY_PREFIX}${shop.id}`);
      if (saved) return JSON.parse(saved);
    } catch {}
    return {
      doorbellChime: true,
      customerVoiceNotifications: true,
      defaultPrepMinutes: 5,
      crowdProtectionLevel: 'strict',
    };
  });

  useEffect(() => {
    const latest = voiceBiometrics.getProfile(shop.id);
    setProfile(latest);
    if (latest) {
      setSecurityPin(latest.securityPin);
      setStrictMode(latest.strictMode);
    }
  }, [shop.id]);

  const updatePrefs = (updates: Partial<StoreAudioPreferences>) => {
    const next = { ...prefs, ...updates };
    setPrefs(next);
    try {
      localStorage.setItem(`${PREFS_KEY_PREFIX}${shop.id}`, JSON.stringify(next));
    } catch {}
    setStatusBanner('Shopkeeper preferences saved.');
  };

  const handleRecordEnrollmentPhrase = async () => {
    setIsRecordingSample(true);
    setStatusBanner(
      'Listening & analyzing vocal pitch, spectral centroid, and 6-band formant profile with DSP noise cancellation...'
    );
    const sample = await voiceBiometrics.captureEnrollmentSample(shop.id, 2200);
    setIsRecordingSample(false);

    const nextSamples = [...capturedSamples, sample];
    setCapturedSamples(nextSamples);

    if (nextSamples.length >= ENROLLMENT_PROMPTS.length) {
      const enrolled = voiceBiometrics.enrollShopkeeper({
        shopId: shop.id,
        shopkeeperName: shop.ownerName,
        samples: nextSamples,
        enrollmentPhrases: ENROLLMENT_PROMPTS,
        securityPin: securityPin.trim() || '1234',
        strictMode,
      });
      setProfile(enrolled);
      setCapturedSamples([]);
      setStepIndex(0);
      setStatusBanner(
        enrolled.isHardwareSampled
          ? `First-time voice detection complete! Registered ${enrolled.shopkeeperName} (${enrolled.pitchHz} Hz ±${enrolled.pitchToleranceHz} Hz).`
          : `Shopkeeper baseline voiceprint enrolled for ${enrolled.shopkeeperName}. Connect microphone anytime for live acoustic matching.`
      );
    } else {
      setStepIndex(nextSamples.length);
      setStatusBanner(
        `Phrase ${nextSamples.length}/3 recorded (${sample.pitchHz} Hz). Please speak phrase ${
          nextSamples.length + 1
        } next.`
      );
    }
  };

  const handleSaveSecurity = () => {
    const cleanPin = securityPin.replace(/\D/g, '').slice(0, 6) || '1234';
    setSecurityPin(cleanPin);
    if (profile) {
      const updated = voiceBiometrics.updateSecuritySettings(shop.id, {
        strictMode,
        securityPin: cleanPin,
      });
      if (updated) {
        setProfile(updated);
        setStatusBanner('Security PIN and speaker lock rules updated!');
        return;
      }
    }
    setStatusBanner('Security settings noted — complete 3-phrase voice enrollment above to activate.');
  };

  const handleResetVoiceprint = () => {
    voiceBiometrics.clearProfile(shop.id);
    setProfile(null);
    setCapturedSamples([]);
    setStepIndex(0);
    setStatusBanner('Voiceprint cleared. You can run first-time shopkeeper detection again.');
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-slate-900 text-emerald-400 flex items-center justify-center shadow-sm shrink-0">
            <Settings className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900">
              {language === 'te'
                ? 'దుకాణదారుడి సెట్టింగ్స్ & వాయిస్ గుర్తింపు'
                : language === 'hi'
                ? 'दुकानदार सेटिंग्स व वॉइस पहचान'
                : 'Shopkeeper Settings & Voice Detection'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Enroll your shopkeeper voice, run first-time detection, manage busy-shop noise filters, PIN security & store preferences.
            </p>
          </div>
        </div>

        <Link
          to="/shopkeeper/profile"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs transition shrink-0"
        >
          <Store className="w-4 h-4 text-emerald-600" />
          <span>Store Profile & QR</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {statusBanner && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2 animate-fadeIn">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{statusBanner}</span>
        </div>
      )}

      {/* SECTION 1: FIRST-TIME VOICE DETECTION & ENROLLMENT */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center">
              <AudioWaveform className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">
                1. First-Time Shopkeeper Voice Detection & Enrollment
              </h2>
              <p className="text-xs text-slate-500">
                Trains IMPULX AI to recognize <strong>{shop.ownerName}</strong>'s acoustic voiceprint and ignore nearby customer conversations.
              </p>
            </div>
          </div>

          {profile ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-black px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 self-start sm:self-auto">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Voiceprint Enrolled</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-black px-3 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200 self-start sm:self-auto">
              <ShieldAlert className="w-4 h-4 text-amber-600" />
              <span>First-Time Setup Pending</span>
            </span>
          )}
        </div>

        {/* Acoustic Profile Telemetry if Enrolled */}
        {profile && (
          <div className="p-4 rounded-2xl bg-slate-900 text-white space-y-3 border border-emerald-500/30">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <span className="text-sm font-black">
                  Registered Speaker: {profile.shopkeeperName}
                </span>
              </div>
              <button
                type="button"
                onClick={handleResetVoiceprint}
                className="text-[11px] font-bold text-rose-300 hover:text-rose-200 flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-950/60 border border-rose-500/30 transition"
              >
                <Trash2 className="w-3 h-3" />
                <span>Reset Voiceprint</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-center">
              <div className="bg-slate-800/80 rounded-xl p-3 border border-slate-700">
                <span className="text-[10px] text-slate-400 uppercase font-bold block">
                  Fundamental Pitch
                </span>
                <span className="text-lg font-black text-emerald-400">{profile.pitchHz} Hz</span>
                <span className="text-[10px] text-slate-400 block">
                  Tolerance ±{profile.pitchToleranceHz} Hz
                </span>
              </div>
              <div className="bg-slate-800/80 rounded-xl p-3 border border-slate-700">
                <span className="text-[10px] text-slate-400 uppercase font-bold block">
                  Vocal Brightness
                </span>
                <span className="text-lg font-black text-cyan-400">
                  {profile.spectralCentroidHz} Hz
                </span>
                <span className="text-[10px] text-slate-400 block">Spectral Centroid</span>
              </div>
              <div className="bg-slate-800/80 rounded-xl p-3 border border-slate-700">
                <span className="text-[10px] text-slate-400 uppercase font-bold block">
                  Calibrated Noise Floor
                </span>
                <span className="text-lg font-black text-amber-400">
                  {Math.round(profile.ambientNoiseFloor * 1000)} mV
                </span>
                <span className="text-[10px] text-slate-400 block">
                  {profile.isHardwareSampled ? 'Mic Hardware Verified' : 'Baseline Profile'}
                </span>
              </div>
            </div>

            <div>
              <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 block mb-1.5">
                6-Band Vocal Tract Formant Resonance (85Hz – 4000Hz)
              </span>
              <div className="grid grid-cols-6 gap-2 items-end h-12 bg-slate-950/60 p-2 rounded-xl border border-slate-800">
                {profile.bandProfile.map((val, idx) => (
                  <div key={idx} className="flex flex-col items-center h-full justify-end">
                    <div
                      className="w-full rounded-t bg-gradient-to-t from-emerald-600 to-cyan-400 transition-all"
                      style={{ height: `${Math.max(15, Math.min(100, Math.round(val * 260)))}%` }}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 3-Phrase Voice Enrollment Wizard */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
              <Mic className="w-4 h-4 text-emerald-600" />
              <span>
                {profile
                  ? 'Re-Enroll / Update Voiceprint (3 Phrases)'
                  : 'Complete First-Time Voice Enrollment (3 Phrases)'}
              </span>
            </h3>
            <span className="text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full">
              Step {Math.min(3, capturedSamples.length + 1)} of 3
            </span>
          </div>

          <div className="flex gap-1.5">
            {ENROLLMENT_PROMPTS.map((_, idx) => (
              <div
                key={idx}
                className={`h-1.5 flex-1 rounded-full transition-all ${
                  idx < capturedSamples.length
                    ? 'bg-emerald-500'
                    : idx === stepIndex
                    ? 'bg-emerald-300 animate-pulse'
                    : 'bg-slate-200'
                }`}
              />
            ))}
          </div>

          <div className="p-3.5 rounded-xl bg-white border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-bold text-slate-400 uppercase block">
                Speak this phrase clearly into your microphone:
              </span>
              <p className="text-sm font-black text-slate-900 mt-0.5">
                "{ENROLLMENT_PROMPTS[stepIndex]}"
              </p>
            </div>

            <button
              type="button"
              disabled={isRecordingSample}
              onClick={handleRecordEnrollmentPhrase}
              className={`px-4 py-2.5 rounded-xl font-black text-xs flex items-center gap-2 transition shrink-0 shadow-sm ${
                isRecordingSample
                  ? 'bg-rose-600 text-white animate-pulse'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              {isRecordingSample ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Capturing Audio (2.2s)...</span>
                </>
              ) : (
                <>
                  <Radio className="w-4 h-4" />
                  <span>Capture Phrase {stepIndex + 1}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Security PIN & Biometric Lock */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
          <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
            <Lock className="w-4 h-4 text-emerald-600" />
            <span>Voice Authentication & Security PIN Rules</span>
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-white border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={strictMode}
                onChange={(e) => setStrictMode(e.target.checked)}
                className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500"
              />
              <div className="text-xs">
                <span className="font-bold text-slate-900 block">
                  Strict Shopkeeper Biometric Lock
                </span>
                <span className="text-slate-500 text-[11px]">
                  Prevents customer chatter and bystanders from triggering order acceptances or status changes.
                </span>
              </div>
            </label>

            <div className="p-3.5 rounded-xl bg-white border border-slate-200">
              <label className="text-[11px] font-bold text-slate-600 block mb-1.5">
                Secondary Security PIN (Reject / High-Value Completion)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  value={securityPin}
                  onChange={(e) => setSecurityPin(e.target.value)}
                  maxLength={6}
                  placeholder="1234"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-black tracking-widest focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="button"
                  onClick={handleSaveSecurity}
                  className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 transition"
                >
                  Save Rules
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 2: LIVE 24/7 VOICE DETECTOR & BUSY-SHOP CONSOLE */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
              <Radio className="w-5 h-5 text-emerald-600" />
              <span>2. Live Shopkeeper Voice Detector & Busy-Shop Console</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Speak commands naturally, monitor active DSP noise reduction & SNR, or test customer-vs-owner speech filtering below.
            </p>
          </div>
        </div>

        <Shopkeeper24x7VoiceAssistant shopId={shop.id} />
      </div>

      {/* SECTION 3: ADDITIONAL STORE & NOTIFICATION SETTINGS */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
          <Sliders className="w-5 h-5 text-emerald-600" />
          <h2 className="text-base font-black text-slate-900">
            3. Store Audio, Prep Timer & Customer Notification Settings
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <label className="flex items-start justify-between gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
            <div className="flex items-start gap-2.5">
              <Bell className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
              <div>
                <span className="font-bold text-slate-900 block">
                  Incoming Order Doorbell Chime
                </span>
                <span className="text-slate-500 text-[11px]">
                  Play audio chime alert when a new customer order arrives.
                </span>
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefs.doorbellChime}
              onChange={(e) => updatePrefs({ doorbellChime: e.target.checked })}
              className="mt-1 rounded text-emerald-600 focus:ring-emerald-500"
            />
          </label>

          <label className="flex items-start justify-between gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
            <div className="flex items-start gap-2.5">
              <Volume2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
              <div>
                <span className="font-bold text-slate-900 block">
                  Customer Voice & Text Notifications
                </span>
                <span className="text-slate-500 text-[11px]">
                  Automatically send multilingual voice + text alerts to customers on order updates.
                </span>
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefs.customerVoiceNotifications}
              onChange={(e) => updatePrefs({ customerVoiceNotifications: e.target.checked })}
              className="mt-1 rounded text-emerald-600 focus:ring-emerald-500"
            />
          </label>

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-2 mb-2">
              <Clock className="w-4 h-4 text-emerald-600" />
              <span className="font-bold text-slate-900">Default Packing / Preparation Timer</span>
            </div>
            <div className="flex gap-2">
              {([5, 10, 15] as const).map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => updatePrefs({ defaultPrepMinutes: mins })}
                  className={`px-3.5 py-1.5 rounded-xl font-bold transition border ${
                    prefs.defaultPrepMinutes === mins
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {mins} mins
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-2 mb-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span className="font-bold text-slate-900">Busy-Shop Crowd Noise Filtering</span>
            </div>
            <div className="flex gap-2">
              {(['strict', 'balanced'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updatePrefs({ crowdProtectionLevel: mode })}
                  className={`px-3.5 py-1.5 rounded-xl font-bold capitalize transition border ${
                    prefs.crowdProtectionLevel === mode
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {mode === 'strict' ? 'Strict (Ask Confirmation on Overlap)' : 'Balanced'}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
