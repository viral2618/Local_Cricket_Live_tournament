import { execFile, spawn, type ChildProcess } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { resolveSafeClipPath } from './cloudinaryVideo';

export type ClipperMode = 'off' | 'copy' | 'transcode';
export type ClipAspect = '16:9' | '9:16' | 'original';

export interface ResourceSnapshot {
  ok: boolean;
  freeRamBytes: number;
  minRamBytes: number;
  freeDiskBytes: number | null;
  minDiskBytes: number;
  activeProcesses: number;
  maxConcurrent: number;
  reason?: string;
}

export interface MediaProbeInfo {
  ok: boolean;
  hasVideo: boolean;
  hasAudio: boolean;
  durationSec: number;
  width: number;
  height: number;
  videoCodec: string;
  audioCodec: string;
  errorCode?: string;
  error?: string;
}

export interface ClipRenderRequest {
  sourceUrl: string;
  outputPath: string;
  allowedBaseDir: string;
  startSec: number;
  endSec: number;
  targetDurationSec?: number;
  aspectRatio?: ClipAspect;
  mode?: 'copy' | 'transcode';
  maxBytes?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface ClipRenderResult {
  ok: boolean;
  outputPath?: string;
  bytes?: number;
  durationSec?: number;
  hasAudio?: boolean;
  errorCode?: string;
  error?: string;
  retryable: boolean;
}

export const CLIPS_TEMP_ROOT = path.join(os.tmpdir(), 'gc-clips');
export const ALLOWED_CLIP_DURATIONS = [15, 30, 45, 60] as const;

const MIN_RAM_DEFAULT = 140 * 1024 * 1024;
const MIN_DISK_DEFAULT = 150 * 1024 * 1024;
const DEFAULT_MAX_CLIP_BYTES = 45 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 60_000;
const MAX_CONCURRENT_CLIPS = 1;
const TOOL_TTL_MS = 5 * 60 * 1000;
const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

let activeProcesses = 0;
let cachedTools: { ytDlp: boolean; ffmpeg: boolean; ffprobe: boolean; checkedAt: number } | null = null;

function parseBoundedInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.min(max, Math.floor(n));
}

export function getClipperMode(): ClipperMode {
  const raw = String(process.env.REEL_SERVER_CLIPPER || 'off').toLowerCase().trim();
  if (raw === 'copy' || raw === 'streamcopy') return 'copy';
  if (raw === 'transcode' || raw === 'mp4' || raw === '1' || raw === 'true') return 'transcode';
  return 'off';
}

export function getConfiguredCrf(): number {
  return parseBoundedInt(process.env.REEL_CLIP_CRF, 24, 18, 32);
}

export function getTempRetentionHours(): number {
  return parseBoundedInt(process.env.REEL_TEMP_RETENTION_HOURS, 6, 1, 168);
}

function checkBinary(name: string, args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(name, args, { timeout: 3000, shell: false }, (err) => {
      resolve(!err);
    });
  });
}

export async function getClipperTools(): Promise<{ ytDlp: boolean; ffmpeg: boolean; ffprobe: boolean }> {
  if (cachedTools && Date.now() - cachedTools.checkedAt < TOOL_TTL_MS) {
    return { ytDlp: cachedTools.ytDlp, ffmpeg: cachedTools.ffmpeg, ffprobe: cachedTools.ffprobe };
  }
  const [ytDlp, ffmpeg, ffprobe] = await Promise.all([
    checkBinary('yt-dlp', ['--version']),
    checkBinary('ffmpeg', ['-version']),
    checkBinary('ffprobe', ['-version']),
  ]);
  cachedTools = { ytDlp, ffmpeg, ffprobe, checkedAt: Date.now() };
  return { ytDlp, ffmpeg, ffprobe };
}

