import Redis from 'ioredis';
import { supabase, isSupabaseConfigured } from '../services/supabase';

/**
 * Unified Redis client supporting:
 * 1) Real Redis (Upstash `rediss://`, Redis Cloud free tier, or local `redis://`)
 *    whenever `REDIS_URL` is configured.
 * 2) Automatic TTL-aware in-memory fallback when `REDIS_URL` is unset or temporarily
 *    unreachable, so a live match never crashes due to cache/Redis hiccups.
 */
export interface RedisLikeClient {
  get: (k: string) => Promise<string | null>;
  set: (k: string, v: string, ...args: any[]) => Promise<'OK' | null>;
  del: (...keys: string[]) => Promise<number>;
  sadd: (k: string, ...members: string[]) => Promise<number>;
  srem: (k: string, ...members: string[]) => Promise<number>;
  smembers: (k: string) => Promise<string[]>;
  sscan: (k: string, cursor: string, ...args: any[]) => Promise<[string, string[]]>;
  expire: (k: string, seconds: number, ...args: any[]) => Promise<number>;
  hgetall: (k: string) => Promise<Record<string, string>>;
  pipeline: () => any;
}

const MAX_MEM_KV = 5000;
const kvStore = new Map<string, { value: string; expiresAt: number | null }>();
const memTokens = new Map<string, Set<string>>();

function isExpired(entry?: { expiresAt: number | null }): boolean {
  return !!entry && entry.expiresAt !== null && entry.expiresAt <= Date.now();
}

function pruneMemKv(): void {
  if (kvStore.size <= MAX_MEM_KV) return;
  const now = Date.now();
  for (const [k, entry] of kvStore) {
    if (entry.expiresAt !== null && entry.expiresAt <= now) kvStore.delete(k);
  }
  while (kvStore.size > MAX_MEM_KV) {
    const oldest = kvStore.keys().next().value;
    if (!oldest) break;
    kvStore.delete(oldest);
  }
}

function memSave(key: string, token: string) {
  if (!memTokens.has(key)) memTokens.set(key, new Set());
  memTokens.get(key)!.add(token);
}

const mockRedis: RedisLikeClient = {
  get: async (k: string) => {
    const entry = kvStore.get(k);
    if (!entry) return null;
    if (isExpired(entry)) {
      kvStore.delete(k);
      return null;
    }
    return entry.value;
  },
  set: async (k: string, v: string, ...args: any[]) => {
    const upper = args.map((a) => (typeof a === 'string' ? a.toUpperCase() : a));
    const hasNX = upper.includes('NX');
    const existing = kvStore.get(k);
    if (existing && isExpired(existing)) kvStore.delete(k);
    if (hasNX && kvStore.has(k)) return null;

    let expiresAt: number | null = null;
    const exIdx = upper.indexOf('EX');
    if (exIdx >= 0 && typeof args[exIdx + 1] === 'number') {
      expiresAt = Date.now() + args[exIdx + 1] * 1000;
    } else {
      const pxIdx = upper.indexOf('PX');
      if (pxIdx >= 0 && typeof args[pxIdx + 1] === 'number') {
        expiresAt = Date.now() + args[pxIdx + 1];
      }
    }
    kvStore.set(k, { value: v, expiresAt });
    pruneMemKv();
    return 'OK';
  },
  del: async (...keys: string[]) => {
    let count = 0;
    for (const k of keys) {
      if (kvStore.delete(k)) count++;
      memTokens.delete(k);
    }
    return count;
  },
  sadd: async (k: string, ...members: string[]) => {
    if (!memTokens.has(k)) memTokens.set(k, new Set());
    const set = memTokens.get(k)!;
    let added = 0;
    for (const m of members) {
      if (!set.has(m)) {
        set.add(m);
        added++;
      }
    }
    return added;
  },
  srem: async (k: string, ...members: string[]) => {
    const set = memTokens.get(k);
    if (!set) return 0;
    let removed = 0;
    for (const m of members) {
      if (set.delete(m)) removed++;
    }
    return removed;
  },
  smembers: async (k: string) => Array.from(memTokens.get(k) || []),
  sscan: async (k: string) => ['0', Array.from(memTokens.get(k) || [])],
  expire: async (k: string, seconds: number) => {
    const entry = kvStore.get(k);
    if (!entry) return 0;
    entry.expiresAt = Date.now() + seconds * 1000;
    return 1;
  },
  hgetall: async () => ({}),
  pipeline: () => {
    const ops: (() => Promise<any>)[] = [];
    const pipe: any = {
      sadd: (k: string, ...m: string[]) => { ops.push(() => mockRedis.sadd(k, ...m)); return pipe; },
      srem: (k: string, ...m: string[]) => { ops.push(() => mockRedis.srem(k, ...m)); return pipe; },
      expire: (k: string, s: number, ...a: any[]) => { ops.push(() => mockRedis.expire(k, s, ...a)); return pipe; },
      exec: async () => Promise.all(ops.map((fn) => fn().then((r) => [null, r]))),
    };
    return pipe;
  },
};

