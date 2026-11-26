import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Coins,
  Crosshair,
  MessageSquare,
  Minus,
  Palette,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import {
  BALL_COLORS,
  BILLIARD_EMOTES,
  getCueStats,
  PHYSICS_PARAMS,
  QUICK_CHAT_MESSAGES,
  SHOP_CATALOG,
  TURN_DURATION_MS,
} from '../game/constants.ts';
import { chooseAiCueBallPlacement, computeAiShotPlan } from '../game/ai.ts';
import {
  applyCueShot,
  areBallsMoving,
  findSafeCueBallSpot,
  stepPhysicsFrame,
} from '../game/physics.ts';
import {
  createInitialRulesState,
  createRackForVariant,
  getLowestObjectBallNumber,
} from '../game/rack.ts';
import { evaluateShotOutcome, evaluateTurnTimeout, getPlayerGroup } from '../game/rules.ts';
import type {
  BallState,
  BallSuit,
  MatchFormat,
  MatchRulesState,
  OnlineParticipantMeta,
  PhysicsEvent,
  PlayerSlot,
  ShotInput,
  ShotTelemetry,
  UserProfile,
  UserSettings,
} from '../game/types.ts';
import { applyXpProgress, calculateEloDelta, computeMatchRewards } from '../game/elo.ts';
import { audioEngine, triggerHaptic } from '../services/audio.ts';
import { buildShotAction, pushFirestoreMatchAction, subscribeFirestoreMatch } from '../services/firestoreRooms.ts';
import { t } from '../services/i18n.ts';
import { wsClient } from '../services/wsClient.ts';
import { BilliardCanvas } from './BilliardCanvas.tsx';
import { MatchResultModal, type MatchResultSummary } from './MatchResultModal.tsx';
import { PlayerAvatar } from './PlayerAvatar.tsx';
import { PowerBar } from './PowerBar.tsx';
import type { PracticeLaunchConfig } from './PracticeSetupModal.tsx';
import { SpinControl } from './SpinControl.tsx';

export type { OnlineParticipantMeta };

export interface OnlineMatchInit {
  matchId: string;
  roomId: string | null;
  gameMode: 'quick_match' | 'private_room' | 'online_ranked';
  matchFormat?: MatchFormat;
  entryFee: number;
  yourSlot: PlayerSlot;
  yourSeatIndex?: number;
  reconnectToken: string;
  seq: number;
  simulating: boolean;
  balls: BallState[];
  rules: MatchRulesState;
  turnDeadlineAt?: number | null;
  serverNow?: number;
  firestoreSync?: boolean;
  firestoreRoomCode?: string;
  playerA: OnlineParticipantMeta;
  playerB: OnlineParticipantMeta;
  playerA2?: OnlineParticipantMeta;
  playerB2?: OnlineParticipantMeta;
}

interface GameViewProps {
  profile: UserProfile;
  settings: UserSettings;
  onlineMatch: OnlineMatchInit | null;
  practiceConfig?: PracticeLaunchConfig;
  onQuickEquip?: (itemId: string) => void;
  onSettleQuickMatch?: (payload: {
    won: boolean;
    entryFee: number;
    opponent: OnlineParticipantMeta;
    shots: number;
    durationSec: number;
  }) => Promise<{ xpEarned: number; coinsEarned: number; ratingDelta: number }>;
  onUpdateSettings: (next: UserSettings) => void;
  onProfileUpdate: (next: UserProfile) => void;
  onExitToMenu: () => void;
  onInviteFriendFromResult: () => void;
}

interface ChatBubble {
  senderUid: string;
  senderName: string;
  text: string;
  emote: string;
  timestamp: number;
}

