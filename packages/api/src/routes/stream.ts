import { Router, type Request } from 'express';
import http from 'http';
import https from 'https';
import dns from 'dns/promises';
import net from 'net';
import jwt from 'jsonwebtoken';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { getJwtSecret } from '../services/jwtSecret';
import { emitStreamsChanged, emitToMatch } from '../services/socketHub';
import { invalidateMatchesCache } from './matches';
import {
  LATENCY_DEFAULT_DELAY_SEC,
  freezeMatchStreamClock,
  getStreamOffsetSec,
  isMainCameraName,
  isManualSyncDelay,
  isYouTubeUrl,
  resumeMatchStreamClock,
  setStreamLatencyProfile,
  setStreamSyncDelay,
} from '../services/streamEpoch';
import {
  YT_SESSION_COOKIE_NAME,
  getYouTubeSession,
  parseCookieHeader,
} from '../services/youtubeOAuth';
import ytdl from '@distube/ytdl-core';
import { getOrSetCached, invalidateCache, invalidateL1ByPrefix } from '../services/routeCache';

const router = Router();
const streamsCacheKey = (matchId: string) => `streams:${matchId}`;

export function invalidateStreamsCache(matchId?: string) {
  activeStreamUrlsCache = null;
  if (matchId) invalidateCache(streamsCacheKey(matchId));
  else invalidateL1ByPrefix('streams:');
}

function extractYtIdFromUrl(rawUrl: string): string {
  const m = String(rawUrl || '').match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m?.[1] || '';
}

async function detectAndSeedYtLatency(req: Request, rawUrl: string): Promise<void> {
  if (!rawUrl || !isYouTubeUrl(rawUrl)) return;
  const videoId = extractYtIdFromUrl(rawUrl);
  if (!videoId) return;
  try {
    const cookies = parseCookieHeader(req.headers.cookie);
    const sid = cookies[YT_SESSION_COOKIE_NAME];
    if (!sid) return;
    const session = getYouTubeSession(sid);
    if (!session?.accessToken || session.expiresAt <= Date.now()) return;
    const resp = await fetch(
      `https://www.googleapis.com/youtube/v3/liveBroadcasts?part=contentDetails&id=${encodeURIComponent(videoId)}`,
      {
        headers: { Authorization: `Bearer ${session.accessToken}` },
        signal: AbortSignal.timeout(1500),
      },
    );
    if (!resp.ok) return;
    const json: any = await resp.json().catch(() => null);
    const rawPref = json?.items?.[0]?.contentDetails?.latencyPreference;
    const pref: 'ultraLow' | 'low' | 'normal' | null =
      rawPref === 'ultraLow' || rawPref === 'low' || rawPref === 'normal' ? rawPref : null;
    if (pref) {
      await setStreamLatencyProfile(rawUrl, pref);
      if (!(await isManualSyncDelay(rawUrl))) {
        await setStreamSyncDelay(rawUrl, LATENCY_DEFAULT_DELAY_SEC[pref], { manual: false });
      }
    }
  } catch {
    // Non-blocking best-effort enrichment
  }
}

async function ownsMatch(matchId: string, userId?: string): Promise<boolean> {
  if (!matchId || !userId) return false;
  const { data } = await supabase.from('matches').select('created_by').eq('id', matchId).single();
  return !!data && (data as any).created_by === userId;
}

async function ensureMatchStreamingEnabled(matchId: string) {
  if (!matchId) return;
  const { data } = await supabase
    .from('matches')
    .select('streaming_enabled')
    .eq('id', matchId)
    .single();
  if (data && (data as any).streaming_enabled === false) {
    await supabase.from('matches').update({ streaming_enabled: true }).eq('id', matchId);
    invalidateMatchesCache();
    emitToMatch(matchId, 'match:update', { matchId, streaming_enabled: true });
  }
}

async function ownsStream(streamId: string, userId?: string): Promise<boolean> {
  if (!streamId || !userId) return false;
  const { data } = await supabase.from('streams').select('match_id').eq('id', streamId).single();
  const matchId = (data as any)?.match_id;
  if (!matchId) return false;
  return ownsMatch(matchId, userId);
}

const SAFE_PROXY_MIME_PREFIXES = [
  'video/',
  'audio/',
  'image/',
  'application/vnd.apple.mpegurl',
  'application/x-mpegurl',
  'application/octet-stream',
];

