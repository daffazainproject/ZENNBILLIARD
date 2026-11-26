import React, { useCallback, useEffect, useState } from 'react';
import { Check, Search, Trash2, UserPlus, X } from 'lucide-react';
import { safeFetchJson } from '../services/apiFallback.ts';
import { audioEngine } from '../services/audio.ts';
import {
  fetchFirestoreFriends,
  fetchFirestoreRecommendedPlayers,
  removeFirestoreFriendship,
  respondFirestoreFriendRequest,
  sendFirestoreFriendRequest,
} from '../services/firestoreFriends.ts';
import { isFirebaseSessionActive, parseRoomErrorMessage } from '../services/firestoreRooms.ts';
import { PlayerAvatar } from './PlayerAvatar.tsx';

interface FriendPlayer {
  uid: string;
  playerId: string;
  username: string;
  avatar: string;
  frame: string;
  level: number;
  rating: number;
  online: boolean;
}

interface FriendEntry {
  friendshipId: string;
  status: 'pending' | 'accepted';
  direction: 'incoming' | 'outgoing';
  player: FriendPlayer;
  source?: 'server' | 'firestore';
}

interface FriendsModalProps {
  currentUid: string;
  token: string;
  isFirebaseAccount: boolean;
  onInviteToPrivateRoom: (friend?: { uid: string; username: string }) => void;
  onClose: () => void;
}

