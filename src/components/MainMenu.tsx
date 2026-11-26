import React from 'react';
import { motion, MotionConfig } from 'motion/react';
import {
  ArrowRight,
  Bot,
  Coins,
  Gift,
  Palette,
  Settings,
  ShoppingBag,
  Star,
  Swords,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { getCueStats, SHOP_CATALOG } from '../game/constants.ts';
import { xpRequiredForLevel } from '../game/elo.ts';
import type { ShopItemDef, UserProfile, UserSettings } from '../game/types.ts';
import { audioEngine } from '../services/audio.ts';
import { t } from '../services/i18n.ts';
import { PlayerAvatar } from './PlayerAvatar.tsx';
import { ArcadeBackdrop } from './ArcadeBackdrop.tsx';

interface MainMenuProps {
  profile: UserProfile;
  settings: UserSettings;
  wsStatus: 'connected' | 'connecting' | 'disconnected';
  pendingInvite: { roomCode: string; entryFee: number; from: { uid: string; username: string; avatar: string } } | null;
  onAcceptInvite: (roomCode: string) => void;
  onDismissInvite: () => void;
  onOpenPrivateRoom: () => void;
  onOpenSquad2v2: () => void;
  onOpenQuickMatch: () => void;
  onOpenPracticeArena: () => void;
  onOpenFriends: () => void;
  onOpenShop: (initialTab?: ShopItemDef['category']) => void;
  onOpenLeaderboard: () => void;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  onOpenDailyReward: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  profile,
  settings,
  wsStatus,
  pendingInvite,
  onAcceptInvite,
  onDismissInvite,
  onOpenPrivateRoom,
  onOpenSquad2v2,
  onOpenQuickMatch,
  onOpenPracticeArena,
  onOpenFriends,
  onOpenShop,
  onOpenLeaderboard,
  onOpenProfile,
  onOpenSettings,
  onOpenDailyReward,
}) => {
  const lang = settings.language;
  const xpNeeded = xpRequiredForLevel(profile.level);
  const xpPct = Math.min(100, Math.round((profile.xp / xpNeeded) * 100));
  const today = new Date().toISOString().slice(0, 10);
  const dailyAvailable = profile.lastDailyClaim !== today;

  const activeCue =
    SHOP_CATALOG.find((i) => i.id === profile.equippedCue) ||
    SHOP_CATALOG.find((i) => i.id === 'cue_basic')!;
  const activeTable =
    SHOP_CATALOG.find((i) => i.id === profile.equippedTable) ||
    SHOP_CATALOG.find((i) => i.id === 'table_emerald')!;
  const cueStats = getCueStats(activeCue.id);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#163175] text-slate-100 flex flex-col justify-between relative overflow-hidden">
        <ArcadeBackdrop variant="home" />

        {/* Top Tournament Bar */}
        <motion.header
          initial={{ opacity: 0, y: -14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
          className="relative z-10 max-w-6xl w-full mx-auto px-3 sm:px-6 pt-3 sm:pt-4"
        >
          <div className="flex items-center justify-between gap-1.5 sm:gap-4">
            {/* Left: Free Coins / Daily Reward CTA */}
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                audioEngine.playClick();
                onOpenDailyReward();
              }}
              aria-label={t(lang, 'dailyReward')}
              className={`px-2 sm:px-4 py-1.5 sm:py-2.5 rounded-xl sm:rounded-2xl flex items-center gap-1 sm:gap-2 font-bold text-[10px] sm:text-sm whitespace-nowrap shrink-0 shadow-xl ${
                dailyAvailable
                  ? 'neu-btn-gold'
                  : 'glass-panel text-amber-200 hover:border-amber-300'
              }`}
            >
              <Gift className={`w-3.5 h-3.5 sm:w-5 sm:h-5 shrink-0 ${dailyAvailable ? 'text-red-700' : 'text-amber-300'}`} />
              <div className="text-left leading-tight">
                <div className="font-extrabold tracking-wide">
                  {dailyAvailable ? 'Free Coins' : t(lang, 'dailyReward')}
                </div>
                <div className="text-[10px] opacity-85 hidden sm:block">
                  {dailyAvailable ? 'Collect 5,000!' : `Streak Day ${profile.dailyStreak}`}
                </div>
              </div>
            </motion.button>

            {/* Center: Iconic Bright Championship ZENN BILLIARD Crest */}
            <div className="flex items-center gap-1.5 sm:gap-3 px-2.5 sm:px-6 py-1 sm:py-2 rounded-xl sm:rounded-2xl bg-gradient-to-b from-blue-600/95 via-blue-700/95 to-blue-900/95 border-2 border-yellow-300/90 shadow-[0_10px_28px_rgba(15,36,98,0.5)] min-w-0">
              <svg viewBox="0 0 64 64" className="w-5 h-5 sm:w-10 sm:h-10 shrink-0 drop-shadow" aria-hidden="true">
                <line x1="8" y1="56" x2="56" y2="8" stroke="#fde047" strokeWidth="5" strokeLinecap="round" />
                <line x1="8" y1="8" x2="56" y2="56" stroke="#ef4444" strokeWidth="5" strokeLinecap="round" />
                <circle cx="32" cy="32" r="22" fill="#1d4ed8" stroke="#fef08a" strokeWidth="3" />
                <circle cx="32" cy="32" r="15" fill="#09090b" />
                <circle cx="32" cy="32" r="7" fill="#ffffff" />
                <text x="32" y="35" textAnchor="middle" fill="#09090b" fontSize="9" fontWeight="900">
                  8
                </text>
              </svg>
              <div className="text-left leading-none min-w-0">
                <div className="font-display text-[11px] sm:text-2xl font-black tracking-wide sm:tracking-[0.1em] text-white drop-shadow-[0_2px_2px_rgba(15,23,42,0.7)] whitespace-nowrap">
                  ZENN <span className="text-yellow-300">BILLIARD</span>
                </div>
                <div className="text-[9px] sm:text-[10px] uppercase tracking-[0.22em] text-yellow-200 font-bold mt-0.5 hidden sm:block">
                  Championship Arena
                </div>
              </div>
            </div>

            {/* Right: Coins Balance + Quick Top-Up */}
            <div className="flex items-center shrink-0">
              <div className="bg-white/95 border-2 border-yellow-400 rounded-xl sm:rounded-2xl px-2 sm:px-4 py-1 sm:py-2 flex items-center gap-1 sm:gap-2 shadow-xl">
                <Coins className="w-3.5 h-3.5 sm:w-5 sm:h-5 text-amber-500 shrink-0" />
                <span
                  className="font-mono-tabular font-black text-[11px] sm:text-base text-slate-900"
                  data-testid="player-coins"
                >
                  {profile.coins.toLocaleString()}
                </span>
                <button
                  type="button"
                  aria-label="Open Arsenal Shop"
                  onClick={() => {
                    audioEngine.playClick();
                    onOpenShop('cue');
                  }}
                  className="w-4 h-4 sm:w-5 sm:h-5 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-black text-[10px] sm:text-xs flex items-center justify-center transition-colors shadow-xs"
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </motion.header>

        {/* Live Friend Invitation Banner */}
        {pendingInvite && (
          <div className="relative z-20 max-w-2xl w-full mx-auto px-4 pt-2">
            <div className="glass-panel border-amber-400/60 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <PlayerAvatar avatarId={pendingInvite.from.avatar} username={pendingInvite.from.username} size="sm" online />
                <div className="text-xs sm:text-sm">
                  <span className="font-bold text-amber-300">{pendingInvite.from.username}</span>{' '}
                  <span className="text-slate-100">
                    {lang === 'id' ? 'mengundang Anda ke Room' : 'invited you to Room'}
                  </span>{' '}
                  <span className="font-mono-tabular font-bold text-white">{pendingInvite.roomCode}</span>
                  {pendingInvite.entryFee > 0 && (
                    <span className="text-amber-300 ml-2">({pendingInvite.entryFee} coins)</span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onAcceptInvite(pendingInvite.roomCode)}
                  className="px-3.5 py-1.5 rounded-xl neu-btn-gold font-bold text-xs"
                >
                  Join Room
                </button>
                <button
                  type="button"
                  onClick={onDismissInvite}
                  className="px-3 py-1.5 rounded-xl neu-surface text-slate-200 text-xs"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Center Colorful Arcade Mode Deck (Blue / Red / Cyan / Yellow / Crisp White) */}
        <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col justify-center gap-4 sm:gap-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-3.5">
            {/* Card 1: Play 1v1 / 2v2 Mabar Online (Royal Cobalt Blue) */}
            <motion.button
              type="button"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.04 }}
              whileHover={{ y: -4, scale: 1.015 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                audioEngine.playClick();
                onOpenPrivateRoom();
              }}
              data-testid="mode-play-friends"
              className="group arena-card-blue rounded-3xl p-4 sm:p-5 text-left flex flex-col justify-between min-h-[126px] sm:min-h-[212px]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="w-11 h-11 rounded-2xl bg-white/20 border border-white/40 flex items-center justify-center text-white group-hover:scale-105 transition-transform">
                  <Users className="w-5 h-5" />
                </div>
                <span className="px-2 py-0.5 rounded-md bg-yellow-300 text-slate-950 text-[10px] font-mono-tabular font-black">
                  1v1 · 2v2
                </span>
              </div>

              <div className="mt-2.5">
                <h2 className="font-display text-base sm:text-lg font-black text-white tracking-wide drop-shadow-sm">
                  Mabar Online
                </h2>
                <p className="text-[11px] text-blue-50/95 mt-1 leading-snug">
                  {lang === 'id'
                    ? 'Buat atau gabung room 6 karakter untuk mabar 1v1 dan 2v2 bersama teman.'
                    : 'Create or join a 6 character room to play 1v1 and 2v2 with friends.'}
                </p>
              </div>

              <div className="pt-2.5 mt-2.5 border-t border-white/25 flex items-center justify-between text-xs font-extrabold text-yellow-200">
                <span>Private Room</span>
                <span className="inline-flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                  <span>{lang === 'id' ? 'Masuk' : 'Play'}</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              </div>
            </motion.button>

            {/* Card 2: Play 2v2 Squad (Crimson Red) */}
            <motion.button
              type="button"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.09 }}
              whileHover={{ y: -4, scale: 1.015 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                audioEngine.playClick();
                onOpenSquad2v2();
              }}
              data-testid="mode-squad-2v2"
              className="group arena-card-red rounded-3xl p-4 sm:p-5 text-left flex flex-col justify-between min-h-[126px] sm:min-h-[212px]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="w-11 h-11 rounded-2xl bg-white/20 border border-white/40 flex items-center justify-center text-white group-hover:scale-105 transition-transform">
                  <Swords className="w-5 h-5 text-yellow-200" />
                </div>
                <span className="px-2 py-0.5 rounded-md bg-white/95 text-red-700 text-[10px] font-mono-tabular font-black">
                  4 Players
                </span>
              </div>

              <div className="mt-2.5">
                <h2 className="font-display text-base sm:text-lg font-black text-white tracking-wide drop-shadow-sm">
                  Play 2v2 Squad
                </h2>
                <p className="text-[11px] text-rose-50/95 mt-1 leading-snug">
                  {lang === 'id'
                    ? 'Duel tim 2 lawan 2 bersama rekan Pro AI atau 4 pemain di satu layar.'
                    : 'Play 2v2 team matches alongside a Pro AI partner or 4 players locally.'}
                </p>
              </div>

              <div className="pt-2.5 mt-2.5 border-t border-white/25 flex items-center justify-between text-xs font-extrabold text-yellow-200">
                <span>Team Battle</span>
                <span className="inline-flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                  <span>{lang === 'id' ? 'Main' : 'Play'}</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              </div>
            </motion.button>

            {/* Card 3: Quick Match Online (Sky Cobalt) */}
            <motion.button
              type="button"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.14 }}
              whileHover={{ y: -4, scale: 1.015 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                audioEngine.playClick();
                onOpenQuickMatch();
              }}
              data-testid="mode-quick-match"
              className="group arena-card-cyan rounded-3xl p-4 sm:p-5 text-left flex flex-col justify-between min-h-[126px] sm:min-h-[212px]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="w-11 h-11 rounded-2xl bg-white/20 border border-white/40 flex items-center justify-center text-white group-hover:scale-105 transition-transform">
                  <Zap className="w-5 h-5 text-yellow-200" />
                </div>
                <span className="px-2 py-0.5 rounded-md bg-yellow-300 text-slate-950 text-[10px] font-mono-tabular font-black">
                  Ranked Elo
                </span>
              </div>

              <div className="mt-2.5">
                <h2 className="font-display text-base sm:text-lg font-black text-white tracking-wide drop-shadow-sm">
                  Quick Match
                </h2>
                <p className="text-[11px] text-sky-50/95 mt-1 leading-snug">
                  {lang === 'id'
                    ? 'Tantang penantang Pro AI acak dengan taruhan koin dan peringkat Elo.'
                    : 'Match randomly against an elite Pro AI challenger with coin and Elo stakes.'}
                </p>
              </div>

              <div className="pt-2.5 mt-2.5 border-t border-white/25 flex items-center justify-between text-xs font-extrabold text-yellow-200">
                <span>Live Arena</span>
                <span className="inline-flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                  <span>{lang === 'id' ? 'Cari' : 'Play'}</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              </div>
            </motion.button>

            {/* Card 4: VS Pro AI & Solo Arena (Sunny Tournament Yellow) */}
            <motion.button
              type="button"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.19 }}
              whileHover={{ y: -4, scale: 1.015 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                audioEngine.playClick();
                onOpenPracticeArena();
              }}
              data-testid="mode-practice"
              className="group arena-card-yellow rounded-3xl p-4 sm:p-5 text-left flex flex-col justify-between min-h-[126px] sm:min-h-[212px]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="w-11 h-11 rounded-2xl bg-slate-950/15 border border-slate-950/20 flex items-center justify-center text-slate-950 group-hover:scale-105 transition-transform">
                  <Bot className="w-5 h-5" />
                </div>
                <span className="px-2 py-0.5 rounded-md bg-red-600 text-white text-[10px] font-mono-tabular font-black">
                  Pro AI
                </span>
              </div>

              <div className="mt-2.5">
                <h2 className="font-display text-base sm:text-lg font-black text-slate-950 tracking-wide">
                  VS Pro AI &amp; Solo
                </h2>
                <p className="text-[11px] text-slate-900/85 font-medium mt-1 leading-snug">
                  {lang === 'id'
                    ? 'Lawan Komputer Pro AI cerdas, latihan mandiri, atau duel 2 pemain.'
                    : 'Challenge intelligent Pro Computer AI, practice solo, or play 2P locally.'}
                </p>
              </div>

              <div className="pt-2.5 mt-2.5 border-t border-slate-950/15 flex items-center justify-between text-xs font-black text-red-700">
                <span>Offline &amp; Drill</span>
                <span className="inline-flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                  <span>{lang === 'id' ? 'Mulai' : 'Start'}</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              </div>
            </motion.button>

            {/* Card 5: Cue & Table Arsenal Live Card (Crisp White & Cobalt) */}
            <motion.button
              type="button"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.24 }}
              whileHover={{ y: -4, scale: 1.015 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                audioEngine.playClick();
                onOpenShop('cue');
              }}
              data-testid="armory-cue-btn"
              className="group arena-card-white rounded-3xl p-4 sm:p-5 text-left flex flex-col justify-between min-h-[126px] sm:min-h-[212px] sm:col-span-2 lg:col-span-1"
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className="w-12 h-9 rounded-xl border-4 shrink-0 shadow-md"
                  style={{
                    backgroundColor: activeTable.primaryColor,
                    borderColor: activeTable.tableMeta?.railTone || activeTable.secondaryColor,
                  }}
                />
                <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white text-[10px] font-mono-tabular font-black">
                  {cueStats.tier} Cue
                </span>
              </div>

              <div className="mt-2.5 space-y-2">
                <div>
                  <h2 className="font-display text-base font-black text-slate-900 tracking-wide truncate">
                    {activeCue.name}
                  </h2>
                  <p className="text-[11px] font-semibold text-blue-800 truncate">{activeTable.name}</p>
                </div>
                {/* Sleek Cue Preview Strip */}
                <div className="w-full h-2.5 rounded-full flex overflow-hidden shadow-inner border border-slate-300">
                  <div className="w-2 bg-sky-500" />
                  <div className="w-2.5 bg-white" />
                  <div className="flex-1" style={{ backgroundColor: activeCue.primaryColor }} />
                  <div className="w-2.5" style={{ backgroundColor: activeCue.accentColor }} />
                  <div className="w-10" style={{ backgroundColor: activeCue.secondaryColor }} />
                </div>
              </div>

              <div className="pt-2.5 mt-2 border-t border-blue-200 flex items-center justify-between text-xs font-extrabold text-blue-800">
                <span>F:{cueStats.force} · A:{cueStats.aim}</span>
                <span className="inline-flex items-center gap-1 text-red-600 group-hover:translate-x-1 transition-transform">
                  <Palette className="w-3.5 h-3.5" />
                  <span>Arsenal</span>
                </span>
              </div>
            </motion.button>
          </div>
        </main>

        {/* Bottom Tournament Navigation & Player Profile Dock */}
        <motion.footer
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.15 }}
          className="relative z-10 max-w-6xl w-full mx-auto px-3 sm:px-6 pb-3 sm:pb-4"
        >
          <div className="bg-white/95 border-2 border-white/90 rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2 shadow-[0_14px_32px_rgba(12,30,82,0.48)]">
            {/* Left Action Buttons */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  audioEngine.playClick();
                  onOpenSettings();
                }}
                aria-label={t(lang, 'settings')}
                className="p-2.5 sm:px-3.5 sm:py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 text-xs font-bold shadow-sm transition-colors"
              >
                <Settings className="w-4 h-4" />
                <span className="hidden md:inline">{t(lang, 'settings')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  audioEngine.playClick();
                  onOpenFriends();
                }}
                className="p-2.5 sm:px-3.5 sm:py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center gap-1.5 text-xs font-extrabold shadow-sm transition-colors"
              >
                <Users className="w-4 h-4" />
                <span className="hidden sm:inline">{t(lang, 'friends')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  audioEngine.playClick();
                  onOpenLeaderboard();
                }}
                className="p-2.5 sm:px-3.5 sm:py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white flex items-center gap-1.5 text-xs font-bold shadow-sm transition-colors"
              >
                <Trophy className="w-4 h-4" />
                <span className="hidden sm:inline">{t(lang, 'leaderboard')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  audioEngine.playClick();
                  onOpenShop('cue');
                }}
                data-testid="nav-shop-btn"
                className="px-4 py-2.5 rounded-xl neu-btn-gold font-black text-xs flex items-center gap-2 whitespace-nowrap"
              >
                <ShoppingBag className="w-4 h-4 text-red-700" />
                <span>Shop</span>
              </button>
            </div>

            {/* Right: Player Level + XP + Avatar Card */}
            <button
              type="button"
              onClick={() => {
                audioEngine.playClick();
                onOpenProfile();
              }}
              data-testid="nav-profile-btn"
              className="flex items-center gap-3 px-3 py-1.5 rounded-xl bg-blue-950 hover:bg-blue-900 border border-blue-700/70 transition-colors text-left ml-auto"
            >
              <div className="text-right min-w-0">
                <div className="flex items-center justify-end gap-1.5">
                  <span className="font-bold text-xs sm:text-sm text-white truncate max-w-[110px]">
                    {profile.username}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-mono-tabular font-bold text-yellow-300">
                    <Star className="w-3 h-3 fill-yellow-400 text-yellow-400" />
                    <span>{profile.level}</span>
                  </span>
                </div>
                <div className="flex items-center justify-end gap-1.5 text-[10px] text-blue-200 font-mono-tabular">
                  <span>{profile.playerId}</span>
                  <span aria-hidden="true">·</span>
                  <span>Elo {profile.rating}</span>
                </div>
                <div className="w-24 sm:w-32 h-1.5 rounded-full bg-blue-900 mt-1 overflow-hidden ml-auto">
                  <div
                    className="h-full bg-gradient-to-r from-yellow-300 via-amber-400 to-red-500"
                    style={{ width: `${xpPct}%` }}
                  />
                </div>
              </div>
              <PlayerAvatar
                avatarId={profile.avatar}
                frameId={profile.frame}
                username={profile.username}
                size="md"
                online={wsStatus === 'connected'}
              />
            </button>
          </div>
        </motion.footer>
      </div>
    </MotionConfig>
  );
};
