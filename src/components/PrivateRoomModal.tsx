import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Loader2,
  Play,
  RefreshCw,
  Share2,
  Swords,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { MAX_CUSTOM_ENTRY_FEE, PRESET_ENTRY_FEES, sanitizeEntryFee } from '../game/constants.ts';
import { extractRoomCode, isValidRoomCode } from '../game/roomCode.ts';
import type { GameVariant, MatchFormat, UserProfile } from '../game/types.ts';
import { safeFetchJson } from '../services/apiFallback.ts';
import { audioEngine } from '../services/audio.ts';
import { auth } from '../services/firebase.ts';
import {
  createFirestoreRoomDirectly,
  isFirebaseSessionActive,
  joinRoomViaFirestore,
  leaveFirestoreRoom,
  listOpenFirestoreRooms,
  loadFirestoreMatch,
  mirrorCreatedRoomToFirestore,
  parseRoomErrorMessage,
  sendFirestoreRoomInvite,
  startFirestoreMatch,
  subscribeFirestoreRoom,
} from '../services/firestoreRooms.ts';
import { fetchFirestoreFriends } from '../services/firestoreFriends.ts';
import { wsClient } from '../services/wsClient.ts';
import type { OnlineMatchInit } from './GameView.tsx';
import { PlayerAvatar } from './PlayerAvatar.tsx';

export interface RoomParticipant {
  uid: string;
  username: string;
  avatar: string;
  frame: string;
  level: number;
  rating: number;
  online: boolean;
  isBot?: boolean;
}

export interface RoomStateView {
  roomId: string;
  roomCode: string;
  hostId: string;
  guestId: string | null;
  participants?: string[];
  participantIds?: string[];
  seats?: (RoomParticipant | null)[];
  matchFormat?: MatchFormat;
  entryFee: number;
  gameVariant?: GameVariant;
  status: string;
  matchId?: string | null;
  host: RoomParticipant | null;
  guest: RoomParticipant | null;
  isFirestoreBridged?: boolean;
}

interface OpenRoomSummary {
  roomId: string;
  roomCode: string;
  entryFee: number;
  gameVariant: GameVariant;
  matchFormat: MatchFormat;
  seatsCount: number;
  maxSeats: number;
  createdAt: number;
  host: {
    username: string;
    avatar: string;
    frame: string;
    rating: number;
    online: boolean;
  } | null;
}

interface PrivateRoomModalProps {
  currentProfile: UserProfile;
  token: string;
  isFirebaseAccount: boolean;
  room: RoomStateView | null;
  initialJoinCode?: string;
  autoJoin?: boolean;
  inviteTarget?: { uid: string; username: string } | null;
  error: string | null;
  onTokenRefreshed?: (freshToken: string, updatedProfile?: UserProfile) => void;
  onRoomChange: (room: RoomStateView | null) => void;
  onMatchStarted: (match: OnlineMatchInit) => void;
  onError: (msg: string | null) => void;
  onClose: () => void;
}