function getFreeDiskBytes(dir: string): number | null {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const statfs = (fs as any).statfsSync;
    if (typeof statfs === 'function') {
      const s = statfs(dir);
      const bavail = Number(s?.bavail ?? s?.bfree ?? 0);
      const bsize = Number(s?.bsize ?? 0);
      if (Number.isFinite(bavail) && Number.isFinite(bsize) && bsize > 0) {
        return bavail * bsize;
      }
    }
  } catch {
    // Non-fatal on platforms without statfsSync
  }
  return null;
}

/** Checks RAM, disk space, and concurrency slot BEFORE spawning any heavy FFmpeg work. */
export function checkWorkerResources(baseDir = CLIPS_TEMP_ROOT): ResourceSnapshot {
  const minRamBytes = parseBoundedInt(process.env.REEL_WORKER_RAM_MIN_FREE_BYTES, MIN_RAM_DEFAULT, 64 * 1024 * 1024, 8 * 1024 * 1024 * 1024);
  const minDiskBytes = parseBoundedInt(process.env.REEL_WORKER_DISK_MIN_FREE_BYTES, MIN_DISK_DEFAULT, 50 * 1024 * 1024, 50 * 1024 * 1024 * 1024);
  const freeRamBytes = (() => {
    try { return os.freemem(); } catch { return minRamBytes; }
  })();
  const freeDiskBytes = getFreeDiskBytes(baseDir);

  if (activeProcesses >= MAX_CONCURRENT_CLIPS) {
    return { ok: false, freeRamBytes, minRamBytes, freeDiskBytes, minDiskBytes, activeProcesses, maxConcurrent: MAX_CONCURRENT_CLIPS, reason: 'worker_busy' };
  }
  if (freeRamBytes < minRamBytes) {
    return { ok: false, freeRamBytes, minRamBytes, freeDiskBytes, minDiskBytes, activeProcesses, maxConcurrent: MAX_CONCURRENT_CLIPS, reason: 'low_memory_guard' };
  }
  if (freeDiskBytes !== null && freeDiskBytes < minDiskBytes) {
    return { ok: false, freeRamBytes, minRamBytes, freeDiskBytes, minDiskBytes, activeProcesses, maxConcurrent: MAX_CONCURRENT_CLIPS, reason: 'low_disk_guard' };
  }

  return { ok: true, freeRamBytes, minRamBytes, freeDiskBytes, minDiskBytes, activeProcesses, maxConcurrent: MAX_CONCURRENT_CLIPS };
}

function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase().trim().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h === '0.0.0.0' || h === '::1' || h === '::') return true;
  if (h === '169.254.169.254' || h.startsWith('169.254.')) return true;
  if (h.startsWith('127.')) return true;
  if (h.startsWith('10.')) return true;
  if (h.startsWith('192.168.')) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  return false;
}

/** Validates remote media URLs to prevent SSRF and unsafe protocol execution. */
export function isSafeMediaSourceUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (isBlockedHost(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

export function resolveYouTubeDirectUrl(ytVideoId: string, timeoutMs = 25_000): Promise<string> {
  if (!YT_ID_RE.test(ytVideoId)) {
    return Promise.reject(new Error('Invalid YouTube video ID'));
  }
  return new Promise((resolve, reject) => {
    execFile(
      'yt-dlp',
      ['--get-url', '-f', 'best[ext=mp4][height<=720]/best[ext=mp4]/best', '--no-playlist', '--', `https://www.youtube.com/watch?v=${ytVideoId}`],
      { timeout: timeoutMs, shell: false },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(String(stderr || err.message || 'yt-dlp failed').slice(0, 240)));
        const first = stdout.trim().split('\n').map((s) => s.trim()).find(Boolean);
        if (!first || !isSafeMediaSourceUrl(first)) {
          return reject(new Error('Source video URL unavailable or blocked'));
        }
        resolve(first);
      }
    );
  });
}