const ACTIVE_STREAM_URLS_TTL_MS = 30_000;
let activeStreamUrlsCache: { urls: Set<string>; ts: number } | null = null;

function isAdminBearer(req: Request): boolean {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return false;
  try {
    const payload = jwt.verify(auth.slice(7).trim(), getJwtSecret(), {
      algorithms: ['HS256'],
      issuer: 'cricket-live',
      audience: 'cricket-live-client',
    }) as { role?: string };
    return payload?.role === 'admin';
  } catch {
    return false;
  }
}

async function isActiveDbStreamUrl(rawUrl: string): Promise<boolean> {
  const now = Date.now();
  if (!activeStreamUrlsCache || now - activeStreamUrlsCache.ts > ACTIVE_STREAM_URLS_TTL_MS) {
    try {
      const { data } = await supabase
        .from('streams')
        .select('hls_url')
        .eq('is_active', true)
        .not('hls_url', 'is', null);
      const urls = new Set<string>();
      for (const row of (data || []) as Array<{ hls_url?: string }>) {
        if (row.hls_url) urls.add(String(row.hls_url).trim());
      }
      activeStreamUrlsCache = { urls, ts: now };
    } catch {
      return activeStreamUrlsCache?.urls.has(rawUrl.trim()) ?? false;
    }
  }
  return activeStreamUrlsCache.urls.has(rawUrl.trim());
}

function normalizeIpv4Mapped(ip: string): string | null {
  const lower = ip.toLowerCase();
  const dotted = lower.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted && net.isIPv4(dotted[1])) return dotted[1];
  const hex = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hex) {
    const hi = parseInt(hex[1], 16);
    const lo = parseInt(hex[2], 16);
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  }
  return null;
}

function isPrivateIpv4(ip: string): boolean {
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function isBlockedIp(ip: string, allowPrivate = false): boolean {
  const v = net.isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 127 || a === 0) return true; // loopback/unspecified
    if (a === 169 && b === 254) return true; // link-local/metadata
    if (a === 100 && b >= 64 && b <= 127) return true; // carrier-grade NAT
    if (a >= 224) return true; // multicast & reserved
    if (!allowPrivate && isPrivateIpv4(ip)) return true;
    return false;
  }
  if (v === 6) {
    const mapped = normalizeIpv4Mapped(ip);
    if (mapped) return isBlockedIp(mapped, allowPrivate);
    const n = ip.toLowerCase();
    if (n === '::1' || n === '::' || n.startsWith('fe80:') || n.startsWith('fc') || n.startsWith('fd') || n.startsWith('ff')) {
      return true;
    }
    return false;
  }
  return true;
}

export async function assertSafeOutboundUrl(raw: string, opts?: { allowPrivate?: boolean }): Promise<URL> {
  const target = await resolvePinnedSafeTarget(raw, opts);
  return target.parsed;
}

export async function resolvePinnedSafeTarget(
  raw: string,
  opts?: { allowPrivate?: boolean },
): Promise<{
  parsed: URL;
  pinnedAddress: string;
  pinnedFamily: 4 | 6;
  lookup: (hostname: string, options: any, cb: (err: NodeJS.ErrnoException | null, address: any, family?: number) => void) => void;
}> {
  let parsed: URL;
  try { parsed = new URL(raw); } catch { throw new Error('invalid url'); }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('invalid protocol');
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('blocked host');
  }
  const allowPrivate = Boolean(opts?.allowPrivate);

  let pinnedAddress: string;
  let pinnedFamily: 4 | 6;
  const literalVersion = net.isIP(host);
  if (literalVersion) {
    if (isBlockedIp(host, allowPrivate)) throw new Error('blocked host');
    pinnedAddress = host;
    pinnedFamily = literalVersion as 4 | 6;
  } else {
    const addrs = await dns.lookup(host, { all: true, verbatim: true });
    if (!addrs.length) throw new Error('unresolved host');
    for (const a of addrs) {
      if (isBlockedIp(a.address, allowPrivate)) throw new Error('blocked host');
    }
    pinnedAddress = addrs[0].address;
    pinnedFamily = (addrs[0].family === 6 ? 6 : 4);
  }

  const lookup = (
    _hostname: string,
    options: any,
    cb: (err: NodeJS.ErrnoException | null, address: any, family?: number) => void,
  ) => {
    if (options && typeof options === 'object' && options.all) {
      return cb(null, [{ address: pinnedAddress, family: pinnedFamily }]);
    }
    cb(null, pinnedAddress, pinnedFamily);
  };

  return { parsed, pinnedAddress, pinnedFamily, lookup };
}

