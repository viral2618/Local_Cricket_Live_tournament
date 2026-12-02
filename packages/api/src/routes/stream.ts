import { Router, type Request } from 'express';
import http from 'http';
import https from 'https';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { emitStreamsChanged } from '../services/socketHub';
import ytdl from '@distube/ytdl-core';

const router = Router();

// ── IMPORTANT: static routes PEHLE, /:matchId BAAD mein ──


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
    .neq('hls_url', '')
    .neq('hls_url', 'webrtc');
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
  emitStreamsChanged(match_id, 'created');
  res.status(201).json(data);
});

// PATCH /api/streams/:id  — update hls_url, camera_name, or is_active
router.patch('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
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
