import crypto from 'crypto';
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';

interface RelayTarget {
  rtmpServerUrl: string;
  streamKey: string;
  broadcastId: string;
  streamId: string;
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
}

const TARGET_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_CONCURRENT_RELAYS = 6;
const MAX_CHUNK_BYTES = 4 * 1024 * 1024;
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

export interface StartRelayResult {
  ok: boolean;
  error?: string;
}

export async function startRelayForSocket(params: {
  socketId: string;
  relayId: string;
  hasAudio?: boolean;
  width?: number;
  height?: number;
  onStatus?: (status: { state: 'live' | 'error' | 'stopped'; bytesIn: number; elapsedSec: number; message?: string }) => void;
}): Promise<StartRelayResult> {
  const { socketId, relayId, hasAudio = true, onStatus } = params;

  const target = getRelayTarget(relayId);
  if (!target) {
    return { ok: false, error: 'Stream session expired. Click Go Live on YouTube again to refresh.' };
  }

  // Validate again right before spawning
  if (!YT_RTMP_RE.test(target.rtmpServerUrl) || !STREAM_KEY_RE.test(target.streamKey)) {
    return { ok: false, error: 'Invalid YouTube RTMP destination.' };
  }

  const hasFfmpeg = await isFfmpegAvailable();
  if (!hasFfmpeg) {
    return {
      ok: false,
      error: 'Server video relay (FFmpeg) is not installed on this API host yet. Use the free YouTube mobile app or PRISM Live Studio to go live with no time limit.',
    };
  }

  // Stop any existing relay on this same socket first
  stopRelayForSocket(socketId);

  // Prevent duplicate active relays pushing into the same stream key
  for (const [otherSid, active] of activeRelays.entries()) {
    if (active.relayId === relayId) {
      stopRelayForSocket(otherSid);
    }
  }

  if (activeRelays.size >= MAX_CONCURRENT_RELAYS) {
    return { ok: false, error: 'Server relay capacity is full right now. Try again shortly.' };
  }

  const rtmpUrl = `${target.rtmpServerUrl}/${target.streamKey}`;
  const args: string[] = [
    '-hide_banner',
    '-loglevel', 'warning',
    '-fflags', '+genpts+nobuffer',
    '-analyzeduration', '2000000',
    '-probesize', '2000000',
    '-i', 'pipe:0',
  ];

  if (!hasAudio) {
    // YouTube Live rejects RTMP streams without an audio track
    args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
  }

  args.push(
    '-map', '0:v:0',
    '-map', hasAudio ? '0:a:0?' : '1:a:0',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-tune', 'zerolatency',
    '-pix_fmt', 'yuv420p',
    '-r', '30',
    '-g', '60',
    '-keyint_min', '60',
    '-sc_threshold', '0',
    '-b:v', '2200k',
    '-maxrate', '2500k',
    '-bufsize', '5000k',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-ar', '44100',
    '-ac', '2',
  );

  if (!hasAudio) {
    args.push('-shortest');
  }

  args.push('-f', 'flv', rtmpUrl);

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
  };
  activeRelays.set(socketId, entry);

  // Swallow EPIPE on stdin if ffmpeg exits early
  proc.stdin.on('error', () => {});

  proc.stderr.on('data', (buf: Buffer) => {
    const line = buf.toString('utf8').trim();
    if (!line) return;
    // Strip stream key from any log/error message before sending to client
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
        message: code === 0
          ? 'Stream ended cleanly.'
          : entry.lastError || `Relay exited with code ${code}.`,
      });
    }
  });

  onStatus?.({ state: 'live', bytesIn: 0, elapsedSec: 0 });
  return { ok: true };
}

export function writeRelayChunk(socketId: string, chunk: ArrayBuffer | Buffer | Uint8Array): boolean {
  const entry = activeRelays.get(socketId);
  if (!entry || entry.closed || !entry.proc.stdin.writable) return false;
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
