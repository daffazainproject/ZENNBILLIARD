import React, { useState } from 'react';
import {
  Check,
  Crosshair,
  Edit3,
  KeyRound,
  LogOut,
  Music,
  ShieldCheck,
  Smartphone,
  UserCheck,
  Volume2,
  X,
} from 'lucide-react';
import type { UserProfile, UserSettings } from '../game/types.ts';
import { audioEngine, triggerHaptic } from '../services/audio.ts';
import { auth, resetPassword } from '../services/firebase.ts';
import { t } from '../services/i18n.ts';
import { PlayerAvatar } from './PlayerAvatar.tsx';

interface SettingsModalProps {
  profile: UserProfile;
  settings: UserSettings;
  isFirebaseAccount: boolean;
  onUpdateSettings: (next: UserSettings) => void;
  onEditProfile: () => void;
  onLogout: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  profile,
  settings,
  isFirebaseAccount,
  onUpdateSettings,
  onEditProfile,
  onLogout,
  onClose,
}) => {
  const lang = settings.language;
  const [resetStatus, setResetStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [resetError, setResetError] = useState<string | null>(null);

  const firebaseUser = auth.currentUser;
  const userEmail = isFirebaseAccount ? firebaseUser?.email || '' : '';
  const providerId = isFirebaseAccount
    ? firebaseUser?.providerData?.[0]?.providerId || 'firebase'
    : 'guest';
  const accountBadge =
    providerId === 'google.com'
      ? 'Google Cloud Account'
      : isFirebaseAccount
        ? 'Member Email Account'
        : 'Guest Session';

  const toggle = (key: 'musicEnabled' | 'sfxEnabled' | 'vibrationEnabled') => {
    const nextVal = !settings[key];
    audioEngine.unlock();
    if (key === 'sfxEnabled') {
      audioEngine.setSfxEnabled(nextVal);
      if (nextVal) audioEngine.playClick();
    } else {
      audioEngine.playClick();
    }
    if (key === 'vibrationEnabled' && nextVal) {
      triggerHaptic(true, 18);
    }
    onUpdateSettings({ ...settings, [key]: nextVal });
  };

  const handleTestSfx = () => {
    audioEngine.unlock();
    audioEngine.setSfxEnabled(true);
    audioEngine.playCueHit(0.75);
    window.setTimeout(() => audioEngine.playBallCollision(0.85), 110);
    window.setTimeout(() => audioEngine.playCoinCollect(), 240);
  };

  const handleSendPasswordReset = async () => {
    if (!userEmail) return;
    audioEngine.playClick();
    setResetStatus('sending');
    setResetError(null);
    try {
      await resetPassword(userEmail);
      setResetStatus('sent');
    } catch (err: unknown) {
      setResetStatus('error');
      setResetError(err instanceof Error ? err.message : 'Unable to send reset email.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t(lang, 'settings')}
        className="w-full max-w-lg bg-[#0b2117] border border-amber-500/35 rounded-2xl p-5 sm:p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="font-display text-xl font-bold text-amber-300">{t(lang, 'settings')}</h2>
          <button
            type="button"
            aria-label="Close Settings"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Account & Session Control Card */}
        <div className="p-4 rounded-2xl bg-[#07150f] border border-emerald-500/25 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{t(lang, 'accountControls')}</span>
            </span>
            <span className="px-2 py-0.5 rounded-md bg-emerald-950/80 border border-emerald-400/30 text-[10px] font-semibold text-emerald-200 flex items-center gap-1">
              <UserCheck className="w-3 h-3" />
              <span>{accountBadge}</span>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <PlayerAvatar
              avatarId={profile.avatar}
              frameId={profile.frame}
              username={profile.username}
              size="md"
              online
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-white truncate">{profile.username}</div>
              <div className="text-[11px] font-mono-tabular text-slate-400">
                ID: {profile.playerId} · Elo {profile.rating}
              </div>
              {userEmail && (
                <div className="text-[11px] text-slate-300 truncate">{userEmail}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                audioEngine.playClick();
                onEditProfile();
              }}
              data-testid="settings-edit-profile-btn"
              className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 shrink-0"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{t(lang, 'editProfileAvatar')}</span>
            </button>
          </div>

          {isFirebaseAccount && providerId === 'password' && userEmail && (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
              <span className="text-xs text-slate-300">Password &amp; Security</span>
              <button
                type="button"
                disabled={resetStatus === 'sending' || resetStatus === 'sent'}
                onClick={() => void handleSendPasswordReset()}
                className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-amber-200 flex items-center gap-1.5 disabled:opacity-60"
              >
                {resetStatus === 'sent' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{t(lang, 'passwordResetSent')}</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{resetStatus === 'sending' ? 'Sending...' : t(lang, 'sendPasswordReset')}</span>
                  </>
                )}
              </button>
            </div>
          )}
          {resetError && <div className="text-[11px] text-rose-300">{resetError}</div>}
        </div>

        {/* Audio & Haptics */}
        <div className="space-y-2.5">
          {[
            {
              key: 'musicEnabled' as const,
              label: t(lang, 'music'),
              hint: lang === 'id' ? 'Musik lounge jazz halus di menu & meja' : 'Warm lounge jazz groove in menu & table',
              icon: Music,
            },
            {
              key: 'sfxEnabled' as const,
              label: t(lang, 'soundEffects'),
              hint: lang === 'id' ? 'Suara sodokan stik, benturan bola & koin' : 'Crisp cue strike, ball clack & pocket SFX',
              icon: Volume2,
            },
            {
              key: 'vibrationEnabled' as const,
              label: t(lang, 'vibration'),
              hint: lang === 'id' ? 'Getaran umpan balik saat break & bola masuk' : 'Tactile pulse on break shots & pockets',
              icon: Smartphone,
            },
          ].map(({ key, label, hint, icon: Icon }) => {
            const active = settings[key];
            return (
              <div
                key={key}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#07150f] border border-white/10"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 rounded-lg bg-white/5 text-amber-300 shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-100">{label}</div>
                    <div className="text-[11px] text-slate-400 truncate">{hint}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {key === 'sfxEnabled' && (
                    <button
                      type="button"
                      onClick={handleTestSfx}
                      className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[10px] font-bold text-amber-200"
                    >
                      {t(lang, 'testAudio')}
                    </button>
                  )}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={active}
                    aria-label={label}
                    onClick={() => toggle(key)}
                    className={`relative w-12 h-6 rounded-full transition-colors p-0.5 ${
                      active ? 'bg-emerald-500' : 'bg-slate-700'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        active ? 'translate-x-6' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Aiming Guideline Mode & Sensitivity */}
        <div className="space-y-3">
          <div className="p-3 rounded-xl bg-[#07150f] border border-white/10 space-y-2">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-200">
              <Crosshair className="w-4 h-4 text-amber-300" />
              <span>{t(lang, 'aimGuide')}</span>
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { id: 'standard' as const, label: t(lang, 'aimGuideStandard') },
                { id: 'pro' as const, label: t(lang, 'aimGuidePro') },
              ].map((opt) => {
                const selected = (settings.aimGuide || 'pro') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      audioEngine.playClick();
                      onUpdateSettings({ ...settings, aimGuide: opt.id });
                    }}
                    className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                      selected
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#07150f] border border-white/10 space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold text-slate-200">{t(lang, 'controlSensitivity')}</span>
              <span className="font-mono-tabular text-xs font-bold text-amber-300">
                {settings.sensitivity.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.0}
              step={0.1}
              value={settings.sensitivity}
              onChange={(e) => onUpdateSettings({ ...settings, sensitivity: Number(e.target.value) })}
              className="w-full accent-amber-400"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Graphics Quality */}
            <div className="p-3 rounded-xl bg-[#07150f] border border-white/10 space-y-2">
              <span className="block text-xs font-semibold text-slate-300">{t(lang, 'graphicsQuality')}</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(['low', 'medium', 'high'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => {
                      audioEngine.playClick();
                      onUpdateSettings({ ...settings, graphicsQuality: q });
                    }}
                    className={`py-1.5 rounded-lg text-xs font-bold capitalize ${
                      settings.graphicsQuality === q
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            {/* Language */}
            <div className="p-3 rounded-xl bg-[#07150f] border border-white/10 space-y-2">
              <span className="block text-xs font-semibold text-slate-300">{t(lang, 'language')}</span>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'en' as const, label: 'English' },
                  { id: 'id' as const, label: 'Indonesia' },
                ].map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => {
                      audioEngine.playClick();
                      onUpdateSettings({ ...settings, language: l.id });
                    }}
                    className={`py-1.5 rounded-lg text-xs font-bold ${
                      settings.language === l.id
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            audioEngine.playClick();
            onLogout();
          }}
          data-testid="logout-btn"
          className="w-full py-2.5 rounded-xl bg-red-950/75 hover:bg-red-900/85 border border-red-500/45 text-red-100 text-sm font-bold flex items-center justify-center gap-2"
        >
          <LogOut className="w-4 h-4" />
          <span>{t(lang, 'switchLogout')}</span>
        </button>
      </div>
    </div>
  );
};
