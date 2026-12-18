import { Router } from 'express';
import http from 'http';
import https from 'https';
import dns from 'dns/promises';
import net from 'net';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import { emitStreamsChanged } from '../services/socketHub';
import { isUuid } from '../utils/validation';

const router = Router();
const streamsCache = new Map<string, { data: any[]; ts: number }>();
const inflightStreamsFetch = new Map<string, Promise<any[]>>();
const STREAMS_CACHE_TTL_MS = 5_000;
const MAX_STREAMS_CACHE = 200;

const streamProxyLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 40,
  keyPrefix: 'stream_proxy',
  message: 'Too many stream requests, please wait a moment.',
});

export function invalidateStreamsCache(matchId?: string) {
  if (matchId) streamsCache.delete(matchId);
  else streamsCache.clear();
}

async function ownsMatch(matchId: string, userId?: string): Promise<boolean> {
  if (!isUuid(matchId) || !userId) return false;
  const { data } = await supabase.from('matches').select('created_by').eq('id', matchId).maybeSingle();
  return !!data && (data as any).created_by === userId;
}

async function ownsStream(streamId: string, userId?: string): Promise<boolean> {
  if (!isUuid(streamId) || !userId) return false;
  const { data } = await supabase.from('streams').select('match_id').eq('id', streamId).maybeSingle();
  const matchId = (data as any)?.match_id;
  if (!matchId) return false;
  return ownsMatch(matchId, userId);
}

function isBlockedIp(ip: string): boolean {
  const v = net.isIP(ip);
  if (v === 4) {
    const [a,b] = ip.split('.').map(Number);
    if (a === 127 || a === 0) return true; // loopback/unspecified
    if (a === 169 && b === 254) return true; // link-local/metadata
    if (a === 100 && b >= 64 && b <= 127) return true; // carrier-grade NAT
    return false; // RFC1918 allowed (local camera feature uses proxy)
  }
  if (v === 6) {
    const n = ip.toLowerCase();
    return n === '::1' || n === '::' || n.startsWith('fe80:');
  }
  return true;
}

async function assertSafeOutboundUrl(raw: string, opts?: { allowPrivate?: boolean }): Promise<URL> {
  let parsed: URL;
  try { parsed = new URL(raw); } catch { throw new Error('invalid url'); }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('invalid protocol');
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('blocked host');
  if (net.isIP(host)) {
    if (isBlockedIp(host)) throw new Error('blocked host');
    if (!opts?.allowPrivate) {
      const [a,b] = host.split('.').map(Number);
      const isRfc1918 = a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
      if (isRfc1918) throw new Error('blocked host');
    }
    return parsed;
  }
  const addrs = await dns.lookup(host, { all: true, verbatim: true });
  if (!addrs.length) throw new Error('unresolved host');
  for (const a of addrs) {
    if (isBlockedIp(a.address)) throw new Error('blocked host');
    if (!opts?.allowPrivate) {
      const [x,y] = a.address.split('.').map(Number);
      const isRfc1918 = x === 10 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168);
      if (isRfc1918) throw new Error('blocked host');
    }
  }
  return parsed;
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

// GET /api/streams/yt-proxy?url=...  — extract real YouTube HLS URL
router.get('/yt-proxy', streamProxyLimiter, async (req, res) => {
  const { url } = req.query;
  if (!url || typeof url !== 'string' || url.length > 1000) return res.status(400).json({ error: 'url required' });
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    const yt = host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com');
    if (!yt || !['http:', 'https:'].includes(parsed.protocol)) {
      return res.status(400).json({ error: 'Only YouTube URLs allowed' });
    }
    const { default: ytdl } = await import('@distube/ytdl-core');
    const info = await Promise.race([
      ytdl.getInfo(parsed.toString()),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('YouTube metadata timeout')), 10000)),
    ]);
    const hlsUrl = info.formats.find(f => f.isHLS)?.url
      ?? info.formats.find(f => f.mimeType?.includes('video/mp4') && f.hasVideo && f.hasAudio)?.url
      ?? info.formats.find(f => f.hasVideo && f.hasAudio)?.url;
    if (!hlsUrl) return res.status(404).json({ error: 'No playable format found' });
    res.json({ url: hlsUrl, title: info.videoDetails.title });
  } catch (e: any) {
    res.status(502).json({ error: 'Could not resolve stream URL' });
  }
});

// GET /api/streams/health?url=...  — whether the stream is live
router.get('/health', streamProxyLimiter, async (req, res) => {
  const { url } = req.query;
  if (!url || typeof url !== 'string' || url.length > 1000) return res.status(400).json({ error: 'url required' });
  try {
    const allowPrivate = process.env.ALLOW_PRIVATE_STREAM_URLS === 'true';
    const parsed = await assertSafeOutboundUrl(url, { allowPrivate });
    const lib = parsed.protocol === 'https:' ? https : http;
    await new Promise<void>((resolve, reject) => {
      const r = lib.get(parsed, { timeout: 4000 }, (resp) => {
        resp.destroy();
        resp.statusCode && resp.statusCode < 500 ? resolve() : reject(new Error(`HTTP ${resp.statusCode}`));
      });
      r.on('error', reject);
      r.on('timeout', () => { r.destroy(); reject(new Error('timeout')); });
    });
    res.json({ ok: true });
  } catch (e: any) {
    res.status(400).json({ ok: false, reason: e.message || 'blocked' });
  }
});

