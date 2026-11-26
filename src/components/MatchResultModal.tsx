import React from 'react';
import { Clock, Coins, Home, RotateCcw, Trophy, UserPlus } from 'lucide-react';
import type { PlayerSlot } from '../game/types.ts';
import { audioEngine } from '../services/audio.ts';
import { PlayerAvatar } from './PlayerAvatar.tsx';

export interface MatchResultSummary {
  isPractice: boolean;
  matchFormat?: '1v1' | '2v2';
  winnerSlot: PlayerSlot;
  yourSlot: PlayerSlot;
  winReason: string;
  durationSec: number;
  playerA: { uid: string; username: string; avatar: string; frame: string; shots: number; potted: number };
  playerB: { uid: string; username: string; avatar: string; frame: string; shots: number; potted: number };
  playerA2?: { uid: string; username: string; avatar: string; frame: string };
  playerB2?: { uid: string; username: string; avatar: string; frame: string };
  xpEarned: number;
  coinsEarned: number;
  ratingDelta: number;
  rematchRequestedByOpponent: boolean;
  rematchRequestedByYou: boolean;
}

interface MatchResultModalProps {
  result: MatchResultSummary;
  onRematch: () => void;
  onBackHome: () => void;
  onInviteFriend?: () => void;
}

export const MatchResultModal: React.FC<MatchResultModalProps> = ({
  result,
  onRematch,
  onBackHome,
  onInviteFriend,
}) => {
  const youWon = result.winnerSlot === result.yourSlot;
  const is2v2 = result.matchFormat === '2v2' || Boolean(result.playerA2 || result.playerB2);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Match Result"
        className="w-full max-w-lg bg-[#102660] border-2 border-white/25 rounded-3xl p-6 shadow-2xl space-y-5"
      >
        {/* Header */}
        <div className="text-center space-y-1.5">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 mb-1">
            <Trophy className="w-6 h-6" />
          </div>
          <h2 className={`font-display text-2xl sm:text-3xl font-extrabold ${youWon ? 'text-amber-300' : 'text-slate-200'}`}>
            {result.isPractice
              ? is2v2
                ? `Team ${result.winnerSlot} Wins`
                : `Player ${result.winnerSlot} Wins`
              : youWon
                ? 'VICTORY!'
                : 'DEFEAT'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-300">{result.winReason}</p>
        </div>

        {/* Players / Teams Comparison */}
        <div className="grid grid-cols-2 gap-3">
          {[
            { slot: 'A' as const, data: result.playerA, partner: result.playerA2, teamName: 'Team A' },
            { slot: 'B' as const, data: result.playerB, partner: result.playerB2, teamName: 'Team B' },
          ].map(({ slot, data, partner, teamName }) => {
            const isWin = result.winnerSlot === slot;
            return (
              <div
                key={slot}
                className={`p-3.5 rounded-xl border text-center space-y-2 ${
                  isWin
                    ? 'bg-blue-700/75 border-yellow-400'
                    : 'bg-[#0c1e4d] border-white/15'
                }`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  {is2v2 ? `${teamName} · ${isWin ? 'Winners' : 'Challengers'}` : isWin ? 'Winner' : 'Challenger'}
                </div>
                <div className="flex items-center justify-center gap-1.5">
                  <PlayerAvatar avatarId={data.avatar} frameId={data.frame} username={data.username} size="md" />
                  {partner && (
                    <PlayerAvatar avatarId={partner.avatar} frameId={partner.frame} username={partner.username} size="md" />
                  )}
                </div>
                <div className="text-sm font-bold text-white truncate">
                  {partner ? `${data.username} & ${partner.username}` : data.username}
                </div>
                <div className="text-[11px] font-mono-tabular text-slate-300">
                  Potted {data.potted} · Shots {data.shots}
                </div>
              </div>
            );
          })}
        </div>

        {/* Rewards & Stats */}
        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="p-3 rounded-xl bg-[#0c1e4d] border border-white/15">
            <div className="text-[11px] text-blue-200 flex items-center justify-center gap-1">
              <Coins className="w-3.5 h-3.5 text-yellow-400" />
              <span>Coins</span>
            </div>
            <div className="font-mono-tabular text-base font-bold text-yellow-300 mt-0.5">
              +{result.coinsEarned}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#0c1e4d] border border-white/15">
            <div className="text-[11px] text-blue-200">XP / Elo</div>
            <div className="font-mono-tabular text-base font-bold text-sky-300 mt-0.5">
              +{result.xpEarned} ({result.ratingDelta >= 0 ? `+${result.ratingDelta}` : result.ratingDelta})
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#0c1e4d] border border-white/15">
            <div className="text-[11px] text-blue-200 flex items-center justify-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              <span>Duration</span>
            </div>
            <div className="font-mono-tabular text-base font-bold text-white mt-0.5">
              {Math.floor(result.durationSec / 60)}:{String(result.durationSec % 60).padStart(2, '0')}
            </div>
          </div>
        </div>

        {result.rematchRequestedByOpponent && !result.rematchRequestedByYou && (
          <div className="p-2.5 rounded-xl bg-blue-700/70 border border-sky-300/50 text-center text-xs text-white font-semibold">
            Opponent requested a Rematch!
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => {
              audioEngine.playClick();
              onRematch();
            }}
            disabled={result.rematchRequestedByYou}
            data-testid="rematch-btn"
            className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-55 text-slate-950 font-bold text-sm flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{result.rematchRequestedByYou ? 'Waiting Opponent...' : 'Rematch'}</span>
          </button>

          {!result.isPractice && onInviteFriend && (
            <button
              type="button"
              onClick={() => {
                audioEngine.playClick();
                onInviteFriend();
              }}
              className="py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 border border-white/20 text-white font-semibold text-sm flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4" />
              <span>Invite Friend</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              audioEngine.playClick();
              onBackHome();
            }}
            data-testid="back-home-btn"
            className="py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 font-semibold text-sm flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Home className="w-4 h-4" />
            <span>Back to Home</span>
          </button>
        </div>
      </div>
    </div>
  );
};
