const RAW_API = process.env.NEXT_PUBLIC_API_URL || '';
const SAFE_API = /your-api\.up\.railway\.app|yourdomain\.com/i.test(RAW_API) ? '' : RAW_API;
const BASE = SAFE_API || (typeof window !== 'undefined' ? '' : 'http://127.0.0.1:3000');

// Memory cache + localStorage persistent cache + in-flight request deduplication
const cache = new Map<string, { data: any; ts: number }>();
const inflight = new Map<string, Promise<any>>();

const CACHE_TTL: Record<string, number> = {
  '/api/matches/': 30_000,     // 30s — single match
  '/api/matches': 20_000,      // 20s — matches list
  '/api/highlights/': 20_000,  // 20s — highlights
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

function getStoredCache(key: string): any {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`gc_cache_${key}`);
    if (!raw) return null;
    const { data, ts } = JSON.parse(raw);
    if (Array.isArray(data) && data.length === 0) return null;
    if (Date.now() - ts < 300_000) { // 5 min max storage fallback
      return data;
    }
  } catch {}
  return null;
}

function setStoredCache(key: string, data: any) {
  if (typeof window === 'undefined') return;
  if (Array.isArray(data) && data.length === 0) return;
  try {
    localStorage.setItem(`gc_cache_${key}`, JSON.stringify({ data, ts: Date.now() }));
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
    if (cached && !(Array.isArray(cached.data) && cached.data.length === 0) && (Date.now() - cached.ts < ttl || ttl === 0)) {
      return cached.data;
    }
    // 2. Check localStorage cache for instant zero-lag load
    const stored = getStoredCache(cacheKey);
    if (stored) {
      // Warm memory cache and return immediately (Stale-While-Revalidate)
      cache.set(cacheKey, { data: stored, ts: Date.now() });
      // Background fetch to update
      fetchData(path, options, token).catch(() => {});
      return stored;
    }
  }

  return fetchData(path, options, token);
}

async function fetchData(path: string, options: RequestInit = {}, token?: string) {
  const method = (options.method || 'GET').toUpperCase();
  const isGet = method === 'GET';
  const cacheKey = path;
  const bypassCache = options.cache === 'no-store';

  const dedupeKey = isGet && !bypassCache ? `${cacheKey}:${token ? 'auth' : 'pub'}` : '';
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
    const rawText = await res.text();
    let data: any = null;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        throw new Error('Invalid JSON response from server');
      }
    }
    if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);

    if (isGet && !token && !bypassCache) {
      if (!(Array.isArray(data) && data.length === 0)) {
        cache.set(cacheKey, { data, ts: Date.now() });
        setStoredCache(cacheKey, data);
      }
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