// ── IMPORTANT: static routes PEHLE, /:matchId BAAD mein ──

// GET /api/streams/mine — batched streams for all matches owned by logged-in admin (kills N+1)
router.get('/mine', authMiddleware, async (req, res) => {
  const userId = (req as any).user?.id;
  if (!userId || (req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { data: myMatches, error: mErr } = await supabase
    .from('matches')
    .select('id')
    .eq('created_by', userId);
  if (mErr) return res.status(500).json({ error: mErr.message });
  const ids = (myMatches || []).map((m: any) => m.id).filter(Boolean);
  if (ids.length === 0) return res.json([]);
  const { data, error } = await supabase
    .from('streams')
    .select('id, match_id, camera_name, rtmp_key, hls_url, is_active, stream_key, health_state')
    .in('match_id', ids);
  if (error) return res.status(500).json({ error: error.message });
  res.json(data ?? []);
});

// 60s TTL cache + in-flight deduplication for /yt-proxy so bursts never trigger YouTube 429s
const YT_PROXY_CACHE_TTL_MS = 60_000;
const YT_PROXY_CACHE_MAX = 200;
const ytProxyCache = new Map<string, { data: { url: string; title: string }; expiresAt: number }>();
const ytProxyInFlight = new Map<string, Promise<{ url: string; title: string }>>();

function normalizeYtCacheKey(raw: URL): string {
  const host = raw.hostname.toLowerCase();
  if (host === 'youtu.be') {
    const id = raw.pathname.slice(1).split('/')[0];
    if (id) return `id:${id}`;
  }
  const v = raw.searchParams.get('v');
  if (v) return `id:${v}`;
  const liveMatch = raw.pathname.match(/\/live\/([A-Za-z0-9_-]{6,})/);
  if (liveMatch) return `id:${liveMatch[1]}`;
  return `url:${raw.origin}${raw.pathname}`;
}

async function resolveYtProxyCached(parsed: URL): Promise<{ url: string; title: string; cached: boolean }> {
  const key = normalizeYtCacheKey(parsed);
  const now = Date.now();
  const hit = ytProxyCache.get(key);
  if (hit && hit.expiresAt > now) {
    return { ...hit.data, cached: true };
  }
  if (hit) ytProxyCache.delete(key);

  let pending = ytProxyInFlight.get(key);
  if (!pending) {
    pending = (async () => {
      const info = await ytdl.getInfo(parsed.toString());
      const hlsUrl = info.formats.find((f) => f.isHLS)?.url
        ?? info.formats.find((f) => f.mimeType?.includes('video/mp4') && f.hasVideo && f.hasAudio)?.url
        ?? info.formats.find((f) => f.hasVideo && f.hasAudio)?.url;
      if (!hlsUrl) throw new Error('NO_FORMAT');
      const result = { url: hlsUrl, title: info.videoDetails.title };
      if (ytProxyCache.size >= YT_PROXY_CACHE_MAX) {
        const oldest = ytProxyCache.keys().next().value;
        if (oldest) ytProxyCache.delete(oldest);
      }
      ytProxyCache.set(key, { data: result, expiresAt: Date.now() + YT_PROXY_CACHE_TTL_MS });
      return result;
    })().finally(() => {
      ytProxyInFlight.delete(key);
    });
    ytProxyInFlight.set(key, pending);
  }
  const data = await pending;
  return { ...data, cached: false };
}

// GET /api/streams/yt-proxy?url=...  — extract real YouTube HLS URL (60s cached + deduped)
router.get('/yt-proxy', async (req, res) => {
  const { url } = req.query;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'url required' });
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return res.status(400).json({ error: 'Invalid URL' });
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return res.status(400).json({ error: 'Only HTTP/HTTPS YouTube URLs allowed' });
  }
  const host = parsed.hostname.toLowerCase();
  const yt = host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com');
  if (!yt) return res.status(400).json({ error: 'Only YouTube URLs allowed' });
  try {
    const result = await resolveYtProxyCached(parsed);
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=30');
    res.json({ url: result.url, title: result.title, cached: result.cached });
  } catch (e: any) {
    if (e?.message === 'NO_FORMAT') return res.status(404).json({ error: 'No playable format found' });
    res.status(502).json({ error: e?.message || 'Unable to resolve YouTube stream' });
  }
});

