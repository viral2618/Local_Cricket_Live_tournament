import { Router, type Request } from 'express';
import http from 'http';
import https from 'https';
import jwt from 'jsonwebtoken';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { emitStreamsChanged } from '../services/socketHub';
import ytdl from '@distube/ytdl-core';

const router = Router();

const INVITE_TTL_HOURS = 24;

interface InvitePayload {
  token: string;
  expiresInHours: number;
  expiresAt: string;
  url: string;
}

function createInvite(req: Request, matchId: string, cameraKey: string): InvitePayload {
  const token = jwt.sign(
    { role: 'co-streamer', matchId, cameraKey: String(cameraKey) },
    process.env.JWT_SECRET!,
    { issuer: 'cricket-live', audience: 'cricket-live-client', algorithm: 'HS256', expiresIn: `${INVITE_TTL_HOURS}h` },
  );
  // Invite base URL: env first, else the admin site's own origin, else dev localhost.
  // Prod case: co-streamer ko share hone wala link hamesha deploy kiya hua
  // frontend host hona chahiye (localhost production mein dead link hota hai).
  const stripSlash = (u: string) => u.replace(/\/+$/, '');
  let base = process.env.WEB_URL ? stripSlash(process.env.WEB_URL) : '';
  if (!base) {
    const origin = req.headers.origin;
    base = typeof origin === 'string' && origin.startsWith('http') ? stripSlash(origin) : 'http://localhost:3000';
  }
  const url = `${base}/publish/${encodeURIComponent(matchId)}/${encodeURIComponent(String(cameraKey))}?token=${token}`;
  return {
    token,
    expiresInHours: INVITE_TTL_HOURS,
    expiresAt: new Date(Date.now() + INVITE_TTL_HOURS * 3600 * 1000).toISOString(),
    url,
  };
}

async function inviteDetails(matchId: string, cameraKey: string) {
  const [{ data: match }, { data: stream }] = await Promise.all([
    supabase.from('matches').select('title').eq('id', matchId).maybeSingle(),
    supabase.from('streams').select('camera_name').eq('match_id', matchId).eq('rtmp_key', cameraKey).maybeSingle(),
  ]);
  return {
    matchTitle: match?.title || '',
    cameraName: stream?.camera_name || cameraKey,
  };
}

// ── IMPORTANT: static routes PEHLE, /:matchId BAAD mein ──

// POST /api/streams/webrtc-invite — admin: bind a co-streamer JWT to a match
// + camera slot. Token-ke saath friend apne phone se Publish page pe live
// ho sakta hai — admin login nahi chahiye. 24h TTL.
router.post('/webrtc-invite', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { matchId, cameraKey } = req.body || {};
  if (!matchId || !cameraKey) return res.status(400).json({ error: 'matchId and cameraKey required' });
  try {
    const cam = String(cameraKey);
    const invite = createInvite(req, matchId, cam);
    const details = await inviteDetails(matchId, cam);
    res.json({ ...invite, cameraKey: cam, ...details });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/streams/webrtc-invite/verify?token=... — invite page ka probe
// (public — signature + binding check, plus display metadata for the invitee)
router.get('/webrtc-invite/verify', async (req, res) => {
  const { token } = req.query;
  if (!token || typeof token !== 'string') return res.status(400).json({ ok: false, reason: 'token required' });
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET!, {
      algorithms: ['HS256'], issuer: 'cricket-live', audience: 'cricket-live-client',
    }) as { role?: string; matchId?: string; cameraKey?: string };
    if (payload.role !== 'co-streamer' || !payload.matchId || !payload.cameraKey) {
      return res.json({ ok: false, reason: 'not a co-streamer token' });
    }
    const details = await inviteDetails(payload.matchId, payload.cameraKey);
    res.json({ ok: true, matchId: payload.matchId, cameraKey: payload.cameraKey, ...details });
  } catch (e: any) {
    res.json({ ok: false, reason: e.name === 'TokenExpiredError' ? 'expired' : 'invalid' });
  }
});