export const GameView: React.FC<GameViewProps> = ({
  profile,
  settings,
  onlineMatch,
  practiceConfig,
  onQuickEquip,
  onSettleQuickMatch,
  onUpdateSettings,
  onProfileUpdate,
  onExitToMenu,
  onInviteFriendFromResult,
}) => {
  const isOnline = Boolean(onlineMatch);
  const isQuickMatchAi = Boolean(!isOnline && practiceConfig?.isQuickMatch && practiceConfig?.opponent);
  const quickMatchFee = isQuickMatchAi ? practiceConfig?.entryFee || 0 : 0;
  const yourSlot: PlayerSlot = onlineMatch ? onlineMatch.yourSlot : 'A';
  const activeVariant = onlineMatch
    ? onlineMatch.rules.gameVariant
    : practiceConfig?.variant || '8ball';
  const subMode = isOnline ? 'online' : practiceConfig?.subMode || 'solo';
  const aiDifficulty = practiceConfig?.aiDifficulty || 'pro';
  const localFormat: MatchFormat = isOnline
    ? onlineMatch?.matchFormat || onlineMatch?.rules.matchFormat || '1v1'
    : subMode === 'local_2v2_ai' || subMode === 'local_2v2_pass'
      ? '2v2'
      : '1v1';
  const is2v2 = localFormat === '2v2';
  const yourSeatIndex = onlineMatch ? (onlineMatch.yourSeatIndex ?? (yourSlot === 'A' ? 0 : 1)) : 0;

  const ballsRef = useRef<BallState[]>(
    onlineMatch
      ? onlineMatch.balls.map((b) => ({ ...b }))
      : createRackForVariant(activeVariant),
  );
  const pendingEventsRef = useRef<PhysicsEvent[]>([]);
  const strikeFlashRef = useRef<number>(0);

  const [rules, setRules] = useState<MatchRulesState>(() =>
    onlineMatch
      ? { ...onlineMatch.rules }
      : createInitialRulesState('A', activeVariant, localFormat),
  );
  const rulesRef = useRef(rules);
  rulesRef.current = rules;

  const [simulating, setSimulating] = useState<boolean>(
    onlineMatch ? onlineMatch.simulating : false,
  );
  const [aimAngle, setAimAngle] = useState(0);
  const aimAngleRef = useRef(0);
  const updateAimAngleLocal = useCallback((nextAngle: number) => {
    aimAngleRef.current = nextAngle;
    setAimAngle(nextAngle);
  }, []);
  const [power, setPower] = useState(0);
  const [spinX, setSpinX] = useState(0);
  const [spinY, setSpinY] = useState(0);
  const [pocketedSnapshot, setPocketedSnapshot] = useState<number[]>([]);
  const [resultSummary, setResultSummary] = useState<MatchResultSummary | null>(null);
  const [practiceStartMs, setPracticeStartMs] = useState<number>(() => Date.now());
  const practiceStartMsRef = useRef(practiceStartMs);
  practiceStartMsRef.current = practiceStartMs;
  const [customizerOpen, setCustomizerOpen] = useState(false);

  // 30s turn countdown & AI educational strategy preview
  const [turnDeadlineAt, setTurnDeadlineAt] = useState<number | null>(() => {
    if (onlineMatch) {
      return onlineMatch.turnDeadlineAt ?? onlineMatch.rules.turnDeadlineAt ?? (Date.now() + TURN_DURATION_MS + 1800);
    }
    if ((practiceConfig?.subMode || 'solo') === 'solo') return null;
    return Date.now() + TURN_DURATION_MS + (practiceConfig?.isQuickMatch ? 1800 : 0);
  });
  const serverClockOffsetRef = useRef<number>(
    onlineMatch?.serverNow ? onlineMatch.serverNow - Date.now() : 0,
  );
  const [secondsLeft, setSecondsLeft] = useState<number>(30);
  const [timeoutFlash, setTimeoutFlash] = useState<string | null>(null);
  const turnTimeoutDispatchedRef = useRef<number | null>(null);
  const [aiPreview, setAiPreview] = useState<{
    showGuide: boolean;
    targetBallId: number | null;
    reasonEn: string;
    reasonId: string;
  } | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const onProfileUpdateRef = useRef(onProfileUpdate);
  onProfileUpdateRef.current = onProfileUpdate;
  const onSettleQuickMatchRef = useRef(onSettleQuickMatch);
  onSettleQuickMatchRef.current = onSettleQuickMatch;
  const quickMatchSettledRef = useRef<boolean>(false);

  // Expose live game state on document.body for testability
  useEffect(() => {
    document.body.dataset.state = resultSummary ? 'gameover' : 'playing';
    return () => {
      delete document.body.dataset.state;
    };
  }, [resultSummary]);

  // VS Intro banner (1.8s on online or Quick Match start)
  const [showVsBanner, setShowVsBanner] = useState<boolean>(
    Boolean(onlineMatch || (practiceConfig?.isQuickMatch && practiceConfig?.opponent)),
  );

  // Online disconnect/reconnect UI
  const [opponentDisconnectSec, setOpponentDisconnectSec] = useState<number | null>(null);
  const [localWsStatus, setLocalWsStatus] = useState<'connected' | 'connecting' | 'disconnected'>('connected');

  // Chat & Emote state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMuted, setChatMuted] = useState(false);
  const chatMutedRef = useRef(chatMuted);
  chatMutedRef.current = chatMuted;
  const [chatInput, setChatInput] = useState('');
  const [chatHistory, setChatHistory] = useState<ChatBubble[]>([]);
  const [opponentBubble, setOpponentBubble] = useState<ChatBubble | null>(null);

  const localTelemetryRef = useRef<ShotTelemetry>({
    firstContactBallId: null,
    pocketedBallIds: [],
    railContactAfterFirstHit: false,
    cushionHitCount: 0,
  });

  const activeMatchIdRef = useRef<string | null>(onlineMatch?.matchId || null);
  const firestoreSeqRef = useRef<number>(onlineMatch?.seq || 1);
  const localPublishedSeqsRef = useRef<Set<number>>(new Set());
  const firestoreLastAimAtRef = useRef<number>(0);
  const firestoreMatchStartMsRef = useRef<number>(Date.now());
  const firestoreSettledRef = useRef<boolean>(false);

  useEffect(() => {
    if (onlineMatch) {
      activeMatchIdRef.current = onlineMatch.matchId;
      firestoreSeqRef.current = onlineMatch.seq || 1;
      firestoreMatchStartMsRef.current = Date.now();
      firestoreSettledRef.current = false;
      turnTimeoutDispatchedRef.current = null;
      if (typeof onlineMatch.serverNow === 'number') {
        serverClockOffsetRef.current = onlineMatch.serverNow - Date.now();
      } else {
        serverClockOffsetRef.current = 0;
      }
      if (!onlineMatch.firestoreSync && onlineMatch.reconnectToken) {
        wsClient.setActiveReconnectInfo({
          matchId: onlineMatch.matchId,
          reconnectToken: onlineMatch.reconnectToken,
        });
      } else {
        wsClient.setActiveReconnectInfo(null);
      }
      ballsRef.current = onlineMatch.balls.map((b) => ({ ...b }));
      setRules({ ...onlineMatch.rules });
      setSimulating(onlineMatch.simulating);
      setTurnDeadlineAt(
        onlineMatch.turnDeadlineAt ?? onlineMatch.rules.turnDeadlineAt ?? Date.now() + TURN_DURATION_MS + 1800,
      );
      setSecondsLeft(30);
      setAiPreview(null);
      setResultSummary(null);
      setShowVsBanner(true);
      const tmr = window.setTimeout(() => setShowVsBanner(false), 1800);
      return () => window.clearTimeout(tmr);
    }
    if (practiceConfig?.isQuickMatch && practiceConfig?.opponent) {
      quickMatchSettledRef.current = false;
      turnTimeoutDispatchedRef.current = null;
      setPracticeStartMs(Date.now());
      setTurnDeadlineAt(Date.now() + TURN_DURATION_MS + 1800);
      setSecondsLeft(30);
      setAiPreview(null);
      setShowVsBanner(true);
      const tmr = window.setTimeout(() => setShowVsBanner(false), 1800);
      return () => window.clearTimeout(tmr);
    }
    turnTimeoutDispatchedRef.current = null;
    setAiPreview(null);
    setTurnDeadlineAt(subMode === 'solo' ? null : Date.now() + TURN_DURATION_MS);
    setSecondsLeft(30);
    return undefined;
  }, [onlineMatch, practiceConfig, subMode]);

  useEffect(() => {
    const unsub = wsClient.onStatusChange(setLocalWsStatus);
    return unsub;
  }, []);

  // Countdown tick for opponent disconnect
  useEffect(() => {
    if (opponentDisconnectSec === null || opponentDisconnectSec <= 0) return;
    const tmr = window.setInterval(() => {
      setOpponentDisconnectSec((s) => (s !== null && s > 0 ? s - 1 : s));
    }, 1000);
    return () => window.clearInterval(tmr);
  }, [opponentDisconnectSec]);

  const lastPocketedKeyRef = useRef<string>('');
  const syncPocketedSnapshot = useCallback(() => {
    const ids = ballsRef.current.filter((b) => b.pocketed).map((b) => b.id);
    const key = ids.join(',');
    if (key !== lastPocketedKeyRef.current) {
      lastPocketedKeyRef.current = key;
      setPocketedSnapshot(ids);
    }
  }, []);

  // Reset practice / quick match rack
  const resetPracticeMatch = useCallback(() => {
    audioEngine.playClick();
    quickMatchSettledRef.current = false;
    turnTimeoutDispatchedRef.current = null;
    ballsRef.current = createRackForVariant(activeVariant);
    setRules(createInitialRulesState('A', activeVariant, localFormat));
    setSimulating(false);
    setResultSummary(null);
    setAiPreview(null);
    setTimeoutFlash(null);
    updateAimAngleLocal(0);
    setPower(0);
    setSpinX(0);
    setSpinY(0);
    setPracticeStartMs(Date.now());
    setTurnDeadlineAt(subMode === 'solo' ? null : Date.now() + TURN_DURATION_MS);
    setSecondsLeft(30);
    syncPocketedSnapshot();
  }, [activeVariant, localFormat, subMode, syncPocketedSnapshot, updateAimAngleLocal]);

  // Listen to WebSocket authoritative events during same-server online match
  useEffect(() => {
    if (!onlineMatch || onlineMatch.firestoreSync) return;
    const unsub = wsClient.subscribe((msg) => {
      const mId = msg.matchId as string | undefined;
      if (mId && mId !== activeMatchIdRef.current) return;

      switch (msg.type) {
        case 'match:state': {
          const m = msg.match as OnlineMatchInit;
          if (!m) return;
          if (typeof m.serverNow === 'number') {
            serverClockOffsetRef.current = m.serverNow - Date.now();
          }
          ballsRef.current = m.balls.map((b) => ({ ...b }));
          setRules({ ...m.rules });
          setSimulating(m.simulating);
          setTurnDeadlineAt(m.turnDeadlineAt ?? m.rules.turnDeadlineAt ?? Date.now() + TURN_DURATION_MS);
          syncPocketedSnapshot();
          break;
        }
        case 'match:aim_update': {
          if (typeof msg.angle === 'number') updateAimAngleLocal(msg.angle);
          if (typeof msg.spinX === 'number') setSpinX(msg.spinX);
          if (typeof msg.spinY === 'number') setSpinY(msg.spinY);
          if (typeof msg.power === 'number') setPower(msg.power);
          if (msg.isBotAim || typeof msg.aiReasonEn === 'string') {
            setAiPreview({
              showGuide: true,
              targetBallId: typeof msg.targetBallId === 'number' ? msg.targetBallId : null,
              reasonEn: String(msg.aiReasonEn || ''),
              reasonId: String(msg.aiReasonId || msg.aiReasonEn || ''),
            });
          }
          break;
        }
        case 'match:cue_placed': {
          const cue = ballsRef.current.find((b) => b.id === 0);
          if (cue && typeof msg.x === 'number' && typeof msg.y === 'number') {
            cue.x = msg.x;
            cue.y = msg.y;
            cue.pocketed = false;
            cue.pocketAnimProgress = 0;
          }
          break;
        }
        case 'match:shot_accepted': {
          const shot = msg.shot as ShotInput;
          const cue = ballsRef.current.find((b) => b.id === 0);
          if (cue) {
            pendingEventsRef.current.push({ type: 'cue', intensity: shot.power, x: cue.x, y: cue.y });
          }
          strikeFlashRef.current = 1;
          audioEngine.playCueHit(shot.power);
          triggerHaptic(settingsRef.current.vibrationEnabled, Math.round(10 + shot.power * 25));
          const curRules = rulesRef.current;
          applyCueShot(
            ballsRef.current,
            shot,
            curRules.headstringOnly,
            getCueStats(
              shot.cueId ||
                (curRules.currentTurn === 'A'
                  ? onlineMatch.playerA.equippedCue
                  : onlineMatch.playerB.equippedCue),
            ),
          );
          localTelemetryRef.current = {
            firstContactBallId: null,
            pocketedBallIds: [],
            railContactAfterFirstHit: false,
            cushionHitCount: 0,
          };
          setAiPreview((prev) => (prev ? { ...prev, showGuide: false } : null));
          setPower(0);
          setSimulating(true);
          break;
        }
        case 'match:snapshot': {
          const serverBalls = msg.balls as BallState[];
          if (Array.isArray(serverBalls)) {
            for (const sb of serverBalls) {
              const lb = ballsRef.current.find((b) => b.id === sb.id);
              if (!lb) continue;
              // Smooth reconciliation toward server authoritative coordinates
              const dist = Math.hypot(sb.x - lb.x, sb.y - lb.y);
              if (dist > 30 || sb.pocketed !== lb.pocketed) {
                lb.x = sb.x;
                lb.y = sb.y;
              } else {
                lb.x += (sb.x - lb.x) * 0.55;
                lb.y += (sb.y - lb.y) * 0.55;
              }
              lb.vx = sb.vx;
              lb.vy = sb.vy;
              lb.pocketed = sb.pocketed;
              lb.pocketAnimProgress = sb.pocketAnimProgress;
              lb.pocketedInPocketId = sb.pocketedInPocketId;
            }
            syncPocketedSnapshot();
          }
          break;
        }
        case 'match:turn_resolved': {
          const serverBalls = msg.balls as BallState[];
          const nextRules = msg.rules as MatchRulesState;
          if (typeof msg.serverNow === 'number') {
            serverClockOffsetRef.current = msg.serverNow - Date.now();
          }
          if (Array.isArray(serverBalls)) {
            ballsRef.current = serverBalls.map((b) => ({ ...b }));
          }
          turnTimeoutDispatchedRef.current = null;
          setRules(nextRules);
          setSimulating(false);
          setSpinX(0);
          setSpinY(0);
          setAiPreview(null);
          setTurnDeadlineAt(
            (typeof msg.turnDeadlineAt === 'number' ? msg.turnDeadlineAt : nextRules.turnDeadlineAt) ??
              Date.now() + TURN_DURATION_MS,
          );
          syncPocketedSnapshot();
          break;
        }
        case 'match:turn_timeout': {
          const nextRules = msg.rules as MatchRulesState;
          if (typeof msg.serverNow === 'number') {
            serverClockOffsetRef.current = msg.serverNow - Date.now();
          }
          turnTimeoutDispatchedRef.current = null;
          setRules(nextRules);
          setSimulating(false);
          setPower(0);
          setSpinX(0);
          setSpinY(0);
          setAiPreview(null);
          setTurnDeadlineAt(
            (typeof msg.turnDeadlineAt === 'number' ? msg.turnDeadlineAt : nextRules.turnDeadlineAt) ??
              Date.now() + TURN_DURATION_MS,
          );
          audioEngine.playNotification();
          setTimeoutFlash(t(settingsRef.current.language, 'timeExpired'));
          window.setTimeout(() => setTimeoutFlash(null), 2200);
          break;
        }
        case 'match:ended': {
          const serverBalls = msg.balls as BallState[];
          const nextRules = msg.rules as MatchRulesState;
          const winnerSlot = msg.winnerSlot as PlayerSlot;
          const winReason = String(msg.winReason || 'Match Complete');
          const duration = Number(msg.duration || 0);
          const rewards = msg.rewards as {
            A: { xpEarned: number; coinsEarned: number; ratingDelta: number; profile: UserProfile };
            B: { xpEarned: number; coinsEarned: number; ratingDelta: number; profile: UserProfile };
          };
          if (Array.isArray(serverBalls)) {
            ballsRef.current = serverBalls.map((b) => ({ ...b }));
          }
          setRules(nextRules);
          setSimulating(false);
          setTurnDeadlineAt(null);
          setAiPreview(null);
          syncPocketedSnapshot();
          wsClient.setActiveReconnectInfo(null);

          const myRew = yourSlot === 'A' ? rewards.A : rewards.B;
          onProfileUpdateRef.current(myRew.profile);

          if (winnerSlot === yourSlot) audioEngine.playVictory();
          else audioEngine.playDefeat();

          setResultSummary({
            isPractice: false,
            matchFormat: localFormat,
            winnerSlot,
            yourSlot,
            winReason,
            durationSec: duration,
            playerA: {
              uid: onlineMatch.playerA.uid,
              username: onlineMatch.playerA.username,
              avatar: onlineMatch.playerA.avatar,
              frame: onlineMatch.playerA.frame,
              shots: nextRules.shotCountA,
              potted: nextRules.pottedCountA,
            },
            playerB: {
              uid: onlineMatch.playerB.uid,
              username: onlineMatch.playerB.username,
              avatar: onlineMatch.playerB.avatar,
              frame: onlineMatch.playerB.frame,
              shots: nextRules.shotCountB,
              potted: nextRules.pottedCountB,
            },
            ...(onlineMatch.playerA2 ? { playerA2: onlineMatch.playerA2 } : {}),
            ...(onlineMatch.playerB2 ? { playerB2: onlineMatch.playerB2 } : {}),
            xpEarned: myRew.xpEarned,
            coinsEarned: myRew.coinsEarned,
            ratingDelta: myRew.ratingDelta,
            rematchRequestedByOpponent: false,
            rematchRequestedByYou: false,
          });
          break;
        }
        case 'match:opponent_disconnected': {
          setOpponentDisconnectSec(Number(msg.countdownSec || 45));
          break;
        }
        case 'match:opponent_reconnected': {
          setOpponentDisconnectSec(null);
          break;
        }
        case 'match:chat_message': {
          const senderUid = String(msg.senderUid || '');
          const bubble: ChatBubble = {
            senderUid,
            senderName: String(msg.senderName || 'Player'),
            text: String(msg.text || ''),
            emote: String(msg.emote || ''),
            timestamp: Number(msg.timestamp || Date.now()),
          };
          const myUid = profileRef.current.uid;
          if (chatMutedRef.current && senderUid !== myUid) break;
          setChatHistory((prev) => [...prev.slice(-24), bubble]);
          if (senderUid !== myUid) {
            audioEngine.playNotification();
            setOpponentBubble(bubble);
            window.setTimeout(() => {
              setOpponentBubble((cur) => (cur?.timestamp === bubble.timestamp ? null : cur));
            }, 3800);
          }
          break;
        }
        case 'match:rematch_requested': {
          setResultSummary((prev) => (prev ? { ...prev, rematchRequestedByOpponent: true } : prev));
          break;
        }
      }
    });
    return unsub;
  }, [onlineMatch, yourSlot, localFormat, syncPocketedSnapshot, updateAimAngleLocal]);

  // Listen to Firestore match document during cross-instance bridged matches
  useEffect(() => {
    if (!onlineMatch || !onlineMatch.firestoreSync) return;

    const unsub = subscribeFirestoreMatch(onlineMatch.matchId, (docData) => {
      const action = docData.lastAction;
      if (action && action.seq > firestoreSeqRef.current) {
        firestoreSeqRef.current = action.seq;
        const isSelfAction = localPublishedSeqsRef.current.has(action.seq);

        if (action.type === 'aim' && !isSelfAction) {
          if (typeof action.angle === 'number') updateAimAngleLocal(action.angle);
          if (typeof action.spinX === 'number') setSpinX(action.spinX);
          if (typeof action.spinY === 'number') setSpinY(action.spinY);
          if (typeof action.power === 'number') setPower(action.power);
          if (typeof action.aiReasonEn === 'string') {
            setAiPreview({
              showGuide: true,
              targetBallId: typeof action.targetBallId === 'number' ? action.targetBallId : null,
              reasonEn: action.aiReasonEn,
              reasonId: action.aiReasonId || action.aiReasonEn,
            });
          }
        } else if (action.type === 'place_cue_ball' && !isSelfAction) {
          const cue = ballsRef.current.find((b) => b.id === 0);
          if (cue && typeof action.x === 'number' && typeof action.y === 'number') {
            cue.x = action.x;
            cue.y = action.y;
            cue.pocketed = false;
            cue.pocketAnimProgress = 0;
          }
        } else if (action.type === 'shot' && !isSelfAction) {
          const shot: ShotInput = {
            angle: Number(action.angle || 0),
            power: Number(action.power || 0.5),
            spinX: Number(action.spinX || 0),
            spinY: Number(action.spinY || 0),
            cueBallPos:
              typeof action.cueBallX === 'number' && typeof action.cueBallY === 'number'
                ? { x: action.cueBallX, y: action.cueBallY }
                : undefined,
          };
          const cue = ballsRef.current.find((b) => b.id === 0);
          if (cue) {
            pendingEventsRef.current.push({ type: 'cue', intensity: shot.power, x: cue.x, y: cue.y });
          }
          strikeFlashRef.current = 1;
          audioEngine.playCueHit(shot.power);
          triggerHaptic(settingsRef.current.vibrationEnabled, Math.round(10 + shot.power * 25));
          const oppCue =
            action.cueId ||
            (action.actorSlot === 'A' ? onlineMatch.playerA.equippedCue : onlineMatch.playerB.equippedCue);
          applyCueShot(ballsRef.current, shot, docData.rules.headstringOnly, getCueStats(oppCue));
          localTelemetryRef.current = {
            firstContactBallId: null,
            pocketedBallIds: [],
            railContactAfterFirstHit: false,
            cushionHitCount: 0,
          };
          setAiPreview((prev) => (prev ? { ...prev, showGuide: false } : null));
          setPower(0);
          setSimulating(true);
        } else if (action.type === 'turn_resolved' && !isSelfAction) {
          ballsRef.current = docData.balls.map((b) => ({ ...b }));
          setRules({ ...docData.rules });
          setSimulating(false);
          setSpinX(0);
          setSpinY(0);
          setAiPreview(null);
          turnTimeoutDispatchedRef.current = null;
          setTurnDeadlineAt(
            docData.rules.turnDeadlineAt ?? action.turnDeadlineAt ?? Date.now() + TURN_DURATION_MS,
          );
          syncPocketedSnapshot();
        } else if (action.type === 'turn_timeout' && !isSelfAction) {
          setRules({ ...docData.rules });
          setSimulating(false);
          setPower(0);
          setSpinX(0);
          setSpinY(0);
          setAiPreview(null);
          turnTimeoutDispatchedRef.current = null;
          setTurnDeadlineAt(
            docData.rules.turnDeadlineAt ?? action.turnDeadlineAt ?? Date.now() + TURN_DURATION_MS,
          );
          audioEngine.playNotification();
          setTimeoutFlash(t(settingsRef.current.language, 'timeExpired'));
          window.setTimeout(() => setTimeoutFlash(null), 2200);
        } else if (action.type === 'chat') {
          const senderUid = String(action.senderUid || '');
          const bubble: ChatBubble = {
            senderUid,
            senderName: String(action.senderName || 'Player'),
            text: String(action.text || ''),
            emote: String(action.emote || ''),
            timestamp: Number(action.timestamp || Date.now()),
          };
          const myUid = profileRef.current.uid;
          if (!chatMutedRef.current || senderUid === myUid) {
            setChatHistory((prev) => [...prev.slice(-24), bubble]);
            if (senderUid !== myUid) {
              audioEngine.playNotification();
              setOpponentBubble(bubble);
              window.setTimeout(() => {
                setOpponentBubble((cur) => (cur?.timestamp === bubble.timestamp ? null : cur));
              }, 3800);
            }
          }
        }
      }

      if (docData.status === 'completed' && !firestoreSettledRef.current) {
        firestoreSettledRef.current = true;
        ballsRef.current = docData.balls.map((b) => ({ ...b }));
        setRules({ ...docData.rules });
        setSimulating(false);
        syncPocketedSnapshot();

        const winnerSlot: PlayerSlot =
          docData.winnerId === onlineMatch.playerA.uid ||
          docData.winnerId === onlineMatch.playerA2?.uid ||
          docData.rules?.winner === 'A'
            ? 'A'
            : 'B';
        const winReason = docData.winReason || docData.rules.winReason || 'Match Complete';
        const dur = Math.max(1, Math.round((Date.now() - firestoreMatchStartMsRef.current) / 1000));
        const won = winnerSlot === yourSlot;

        const curProfile = profileRef.current;
        const oppRating = yourSlot === 'A' ? onlineMatch.playerB.rating : onlineMatch.playerA.rating;
        const myShots = yourSlot === 'A' ? docData.rules.shotCountA : docData.rules.shotCountB;
        const delta = calculateEloDelta(curProfile.rating, oppRating, won);
        const rew = computeMatchRewards(won, onlineMatch.entryFee, myShots);
        const prog = applyXpProgress(curProfile.level, curProfile.xp, rew.xpEarned);

        const nextProfile: UserProfile = {
          ...curProfile,
          level: prog.level,
          xp: prog.xp,
          coins: Math.max(0, curProfile.coins + rew.coinsEarned - onlineMatch.entryFee),
          rating: Math.max(100, curProfile.rating + delta),
          matches: curProfile.matches + 1,
          wins: curProfile.wins + (won ? 1 : 0),
          losses: curProfile.losses + (won ? 0 : 1),
          updatedAt: new Date().toISOString(),
        };
        onProfileUpdateRef.current(nextProfile);

        if (won) audioEngine.playVictory();
        else audioEngine.playDefeat();

        setResultSummary({
          isPractice: false,
          matchFormat: localFormat,
          winnerSlot,
          yourSlot,
          winReason,
          durationSec: dur,
          playerA: {
            uid: onlineMatch.playerA.uid,
            username: onlineMatch.playerA.username,
            avatar: onlineMatch.playerA.avatar,
            frame: onlineMatch.playerA.frame,
            shots: docData.rules.shotCountA,
            potted: docData.rules.pottedCountA,
          },
          playerB: {
            uid: onlineMatch.playerB.uid,
            username: onlineMatch.playerB.username,
            avatar: onlineMatch.playerB.avatar,
            frame: onlineMatch.playerB.frame,
            shots: docData.rules.shotCountB,
            potted: docData.rules.pottedCountB,
          },
          ...(onlineMatch.playerA2 ? { playerA2: onlineMatch.playerA2 } : {}),
          ...(onlineMatch.playerB2 ? { playerB2: onlineMatch.playerB2 } : {}),
          xpEarned: rew.xpEarned,
          coinsEarned: rew.coinsEarned,
          ratingDelta: delta,
          rematchRequestedByOpponent: false,
          rematchRequestedByYou: false,
        });
      }
    });

    return () => unsub();
  }, [onlineMatch, yourSlot, localFormat, syncPocketedSnapshot, updateAimAngleLocal]);

  // Compute seat metadata & bot ownership cleanly
  const pAInfo: OnlineParticipantMeta = onlineMatch
    ? onlineMatch.playerA
    : {
        uid: profile.uid,
        username: subMode === 'local_2p' || subMode === 'local_2v2_pass' ? 'Player 1' : profile.username,
        avatar: profile.avatar,
        frame: profile.frame,
        level: profile.level,
        rating: profile.rating,
        equippedCue: profile.equippedCue,
        equippedTable: profile.equippedTable,
        equippedEffect: profile.equippedEffect,
        connected: true,
      };

  const pBInfo: OnlineParticipantMeta = onlineMatch
    ? onlineMatch.playerB
    : isQuickMatchAi && practiceConfig?.opponent
      ? practiceConfig.opponent
      : {
          uid: 'practice_p2',
          username:
            subMode === 'vs_ai'
              ? `Pro AI (${aiDifficulty === 'pro' ? 'GM' : aiDifficulty === 'semipro' ? 'Semi' : 'Club'})`
              : subMode === 'local_2v2_ai'
                ? 'Zenn AI I'
                : subMode === 'local_2p' || subMode === 'local_2v2_pass'
                  ? 'Player 2'
                  : 'Practice Table',
          avatar: subMode === 'vs_ai' || subMode === 'local_2v2_ai' ? 'avatar_master' : 'avatar_royale',
          frame: subMode === 'vs_ai' || subMode === 'local_2v2_ai' ? 'frame_emerald_gold' : 'frame_bronze',
          level: aiDifficulty === 'pro' ? 40 : 12,
          rating: aiDifficulty === 'pro' ? 2150 : aiDifficulty === 'semipro' ? 1550 : 1100,
          equippedCue:
            subMode === 'vs_ai' || subMode === 'local_2v2_ai'
              ? aiDifficulty === 'pro'
                ? 'cue_legendary'
                : aiDifficulty === 'semipro'
                  ? 'cue_gold'
                  : 'cue_wooden'
              : profile.equippedCue,
          equippedTable: profile.equippedTable,
          equippedEffect: profile.equippedEffect,
          connected: true,
          isBot: subMode === 'vs_ai' || subMode === 'local_2v2_ai',
        };

  const pA2Info: OnlineParticipantMeta | undefined = is2v2
    ? onlineMatch
      ? onlineMatch.playerA2 || {
          uid: 'ai_partner',
          username: 'Ally AI (Pro)',
          avatar: 'avatar_royale',
          frame: 'frame_emerald_gold',
          level: 28,
          rating: 1850,
          equippedCue: 'cue_gold',
          equippedTable: profile.equippedTable,
          equippedEffect: profile.equippedEffect,
          connected: true,
          isBot: true,
        }
      : {
          uid: subMode === 'local_2v2_ai' ? 'ai_partner' : 'local_p3',
          username: subMode === 'local_2v2_ai' ? 'Ally AI (Pro)' : 'Player 3',
          avatar: 'avatar_royale',
          frame: subMode === 'local_2v2_ai' ? 'frame_emerald_gold' : 'frame_bronze',
          level: subMode === 'local_2v2_ai' ? 28 : profile.level,
          rating: subMode === 'local_2v2_ai' ? 1850 : profile.rating,
          equippedCue: subMode === 'local_2v2_ai' ? 'cue_gold' : profile.equippedCue,
          equippedTable: profile.equippedTable,
          equippedEffect: profile.equippedEffect,
          connected: true,
          isBot: subMode === 'local_2v2_ai',
        }
    : undefined;

  const pB2Info: OnlineParticipantMeta | undefined = is2v2
    ? onlineMatch
      ? onlineMatch.playerB2 || {
          uid: 'ai_opponent_2',
          username: 'Zenn AI II',
          avatar: 'avatar_shark',
          frame: 'frame_emerald_gold',
          level: 36,
          rating: 2050,
          equippedCue: 'cue_legendary',
          equippedTable: profile.equippedTable,
          equippedEffect: profile.equippedEffect,
          connected: true,
          isBot: true,
        }
      : {
          uid: subMode === 'local_2v2_ai' ? 'ai_opponent_2' : 'local_p4',
          username: subMode === 'local_2v2_ai' ? 'Zenn AI II' : 'Player 4',
          avatar: 'avatar_shark',
          frame: subMode === 'local_2v2_ai' ? 'frame_emerald_gold' : 'frame_bronze',
          level: subMode === 'local_2v2_ai' ? 36 : profile.level,
          rating: subMode === 'local_2v2_ai' ? 2050 : profile.rating,
          equippedCue: subMode === 'local_2v2_ai' ? 'cue_legendary' : profile.equippedCue,
          equippedTable: profile.equippedTable,
          equippedEffect: profile.equippedEffect,
          connected: true,
          isBot: subMode === 'local_2v2_ai',
        }
    : undefined;

  const activeSeatIndex = rules.activeSeatIndex ?? (rules.currentTurn === 'A' ? 0 : 1);
  const seatsMeta: Array<OnlineParticipantMeta | undefined> = [pAInfo, pBInfo, pA2Info, pB2Info];
  const activeShooterMeta = seatsMeta[activeSeatIndex] || (rules.currentTurn === 'A' ? pAInfo : pBInfo);
  const activeCueId = activeShooterMeta.equippedCue || profile.equippedCue;
  const activeTableId = profile.equippedTable || pAInfo.equippedTable;
  const activeEffectId = activeShooterMeta.equippedEffect || profile.equippedEffect;

  const isLocalBotTurn =
    !isOnline &&
    ((subMode === 'vs_ai' && rules.currentTurn === 'B') ||
      (subMode === 'local_2v2_ai' && activeSeatIndex !== 0));
  const isFirestoreHostBotTurn = Boolean(
    isOnline &&
      onlineMatch?.firestoreSync &&
      yourSeatIndex === 0 &&
      is2v2 &&
      activeShooterMeta?.isBot,
  );

  const seatsInfoRef = useRef({
    pAInfo,
    pBInfo,
    pA2Info,
    pB2Info,
    activeSeatIndex,
    activeShooterIsBot: Boolean(activeShooterMeta?.isBot),
  });
  seatsInfoRef.current = {
    pAInfo,
    pBInfo,
    pA2Info,
    pB2Info,
    activeSeatIndex,
    activeShooterIsBot: Boolean(activeShooterMeta?.isBot),
  };

  // Fixed-timestep Physics Simulation Loop when balls are moving
  useEffect(() => {
    if (!simulating) return;

    let rafId = 0;
    let lastTs = performance.now();
    let accumulator = 0;

    const tick = (now: number) => {
      const frameDt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      accumulator += frameDt;

      let stepped = false;
      while (accumulator >= PHYSICS_PARAMS.fixedDt) {
        const events = stepPhysicsFrame(ballsRef.current, localTelemetryRef.current, PHYSICS_PARAMS.fixedDt);
        accumulator -= PHYSICS_PARAMS.fixedDt;
        stepped = true;

        for (const ev of events) {
          pendingEventsRef.current.push(ev);
          if (ev.type === 'ball') audioEngine.playBallCollision(ev.intensity);
          else if (ev.type === 'cushion') audioEngine.playCushionHit(ev.intensity);
          else if (ev.type === 'pocket') {
            audioEngine.playPocketDrop();
            triggerHaptic(settingsRef.current.vibrationEnabled, 20);
          }
        }
      }

      if (stepped) {
        syncPocketedSnapshot();
      }

      if (!areBallsMoving(ballsRef.current)) {
        const curRules = rulesRef.current;
        const sm = seatsInfoRef.current;
        if (!isOnline) {
          // Practice / Solo / 2P / 2v2 / VS Pro AI rules resolution
          setSimulating(false);
          const nextRules = evaluateShotOutcome(curRules, localTelemetryRef.current, ballsRef.current);

          // In Solo Practice, keep active turn on player A unless game over
          if (subMode === 'solo' && nextRules.phase !== 'gameover') {
            nextRules.currentTurn = 'A';
            nextRules.activeSeatIndex = 0;
          }

          const cue = ballsRef.current.find((b) => b.id === 0);
          if (cue && cue.pocketed && nextRules.phase !== 'gameover') {
            const safe = findSafeCueBallSpot(ballsRef.current, nextRules.headstringOnly);
            cue.x = safe.x;
            cue.y = safe.y;
            cue.vx = 0;
            cue.vy = 0;
            cue.pocketed = false;
            cue.pocketAnimProgress = 0;
            cue.pocketedInPocketId = null;
          }

          setRules(nextRules);
          setSpinX(0);
          setSpinY(0);
          setAiPreview(null);
          turnTimeoutDispatchedRef.current = null;
          if (nextRules.phase !== 'gameover') {
            setTurnDeadlineAt(subMode === 'solo' ? null : Date.now() + TURN_DURATION_MS);
            setSecondsLeft(30);
          } else {
            setTurnDeadlineAt(null);
          }
          syncPocketedSnapshot();

          if (nextRules.phase === 'gameover' && nextRules.winner) {
            if (nextRules.winner === 'A') audioEngine.playVictory();
            else audioEngine.playDefeat();
            const dur = Math.max(1, Math.round((Date.now() - practiceStartMsRef.current) / 1000));
            const wonQuick = nextRules.winner === 'A';
            const fallbackRew = isQuickMatchAi
              ? computeMatchRewards(wonQuick, quickMatchFee, nextRules.shotCountA)
              : { coinsEarned: 0, xpEarned: 0 };
            const fallbackDelta = isQuickMatchAi
              ? calculateEloDelta(profileRef.current.rating, sm.pBInfo.rating, wonQuick)
              : 0;

            setResultSummary({
              isPractice: !isQuickMatchAi,
              matchFormat: localFormat,
              winnerSlot: nextRules.winner,
              yourSlot: 'A',
              winReason: nextRules.winReason || `${activeVariant === '9ball' ? '9 Ball' : '8 Ball'} completed!`,
              durationSec: dur,
              playerA: {
                uid: sm.pAInfo.uid,
                username: sm.pAInfo.username,
                avatar: sm.pAInfo.avatar,
                frame: sm.pAInfo.frame,
                shots: nextRules.shotCountA,
                potted: nextRules.pottedCountA,
              },
              playerB: {
                uid: sm.pBInfo.uid,
                username: sm.pBInfo.username,
                avatar: sm.pBInfo.avatar,
                frame: sm.pBInfo.frame,
                shots: nextRules.shotCountB,
                potted: nextRules.pottedCountB,
              },
              ...(is2v2 && sm.pA2Info ? { playerA2: sm.pA2Info } : {}),
              ...(is2v2 && sm.pB2Info ? { playerB2: sm.pB2Info } : {}),
              xpEarned: fallbackRew.xpEarned,
              coinsEarned: fallbackRew.coinsEarned,
              ratingDelta: fallbackDelta,
              rematchRequestedByOpponent: false,
              rematchRequestedByYou: false,
            });

            if (isQuickMatchAi && !quickMatchSettledRef.current && onSettleQuickMatchRef.current) {
              quickMatchSettledRef.current = true;
              void onSettleQuickMatchRef
                .current({
                  won: wonQuick,
                  entryFee: quickMatchFee,
                  opponent: sm.pBInfo,
                  shots: nextRules.shotCountA,
                  durationSec: dur,
                })
                .then((settled) => {
                  setResultSummary((prev) =>
                    prev
                      ? {
                          ...prev,
                          xpEarned: settled.xpEarned,
                          coinsEarned: settled.coinsEarned,
                          ratingDelta: settled.ratingDelta,
                        }
                      : prev,
                  );
                })
                .catch(() => {});
            }
          }
          return;
        }
        if (isOnline && onlineMatch?.firestoreSync) {
          setSimulating(false);
          const shouldPublishResolution = is2v2
            ? sm.activeSeatIndex === yourSeatIndex || (yourSeatIndex === 0 && sm.activeShooterIsBot)
            : curRules.currentTurn === yourSlot;

          if (shouldPublishResolution) {
            const nextRules = evaluateShotOutcome(curRules, localTelemetryRef.current, ballsRef.current);
            const cue = ballsRef.current.find((b) => b.id === 0);
            if (cue && cue.pocketed && nextRules.phase !== 'gameover') {
              const safe = findSafeCueBallSpot(ballsRef.current, nextRules.headstringOnly);
              cue.x = safe.x;
              cue.y = safe.y;
              cue.vx = 0;
              cue.vy = 0;
              cue.pocketed = false;
              cue.pocketAnimProgress = 0;
              cue.pocketedInPocketId = null;
            }
            const nextDeadline = Date.now() + TURN_DURATION_MS;
            const rulesWithTimer: MatchRulesState = {
              ...nextRules,
              turnDeadlineAt: nextRules.phase === 'gameover' ? null : nextDeadline,
            };
            const nextBalls = ballsRef.current.map((b) => ({ ...b }));
            setRules(rulesWithTimer);
            setSpinX(0);
            setSpinY(0);
            setAiPreview(null);
            turnTimeoutDispatchedRef.current = null;
            setTurnDeadlineAt(nextRules.phase === 'gameover' ? null : nextDeadline);
            syncPocketedSnapshot();

            const nextSeq = firestoreSeqRef.current + 1;
            firestoreSeqRef.current = nextSeq;
            localPublishedSeqsRef.current.add(nextSeq);
            const isOver = rulesWithTimer.phase === 'gameover' && Boolean(rulesWithTimer.winner);
            const winnerId =
              isOver && rulesWithTimer.winner
                ? rulesWithTimer.winner === 'A'
                  ? onlineMatch.playerA.uid
                  : onlineMatch.playerB.uid
                : '';

            void pushFirestoreMatchAction(onlineMatch.matchId, {
              currentTurn: rulesWithTimer.currentTurn,
              seq: nextSeq,
              balls: nextBalls,
              rules: rulesWithTimer,
              ...(isOver
                ? {
                    status: 'completed',
                    winnerId,
                    winReason: rulesWithTimer.winReason || 'Match Complete',
                    endedAt: new Date().toISOString(),
                  }
                : {}),
              lastAction: {
                type: 'turn_resolved',
                actorSlot: curRules.currentTurn,
                seq: nextSeq,
                turnDeadlineAt: rulesWithTimer.phase === 'gameover' ? undefined : nextDeadline,
                timestamp: Date.now(),
              },
            }).catch(() => {});
          }
          return;
        }
        // In server-authoritative WS online mode, keep rendering final settle until server emits match:turn_resolved
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    simulating,
    isOnline,
    isQuickMatchAi,
    quickMatchFee,
    onlineMatch,
    yourSlot,
    yourSeatIndex,
    is2v2,
    subMode,
    localFormat,
    activeVariant,
    syncPocketedSnapshot,
  ]);

  // Synchronized 30-second Turn Clock & Auto Turn Timeout
  useEffect(() => {
    const timerActive =
      subMode !== 'solo' &&
      rules.phase !== 'gameover' &&
      !simulating &&
      !showVsBanner &&
      !resultSummary &&
      turnDeadlineAt !== null;

    if (!timerActive) return undefined;

    const tickTimer = () => {
      const syncedNow = Date.now() + serverClockOffsetRef.current;
      const remMs = turnDeadlineAt - syncedNow;
      const sec = Math.max(0, Math.ceil(remMs / 1000));
      setSecondsLeft(sec);

      if (remMs > 0) return;

      const curRules = rulesRef.current;
      if (curRules.phase === 'gameover') return;
      if (turnTimeoutDispatchedRef.current === curRules.turnNumber) return;

      if (!isOnline) {
        turnTimeoutDispatchedRef.current = curRules.turnNumber;
        const nextRules = evaluateTurnTimeout(curRules);
        const nextDeadline = Date.now() + TURN_DURATION_MS;
        setRules(nextRules);
        setPower(0);
        setSpinX(0);
        setSpinY(0);
        setAiPreview(null);
        setTurnDeadlineAt(nextDeadline);
        setSecondsLeft(30);
        audioEngine.playNotification();
        setTimeoutFlash(t(settingsRef.current.language, 'timeExpired'));
        window.setTimeout(() => setTimeoutFlash(null), 2200);
        return;
      }

      if (onlineMatch?.firestoreSync) {
        const sm = seatsInfoRef.current;
        const isActiveOwner = is2v2
          ? sm.activeSeatIndex === yourSeatIndex || (yourSeatIndex === 0 && sm.activeShooterIsBot)
          : curRules.currentTurn === yourSlot;
        const hostFallbackReady = yourSeatIndex === 0 && remMs <= -1200;
        if (!isActiveOwner && !hostFallbackReady) return;

        turnTimeoutDispatchedRef.current = curRules.turnNumber;
        const nextDeadline = Date.now() + TURN_DURATION_MS;
        const nextRules: MatchRulesState = {
          ...evaluateTurnTimeout(curRules),
          turnDeadlineAt: nextDeadline,
        };
        setRules(nextRules);
        setPower(0);
        setSpinX(0);
        setSpinY(0);
        setAiPreview(null);
        setTurnDeadlineAt(nextDeadline);
        setSecondsLeft(30);
        audioEngine.playNotification();
        setTimeoutFlash(t(settingsRef.current.language, 'timeExpired'));
        window.setTimeout(() => setTimeoutFlash(null), 2200);

        const nextSeq = firestoreSeqRef.current + 1;
        firestoreSeqRef.current = nextSeq;
        localPublishedSeqsRef.current.add(nextSeq);
        void pushFirestoreMatchAction(onlineMatch.matchId, {
          currentTurn: nextRules.currentTurn,
          seq: nextSeq,
          rules: nextRules,
          lastAction: {
            type: 'turn_timeout',
            actorSlot: curRules.currentTurn,
            seq: nextSeq,
            turnDeadlineAt: nextDeadline,
            timestamp: Date.now(),
          },
        }).catch(() => {});
      }
    };

    tickTimer();
    const id = window.setInterval(tickTimer, 200);
    return () => window.clearInterval(id);
  }, [
    subMode,
    rules.phase,
    rules.turnNumber,
    simulating,
    showVsBanner,
    resultSummary,
    turnDeadlineAt,
    isOnline,
    onlineMatch,
    is2v2,
    yourSeatIndex,
    yourSlot,
  ]);

  // Pro Computer AI Turn Loop (Comfortable natural pace + visible aim preview + educational strategy reason)
  useEffect(() => {
    if ((!isLocalBotTurn && !isFirestoreHostBotTurn) || simulating || showVsBanner || rules.phase === 'gameover') {
      return undefined;
    }

    let cancelled = false;
    let rafId = 0;
    let shootHoldTimer = 0;
    const effectiveAiDifficulty = subMode === 'local_2v2_ai' || isOnline ? 'pro' : aiDifficulty;
    const aiCueId =
      activeCueId ||
      (effectiveAiDifficulty === 'pro'
        ? 'cue_legendary'
        : effectiveAiDifficulty === 'semipro'
          ? 'cue_gold'
          : 'cue_wooden');

    setAiPreview({
      showGuide: false,
      targetBallId: null,
      reasonEn: t('en', 'aiReadingTable'),
      reasonId: t('id', 'aiReadingTable'),
    });

    const thinkTimer = window.setTimeout(() => {
      if (cancelled) return;
      const curRules = rulesRef.current;

      if (curRules.ballInHand) {
        const spot = chooseAiCueBallPlacement(ballsRef.current, curRules, effectiveAiDifficulty);
        const cue = ballsRef.current.find((b) => b.id === 0);
        if (cue) {
          cue.x = spot.x;
          cue.y = spot.y;
          cue.pocketed = false;
          cue.pocketAnimProgress = 0;
        }
      }

      const plan = computeAiShotPlan(ballsRef.current, curRules, effectiveAiDifficulty);
      const aiShot = plan.shot;
      setAiPreview({
        showGuide: true,
        targetBallId: plan.targetBallId,
        reasonEn: plan.reasonEn,
        reasonId: plan.reasonId,
      });

      if (isFirestoreHostBotTurn && onlineMatch) {
        const nextSeq = firestoreSeqRef.current + 1;
        firestoreSeqRef.current = nextSeq;
        localPublishedSeqsRef.current.add(nextSeq);
        void pushFirestoreMatchAction(onlineMatch.matchId, {
          seq: nextSeq,
          lastAction: {
            type: 'aim',
            actorSlot: curRules.currentTurn,
            seq: nextSeq,
            angle: aiShot.angle,
            spinX: aiShot.spinX,
            spinY: aiShot.spinY,
            power: aiShot.power,
            targetBallId: plan.targetBallId ?? undefined,
            aiReasonEn: plan.reasonEn,
            aiReasonId: plan.reasonId,
            timestamp: Date.now(),
          },
        }).catch(() => {});
      }

      const startAngle = aimAngleRef.current;
      let angleDelta = aiShot.angle - startAngle;
      while (angleDelta > Math.PI) angleDelta -= Math.PI * 2;
      while (angleDelta < -Math.PI) angleDelta += Math.PI * 2;

      const animStart = performance.now();
      const animDuration = 780;

      const stepAiAim = (now: number) => {
        if (cancelled) return;
        const p = Math.min(1, (now - animStart) / animDuration);
        const eased = 1 - Math.pow(1 - p, 3);
        updateAimAngleLocal(startAngle + angleDelta * eased);
        setPower(p < 0.78 ? (p / 0.78) * aiShot.power : aiShot.power);
        setSpinX(aiShot.spinX);
        setSpinY(aiShot.spinY);

        if (p < 1) {
          rafId = requestAnimationFrame(stepAiAim);
        } else {
          // Comfortable 650ms hold so players see the ghost ball & read why before AI shoots
          shootHoldTimer = window.setTimeout(() => {
            if (cancelled) return;
            const latestRules = rulesRef.current;
            if (latestRules.phase === 'gameover') return;
            const cue = ballsRef.current.find((b) => b.id === 0);
            if (cue) {
              pendingEventsRef.current.push({ type: 'cue', intensity: aiShot.power, x: cue.x, y: cue.y });
            }
            strikeFlashRef.current = 1;
            audioEngine.playCueHit(aiShot.power);

            if (isFirestoreHostBotTurn && onlineMatch) {
              const nextSeq = firestoreSeqRef.current + 1;
              firestoreSeqRef.current = nextSeq;
              localPublishedSeqsRef.current.add(nextSeq);
              const botShotWithCue: ShotInput = {
                ...aiShot,
                cueId: aiCueId,
                ...(latestRules.ballInHand && cue ? { cueBallPos: { x: cue.x, y: cue.y } } : {}),
              };
              void pushFirestoreMatchAction(onlineMatch.matchId, {
                seq: nextSeq,
                lastAction: buildShotAction(latestRules.currentTurn, nextSeq, botShotWithCue),
              }).catch(() => {});
            }

            applyCueShot(ballsRef.current, aiShot, latestRules.headstringOnly, getCueStats(aiCueId));
            localTelemetryRef.current = {
              firstContactBallId: null,
              pocketedBallIds: [],
              railContactAfterFirstHit: false,
              cushionHitCount: 0,
            };
            setAiPreview((prev) => (prev ? { ...prev, showGuide: false } : null));
            setPower(0);
            setSimulating(true);
          }, 650);
        }
      };

      rafId = requestAnimationFrame(stepAiAim);
    }, 1050);

    return () => {
      cancelled = true;
      window.clearTimeout(thinkTimer);
      if (shootHoldTimer) window.clearTimeout(shootHoldTimer);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    isLocalBotTurn,
    isFirestoreHostBotTurn,
    rules.turnNumber,
    rules.currentTurn,
    activeSeatIndex,
    rules.phase,
    rules.isBreakShot,
    rules.ballInHand,
    subMode,
    aiDifficulty,
    activeCueId,
    isOnline,
    onlineMatch,
    simulating,
    showVsBanner,
    updateAimAngleLocal,
  ]);

  const isBotTurn = isLocalBotTurn || isFirestoreHostBotTurn;
  const canShoot =
    !simulating &&
    !showVsBanner &&
    rules.phase !== 'gameover' &&
    !isBotTurn &&
    (!isOnline || (is2v2 ? activeSeatIndex === yourSeatIndex : rules.currentTurn === yourSlot));

  const handleAimChange = useCallback(
    (nextAngle: number) => {
      updateAimAngleLocal(nextAngle);
      if (isOnline && onlineMatch && canShoot) {
        if (onlineMatch.firestoreSync) {
          const now = Date.now();
          if (now - firestoreLastAimAtRef.current < 260) return;
          firestoreLastAimAtRef.current = now;
          const nextSeq = firestoreSeqRef.current + 1;
          firestoreLastAimAtRef.current = now;
          firestoreSeqRef.current = nextSeq;
          localPublishedSeqsRef.current.add(nextSeq);
          void pushFirestoreMatchAction(onlineMatch.matchId, {
            seq: nextSeq,
            lastAction: {
              type: 'aim',
              actorSlot: yourSlot,
              seq: nextSeq,
              angle: nextAngle,
              spinX,
              spinY,
              power,
              timestamp: now,
            },
          }).catch(() => {});
          return;
        }

        wsClient.send({
          type: 'match:aim',
          matchId: onlineMatch.matchId,
          angle: nextAngle,
          spinX,
          spinY,
          power,
        });
      }
    },
    [isOnline, onlineMatch, canShoot, yourSlot, spinX, spinY, power, updateAimAngleLocal],
  );

  // Desktop keyboard precision micro-aiming (ArrowLeft/ArrowRight, Shift = ultra-fine)
  useEffect(() => {
    if (!canShoot || simulating) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleAimChange(aimAngleRef.current - (e.shiftKey ? 0.0018 : 0.006));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleAimChange(aimAngleRef.current + (e.shiftKey ? 0.0018 : 0.006));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canShoot, simulating, handleAimChange]);

  const fineHoldTimerRef = useRef<number | null>(null);
  const stopFineHold = useCallback(() => {
    if (fineHoldTimerRef.current !== null) {
      window.clearInterval(fineHoldTimerRef.current);
      fineHoldTimerRef.current = null;
    }
  }, []);
  useEffect(() => stopFineHold, [stopFineHold]);

  const startFineHold = (dir: -1 | 1) => {
    if (!canShoot) return;
    stopFineHold();
    audioEngine.unlock();
    audioEngine.playAimTick();
    handleAimChange(aimAngleRef.current + dir * 0.005);
    fineHoldTimerRef.current = window.setInterval(() => {
      handleAimChange(aimAngleRef.current + dir * 0.0045);
    }, 55);
  };

  const handlePlaceCueBall = (x: number, y: number) => {
    if (isOnline && onlineMatch && canShoot && rules.ballInHand) {
      if (onlineMatch.firestoreSync) {
        const cue = ballsRef.current.find((b) => b.id === 0);
        if (cue) {
          cue.x = x;
          cue.y = y;
          cue.pocketed = false;
          cue.pocketAnimProgress = 0;
        }
        const nextSeq = firestoreSeqRef.current + 1;
        firestoreSeqRef.current = nextSeq;
        localPublishedSeqsRef.current.add(nextSeq);
        void pushFirestoreMatchAction(onlineMatch.matchId, {
          seq: nextSeq,
          lastAction: {
            type: 'place_cue_ball',
            actorSlot: yourSlot,
            seq: nextSeq,
            x,
            y,
            timestamp: Date.now(),
          },
        }).catch(() => {});
        return;
      }

      wsClient.send({
        type: 'match:place_cue_ball',
        matchId: onlineMatch.matchId,
        x,
        y,
      });
    }
  };

  const handleShoot = (shotPower: number) => {
    if (!canShoot) return;
    const cue = ballsRef.current.find((b) => b.id === 0);
    if (!cue) return;

    const shot: ShotInput = {
      angle: aimAngleRef.current,
      power: shotPower,
      spinX,
      spinY,
      cueBallPos: rules.ballInHand ? { x: cue.x, y: cue.y } : undefined,
      cueId: activeCueId,
    };

    if (isOnline && onlineMatch && !onlineMatch.firestoreSync) {
      wsClient.send({
        type: 'match:shot',
        matchId: onlineMatch.matchId,
        ...shot,
      });
    } else {
      if (isOnline && onlineMatch?.firestoreSync) {
        const nextSeq = firestoreSeqRef.current + 1;
        firestoreSeqRef.current = nextSeq;
        localPublishedSeqsRef.current.add(nextSeq);
        void pushFirestoreMatchAction(onlineMatch.matchId, {
          seq: nextSeq,
          lastAction: buildShotAction(yourSlot, nextSeq, shot),
        }).catch(() => {});
      }

      setAiPreview(null);
      pendingEventsRef.current.push({ type: 'cue', intensity: shotPower, x: cue.x, y: cue.y });
      strikeFlashRef.current = 1;
      audioEngine.playCueHit(shotPower);
      triggerHaptic(settings.vibrationEnabled, Math.round(10 + shotPower * 25));
      applyCueShot(ballsRef.current, shot, rules.headstringOnly, getCueStats(activeCueId));
      localTelemetryRef.current = {
        firstContactBallId: null,
        pocketedBallIds: [],
        railContactAfterFirstHit: false,
        cushionHitCount: 0,
      };
      setSimulating(true);
    }
  };

  const sendChat = (text: string, emote = '') => {
    if (!onlineMatch) return;
    if (onlineMatch.firestoreSync) {
      const nextSeq = firestoreSeqRef.current + 1;
      firestoreSeqRef.current = nextSeq;
      void pushFirestoreMatchAction(onlineMatch.matchId, {
        seq: nextSeq,
        lastAction: {
          type: 'chat',
          actorSlot: yourSlot,
          seq: nextSeq,
          text,
          emote,
          senderUid: profile.uid,
          senderName: profile.username,
          timestamp: Date.now(),
        },
      }).catch(() => {});
      return;
    }

    wsClient.send({
      type: 'match:chat',
      matchId: onlineMatch.matchId,
      text,
      emote,
    });
  };

  const currentSuit: BallSuit = getPlayerGroup(rules, rules.currentTurn);
  const currentTargetNumber =
    activeVariant === '9ball'
      ? rules.targetBallNumber ?? getLowestObjectBallNumber(ballsRef.current)
      : null;

  const renderRemainingBalls = (suit: BallSuit, isSlotTurn: boolean) => {
    if (activeVariant === '9ball') {
      const remaining9 = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter(
        (n) => !pocketedSnapshot.includes(n),
      );
      return (
        <div className="flex items-center gap-0.5 sm:gap-1 bg-black/45 px-2 py-1 rounded-full border border-white/10">
          {remaining9.slice(0, 7).map((n) => {
            const color = BALL_COLORS[n]?.base || '#fff';
            const isTarget = isSlotTurn && n === currentTargetNumber;
            return (
              <span
                key={n}
                title={`Ball ${n}`}
                className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[8px] font-extrabold shadow-sm ${
                  isTarget ? 'ring-2 ring-amber-400 scale-110' : 'border border-white/30 opacity-85'
                }`}
                style={{
                  background:
                    n === 9
                      ? `linear-gradient(to bottom, #f8fafc 22%, ${color} 22%, ${color} 78%, #f8fafc 78%)`
                      : color,
                  color: n === 9 || n === 1 ? '#09090b' : '#fff',
                }}
              >
                {n}
              </span>
            );
          })}
        </div>
      );
    }

    if (!suit) {
      return (
        <div className="flex items-center gap-1 bg-black/45 px-2 py-1 rounded-full border border-white/10">
          {[1, 2, 3, 4, 5, 6, 7].map((slotIdx) => (
            <span
              key={slotIdx}
              className="w-3.5 h-3.5 rounded-full bg-slate-900/95 border border-white/15 shadow-inner"
            />
          ))}
        </div>
      );
    }
    const nums = suit === 'solid' ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15];
    const remaining = nums.filter((n) => !pocketedSnapshot.includes(n));
    if (remaining.length === 0 && !pocketedSnapshot.includes(8)) {
      return (
        <div className="flex items-center gap-1.5 bg-black/45 px-2.5 py-1 rounded-full border border-amber-400/50">
          <span className="w-4 h-4 rounded-full bg-zinc-950 border border-white/60 text-[9px] font-extrabold flex items-center justify-center text-white shadow">
            8
          </span>
          <span className="text-[10px] font-bold text-amber-300">8 Ball</span>
        </div>
      );
    }
    return (
      <div className="flex items-center gap-1 bg-black/45 px-2 py-1 rounded-full border border-white/15">
        {nums.map((n) => {
          const isPocketed = pocketedSnapshot.includes(n);
          if (isPocketed) {
            return (
              <span
                key={n}
                className="w-3.5 h-3.5 rounded-full bg-slate-950/90 border border-white/10 shadow-inner"
              />
            );
          }
          const color = BALL_COLORS[n]?.base || '#fff';
          return (
            <span
              key={n}
              title={`Ball ${n}`}
              className="w-3.5 h-3.5 rounded-full border border-white/35 flex items-center justify-center text-[8px] font-extrabold shadow-sm"
              style={{
                background:
                  n > 8
                    ? `linear-gradient(to bottom, #f8fafc 22%, ${color} 22%, ${color} 78%, #f8fafc 78%)`
                    : color,
                color: n <= 8 ? '#fff' : '#09090b',
              }}
            >
              {n}
            </span>
          );
        })}
      </div>
    );
  };

  const lang = settings.language;
  const turnBanner =
    rules.phase === 'gameover'
      ? rules.winReason || 'Game Over'
      : isOnline
        ? is2v2
          ? activeSeatIndex === yourSeatIndex
            ? rules.ballInHand
              ? t(lang, 'ballInHand')
              : t(lang, 'yourTurn')
            : `${activeShooterMeta.username}${rules.currentTurn === yourSlot ? ' (Ally)' : ''}`
          : rules.currentTurn === yourSlot
            ? rules.ballInHand
              ? t(lang, 'ballInHand')
              : t(lang, 'yourTurn')
            : t(lang, 'opponentTurn')
        : subMode === 'local_2v2_ai'
          ? activeSeatIndex === 0
            ? rules.ballInHand
              ? t(lang, 'ballInHand')
              : rules.isBreakShot
                ? t(lang, 'breakShot')
                : t(lang, 'yourTurn')
            : `${activeShooterMeta.username} Turn`
          : subMode === 'local_2v2_pass'
            ? `${activeShooterMeta.username} · Team ${rules.currentTurn}${rules.ballInHand ? ' · Ball in Hand' : ''}`
            : subMode === 'vs_ai'
              ? rules.currentTurn === 'B'
                ? t(lang, 'computerTurn')
                : rules.ballInHand
                  ? t(lang, 'ballInHand')
                  : rules.isBreakShot
                    ? t(lang, 'breakShot')
                    : t(lang, 'yourTurn')
              : subMode === 'local_2p'
                ? `Player ${rules.currentTurn} Turn${rules.ballInHand ? ' · Ball in Hand' : ''}`
                : rules.ballInHand
                  ? t(lang, 'ballInHand')
                  : rules.isBreakShot
                    ? t(lang, 'breakShot')
                    : t(lang, 'yourTurn');

  const ownedTables = SHOP_CATALOG.filter(
    (item) =>
      item.category === 'table' &&
      (item.price === 0 || profile.ownedItems.includes(item.id)),
  );
  const ownedCues = SHOP_CATALOG.filter(
    (item) =>
      item.category === 'cue' &&
      (item.price === 0 || profile.ownedItems.includes(item.id)),
  );

  const pocketedObjectBalls = pocketedSnapshot.filter((id) => id > 0);
  const potAmount = onlineMatch?.entryFee
    ? onlineMatch.entryFee * (is2v2 ? 4 : 2)
    : isQuickMatchAi && quickMatchFee > 0
      ? quickMatchFee * 2
      : 0;

  return (
    <div
      className="h-screen w-screen text-slate-100 flex flex-col overflow-hidden select-none"
      style={{
        background:
          'radial-gradient(circle at 50% 44%, #1d4ed8 0%, #173482 52%, #0b1b4a 100%)',
      }}
    >
      {/* Championship Tournament Top HUD */}
      <header className="relative z-20 px-2 sm:px-4 py-1.5 bg-gradient-to-b from-[#1e3a8a]/95 to-[#0f2459]/95 border-b-2 border-yellow-400/55 shadow-xl flex items-center justify-between gap-1.5 sm:gap-2 shrink-0">
        {/* Left: Exit + Team A Framed Card */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            aria-label="Exit to Main Menu"
            onClick={() => {
              audioEngine.playClick();
              if (isOnline && rules.phase !== 'gameover' && onlineMatch) {
                if (onlineMatch.firestoreSync) {
                  const winnerUid = yourSlot === 'A' ? onlineMatch.playerB.uid : onlineMatch.playerA.uid;
                  const nextSeq = firestoreSeqRef.current + 1;
                  void pushFirestoreMatchAction(onlineMatch.matchId, {
                    status: 'completed',
                    winnerId: winnerUid,
                    winReason: 'Opponent conceded the match.',
                    endedAt: new Date().toISOString(),
                    seq: nextSeq,
                    lastAction: {
                      type: 'concede',
                      actorSlot: yourSlot,
                      seq: nextSeq,
                      timestamp: Date.now(),
                    },
                  }).catch(() => {});
                } else {
                  wsClient.send({ type: 'match:concede', matchId: onlineMatch.matchId });
                }
              }
              wsClient.setActiveReconnectInfo(null);
              onExitToMenu();
            }}
            className="p-2 sm:p-2.5 rounded-xl neu-btn-crimson shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div
            data-testid="team-a-hud"
            className={`flex items-center gap-2 px-2 sm:px-2.5 py-1 rounded-2xl border-2 transition-all min-w-0 ${
              rules.currentTurn === 'A'
                ? 'bg-blue-700/95 border-yellow-300 shadow-[0_0_16px_rgba(250,204,21,0.35)]'
                : 'bg-[#0c1e4d]/85 border-white/20 opacity-75'
            }`}
          >
            <div className="hidden sm:flex flex-col items-start gap-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-0.5 text-[10px] font-mono-tabular font-extrabold text-yellow-300">
                  <Star className="w-3 h-3 fill-yellow-400 text-yellow-400" />
                  <span>{activeSeatIndex === 2 && pA2Info ? pA2Info.level : pAInfo.level}</span>
                </span>
                <span className="text-xs font-bold text-white truncate max-w-[120px]">
                  {is2v2 && pA2Info
                    ? activeSeatIndex === 2
                      ? `${pA2Info.username} (A2)`
                      : `${pAInfo.username} · Team A`
                    : pAInfo.username}
                </span>
              </div>
              {renderRemainingBalls(rules.groupA, rules.currentTurn === 'A')}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <div className={is2v2 && activeSeatIndex === 0 ? 'ring-2 ring-yellow-300 rounded-full' : ''}>
                <PlayerAvatar avatarId={pAInfo.avatar} frameId={pAInfo.frame} username={pAInfo.username} size="sm" />
              </div>
              {is2v2 && pA2Info && (
                <div className={activeSeatIndex === 2 ? 'ring-2 ring-yellow-300 rounded-full' : 'opacity-80'}>
                  <PlayerAvatar avatarId={pA2Info.avatar} frameId={pA2Info.frame} username={pA2Info.username} size="sm" />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Center: Gold Pot Medallion + 30s Turn Clock + Live Turn Status */}
        <div className="flex flex-col items-center text-center min-w-0 px-1.5 sm:px-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-1.5 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-xl bg-white text-slate-900 border-2 border-yellow-400 shadow-lg">
              <Coins className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="font-mono-tabular font-black text-[11px] sm:text-xs text-slate-900">
                {potAmount > 0
                  ? potAmount.toLocaleString()
                  : `${activeVariant === '9ball' ? '9 BALL' : '8 BALL'}${is2v2 ? ' 2v2' : ''}`}
              </span>
            </div>

            {subMode !== 'solo' && rules.phase !== 'gameover' && (
              <div
                data-testid="turn-timer"
                aria-label={t(lang, 'turnTimer')}
                className={`flex items-center gap-1 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-xl border-2 font-mono-tabular font-black text-[11px] sm:text-xs shadow-lg transition-colors ${
                  secondsLeft <= 5
                    ? 'bg-red-600 border-white text-white animate-pulse'
                    : secondsLeft <= 10
                      ? 'bg-amber-400 border-white text-slate-950'
                      : 'bg-blue-600 border-white/80 text-white'
                }`}
              >
                <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span>{simulating ? '..' : `${secondsLeft}s`}</span>
              </div>
            )}
          </div>

          <div
            data-testid="turn-indicator"
            className={`text-[10px] sm:text-xs font-bold truncate max-w-[175px] sm:max-w-xs mt-0.5 ${
              timeoutFlash || rules.foulReason ? 'text-yellow-300' : 'text-sky-100'
            }`}
          >
            {timeoutFlash || rules.foulReason || turnBanner}
          </div>
        </div>

        {/* Right: Team B Framed Card + Utility Buttons + Compact SpinControl */}
        <div className="flex items-center justify-end gap-1 sm:gap-2 min-w-0 flex-1">
          <div
            data-testid="team-b-hud"
            className={`flex items-center gap-2 px-2 sm:px-2.5 py-1 rounded-2xl border-2 transition-all min-w-0 ${
              rules.currentTurn === 'B'
                ? 'bg-red-700/95 border-yellow-300 shadow-[0_0_16px_rgba(250,204,21,0.35)]'
                : 'bg-[#0c1e4d]/85 border-white/20 opacity-75'
            }`}
          >
            <div className="flex items-center gap-1 shrink-0">
              <div className={is2v2 && activeSeatIndex === 1 ? 'ring-2 ring-yellow-300 rounded-full' : ''}>
                <PlayerAvatar avatarId={pBInfo.avatar} frameId={pBInfo.frame} username={pBInfo.username} size="sm" />
              </div>
              {is2v2 && pB2Info && (
                <div className={activeSeatIndex === 3 ? 'ring-2 ring-yellow-300 rounded-full' : 'opacity-80'}>
                  <PlayerAvatar avatarId={pB2Info.avatar} frameId={pB2Info.frame} username={pB2Info.username} size="sm" />
                </div>
              )}
            </div>

            <div className="hidden sm:flex flex-col items-end gap-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-white truncate max-w-[120px]">
                  {is2v2 && pB2Info
                    ? activeSeatIndex === 3
                      ? `${pB2Info.username} (B2)`
                      : `${pBInfo.username} · Team B`
                    : pBInfo.username}
                </span>
                <span className="inline-flex items-center gap-0.5 text-[10px] font-mono-tabular font-extrabold text-amber-300">
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                  <span>{activeSeatIndex === 3 && pB2Info ? pB2Info.level : pBInfo.level}</span>
                </span>
              </div>
              <div className="flex justify-end">{renderRemainingBalls(rules.groupB, rules.currentTurn === 'B')}</div>
            </div>
          </div>

          {!isOnline && onQuickEquip && (
            <button
              type="button"
              aria-label="Customize Table & Cue"
              data-testid="ingame-customizer-btn"
              onClick={() => {
                audioEngine.playClick();
                setCustomizerOpen((v) => !v);
              }}
              className="hidden sm:inline-flex p-2 rounded-xl neu-surface text-sky-300 hover:text-amber-300 shrink-0"
            >
              <Palette className="w-4 h-4" />
            </button>
          )}

          {!isOnline && (
            <button
              type="button"
              aria-label="Rerack Balls"
              onClick={resetPracticeMatch}
              data-testid="rerack-btn"
              className="p-2 rounded-xl neu-surface text-amber-300 hover:text-amber-200 shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}

          {isOnline && (
            <button
              type="button"
              aria-label="Toggle Match Chat"
              onClick={() => {
                audioEngine.playClick();
                setChatOpen((o) => !o);
              }}
              className="p-2 rounded-xl neu-surface text-amber-300 shrink-0"
            >
              <MessageSquare className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            aria-label={settings.sfxEnabled ? 'Mute Audio' : 'Unmute Audio'}
            onClick={() => onUpdateSettings({ ...settings, sfxEnabled: !settings.sfxEnabled })}
            className="hidden sm:inline-flex p-2 rounded-xl neu-surface text-slate-200 hover:text-white shrink-0"
          >
            {settings.sfxEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          {/* Top-Right Circular Cue-Ball Spin Indicator */}
          <div className="shrink-0 pl-0.5">
            <SpinControl
              variant="compact"
              spinX={spinX}
              spinY={spinY}
              disabled={!canShoot}
              onChange={(x, y) => {
                setSpinX(x);
                setSpinY(y);
              }}
            />
          </div>
        </div>
      </header>

      {/* Main Playfield Viewport (>=85% unobstructed area) */}
      <main className="relative flex-1 flex items-center justify-between p-1.5 sm:p-3.5 gap-1 sm:gap-3 overflow-hidden">
        {/* Left Precision Fine-Aim Micro Adjuster (visible on ALL screens for exact angle control) */}
        <div className="flex flex-col items-center justify-center gap-1.5 pl-0.5 sm:pl-1 z-10 shrink-0">
          <div className="flex flex-col items-center gap-1.5 bg-[#0c1e4d]/95 border-2 border-white/25 rounded-2xl p-1.5 sm:p-2 shadow-xl">
            <Crosshair className="w-3.5 h-3.5 text-yellow-300" />
            <button
              type="button"
              aria-label="Aim Fine Left"
              disabled={!canShoot}
              onPointerDown={() => startFineHold(-1)}
              onPointerUp={stopFineHold}
              onPointerLeave={stopFineHold}
              onPointerCancel={stopFineHold}
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl neu-surface flex items-center justify-center text-white hover:text-yellow-300 disabled:opacity-40"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <div className="text-[9px] font-mono-tabular text-yellow-300 font-bold leading-none py-0.5">
              {Math.round((((aimAngle * 180) / Math.PI) % 360 + 360) % 360)}°
            </div>
            <button
              type="button"
              aria-label="Aim Fine Right"
              disabled={!canShoot}
              onPointerDown={() => startFineHold(1)}
              onPointerUp={stopFineHold}
              onPointerLeave={stopFineHold}
              onPointerCancel={stopFineHold}
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl neu-surface flex items-center justify-center text-white hover:text-yellow-300 disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <span className="text-[8px] sm:text-[9px] uppercase tracking-wider text-blue-200 font-bold">
              Fine
            </span>
          </div>
        </div>

        {/* Educational AI Strategy Banner (Shows aim reasoning so player learns strategy) */}
        {aiPreview && (aiPreview.reasonEn || aiPreview.reasonId) && !resultSummary && (
          <div
            data-testid="ai-strategy-banner"
            className="absolute bottom-2 left-1/2 -translate-x-1/2 z-20 pointer-events-none max-w-[92%] sm:max-w-xl"
          >
            <div className="bg-white/95 text-slate-900 border-2 border-yellow-400 rounded-2xl px-3.5 py-1.5 shadow-[0_10px_28px_rgba(12,30,82,0.5)] flex items-center gap-2 text-[11px] sm:text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-red-600 shrink-0" />
              <span className="font-black text-blue-700 shrink-0">{t(lang, 'aiStrategyLabel')}:</span>
              <span className="truncate sm:whitespace-normal">
                {lang === 'id' ? aiPreview.reasonId : aiPreview.reasonEn}
              </span>
            </div>
          </div>
        )}

        {/* Center Billiard Table Canvas with Horizontal Ball Return Track anchored right above top rail */}
        <div className="flex-1 h-full flex items-center justify-center min-w-0 min-h-0">
          <BilliardCanvas
            ballsRef={ballsRef}
            pendingEventsRef={pendingEventsRef}
            aimAngle={aimAngle}
            onAimChange={handleAimChange}
            power={power}
            spinX={spinX}
            spinY={spinY}
            canShoot={canShoot}
            isSimulating={simulating}
            ballInHand={rules.ballInHand}
            headstringOnly={rules.headstringOnly}
            currentGroup={currentSuit}
            isBreakShot={rules.isBreakShot}
            gameVariant={activeVariant}
            targetBallNumber={currentTargetNumber}
            showAiAimGuide={Boolean(aiPreview?.showGuide)}
            aiTargetBallId={aiPreview?.targetBallId ?? null}
            isBotTurn={isBotTurn}
            equippedCueId={activeCueId}
            equippedTableId={activeTableId}
            equippedEffectId={activeEffectId}
            settings={settings}
            onPlaceCueBall={handlePlaceCueBall}
            strikeFlashRef={strikeFlashRef}
            currentTurnLabel={rules.currentTurn}
            phaseLabel={rules.phase}
            topSlot={
              <div
                aria-label="Pocketed Balls Return Track"
                data-testid="ball-return-chute"
                className="cue-chute-track w-52 sm:w-96 h-7 rounded-full px-2.5 mb-1.5 flex items-center gap-1.5 overflow-hidden shrink-0"
              >
                {pocketedObjectBalls.length === 0 ? (
                  <span className="text-[9px] font-bold tracking-widest text-slate-400/70 uppercase mx-auto">
                    Ball Return Track
                  </span>
                ) : (
                  pocketedObjectBalls.map((n) => {
                    const color = BALL_COLORS[n]?.base || '#fff';
                    return (
                      <span
                        key={n}
                        title={`Pocketed #${n}`}
                        className="w-4 h-4 rounded-full border border-white/40 flex items-center justify-center text-[8px] font-extrabold shrink-0 shadow"
                        style={{
                          background:
                            n > 8
                              ? `linear-gradient(to bottom, #f8fafc 22%, ${color} 22%, ${color} 78%, #f8fafc 78%)`
                              : color,
                          color: n <= 8 ? '#fff' : '#09090b',
                        }}
                      >
                        {n}
                      </span>
                    );
                  })
                )}
              </div>
            }
          />
        </div>

        {/* Live In-Game Table & Cue Customizer Popover */}
        {!isOnline && customizerOpen && onQuickEquip && (
          <div className="absolute top-3 right-4 z-30 w-72 bg-[#122b6e] border-2 border-yellow-400/75 shadow-2xl rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-white/15 pb-2">
              <span className="text-xs font-bold text-yellow-300">Table &amp; Cue Switcher</span>
              <button
                type="button"
                onClick={() => setCustomizerOpen(false)}
                className="text-[11px] text-blue-200 hover:text-white"
              >
                Done
              </button>
            </div>
            <div className="space-y-1.5">
              <div className="text-[10px] uppercase tracking-wider text-blue-200">Table Cloth</div>
              <div className="flex flex-wrap gap-1.5">
                {ownedTables.map((tbl) => (
                  <button
                    key={tbl.id}
                    type="button"
                    onClick={() => onQuickEquip(tbl.id)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 ${
                      profile.equippedTable === tbl.id
                        ? 'neu-btn-gold'
                        : 'neu-inset text-slate-200'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-white/40"
                      style={{ backgroundColor: tbl.primaryColor }}
                    />
                    <span>{tbl.name.split(' ')[0]}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="text-[10px] uppercase tracking-wider text-blue-200">Cue Stick</div>
              <div className="flex flex-wrap gap-1.5">
                {ownedCues.map((cue) => (
                  <button
                    key={cue.id}
                    type="button"
                    onClick={() => onQuickEquip(cue.id)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                      profile.equippedCue === cue.id
                        ? 'neu-btn-gold'
                        : 'neu-inset text-slate-200'
                    }`}
                  >
                    {cue.name.replace(' Cue', '')}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Right Perimeter: Tall Precision Cue Power Bar */}
        <div className="flex items-center pr-0.5 sm:pr-1 z-10">
          <PowerBar
            disabled={!canShoot}
            power={power}
            onPowerChange={setPower}
            onShoot={handleShoot}
          />
        </div>

        {/* Opponent Speech Bubble */}
        {opponentBubble && (
          <div className="absolute top-3 right-16 z-30 bg-[#122b6e] border-2 border-yellow-400/75 rounded-xl px-3.5 py-2 shadow-xl max-w-xs pointer-events-none">
            <div className="text-[10px] font-bold text-yellow-300">{opponentBubble.senderName}</div>
            <div className="text-sm text-white">
              {opponentBubble.emote} {opponentBubble.text}
            </div>
          </div>
        )}

        {/* Reconnect / Opponent Disconnected Warning */}
        {isOnline && !onlineMatch?.firestoreSync && (localWsStatus !== 'connected' || opponentDisconnectSec !== null) && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 bg-red-900/95 border-2 border-yellow-400/75 rounded-xl px-4 py-2 flex items-center gap-2 text-xs font-semibold text-yellow-100 shadow-xl pointer-events-none">
            <WifiOff className="w-4 h-4 text-yellow-300" />
            <span>
              {localWsStatus !== 'connected'
                ? 'Reconnecting to game server...'
                : `Opponent disconnected. Waiting ${opponentDisconnectSec}s to reconnect...`}
            </span>
          </div>
        )}

        {/* VS Splash Intro Overlay */}
        {showVsBanner && (onlineMatch || isQuickMatchAi) && (
          <div className="absolute inset-0 z-40 bg-blue-950/80 backdrop-blur-sm flex items-center justify-center p-4 pointer-events-none">
            <div className="bg-gradient-to-br from-[#1d4ed8] via-[#173580] to-[#0f2459] border-2 border-yellow-300 rounded-3xl px-6 sm:px-8 py-6 flex items-center gap-5 sm:gap-10 shadow-2xl">
              <div className="text-center space-y-2">
                <div className="flex items-center justify-center gap-2">
                  <PlayerAvatar
                    avatarId={pAInfo.avatar}
                    frameId={pAInfo.frame}
                    username={pAInfo.username}
                    size="lg"
                  />
                  {pA2Info && (
                    <PlayerAvatar
                      avatarId={pA2Info.avatar}
                      frameId={pA2Info.frame}
                      username={pA2Info.username}
                      size="lg"
                    />
                  )}
                </div>
                <div className="text-sm font-bold text-white">
                  {pA2Info ? `${pAInfo.username} & ${pA2Info.username}` : pAInfo.username}
                </div>
                <div className="text-xs font-mono-tabular text-yellow-300">
                  {pA2Info ? 'Team Alpha' : `Elo ${pAInfo.rating}`}
                </div>
              </div>
              <div className="font-display text-3xl sm:text-4xl font-black text-yellow-300 drop-shadow">VS</div>
              <div className="text-center space-y-2">
                <div className="flex items-center justify-center gap-2">
                  <PlayerAvatar
                    avatarId={pBInfo.avatar}
                    frameId={pBInfo.frame}
                    username={pBInfo.username}
                    size="lg"
                  />
                  {pB2Info && (
                    <PlayerAvatar
                      avatarId={pB2Info.avatar}
                      frameId={pB2Info.frame}
                      username={pB2Info.username}
                      size="lg"
                    />
                  )}
                </div>
                <div className="text-sm font-bold text-white">
                  {pB2Info ? `${pBInfo.username} & ${pB2Info.username}` : pBInfo.username}
                </div>
                <div className="text-xs font-mono-tabular text-yellow-300">
                  {pB2Info ? 'Team Bravo' : `Elo ${pBInfo.rating}`}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Chat & Emote Drawer */}
        {isOnline && chatOpen && (
          <div className="absolute top-3 right-16 z-30 w-72 sm:w-80 bg-[#122b6e] border-2 border-yellow-400/70 rounded-2xl p-3.5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-white/15 pb-2">
              <span className="text-xs font-bold text-yellow-300">Match Chat &amp; Emotes</span>
              <button
                type="button"
                onClick={() => setChatMuted((m) => !m)}
                className={`text-[11px] px-2 py-0.5 rounded font-semibold ${
                  chatMuted ? 'bg-red-700 text-white' : 'bg-white/15 text-white'
                }`}
              >
                {chatMuted ? 'Muted' : 'Mute Opponent'}
              </button>
            </div>

            {/* Emotes */}
            <div className="grid grid-cols-6 gap-1">
              {BILLIARD_EMOTES.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => sendChat('', em)}
                  className="py-1.5 rounded-lg bg-[#0c1e4d] hover:bg-blue-700 text-base"
                >
                  {em}
                </button>
              ))}
            </div>

            {/* Quick Phrases */}
            <div className="grid grid-cols-2 gap-1.5">
              {QUICK_CHAT_MESSAGES.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={() => sendChat(phrase)}
                  className="px-2 py-1.5 rounded-lg bg-[#0c1e4d] hover:bg-blue-700 border border-white/15 text-[11px] font-medium text-white truncate"
                >
                  {phrase}
                </button>
              ))}
            </div>

            {/* Recent Messages */}
            {chatHistory.length > 0 && (
              <div className="max-h-28 overflow-y-auto space-y-1 text-[11px] bg-[#0c1e4d] rounded-lg p-2">
                {chatHistory.map((c, i) => (
                  <div key={`${c.timestamp}-${i}`} className="text-slate-100">
                    <span className="font-bold text-yellow-300">{c.senderName}: </span>
                    <span>
                      {c.emote} {c.text}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Custom Short Message */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatInput.trim()) return;
                sendChat(chatInput.trim());
                setChatInput('');
              }}
              className="flex gap-1.5"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                maxLength={64}
                placeholder="Say something..."
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0c1e4d] border border-white/25 text-xs text-white focus:outline-none focus:border-yellow-400"
              />
              <button
                type="submit"
                aria-label="Send message"
                className="p-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}
      </main>

      {/* Mobile bottom warning if held in very narrow portrait? Still fully playable, plus gentle hint */}
      {rules.foulReason && !resultSummary && (
        <div className="sm:hidden px-3 py-1 bg-rose-950/90 border-t border-rose-500/40 text-[11px] text-rose-200 flex items-center justify-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
          <span>{rules.foulReason}</span>
        </div>
      )}

      {/* Match Result Modal */}
      {resultSummary && (
        <MatchResultModal
          result={resultSummary}
          onRematch={() => {
            if (!isOnline) {
              resetPracticeMatch();
            } else if (onlineMatch?.firestoreSync) {
              onInviteFriendFromResult();
            } else if (onlineMatch) {
              wsClient.send({ type: 'match:rematch', matchId: onlineMatch.matchId });
              setResultSummary((prev) => (prev ? { ...prev, rematchRequestedByYou: true } : prev));
            }
          }}
          onBackHome={() => {
            wsClient.setActiveReconnectInfo(null);
            onExitToMenu();
          }}
          onInviteFriend={isOnline ? onInviteFriendFromResult : undefined}
        />
      )}
    </div>
  );
};
