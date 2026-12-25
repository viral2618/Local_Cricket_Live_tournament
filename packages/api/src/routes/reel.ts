import { Router, Request, Response } from 'express';
import { execFile, spawn } from 'child_process';
import crypto from 'crypto';
import os from 'os';
import jwt from 'jsonwebtoken';
import { computeClipWindow } from '../utils/highlightClip';
import { getJwtSecret } from '../services/jwtSecret';

const router = Router();

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const STREAM_SIG_TTL_MS = 10 * 60 * 1000;

function hasValidReelAuth(req: Request): boolean {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return false;
  const token = auth.slice(7).trim();
  if (!token) return false;
  try {
    jwt.verify(token, getJwtSecret(), {
      algorithms: ['HS256'],
      issuer: 'cricket-live',
      audience: 'cricket-live-client',
    });
    return true;
  } catch {
    return false;
  }
}

function makeClipSignature(ytVideoId: string, startSec: number, endSec: number, exp: number): string | null {
  try {
    const secret = getJwtSecret();
    const payload = `${ytVideoId}:${startSec}:${endSec}:${exp}`;
    return crypto.createHmac('sha256', secret).update(payload).digest('hex');
  } catch {
    return null;
  }
}

function hasValidClipSignature(req: Request, ytVideoId: string, startSec: number, endSec: number): boolean {
  const expRaw = Number(req.query.exp);
  const sigRaw = typeof req.query.sig === 'string' ? req.query.sig.trim() : '';
  if (!Number.isFinite(expRaw) || !sigRaw || Date.now() > expRaw) return false;
  const expected = makeClipSignature(ytVideoId, startSec, endSec, expRaw);
  if (!expected || expected.length !== sigRaw.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sigRaw));
  } catch {
    return false;
  }
}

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

// In-memory dedupe + TTL cache — one yt-dlp spawn per videoId under load (bounded for t3.micro 1GB RAM).
const directUrlCache = new Map<string, { url: string; expiresAt: number }>();
const directUrlInFlight = new Map<string, Promise<string>>();
const DIRECT_URL_TTL = 10 * 60 * 1000;
const DIRECT_URL_MAX_ENTRIES = 100;

// t3.micro safety guards: 1 job at a time, RAM floor, and optional env kill-switch (`off` | `copy` | `transcode`)
const MAX_CONCURRENT_YTDLP = 1;
const MAX_CONCURRENT_FFMPEG = 1;
const MIN_FREE_RAM_BYTES = 140 * 1024 * 1024;
const MAX_CLIP_BYTES = '12M';
let activeYtDlp = 0;
let activeFfmpeg = 0;

function getClipperMode(): 'off' | 'copy' | 'transcode' {
  const raw = String(process.env.REEL_SERVER_CLIPPER || 'off').toLowerCase().trim();
  if (raw === 'copy' || raw === 'streamcopy') return 'copy';
  if (raw === 'transcode' || raw === 'mp4' || raw === '1' || raw === 'true') return 'transcode';
  return 'off';
}

function hasEnoughRamForFfmpeg(): boolean {
  try {
    return os.freemem() >= MIN_FREE_RAM_BYTES;
  } catch {
    return true;
  }
}

