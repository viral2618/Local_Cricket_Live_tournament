import type { Server as SocketIOServer } from 'socket.io';
import { getRedis, isRedisConfigured, isRedisConnected } from '../notifications/redis';

export type PredictPick = 'dot' | '1-2' | '4-6' | 'out';

export const VALID_PREDICT_PICKS = new Set<PredictPick>(['dot', '1-2', '4-6', 'out']);

const STREAK_TTL_SEC = 6 * 60 * 60; // 6 hours per match
const MAX_MATCH_STATES = 60;
const MAX_PICKERS_PER_MATCH = 600;

interface MatchPredictState {
  /** Key identifying the current pending ball window (so only 1 pick per ball) */
  ballKey: string;
  /** Map of actorKey -> pick */
  picks: Map<string, { pick: PredictPick; socketId: string; username: string }>;
  /** Live counts for current open ball */
  counts: Record<PredictPick, number>;
  /** Last resolved ball summary */
  lastResolved?: {
    ball: string;
    outcome: PredictPick | 'push';
    counts: Record<PredictPick, number>;
    resolvedAt: number;
  };
  updatedAt: number;
}

const matchStates = new Map<string, MatchPredictState>();
const memStreaks = new Map<string, number>(); // key: `${matchId}:${actorKey}` -> streak
const memSocketStreak = new Map<string, number>(); // key: `${matchId}:${socketId}` -> latest streak for quick chat badge

function emptyCounts(): Record<PredictPick, number> {
  return { dot: 0, '1-2': 0, '4-6': 0, out: 0 };
}

function getOrCreateState(matchId: string, ballKey = 'init'): MatchPredictState {
  let st = matchStates.get(matchId);
  if (!st) {
    if (matchStates.size >= MAX_MATCH_STATES) {
      const oldest = matchStates.keys().next().value;
      if (oldest) matchStates.delete(oldest);
    }
    st = {
      ballKey,
      picks: new Map(),
      counts: emptyCounts(),
      updatedAt: Date.now(),
    };
    matchStates.set(matchId, st);
  }
  return st;
}

