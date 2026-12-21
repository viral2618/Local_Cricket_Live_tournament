import { getRedis } from '../notifications/redis';

const EPOCH_PREFIX = 'stream:epoch:';
const MANUAL_PREFIX = 'stream:epoch:manual:';
const DELAY_PREFIX = 'stream:sync:delay:';
const OFFSET_PREFIX = 'stream:offset:';
const SCORE_TL_PREFIX = 'match:timeline:score:';
const CMT_TL_PREFIX = 'match:timeline:cmt:';
const EPOCH_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
export const DEFAULT_YT_SYNC_DELAY_SEC = 18;

// In-memory mirrors so YT sync & stream epochs work instantaneously even when
// Redis is unavailable in local/container environments.
const memoryEpochs = new Map<string, number>();
const memoryManual = new Set<string>();
const memoryDelays = new Map<string, number>();
const memoryOffsets = new Map<string, number>();
const memoryScoreTimelines = new Map<string, PersistedScoreEvent[]>();
const memoryCmtTimelines = new Map<string, PersistedCommentaryEvent[]>();

export interface PersistedScoreEvent {
  ytSeconds: number;
  scoredAt: number;
  score: any;
  streamUrl?: string;
  ytVideoId?: string;
}

export interface PersistedCommentaryEvent {
  id: string;
  seq: number;
  ytSeconds: number;
  scoredAt: number;
  text: string;
  audioUrl: string;
  apiAudioUrl?: string;
}

export interface StreamCandidate {
  id?: string;
  camera_name?: string | null;
  rtmp_key?: string | null;
  hls_url?: string | null;
  is_active?: boolean | null;
  health_state?: string | null;
  created_at?: string | null;
}

const hashUrl = (url: string): string => {
  let h = 0;
  for (let i = 0; i < url.length; i++) h = (h * 31 + url.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36) + String(url.length);
};

export function isMainCameraName(name?: string | null): boolean {
  const clean = String(name || '').trim().toLowerCase();
  if (!clean) return false;
  return (
    clean === 'main camera' ||
    clean === 'main cam' ||
    clean === 'main' ||
    clean.includes('primary')
  );
}

/**
 * Canonical stream resolver — always prioritizes `Main Camera` (and healthy YT feeds)
 * so score sync, commentary sync, and highlights never jump to a random camera row.
 */
export function pickCanonicalStream<T extends StreamCandidate>(
  rows: T[]
): { stream: T | null; isFallbackCamera: boolean } {
  const active = (rows || []).filter(
    (r) =>
      r &&
      r.is_active !== false &&
      typeof r.hls_url === 'string' &&
      r.hls_url.trim() !== '' &&
      r.hls_url.trim().toLowerCase() !== 'webrtc'
  );
  if (active.length === 0) return { stream: null, isFallbackCamera: false };

  const healthyScore = (r: T) => (r.health_state === 'offline' || r.health_state === 'dead' ? 1 : 0);
  const byAge = (a: T, b: T) => {
    const ha = healthyScore(a);
    const hb = healthyScore(b);
    if (ha !== hb) return ha - hb;
    const ta = a.created_at ? Date.parse(a.created_at) : 0;
    const tb = b.created_at ? Date.parse(b.created_at) : 0;
    return ta - tb;
  };

  // 1. Main Camera / Primary (prefer YouTube, then healthy, then newest segment)
  const mainCams = active.filter((r) => isMainCameraName(r.camera_name));
  if (mainCams.length > 0) {
    const mainYt = mainCams.filter((r) => isYouTubeUrl(String(r.hls_url || '')));
    const pool = mainYt.length > 0 ? mainYt : mainCams;
    // For reconnect segments both labeled Main Camera, prefer the newest healthy segment
    pool.sort((a, b) => {
      const ha = healthyScore(a);
      const hb = healthyScore(b);
      if (ha !== hb) return ha - hb;
      const ta = a.created_at ? Date.parse(a.created_at) : 0;
      const tb = b.created_at ? Date.parse(b.created_at) : 0;
      return tb - ta;
    });
    return { stream: pool[0], isFallbackCamera: false };
  }

  // 2. Fallback: oldest healthy active YouTube stream
  const ytStreams = active.filter((r) => isYouTubeUrl(String(r.hls_url || ''))).sort(byAge);
  if (ytStreams.length > 0) {
    return { stream: ytStreams[0], isFallbackCamera: active.length > 1 };
  }

  // 3. Final fallback: first healthy active stream
  const sorted = [...active].sort(byAge);
  return { stream: sorted[0], isFallbackCamera: active.length > 1 };
}