/** Probes media streams & duration via ffprobe (handles missing audio, missing video, corrupt inputs). */
export function probeMediaSource(source: string, timeoutMs = 12_000): Promise<MediaProbeInfo> {
  return new Promise((resolve) => {
    execFile(
      'ffprobe',
      [
        '-v', 'error',
        '-print_format', 'json',
        '-show_format',
        '-show_streams',
        source,
      ],
      { timeout: timeoutMs, shell: false, maxBuffer: 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout) {
          return resolve({
            ok: false,
            hasVideo: false,
            hasAudio: false,
            durationSec: 0,
            width: 0,
            height: 0,
            videoCodec: '',
            audioCodec: '',
            errorCode: 'probe_failed',
            error: String(err?.message || 'Unable to probe media source').slice(0, 200),
          });
        }
        try {
          const parsed = JSON.parse(stdout);
          const streams: any[] = Array.isArray(parsed?.streams) ? parsed.streams : [];
          const video = streams.find((s) => s?.codec_type === 'video');
          const audio = streams.find((s) => s?.codec_type === 'audio');
          const durationSec = Number(parsed?.format?.duration ?? video?.duration ?? 0);
          if (!video) {
            return resolve({
              ok: false,
              hasVideo: false,
              hasAudio: Boolean(audio),
              durationSec: Number.isFinite(durationSec) ? durationSec : 0,
              width: 0,
              height: 0,
              videoCodec: '',
              audioCodec: String(audio?.codec_name || ''),
              errorCode: 'missing_video_track',
              error: 'Source media has no video stream.',
            });
          }
          return resolve({
            ok: true,
            hasVideo: true,
            hasAudio: Boolean(audio),
            durationSec: Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0,
            width: Number(video?.width || 0),
            height: Number(video?.height || 0),
            videoCodec: String(video?.codec_name || ''),
            audioCodec: String(audio?.codec_name || ''),
          });
        } catch {
          return resolve({
            ok: false,
            hasVideo: false,
            hasAudio: false,
            durationSec: 0,
            width: 0,
            height: 0,
            videoCodec: '',
            audioCodec: '',
            errorCode: 'corrupted_probe_output',
            error: 'Could not parse ffprobe output.',
          });
        }
      }
    );
  });
}

function buildVideoFilter(aspectRatio: ClipAspect): string {
  if (aspectRatio === '9:16') {
    // Center crop to vertical 9:16 and scale up/down to 720x1280 for Reels
    return "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',scale=720:1280:flags=bilinear,setsar=1";
  }
  // Default 16:9 / original: max 720p preserving aspect ratio with even dimensions for H.264
  return "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease,scale='trunc(iw/2)*2':'trunc(ih/2)*2'";
}

function killProcessSafely(proc: ChildProcess) {
  try {
    if (!proc.killed) proc.kill('SIGTERM');
  } catch {}
  setTimeout(() => {
    try {
      if (!proc.killed) proc.kill('SIGKILL');
    } catch {}
  }, 2000).unref();
}

/**
 * Generates an MP4 clip (H.264 + optional AAC + faststart) with strict resource,
 * path-confinement, timeout, edge-case, and output-validation safeguards.
 */
