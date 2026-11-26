import React, { useEffect, useState } from 'react';

interface SplashScreenProps {
  onComplete: (networkOk: boolean) => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [progress, setProgress] = useState(14);
  const [statusText, setStatusText] = useState('Checking network connection...');

  useEffect(() => {
    let cancelled = false;

    const runChecks = async () => {
      setProgress(35);
      setStatusText('Verifying ZENN BILLIARD arena...');

      let ok = navigator.onLine;
      try {
        const res = await fetch('/api/health');
        if (res.ok) ok = true;
      } catch {
        // Offline or server still booting
      }

      if (cancelled) return;
      setProgress(75);
      setStatusText('Preparing table physics...');

      setTimeout(() => {
        if (cancelled) return;
        setProgress(100);
        setStatusText('Ready for break');
        setTimeout(() => {
          if (!cancelled) onComplete(ok);
        }, 240);
      }, 280);
    };

    void runChecks();
    return () => {
      cancelled = true;
    };
  }, [onComplete]);

  return (
    <div className="min-h-screen bg-[#06130d] text-slate-100 flex flex-col items-center justify-center p-6 relative overflow-hidden">
      <div
        className="absolute inset-0 opacity-45 bg-cover bg-center"
        style={{ backgroundImage: 'url(/src/assets/images/zenn_vip_lounge_1795674901401.jpg)' }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, rgba(16, 185, 129, 0.16) 0%, rgba(5, 16, 11, 0.88) 65%, #040c08 100%)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center max-w-md w-full text-center space-y-6">
        {/* Custom ZENN BILLIARD Crest */}
        <div className="animate-subtle-float">
          <svg viewBox="0 0 140 140" className="w-32 h-32 drop-shadow-[0_14px_28px_rgba(0,0,0,0.75)]" aria-hidden="true">
            <defs>
              <radialGradient id="zennBallGrad" cx="35%" cy="30%" r="70%">
                <stop offset="0%" stopColor="#475569" />
                <stop offset="50%" stopColor="#0f172a" />
                <stop offset="100%" stopColor="#020617" />
              </radialGradient>
              <linearGradient id="zennGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="50%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#b45309" />
              </linearGradient>
            </defs>
            {/* Crossed Cues */}
            <line x1="14" y1="126" x2="126" y2="14" stroke="url(#zennGoldGrad)" strokeWidth="6.5" strokeLinecap="round" />
            <line x1="14" y1="14" x2="126" y2="126" stroke="#b45309" strokeWidth="6.5" strokeLinecap="round" />
            {/* Emerald Crest Ring */}
            <circle cx="70" cy="70" r="47" fill="#064e3b" stroke="url(#zennGoldGrad)" strokeWidth="4" />
            <circle cx="70" cy="70" r="41" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
            {/* 8-Ball */}
            <circle cx="70" cy="70" r="34" fill="url(#zennBallGrad)" />
            <circle cx="70" cy="70" r="14.5" fill="#f8fafc" />
            <text
              x="70"
              y="75.5"
              textAnchor="middle"
              fill="#09090b"
              fontSize="18"
              fontWeight="800"
              fontFamily="JetBrains Mono, monospace"
            >
              8
            </text>
          </svg>
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-wider bg-gradient-to-b from-amber-200 via-amber-400 to-amber-600 bg-clip-text text-transparent drop-shadow">
            ZENN BILLIARD
          </h1>
          <p className="text-xs sm:text-sm uppercase tracking-[0.26em] text-emerald-300/90 font-semibold">
            Championship 8-Ball &amp; 9-Ball Club
          </p>
        </div>

        {/* Loading Progress */}
        <div className="w-full space-y-2 pt-2">
          <div className="w-full h-2.5 rounded-full bg-emerald-950/90 border border-amber-400/40 overflow-hidden shadow-inner">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-yellow-300 transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-xs text-slate-300 font-mono-tabular">
            <span>{statusText}</span>
            <span className="text-amber-300 font-bold">{progress}%</span>
          </div>
        </div>
      </div>
    </div>
  );
};
