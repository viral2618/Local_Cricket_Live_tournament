import crypto from 'crypto';
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';

interface RelayTarget {
  rtmpServerUrl: string;
  streamKey: string;
  broadcastId: string;
  streamId: string;
  matchId?: string;
  matchStreamId?: string | null;
  watchUrl?: string;
  ownerUserId?: string;
  createdAt: number;
}

interface ActiveRelay {
  relayId: string;
  socketId: string;
  proc: ChildProcessWithoutNullStreams;
  startedAt: number;
  bytesIn: number;
  closed: boolean;
  lastError: string;
  mode: 'copy' | 'transcode-480p' | 'transcode-720p';
}

const TARGET_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_CONCURRENT_RELAYS = 4;
const MAX_CHUNK_BYTES = 4 * 1024 * 1024;
const MAX_STDIN_BACKLOG_BYTES = 2 * 1024 * 1024; // Drop old chunks rather than piling lag/RAM on Render
const YT_RTMP_RE = /^rtmps?:\/\/[a-z0-9.-]*youtube\.com(:\d+)?\/live2\/?$/i;
const STREAM_KEY_RE = /^[A-Za-z0-9_-]{8,120}$/;

const relayTargets = new Map<string, RelayTarget>();
const activeRelays = new Map<string, ActiveRelay>(); // socketId -> ActiveRelay

let ffmpegCached: { available: boolean; checkedAt: number } | null = null;

function pruneExpiredTargets() {
  const now = Date.now();
  for (const [id, target] of relayTargets.entries()) {
    if (now - target.createdAt > TARGET_TTL_MS) {
      relayTargets.delete(id);
    }
  }
}

export async function isFfmpegAvailable(): Promise<boolean> {
  if (ffmpegCached && Date.now() - ffmpegCached.checkedAt < 5 * 60 * 1000) {
    return ffmpegCached.available;
  }
  const available = await new Promise<boolean>((resolve) => {
    try {
      const p = spawn('ffmpeg', ['-version'], { stdio: 'ignore', shell: false });
      const timer = setTimeout(() => {
        try { p.kill('SIGKILL'); } catch {}
        resolve(false);
      }, 4000);
      p.once('error', () => {
        clearTimeout(timer);
        resolve(false);
      });
      p.once('close', (code) => {
        clearTimeout(timer);
        resolve(code === 0);
      });
    } catch {
      resolve(false);
    }
  });
  ffmpegCached = { available, checkedAt: Date.now() };
  return available;
}

export function registerRelayTarget(input: {
  rtmpServerUrl: string;
  streamKey: string;
  broadcastId: string;
  streamId: string;
  matchId?: string;
  matchStreamId?: string | null;
  watchUrl?: string;
  ownerUserId?: string;
}): string | null {
  pruneExpiredTargets();
  const rtmpServerUrl = String(input.rtmpServerUrl || '').trim().replace(/\/+$/, '');
  const streamKey = String(input.streamKey || '').trim();
  if (!YT_RTMP_RE.test(rtmpServerUrl) || !STREAM_KEY_RE.test(streamKey)) {
    return null;
  }
  const relayId = crypto.randomBytes(24).toString('hex');
  relayTargets.set(relayId, {
    rtmpServerUrl,
    streamKey,
    broadcastId: String(input.broadcastId || ''),
    streamId: String(input.streamId || ''),
    matchId: input.matchId ? String(input.matchId) : undefined,
    matchStreamId: input.matchStreamId ?? null,
    watchUrl: input.watchUrl ? String(input.watchUrl) : undefined,
    ownerUserId: input.ownerUserId ? String(input.ownerUserId) : undefined,
    createdAt: Date.now(),
  });
  return relayId;
}

export function getRelayTarget(relayId: string): RelayTarget | null {
  pruneExpiredTargets();
  if (!relayId || typeof relayId !== 'string') return null;
  return relayTargets.get(relayId) || null;
}

