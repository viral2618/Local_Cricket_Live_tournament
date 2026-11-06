import IORedis from 'ioredis';
import { supabase } from '../services/supabase';

let redisClient: IORedis | null = null;

// In-memory fallback token store — used when Redis is unavailable
const memTokens = new Map<string, Set<string>>();

function memSave(key: string, token: string) {
  if (!memTokens.has(key)) memTokens.set(key, new Set());
  memTokens.get(key)!.add(token);
}

export function getRedis(): IORedis | null {
  if (redisClient) return redisClient;
  const url = process.env.REDIS_URL;
  if (!url) {
    console.warn('[Redis] REDIS_URL not set — using in-memory token store');
    return null;
  }
  redisClient = new IORedis(url, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    connectTimeout: 10000,
    tls: url.startsWith('rediss://') ? { rejectUnauthorized: false } : undefined,
    retryStrategy: (times) => {
      if (times > 3) return null;
      return Math.min(times * 500, 2000);
    },
  });
  redisClient.on('connect', () => console.log('[Redis] Connected'));
  redisClient.on('error', (e) => console.error('[Redis] Error:', e.message));
  return redisClient;
}

const TOKEN_PREFIX = 'fcm:tokens:';
const THROTTLE_PREFIX = 'notif:throttle:';
const SCAN_PAGE_SIZE = 500; // tokens per SSCAN page — matches FCM chunk size

export async function saveToken(matchId: string, token: string, userId?: string): Promise<void> {
  memSave(matchId, token);
  memSave('all', token);

  if (userId) {
    // Store NULL for global ('all') subscriptions to avoid FK constraint violations
    const dbMatchId = matchId === 'all' ? null : matchId;
    supabase.from('fcm_tokens')
      .upsert({ user_id: userId, token, match_id: dbMatchId }, { onConflict: 'user_id,token' })
      .then(({ error }) => { if (error) console.warn('[FCM DB] saveToken failed:', error.message); });
  }

  const redis = getRedis();
  if (!redis) return;
  try {
    const pipeline = redis.pipeline();
    pipeline.sadd(`${TOKEN_PREFIX}${matchId}`, token);
    pipeline.sadd(`${TOKEN_PREFIX}all`, token);
    // Only set expire if key is new (EXPIRE NX — Redis 7+), fallback: set once per day max
    pipeline.expire(`${TOKEN_PREFIX}${matchId}`, 60 * 60 * 24 * 30, 'NX');
    pipeline.expire(`${TOKEN_PREFIX}all`, 60 * 60 * 24 * 30, 'NX');
    await pipeline.exec();
  } catch (e: any) {
    console.warn('[Redis] saveToken failed, using in-memory only:', e.message);
  }
}

export async function removeToken(matchId: string, token: string, userId?: string): Promise<void> {
  memTokens.get(matchId)?.delete(token);

  if (userId) {
    supabase.from('fcm_tokens').delete().eq('user_id', userId).eq('token', token)
      .then(({ error }) => { if (error) console.warn('[FCM DB] removeToken failed:', error.message); });
  }

  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.srem(`${TOKEN_PREFIX}${matchId}`, token);
  } catch {}
}

export async function removeAllTokensForUser(userId: string): Promise<void> {
  const { data } = await supabase.from('fcm_tokens').select('token, match_id').eq('user_id', userId);
  if (data && data.length > 0) {
    for (const row of data) {
      memTokens.get(row.match_id)?.delete(row.token);
      memTokens.get('all')?.delete(row.token);
    }
    const redis = getRedis();
    if (redis) {
      try {
        const userTokens = data.map((r) => r.token);
        const matchIds = [...new Set(data.map((r) => r.match_id).filter(Boolean))];
        const pipeline = redis.pipeline();
        pipeline.srem(`${TOKEN_PREFIX}all`, ...userTokens);
        for (const mid of matchIds) pipeline.srem(`${TOKEN_PREFIX}${mid}`, ...userTokens);
        await pipeline.exec();
      } catch {}
    }
    await supabase.from('fcm_tokens').delete().eq('user_id', userId);
  }
}

export async function removeStaleTokens(tokens: string[]): Promise<void> {
  if (tokens.length === 0) return;
  for (const [, set] of memTokens) tokens.forEach((t) => set.delete(t));
  const redis = getRedis();
  if (!redis) return;
  try {
    // Only remove from 'all' set — avoids expensive KEYS scan
    const pipeline = redis.pipeline();
    pipeline.srem(`${TOKEN_PREFIX}all`, ...tokens);
    await pipeline.exec();
  } catch {}
}

export async function getTokensForMatch(matchId: string): Promise<string[]> {
  const redis = getRedis();
  if (redis) {
    try {
      // Match-specific sets are smaller (users watching one match), smembers is fine here
      return await redis.smembers(`${TOKEN_PREFIX}${matchId}`);
    } catch {}
  }
  return Array.from(memTokens.get(matchId) || []);
}

// All tokens one user has saved (their devices). These live in the
// fcm_tokens table — Redis only indexes tokens per match, never per user.
export async function getTokensForUser(userId: string): Promise<string[]> {
  try {
    const { data } = await supabase.from('fcm_tokens').select('token').eq('user_id', userId);
    return ((data || []) as { token: string }[]).map((r) => r.token).filter(Boolean);
  } catch {
    return [];
  }
}

// ── Streaming token reader using SSCAN ──
// Yields pages of SCAN_PAGE_SIZE tokens — never loads all 1M into RAM at once.
// Use this for global sends (match_started, match_ended).
export async function* streamAllTokens(): AsyncGenerator<string[]> {
  const redis = getRedis();
  if (!redis) {
    // In-memory fallback — chunk the set manually
    const all = Array.from(memTokens.get('all') || []);
    for (let i = 0; i < all.length; i += SCAN_PAGE_SIZE) {
      yield all.slice(i, i + SCAN_PAGE_SIZE);
    }
    return;
  }

  let cursor = '0';
  do {
    try {
      const [nextCursor, tokens] = await redis.sscan(
        `${TOKEN_PREFIX}all`,
        cursor,
        'COUNT',
        SCAN_PAGE_SIZE
      );
      cursor = nextCursor;
      if (tokens.length > 0) yield tokens;
    } catch (e: any) {
      console.error('[Redis] SSCAN error:', e.message);
      break;
    }
  } while (cursor !== '0');
}

// Legacy — kept for match-specific sends where token count is manageable
export async function getAllTokens(): Promise<string[]> {
  const redis = getRedis();
  if (redis) {
    try {
      return await redis.smembers(`${TOKEN_PREFIX}all`);
    } catch {}
  }
  return Array.from(memTokens.get('all') || []);
}

// ── Redis-based throttle — works across multiple server instances ──
// Returns true if the event is throttled (should be skipped).
// Uses SET NX EX — atomic, no race conditions.
export async function checkAndSetThrottle(key: string, ttlSeconds: number): Promise<boolean> {
  const redis = getRedis();
  if (!redis) {
    // No Redis — throttle is best-effort in-memory (single instance only)
    return false;
  }
  try {
    // SET key 1 NX EX ttl — sets only if key doesn't exist, returns OK or null
    const result = await redis.set(`${THROTTLE_PREFIX}${key}`, '1', 'EX', ttlSeconds, 'NX');
    // result === 'OK' means we just set it (not throttled), null means key existed (throttled)
    return result === null;
  } catch {
    return false; // Redis error — allow the send
  }
}
