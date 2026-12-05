import { getRedis } from '../notifications/redis';

const EPOCH_PREFIX = 'stream:epoch:';
const EPOCH_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

const hashUrl = (url: string): string => {
  let h = 0;
  for (let i = 0; i < url.length; i++) h = (h * 31 + url.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36) + String(url.length);
};

// Stream epoch = absolute Date.now() when this YT feed FIRST started being marked.
// One continuous gully feed often runs several matches back-to-back; the epoch
// belongs to the stream, never to a match, so highlight timestamps stay absolute
// and match N+1 clips continue right where match N ended.
export async function setStreamEpoch(url: string, epochMs: number): Promise<void> {
  const redis = getRedis();
  if (!redis || !url) return;
  try {
    await redis.set(`${EPOCH_PREFIX}${hashUrl(url)}`, String(epochMs), 'EX', EPOCH_TTL_SECONDS);
  } catch {
    // best-effort — fallback is client-side seconds
  }
}

export async function getStreamEpoch(url: string): Promise<number | null> {
  const redis = getRedis();
  if (!redis || !url) return null;
  try {
    const v = await redis.get(`${EPOCH_PREFIX}${hashUrl(url)}`);
    return v ? Number(v) : null;
  } catch {
    return null;
  }
}

export async function clearStreamEpoch(url: string): Promise<void> {
  const redis = getRedis();
  if (!redis || !url) return;
  try {
    await redis.del(`${EPOCH_PREFIX}${hashUrl(url)}`);
  } catch {}
}

export function isYouTubeUrl(url: string): boolean {
  return /(?:youtube\.com|youtu\.be)\//i.test(url || '');
}