export function normalizeActorKey(rawViewerId?: string, userId?: string, username?: string, socketId?: string): string {
  const cleanUser = String(userId || '').trim();
  if (cleanUser) return `u:${cleanUser.slice(0, 64)}`;
  const cleanViewer = String(rawViewerId || '').trim();
  if (cleanViewer.length >= 6 && cleanViewer.length <= 64) return `v:${cleanViewer}`;
  const cleanName = String(username || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (cleanName && cleanName !== 'guest' && cleanName !== 'fan') return `n:${cleanName.slice(0, 32)}`;
  return `s:${String(socketId || 'anon').slice(0, 48)}`;
}

function redisStreakKey(matchId: string, actorKey: string) {
  return `gc:predict:streak:${matchId}:${actorKey}`;
}

export async function getPlayerStreak(matchId: string, actorKey: string): Promise<number> {
  const memKey = `${matchId}:${actorKey}`;
  if (isRedisConfigured() && isRedisConnected()) {
    try {
      const raw = await getRedis().get(redisStreakKey(matchId, actorKey));
      if (raw !== null) {
        const n = Math.max(0, Math.floor(Number(raw) || 0));
        memStreaks.set(memKey, n);
        return n;
      }
    } catch {}
  }
  return memStreaks.get(memKey) ?? 0;
}

export function getSocketChatStreak(matchId: string, socketId: string, fallbackActorKey?: string): number {
  const direct = memSocketStreak.get(`${matchId}:${socketId}`);
  if (typeof direct === 'number' && direct > 0) return direct;
  if (fallbackActorKey) {
    return memStreaks.get(`${matchId}:${fallbackActorKey}`) ?? 0;
  }
  return 0;
}

async function setPlayerStreak(matchId: string, actorKey: string, socketId: string, streak: number): Promise<void> {
  const safe = Math.max(0, Math.min(99, Math.floor(streak)));
  const memKey = `${matchId}:${actorKey}`;
  if (safe === 0) memStreaks.delete(memKey);
  else memStreaks.set(memKey, safe);
  if (memStreaks.size > 5000) {
    const oldest = memStreaks.keys().next().value;
    if (oldest) memStreaks.delete(oldest);
  }
  if (safe === 0) memSocketStreak.delete(`${matchId}:${socketId}`);
  else memSocketStreak.set(`${matchId}:${socketId}`, safe);
  if (memSocketStreak.size > 5000) {
    const oldest = memSocketStreak.keys().next().value;
    if (oldest) memSocketStreak.delete(oldest);
  }

  if (isRedisConfigured() && isRedisConnected()) {
    try {
      const client = getRedis();
      if (safe === 0) await client.del(redisStreakKey(matchId, actorKey));
      else await client.set(redisStreakKey(matchId, actorKey), String(safe), 'EX', STREAK_TTL_SEC);
    } catch {}
  }
}

export function classifyBallOutcome(ballCode: string, wicketDropped = false): PredictPick | 'push' {
  const raw = String(ballCode || '').trim().toUpperCase();
  if (!raw) return 'push';
  if (wicketDropped || raw === 'W' || raw.endsWith('+W') || raw.startsWith('W') && raw !== 'WD') return 'out';
  if (raw.startsWith('NB')) return 'push'; // No-ball keeps streaks alive
  if (raw === '0' || raw === '.') return 'dot';
  if (raw === '4' || raw === '6') return '4-6';
  const numMatch = raw.match(/(\d+)/);
  if (numMatch) {
    const n = Number(numMatch[1]);
    if (n >= 4) return '4-6';
    if (n >= 1) return '1-2';
    return 'dot';
  }
  if (raw.startsWith('WD') || raw.startsWith('LB') || raw.startsWith('B')) return '1-2';
  return 'push';
}

export async function getPredictSnapshot(matchId: string, actorKey: string) {
  const st = matchStates.get(matchId);
  const myPick = st?.picks.get(actorKey)?.pick ?? null;
  const streak = await getPlayerStreak(matchId, actorKey);
  return {
    matchId,
    ballKey: st?.ballKey ?? 'live',
    counts: st?.counts ?? emptyCounts(),
    total: st ? st.picks.size : 0,
    myPick,
    streak,
    lastResolved: st?.lastResolved ?? null,
  };
}

export async function recordPredictPick(params: {
  matchId: string;
  actorKey: string;
  socketId: string;
  username: string;
  pick: PredictPick;
  io: SocketIOServer;
}) {
  const { matchId, actorKey, socketId, username, pick, io } = params;
  const st = getOrCreateState(matchId);
  const prev = st.picks.get(actorKey);
  if (prev) {
    st.counts[prev.pick] = Math.max(0, st.counts[prev.pick] - 1);
  } else if (st.picks.size >= MAX_PICKERS_PER_MATCH) {
    const oldest = st.picks.keys().next().value;
    if (oldest) {
      const oldEntry = st.picks.get(oldest);
      if (oldEntry) st.counts[oldEntry.pick] = Math.max(0, st.counts[oldEntry.pick] - 1);
      st.picks.delete(oldest);
    }
  }
  st.picks.set(actorKey, { pick, socketId, username });
  st.counts[pick] = (st.counts[pick] || 0) + 1;
  st.updatedAt = Date.now();

  const streak = await getPlayerStreak(matchId, actorKey);
  if (streak > 0) memSocketStreak.set(`${matchId}:${socketId}`, streak);

  const payload = {
    matchId,
    ballKey: st.ballKey,
    counts: { ...st.counts },
    total: st.picks.size,
  };
  io.to(`match:${matchId}`).emit('predict:stats', payload);
  return {
    ok: true,
    ...payload,
    myPick: pick,
    streak,
  };
}

/**
 * Resolves all open picks for the match against the revealed delivery.
 * Always called at the exact moment the public score is revealed (respects No-Spoiler delay).
 */
export async function resolveBallPrediction(params: {
  matchId: string;
  ballCode: string;
  nextBallKey: string;
  wicketFell?: boolean;
  io: SocketIOServer;
}) {
  const { matchId, ballCode, nextBallKey, wicketFell, io } = params;
  const st = matchStates.get(matchId);
  const outcome = classifyBallOutcome(ballCode, Boolean(wicketFell));
  const countsSnapshot = st ? { ...st.counts } : emptyCounts();
  const entries = st ? Array.from(st.picks.entries()) : [];

  const resolved = {
    ball: ballCode,
    outcome,
    counts: countsSnapshot,
    resolvedAt: Date.now(),
  };

  if (st) {
    st.ballKey = nextBallKey;
    st.picks.clear();
    st.counts = emptyCounts();
    st.lastResolved = resolved;
    st.updatedAt = Date.now();
  } else {
    const next = getOrCreateState(matchId, nextBallKey);
    next.lastResolved = resolved;
  }

  let topStreak = 0;
  let topWinner = '';
  const updates = entries.map(async ([actorKey, entry]) => {
    const prevStreak = await getPlayerStreak(matchId, actorKey);
    const isPush = outcome === 'push';
    const won = !isPush && entry.pick === outcome;
    const nextStreak = isPush ? prevStreak : won ? prevStreak + 1 : 0;
    await setPlayerStreak(matchId, actorKey, entry.socketId, nextStreak);
    if (won && nextStreak > topStreak) {
      topStreak = nextStreak;
      topWinner = entry.username;
    }
    io.to(entry.socketId).emit('predict:my', {
      matchId,
      won,
      isPush,
      lastPick: entry.pick,
      outcome,
      ball: ballCode,
      streak: nextStreak,
    });
  });

  if (updates.length > 0) {
    await Promise.allSettled(updates);
  }

  io.to(`match:${matchId}`).emit('predict:resolved', {
    matchId,
    ballKey: nextBallKey,
    ...resolved,
    topStreak: topStreak >= 2 ? topStreak : 0,
    topWinner: topStreak >= 2 ? topWinner : '',
  });
}

export function clearMatchPredictions(matchId: string) {
  matchStates.delete(matchId);
  const prefix = `${matchId}:`;
  for (const k of memSocketStreak.keys()) {
    if (k.startsWith(prefix)) memSocketStreak.delete(k);
  }
}