export function getActiveRelayForSocket(socketId: string): ActiveRelay | null {
  return activeRelays.get(socketId) || null;
}

export function getRelayContextForSocket(socketId: string): RelayTarget | null {
  const active = activeRelays.get(socketId);
  if (!active) return null;
  return getRelayTarget(active.relayId);
}

export interface StartRelayResult {
  ok: boolean;
  mode?: 'copy' | 'transcode-480p' | 'transcode-720p';
  error?: string;
}

export async function startRelayForSocket(params: {
  socketId: string;
  relayId: string;
  ownerUserId?: string;
  hasAudio?: boolean;
  isH264?: boolean;
  quality?: '480p' | '720p';
  onStatus?: (status: {
    state: 'live' | 'error' | 'stopped';
    bytesIn: number;
    elapsedSec: number;
    mode?: string;
    message?: string;
  }) => void;
}): Promise<StartRelayResult> {
  const {
    socketId,
    relayId,
    ownerUserId,
    hasAudio = true,
    isH264 = false,
    quality = '480p',
    onStatus,
  } = params;

  const target = getRelayTarget(relayId);
  if (!target) {
    return { ok: false, error: 'Stream session expired. Click Go Live on YouTube again to refresh.' };
  }

  if (target.ownerUserId && (!ownerUserId || target.ownerUserId !== ownerUserId)) {
    return { ok: false, error: 'Forbidden: relay session belongs to a different admin account.' };
  }

  if (!YT_RTMP_RE.test(target.rtmpServerUrl) || !STREAM_KEY_RE.test(target.streamKey)) {
    return { ok: false, error: 'Invalid YouTube RTMP destination.' };
  }

  const hasFfmpeg = await isFfmpegAvailable();
  if (!hasFfmpeg) {
    return {
      ok: false,
      error: 'Server video relay (FFmpeg) is not installed on this API host yet. Use PRISM Live Studio or the free YouTube mobile app (no time limit).',
    };
  }

  stopRelayForSocket(socketId);

  for (const [otherSid, active] of activeRelays.entries()) {
    if (active.relayId === relayId) {
      stopRelayForSocket(otherSid);
    }
  }

  if (activeRelays.size >= MAX_CONCURRENT_RELAYS) {
    return { ok: false, error: 'Server relay capacity is full right now. Try again shortly.' };
  }

  const safeQuality: '480p' | '720p' = quality === '720p' ? '720p' : '480p';
  // Passthrough H.264 directly when browser encodes H.264 (iOS Safari MP4 / Chrome H264 WebM).
  // Uses ~2% CPU on Render instead of 100% CPU software transcoding!
  const mode: ActiveRelay['mode'] = isH264
    ? 'copy'
    : safeQuality === '720p'
      ? 'transcode-720p'
      : 'transcode-480p';

  const rtmpUrl = `${target.rtmpServerUrl}/${target.streamKey}`;
  const args: string[] = [
    '-hide_banner',
    '-loglevel', 'error',
    '-fflags', '+genpts+nobuffer+discardcorrupt',
    '-flags', 'low_delay',
    '-analyzeduration', '1500000',
    '-probesize', '1500000',
    '-thread_queue_size', '64',
    '-i', 'pipe:0',
  ];

  if (!hasAudio) {
    args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
  }

  args.push('-map', '0:v:0', '-map', hasAudio ? '0:a:0?' : '1:a:0');

  if (mode === 'copy') {
    // Ultra-lightweight Render mode: zero video re-encoding!
    args.push('-c:v', 'copy');
  } else {
    // Low-CPU Render fallback for VP8/VP9 browsers: single/bounded thread + ultrafast + 24fps
    const scale = safeQuality === '720p' ? 'scale=-2:720' : 'scale=-2:480';
    const bv = safeQuality === '720p' ? '1500k' : '950k';
    const maxrate = safeQuality === '720p' ? '1700k' : '1100k';
    const bufsize = safeQuality === '720p' ? '3000k' : '2000k';
    args.push(
      '-vf', scale,
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-tune', 'zerolatency',
      '-threads', '2',
      '-pix_fmt', 'yuv420p',
      '-r', '24',
      '-g', '48',
      '-keyint_min', '48',
      '-sc_threshold', '0',
      '-b:v', bv,
      '-maxrate', maxrate,
      '-bufsize', bufsize,
    );
  }

  args.push(
    '-c:a', 'aac',
    '-b:a', '96k',
    '-ar', '44100',
    '-ac', '2',
  );

  if (!hasAudio) {
    args.push('-shortest');
  }

  args.push('-flvflags', 'no_duration_filesize', '-f', 'flv', rtmpUrl);

  let proc: ChildProcessWithoutNullStreams;
  try {
    proc = spawn('ffmpeg', args, { stdio: ['pipe', 'pipe', 'pipe'], shell: false });
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to start FFmpeg relay.' };
  }

  const entry: ActiveRelay = {
    relayId,
    socketId,
    proc,
    startedAt: Date.now(),
    bytesIn: 0,
    closed: false,
    lastError: '',
    mode,
  };
  activeRelays.set(socketId, entry);

  proc.stdin.on('error', () => {});

  proc.stderr.on('data', (buf: Buffer) => {
    const line = buf.toString('utf8').trim();
    if (!line) return;
    const safeLine = target.streamKey ? line.split(target.streamKey).join('***') : line;
    entry.lastError = safeLine.slice(-240);
  });

  proc.once('error', (err) => {
    if (entry.closed) return;
    entry.closed = true;
    activeRelays.delete(socketId);
    onStatus?.({
      state: 'error',
      bytesIn: entry.bytesIn,
      elapsedSec: Math.floor((Date.now() - entry.startedAt) / 1000),
      mode: entry.mode,
      message: err?.message || 'Relay process failed.',
    });
  });

  proc.once('close', (code) => {
    const wasManual = entry.closed;
    entry.closed = true;
    if (activeRelays.get(socketId) === entry) {
      activeRelays.delete(socketId);
    }
    if (!wasManual) {
      onStatus?.({
        state: code === 0 ? 'stopped' : 'error',
        bytesIn: entry.bytesIn,
        elapsedSec: Math.floor((Date.now() - entry.startedAt) / 1000),
        mode: entry.mode,
        message: code === 0
          ? 'Stream ended cleanly.'
          : entry.lastError || `Relay exited with code ${code}.`,
      });
    }
  });

  onStatus?.({ state: 'live', bytesIn: 0, elapsedSec: 0, mode });
  return { ok: true, mode };
}

