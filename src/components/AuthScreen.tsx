import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Lock, Mail, User as UserIcon, ArrowRight, AlertCircle, Coins } from 'lucide-react';
import {
  loginWithEmail,
  loginWithGoogle,
  registerWithEmail,
  resetPassword,
  syncFirebaseUserProfile,
} from '../services/firebase.ts';
import { createLocalGuestProfile, safeFetchJson, saveStoredGuestSession } from '../services/apiFallback.ts';
import { audioEngine } from '../services/audio.ts';
import type { UserProfile } from '../game/types.ts';

interface AuthScreenProps {
  onAuthenticated: (token: string, profile: UserProfile, isFirebase: boolean) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [guestName, setGuestName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleGoogle = async () => {
    audioEngine.unlock();
    audioEngine.playClick();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const user = await loginWithGoogle();
      const token = await user.getIdToken();
      const profile = await syncFirebaseUserProfile(user);
      onAuthenticated(token, profile, true);
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (raw.includes('popup-closed')) {
        setError('Jendela login Google ditutup sebelum selesai.');
      } else if (raw.includes('popup-blocked')) {
        setError('Pop-up login Google diblokir browser. Izinkan pop-up untuk melanjutkan.');
      } else if (raw.includes('unauthorized-domain')) {
        setError(
          'Domain ini belum ditambahkan ke Authorized Domains di Firebase Authentication. Tambahkan domain situs Anda di Firebase Console atau gunakan Guest Login.',
        );
      } else if (raw.includes('Missing or insufficient permissions')) {
        setError('Izin Firestore ditolak. Pastikan Anda masuk dengan akun Google yang aktif.');
      } else {
        setError(raw);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    audioEngine.unlock();
    audioEngine.playClick();
    setError(null);
    setInfo(null);

    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'forgot') {
        await resetPassword(email.trim());
        setInfo('Password reset link sent to your email.');
        setMode('login');
      } else if (mode === 'register') {
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          setLoading(false);
          return;
        }
        const user = await registerWithEmail(email.trim(), password);
        const token = await user.getIdToken();
        const profile = await syncFirebaseUserProfile(user, username.trim() || undefined);
        onAuthenticated(token, profile, true);
      } else {
        const user = await loginWithEmail(email.trim(), password);
        const token = await user.getIdToken();
        const profile = await syncFirebaseUserProfile(user);
        onAuthenticated(token, profile, true);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.includes('operation-not-allowed') || msg.includes('admin-restricted-operation')) {
        setError(
          'Email/Password sign-in is not enabled in Firebase Console. Use Google Sign-In or Guest Login right now.',
        );
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGuest = async () => {
    audioEngine.unlock();
    audioEngine.playClick();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await safeFetchJson<{ token: string; profile: UserProfile }>('/api/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: guestName.trim() || undefined }),
      });
      if (res.ok && res.data?.profile) {
        saveStoredGuestSession(res.data.token, res.data.profile);
        onAuthenticated(res.data.token, res.data.profile, false);
        return;
      }
      if (!res.isBackendAvailable) {
        const localProfile = createLocalGuestProfile(guestName.trim() || undefined);
        onAuthenticated('', localProfile, false);
        return;
      }
      throw new Error('Could not create guest session.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Guest login failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#06130d] text-slate-100 relative flex items-center justify-center p-4 sm:p-8 overflow-y-auto">
      <div
        className="fixed inset-0 bg-cover bg-center opacity-55"
        style={{ backgroundImage: 'url(/src/assets/images/zenn_vip_lounge_1795674901401.jpg)' }}
      />
      <div
        className="fixed inset-0"
        style={{
          background:
            'linear-gradient(115deg, rgba(4, 15, 10, 0.94) 0%, rgba(6, 20, 14, 0.78) 55%, rgba(4, 13, 9, 0.88) 100%)',
        }}
      />

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
      >
        {/* Left: Brand Identity */}
        <div className="lg:col-span-6 space-y-5 text-left">
          <div className="inline-flex items-center gap-3.5">
            <svg viewBox="0 0 64 64" className="w-14 h-14 shrink-0 drop-shadow-xl" aria-hidden="true">
              <circle cx="32" cy="32" r="29" fill="#064e3b" stroke="#f59e0b" strokeWidth="2.5" />
              <circle cx="32" cy="32" r="20" fill="#09090b" />
              <circle cx="32" cy="32" r="8.5" fill="#f8fafc" />
              <text x="32" y="35.5" textAnchor="middle" fill="#09090b" fontSize="11" fontWeight="800">
                8
              </text>
            </svg>
            <div>
              <h1 className="font-display text-3xl sm:text-5xl font-extrabold bg-gradient-to-b from-amber-200 via-amber-400 to-amber-500 bg-clip-text text-transparent tracking-wide">
                ZENN BILLIARD
              </h1>
              <p className="text-xs sm:text-sm uppercase tracking-[0.2em] text-emerald-300/90 font-semibold mt-0.5">
                VIP 8-Ball &amp; 9-Ball Arena
              </p>
            </div>
          </div>

          <p className="text-slate-200/90 text-sm sm:text-base max-w-md leading-relaxed">
            Masuk ke meja turnamen kelas dunia. Mainkan 8-Ball &amp; 9-Ball 1v1 atau 2v2 secara langsung
            lewat room code, quick match online, atau tantang Pro AI dengan kontrol stik super presisi.
          </p>

          <div className="flex items-center gap-2.5 text-sm font-semibold text-amber-300">
            <Coins className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Bonus Akun Baru: 15,000 Coins Gratis</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-emerald-200/85 font-medium">
            <span>Mabar Room Link</span>
            <span aria-hidden="true">·</span>
            <span>2v2 Squad</span>
            <span aria-hidden="true">·</span>
            <span>Pro Computer AI</span>
            <span aria-hidden="true">·</span>
            <span>Custom Cues</span>
          </div>
        </div>

        {/* Right: Sign-In & Guest Access Card */}
        <div className="lg:col-span-6 glass-panel rounded-3xl p-6 sm:p-7 space-y-5">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <h2 className="font-display text-xl font-bold text-amber-200">
              {mode === 'login' ? 'Member Sign In' : mode === 'register' ? 'Create Account (+15K Coins)' : 'Reset Password'}
            </h2>
            <div className="flex items-center gap-1 neu-inset p-1 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  mode === 'login' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  mode === 'register' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Register
              </button>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-950/75 border border-red-500/40 text-xs text-red-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div className="p-3 rounded-xl bg-emerald-950/75 border border-emerald-500/40 text-xs text-emerald-200">
              {info}
            </div>
          )}

          {/* Primary Google Sign-In */}
          <button
            type="button"
            disabled={loading}
            onClick={handleGoogle}
            data-testid="google-login-btn"
            className="w-full py-2.5 px-4 rounded-xl bg-white text-slate-900 font-bold text-sm flex items-center justify-center gap-2.5 hover:bg-slate-100 transition-colors disabled:opacity-60 shadow-lg"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          <div className="flex items-center gap-3 text-xs text-slate-400">
            <div className="flex-1 h-px bg-white/10" />
            <span>or email</span>
            <div className="flex-1 h-px bg-white/10" />
          </div>

          {/* Email Form */}
          <form onSubmit={handleEmailSubmit} className="space-y-3">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-username" className="block text-xs font-medium text-slate-300 mb-1">
                  Username
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Zenn_Pro"
                    maxLength={24}
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#07150f] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300 mb-1">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="player@zennbilliard.com"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#07150f] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300 mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#07150f] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between text-xs">
              {mode === 'login' ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot');
                    setError(null);
                  }}
                  className="text-amber-300 hover:underline"
                >
                  Forgot Password?
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className="text-amber-300 hover:underline"
                >
                  Back to Login
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl neu-btn-emerald font-bold text-sm disabled:opacity-60"
            >
              {mode === 'login' ? 'Sign In' : mode === 'register' ? 'Create Account' : 'Send Reset Link'}
            </button>
          </form>

          {/* Instant Guest Access */}
          <div className="pt-3 border-t border-white/10 space-y-2.5">
            <div className="flex items-center gap-2">
              <input
                type="text"
                aria-label="Guest nickname"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Optional guest nickname"
                maxLength={20}
                className="flex-1 px-3 py-2 rounded-xl neu-inset text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                disabled={loading}
                onClick={handleGuest}
                data-testid="guest-login-btn"
                data-start="true"
                className="px-4 py-2 rounded-xl neu-btn-gold font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <span>Guest Login</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
