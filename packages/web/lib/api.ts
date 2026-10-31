const BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

// Simple in-memory cache — TTL based
const cache = new Map<string, { data: any; ts: number }>();
const CACHE_TTL: Record<string, number> = {
  '/api/matches': 10_000,      // 10s — matches list
  '/api/matches/': 15_000,     // 15s — single match
  '/api/highlights/': 5_000,   // 5s — highlights
  '/api/streams/': 8_000,      // 8s — streams
};

function getTTL(path: string): number {
  for (const [key, ttl] of Object.entries(CACHE_TTL)) {
    if (path.startsWith(key)) return ttl;
  }
  return 0;
}

export function invalidateCache(path: string) {
  for (const key of cache.keys()) {
    if (key.startsWith(path)) cache.delete(key);
  }
}

export async function apiFetch(path: string, options: RequestInit = {}, token?: string) {
  const isGet = !options.method || options.method === 'GET';
  const ttl = isGet ? getTTL(path) : 0;
  const cacheKey = path;
  // Realtime events need a fresh read even if the 8s in-memory cache is warm.
  const bypassCache = options.cache === 'no-store';

  if (ttl > 0 && !token && !bypassCache) {
    const cached = cache.get(cacheKey);
    if (cached && Date.now() - cached.ts < ttl) return cached.data;
  }

  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');

  if (ttl > 0 && !token && !bypassCache) cache.set(cacheKey, { data, ts: Date.now() });
  return data;
}