// GET /api/streams/proxy?url=...  - CORS proxy for IP Webcam MJPEG/HLS
router.get('/proxy', streamProxyLimiter, async (req, res) => {
  const { url } = req.query;
  if (!url || typeof url !== 'string' || url.length > 1000) return res.status(400).send('url required');
  let parsed: URL;
  const allowPrivate = process.env.ALLOW_PRIVATE_STREAM_URLS === 'true';
  try { parsed = await assertSafeOutboundUrl(url, { allowPrivate }); }
  catch (e: any) { return res.status(400).send(e?.message || 'invalid url'); }

  const lib = parsed.protocol === 'https:' ? https : http;
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-cache, no-store');

  const upstream = lib.get(parsed, { timeout: 15000 }, (upRes) => {
    const ct = upRes.headers['content-type'] || 'application/octet-stream';
    res.setHeader('Content-Type', ct);
    // Forward transfer-encoding for chunked MJPEG
    if (upRes.headers['transfer-encoding']) {
      res.setHeader('Transfer-Encoding', upRes.headers['transfer-encoding']);
    }
    res.writeHead(upRes.statusCode || 200);
    upRes.pipe(res, { end: true });
    upRes.on('error', () => res.end());
  });

  upstream.on('error', (e) => {
    if (!res.headersSent) res.status(502).send(e.message);
    else res.end();
  });
  upstream.on('timeout', () => {
    upstream.destroy();
    if (!res.headersSent) res.status(504).send('upstream timeout');
    else res.end();
  });

  // Close the upstream when the client disconnects
  req.on('close', () => upstream.destroy());
});

// GET /api/streams/:matchId  — all streams for a match (active only, single-flight coalesced)
router.get('/:matchId', async (req, res) => {
  const { matchId } = req.params;
  if (!isUuid(matchId)) return res.status(400).json({ error: 'Invalid match ID' });
  res.setHeader('Cache-Control', 'public, max-age=4, stale-while-revalidate=12');
  const cached = streamsCache.get(matchId);
  if (cached && Date.now() - cached.ts < STREAMS_CACHE_TTL_MS) {
    return res.json(cached.data);
  }
  try {
    let pending = inflightStreamsFetch.get(matchId);
    if (!pending) {
      pending = (async () => {
        const result = await supabase
          .from('streams')
          .select('id, camera_name, rtmp_key, hls_url, is_active, stream_key, health_state')
          .eq('match_id', matchId)
          .eq('is_active', true)
          .not('hls_url', 'is', null)
          .neq('hls_url', '')
          .neq('hls_url', 'webrtc');
        if ((result as any)._networkFallback) {
          throw Object.assign(new Error('Database temporarily unavailable'), { statusCode: 503 });
        }
        const { data, error } = result;
        if (error) throw Object.assign(new Error(error.message), { statusCode: 500 });
        const rows = data ?? [];
        if (streamsCache.size >= MAX_STREAMS_CACHE) {
          const oldest = streamsCache.keys().next().value;
          if (oldest !== undefined) streamsCache.delete(oldest);
        }
        streamsCache.set(matchId, { data: rows, ts: Date.now() });
        return rows;
      })().finally(() => {
        inflightStreamsFetch.delete(matchId);
      });
      inflightStreamsFetch.set(matchId, pending);
    }
    res.json(await pending);
  } catch (err: any) {
    if (cached) return res.json(cached.data);
    const status = err?.statusCode || 500;
    res.status(status).json({ error: status === 503 ? 'Database temporarily unavailable' : 'Failed to load streams' });
  }
});

// POST /api/streams  — admin only
router.post('/', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { match_id, camera_name, rtmp_key, hls_url, stream_key } = req.body;
  if (!match_id || !camera_name || !hls_url) {
    return res.status(400).json({ error: 'match_id, camera_name, hls_url required' });
  }
  if (!isUuid(match_id)) return res.status(400).json({ error: 'Invalid match_id' });
  if (!(await ownsMatch(String(match_id), (req as any).user?.id))) return res.status(403).json({ error: 'Forbidden' });
  if (String(hls_url).trim().toLowerCase() === 'webrtc') {
    return res.status(400).json({ error: 'WebRTC streaming is no longer supported. Use a YouTube/HLS stream URL.' });
  }
  const key = rtmp_key || camera_name.toLowerCase().replace(/\s+/g, '_');
  const { data, error } = await supabase
    .from('streams')
    .insert({ match_id, camera_name, rtmp_key: key, hls_url, stream_key: stream_key || key, is_active: true })
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  invalidateStreamsCache(match_id);
  emitStreamsChanged(match_id, 'created');
  res.status(201).json(data);
});

// PATCH /api/streams/:id  — update hls_url, camera_name, or is_active
router.patch('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid stream ID' });
  if (!(await ownsStream(req.params.id, (req as any).user?.id))) return res.status(403).json({ error: 'Forbidden' });
  const { is_active, hls_url, camera_name } = req.body;
  if (hls_url !== undefined && String(hls_url).trim().toLowerCase() === 'webrtc') {
    return res.status(400).json({ error: 'WebRTC streaming is no longer supported. Use a YouTube/HLS stream URL.' });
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
    .maybeSingle();
  if (error) return res.status(400).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Stream not found' });
  if (data.match_id) {
    invalidateStreamsCache(data.match_id);
    emitStreamsChanged(data.match_id, 'updated');
  }
  res.json(data);
});

// DELETE /api/streams/:id  — admin only
router.delete('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid stream ID' });
  if (!(await ownsStream(req.params.id, (req as any).user?.id))) return res.status(403).json({ error: 'Forbidden' });
  const { data, error } = await supabase
    .from('streams')
    .delete()
    .eq('id', req.params.id)
    .select('match_id')
    .maybeSingle();
  if (error) return res.status(400).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Stream not found' });
  if (data.match_id) {
    invalidateStreamsCache(data.match_id);
    emitStreamsChanged(data.match_id, 'deleted');
  }
  res.json({ success: true });
});

export default router;
