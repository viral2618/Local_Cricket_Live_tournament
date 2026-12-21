import { Router, Request, Response } from 'express';
import { execFile, spawn } from 'child_process';
import crypto from 'crypto';
import { computeClipWindow } from '../utils/highlightClip';

const router = Router();

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

// Simple in-memory per-IP rate limiter for expensive yt-dlp/ffmpeg routes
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
  startSec?: number;
  endSec?: number;
  label: string;
  type: string;
}

// Probe tool availability once (avoids slow failure spawns when yt-dlp isn't installed)
let toolAvailability: { ytDlp: boolean; ffmpeg: boolean; checkedAt: number } | null = null;
const TOOL_CHECK_TTL = 5 * 60 * 1000;

function checkBinary(name: string): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(name, ['--version'], { timeout: 3000 }, (err) => {
      if (!err) return resolve(true);
      execFile(name, ['-version'], { timeout: 3000 }, (err2) => resolve(!err2));
    });
  });
}

async function getTools() {
  if (toolAvailability && Date.now() - toolAvailability.checkedAt < TOOL_CHECK_TTL) {
    return toolAvailability;
  }
  const [ytDlp, ffmpeg] = await Promise.all([checkBinary('yt-dlp'), checkBinary('ffmpeg')]);
  toolAvailability = { ytDlp, ffmpeg, checkedAt: Date.now() };
  return toolAvailability;
}

// In-memory dedupe + TTL cache — one yt-dlp spawn per videoId under load.
const directUrlCache = new Map<string, { url: string; expiresAt: number }>();
const directUrlInFlight = new Map<string, Promise<string>>();
const DIRECT_URL_TTL = 10 * 60 * 1000;

// Concurrency caps keep live Socket.IO scoring & chat responsive during clip jobs
const MAX_CONCURRENT_YTDLP = 2;
const MAX_CONCURRENT_FFMPEG = 1;
let activeYtDlp = 0;
let activeFfmpeg = 0;

function getDirectUrlCached(ytVideoId: string): Promise<string> {
  if (!YT_ID_RE.test(ytVideoId)) {
    return Promise.reject(new Error('Invalid YouTube video ID'));
  }
  const hit = directUrlCache.get(ytVideoId);
  if (hit && hit.expiresAt > Date.now()) return Promise.resolve(hit.url);
  directUrlCache.delete(ytVideoId);

  let pending = directUrlInFlight.get(ytVideoId);
  if (!pending) {
    if (activeYtDlp >= MAX_CONCURRENT_YTDLP) {
      return Promise.reject(new Error('CLIPPER_BUSY'));
    }
    activeYtDlp++;
    pending = getDirectUrl(ytVideoId)
      .then((url) => {
        directUrlCache.set(ytVideoId, { url, expiresAt: Date.now() + DIRECT_URL_TTL });
        return url;
      })
      .finally(() => {
        activeYtDlp = Math.max(0, activeYtDlp - 1);
        directUrlInFlight.delete(ytVideoId);
      });
    directUrlInFlight.set(ytVideoId, pending);
  }
  return pending;
}