// Stream epoch = absolute Date.now() when this match/feed clock started.
export async function setStreamEpoch(url: string, epochMs: number, opts?: { manual?: boolean }): Promise<void> {
  if (!url) return;
  const keyHash = hashUrl(url);
  memoryEpochs.set(keyHash, epochMs);
  if (opts?.manual === true) memoryManual.add(keyHash);
  else if (opts?.manual === false) memoryManual.delete(keyHash);

  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.set(`${EPOCH_PREFIX}${keyHash}`, String(epochMs), 'EX', EPOCH_TTL_SECONDS);
    if (opts?.manual === true) {
      await redis.set(`${MANUAL_PREFIX}${keyHash}`, '1', 'EX', EPOCH_TTL_SECONDS);
    } else if (opts?.manual === false) {
      await redis.del(`${MANUAL_PREFIX}${keyHash}`);
    }
  } catch {
    // best-effort — in-memory mirror already updated
  }
}

export async function getStreamEpoch(url: string): Promise<number | null> {
  if (!url) return null;
  const keyHash = hashUrl(url);
  if (memoryEpochs.has(keyHash)) return memoryEpochs.get(keyHash)!;

  const redis = getRedis();
  if (!redis) return null;
  try {
    const v = await redis.get(`${EPOCH_PREFIX}${keyHash}`);
    if (v) {
      const parsed = Number(v);
      if (Number.isFinite(parsed)) {
        memoryEpochs.set(keyHash, parsed);
        return parsed;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function isManualStreamEpoch(url: string): Promise<boolean> {
  if (!url) return false;
  const keyHash = hashUrl(url);
  if (memoryManual.has(keyHash)) return true;

  const redis = getRedis();
  if (!redis) return false;
  try {
    const v = await redis.get(`${MANUAL_PREFIX}${keyHash}`);
    if (v === '1') {
      memoryManual.add(keyHash);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function clearStreamEpoch(url: string): Promise<void> {
  if (!url) return;
  const keyHash = hashUrl(url);
  memoryEpochs.delete(keyHash);
  memoryManual.delete(keyHash);

  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.del(`${EPOCH_PREFIX}${keyHash}`);
    await redis.del(`${MANUAL_PREFIX}${keyHash}`);
  } catch {}
}

export async function setStreamSyncDelay(url: string, delaySec: number): Promise<number> {
  const clamped = Math.max(0, Math.min(60, Math.round(delaySec)));
  if (!url) return clamped;
  const keyHash = hashUrl(url);
  memoryDelays.set(keyHash, clamped);

  const redis = getRedis();
  if (redis) {
    try {
      await redis.set(`${DELAY_PREFIX}${keyHash}`, String(clamped), 'EX', EPOCH_TTL_SECONDS);
    } catch {}
  }
  return clamped;
}

export async function getStreamSyncDelay(url: string): Promise<number> {
  if (!url) return DEFAULT_YT_SYNC_DELAY_SEC;
  const keyHash = hashUrl(url);
  if (memoryDelays.has(keyHash)) return memoryDelays.get(keyHash)!;

  const redis = getRedis();
  if (!redis) return DEFAULT_YT_SYNC_DELAY_SEC;
  try {
    const v = await redis.get(`${DELAY_PREFIX}${keyHash}`);
    if (v !== null) {
      const parsed = Number(v);
      if (Number.isFinite(parsed)) {
        memoryDelays.set(keyHash, parsed);
        return parsed;
      }
    }
  } catch {}
  return DEFAULT_YT_SYNC_DELAY_SEC;
}

// Camera / segment offset relative to the unified match clock (in seconds).
// unifiedMatchSeconds = rawPlayerSeconds + offsetSec
export async function setStreamOffsetSec(url: string, offsetSec: number): Promise<number> {
  const clamped = Math.max(0, Math.min(86400, Math.round(offsetSec)));
  if (!url) return clamped;
  const keyHash = hashUrl(url);
  memoryOffsets.set(keyHash, clamped);

  const redis = getRedis();
  if (redis) {
    try {
      await redis.set(`${OFFSET_PREFIX}${keyHash}`, String(clamped), 'EX', EPOCH_TTL_SECONDS);
    } catch {}
  }
  return clamped;
}

export async function getStreamOffsetSec(url: string): Promise<number> {
  if (!url) return 0;
  const keyHash = hashUrl(url);
  if (memoryOffsets.has(keyHash)) return memoryOffsets.get(keyHash)!;

  const redis = getRedis();
  if (!redis) return 0;
  try {
    const v = await redis.get(`${OFFSET_PREFIX}${keyHash}`);
    if (v !== null) {
      const parsed = Number(v);
      if (Number.isFinite(parsed) && parsed >= 0) {
        memoryOffsets.set(keyHash, parsed);
        return parsed;
      }
    }
  } catch {}
  return 0;
}

// Durable match timelines — survive Render restarts / sleep cycles so delayed viewers
// never fall back to un-delayed live spoiler scores.
export async function saveScoreTimeline(matchId: string, events: PersistedScoreEvent[]): Promise<void> {
  if (!matchId) return;
  const trimmed = events.slice(-400);
  memoryScoreTimelines.set(matchId, trimmed);
  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.set(`${SCORE_TL_PREFIX}${matchId}`, JSON.stringify(trimmed), 'EX', EPOCH_TTL_SECONDS);
  } catch {}
}

export async function loadScoreTimeline(matchId: string): Promise<PersistedScoreEvent[]> {
  if (!matchId) return [];
  const mem = memoryScoreTimelines.get(matchId);
  if (mem && mem.length > 0) return mem;
  const redis = getRedis();
  if (!redis) return mem || [];
  try {
    const raw = await redis.get(`${SCORE_TL_PREFIX}${matchId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        memoryScoreTimelines.set(matchId, parsed);
        return parsed;
      }
    }
  } catch {}
  return mem || [];
}

export async function saveCommentaryTimeline(matchId: string, events: PersistedCommentaryEvent[]): Promise<void> {
  if (!matchId) return;
  const trimmed = events.slice(-200);
  memoryCmtTimelines.set(matchId, trimmed);
  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.set(`${CMT_TL_PREFIX}${matchId}`, JSON.stringify(trimmed), 'EX', EPOCH_TTL_SECONDS);
  } catch {}
}

export async function loadCommentaryTimeline(matchId: string): Promise<PersistedCommentaryEvent[]> {
  if (!matchId) return [];
  const mem = memoryCmtTimelines.get(matchId);
  if (mem && mem.length > 0) return mem;
  const redis = getRedis();
  if (!redis) return mem || [];
  try {
    const raw = await redis.get(`${CMT_TL_PREFIX}${matchId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        memoryCmtTimelines.set(matchId, parsed);
        return parsed;
      }
    }
  } catch {}
  return mem || [];
}

export async function clearMatchTimelines(matchId: string): Promise<void> {
  if (!matchId) return;
  memoryScoreTimelines.delete(matchId);
  memoryCmtTimelines.delete(matchId);
  const redis = getRedis();
  if (!redis) return;
  try {
    await redis.del(`${SCORE_TL_PREFIX}${matchId}`);
    await redis.del(`${CMT_TL_PREFIX}${matchId}`);
  } catch {}
}

export function isYouTubeUrl(url: string): boolean {
  return /(?:youtube\.com|youtu\.be)\//i.test(url || '');
}