export async function renderValidatedClipMp4(req: ClipRenderRequest): Promise<ClipRenderResult> {
  const safeOut = resolveSafeClipPath(req.outputPath, req.allowedBaseDir);
  if (!safeOut) {
    return { ok: false, errorCode: 'invalid_output_path', error: 'Output path outside temp root.', retryable: false };
  }

  // Validate source URL (local file inside allowedBaseDir OR safe http(s) URL)
  const isLocalFile = !/^https?:\/\//i.test(req.sourceUrl);
  const safeSource = isLocalFile
    ? resolveSafeClipPath(req.sourceUrl, req.allowedBaseDir)
    : (isSafeMediaSourceUrl(req.sourceUrl) ? req.sourceUrl : null);
  if (!safeSource) {
    return { ok: false, errorCode: 'invalid_source_url', error: 'Source video URL is invalid or blocked.', retryable: false };
  }

  // Validate timestamps
  const startSec = Number(req.startSec);
  const endSec = Number(req.endSec);
  if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || startSec < 0 || endSec <= startSec) {
    return { ok: false, errorCode: 'invalid_timestamps', error: 'Invalid start/end clip timestamps.', retryable: false };
  }

  let clipDuration = Math.min(60, Math.max(1, endSec - startSec));
  if (typeof req.targetDurationSec === 'number' && Number.isFinite(req.targetDurationSec) && req.targetDurationSec >= 3) {
    clipDuration = Math.min(60, Math.max(clipDuration, req.targetDurationSec));
  }
  if (clipDuration < 2) {
    return { ok: false, errorCode: 'clip_too_short', error: 'Clip duration must be at least 2 seconds.', retryable: false };
  }

  const tools = await getClipperTools();
  if (!tools.ffmpeg) {
    return { ok: false, errorCode: 'ffmpeg_not_installed', error: 'FFmpeg is not installed.', retryable: false };
  }

  const resources = checkWorkerResources(req.allowedBaseDir);
  if (!resources.ok) {
    return {
      ok: false,
      errorCode: resources.reason || 'resource_constrained',
      error: `Worker deferred due to ${resources.reason}.`,
      retryable: true,
    };
  }

  // Probe source when ffprobe is available (catches missing video track & duration overrun)
  let hasAudio = true;
  if (tools.ffprobe) {
    const probe = await probeMediaSource(safeSource);
    if (!probe.ok) {
      return {
        ok: false,
        errorCode: probe.errorCode || 'invalid_source',
        error: probe.error || 'Source media cannot be decoded.',
        retryable: probe.errorCode === 'probe_failed',
      };
    }
    hasAudio = probe.hasAudio;
    if (probe.durationSec > 0) {
      if (startSec >= probe.durationSec - 0.5) {
        return {
          ok: false,
          errorCode: 'start_exceeds_duration',
          error: 'Clip start timestamp is beyond source video duration.',
          retryable: false,
        };
      }
      clipDuration = Math.max(2, Math.min(clipDuration, probe.durationSec - startSec));
    }
  }

  const maxBytes = Math.max(1024 * 1024, Math.min(100 * 1024 * 1024, req.maxBytes || DEFAULT_MAX_CLIP_BYTES));
  const timeoutMs = Math.max(10_000, Math.min(180_000, req.timeoutMs || DEFAULT_TIMEOUT_MS));
  const aspect: ClipAspect = req.aspectRatio === '9:16' ? '9:16' : req.aspectRatio === 'original' ? 'original' : '16:9';
  const mode = req.mode === 'copy' && aspect !== '9:16' ? 'copy' : 'transcode';
  const crf = String(getConfiguredCrf());

  try {
    fs.mkdirSync(path.dirname(safeOut), { recursive: true });
  } catch {
    return { ok: false, errorCode: 'mkdir_failed', error: 'Could not create temp clip directory.', retryable: true };
  }

  const args: string[] = [
    '-y',
    '-hide_banner',
    '-loglevel', 'error',
    '-ss', startSec.toFixed(2),
    '-i', safeSource,
    '-t', clipDuration.toFixed(2),
    '-map', '0:v:0',
  ];

  if (hasAudio) {
    args.push('-map', '0:a:0?');
  }

  if (mode === 'copy') {
    args.push('-c', 'copy');
  } else {
    args.push(
      '-threads', '1',
      '-vf', buildVideoFilter(aspect),
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', crf,
      '-pix_fmt', 'yuv420p',
      '-x264-params', 'rc-lookahead=10:ref=1:threads=1'
    );
    if (hasAudio) {
      args.push('-c:a', 'aac', '-b:a', '96k', '-ar', '44100', '-ac', '2', '-af', 'aresample=async=1');
    } else {
      args.push('-an');
    }
  }

  args.push('-movflags', '+faststart', '-fs', String(maxBytes), safeOut);

  activeProcesses += 1;
  try {
    const runResult = await new Promise<{ code: number | null; timedOut: boolean; aborted: boolean; stderr: string }>((resolve) => {
      let stderr = '';
      let timedOut = false;
      let aborted = false;

      const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'], shell: false });

      const onAbort = () => {
        aborted = true;
        killProcessSafely(proc);
      };
      if (req.signal) {
        if (req.signal.aborted) {
          onAbort();
        } else {
          req.signal.addEventListener('abort', onAbort, { once: true });
        }
      }

      const timer = setTimeout(() => {
        timedOut = true;
        killProcessSafely(proc);
      }, timeoutMs);

      proc.stderr.on('data', (buf: Buffer) => {
        if (stderr.length < 1000) stderr += buf.toString('utf8');
      });

      proc.once('error', (err) => {
        clearTimeout(timer);
        if (req.signal) req.signal.removeEventListener('abort', onAbort);
        resolve({ code: -1, timedOut: false, aborted: false, stderr: String(err?.message || 'spawn error') });
      });

      proc.once('close', (code) => {
        clearTimeout(timer);
        if (req.signal) req.signal.removeEventListener('abort', onAbort);
        resolve({ code, timedOut, aborted, stderr: stderr.trim().slice(0, 240) });
      });
    });

    if (runResult.aborted) {
      try { if (fs.existsSync(safeOut)) fs.unlinkSync(safeOut); } catch {}
      return { ok: false, errorCode: 'cancelled', error: 'Clip job was cancelled.', retryable: false };
    }
    if (runResult.timedOut) {
      try { if (fs.existsSync(safeOut)) fs.unlinkSync(safeOut); } catch {}
      return { ok: false, errorCode: 'ffmpeg_timeout', error: `FFmpeg timed out after ${timeoutMs}ms.`, retryable: true };
    }
    if (runResult.code !== 0) {
      try { if (fs.existsSync(safeOut)) fs.unlinkSync(safeOut); } catch {}
      return {
        ok: false,
        errorCode: 'ffmpeg_failed',
        error: runResult.stderr || `FFmpeg exited with code ${runResult.code}.`,
        retryable: false,
      };
    }

    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(safeOut);
    } catch {
      return { ok: false, errorCode: 'output_missing', error: 'FFmpeg completed but output file is missing.', retryable: true };
    }
    if (stat.size <= 0) {
      try { fs.unlinkSync(safeOut); } catch {}
      return { ok: false, errorCode: 'zero_byte_output', error: 'FFmpeg produced an empty output file.', retryable: false };
    }

    // Validate final MP4 duration & readability if ffprobe exists
    let outDuration = clipDuration;
    if (tools.ffprobe) {
      const outProbe = await probeMediaSource(safeOut, 8000);
      if (!outProbe.ok || !outProbe.hasVideo) {
        try { fs.unlinkSync(safeOut); } catch {}
        return { ok: false, errorCode: 'invalid_output_file', error: 'Generated MP4 failed playback verification.', retryable: false };
      }
      if (outProbe.durationSec > 0) outDuration = outProbe.durationSec;
    }

    return {
      ok: true,
      outputPath: safeOut,
      bytes: stat.size,
      durationSec: Math.round(outDuration * 100) / 100,
      hasAudio,
      retryable: false,
    };
  } finally {
    activeProcesses = Math.max(0, activeProcesses - 1);
  }
}

/** Removes expired temporary clip files older than retentionHours (strictly inside CLIPS_TEMP_ROOT). */
export function sweepExpiredTempClips(retentionHours = getTempRetentionHours()): number {
  const root = path.resolve(CLIPS_TEMP_ROOT);
  if (!fs.existsSync(root)) return 0;
  const cutoffMs = Date.now() - Math.max(1, retentionHours) * 60 * 60 * 1000;
  let removed = 0;

  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const full = path.resolve(dir, ent.name);
      if (!full.startsWith(root + path.sep)) continue;
      if (ent.isSymbolicLink()) continue;
      if (ent.isDirectory()) {
        walk(full);
        try {
          if (fs.readdirSync(full).length === 0) fs.rmdirSync(full);
        } catch {}
      } else if (ent.isFile()) {
        try {
          const st = fs.statSync(full);
          if (st.mtimeMs < cutoffMs) {
            fs.unlinkSync(full);
            removed += 1;
          }
        } catch {}
      }
    }
  };

  walk(root);
  return removed;
}