export function writeRelayChunk(socketId: string, chunk: ArrayBuffer | Buffer | Uint8Array): boolean {
  const entry = activeRelays.get(socketId);
  if (!entry || entry.closed || !entry.proc.stdin.writable) return false;
  // Backpressure guard: prevent RAM spikes and growing lag on Render free/starter instances
  if (entry.proc.stdin.writableLength > MAX_STDIN_BACKLOG_BYTES) {
    return false;
  }
  const buf = Buffer.isBuffer(chunk)
    ? chunk
    : chunk instanceof Uint8Array
      ? Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
      : Buffer.from(chunk);
  if (buf.length === 0 || buf.length > MAX_CHUNK_BYTES) return false;
  entry.bytesIn += buf.length;
  try {
    entry.proc.stdin.write(buf);
    return true;
  } catch {
    return false;
  }
}

export function stopRelayForSocket(socketId: string): boolean {
  const entry = activeRelays.get(socketId);
  if (!entry) return false;
  entry.closed = true;
  activeRelays.delete(socketId);
  try { entry.proc.stdin.end(); } catch {}
  setTimeout(() => {
    try {
      if (!entry.proc.killed) entry.proc.kill('SIGTERM');
    } catch {}
  }, 500);
  setTimeout(() => {
    try {
      if (!entry.proc.killed) entry.proc.kill('SIGKILL');
    } catch {}
  }, 2000);
  return true;
}