function setDirectUrlCache(ytVideoId: string, url: string) {
  if (directUrlCache.size >= DIRECT_URL_MAX_ENTRIES) {
    const oldestKey = directUrlCache.keys().next().value;
    if (oldestKey) directUrlCache.delete(oldestKey);
  }
  directUrlCache.set(ytVideoId, { url, expiresAt: Date.now() + DIRECT_URL_TTL });
}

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
        setDirectUrlCache(ytVideoId, url);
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

  const mode = getClipperMode();
  if (mode === 'off' || !hasEnoughRamForFfmpeg()) {
    // Graceful exact-window YouTube fallback — zero server CPU/RAM impact, zero subprocess spawning
    return res.json({
      ...buildEmbedFallback(id, startSec, endSec),
      reason: mode === 'off' ? 'disabled_by_config' : 'low_memory_guard',
      cacheKey,
    });
  }
  const tools = await getTools();
  if (!tools.ytDlp || !tools.ffmpeg) {
    return res.json({
      ...buildEmbedFallback(id, startSec, endSec),
      reason: 'server_clipper_unavailable',
      cacheKey,
    });
  }

  // Only signed-in users may trigger server-side yt-dlp/ffmpeg extraction; guests keep exact timestamped YouTube playback
  if (!hasValidReelAuth(req)) {
    return res.json({
      ...buildEmbedFallback(id, startSec, endSec),
      reason: 'auth_required_for_mp4',
      cacheKey,
    });
  }

  try {
    // Confirm the direct URL can actually be resolved before returning the signed stream download endpoint
    await getDirectUrlCached(id);
    const exp = Date.now() + STREAM_SIG_TTL_MS;
    const sig = makeClipSignature(id, startSec, endSec, exp);
    if (!sig) {
      return res.json({
        ...buildEmbedFallback(id, startSec, endSec),
        reason: 'signing_unavailable',
        cacheKey,
      });
    }
    const params = new URLSearchParams({
      start: String(startSec),
      end: String(endSec),
      type,
      label,
      exp: String(exp),
      sig,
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

  const mode = getClipperMode();
  const tools = await getTools();
  if (mode === 'off' || !tools.ytDlp || !tools.ffmpeg) {
    return res.redirect(embedFallbackUrl);
  }

  // Require either a valid signed stream URL (issued by /compile or /montage) or Bearer JWT
  if (!hasValidClipSignature(req, ytVideoId, win.startSec, win.endSec) && !hasValidReelAuth(req)) {
    return res.redirect(embedFallbackUrl);
  }

  if (activeFfmpeg >= MAX_CONCURRENT_FFMPEG || !hasEnoughRamForFfmpeg()) {
    return res.redirect(embedFallbackUrl);
  }

  let releaseFfmpeg = () => {};
  try {
    const directUrl = await getDirectUrlCached(ytVideoId);
    if (!directUrl.startsWith('https://') && !directUrl.startsWith('http://')) {
      return res.redirect(embedFallbackUrl);
    }

    activeFfmpeg++;
    let released = false;
    releaseFfmpeg = () => {
      if (released) return;
      released = true;
      activeFfmpeg = Math.max(0, activeFfmpeg - 1);
    };

    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('X-Clip-Range', `${win.startSec}-${win.endSec}`);
    res.setHeader('X-Clip-Mode', mode);

    // t3.micro-safe FFmpeg args:
    // - Copy mode: near-zero CPU/RAM (keyframe seek)
    // - Transcode mode: single-thread ultrafast + bounded lookahead + 854px max width (~45-60MB RAM instead of ~300MB)
    const coarseSeek = Math.max(0, win.startSec - 4);
    const fineSeek = Math.max(0, win.startSec - coarseSeek);
    const commonIn = [
      '-nostdin',
      '-loglevel', 'error',
      '-probesize', '1M',
      '-analyzeduration', '1M',
      '-reconnect', '1',
      '-reconnect_streamed', '1',
      '-reconnect_delay_max', '2',
    ];
    const ffmpegArgs =
      mode === 'copy'
        ? [
            ...commonIn,
            '-ss', String(win.startSec),
            '-i', directUrl,
            '-t', String(win.durationSec),
            '-c', 'copy',
            '-avoid_negative_ts', 'make_zero',
            '-fs', MAX_CLIP_BYTES,
            '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
            '-f', 'mp4',
            'pipe:1',
          ]
        : [
            ...commonIn,
            '-threads', '1',
            '-ss', String(coarseSeek),
            '-i', directUrl,
            '-ss', String(fineSeek),
            '-t', String(win.durationSec),
            '-vf', "scale='min(854,iw)':-2",
            '-c:v', 'libx264',
            '-preset', 'ultrafast',
            '-crf', '25',
            '-x264-params', 'rc-lookahead=10:ref=1:bframes=0:threads=1',
            '-c:a', 'aac',
            '-b:a', '96k',
            '-max_muxing_queue_size', '512',
            '-avoid_negative_ts', 'make_zero',
            '-fs', MAX_CLIP_BYTES,
            '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
            '-f', 'mp4',
            'pipe:1',
          ];

    const ff = spawn('ffmpeg', ffmpegArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
    let wroteBytes = false;
    let hardKillTimer: ReturnType<typeof setTimeout> | null = null;

    const killFf = () => {
      if (ff.killed || ff.exitCode !== null) return;
      try { ff.kill('SIGTERM'); } catch {}
      if (!hardKillTimer) {
        hardKillTimer = setTimeout(() => {
          if (ff.exitCode === null) {
            try { ff.kill('SIGKILL'); } catch {}
          }
        }, 2000);
      }
    };

    const killTimer = setTimeout(killFf, 40000);

    // Properly handle premature client disconnect (avoid Express req 'close' quirks on Node 18+)
    res.on('close', () => {
      clearTimeout(killTimer);
      if (hardKillTimer) clearTimeout(hardKillTimer);
      if (!res.writableEnded) killFf();
      releaseFfmpeg();
    });

    ff.stdout.on('data', () => {
      wroteBytes = true;
    });
    // Backpressure-safe pipe so slow mobile clients NEVER buffer video in Node.js heap RAM
    ff.stdout.pipe(res);

    ff.stderr.on('data', () => {
      // Drain stderr silently so FFmpeg never blocks on a full pipe buffer
    });

    ff.on('error', () => {
      clearTimeout(killTimer);
      if (hardKillTimer) clearTimeout(hardKillTimer);
      releaseFfmpeg();
      if (!res.headersSent) res.redirect(embedFallbackUrl);
      else if (!res.writableEnded) res.end();
    });

    ff.on('close', (code) => {
      clearTimeout(killTimer);
      if (hardKillTimer) clearTimeout(hardKillTimer);
      releaseFfmpeg();
      if (code !== 0 && !wroteBytes && !res.headersSent) {
        return res.redirect(embedFallbackUrl);
      }
      if (!res.writableEnded) res.end();
    });
  } catch {
    releaseFfmpeg();
    if (!res.headersSent) res.redirect(embedFallbackUrl);
  }
});

// GET /api/reel/status — reports whether server-side MP4 clipping (yt-dlp + ffmpeg) is available
router.get('/status', async (_req: Request, res: Response) => {
  const mode = getClipperMode();
  const tools = await getTools();
  const ramOk = hasEnoughRamForFfmpeg();
  res.json({
    serverClipperAvailable: mode !== 'off' && tools.ytDlp && tools.ffmpeg && ramOk,
    mode,
    ytDlp: tools.ytDlp,
    ffmpeg: tools.ffmpeg,
    ramGuardOk: ramOk,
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

  const mode = getClipperMode();
  const tools = await getTools();
  if (mode === 'off' || !tools.ytDlp || !tools.ffmpeg || !hasEnoughRamForFfmpeg()) {
    return res.json({
      fallback: true,
      reason: mode === 'off' ? 'disabled_by_config' : !hasEnoughRamForFfmpeg() ? 'low_memory_guard' : 'server_clipper_unavailable',
      preset,
      targetDurationSec,
      clips: sanitized,
    });
  }

  if (!hasValidReelAuth(req)) {
    return res.json({
      fallback: true,
      reason: 'auth_required_for_mp4',
      preset,
      targetDurationSec,
      clips: sanitized,
    });
  }

  // When yt-dlp + ffmpeg exist on the host, return signed per-clip trimmed MP4 stream URLs
  // (fast stream-copy per clip) so the client can download individual source clips safely.
  const exp = Date.now() + STREAM_SIG_TTL_MS;
  const clipStreams = sanitized.map((c) => {
    const sig = makeClipSignature(c.ytVideoId, c.startSec, c.endSec, exp);
    if (!sig) return c;
    const params = new URLSearchParams({
      start: String(c.startSec),
      end: String(c.endSec),
      type: c.type,
      label: c.label,
      exp: String(exp),
      sig,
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
