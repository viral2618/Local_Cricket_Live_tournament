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

export async function saveToken(matchId: string, token: string, userId?: string): Promise<void> {
  memSave(matchId, token);
  memSave('all', token); // always add to global set for broadcast notifications

  if (userId) {
    supabase.from('fcm_tokens')
      .upsert({ user_id: userId, token, match_id: matchId }, { onConflict: 'user_id,token' })
      .then(({ error }) => { if (error) console.warn('[FCM DB] saveToken failed:', error.message); });
  }

  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.sadd(`${TOKEN_PREFIX}${matchId}`, token);
    await redis.sadd(`${TOKEN_PREFIX}all`, token); // always in global set
    await redis.expire(`${TOKEN_PREFIX}${matchId}`, 60 * 60 * 24 * 30);
    await redis.expire(`${TOKEN_PREFIX}all`, 60 * 60 * 24 * 30);
  } catch (e: any) {
    console.warn('[Redis] saveToken failed, using in-memory only:', e.message);
  }
}

export async function removeToken(matchId: string, token: string, userId?: string): Promise<void> {
  memTokens.get(matchId)?.delete(token);

  // Delete from DB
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
  // Get all tokens for this user from DB
  const { data } = await supabase.from('fcm_tokens').select('token, match_id').eq('user_id', userId);
  if (data && data.length > 0) {
    // Remove from in-memory
    for (const row of data) {
      memTokens.get(row.match_id)?.delete(row.token);
      memTokens.get('all')?.delete(row.token);
    }
    // Remove from Redis
    const redis = getRedis();
    if (redis) {
      try {
        const tokens = data.map((r) => r.token);
        const keys = await redis.keys(`${TOKEN_PREFIX}*`);
        if (keys.length > 0) {
          const pipeline = redis.pipeline();
          for (const key of keys) pipeline.srem(key, ...tokens);
          await pipeline.exec();
        }
      } catch {}
    }
    // Delete from DB
    await supabase.from('fcm_tokens').delete().eq('user_id', userId);
  }
}

export async function removeStaleTokens(tokens: string[]): Promise<void> {
  if (tokens.length === 0) return;
  for (const [key, set] of memTokens) tokens.forEach((t) => set.delete(t));
  const redis = getRedis();
  if (!redis) return;
  try {
    const keys = await redis.keys(`${TOKEN_PREFIX}*`);
    if (keys.length > 0) {
      const pipeline = redis.pipeline();
      for (const key of keys) pipeline.srem(key, ...tokens);
      await pipeline.exec();
    }
  } catch {}
}

export async function getTokensForMatch(matchId: string): Promise<string[]> {
  const redis = getRedis();
  if (redis) {
    try {
      return await redis.smembers(`${TOKEN_PREFIX}${matchId}`);
    } catch {}
  }
  // Fallback to in-memory
  return Array.from(memTokens.get(matchId) || []);
}

export async function getAllTokens(): Promise<string[]> {
  const redis = getRedis();
  if (redis) {
    try {
      return await redis.smembers(`${TOKEN_PREFIX}all`);
    } catch {}
  }
  // Fallback to in-memory
  return Array.from(memTokens.get('all') || []);
}
