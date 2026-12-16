import { getRedis } from '../notifications/redis';

const EPOCH_PREFIX = 'stream:epoch:';
const MANUAL_PREFIX = 'stream:epoch:manual:';
const DELAY_PREFIX = 'stream:sync:delay:';
const EPOCH_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
export const DEFAULT_YT_SYNC_DELAY_SEC = 20;

// In-memory mirrors so YT sync & stream epochs work instantaneously even when
// Redis is unavailable in local/container environments.
const memoryEpochs = new Map<string, number>();
const memoryManual = new Set<string>();
const memoryDelays = new Map<string, number>();

const hashUrl = (url: string): string => {
  let h = 0;
  for (let i = 0; i < url.length; i++) h = (h * 31 + url.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36) + String(url.length);
};

// Stream epoch = absolute Date.now() when this YT feed FIRST started being marked.
// One continuous gully feed often runs several matches back-to-back; the epoch
// belongs to the stream, never to a match, so highlight timestamps stay absolute
// and match N+1 clips continue right where match N ended.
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

export function isYouTubeUrl(url: string): boolean {
  return /(?:youtube\.com|youtu\.be)\//i.test(url || '');
}
