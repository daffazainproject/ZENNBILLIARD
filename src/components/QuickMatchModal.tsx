import React, { useEffect, useState } from 'react';
import { Loader2, Users, X, Zap } from 'lucide-react';
import { MAX_CUSTOM_ENTRY_FEE, PRESET_ENTRY_FEES, sanitizeEntryFee } from '../game/constants.ts';
import { safeFetchJson } from '../services/apiFallback.ts';
import { audioEngine } from '../services/audio.ts';
import { wsClient } from '../services/wsClient.ts';

interface QuickMatchModalProps {
  mode: 'quick_match' | 'online_ranked';
  searching: boolean;
  error: string | null;
  playerCoins: number;
  wsStatus?: 'connected' | 'connecting' | 'disconnected';
  onClearError?: () => void;
  onOpenPrivateRoom?: () => void;
  onClose: () => void;
}

export const QuickMatchModal: React.FC<QuickMatchModalProps> = ({
  mode,
  searching,
  error,
  playerCoins,
  wsStatus = 'connected',
  onClearError,
  onOpenPrivateRoom,
  onClose,
}) => {
  const [entryFee, setEntryFee] = useState(0);
  const [customStakeInput, setCustomStakeInput] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [localError, setLocalError] = useState<string | null>(null);
  const [serverStats, setServerStats] = useState<{ onlinePlayers: number; openRoomsCount: number } | null>(null);

  useEffect(() => {
    void safeFetchJson<{ ok?: boolean; onlinePlayers?: number; openRoomsCount?: number }>('/api/health').then((res) => {
      if (res.ok && res.data) {
        setServerStats({
          onlinePlayers: Number(res.data.onlinePlayers || 0),
          openRoomsCount: Number(res.data.openRoomsCount || 0),
        });
      }
    });
  }, []);

  useEffect(() => {
    if (!searching) {
      setElapsed(0);
      return;
    }
    const timer = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [searching]);

  const maxAllowed = Math.min(MAX_CUSTOM_ENTRY_FEE, Math.max(0, playerCoins));
  const resolvedFee = sanitizeEntryFee(entryFee, MAX_CUSTOM_ENTRY_FEE);

  const handleStartSearch = () => {
    audioEngine.playClick();
    onClearError?.();
    setLocalError(null);
    if (resolvedFee > playerCoins) {
      setLocalError('Insufficient coins for this stake.');
      return;
    }
    const sent = wsClient.send({ type: 'queue:join', mode, entryFee: resolvedFee });
    if (!sent) {
      setLocalError(
        'Server WebSocket matchmaking tidak aktif di hosting statis. Gunakan Mabar Online (Private Room) untuk main jarak jauh via Firebase atau VS Pro AI!',
      );
    }
  };

  const handleCancel = () => {
    audioEngine.playClick();
    wsClient.send({ type: 'queue:leave' });
    onClose();
  };

  const activeError = localError || error;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Matchmaking"
        className="w-full max-w-md bg-[#0b2117] border border-amber-500/35 rounded-2xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="font-display text-xl font-bold text-amber-300">
            {mode === 'online_ranked' ? 'Play Online (Ranked)' : 'Quick Match'}
          </h2>
          <button
            type="button"
            aria-label="Close Matchmaking"
            onClick={handleCancel}
            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {activeError && (
          <div className="p-3 rounded-lg bg-red-950/80 border border-red-500/50 text-xs text-red-200">
            {activeError}
          </div>
        )}

        {!searching ? (
          <div className="space-y-4">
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
                      setEntryFee(fee);
                      setCustomStakeInput(fee === 0 ? '' : String(fee));
                    }}
                    className={`py-2 rounded-xl border text-xs font-mono-tabular font-bold transition-colors disabled:opacity-40 ${
                      resolvedFee === fee
                        ? 'bg-amber-500 text-slate-950 border-amber-300'
                        : 'bg-[#07150f] text-slate-200 border-white/15 hover:border-amber-500/40'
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
                  placeholder={`Custom stake (0 – ${maxAllowed.toLocaleString()})`}
                  className="flex-1 px-3 py-2 rounded-xl bg-[#07150f] border border-white/15 text-xs font-mono-tabular text-amber-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  disabled={playerCoins < 100}
                  onClick={() => {
                    const allIn = Math.min(MAX_CUSTOM_ENTRY_FEE, playerCoins);
                    setEntryFee(allIn);
                    setCustomStakeInput(String(allIn));
                  }}
                  className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-[11px] font-bold text-amber-300 disabled:opacity-40"
                >
                  MAX
                </button>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#07150f] border border-white/10 text-xs text-slate-300 leading-relaxed flex items-center justify-between gap-2">
              <span>
                {wsStatus === 'connected'
                  ? 'Live matchmaking pairs online players by stake & Elo rating.'
                  : 'Use Mabar Online Rooms for instant cross-device invites.'}
              </span>
              {serverStats && (
                <span className="font-mono-tabular text-[11px] text-emerald-300 shrink-0">
                  {serverStats.onlinePlayers} online
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleStartSearch}
              className="w-full py-3 rounded-xl neu-btn-emerald font-bold text-sm flex items-center justify-center gap-2"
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
                  {serverStats && serverStats.openRoomsCount > 0 ? ` (${serverStats.openRoomsCount})` : ''}
                </span>
              </button>
            )}
          </div>
        ) : (
          <div className="py-4 text-center space-y-4">
            <Loader2 className="w-10 h-10 text-amber-400 animate-spin mx-auto" />
            <div className="space-y-1">
              <div className="text-base font-bold text-white">Searching Opponent...</div>
              <div className="text-xs text-slate-400 font-mono-tabular">
                Elapsed {elapsed}s · Stake {resolvedFee === 0 ? 'FREE' : `${resolvedFee.toLocaleString()} Coins`}
              </div>
            </div>
            <p className="text-[11px] text-emerald-200/80">
              Tip: Invite a friend or open a second browser tab via Mabar Online for instant live match!
            </p>
            <button
              type="button"
              onClick={handleCancel}
              className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 font-semibold text-sm"
            >
              Cancel Search
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
