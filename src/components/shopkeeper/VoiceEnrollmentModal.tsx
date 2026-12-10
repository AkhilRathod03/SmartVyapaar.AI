import React, { useState, useEffect } from 'react';
import {
  Mic,
  ShieldCheck,
  ShieldAlert,
  X,
  CheckCircle2,
  Lock,
  Radio,
  Volume2,
  Trash2,
  Sliders,
  Loader2,
  AudioWaveform,
} from 'lucide-react';
import { voiceBiometrics } from '../../services/voiceBiometricsService';
import { ShopkeeperVoiceProfile } from '../../types';

interface VoiceEnrollmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  shopId: string;
  shopkeeperName: string;
  onProfileUpdated?: (profile: ShopkeeperVoiceProfile | null) => void;
}

const ENROLLMENT_PROMPTS = [
  'IMPULX AI, order accepted, items are in stock',
  'Start preparing order, packing for 5 minutes',
  'Order ready for handover to delivery partner',
];

export const VoiceEnrollmentModal: React.FC<VoiceEnrollmentModalProps> = ({
  isOpen,
  onClose,
  shopId,
  shopkeeperName,
  onProfileUpdated,
}) => {
  const [profile, setProfile] = useState<ShopkeeperVoiceProfile | null>(() =>
    voiceBiometrics.getProfile(shopId)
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

  useEffect(() => {
    if (isOpen) {
      const latest = voiceBiometrics.getProfile(shopId);
      setProfile(latest);
      if (latest) {
        setSecurityPin(latest.securityPin);
        setStrictMode(latest.strictMode);
      }
      setStatusBanner(null);
    }
  }, [isOpen, shopId]);

  if (!isOpen) return null;

  const handleRecordStep = async () => {
    setIsRecordingSample(true);
    setStatusBanner('Listening & extracting vocal pitch + 6-band formant profile with active noise cancellation...');
    const sample = await voiceBiometrics.captureEnrollmentSample(shopId, 2200);
    setIsRecordingSample(false);

    const nextSamples = [...capturedSamples, sample];
    setCapturedSamples(nextSamples);

    if (nextSamples.length >= ENROLLMENT_PROMPTS.length) {
      const enrolled = voiceBiometrics.enrollShopkeeper({
        shopId,
        shopkeeperName,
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
          ? `Voiceprint enrolled! Pitch ${enrolled.pitchHz} Hz (±${enrolled.pitchToleranceHz} Hz) verified via microphone DSP.`
          : `Baseline shopkeeper voiceprint enrolled! Connect microphone anytime for live acoustic matching.`
      );
      onProfileUpdated?.(enrolled);
    } else {
      setStepIndex(nextSamples.length);
      setStatusBanner(
        `Sample ${nextSamples.length}/3 captured (${sample.pitchHz} Hz). Please record phrase ${
          nextSamples.length + 1
        }.`
      );
    }
  };

  const handleSaveSecuritySettings = () => {
    if (!profile) return;
    const cleanPin = securityPin.replace(/\D/g, '').slice(0, 6) || '1234';
    setSecurityPin(cleanPin);
    const updated = voiceBiometrics.updateSecuritySettings(shopId, {
      strictMode,
      securityPin: cleanPin,
    });
    if (updated) {
      setProfile(updated);
      onProfileUpdated?.(updated);
      setStatusBanner('Voice security PIN & strict speaker lock updated!');
    }
  };

  const handleClearVoiceprint = () => {
    voiceBiometrics.clearProfile(shopId);
    setProfile(null);
    setCapturedSamples([]);
    setStepIndex(0);
    onProfileUpdated?.(null);
    setStatusBanner('Voiceprint removed. You can re-enroll anytime.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-400">
              <AudioWaveform className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-black text-base sm:text-lg tracking-tight">
                Shopkeeper Voice Identification & Security
              </h3>
              <p className="text-xs text-slate-300">
                Registered Speaker: <span className="font-bold text-emerald-300">{shopkeeperName}</span>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
            aria-label="Close voice enrollment"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5 overflow-y-auto">
          {statusBanner && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{statusBanner}</span>
            </div>
          )}

          {/* Enrolled Voiceprint Status Card */}
          {profile ? (
            <div className="p-4 rounded-2xl bg-slate-900 text-white space-y-3 border border-emerald-500/30">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-400" />
                  <span className="text-sm font-black text-white">
                    Voiceprint Active & Verified
                  </span>
                </div>
                <button
                  onClick={handleClearVoiceprint}
                  className="text-[11px] font-bold text-rose-300 hover:text-rose-200 flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-950/60 border border-rose-500/30 transition"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Reset Voiceprint</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="bg-slate-800/80 rounded-xl p-2.5 border border-slate-700">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">
                    Fundamental Pitch
                  </span>
                  <span className="text-base font-black text-emerald-400">
                    {profile.pitchHz} Hz
                  </span>
                  <span className="text-[10px] text-slate-400 block">
                    ±{profile.pitchToleranceHz} Hz
                  </span>
                </div>
                <div className="bg-slate-800/80 rounded-xl p-2.5 border border-slate-700">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">
                    Vocal Brightness
                  </span>
                  <span className="text-base font-black text-cyan-400">
                    {profile.spectralCentroidHz} Hz
                  </span>
                  <span className="text-[10px] text-slate-400 block">Spectral Centroid</span>
                </div>
                <div className="bg-slate-800/80 rounded-xl p-2.5 border border-slate-700">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">
                    Noise Floor
                  </span>
                  <span className="text-base font-black text-amber-400">
                    {Math.round(profile.ambientNoiseFloor * 1000)} mV
                  </span>
                  <span className="text-[10px] text-slate-400 block">
                    {profile.isHardwareSampled ? 'Mic Calibrated' : 'Baseline'}
                  </span>
                </div>
              </div>

              {/* 6-Band Formant Resonance Signature */}
              <div>
                <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 block mb-1.5">
                  6-Band Vocal Tract Formant Signature (85Hz – 4000Hz)
                </span>
                <div className="grid grid-cols-6 gap-1.5 items-end h-12 bg-slate-950/60 p-2 rounded-xl border border-slate-800">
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
          ) : (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900">
                <p className="font-black">Shopkeeper Voice Not Enrolled Yet</p>
                <p className="mt-0.5 leading-relaxed">
                  Enroll 3 short phrases below so IMPULX AI learns your exact pitch and vocal formant signature and ignores nearby customer chatter in a busy shop.
                </p>
              </div>
            </div>
          )}

          {/* 3-Step Voice Enrollment Wizard */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                <Mic className="w-4 h-4 text-emerald-600" />
                <span>
                  {profile ? 'Re-Enroll Shopkeeper Voice (3 Phrases)' : 'Guided Voice Enrollment (3 Phrases)'}
                </span>
              </h4>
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
                  Speak aloud into mic:
                </span>
                <p className="text-sm font-black text-slate-900 mt-0.5">
                  "{ENROLLMENT_PROMPTS[stepIndex]}"
                </p>
              </div>

              <button
                type="button"
                disabled={isRecordingSample}
                onClick={handleRecordStep}
                className={`px-4 py-2.5 rounded-xl font-black text-xs flex items-center gap-2 transition shrink-0 shadow-sm ${
                  isRecordingSample
                    ? 'bg-rose-600 text-white animate-pulse'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                {isRecordingSample ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Recording (2.2s)...</span>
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

          {/* Security PIN & Strict Busy-Shop Protection */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <h4 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-600" />
              <span>Speaker Authentication & Sensitive Action Security</span>
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white border border-slate-200 cursor-pointer">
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
                    Blocks order actions when customer/bystander voices are detected.
                  </span>
                </div>
              </label>

              <div className="p-3 rounded-xl bg-white border border-slate-200">
                <label className="text-[11px] font-bold text-slate-600 block mb-1">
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
                  {profile && (
                    <button
                      type="button"
                      onClick={handleSaveSecuritySettings}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 transition"
                    >
                      Save
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>
                Active DSP noise filter: 100Hz high-pass + 3.8kHz vocal bandpass + dynamics compressor.
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-semibold">
            <Volume2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>Voice recognition never triggers sensitive actions without secondary verification.</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
