import React, { useEffect, useRef, useState } from 'react';
import { Cpu, Loader2, Shield, Sparkles, Users, X, Zap } from 'lucide-react';
import { MAX_CUSTOM_ENTRY_FEE, PRESET_ENTRY_FEES, sanitizeEntryFee } from '../game/constants.ts';
import { pickRandomQuickMatchOpponent } from '../game/quickMatchAi.ts';
import type { GameVariant, OnlineParticipantMeta } from '../game/types.ts';
import { safeFetchJson } from '../services/apiFallback.ts';
import { audioEngine } from '../services/audio.ts';
import { PlayerAvatar } from './PlayerAvatar.tsx';

interface QuickMatchModalProps {
  playerCoins: number;
  onStartQuickMatch: (cfg: {
    variant: GameVariant;
    entryFee: number;
    opponent: OnlineParticipantMeta;
  }) => void;
  onOpenPrivateRoom?: () => void;
  onClose: () => void;
}

export const QuickMatchModal: React.FC<QuickMatchModalProps> = ({
  playerCoins,
  onStartQuickMatch,
  onOpenPrivateRoom,
  onClose,
}) => {
  const [variant, setVariant] = useState<GameVariant>('8ball');
  const [entryFee, setEntryFee] = useState(0);
  const [customStakeInput, setCustomStakeInput] = useState('');
  const [phase, setPhase] = useState<'setup' | 'searching' | 'matched'>('setup');
  const [matchedOpponent, setMatchedOpponent] = useState<OnlineParticipantMeta | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [openRoomsCount, setOpenRoomsCount] = useState<number>(0);

  const searchTimerRef = useRef<number | null>(null);
  const launchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    void safeFetchJson<{ ok?: boolean; openRoomsCount?: number }>('/api/health').then((res) => {
      if (res.ok && res.data) {
        setOpenRoomsCount(Number(res.data.openRoomsCount || 0));
      }
    });
    return () => {
      if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
      if (launchTimerRef.current) window.clearTimeout(launchTimerRef.current);
    };
  }, []);

  const maxAllowed = Math.min(MAX_CUSTOM_ENTRY_FEE, Math.max(0, playerCoins));
  const resolvedFee = sanitizeEntryFee(entryFee, MAX_CUSTOM_ENTRY_FEE);

  const handleFindOpponent = () => {
    audioEngine.playClick();
    setLocalError(null);
    if (resolvedFee > playerCoins) {
      setLocalError('Insufficient coins for this stake.');
      return;
    }

    setPhase('searching');
    searchTimerRef.current = window.setTimeout(() => {
      const challenger = pickRandomQuickMatchOpponent();
      setMatchedOpponent(challenger);
      setPhase('matched');
      audioEngine.playNotification();

      launchTimerRef.current = window.setTimeout(() => {
        onStartQuickMatch({
          variant,
          entryFee: resolvedFee,
          opponent: challenger,
        });
      }, 750);
    }, 1050);
  };

  const handleCancel = () => {
    audioEngine.playClick();
    if (searchTimerRef.current) window.clearTimeout(searchTimerRef.current);
    if (launchTimerRef.current) window.clearTimeout(launchTimerRef.current);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick Match"
        className="w-full max-w-md glass-panel rounded-3xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h2 className="font-display text-xl font-bold text-yellow-300">Quick Match · Pro Challenger</h2>
            <p className="text-[11px] text-sky-200/90">
              Random pairing against elite Pro AI Grandmasters
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Matchmaking"
            onClick={handleCancel}
            className="p-2 rounded-xl neu-surface text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {localError && (
          <div className="p-3 rounded-xl bg-red-950/80 border border-red-500/50 text-xs text-red-200">
            {localError}
          </div>
        )}

        {phase === 'setup' && (
          <div className="space-y-4">
            {/* Variant Selector */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-300">Select Billiard Mode</span>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  data-testid="quickmatch-variant-8ball"
                  onClick={() => {
                    audioEngine.playClick();
                    setVariant('8ball');
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                    variant === '8ball' ? 'neu-btn-gold' : 'neu-inset text-slate-300 hover:text-white'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-zinc-950 text-white text-[10px] flex items-center justify-center border border-white/40">
                    8
                  </span>
                  <span>8 Ball</span>
                </button>
                <button
                  type="button"
                  data-testid="quickmatch-variant-9ball"
                  onClick={() => {
                    audioEngine.playClick();
                    setVariant('9ball');
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                    variant === '9ball' ? 'neu-btn-gold' : 'neu-inset text-slate-300 hover:text-white'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-yellow-400 text-slate-950 text-[10px] flex items-center justify-center font-extrabold">
                    9
                  </span>
                  <span>9 Ball</span>
                </button>
              </div>
            </div>

            {/* Entry Stake Selector */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-300">Table Entry Stake (Winner takes 2x)</span>
                <span className="font-mono-tabular text-amber-300 font-bold">
                  {resolvedFee === 0 ? 'FREE' : `${resolvedFee.toLocaleString()} Coins`}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {PRESET_ENTRY_FEES.map((fee) => (
                  <button
                    key={fee}
                    type="button"
                    disabled={playerCoins < fee}
                    onClick={() => {
                      audioEngine.playClick();
                      setEntryFee(fee);
                      setCustomStakeInput(fee === 0 ? '' : String(fee));
                    }}
                    className={`py-2 rounded-xl text-xs font-mono-tabular font-bold transition-all disabled:opacity-40 ${
                      resolvedFee === fee
                        ? 'neu-btn-gold'
                        : 'neu-inset text-slate-200 hover:border-amber-500/40'
                    }`}
                  >
                    {fee === 0 ? 'FREE' : fee >= 1000 ? `${fee / 1000}K` : `${fee}`}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={maxAllowed}
                  step={100}
                  value={customStakeInput}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setCustomStakeInput(raw);
                    if (raw.trim() === '') {
                      setEntryFee(0);
                    } else {
                      setEntryFee(sanitizeEntryFee(Number(raw), maxAllowed));
                    }
                  }}
                  placeholder={`Custom stake (0 to ${maxAllowed.toLocaleString()})`}
                  className="flex-1 px-3 py-2 rounded-xl neu-inset text-xs font-mono-tabular text-amber-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  disabled={playerCoins < 100}
                  onClick={() => {
                    const allIn = Math.min(MAX_CUSTOM_ENTRY_FEE, playerCoins);
                    setEntryFee(allIn);
                    setCustomStakeInput(String(allIn));
                  }}
                  className="px-3 py-2 rounded-xl neu-surface text-[11px] font-bold text-amber-300 disabled:opacity-40"
                >
                  MAX
                </button>
              </div>
            </div>

            <div className="p-3 rounded-xl neu-inset text-xs text-slate-300 leading-relaxed flex items-center gap-2.5">
              <Cpu className="w-4 h-4 text-amber-300 shrink-0" />
              <span>
                Quick Match pairs you randomly against a Pro Tour AI Master (Elo 1920 to 2340) with live coin &amp; Elo stakes.
              </span>
            </div>

            <button
              type="button"
              data-testid="quickmatch-find-btn"
              onClick={handleFindOpponent}
              className="w-full py-3 rounded-2xl neu-btn-emerald font-bold text-sm flex items-center justify-center gap-2"
            >
              <Zap className="w-4 h-4" />
              <span>Find Opponent</span>
            </button>

            {onOpenPrivateRoom && (
              <button
                type="button"
                onClick={() => {
                  audioEngine.playClick();
                  onClose();
                  onOpenPrivateRoom();
                }}
                className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-amber-200 flex items-center justify-center gap-2"
              >
                <Users className="w-3.5 h-3.5" />
                <span>
                  Browse Open Mabar Tables
                  {openRoomsCount > 0 ? ` (${openRoomsCount})` : ''}
                </span>
              </button>
            )}
          </div>
        )}

        {phase === 'searching' && (
          <div className="py-6 text-center space-y-4">
            <Loader2 className="w-11 h-11 text-amber-400 animate-spin mx-auto" />
            <div className="space-y-1">
              <div className="text-base font-bold text-white">Matching Random Pro Opponent...</div>
              <div className="text-xs text-slate-400 font-mono-tabular">
                {variant === '9ball' ? '9 Ball' : '8 Ball'} · Stake{' '}
                {resolvedFee === 0 ? 'FREE' : `${resolvedFee.toLocaleString()} Coins`}
              </div>
            </div>
            <button
              type="button"
              onClick={handleCancel}
              className="w-full py-2.5 rounded-xl neu-surface text-slate-200 font-semibold text-sm"
            >
              Cancel Search
            </button>
          </div>
        )}

        {phase === 'matched' && matchedOpponent && (
          <div
            data-testid="quickmatch-matched-card"
            className="py-4 text-center space-y-3"
          >
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-700/85 border border-sky-300/60 text-white text-[11px] font-bold">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>OPPONENT LOCKED IN</span>
            </div>
            <div className="neu-surface rounded-2xl p-4 flex flex-col items-center gap-2">
              <PlayerAvatar
                avatarId={matchedOpponent.avatar}
                frameId={matchedOpponent.frame}
                username={matchedOpponent.username}
                size="lg"
                online
              />
              <div className="text-base font-bold text-white">{matchedOpponent.username}</div>
              <div className="flex items-center gap-2 text-xs font-mono-tabular text-amber-300">
                <Shield className="w-3.5 h-3.5" />
                <span>Elo {matchedOpponent.rating} · Lv.{matchedOpponent.level}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (launchTimerRef.current) window.clearTimeout(launchTimerRef.current);
                onStartQuickMatch({
                  variant,
                  entryFee: resolvedFee,
                  opponent: matchedOpponent,
                });
              }}
              className="w-full py-3 rounded-2xl neu-btn-gold font-bold text-sm"
            >
              Entering Arena...
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
