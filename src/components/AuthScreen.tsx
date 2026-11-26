import React, { useState } from 'react';
import { AlertCircle, ArrowRightIcon, Lock, MailIcon, UserIcon } from 'lucide-react';
import {
  Badge,
  Button,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  Waitlist04,
} from '@/components/ui/shadcn-studio-waitlist-04.tsx';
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
      const raw = err instanceof Error ? err.message : 'Google sign in failed.';
      if (raw.includes('popup-closed')) {
        setError('Jendela login Google ditutup sebelum selesai.');
      } else if (raw.includes('popup-blocked')) {
        setError('Pop up login Google diblokir oleh browser. Izinkan jendela pop up untuk melanjutkan.');
      } else if (raw.includes('unauthorized-domain')) {
        setError(
          'Domain ini belum terdaftar di Authorized Domains pada Firebase Authentication. Tambahkan domain situs Anda atau gunakan Guest Login.',
        );
      } else if (raw.includes('Missing or insufficient permissions')) {
        setError('Izin Firestore ditolak. Pastikan Anda masuk dengan akun Google yang aktif.');
      } else {
        setError(raw.replace(/[-–—]/g, ' '));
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
        setInfo('Password reset link has been sent to your email.');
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
          'Email and Password sign in is not enabled in Firebase Console. Use Continue with Google or Guest Login right now.',
        );
      } else {
        setError(msg.replace(/[-–—]/g, ' '));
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

  const headerTitle =
    mode === 'register'
      ? 'Create your ZENN BILLIARD account'
      : mode === 'forgot'
        ? 'Reset your club password'
        : 'Step into ZENN BILLIARD Arena';

  const headerDesc =
    mode === 'register'
      ? 'Sign up free to receive 15,000 starter coins, unlock custom cues, and invite friends across devices.'
      : mode === 'forgot'
        ? 'Enter the email linked to your account and we will send a password recovery link.'
        : 'Play live 8 Ball and 9 Ball rooms with friends, join 2v2 squads, or challenge Grandmaster Pro AI.';

  return (
    <Waitlist04
      brandName='ZENN BILLIARD'
      badgeLabel='Bonus Akun Baru: 15,000 Coins Gratis'
      title={headerTitle}
      description={headerDesc}
      note='Instant access to 8 Ball & 9 Ball championship tables. Zero hidden fees.'
      memberCount='25,125'
      followLabel='ZENN Club'
    >
      <div className='w-full rounded-2xl border border-blue-100 bg-blue-50/45 p-4 shadow-inner text-left space-y-3'>
        {/* Mode Switcher */}
        <div className='flex items-center justify-between gap-2 border-b border-blue-100 pb-2.5'>
          <span className='text-sm font-bold text-slate-900'>
            {mode === 'login' ? 'Member Sign In' : mode === 'register' ? 'Sign Up Account' : 'Reset Password'}
          </span>
          <div className='inline-flex items-center rounded-lg bg-blue-100/80 p-1 gap-1'>
            <button
              type='button'
              data-testid='auth-tab-login'
              onClick={() => {
                setMode('login');
                setError(null);
                setInfo(null);
              }}
              className={`px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-blue-900/70 hover:text-blue-900'
              }`}
            >
              Sign In
            </button>
            <button
              type='button'
              data-testid='auth-tab-register'
              onClick={() => {
                setMode('register');
                setError(null);
                setInfo(null);
              }}
              className={`px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'text-blue-900/70 hover:text-blue-900'
              }`}
            >
              Sign Up
            </button>
          </div>
        </div>

        {error && (
          <div
            role='alert'
            className='flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700'
          >
            <AlertCircle className='size-4 shrink-0 mt-0.5 text-red-600' />
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div className='rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs font-medium text-blue-800'>
            {info}
          </div>
        )}

        {/* Continue with Google */}
        <Button
          type='button'
          variant='outline'
          size='lg'
          disabled={loading}
          onClick={handleGoogle}
          data-testid='google-login-btn'
          className='w-full h-10 bg-white hover:bg-blue-50 border-blue-200 text-slate-900 font-bold text-sm justify-center gap-2.5 shadow-xs'
        >
          <svg className='size-4 shrink-0' viewBox='0 0 24 24' aria-hidden='true'>
            <path
              fill='#4285F4'
              d='M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z'
            />
            <path
              fill='#34A853'
              d='M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z'
            />
            <path
              fill='#FBBC05'
              d='M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z'
            />
            <path
              fill='#EA4335'
              d='M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z'
            />
          </svg>
          <span>Continue with Google</span>
        </Button>

        <div className='flex items-center gap-3 text-[11px] font-medium text-slate-500'>
          <div className='flex-1 h-px bg-blue-200/70' />
          <span>or continue with email</span>
          <div className='flex-1 h-px bg-blue-200/70' />
        </div>

        {/* Email Sign In / Sign Up Form */}
        <form onSubmit={handleEmailSubmit} className='space-y-3'>
          {mode === 'register' && (
            <div className='space-y-1'>
              <label htmlFor='auth-username' className='block text-xs font-semibold text-slate-800'>
                Player Nickname
              </label>
              <InputGroup className='bg-white border-blue-200'>
                <InputGroupAddon>
                  <UserIcon className='size-4 text-blue-600' />
                </InputGroupAddon>
                <InputGroupInput
                  id='auth-username'
                  type='text'
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder='ZennPro'
                  maxLength={24}
                />
              </InputGroup>
            </div>
          )}

          <div className='space-y-1'>
            <label htmlFor='auth-email' className='block text-xs font-semibold text-slate-800'>
              Email Address
            </label>
            <InputGroup className='bg-white border-blue-200'>
              <InputGroupAddon>
                <MailIcon className='size-4 text-blue-600' />
              </InputGroupAddon>
              <InputGroupInput
                id='auth-email'
                type='email'
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder='player@zennbilliard.com'
              />
            </InputGroup>
          </div>

          {mode !== 'forgot' && (
            <div className='space-y-1'>
              <div className='flex items-center justify-between'>
                <label htmlFor='auth-password' className='block text-xs font-semibold text-slate-800'>
                  Password
                </label>
                {mode === 'login' && (
                  <button
                    type='button'
                    onClick={() => {
                      setMode('forgot');
                      setError(null);
                      setInfo(null);
                    }}
                    className='text-xs font-semibold text-blue-700 hover:text-red-600 hover:underline cursor-pointer'
                  >
                    Forgot Password?
                  </button>
                )}
              </div>
              <InputGroup className='bg-white border-blue-200'>
                <InputGroupAddon>
                  <Lock className='size-4 text-blue-600' />
                </InputGroupAddon>
                <InputGroupInput
                  id='auth-password'
                  type='password'
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder='Enter your password'
                />
              </InputGroup>
            </div>
          )}

          {mode === 'forgot' && (
            <div className='flex justify-end'>
              <button
                type='button'
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className='text-xs font-semibold text-blue-700 hover:underline cursor-pointer'
              >
                Back to Sign In
              </button>
            </div>
          )}

          <Button
            type='submit'
            size='lg'
            disabled={loading}
            className='w-full h-10 gap-2 text-sm font-extrabold bg-blue-600 hover:bg-blue-700 text-white shadow-md'
          >
            <span>
              {mode === 'login'
                ? 'Sign In'
                : mode === 'register'
                  ? 'Create Account (+15K Coins)'
                  : 'Send Reset Link'}
            </span>
            <ArrowRightIcon className='size-4' />
          </Button>
        </form>

        {/* Instant Guest Access */}
        <div className='pt-3 border-t border-blue-200/70 space-y-2'>
          <div className='flex items-center justify-between'>
            <span className='text-[11px] font-bold text-slate-600'>Quick Practice Access</span>
            <Badge className='bg-red-600 text-white text-[10px] font-bold px-2 py-0.5'>
              Instant Play
            </Badge>
          </div>
          <div className='flex items-center gap-2'>
            <InputGroup className='flex-1 h-9 bg-white border-blue-200'>
              <InputGroupInput
                type='text'
                aria-label='Guest nickname'
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder='Guest nickname'
                maxLength={20}
                className='text-xs'
              />
            </InputGroup>
            <Button
              type='button'
              disabled={loading}
              onClick={handleGuest}
              data-testid='guest-login-btn'
              data-start='true'
              className='h-9 px-3.5 text-xs font-extrabold bg-amber-400 hover:bg-amber-300 text-slate-950 border border-amber-500/70 shrink-0 gap-1.5 shadow-sm'
            >
              <span>Guest Login</span>
              <ArrowRightIcon className='size-3.5' />
            </Button>
          </div>
        </div>
      </div>
    </Waitlist04>
  );
};
