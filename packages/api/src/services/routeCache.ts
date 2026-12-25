import { getRedis, isRedisConfigured, isRedisConnected } from '../notifications/redis';

const CACHE_PREFIX = 'gc:cache:v1:';
const MAX_L1_ENTRIES = 500;

interface L1Entry<T = unknown> {
  value: T;
  expiresAt: number;
}

const l1Cache = new Map<string, L1Entry>();
const inFlight = new Map<string, Promise<unknown>>();

function setL1<T>(key: string, value: T, ttlSec: number): void {
  if (l1Cache.has(key)) l1Cache.delete(key);
  l1Cache.set(key, { value, expiresAt: Date.now() + Math.max(1, ttlSec) * 1000 });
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
 * stampede coalescing so concurrent bursts trigger only one DB query.
 */
export async function getOrSetCached<T>(
  key: string,
  loader: () => Promise<T>,
  opts: RouteCacheOptions
): Promise<CachedResult<T>> {
  const now = Date.now();
  const hit = l1Cache.get(key);
  if (hit && hit.expiresAt > now) {
    // Refresh insertion order for basic LRU behavior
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

  const work = (async (): Promise<CachedResult<T>> => {
    const redisReady = isRedisConfigured() && isRedisConnected();
    const redisKey = `${CACHE_PREFIX}${key}`;

    if (redisReady) {
      try {
        const raw = await getRedis().get(redisKey);
        if (raw !== null) {
          const parsed = JSON.parse(raw) as T;
          setL1(key, parsed, opts.l1TtlSec);
          return { value: parsed, source: 'HIT-L2' };
        }
      } catch {
        // Fall through to DB loader if Redis is unavailable or JSON is corrupt
      }
    }

    const fresh = await loader();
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

  inFlight.set(key, work.then((r) => r.value));
  try {
    return await work;
  } finally {
    inFlight.delete(key);
  }
}

/**
 * Immediately clears L1 cache keys and asynchronously removes matching L2 Redis keys.
 */
export function invalidateCache(...keys: string[]): void {
  const redisKeys: string[] = [];
  for (const key of keys) {
    if (!key) continue;
    l1Cache.delete(key);
    redisKeys.push(`${CACHE_PREFIX}${key}`);
  }
  if (redisKeys.length > 0 && isRedisConfigured() && isRedisConnected()) {
    void getRedis()
      .del(...redisKeys)
      .catch(() => {});
  }
}

/**
 * Clears all L1 keys matching a prefix (used when clearing match-scoped caches on global invalidation).
 */
export function invalidateL1ByPrefix(prefix: string): void {
  for (const key of l1Cache.keys()) {
    if (key.startsWith(prefix)) l1Cache.delete(key);
  }
}