export const PrivateRoomModal: React.FC<PrivateRoomModalProps> = ({
  currentProfile,
  token,
  isFirebaseAccount,
  room,
  initialJoinCode = '',
  autoJoin = false,
  inviteTarget = null,
  error,
  onTokenRefreshed,
  onRoomChange,
  onMatchStarted,
  onError,
  onClose,
}) => {
  const initialExtracted = extractRoomCode(initialJoinCode);
  const [tab, setTab] = useState<'create' | 'join'>(initialExtracted ? 'join' : 'create');
  const [entryFee, setEntryFee] = useState<number>(0);
  const [customStakeInput, setCustomStakeInput] = useState<string>('');
  const [gameVariant, setGameVariant] = useState<GameVariant>('8ball');
  const [matchFormat, setMatchFormat] = useState<MatchFormat>('1v1');
  const [joinCode, setJoinCode] = useState(initialExtracted);
  const [openRooms, setOpenRooms] = useState<OpenRoomSummary[]>([]);
  const [loadingOpenRooms, setLoadingOpenRooms] = useState(false);
  const [busyAction, setBusyAction] = useState<'create' | 'join' | 'start' | null>(null);
  const [copied, setCopied] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [friends, setFriends] = useState<Array<{ player: RoomParticipant; status: string }>>([]);
  const [invitedUids, setInvitedUids] = useState<Set<string>>(new Set());

  const autoJoinedCodeRef = useRef<string>('');
  const startingMatchLockRef = useRef(false);
  const roomRef = useRef<RoomStateView | null>(room);
  roomRef.current = room;

  const reissueAuthToken = useCallback(async (): Promise<string> => {
    if (isFirebaseAccount && auth.currentUser) {
      try {
        const fresh = await auth.currentUser.getIdToken(true);
        onTokenRefreshed?.(fresh);
        return fresh;
      } catch {
        return token;
      }
    }
    try {
      const guestRes = await safeFetchJson<{ token?: string; profile?: UserProfile }>('/api/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: currentProfile.username }),
      });
      if (guestRes.ok && guestRes.data?.token) {
        const freshTok = guestRes.data.token;
        let syncedProf = guestRes.data.profile;
        const syncRes = await safeFetchJson<{ profile?: UserProfile }>('/api/profile/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${freshTok}`,
          },
          body: JSON.stringify(currentProfile),
        });
        if (syncRes.ok && syncRes.data?.profile) {
          syncedProf = syncRes.data.profile;
        }
        onTokenRefreshed?.(freshTok, syncedProf);
        return freshTok;
      }
    } catch {
      // ignore refresh failure
    }
    return token;
  }, [currentProfile, isFirebaseAccount, onTokenRefreshed, token]);

  const getActiveAuthToken = useCallback(async () => {
    if (isFirebaseAccount && auth.currentUser) {
      try {
        return await auth.currentUser.getIdToken();
      } catch {
        return token;
      }
    }
    return token;
  }, [isFirebaseAccount, token]);

  const fetchOpenRooms = useCallback(async () => {
    setLoadingOpenRooms(true);
    try {
      const merged = new Map<string, OpenRoomSummary>();

      const res = await safeFetchJson<{ rooms?: OpenRoomSummary[] }>('/api/rooms/open');
      if (res.ok && Array.isArray(res.data?.rooms)) {
        for (const r of res.data.rooms) {
          merged.set(r.roomCode, r);
        }
      }

      if (isFirebaseSessionActive()) {
        const fsRooms = await listOpenFirestoreRooms().catch(() => []);
        for (const r of fsRooms) {
          if (!merged.has(r.roomCode)) {
            merged.set(r.roomCode, r);
          }
        }
      }

      setOpenRooms(Array.from(merged.values()).sort((a, b) => b.createdAt - a.createdAt));
    } finally {
      setLoadingOpenRooms(false);
    }
  }, []);

  // Load & refresh public open rooms when viewing Join tab
  useEffect(() => {
    if (room || tab !== 'join') return;
    void fetchOpenRooms();
    const timer = window.setInterval(() => {
      void fetchOpenRooms();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [room, tab, fetchOpenRooms]);

  // Keep joinCode synced if initialJoinCode prop changes (e.g. URL ?room= or Friends invite)
  useEffect(() => {
    const code = extractRoomCode(initialJoinCode);
    if (code) {
      setJoinCode(code);
      setTab('join');
    }
  }, [initialJoinCode]);

  // Load accepted friends when hosting a waiting room (Server + Firestore)
  useEffect(() => {
    if (room?.hostId !== currentProfile.uid) return;
    void getActiveAuthToken().then(async (authTok) => {
      const merged = new Map<string, { player: RoomParticipant; status: string }>();

      if (authTok) {
        const res = await safeFetchJson<{ friends?: Array<{ player: RoomParticipant; status: string }> }>(
          '/api/friends',
          { headers: { Authorization: `Bearer ${authTok}` } },
        );
        if (res.ok && res.data?.friends) {
          for (const f of res.data.friends) {
            if (f.status === 'accepted') {
              merged.set(f.player.uid, f);
            }
          }
        }
      }

      if (isFirebaseSessionActive()) {
        const fsFriends = await fetchFirestoreFriends(currentProfile.uid).catch(() => []);
        for (const f of fsFriends) {
          if (f.status === 'accepted' && !merged.has(f.player.uid)) {
            merged.set(f.player.uid, {
              status: f.status,
              player: {
                uid: f.player.uid,
                username: f.player.username,
                avatar: f.player.avatar,
                frame: f.player.frame,
                level: f.player.level,
                rating: f.player.rating,
                online: true,
              },
            });
          }
        }
      }

      const list = Array.from(merged.values());
      if (inviteTarget) {
        list.sort((a, b) => (a.player.uid === inviteTarget.uid ? -1 : b.player.uid === inviteTarget.uid ? 1 : 0));
      }
      setFriends(list);
    });
  }, [room?.roomId, room?.hostId, currentProfile.uid, getActiveAuthToken, inviteTarget]);

  const joinRoomByCode = useCallback(
    async (rawInput: string) => {
      const cleaned = extractRoomCode(rawInput);
      if (!isValidRoomCode(cleaned)) {
        onError('Please enter a valid 6 character room code.');
        return;
      }

      onError(null);
      setBusyAction('join');
      try {
        const authTok = await getActiveAuthToken();
        const res = await safeFetchJson<{
          room?: RoomStateView;
          code?: string;
          error?: string;
        }>('/api/rooms/join', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authTok ? { Authorization: `Bearer ${authTok}` } : {}),
          },
          body: JSON.stringify({ roomCode: cleaned }),
        });

        if (res.ok && res.data?.room) {
          onRoomChange(res.data.room);
          return;
        }

        // Fallback to Firestore cross-instance room lookup (works across ais-dev/ais-pre/Netlify)
        if (!res.isBackendAvailable || res.data?.code === 'INVALID_CODE') {
          if (isFirebaseSessionActive()) {
            const fsResult = await joinRoomViaFirestore(cleaned, currentProfile);
            if (fsResult.ok) {
              onRoomChange(fsResult.room);
              return;
            }
            onError(fsResult.error);
            return;
          }

          onError(
            'Kode room tidak ditemukan. Pastikan kode sudah benar atau masuk dengan Google untuk mabar lintas perangkat.',
          );
          return;
        }

        onError(res.data?.error || 'Could not join room.');
      } catch (err) {
        onError(parseRoomErrorMessage(err, { hasFirebaseUser: isFirebaseSessionActive() }));
      } finally {
        setBusyAction(null);
      }
    },
    [currentProfile, getActiveAuthToken, onError, onRoomChange],
  );

  // Trigger automatic join when opened from invite notification or ?room=CODE link
  useEffect(() => {
    const code = extractRoomCode(initialJoinCode);
    if (autoJoin && !room && isValidRoomCode(code) && autoJoinedCodeRef.current !== code) {
      autoJoinedCodeRef.current = code;
      void joinRoomByCode(code);
    }
  }, [autoJoin, initialJoinCode, joinRoomByCode, room]);

  // Stable 1.5s polling backup for local-server rooms (depends ONLY on roomId & bridged flag)
  const activeRoomId = room?.roomId || '';
  const isBridged = Boolean(room?.isFirestoreBridged);
  useEffect(() => {
    if (!activeRoomId || isBridged) return;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      const curRoom = roomRef.current;
      if (!curRoom || curRoom.isFirestoreBridged || cancelled) return;
      try {
        const authTok = await getActiveAuthToken();
        if (!authTok || cancelled) return;
        const res = await safeFetchJson<{
          room?: RoomStateView;
          match?: OnlineMatchInit | null;
        }>(`/api/rooms/${encodeURIComponent(curRoom.roomId)}`, {
          headers: { Authorization: `Bearer ${authTok}` },
        });
        if (!res.ok || !res.data || cancelled) return;
        const data = res.data;
        if (data.match) {
          onMatchStarted(data.match);
          return;
        }
        if (data.room) {
          const prevCount = curRoom.participants?.length || (curRoom.guestId ? 2 : 1);
          const nextCount = data.room.participants?.length || (data.room.guestId ? 2 : 1);
          if (data.room.status === 'cancelled') {
            onRoomChange(null);
            onError('Room was closed.');
          } else if (
            data.room.guestId !== curRoom.guestId ||
            data.room.hostId !== curRoom.hostId ||
            data.room.status !== curRoom.status ||
            nextCount !== prevCount
          ) {
            onRoomChange(data.room);
          }
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 1500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeRoomId, isBridged, getActiveAuthToken, onError, onMatchStarted, onRoomChange]);

  // Stable Firestore real-time bridge listener (depends ONLY on roomCode & uid — never tears down mid-wait!)
  const activeRoomCode = room?.roomCode || '';
  useEffect(() => {
    if (!activeRoomCode || !isFirebaseSessionActive()) return;

    const unsub = subscribeFirestoreRoom(activeRoomCode, async (fsRoom) => {
      const curRoom = roomRef.current;
      if (!curRoom) return;

      if (fsRoom.status === 'cancelled' && curRoom.isFirestoreBridged) {
        onRoomChange(null);
        onError('Host closed the room.');
        return;
      }

      const prevCount =
        curRoom.participantIds?.length || curRoom.participants?.length || (curRoom.guestId ? 2 : 1);
      const nextCount = fsRoom.participantIds.length;

      // Sync participant arrivals/departures in 1v1 or 2v2
      if (
        (curRoom.hostId === currentProfile.uid && nextCount !== prevCount) ||
        (curRoom.isFirestoreBridged && nextCount !== prevCount)
      ) {
        onRoomChange({
          ...curRoom,
          guestId: fsRoom.guestId,
          guest: fsRoom.guest,
          participantIds: fsRoom.participantIds,
          participants: fsRoom.participantIds,
          seats: fsRoom.seats,
          matchFormat: fsRoom.matchFormat,
          isFirestoreBridged: true,
        });
      }

      // Guest launches into Firestore-synced match when Host clicks Start Match
      if (
        curRoom.isFirestoreBridged &&
        fsRoom.status === 'playing' &&
        fsRoom.matchId &&
        !startingMatchLockRef.current
      ) {
        startingMatchLockRef.current = true;
        try {
          let loaded = await loadFirestoreMatch(fsRoom.matchId);
          if (!loaded) {
            await new Promise((r) => setTimeout(r, 350));
            loaded = await loadFirestoreMatch(fsRoom.matchId);
          }
          if (loaded) {
            const seatIdx = [loaded.playerA, loaded.playerB, loaded.playerA2, loaded.playerB2].findIndex(
              (u) => u === currentProfile.uid,
            );
            const slot = seatIdx === 0 || seatIdx === 2 ? 'A' : 'B';
            onMatchStarted({
              matchId: loaded.matchId,
              roomId: fsRoom.roomId,
              gameMode: 'private_room',
              matchFormat: loaded.matchFormat || fsRoom.matchFormat || '1v1',
              entryFee: loaded.entryFee,
              yourSlot: slot,
              yourSeatIndex: seatIdx >= 0 ? seatIdx : 1,
              reconnectToken: '',
              seq: loaded.seq,
              simulating: false,
              balls: loaded.balls,
              rules: loaded.rules,
              playerA: loaded.playerAInfo,
              playerB: loaded.playerBInfo,
              ...(loaded.playerA2Info ? { playerA2: loaded.playerA2Info } : {}),
              ...(loaded.playerB2Info ? { playerB2: loaded.playerB2Info } : {}),
              firestoreSync: true,
              firestoreRoomCode: fsRoom.roomCode,
            });
          }
        } finally {
          startingMatchLockRef.current = false;
        }
      }
    });

    return () => unsub();
  }, [activeRoomCode, currentProfile.uid, onError, onMatchStarted, onRoomChange]);

  const maxAllowed = Math.min(MAX_CUSTOM_ENTRY_FEE, Math.max(0, currentProfile.coins));
  const resolvedFee = sanitizeEntryFee(entryFee, MAX_CUSTOM_ENTRY_FEE);

  const handleCreateRoom = async () => {
    audioEngine.playClick();
    onError(null);
    if (resolvedFee > currentProfile.coins) {
      onError('Insufficient coins for selected table stake.');
      return;
    }
    setBusyAction('create');
    try {
      const authTok = await getActiveAuthToken();
      let res = await safeFetchJson<{ room?: RoomStateView; error?: string }>('/api/rooms/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authTok ? { Authorization: `Bearer ${authTok}` } : {}),
        },
        body: JSON.stringify({ entryFee: resolvedFee, gameVariant, matchFormat }),
      });

      // Recover automatically if server restarted and an existing guest/Firebase token returned 401
      if (res.isBackendAvailable && res.status === 401) {
        const freshTok = await reissueAuthToken();
        if (freshTok) {
          res = await safeFetchJson<{ room?: RoomStateView; error?: string }>('/api/rooms/create', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${freshTok}`,
            },
            body: JSON.stringify({ entryFee: resolvedFee, gameVariant, matchFormat }),
          });
        }
      }

      if (!res.ok || !res.data?.room) {
        if (isFirebaseSessionActive()) {
          try {
            const direct = await createFirestoreRoomDirectly({
              hostProfile: currentProfile,
              entryFee: resolvedFee,
              gameVariant,
              matchFormat,
            });
            onRoomChange(direct);
            return;
          } catch (fsErr) {
            onError(
              parseRoomErrorMessage(fsErr, {
                isBackendAvailable: res.isBackendAvailable,
                status: res.status,
                dataError: res.data?.error,
                hasFirebaseUser: true,
              }),
            );
            return;
          }
        }

        onError(
          parseRoomErrorMessage(new Error(res.data?.error || ''), {
            isBackendAvailable: res.isBackendAvailable,
            status: res.status,
            dataError: res.data?.error,
            hasFirebaseUser: false,
          }),
        );
        return;
      }

      onRoomChange(res.data.room);

      if (isFirebaseSessionActive()) {
        void mirrorCreatedRoomToFirestore({
          roomCode: res.data.room.roomCode,
          hostId: currentProfile.uid,
          entryFee: res.data.room.entryFee,
          gameVariant: res.data.room.gameVariant || gameVariant,
          matchFormat: res.data.room.matchFormat || matchFormat,
        }).catch((mirrorErr) => {
          console.warn('Firestore room mirror warning:', mirrorErr);
        });
      }
    } catch (err) {
      if (isFirebaseSessionActive()) {
        try {
          const direct = await createFirestoreRoomDirectly({
            hostProfile: currentProfile,
            entryFee: resolvedFee,
            gameVariant,
            matchFormat,
          });
          onRoomChange(direct);
          return;
        } catch (fsErr) {
          onError(parseRoomErrorMessage(fsErr, { hasFirebaseUser: true }));
          return;
        }
      }
      onError(parseRoomErrorMessage(err, { hasFirebaseUser: false }));
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    audioEngine.playClick();
    void joinRoomByCode(joinCode);
  };

  const handleLeaveRoom = async () => {
    audioEngine.playClick();
    if (room) {
      try {
        const authTok = await getActiveAuthToken();
        if (!room.isFirestoreBridged && authTok) {
          await safeFetchJson(`/api/rooms/${encodeURIComponent(room.roomId)}/leave`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${authTok}` },
          });
        }
        if (isFirebaseSessionActive()) {
          await leaveFirestoreRoom(room.roomCode, room.hostId === currentProfile.uid).catch(() => {});
        }
      } finally {
        onRoomChange(null);
      }
    }
    onClose();
  };

  const handleStartMatch = async () => {
    const humanCount = room?.participants?.length || room?.participantIds?.length || (room?.guestId ? 2 : 1);
    if (!room || humanCount < 2 || busyAction) return;
    audioEngine.playClick();
    onError(null);
    setBusyAction('start');

    try {
      const fmt: MatchFormat = room.matchFormat === '2v2' ? '2v2' : '1v1';
      if (room.isFirestoreBridged) {
        startingMatchLockRef.current = true;
        const pIds = room.participantIds || room.participants || [room.hostId, room.guestId || ''];
        const created = await startFirestoreMatch(
          room.roomCode,
          currentProfile,
          pIds,
          room.entryFee,
          room.gameVariant || '8ball',
          fmt,
        );
        onMatchStarted({
          matchId: created.matchId,
          roomId: room.roomId,
          gameMode: 'private_room',
          matchFormat: fmt,
          entryFee: created.entryFee,
          yourSlot: 'A',
          yourSeatIndex: 0,
          reconnectToken: '',
          seq: created.seq,
          simulating: false,
          balls: created.balls,
          rules: created.rules,
          playerA: created.playerAInfo,
          playerB: created.playerBInfo,
          ...(created.playerA2Info ? { playerA2: created.playerA2Info } : {}),
          ...(created.playerB2Info ? { playerB2: created.playerB2Info } : {}),
          firestoreSync: true,
          firestoreRoomCode: room.roomCode,
        });
        return;
      }

      const authTok = await getActiveAuthToken();
      const res = await safeFetchJson<{ match?: OnlineMatchInit; error?: string }>(
        `/api/rooms/${encodeURIComponent(room.roomId)}/start`,
        {
          method: 'POST',
          headers: authTok ? { Authorization: `Bearer ${authTok}` } : {},
        },
      );
      if (!res.ok || !res.data?.match) {
        onError(res.data?.error || 'Could not start match.');
        return;
      }
      onMatchStarted(res.data.match);
    } catch (err) {
      onError(parseRoomErrorMessage(err, { hasFirebaseUser: isFirebaseSessionActive() }));
    } finally {
      startingMatchLockRef.current = false;
      setBusyAction(null);
    }
  };

  const handleCopyCode = async () => {
    if (!room) return;
    audioEngine.playClick();
    try {
      await navigator.clipboard.writeText(room.roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setShareNote(`Room Code: ${room.roomCode}`);
    }
  };

  const handleShareInvite = async () => {
    if (!room) return;
    audioEngine.playClick();
    const url = `${window.location.origin}/?room=${room.roomCode}`;
    const variantLabel = room.gameVariant === '9ball' ? '9 Ball' : '8 Ball';
    const text = `Join my ZENN BILLIARD (${variantLabel}) match! Room Code: ${room.roomCode}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'ZENN BILLIARD', text, url });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setShareNote('Invitation link copied to clipboard.');
      setTimeout(() => setShareNote(null), 2500);
    } catch {
      setShareNote(`Share Code: ${room.roomCode}`);
    }
  };

  const handleInviteFriend = (friendUid: string) => {
    if (!room) return;
    audioEngine.playClick();
    if (!room.isFirestoreBridged) {
      wsClient.send({ type: 'room:invite', roomId: room.roomId, friendId: friendUid });
    }
    if (isFirebaseSessionActive()) {
      void sendFirestoreRoomInvite({
        roomId: room.roomId,
        roomCode: room.roomCode,
        hostProfile: currentProfile,
        toUid: friendUid,
        entryFee: room.entryFee,
        gameVariant: room.gameVariant,
        matchFormat: room.matchFormat,
      }).catch(() => {});
    }
    setInvitedUids((prev) => new Set(prev).add(friendUid));
  };

  const isHost = room?.hostId === currentProfile.uid;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Private Room"
        className="w-full max-w-lg glass-panel rounded-3xl p-6 space-y-5 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="font-display text-xl font-bold text-amber-300">
            {room ? 'Online Mabar Waiting Room' : 'Mabar Online · Friend & Open Tables'}
          </h2>
          <button
            type="button"
            aria-label="Close Private Room"
            onClick={() => void handleLeaveRoom()}
            className="p-2 rounded-xl neu-surface text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            data-testid="room-error-banner"
            className="p-3 rounded-xl bg-red-950/80 border border-red-500/50 text-xs text-red-200 font-medium"
          >
            {error}
          </div>
        )}

        {!room ? (
          <>
            <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl neu-inset">
              <button
                type="button"
                onClick={() => {
                  setTab('create');
                  onError(null);
                }}
                className={`py-2 rounded-xl text-xs font-bold transition-all ${
                  tab === 'create' ? 'neu-btn-emerald' : 'text-slate-400 hover:text-white'
                }`}
              >
                CREATE ROOM
              </button>
              <button
                type="button"
                data-testid="tab-join-room"
                onClick={() => {
                  setTab('join');
                  onError(null);
                }}
                className={`py-2 rounded-xl text-xs font-bold transition-all ${
                  tab === 'join' ? 'neu-btn-emerald' : 'text-slate-400 hover:text-white'
                }`}
              >
                JOIN / OPEN TABLES
              </button>
            </div>

            {tab === 'create' ? (
              <div className="space-y-4">
                <div>
                  <span className="block text-xs font-semibold text-slate-300 mb-2">
                    Select Team Format
                  </span>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      data-testid="room-format-1v1"
                      onClick={() => setMatchFormat('1v1')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                        matchFormat === '1v1'
                          ? 'neu-btn-emerald'
                          : 'neu-inset text-slate-300 hover:text-white'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>1v1 Duel (2P)</span>
                    </button>
                    <button
                      type="button"
                      data-testid="room-format-2v2"
                      onClick={() => setMatchFormat('2v2')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                        matchFormat === '2v2'
                          ? 'neu-btn-emerald'
                          : 'neu-inset text-slate-300 hover:text-white'
                      }`}
                    >
                      <Swords className="w-3.5 h-3.5" />
                      <span>2v2 Squad (4P)</span>
                    </button>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-300 mb-2">
                    Select Billiard Mode
                  </span>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      data-testid="room-variant-8ball"
                      onClick={() => setGameVariant('8ball')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                        gameVariant === '8ball'
                          ? 'neu-btn-gold'
                          : 'neu-inset text-slate-300 hover:text-white'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-zinc-950 text-white text-[10px] flex items-center justify-center border border-white/40">
                        8
                      </span>
                      <span>8 Ball Match</span>
                    </button>
                    <button
                      type="button"
                      data-testid="room-variant-9ball"
                      onClick={() => setGameVariant('9ball')}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                        gameVariant === '9ball'
                          ? 'neu-btn-gold'
                          : 'neu-inset text-slate-300 hover:text-white'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-yellow-400 text-slate-950 text-[10px] flex items-center justify-center font-extrabold">
                        9
                      </span>
                      <span>9 Ball Match</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300">Table Stake (Free or Custom)</span>
                    <span className="font-mono-tabular font-bold text-amber-300">
                      {resolvedFee === 0 ? 'FREE MATCH' : `${resolvedFee.toLocaleString()} Coins`}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {PRESET_ENTRY_FEES.map((fee) => (
                      <button
                        key={fee}
                        type="button"
                        disabled={currentProfile.coins < fee}
                        onClick={() => {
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
                      data-testid="room-custom-stake-input"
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
                      disabled={currentProfile.coins < 100}
                      onClick={() => {
                        const allIn = Math.min(MAX_CUSTOM_ENTRY_FEE, currentProfile.coins);
                        setEntryFee(allIn);
                        setCustomStakeInput(String(allIn));
                      }}
                      className="px-3 py-2 rounded-xl neu-surface text-[11px] font-bold text-amber-300 disabled:opacity-40"
                    >
                      MAX
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleCreateRoom()}
                  data-testid="create-room-btn"
                  className="w-full py-3 rounded-2xl neu-btn-emerald disabled:opacity-60 font-bold text-sm flex items-center justify-center gap-2"
                >
                  {busyAction === 'create' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Creating Room...</span>
                    </>
                  ) : (
                    <span>Create Mabar Room</span>
                  )}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <form onSubmit={handleJoinSubmit} className="space-y-3">
                  <div>
                    <label htmlFor="room-code-input" className="block text-xs font-semibold text-slate-300 mb-2">
                      Enter 6 Character Room Code or Invite Link
                    </label>
                    <input
                      id="room-code-input"
                      type="text"
                      value={joinCode}
                      onChange={(e) => setJoinCode(extractRoomCode(e.target.value))}
                      placeholder="E.G. K7M9P2"
                      className="w-full px-4 py-3 rounded-2xl neu-inset text-center font-mono-tabular text-xl tracking-[0.25em] font-bold text-amber-300 uppercase focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!isValidRoomCode(joinCode) || busyAction !== null}
                    data-testid="join-room-btn"
                    className="w-full py-3 rounded-2xl neu-btn-gold disabled:opacity-50 font-bold text-sm flex items-center justify-center gap-2"
                  >
                    {busyAction === 'join' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Joining Room...</span>
                      </>
                    ) : (
                      <span>JOIN BY CODE</span>
                    )}
                  </button>
                </form>

                {/* Live Open Tables Lobby */}
                <div className="pt-2 border-t border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-sky-300">Open Online Tables</span>
                    <button
                      type="button"
                      onClick={() => void fetchOpenRooms()}
                      className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-slate-300 flex items-center gap-1"
                    >
                      <RefreshCw className={`w-3 h-3 ${loadingOpenRooms ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>

                  {openRooms.length === 0 ? (
                    <div className="p-3 rounded-xl neu-inset text-center text-[11px] text-slate-400">
                      No open tables right now. Create a room or paste a 6 character code above.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-44 overflow-y-auto pr-0.5">
                      {openRooms.map((r) => (
                        <div
                          key={r.roomId}
                          data-testid={`open-room-${r.roomCode}`}
                          className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#0c1e4d] border border-white/15"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlayerAvatar
                              avatarId={r.host?.avatar || 'avatar_ace'}
                              frameId={r.host?.frame || 'frame_bronze'}
                              username={r.host?.username || 'Host'}
                              size="sm"
                              online={r.host?.online ?? true}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">
                                {r.host?.username || 'Club Host'}
                              </div>
                              <div className="text-[10px] font-mono-tabular text-slate-400">
                                {r.gameVariant === '9ball' ? '9 Ball' : '8 Ball'} · {r.matchFormat.toUpperCase()} ·{' '}
                                {r.entryFee === 0 ? 'FREE' : `${r.entryFee.toLocaleString()} Coins`} ·{' '}
                                {r.seatsCount}/{r.maxSeats}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busyAction !== null || currentProfile.coins < r.entryFee}
                            onClick={() => void joinRoomByCode(r.roomCode)}
                            className="px-3 py-1.5 rounded-xl neu-btn-emerald text-[11px] font-bold shrink-0 disabled:opacity-45"
                          >
                            Join
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-5">
            {/* Room Code Display */}
            <div className="neu-inset rounded-2xl p-4 text-center space-y-2.5">
              <div className="text-xs text-slate-300 font-medium">
                {room.matchFormat === '2v2' ? '2v2 Squad' : '1v1'} ·{' '}
                {room.gameVariant === '9ball' ? '9 Ball' : '8 Ball'} ·{' '}
                {room.entryFee > 0 ? `Stake ${room.entryFee.toLocaleString()} Coins` : 'Friendly FREE Match'}
              </div>
              <div
                data-testid="room-code-display"
                className="font-mono-tabular text-3xl font-extrabold tracking-[0.28em] text-amber-300"
              >
                {room.roomCode}
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  className="px-3.5 py-1.5 rounded-xl neu-surface text-xs font-semibold flex items-center gap-1.5 text-slate-200 hover:text-white"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy Code'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareInvite()}
                  className="px-3.5 py-1.5 rounded-xl neu-surface text-xs font-semibold flex items-center gap-1.5 text-amber-200 hover:text-amber-100"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share Link</span>
                </button>
              </div>
              {shareNote && <p className="text-[11px] text-emerald-300">{shareNote}</p>}
            </div>

            {/* 1v1 or 2v2 Team Seats */}
            {room.matchFormat === '2v2' ? (
              <div className="grid grid-cols-2 gap-3">
                {[
                  {
                    teamLabel: 'TEAM ALPHA',
                    tone: 'text-amber-300',
                    members: [room.seats?.[0] ?? room.host, room.seats?.[2] ?? null],
                    aiFallback: 'Partner: AI Auto Fill',
                  },
                  {
                    teamLabel: 'TEAM BRAVO',
                    tone: 'text-emerald-300',
                    members: [room.seats?.[1] ?? room.guest, room.seats?.[3] ?? null],
                    aiFallback: 'Slot 4: AI Auto Fill',
                  },
                ].map((team) => (
                  <div key={team.teamLabel} className="neu-surface rounded-2xl p-3 space-y-2.5">
                    <div className={`text-[10px] font-bold uppercase tracking-wider text-center ${team.tone}`}>
                      {team.teamLabel}
                    </div>
                    {team.members.map((member, mIdx) => (
                      <div
                        key={mIdx}
                        className="flex items-center gap-2 p-2 rounded-xl bg-black/30 border border-white/10"
                      >
                        {member ? (
                          <>
                            <PlayerAvatar
                              avatarId={member.avatar}
                              frameId={member.frame}
                              username={member.username}
                              size="sm"
                              online={member.online}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">{member.username}</div>
                              <div className="text-[10px] text-slate-400 font-mono-tabular">Elo {member.rating}</div>
                            </div>
                          </>
                        ) : (
                          <div className="text-[11px] text-slate-400 py-1 px-1">
                            {mIdx === 0 && team.teamLabel === 'TEAM BRAVO'
                              ? 'Waiting Opponent...'
                              : team.aiFallback}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div className="neu-surface rounded-2xl p-3.5 flex flex-col items-center text-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">Host</span>
                  {room.host && (
                    <>
                      <PlayerAvatar
                        avatarId={room.host.avatar}
                        frameId={room.host.frame}
                        username={room.host.username}
                        size="lg"
                        online={room.host.online}
                      />
                      <div className="text-xs font-bold text-white truncate max-w-full">{room.host.username}</div>
                      <div className="text-[11px] text-slate-400 font-mono-tabular">Elo {room.host.rating}</div>
                    </>
                  )}
                </div>

                <div className="neu-surface rounded-2xl p-3.5 flex flex-col items-center justify-center text-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">Opponent</span>
                  {room.guest ? (
                    <>
                      <PlayerAvatar
                        avatarId={room.guest.avatar}
                        frameId={room.guest.frame}
                        username={room.guest.username}
                        size="lg"
                        online={room.guest.online}
                      />
                      <div className="text-xs font-bold text-white truncate max-w-full">{room.guest.username}</div>
                      <div className="text-[11px] text-slate-400 font-mono-tabular">Elo {room.guest.rating}</div>
                    </>
                  ) : (
                    <div className="py-5 space-y-1">
                      <div className="text-xs font-semibold text-slate-300">Waiting for Opponent</div>
                      <div className="text-[11px] text-slate-500">Share code above or wait in Open Lobby</div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Invite Friends List (Server + Firestore Cross-Device) */}
            {isHost &&
              (!room.guest || (room.matchFormat === '2v2' && (room.participants?.length || 1) < 4)) &&
              friends.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-300">
                    Invite Friends{inviteTarget ? ` · Ready to invite ${inviteTarget.username}` : ''}
                  </div>
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {friends.map((f) => {
                      const highlighted = inviteTarget?.uid === f.player.uid;
                      return (
                        <div
                          key={f.player.uid}
                          className={`flex items-center justify-between p-2 rounded-lg border ${
                            highlighted
                              ? 'bg-blue-700/75 border-yellow-400'
                              : 'bg-[#0c1e4d] border-white/15'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <PlayerAvatar
                              avatarId={f.player.avatar}
                              username={f.player.username}
                              size="sm"
                              online={f.player.online}
                            />
                            <span className="text-xs font-medium">{f.player.username}</span>
                          </div>
                          <button
                            type="button"
                            disabled={invitedUids.has(f.player.uid)}
                            onClick={() => handleInviteFriend(f.player.uid)}
                            className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-[11px] font-semibold flex items-center gap-1"
                          >
                            <UserPlus className="w-3 h-3" />
                            <span>{invitedUids.has(f.player.uid) ? 'Sent' : 'Invite'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

            {/* Action Footer */}
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => void handleLeaveRoom()}
                className="flex-1 py-2.5 rounded-2xl neu-surface text-slate-200 hover:text-white font-semibold text-sm"
              >
                Leave Room
              </button>

              {isHost ? (
                <button
                  type="button"
                  disabled={(!room.guest && (room.participants?.length || 0) < 2) || busyAction !== null}
                  onClick={() => void handleStartMatch()}
                  data-testid="start-room-match-btn"
                  className="flex-1 py-2.5 rounded-2xl neu-btn-gold disabled:opacity-45 font-bold text-sm flex items-center justify-center gap-1.5"
                >
                  {busyAction === 'start' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Starting...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" />
                      <span>{room.matchFormat === '2v2' ? 'Start 2v2 Match' : 'Start Match'}</span>
                    </>
                  )}
                </button>
              ) : (
                <div className="flex-1 py-2.5 rounded-2xl neu-inset text-center text-xs text-sky-300 font-medium">
                  Waiting for Host to start...
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