// ── Optional real Redis (Upstash `rediss://` / Redis Cloud / self-hosted) ──
const RAW_REDIS_URL = (process.env.REDIS_URL || '').trim();
const HAS_REAL_REDIS_URL =
  /^rediss?:\/\//i.test(RAW_REDIS_URL) && !/your-redis|example\.com/i.test(RAW_REDIS_URL);

let realRedis: Redis | null = null;
let realRedisReady = false;
let loggedRedisErr = false;

if (HAS_REAL_REDIS_URL) {
  try {
    const useTls = RAW_REDIS_URL.toLowerCase().startsWith('rediss://');
    realRedis = new Redis(RAW_REDIS_URL, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      connectTimeout: 8000,
      ...(useTls ? { tls: {} } : {}),
      retryStrategy: (times) => Math.min(times * 500, 10_000),
    });

    realRedis.on('ready', () => {
      realRedisReady = true;
      loggedRedisErr = false;
      console.log('[Redis] Connected successfully');
    });
    realRedis.on('end', () => {
      realRedisReady = false;
    });
    realRedis.on('error', (err) => {
      realRedisReady = false;
      if (!loggedRedisErr) {
        loggedRedisErr = true;
        console.warn(`[Redis] Connection issue (${err?.message || 'error'}) — falling back to in-memory cache`);
      }
    });
  } catch (err: any) {
    realRedis = null;
    realRedisReady = false;
    console.warn(`[Redis] Init failed (${err?.message || err}) — using in-memory cache`);
  }
}

export function isRedisConfigured(): boolean {
  return HAS_REAL_REDIS_URL;
}

export function isRedisConnected(): boolean {
  return Boolean(realRedis && realRedisReady);
}

/**
 * Returns the live ioredis client when connected, or the TTL-aware in-memory
 * fallback so callers never crash during local dev or transient Redis blips.
 */
export function getRedis(): RedisLikeClient {
  if (realRedis && realRedisReady) {
    return realRedis as unknown as RedisLikeClient;
  }
  return mockRedis;
}

export async function closeRedis(): Promise<void> {
  if (!realRedis) return;
  try {
    await realRedis.quit();
  } catch {
    realRedis.disconnect();
  } finally {
    realRedisReady = false;
  }
}

const TOKEN_PREFIX = 'fcm:tokens:';
const THROTTLE_PREFIX = 'notif:throttle:';
const SCAN_PAGE_SIZE = 500;

export interface SaveTokenResult {
  savedToDb: boolean;
  dbError?: string;
}

export async function saveToken(matchId: string, token: string, userId?: string): Promise<SaveTokenResult> {
  const cleanMatchId = matchId || 'all';
  memSave(cleanMatchId, token);
  memSave('all', token);

  let savedToDb = false;
  let dbError: string | undefined;

  if (userId) {
    memSave(`user:${userId}`, token);
    if (isSupabaseConfigured) {
      try {
        let { error } = await supabase
          .from('fcm_tokens')
          .upsert({ user_id: userId, token, match_id: cleanMatchId }, { onConflict: 'user_id,token' });

        if (error && cleanMatchId === 'all' && /uuid|foreign key|22P02|23503/i.test(`${error.code || ''} ${error.message || ''}`)) {
          const retry = await supabase
            .from('fcm_tokens')
            .upsert({ user_id: userId, token, match_id: null }, { onConflict: 'user_id,token' });
          error = retry.error;
        }

        if (error) {
          dbError = error.message;
          console.warn('[FCM DB] saveToken failed:', error.message);
        } else {
          savedToDb = true;
        }
      } catch (e: any) {
        dbError = e?.message || String(e);
        console.warn('[FCM DB] saveToken exception:', dbError);
      }
    }
  }

  try {
    const client = getRedis();
    await client.sadd(`${TOKEN_PREFIX}${cleanMatchId}`, token);
    await client.sadd(`${TOKEN_PREFIX}all`, token);
  } catch {}

  return { savedToDb, dbError };
}

export async function removeToken(matchId: string, token: string, userId?: string): Promise<void> {
  memTokens.get(matchId)?.delete(token);

  if (userId) {
    memTokens.get(`user:${userId}`)?.delete(token);
    if (isSupabaseConfigured) {
      try {
        const { error } = await supabase.from('fcm_tokens').delete().eq('user_id', userId).eq('token', token);
        if (error) console.warn('[FCM DB] removeToken failed:', error.message);
      } catch (e: any) {
        console.warn('[FCM DB] removeToken exception:', e?.message || e);
      }
    }
  }

  try {
    await getRedis().srem(`${TOKEN_PREFIX}${matchId}`, token);
  } catch {}
}

export async function removeAllTokensForUser(userId: string): Promise<void> {
  memTokens.delete(`user:${userId}`);
  if (!isSupabaseConfigured) return;
  const { data } = await supabase.from('fcm_tokens').select('token, match_id').eq('user_id', userId);
  if (data && data.length > 0) {
    const client = getRedis();
    for (const row of data as any[]) {
      memTokens.get(row.match_id)?.delete(row.token);
      memTokens.get('all')?.delete(row.token);
      try {
        await client.srem(`${TOKEN_PREFIX}all`, row.token);
        if (row.match_id) await client.srem(`${TOKEN_PREFIX}${row.match_id}`, row.token);
      } catch {}
    }
    await supabase.from('fcm_tokens').delete().eq('user_id', userId);
  }
}

