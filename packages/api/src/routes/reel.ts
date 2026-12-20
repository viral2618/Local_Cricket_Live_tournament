import { Router, Request, Response } from 'express';
import { execFile } from 'child_process';
import { supabase } from '../services/supabase';
import crypto from 'crypto';
import https from 'https';
import http from 'http';

const router = Router();

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

// Simple in-memory per-IP rate limiter for expensive yt-dlp/reel routes
const reelHits = new Map<string, { count: number; resetAt: number }>();
const REEL_RATE_MAX = 10;
const REEL_RATE_WINDOW_MS = 60 * 1000;

function checkReelRateLimit(req: Request, res: Response): boolean {
  const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || 'unknown';
  const now = Date.now();
  const entry = reelHits.get(ip);
  if (!entry || now > entry.resetAt) {
    if (reelHits.size > 5000) reelHits.clear();
    reelHits.set(ip, { count: 1, resetAt: now + REEL_RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= REEL_RATE_MAX) {
    res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
    res.status(429).json({ error: 'Too many reel requests. Please try again shortly.' });
    return false;
  }
  entry.count++;
  return true;
}

interface ClipInput {
  ytVideoId: string;
  ytSeconds: number;
  label: string;
  type: string;
}

function makeCacheKey(clips: ClipInput[], clipDuration: number): string {
  const raw = clips.map((c) => `${c.ytVideoId}:${c.ytSeconds}`).join('|') + `|${clipDuration}`;
  return crypto.createHash('md5').update(raw).digest('hex');
}

// In-memory dedupe + TTL cache — one yt-dlp spawn per videoId under load.
const directUrlCache = new Map<string, { url: string; expiresAt: number }>();
const directUrlInFlight = new Map<string, Promise<string>>();
const DIRECT_URL_TTL = 10 * 60 * 1000;

function getDirectUrlCached(ytVideoId: string): Promise<string> {
  if (!YT_ID_RE.test(ytVideoId)) {
    return Promise.reject(new Error('Invalid YouTube video ID'));
  }
  const hit = directUrlCache.get(ytVideoId);
  if (hit && hit.expiresAt > Date.now()) return Promise.resolve(hit.url);
  directUrlCache.delete(ytVideoId);

  let pending = directUrlInFlight.get(ytVideoId);
  if (!pending) {
    pending = getDirectUrl(ytVideoId)
      .then((url) => {
        directUrlCache.set(ytVideoId, { url, expiresAt: Date.now() + DIRECT_URL_TTL });
        return url;
      })
      .finally(() => { directUrlInFlight.delete(ytVideoId); });
    directUrlInFlight.set(ytVideoId, pending);
  }
  return pending;
}

// Use yt-dlp to get the direct video URL (no download, just metadata)
function getDirectUrl(ytVideoId: string): Promise<string> {
  if (!YT_ID_RE.test(ytVideoId)) {
    return Promise.reject(new Error('Invalid YouTube video ID'));
  }
  return new Promise((resolve, reject) => {
    execFile(
      'yt-dlp',
      [
        '--get-url',
        '-f', 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
        '--no-playlist',
        '--',
        `https://www.youtube.com/watch?v=${ytVideoId}`,
      ],
      { timeout: 30000 },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        const urls = stdout.trim().split('\n').filter(Boolean);
        if (!urls.length) return reject(new Error('No URL returned by yt-dlp'));
        resolve(urls[0]);
      }
    );
  });
}

// POST /api/reel/compile — returns { url, cached, fallback? }
router.post('/compile', async (req: Request, res: Response) => {
  if (!checkReelRateLimit(req, res)) return;

  const { clips, clipDuration = 10 } = (req.body || {}) as {
    clips?: ClipInput[];
    matchTitle?: string;
    clipDuration?: number;
  };

  if (!Array.isArray(clips) || clips.length === 0)
    return res.status(400).json({ error: 'clips array required' });

  const safeDuration = Math.min(60, Math.max(1, Math.floor(Number(clipDuration) || 10)));
  const validClips: ClipInput[] = [];
  for (const c of clips) {
    const id = typeof c?.ytVideoId === 'string' ? c.ytVideoId.trim() : '';
    if (!id) continue;
    if (!YT_ID_RE.test(id)) {
      return res.status(400).json({ error: 'Invalid YouTube video ID' });
    }
    validClips.push({
      ytVideoId: id,
      ytSeconds: Math.max(0, Math.floor(Number(c.ytSeconds) || 0)),
      label: typeof c.label === 'string' ? c.label.slice(0, 120) : '',
      type: typeof c.type === 'string' ? c.type.slice(0, 32) : '',
    });
  }

  if (validClips.length === 0)
    return res.status(400).json({ error: 'No clips with YouTube video IDs. The organiser has not set a YouTube video ID yet.' });

  const clip = validClips[0];
  const cacheKey = makeCacheKey(validClips, safeDuration);

  // Check cache
  const { data: cached } = await supabase
    .from('reel_cache')
    .select('cloudinary_url')
    .eq('cache_key', cacheKey)
    .single();

  if (cached?.cloudinary_url)
    return res.json({ url: cached.cloudinary_url, cached: true });

  try {
    const directUrl = await getDirectUrlCached(clip.ytVideoId);

    try {
      await supabase.from('reel_cache').insert({
        cache_key: cacheKey,
        cloudinary_url: directUrl,
        cloudinary_public_id: `yt_${clip.ytVideoId}`,
      });
    } catch {}

    return res.json({ url: directUrl, cached: false });
  } catch (err: any) {
    console.error('Reel compile error:', err?.message);
    return res.json({
      url: `https://www.youtube.com/watch?v=${clip.ytVideoId}&t=${clip.ytSeconds}`,
      cached: false,
      fallback: true,
    });
  }
});

// GET /api/reel/stream/:ytVideoId — pipes video directly as MP4 download
router.get('/stream/:ytVideoId', (req: Request, res: Response) => {
  if (!checkReelRateLimit(req, res)) return;

  const ytVideoId = typeof req.params.ytVideoId === 'string' ? req.params.ytVideoId.trim() : '';
  if (!YT_ID_RE.test(ytVideoId)) {
    return res.status(400).json({ error: 'Invalid YouTube video ID' });
  }

  const label = (req.query.label as string) || 'highlight';
  const filename = `${label.replace(/[^a-z0-9]/gi, '_').slice(0, 80) || 'highlight'}.mp4`;

  getDirectUrlCached(ytVideoId)
    .then((directUrl) => {
      if (!directUrl.startsWith('https://') && !directUrl.startsWith('http://')) {
        return res.redirect(`https://www.youtube.com/watch?v=${ytVideoId}`);
      }
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Type', 'video/mp4');

      const client = directUrl.startsWith('https') ? https : http;
      client.get(directUrl, (stream) => {
        if (stream.headers['content-length'])
          res.setHeader('Content-Length', stream.headers['content-length']);
        stream.pipe(res);
        stream.on('error', () => { if (!res.headersSent) res.redirect(`https://www.youtube.com/watch?v=${ytVideoId}`); });
      }).on('error', () => { if (!res.headersSent) res.redirect(`https://www.youtube.com/watch?v=${ytVideoId}`); });
    })
    .catch(() => { if (!res.headersSent) res.redirect(`https://www.youtube.com/watch?v=${ytVideoId}`); });
});

export default router;