// Use yt-dlp to get the progressive direct MP4 URL (video+audio muxed for ffmpeg seeking)
function getDirectUrl(ytVideoId: string): Promise<string> {
  if (!YT_ID_RE.test(ytVideoId)) {
    return Promise.reject(new Error('Invalid YouTube video ID'));
  }
  return new Promise((resolve, reject) => {
    execFile(
      'yt-dlp',
      [
        '--get-url',
        '-f', 'best[ext=mp4]/best',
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

function makeClipCacheKey(ytVideoId: string, startSec: number, endSec: number): string {
  return crypto.createHash('md5').update(`${ytVideoId}:${startSec}-${endSec}`).digest('hex');
}

function buildEmbedFallback(ytVideoId: string, startSec: number, endSec: number) {
  return {
    url: `https://www.youtube.com/embed/${ytVideoId}?start=${startSec}&end=${endSec}&autoplay=1&rel=0&modestbranding=1`,
    watchUrl: `https://www.youtube.com/watch?v=${ytVideoId}&t=${startSec}s`,
    startSec,
    endSec,
    durationSec: Math.max(1, endSec - startSec),
    cached: false,
    fallback: true,
    clipped: true,
  };
}

// POST /api/reel/compile — returns a trimmed moment clip URL (NEVER the full video)
router.post('/compile', async (req: Request, res: Response) => {
  if (!checkReelRateLimit(req, res)) return;

  const { clips } = (req.body || {}) as {
    clips?: ClipInput[];
    matchTitle?: string;
    clipDuration?: number;
  };

  if (!Array.isArray(clips) || clips.length === 0) {
    return res.status(400).json({ error: 'clips array required' });
  }

  const first = clips[0];
  const id = typeof first?.ytVideoId === 'string' ? first.ytVideoId.trim() : '';
  if (!id) {
    return res.status(400).json({ error: 'No clips with YouTube video IDs.' });
  }
  if (!YT_ID_RE.test(id)) {
    return res.status(400).json({ error: 'Invalid YouTube video ID' });
  }

  const ytSeconds = Math.max(0, Math.floor(Number(first.ytSeconds) || 0));
  const label = typeof first.label === 'string' ? first.label.slice(0, 120) : 'highlight';
  const type = typeof first.type === 'string' ? first.type.slice(0, 32) : '4';

  const explicitStart = typeof first.startSec === 'number' && Number.isFinite(first.startSec) ? first.startSec : undefined;
  const explicitEnd = typeof first.endSec === 'number' && Number.isFinite(first.endSec) ? first.endSec : undefined;
  const { startSec, endSec, durationSec } = computeClipWindow(ytSeconds, type, explicitStart, explicitEnd);
  const cacheKey = makeClipCacheKey(id, startSec, endSec);

  const tools = await getTools();
  if (!tools.ytDlp || !tools.ffmpeg) {
    // Graceful exact-window YouTube fallback — plays strictly startSec → endSec
    return res.json({
      ...buildEmbedFallback(id, startSec, endSec),
      reason: 'server_clipper_unavailable',
      cacheKey,
    });
  }

  try {
    // Confirm the direct URL can actually be resolved before returning the stream download endpoint
    await getDirectUrlCached(id);
    const params = new URLSearchParams({
      start: String(startSec),
      end: String(endSec),
      type,
      label,
    });
    const streamPath = `/api/reel/stream/${encodeURIComponent(id)}?${params.toString()}`;
    return res.json({
      url: streamPath,
      streamUrl: streamPath,
      watchUrl: `https://www.youtube.com/watch?v=${id}&t=${startSec}s`,
      startSec,
      endSec,
      durationSec,
      cacheKey,
      cached: directUrlCache.has(id),
      fallback: false,
      clipped: true,
    });
  } catch (err: any) {
    console.error('Reel compile error:', err?.message);
    return res.json({
      ...buildEmbedFallback(id, startSec, endSec),
      cacheKey,
    });
  }
});

// GET /api/reel/stream/:ytVideoId?start=120&end=134&label=SIX — streams ONLY the sliced MP4 clip
router.get('/stream/:ytVideoId', async (req: Request, res: Response) => {
  if (!checkReelRateLimit(req, res)) return;

  const ytVideoId = typeof req.params.ytVideoId === 'string' ? req.params.ytVideoId.trim() : '';
  if (!YT_ID_RE.test(ytVideoId)) {
    return res.status(400).json({ error: 'Invalid YouTube video ID' });
  }

  const startRaw = Number(req.query.start);
  const endRaw = Number(req.query.end);
  const type = typeof req.query.type === 'string' ? req.query.type : '4';
  const label = (req.query.label as string) || 'highlight';

  const win = computeClipWindow(
    Number.isFinite(startRaw) ? startRaw : 0,
    type,
    Number.isFinite(startRaw) ? startRaw : undefined,
    Number.isFinite(endRaw) ? endRaw : undefined
  );

  const safeSlug = label.replace(/[^a-z0-9]/gi, '_').slice(0, 60) || 'highlight';
  const filename = `${safeSlug}_${win.startSec}-${win.endSec}s.mp4`;
  const embedFallbackUrl = `https://www.youtube.com/embed/${ytVideoId}?start=${win.startSec}&end=${win.endSec}&autoplay=1&rel=0`;

  const tools = await getTools();
  if (!tools.ytDlp || !tools.ffmpeg) {
    return res.redirect(embedFallbackUrl);
  }

  if (activeFfmpeg >= MAX_CONCURRENT_FFMPEG) {
    return res.redirect(embedFallbackUrl);
  }

  try {
    const directUrl = await getDirectUrlCached(ytVideoId);
    if (!directUrl.startsWith('https://') && !directUrl.startsWith('http://')) {
      return res.redirect(embedFallbackUrl);
    }

    activeFfmpeg++;
    let released = false;
    const releaseFfmpeg = () => {
      if (released) return;
      released = true;
      activeFfmpeg = Math.max(0, activeFfmpeg - 1);
    };

    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('X-Clip-Range', `${win.startSec}-${win.endSec}`);

    // Input seeking (-ss before -i) jumps directly to the moment without downloading the whole video
    const ffmpegArgs = [
      '-loglevel', 'error',
      '-ss', String(win.startSec),
      '-i', directUrl,
      '-t', String(win.durationSec),
      '-c:v', 'copy',
      '-c:a', 'copy',
      '-avoid_negative_ts', 'make_zero',
      '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
      '-f', 'mp4',
      'pipe:1',
    ];

    const ff = spawn('ffmpeg', ffmpegArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    let wroteBytes = false;

    const killTimer = setTimeout(() => {
      ff.kill('SIGKILL');
    }, 45000);

    req.on('close', () => {
      clearTimeout(killTimer);
      if (!ff.killed) ff.kill('SIGTERM');
      releaseFfmpeg();
    });

    ff.stdout.on('data', (chunk) => {
      wroteBytes = true;
      res.write(chunk);
    });

    ff.on('error', () => {
      clearTimeout(killTimer);
      releaseFfmpeg();
      if (!res.headersSent) res.redirect(embedFallbackUrl);
      else res.end();
    });

    ff.on('close', (code) => {
      clearTimeout(killTimer);
      releaseFfmpeg();
      if (code !== 0 && !wroteBytes && !res.headersSent) {
        return res.redirect(embedFallbackUrl);
      }
      res.end();
    });
  } catch {
    if (!res.headersSent) res.redirect(embedFallbackUrl);
  }
});

// GET /api/reel/status — reports whether server-side MP4 clipping (yt-dlp + ffmpeg) is available
router.get('/status', async (_req: Request, res: Response) => {
  const tools = await getTools();
  res.json({
    serverClipperAvailable: tools.ytDlp && tools.ffmpeg,
    ytDlp: tools.ytDlp,
    ffmpeg: tools.ffmpeg,
  });
});

// POST /api/reel/montage — attempts server-side vertical 9:16 montage compilation when yt-dlp + ffmpeg exist
// Otherwise returns clean fallback metadata so the browser IG Reel Studio renders & exports the 9:16 reel directly.
router.post('/montage', async (req: Request, res: Response) => {
  if (!checkReelRateLimit(req, res)) return;

  const { clips, preset = 'hype_drop', targetDurationSec = 30 } = (req.body || {}) as {
    clips?: ClipInput[];
    preset?: string;
    targetDurationSec?: number;
  };

  if (!Array.isArray(clips) || clips.length === 0) {
    return res.status(400).json({ error: 'clips array required' });
  }

  const sanitized = clips
    .filter((c) => typeof c?.ytVideoId === 'string' && YT_ID_RE.test(c.ytVideoId.trim()))
    .slice(0, 10)
    .map((c) => {
      const id = c.ytVideoId.trim();
      const win = computeClipWindow(
        Math.max(0, Math.floor(Number(c.ytSeconds) || 0)),
        typeof c.type === 'string' ? c.type : '4',
        typeof c.startSec === 'number' && Number.isFinite(c.startSec) ? c.startSec : undefined,
        typeof c.endSec === 'number' && Number.isFinite(c.endSec) ? c.endSec : undefined
      );
      return {
        ytVideoId: id,
        type: typeof c.type === 'string' ? c.type.slice(0, 16) : '4',
        label: typeof c.label === 'string' ? c.label.slice(0, 120) : 'Highlight',
        ...win,
        watchUrl: `https://www.youtube.com/watch?v=${id}&t=${win.startSec}s`,
      };
    });

  if (sanitized.length === 0) {
    return res.status(400).json({ error: 'No valid YouTube clips provided.' });
  }

  const tools = await getTools();
  if (!tools.ytDlp || !tools.ffmpeg) {
    return res.json({
      fallback: true,
      reason: 'server_clipper_unavailable',
      preset,
      targetDurationSec,
      clips: sanitized,
    });
  }

  // When yt-dlp + ffmpeg exist on the host, return exact per-clip trimmed MP4 stream URLs
  // (fast stream-copy per clip) so the client can download individual source clips cleanly.
  const clipStreams = sanitized.map((c) => {
    const params = new URLSearchParams({
      start: String(c.startSec),
      end: String(c.endSec),
      type: c.type,
      label: c.label,
    });
    return {
      ...c,
      streamUrl: `/api/reel/stream/${encodeURIComponent(c.ytVideoId)}?${params.toString()}`,
    };
  });

  return res.json({
    fallback: false,
    preset,
    targetDurationSec,
    clips: clipStreams,
  });
});

export default router;
