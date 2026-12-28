import { isConstrainedNetwork } from './perf';

const RAW_API_URL = (process.env.NEXT_PUBLIC_API_URL || '').trim();
const IS_PLACEHOLDER_API = /your-api\.up\.railway\.app|yourdomain\.com/i.test(RAW_API_URL);
const BASE = (!IS_PLACEHOLDER_API && RAW_API_URL) || (typeof window !== 'undefined' ? '' : 'http://127.0.0.1:3000');

// Memory cache + localStorage persistent cache + in-flight request deduplication
const cache = new Map<string, { data: any; ts: number }>();
const inflight = new Map<string, Promise<any>>();
const MAX_MEM_CACHE = 120;

const CACHE_TTL: Record<string, number> = {
  '/api/matches/': 30_000,     // 30s — single match
  '/api/matches': 20_000,      // 20s — matches list
  '/api/highlights/': 20_000,  // 20s — highlights
  '/api/growth/reels': 30_000, // 30s — reels feed (Socket.IO handles live lifecycle changes)
  '/api/auctions': 15_000,     // 15s — live auction streams (Socket.IO handles status changes)
  '/api/streams/': 15_000,     // 15s — streams
  '/api/turfs': 120_000,       // 120s — turf catalog
  '/api/summaries/': 60_000,   // 60s — completed match summary
  '/api/advertisements': 30_000,
};

function getTTL(path: string): number {
  for (const [key, ttl] of Object.entries(CACHE_TTL)) {
    if (path === key || path.startsWith(key)) return ttl;
  }
  return 10_000; // default TTL for get requests
}

function getStoredCache(key: string): { data: any; ts: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`gc_cache_${key}`);
    if (!raw) return null;
    const { data, ts } = JSON.parse(raw);
    if (typeof ts === 'number' && Date.now() - ts < 300_000) { // 5 min max storage fallback
      return { data, ts };
    }
  } catch {}
  return null;
}

const storedSnapshot = new Map<string, string>();

function setStoredCache(key: string, data: any) {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify({ data, ts: Date.now() });
    if (serialized.length > 250_000) return; // avoid stalling UI thread / quota overflow on huge blobs
    const dataOnly = serialized.slice(0, serialized.lastIndexOf(',"ts":'));
    if (storedSnapshot.get(key) === dataOnly) return;
    storedSnapshot.set(key, dataOnly);
    localStorage.setItem(`gc_cache_${key}`, serialized);
  } catch {}
}

export function invalidateCache(path: string) {
  for (const key of cache.keys()) {
    if (key.startsWith(path)) cache.delete(key);
  }
  if (typeof window !== 'undefined') {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith(`gc_cache_${path}`)) {
          localStorage.removeItem(k);
        }
      }
    } catch {}
  }
}

export async function apiFetch(path: string, options: RequestInit = {}, token?: string) {
  const method = (options.method || 'GET').toUpperCase();
  const isGet = method === 'GET';
  const ttl = isGet ? getTTL(path) : 0;
  const cacheKey = path;
  const bypassCache = options.cache === 'no-store';

  if (isGet && !token && !bypassCache) {
    // 1. Check memory cache
    const cached = cache.get(cacheKey);
    if (cached && (Date.now() - cached.ts < ttl || ttl === 0)) {
      return cached.data;
    }
    // 2. Check localStorage cache for instant zero-lag load
    const stored = getStoredCache(cacheKey);
    if (stored) {
      // Preserve real cache timestamp so fresh entries don't trigger redundant fetches on every route switch
      cache.set(cacheKey, { data: stored.data, ts: stored.ts });
      if (Date.now() - stored.ts >= ttl && !isConstrainedNetwork()) {
        fetchData(path, options, token).catch(() => {});
      }
      return stored.data;
    }
  }

  return fetchData(path, options, token);
}

async function fetchData(path: string, options: RequestInit = {}, token?: string) {
  const method = (options.method || 'GET').toUpperCase();
  const isGet = method === 'GET';
  const ttl = isGet ? getTTL(path) : 0;
  const cacheKey = path;
  const bypassCache = options.cache === 'no-store';

  // Never share inflight promises when the caller passed an AbortSignal,
  // otherwise aborting one lifecycle (e.g. StrictMode remount or rapid refetch) poisons the next caller.
  const dedupeKey = isGet && !bypassCache && !options.signal ? `${cacheKey}:${token ? 'auth' : 'pub'}` : '';
  if (dedupeKey && inflight.has(dedupeKey)) {
    return inflight.get(dedupeKey)!;
  }

  const reqPromise = (async () => {
    const res = await fetch(`${BASE}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json() : await res.text().then((t) => { try { return JSON.parse(t); } catch { return { error: t }; } });
    if (!res.ok) throw new Error(data?.error || 'Request failed');

    if (isGet && !token && !bypassCache) {
      if (cache.size >= MAX_MEM_CACHE) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey) cache.delete(oldestKey);
      }
      cache.set(cacheKey, { data, ts: Date.now() });
      setStoredCache(cacheKey, data);
    } else if (!isGet) {
      const prefix = path.split('/').slice(0, 3).join('/');
      if (prefix) invalidateCache(prefix);
    }
    return data;
  })();

  if (dedupeKey) {
    inflight.set(dedupeKey, reqPromise);
    reqPromise.finally(() => inflight.delete(dedupeKey)).catch(() => {});
  }

  return reqPromise;
}