// GET /api/streams/health?url=...  — admin only, whether the stream is live
router.get('/health', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { url } = req.query;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'url required' });
  try {
    const allowPrivate = process.env.NODE_ENV === 'production'
      ? process.env.ALLOW_PRIVATE_STREAM_URLS === 'true'
      : process.env.ALLOW_PRIVATE_STREAM_URLS !== 'false';
    const { parsed, lookup } = await resolvePinnedSafeTarget(url, { allowPrivate });
    const lib = parsed.protocol === 'https:' ? https : http;
    await new Promise<void>((resolve, reject) => {
      const r = lib.get(parsed, { timeout: 4000, lookup }, (resp) => {
        resp.destroy();
        resp.statusCode && resp.statusCode < 500 ? resolve() : reject(new Error(`HTTP ${resp.statusCode}`));
      });
      r.on('error', reject);
      r.on('timeout', () => { r.destroy(); reject(new Error('timeout')); });
    });
    res.json({ ok: true });
  } catch (e: any) {
    res.json({ ok: false, reason: e.message });
  }
});

// Cap simultaneous raw stream proxies so MJPEG pipes can never choke the Node API
const MAX_CONCURRENT_PROXIES = 12;
let activeProxyCount = 0;

// GET /api/streams/proxy?url=...  - CORS proxy for IP Webcam MJPEG/HLS (admin JWT or active DB stream URL)
router.get('/proxy', async (req, res) => {
  const { url } = req.query;
  if (!url || typeof url !== 'string') return res.status(400).send('url required');
  if (!isAdminBearer(req) && !(await isActiveDbStreamUrl(url))) {
    return res.status(403).send('Forbidden: stream proxy only allows registered active streams or admins.');
  }
  if (activeProxyCount >= MAX_CONCURRENT_PROXIES) {
    return res.status(503).send('Stream proxy busy — use YouTube Live for large audiences.');
  }

  let target: Awaited<ReturnType<typeof resolvePinnedSafeTarget>>;
  const allowPrivate = process.env.NODE_ENV === 'production'
    ? process.env.ALLOW_PRIVATE_STREAM_URLS === 'true'
    : process.env.ALLOW_PRIVATE_STREAM_URLS !== 'false';
  try { target = await resolvePinnedSafeTarget(url, { allowPrivate }); }
  catch (e: any) { return res.status(400).send(e?.message || 'invalid url'); }

  activeProxyCount++;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    activeProxyCount = Math.max(0, activeProxyCount - 1);
  };

  const lib = target.parsed.protocol === 'https:' ? https : http;
  res.setHeader('Cache-Control', 'no-cache, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const upstream = lib.get(target.parsed, { timeout: 15000, lookup: target.lookup }, (upRes) => {
    const rawCt = String(upRes.headers['content-type'] || 'application/octet-stream').toLowerCase();
    const isAllowedMime = SAFE_PROXY_MIME_PREFIXES.some((prefix) => rawCt.startsWith(prefix));
    if (!isAllowedMime) {
      upRes.destroy();
      release();
      if (!res.headersSent) res.status(415).send('Unsupported upstream media type');
      return;
    }
    res.setHeader('Content-Type', upRes.headers['content-type'] || 'application/octet-stream');
    if (upRes.headers['transfer-encoding']) {
      res.setHeader('Transfer-Encoding', upRes.headers['transfer-encoding']);
    }
    res.writeHead(upRes.statusCode || 200);
    upRes.pipe(res, { end: true });
    upRes.on('error', () => { release(); res.end(); });
    upRes.on('end', release);
  });

  upstream.on('error', (e) => {
    release();
    if (!res.headersSent) res.status(502).send(e.message);
    else res.end();
  });
  upstream.on('timeout', () => {
    upstream.destroy();
    release();
    if (!res.headersSent) res.status(504).send('upstream timeout');
    else res.end();
  });

  // Close the upstream when the client disconnects
  req.on('close', () => {
    upstream.destroy();
    release();
  });
  res.on('close', release);
});