export const FriendsModal: React.FC<FriendsModalProps> = ({
  currentUid,
  token,
  isFirebaseAccount,
  onInviteToPrivateRoom,
  onClose,
}) => {
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [recommendedPlayers, setRecommendedPlayers] = useState<FriendPlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadFriends = useCallback(async () => {
    try {
      const merged = new Map<string, FriendEntry>();

      if (token) {
        const res = await safeFetchJson<{ friends: FriendEntry[] }>('/api/friends', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok && res.data?.friends) {
          for (const entry of res.data.friends) {
            merged.set(entry.player.uid, { ...entry, source: 'server' });
          }
        }
      }

      if (isFirebaseAccount || isFirebaseSessionActive()) {
        const fsFriends = await fetchFirestoreFriends(currentUid).catch(() => []);
        for (const entry of fsFriends) {
          if (!merged.has(entry.player.uid)) {
            merged.set(entry.player.uid, { ...entry, source: 'firestore' });
          }
        }
      }

      setFriends(Array.from(merged.values()));
    } finally {
      setLoading(false);
    }
  }, [currentUid, isFirebaseAccount, token]);

  const searchPlayers = useCallback(
    async (q: string) => {
      const merged = new Map<string, FriendPlayer>();

      if (token) {
        const res = await safeFetchJson<{ players: FriendPlayer[] }>(
          `/api/players/search?q=${encodeURIComponent(q)}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (res.ok && res.data?.players) {
          for (const p of res.data.players) {
            if (p.uid !== currentUid) {
              merged.set(p.uid, p);
            }
          }
        }
      }

      if (isFirebaseAccount || isFirebaseSessionActive()) {
        const fsPlayers = await fetchFirestoreRecommendedPlayers(currentUid, q).catch(() => []);
        for (const p of fsPlayers) {
          if (!merged.has(p.uid)) {
            merged.set(p.uid, p);
          } else if (p.online) {
            merged.set(p.uid, { ...merged.get(p.uid)!, online: true });
          }
        }
      }

      const sorted = Array.from(merged.values()).sort((a, b) => {
        if (a.online !== b.online) return a.online ? -1 : 1;
        return b.rating - a.rating;
      });
      setRecommendedPlayers(sorted);
    },
    [currentUid, isFirebaseAccount, token],
  );

  useEffect(() => {
    void loadFriends();
    void searchPlayers('');
  }, [loadFriends, searchPlayers]);

  const handleAddFriend = async (friendId: string) => {
    audioEngine.playClick();
    setFeedback(null);

    if (token) {
      const res = await safeFetchJson<{ error?: string }>('/api/friends/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ friendId }),
      });
      if (res.ok) {
        setFeedback('Friend request sent!');
        void loadFriends();
        return;
      }
      if (res.isBackendAvailable && res.status !== 404) {
        // Also try Firestore if user is cross-device Firebase account and server didn't have target
        if (!(isFirebaseSessionActive() && res.status === 404)) {
          setFeedback(res.data?.error || 'Could not send friend request.');
          return;
        }
      }
    }

    if (isFirebaseSessionActive()) {
      try {
        const fsRes = await sendFirestoreFriendRequest(currentUid, friendId);
        if (fsRes.ok) {
          setFeedback('Friend request sent via cloud club!');
          void loadFriends();
        } else {
          setFeedback(fsRes.error);
        }
      } catch (err) {
        setFeedback(parseRoomErrorMessage(err));
      }
      return;
    }

    setFeedback('Sign in with Google or connect to live server to add friends.');
  };

  const handleRespond = async (entry: FriendEntry, accept: boolean) => {
    audioEngine.playClick();
    if (entry.source === 'firestore') {
      await respondFirestoreFriendRequest(entry.friendshipId, accept);
      void loadFriends();
      return;
    }
    if (token) {
      await safeFetchJson('/api/friends/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ friendshipId: entry.friendshipId, accept }),
      });
    }
    void loadFriends();
  };

  const handleRemove = async (entry: FriendEntry) => {
    audioEngine.playClick();
    if (entry.source === 'firestore') {
      await removeFirestoreFriendship(entry.friendshipId);
      void loadFriends();
      return;
    }
    if (token) {
      await safeFetchJson('/api/friends/remove', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ friendshipId: entry.friendshipId }),
      });
    }
    void loadFriends();
  };

  const friendUids = new Set(friends.map((f) => f.player.uid));

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Friends"
        className="w-full max-w-2xl bg-[#102660] border-2 border-white/25 rounded-3xl p-6 shadow-2xl space-y-5 max-h-[88vh] flex flex-col"
      >
        <div className="flex items-center justify-between border-b border-white/15 pb-3">
          <h2 className="font-display text-xl font-bold text-yellow-300">Club Friends &amp; Invites</h2>
          <button
            type="button"
            aria-label="Close Friends"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-blue-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search Players */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void searchPlayers(searchQuery);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-blue-200 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                void searchPlayers(e.target.value);
              }}
              placeholder="Search username or Player ID..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0c1e4d] border border-white/20 text-sm text-white placeholder:text-blue-200/50 focus:outline-none focus:border-yellow-400"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 border border-white/25 text-white text-xs font-bold"
          >
            Search
          </button>
        </form>

        {feedback && (
          <div className="text-xs text-sky-100 bg-blue-900/70 border border-sky-400/40 rounded-xl px-3 py-2">
            {feedback}
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-5 pr-1">
          {/* Friend List & Requests */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Your Friends &amp; Requests ({friends.length})
            </h3>
            {loading ? (
              <div className="text-xs text-slate-400 py-3">Loading friends...</div>
            ) : friends.length === 0 ? (
              <div className="text-xs text-blue-200 py-3 bg-[#0c1e4d] border border-white/10 rounded-xl p-4 text-center">
                No friends added yet. Add registered players from Recommended Players below!
              </div>
            ) : (
              <div className="space-y-2">
                {friends.map((entry) => (
                  <div
                    key={entry.friendshipId}
                    className="flex items-center justify-between p-3 rounded-xl bg-[#0c1e4d] border border-white/15"
                  >
                    <div className="flex items-center gap-3">
                      <PlayerAvatar
                        avatarId={entry.player.avatar}
                        frameId={entry.player.frame}
                        username={entry.player.username}
                        size="sm"
                        online={entry.player.online}
                      />
                      <div>
                        <div className="text-sm font-bold text-white flex items-center gap-2">
                          <span>{entry.player.username}</span>
                          <span className="text-[11px] font-mono-tabular text-amber-300">
                            Elo {entry.player.rating}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {entry.status === 'accepted'
                            ? entry.player.online
                              ? 'Online'
                              : 'Registered'
                            : entry.direction === 'incoming'
                              ? 'Incoming Friend Request'
                              : 'Request Pending'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {entry.status === 'pending' && entry.direction === 'incoming' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleRespond(entry, true)}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Accept</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRespond(entry, false)}
                            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-xs"
                          >
                            Reject
                          </button>
                        </>
                      )}

                      {entry.status === 'accepted' && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onInviteToPrivateRoom({
                              uid: entry.player.uid,
                              username: entry.player.username,
                            });
                          }}
                          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
                        >
                          Invite to Play
                        </button>
                      )}

                      <button
                        type="button"
                        aria-label={`Remove ${entry.player.username}`}
                        onClick={() => void handleRemove(entry)}
                        className="p-1.5 rounded-lg hover:bg-red-950/60 text-slate-400 hover:text-red-300"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recommended Registered & Online Players */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Recommended Players · Registered &amp; Online ({recommendedPlayers.length})
            </h3>
            {recommendedPlayers.length === 0 ? (
              <div className="text-xs text-slate-500 py-2">
                No other registered accounts found yet. Invite friends or register another account!
              </div>
            ) : (
              <div className="space-y-2" data-testid="recommended-players-list">
                {recommendedPlayers.map((player) => (
                  <div
                    key={player.uid}
                    data-testid={`recommended-player-${player.uid}`}
                    className="flex items-center justify-between p-3 rounded-xl bg-[#0c1e4d] border border-white/15"
                  >
                    <div className="flex items-center gap-3">
                      <PlayerAvatar
                        avatarId={player.avatar}
                        frameId={player.frame}
                        username={player.username}
                        size="sm"
                        online={player.online}
                      />
                      <div>
                        <div className="text-sm font-bold text-white">{player.username}</div>
                        <div className="text-[11px] font-mono-tabular text-blue-200">
                          {player.playerId} · Elo {player.rating} · {player.online ? 'Online' : 'Registered'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={friendUids.has(player.uid)}
                      onClick={() => void handleAddFriend(player.uid)}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 border border-white/20 disabled:opacity-45 text-white text-xs font-bold flex items-center gap-1"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{friendUids.has(player.uid) ? 'Added' : 'Add Friend'}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
