import { supabase, isSupabaseConfigured } from '../services/supabase';

// In-memory cache + Supabase persistent backing store for FCM device tokens
interface MockRedisClient {
  get: (k: string) => Promise<string | null>;
  set: (k: string, v: string, ...args: any[]) => Promise<'OK' | null>;
  del: (k: string) => Promise<number>;
  sadd: (k: string, ...members: string[]) => Promise<number>;
  srem: (k: string, ...members: string[]) => Promise<number>;
  smembers: (k: string) => Promise<string[]>;
  sscan: (k: string, cursor: string, ...args: any[]) => Promise<[string, string[]]>;
  expire: (k: string, seconds: number, ...args: any[]) => Promise<number>;
  pipeline: () => any;
}

const kvStore = new Map<string, string>();
const memTokens = new Map<string, Set<string>>();

function memSave(key: string, token: string) {
  if (!memTokens.has(key)) memTokens.set(key, new Set());
  memTokens.get(key)!.add(token);
}

const mockRedis: MockRedisClient = {
  get: async (k: string) => kvStore.get(k) ?? null,
  set: async (k: string, v: string, ...args: any[]) => {
    const hasNX = args.includes('NX');
    if (hasNX && kvStore.has(k)) return null;
    kvStore.set(k, v);
    return 'OK';
  },
  del: async (k: string) => (kvStore.delete(k) ? 1 : 0),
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
  expire: async () => 1,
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

export function getRedis(): MockRedisClient | null {
  return mockRedis;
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
        // migration_fcm_tokens.sql defines `match_id text not null default 'all'`.
        // Try saving with `cleanMatchId` first; if an older schema has a nullable UUID FK,
        // fall back cleanly to `match_id: null`.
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

  await mockRedis.sadd(`${TOKEN_PREFIX}${cleanMatchId}`, token);
  await mockRedis.sadd(`${TOKEN_PREFIX}all`, token);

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

  await mockRedis.srem(`${TOKEN_PREFIX}${matchId}`, token);
}

export async function removeAllTokensForUser(userId: string): Promise<void> {
  memTokens.delete(`user:${userId}`);
  if (!isSupabaseConfigured) return;
  const { data } = await supabase.from('fcm_tokens').select('token, match_id').eq('user_id', userId);
  if (data && data.length > 0) {
    for (const row of data as any[]) {
      memTokens.get(row.match_id)?.delete(row.token);
      memTokens.get('all')?.delete(row.token);
      await mockRedis.srem(`${TOKEN_PREFIX}all`, row.token);
      if (row.match_id) await mockRedis.srem(`${TOKEN_PREFIX}${row.match_id}`, row.token);
    }
    await supabase.from('fcm_tokens').delete().eq('user_id', userId);
  }
}

export async function removeStaleTokens(tokens: string[]): Promise<void> {
  if (tokens.length === 0) return;
  for (const [, set] of memTokens) tokens.forEach((t) => set.delete(t));
  await mockRedis.srem(`${TOKEN_PREFIX}all`, ...tokens);
  if (isSupabaseConfigured) {
    try {
      await supabase.from('fcm_tokens').delete().in('token', tokens);
    } catch (e: any) {
      console.warn('[FCM DB] removeStaleTokens failed:', e?.message || e);
    }
  }
}

export async function getTokensForMatch(matchId: string): Promise<string[]> {
  const unique = new Set<string>([
    ...(await mockRedis.smembers(`${TOKEN_PREFIX}${matchId}`)),
    ...(await mockRedis.smembers(`${TOKEN_PREFIX}all`)),
  ]);
  if (isSupabaseConfigured) {
    try {
      const { data } = await supabase
        .from('fcm_tokens')
        .select('token, match_id');
      for (const row of (data || []) as { token?: string; match_id?: string | null }[]) {
        if (!row.token) continue;
        if (!row.match_id || row.match_id === 'all' || row.match_id === matchId) {
          unique.add(row.token);
        }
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
  const unique = new Set<string>(await mockRedis.smembers(`${TOKEN_PREFIX}all`));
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
  const existing = kvStore.get(fullKey);
  if (existing && Number(existing) > Date.now()) {
    return true;
  }
  kvStore.set(fullKey, String(Date.now() + ttlSeconds * 1000));
  return false;
}