// GET /api/streams/:matchId — all active streams, Main Camera first (L1 5s + Redis L2 15s)
router.get('/:matchId', async (req, res) => {
  const { matchId } = req.params;
  try {
    const { value, source } = await getOrSetCached(
      streamsCacheKey(matchId),
      async () => {
        const { data, error } = await supabase
          .from('streams')
          .select('id, camera_name, rtmp_key, hls_url, is_active, stream_key, health_state')
          .eq('match_id', matchId)
          .eq('is_active', true)
          .not('hls_url', 'is', null)
          .neq('hls_url', '')
          .neq('hls_url', 'webrtc');
        if (error) throw new Error(error.message);
        const rawRows = data ?? [];
        const enriched = await Promise.all(
          rawRows.map(async (s: any) => ({
            id: s.id,
            camera_name: s.camera_name,
            rtmp_key: s.rtmp_key,
            hls_url: s.hls_url,
            is_active: s.is_active,
            stream_key: s.stream_key,
            health_state: s.health_state,
            isPrimary: isMainCameraName(s.camera_name),
            offsetSec: await getStreamOffsetSec(String(s.hls_url || '')),
          }))
        );
        // Sort Main Camera first so viewers always land on the canonical highlight/sync angle
        enriched.sort((a, b) => {
          if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
          return 0;
        });
        return enriched;
      },
      { l1TtlSec: 5, l2TtlSec: 15 }
    );
    res.setHeader('X-Cache', source);
    res.json(value);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load streams' });
  }
});

function isSafeStreamUrl(raw: unknown): boolean {
  try {
    const parsed = new URL(String(raw ?? '').trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

// POST /api/streams  — admin only
router.post('/', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { match_id, camera_name, rtmp_key, hls_url, stream_key } = req.body;
  if (!match_id || !camera_name || !hls_url) {
    return res.status(400).json({ error: 'match_id, camera_name, hls_url required' });
  }
  if (!(await ownsMatch(String(match_id), (req as any).user?.id))) return res.status(403).json({ error: 'Forbidden' });
  if (String(hls_url).trim().toLowerCase() === 'webrtc') {
    return res.status(400).json({ error: 'WebRTC streaming is no longer supported. Use a YouTube/HLS stream URL.' });
  }
  if (!isSafeStreamUrl(hls_url)) {
    return res.status(400).json({ error: 'Stream URL must be a valid http:// or https:// URL.' });
  }
  const key = rtmp_key || camera_name.toLowerCase().replace(/\s+/g, '_');
  const { data, error } = await supabase
    .from('streams')
    .insert({ match_id, camera_name, rtmp_key: key, hls_url, stream_key: stream_key || key, is_active: true })
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  await ensureMatchStreamingEnabled(String(match_id));
  await detectAndSeedYtLatency(req, String(hls_url));
  const resumed = await resumeMatchStreamClock(String(match_id), String(hls_url));
  const now = Date.now();
  invalidateStreamsCache(match_id);
  emitStreamsChanged(match_id, 'created');
  emitToMatch(String(match_id), 'stream:epoch', {
    epochMs: resumed.epochMs,
    serverNowMs: now,
    url: String(hls_url),
    delaySec: resumed.delaySec,
    paused: false,
    frozenSec: resumed.resumedFromSec,
    epochSeconds: Math.floor(resumed.resumedFromSec),
  });
  emitToMatch(String(match_id), 'sync:state', {
    matchId: String(match_id),
    mode: isYouTubeUrl(String(hls_url)) ? 'yt' : 'hls',
    serverNowMs: now,
    epochMs: resumed.epochMs,
    delaySec: resumed.delaySec,
    targetVideoSec: resumed.resumedFromSec,
    paused: false,
    frozenSec: resumed.resumedFromSec,
  });
  emitToMatch(String(match_id), 'stream:feed:online', {
    matchId: String(match_id),
    url: String(hls_url),
    resumedFromSec: resumed.resumedFromSec,
  });
  res.status(201).json(data);
});

// PATCH /api/streams/:id  — update hls_url, camera_name, or is_active
router.patch('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  if (!(await ownsStream(req.params.id, (req as any).user?.id))) return res.status(403).json({ error: 'Forbidden' });
  const { is_active, hls_url, camera_name } = req.body;
  if (hls_url !== undefined && String(hls_url).trim().toLowerCase() === 'webrtc') {
    return res.status(400).json({ error: 'WebRTC streaming is no longer supported. Use a YouTube/HLS stream URL.' });
  }
  if (hls_url !== undefined && !isSafeStreamUrl(hls_url)) {
    return res.status(400).json({ error: 'Stream URL must be a valid http:// or https:// URL.' });
  }
  const updates: Record<string, unknown> = {};
  if (is_active !== undefined) updates.is_active = is_active;
  if (hls_url !== undefined) updates.hls_url = hls_url;
  if (camera_name !== undefined) updates.camera_name = camera_name;
  if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'Nothing to update' });
  const { data, error } = await supabase
    .from('streams')
    .update(updates)
    .eq('id', req.params.id)
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  if (data?.match_id) {
    const now = Date.now();
    if (is_active === true || hls_url !== undefined) {
      await ensureMatchStreamingEnabled(data.match_id);
      if (data.hls_url) {
        await detectAndSeedYtLatency(req, String(data.hls_url));
        const resumed = await resumeMatchStreamClock(data.match_id, String(data.hls_url));
        emitToMatch(data.match_id, 'stream:epoch', {
          epochMs: resumed.epochMs,
          serverNowMs: now,
          url: String(data.hls_url),
          delaySec: resumed.delaySec,
          paused: false,
          frozenSec: resumed.resumedFromSec,
          epochSeconds: Math.floor(resumed.resumedFromSec),
        });
        emitToMatch(data.match_id, 'sync:state', {
          matchId: data.match_id,
          mode: isYouTubeUrl(String(data.hls_url)) ? 'yt' : 'hls',
          serverNowMs: now,
          epochMs: resumed.epochMs,
          delaySec: resumed.delaySec,
          targetVideoSec: resumed.resumedFromSec,
          paused: false,
          frozenSec: resumed.resumedFromSec,
        });
        emitToMatch(data.match_id, 'stream:feed:online', {
          matchId: data.match_id,
          url: String(data.hls_url),
          resumedFromSec: resumed.resumedFromSec,
        });
      }
    } else if (is_active === false) {
      const { data: remaining } = await supabase
        .from('streams')
        .select('id')
        .eq('match_id', data.match_id)
        .eq('is_active', true)
        .limit(1);
      if (!remaining || remaining.length === 0) {
        const frozen = await freezeMatchStreamClock(data.match_id, data.hls_url ? String(data.hls_url) : undefined);
        emitToMatch(data.match_id, 'stream:epoch', {
          epochMs: null,
          serverNowMs: now,
          url: frozen.url,
          delaySec: frozen.delaySec,
          paused: true,
          frozenSec: frozen.frozenSec,
          epochSeconds: Math.floor(frozen.frozenSec),
        });
        emitToMatch(data.match_id, 'sync:state', {
          matchId: data.match_id,
          mode: isYouTubeUrl(frozen.url) ? 'yt' : 'hls',
          serverNowMs: now,
          epochMs: null,
          delaySec: frozen.delaySec,
          targetVideoSec: frozen.frozenSec,
          paused: true,
          frozenSec: frozen.frozenSec,
        });
      }
    }
    invalidateStreamsCache(data.match_id);
    emitStreamsChanged(data.match_id, 'updated');
  }
  res.json(data);
});

