import { Router, Request, Response } from 'express';
import { execFile } from 'child_process';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import https from 'https';
import http from 'http';

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_KEY!
);

const router = Router();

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
// P0 guard: parallel compile/stream requests share the same promise instead of
// spawning N yt-dlp processes that spike CPU during a live match.
const directUrlCache = new Map<string, { url: string; expiresAt: number }>();
const directUrlInFlight = new Map<string, Promise<string>>();
const DIRECT_URL_TTL = 10 * 60 * 1000;

function getDirectUrlCached(ytVideoId: string): Promise<string> {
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
  return new Promise((resolve, reject) => {
    execFile(
      'yt-dlp',
      [
        '--get-url',
        '-f', 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
        '--no-playlist',
        `https://www.youtube.com/watch?v=${ytVideoId}`,
      ],
      { timeout: 30000 },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        const urls = stdout.trim().split('\n').filter(Boolean);
        if (!urls.length) return reject(new Error('No URL returned by yt-dlp'));
        resolve(urls[0]); // first URL (video)
      }
    );
  });
}

// POST /api/reel/compile — returns { url, cached, fallback? }
router.post('/compile', async (req: Request, res: Response) => {
  const { clips, clipDuration = 10 } = req.body as {
    clips: ClipInput[];
    matchTitle: string;
    clipDuration: number;
  };

  if (!Array.isArray(clips) || clips.length === 0)
    return res.status(400).json({ error: 'clips array required' });

  const validClips = clips.filter((c) => c.ytVideoId?.trim());
  if (validClips.length === 0)
    return res.status(400).json({ error: 'No clips with YouTube video IDs. The organiser has not set a YouTube video ID yet.' });

  const clip = validClips[0];
  const cacheKey = makeCacheKey(validClips, clipDuration);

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

    // Cache the direct URL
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
    // Fallback: YouTube URL at exact timestamp
    return res.json({
      url: `https://www.youtube.com/watch?v=${clip.ytVideoId}&t=${clip.ytSeconds}`,
      cached: false,
      fallback: true,
    });
  }
});

// GET /api/reel/stream/:ytVideoId — pipes video directly as MP4 download
router.get('/stream/:ytVideoId', (req: Request, res: Response) => {
  const { ytVideoId } = req.params;
  const label = (req.query.label as string) || 'highlight';
  const filename = `${label.replace(/[^a-z0-9]/gi, '_')}.mp4`;

  getDirectUrlCached(ytVideoId)
    .then((directUrl) => {
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Type', 'video/mp4');

      const client = directUrl.startsWith('https') ? https : http;
      client.get(directUrl, (stream) => {
        if (stream.headers['content-length'])
          res.setHeader('Content-Length', stream.headers['content-length']);
        stream.pipe(res);
        stream.on('error', () => res.redirect(`https://www.youtube.com/watch?v=${ytVideoId}`));
      }).on('error', () => res.redirect(`https://www.youtube.com/watch?v=${ytVideoId}`));
    })
    .catch(() => res.redirect(`https://www.youtube.com/watch?v=${ytVideoId}`));
});

export default router;
