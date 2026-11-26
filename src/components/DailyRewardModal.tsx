import React, { useState } from 'react';
import { Check, Coins, Gift, Sparkles, X } from 'lucide-react';
import { DAILY_REWARD_SCHEDULE } from '../game/constants.ts';
import type { UserProfile } from '../game/types.ts';
import { applyLocalDailyReward, safeFetchJson, saveStoredGuestSession } from '../services/apiFallback.ts';
import { audioEngine } from '../services/audio.ts';
import { auth, updateFirestoreDailyReward } from '../services/firebase.ts';

interface DailyRewardModalProps {
  profile: UserProfile;
  token: string;
  onProfileUpdate: (profile: UserProfile) => void;
  onClose: () => void;
}

export const DailyRewardModal: React.FC<DailyRewardModalProps> = ({
  profile,
  token,
  onProfileUpdate,
  onClose,
}) => {
  const [claiming, setClaiming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const alreadyClaimed = profile.lastDailyClaim === today;

  const handleClaim = async () => {
    audioEngine.unlock();
    audioEngine.playClick();
    setClaiming(true);
    setMessage(null);
    try {
      const res = await safeFetchJson<{ profile?: UserProfile; rewardCoins?: number; error?: string }>(
        '/api/rewards/daily',
        {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        },
      );
      if (res.ok && res.data?.profile) {
        audioEngine.playCoinCollect();
        if (auth.currentUser) {
          void updateFirestoreDailyReward(auth.currentUser.uid, res.data.profile).catch(() => {});
        } else if (token) {
          saveStoredGuestSession(token, res.data.profile);
        }
        onProfileUpdate(res.data.profile);
        setMessage(`Claimed +${(res.data.rewardCoins || 5000).toLocaleString()} coins!`);
        return;
      }
      if (!res.isBackendAvailable) {
        const localRes = applyLocalDailyReward(profile);
        if (localRes.ok) {
          if (auth.currentUser) {
            await updateFirestoreDailyReward(auth.currentUser.uid, localRes.profile);
          }
          audioEngine.playCoinCollect();
          onProfileUpdate(localRes.profile);
          setMessage(`Claimed +${localRes.rewardCoins.toLocaleString()} coins!`);
        } else {
          setMessage(localRes.error);
        }
        return;
      }
      setMessage(res.data?.error || 'Already claimed today.');
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Daily Login Rewards"
        className="w-full max-w-lg bg-[#0b2117] border border-amber-500/35 rounded-2xl p-6 shadow-2xl space-y-5"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Gift className="w-5 h-5 text-amber-400" />
            <h2 className="font-display text-xl font-bold text-amber-300">Daily Club Rewards</h2>
          </div>
          <button
            type="button"
            aria-label="Close Daily Rewards"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500/15 via-emerald-500/10 to-amber-500/15 border border-amber-400/35">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>VIP Daily Login Bonus</span>
          </div>
          <span className="font-mono-tabular text-sm font-extrabold text-amber-300">
            +5,000 Coins / Day
          </span>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
          {DAILY_REWARD_SCHEDULE.map((coins, idx) => {
            const day = idx + 1;
            const claimed = day <= profile.dailyStreak;
            const isNext = !alreadyClaimed && day === (profile.dailyStreak % 7) + 1;

            return (
              <div
                key={day}
                className={`p-2.5 rounded-xl border text-center space-y-1.5 ${
                  isNext
                    ? 'bg-emerald-900/75 border-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.2)]'
                    : claimed
                      ? 'bg-[#07150f] border-emerald-500/40 opacity-75'
                      : 'bg-[#07150f] border-white/10'
                }`}
              >
                <div className="text-[10px] font-bold text-slate-400">Day {day}</div>
                <Coins className="w-4 h-4 text-amber-400 mx-auto" />
                <div className="font-mono-tabular text-xs font-extrabold text-amber-200">
                  {coins >= 1000 ? `${coins / 1000}K` : coins}
                </div>
                {claimed && <Check className="w-3.5 h-3.5 text-emerald-400 mx-auto" />}
              </div>
            );
          })}
        </div>

        {message && (
          <div className="p-2.5 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-xs text-emerald-200 text-center font-medium">
            {message}
          </div>
        )}

        <button
          type="button"
          disabled={alreadyClaimed || claiming}
          onClick={handleClaim}
          data-testid="claim-daily-btn"
          className="w-full py-3 rounded-xl neu-btn-gold disabled:opacity-50 font-extrabold text-sm"
        >
          {alreadyClaimed ? 'Already Claimed Today' : claiming ? 'Claiming...' : 'Claim +5,000 Coins'}
        </button>
      </div>
    </div>
  );
};