export async function removeStaleTokens(tokens: string[]): Promise<void> {
  if (tokens.length === 0) return;
  for (const [, set] of memTokens) tokens.forEach((t) => set.delete(t));
  try {
    await getRedis().srem(`${TOKEN_PREFIX}all`, ...tokens);
  } catch {}
  if (isSupabaseConfigured) {
    try {
      await supabase.from('fcm_tokens').delete().in('token', tokens);
    } catch (e: any) {
      console.warn('[FCM DB] removeStaleTokens failed:', e?.message || e);
    }
  }
}

export async function getTokensForMatch(matchId: string): Promise<string[]> {
  const unique = new Set<string>();
  try {
    const client = getRedis();
    const [mToks, aToks] = await Promise.all([
      client.smembers(`${TOKEN_PREFIX}${matchId}`),
      client.smembers(`${TOKEN_PREFIX}all`),
    ]);
    mToks.forEach((t) => unique.add(t));
    aToks.forEach((t) => unique.add(t));
  } catch {}

  if (isSupabaseConfigured) {
    try {
      const safeMatchId = /^[a-zA-Z0-9_-]{1,64}$/.test(matchId) ? matchId : '';
      const query = safeMatchId
        ? supabase.from('fcm_tokens').select('token').or(`match_id.is.null,match_id.eq.all,match_id.eq.${safeMatchId}`)
        : supabase.from('fcm_tokens').select('token').or('match_id.is.null,match_id.eq.all');
      const { data } = await query;
      for (const row of (data || []) as { token?: string }[]) {
        if (row.token) unique.add(row.token);
      }
    } catch (e: any) {
      console.warn('[FCM DB] getTokensForMatch failed:', e?.message || e);
    }
  }
  return Array.from(unique);
}

export async function getTokensForUser(userId: string): Promise<string[]> {
  const unique = new Set<string>(memTokens.get(`user:${userId}`) || []);
  if (isSupabaseConfigured) {
    try {
      const { data } = await supabase.from('fcm_tokens').select('token').eq('user_id', userId);
      for (const row of (data || []) as { token: string }[]) {
        if (row.token) unique.add(row.token);
      }
    } catch {
      // keep any cached tokens
    }
  }
  return Array.from(unique);
}

export async function getAllTokens(): Promise<string[]> {
  const unique = new Set<string>();
  try {
    (await getRedis().smembers(`${TOKEN_PREFIX}all`)).forEach((t) => unique.add(t));
  } catch {}
  if (isSupabaseConfigured) {
    try {
      const { data } = await supabase.from('fcm_tokens').select('token');
      for (const row of (data || []) as { token?: string }[]) {
        if (row.token) unique.add(row.token);
      }
    } catch (e: any) {
      console.warn('[FCM DB] getAllTokens failed:', e?.message || e);
    }
  }
  return Array.from(unique);
}

export async function* streamAllTokens(): AsyncGenerator<string[]> {
  const all = await getAllTokens();
  for (let i = 0; i < all.length; i += SCAN_PAGE_SIZE) {
    yield all.slice(i, i + SCAN_PAGE_SIZE);
  }
}

export async function checkAndSetThrottle(key: string, ttlSeconds: number): Promise<boolean> {
  const fullKey = `${THROTTLE_PREFIX}${key}`;
  try {
    const result = await getRedis().set(fullKey, '1', 'EX', ttlSeconds, 'NX');
    return result === null;
  } catch {
    const fallback = await mockRedis.set(fullKey, '1', 'EX', ttlSeconds, 'NX');
    return fallback === null;
  }
}

const DEDUPE_PREFIX = 'notif:dedupe:';

/**
 * Atomically claims a notification eventId for `ttlSeconds`.
 * Returns `true` if this caller is the FIRST to process the event (safe to send),
 * or `false` if it was already claimed (duplicate / retry — skip sending).
 */
export async function claimEventOnce(eventId: string, ttlSeconds = 120): Promise<boolean> {
  const cleanId = String(eventId || '').trim().slice(0, 160);
  if (!cleanId) return true;
  const fullKey = `${DEDUPE_PREFIX}${cleanId}`;
  try {
    const result = await getRedis().set(fullKey, '1', 'EX', Math.max(1, ttlSeconds), 'NX');
    return result === 'OK';
  } catch {
    const fallback = await mockRedis.set(fullKey, '1', 'EX', Math.max(1, ttlSeconds), 'NX');
    return fallback === 'OK';
  }
}

export function normalizeTokenList(tokens: string[]): string[] {
  const unique = new Set<string>();
  for (const raw of tokens) {
    if (typeof raw !== 'string') continue;
    const t = raw.trim();
    if (t.length > 0 && t.length <= 4096) unique.add(t);
  }
  return Array.from(unique);
}