// DELETE /api/streams/:id  — admin only
router.delete('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  if (!(await ownsStream(req.params.id, (req as any).user?.id))) return res.status(403).json({ error: 'Forbidden' });
  const { data, error } = await supabase
    .from('streams')
    .delete()
    .eq('id', req.params.id)
    .select('match_id, hls_url')
    .maybeSingle();
  if (error) return res.status(400).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Stream not found' });
  if (data.match_id) {
    const { data: remaining } = await supabase
      .from('streams')
      .select('id')
      .eq('match_id', data.match_id)
      .eq('is_active', true)
      .limit(1);
    if (!remaining || remaining.length === 0) {
      const frozen = await freezeMatchStreamClock(data.match_id, data.hls_url ? String(data.hls_url) : undefined);
      const now = Date.now();
      emitToMatch(data.match_id, 'stream:epoch', {
        epochMs: null,
        serverNowMs: now,
        url: frozen.url,
        delaySec: frozen.delaySec,
        paused: true,
        frozenSec: frozen.frozenSec,
        epochSeconds: Math.floor(frozen.frozenSec),
      });
      emitToMatch(data.match_id, 'sync:state', {
        matchId: data.match_id,
        mode: isYouTubeUrl(frozen.url) ? 'yt' : 'hls',
        serverNowMs: now,
        epochMs: null,
        delaySec: frozen.delaySec,
        targetVideoSec: frozen.frozenSec,
        paused: true,
        frozenSec: frozen.frozenSec,
      });
    }
    invalidateStreamsCache(data.match_id);
    emitStreamsChanged(data.match_id, 'deleted');
  }
  res.json({ success: true });
});

export default router;