// GET /api/streams/yt-proxy?url=...  — extract real YouTube HLS URL
router.get('/yt-proxy', async (req, res) => {
  const { url } = req.query;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'url required' });
  try {
    const info = await ytdl.getInfo(url);
    // Prefer HLS manifest for live streams
    const hlsUrl = info.formats.find(f => f.isHLS)?.url
      ?? info.formats.find(f => f.mimeType?.includes('video/mp4') && f.hasVideo && f.hasAudio)?.url
      ?? info.formats.find(f => f.hasVideo && f.hasAudio)?.url;
    if (!hlsUrl) return res.status(404).json({ error: 'No playable format found' });
    res.json({ url: hlsUrl, title: info.videoDetails.title });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/streams/health?url=...  — whether the stream is live
router.get('/health', async (req, res) => {
  const { url } = req.query;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'url required' });
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return res.json({ ok: false, reason: 'invalid protocol' });
    const lib = parsed.protocol === 'https:' ? https : http;
    await new Promise<void>((resolve, reject) => {
      const r = lib.get(url, { timeout: 4000 }, (resp) => {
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

// GET /api/streams/proxy?url=...  — CORS proxy for IP Webcam MJPEG/HLS
router.get('/proxy', (req, res) => {
  const { url } = req.query;
  if (!url || typeof url !== 'string') return res.status(400).send('url required');
  let parsed: URL;
  try { parsed = new URL(url); } catch { return res.status(400).send('invalid url'); }
  if (!['http:', 'https:'].includes(parsed.protocol)) return res.status(400).send('invalid protocol');

  const lib = parsed.protocol === 'https:' ? https : http;
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-cache, no-store');

  const upstream = lib.get(url, { timeout: 15000 }, (upRes) => {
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

// GET /api/streams/:matchId  — all streams for a match (active only, with valid hls_url)
router.get('/:matchId', async (req, res) => {
  const { matchId } = req.params;
  const { data, error } = await supabase
    .from('streams')
    .select('id, camera_name, rtmp_key, hls_url, is_active, stream_key, health_state')
    .eq('match_id', matchId)
    .eq('is_active', true)
    .not('hls_url', 'is', null)
    .neq('hls_url', '');
  if (error) return res.status(500).json({ error: error.message });
  res.json(data ?? []);
});

// POST /api/streams  — admin only
router.post('/', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { match_id, camera_name, rtmp_key, hls_url, stream_key } = req.body;
  if (!match_id || !camera_name || !hls_url) {
    return res.status(400).json({ error: 'match_id, camera_name, hls_url required' });
  }
  const key = rtmp_key || camera_name.toLowerCase().replace(/\s+/g, '_');
  // WebRTC cameras = live slots. Same naam wale cameras apne-apna distinct
  // slot ke saath banenge ("Main Camera" → "Main Camera 2/3") — warna teeno
  // invite links ek hi slot pe aake sirf aakhri broadcaster live dikhta hai.
  const isWebrtcCam = String(hls_url).trim().toLowerCase() === 'webrtc';
  let cameraLabel = camera_name;
  let camKey = String(key);
  if (isWebrtcCam) {
    const { data: taken } = await supabase
      .from('streams')
      .select('rtmp_key')
      .eq('match_id', match_id)
      .like('rtmp_key', `${key}%`);
    const used = new Set((taken ?? []).map((r: { rtmp_key: string | null }) => r.rtmp_key || ''));
    let n = 1;
    while (used.has(camKey)) {
      n += 1;
      camKey = `${key}-${n}`;
    }
    if (n > 1) cameraLabel = `${camera_name} ${n}`;
  }
  const { data, error } = await supabase
    .from('streams')
    .insert({ match_id, camera_name: cameraLabel, rtmp_key: camKey, hls_url, stream_key: stream_key || camKey, is_active: true })
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  emitStreamsChanged(match_id, 'created');
  // WebRTC camera rows get their invite link in the same response — admin ko
  // camera add karte hi share-ready URL mil jaata hai.
  if (String(hls_url).trim().toLowerCase() === 'webrtc') {
    const cam = String(data.rtmp_key || camKey);
    const invite = createInvite(req, match_id, cam);
    const details = await inviteDetails(match_id, cam);
    return res.status(201).json({ ...data, invite: { ...invite, cameraKey: cam, ...details } });
  }
  res.status(201).json(data);
});

// PATCH /api/streams/:id  — update hls_url, camera_name, or is_active
router.patch('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { is_active, hls_url, camera_name } = req.body;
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
  if (data?.match_id) emitStreamsChanged(data.match_id, 'updated');
  res.json(data);
});

// DELETE /api/streams/:id  — admin only
router.delete('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { data, error } = await supabase
    .from('streams')
    .delete()
    .eq('id', req.params.id)
    .select('match_id')
    .single();
  if (error) return res.status(400).json({ error: error.message });
  if (data?.match_id) emitStreamsChanged(data.match_id, 'deleted');
  res.json({ success: true });
});

export default router;
