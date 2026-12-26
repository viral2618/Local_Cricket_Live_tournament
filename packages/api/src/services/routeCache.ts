import { getRedis, isRedisConfigured, isRedisConnected } from '../notifications/redis';

const CACHE_PREFIX = 'gc:cache:v1:';
const MAX_L1_ENTRIES = 500;

interface L1Entry<T = unknown> {
  value: T;
  expiresAt: number;
}

const l1Cache = new Map<string, L1Entry>();
const inFlight = new Map<string, Promise<unknown>>();
const keyGenerations = new Map<string, number>();
const knownKeys = new Set<string>();

function getGeneration(key: string): number {
  return keyGenerations.get(key) ?? 0;
}

function bumpGeneration(key: string): void {
  keyGenerations.set(key, getGeneration(key) + 1);
  if (keyGenerations.size > MAX_L1_ENTRIES * 4) {
    const oldest = keyGenerations.keys().next().value;
    if (oldest !== undefined) keyGenerations.delete(oldest);
  }
}

function setL1<T>(key: string, value: T, ttlSec: number): void {
  if (l1Cache.has(key)) l1Cache.delete(key);
  l1Cache.set(key, { value, expiresAt: Date.now() + Math.max(1, ttlSec) * 1000 });
  knownKeys.add(key);
  if (l1Cache.size > MAX_L1_ENTRIES) {
    const oldest = l1Cache.keys().next().value;
    if (oldest !== undefined) l1Cache.delete(oldest);
  }
}

export type CacheSource = 'HIT-L1' | 'HIT-L2' | 'MISS';

export interface CachedResult<T> {
  value: T;
  source: CacheSource;
}

export interface RouteCacheOptions {
  /** In-process L1 TTL in seconds (ultra-fast <0.2ms hit) */
  l1TtlSec: number;
  /** Shared Redis L2 TTL in seconds (survives restarts & shared across workers) */
  l2TtlSec: number;
  /** Optional predicate to skip caching empty/unready payloads */
  shouldCache?: (value: any) => boolean;
}

/**
 * L1 (bounded in-memory LRU) + L2 (Redis) read-through cache with single-flight
 * stampede coalescing and generation-guarded writes so invalidations during
 * an in-flight DB query never write stale data back into L1/L2.
 */
export async function getOrSetCached<T>(
  key: string,
  loader: () => Promise<T>,
  opts: RouteCacheOptions
): Promise<CachedResult<T>> {
  const now = Date.now();
  const hit = l1Cache.get(key);
  if (hit && hit.expiresAt > now) {
    l1Cache.delete(key);
    l1Cache.set(key, hit);
    return { value: hit.value as T, source: 'HIT-L1' };
  }
  if (hit) l1Cache.delete(key);

  const existing = inFlight.get(key);
  if (existing) {
    const value = (await existing) as T;
    return { value, source: 'HIT-L1' };
  }

  const startGen = getGeneration(key);
  let workPromise!: Promise<CachedResult<T>>;

  workPromise = (async (): Promise<CachedResult<T>> => {
    const redisReady = isRedisConfigured() && isRedisConnected();
    const redisKey = `${CACHE_PREFIX}${key}`;

    if (redisReady) {
      try {
        const raw = await getRedis().get(redisKey);
        if (raw !== null && getGeneration(key) === startGen) {
          const parsed = JSON.parse(raw) as T;
          setL1(key, parsed, opts.l1TtlSec);
          return { value: parsed, source: 'HIT-L2' };
        }
      } catch {
        // Fall through to DB loader if Redis is unavailable or JSON is corrupt
      }
    }

    const fresh = await loader();
    // Guard: if invalidateCache* ran while loader() was in flight, never pollute L1 or L2 with stale data
    if (getGeneration(key) !== startGen) {
      return { value: fresh, source: 'MISS' };
    }

    const cacheable = opts.shouldCache ? opts.shouldCache(fresh) : fresh !== undefined;
    if (cacheable) {
      setL1(key, fresh, opts.l1TtlSec);
      if (redisReady) {
        void getRedis()
          .set(redisKey, JSON.stringify(fresh), 'EX', Math.max(1, Math.round(opts.l2TtlSec)))
          .catch(() => {});
      }
    }
    return { value: fresh, source: 'MISS' };
  })();

  const valuePromise = workPromise.then((r) => r.value);
  inFlight.set(key, valuePromise);
  try {
    return await workPromise;
  } finally {
    if (inFlight.get(key) === valuePromise) {
      inFlight.delete(key);
    }
  }
}

/**
 * Immediately clears L1 cache keys, invalidates any in-flight coalesced promise,
 * bumps generation counters, and asynchronously removes matching L2 Redis keys.
 */
export function invalidateCache(...keys: string[]): void {
  const redisKeys: string[] = [];
  for (const key of keys) {
    if (!key) continue;
    bumpGeneration(key);
    l1Cache.delete(key);
    inFlight.delete(key);
    knownKeys.delete(key);
    redisKeys.push(`${CACHE_PREFIX}${key}`);
  }
  if (redisKeys.length > 0 && isRedisConfigured() && isRedisConnected()) {
    void getRedis()
      .del(...redisKeys)
      .catch(() => {});
  }
}

/**
 * Clears all L1 keys matching a prefix and bumps generations for active entries.
 */
export function invalidateL1ByPrefix(prefix: string): void {
  for (const key of l1Cache.keys()) {
    if (key.startsWith(prefix)) {
      bumpGeneration(key);
      l1Cache.delete(key);
    }
  }
  for (const key of inFlight.keys()) {
    if (key.startsWith(prefix)) {
      bumpGeneration(key);
      inFlight.delete(key);
    }
  }
}

/**
 * Clears both L1 and L2 Redis keys matching a prefix.
 */
export function invalidateCacheByPrefix(prefix: string): void {
  if (!prefix) return;
  invalidateL1ByPrefix(prefix);
  const matchingRedisKeys: string[] = [];
  for (const key of knownKeys) {
    if (key.startsWith(prefix)) {
      bumpGeneration(key);
      knownKeys.delete(key);
      matchingRedisKeys.push(`${CACHE_PREFIX}${key}`);
    }
  }
  if (!isRedisConfigured() || !isRedisConnected()) return;
  void (async () => {
    try {
      const redis = getRedis();
      if (matchingRedisKeys.length > 0) {
        await redis.del(...matchingRedisKeys);
      }
      const maybeScan = (redis as unknown as { scan?: (...args: unknown[]) => Promise<[string, string[]]> }).scan;
      if (typeof maybeScan === 'function') {
        const pattern = `${CACHE_PREFIX}${prefix}*`;
        let cursor = '0';
        do {
          const [nextCursor, found] = await maybeScan.call(redis, cursor, 'MATCH', pattern, 'COUNT', 100);
          cursor = nextCursor;
          if (Array.isArray(found) && found.length > 0) {
            await redis.del(...found);
          }
        } while (cursor !== '0');
      }
    } catch {}
  })();
}
