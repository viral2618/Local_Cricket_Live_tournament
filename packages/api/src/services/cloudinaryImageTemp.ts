import crypto from 'crypto';
import sharp from 'sharp';
import { v2 as cloudinary } from 'cloudinary';
import { getRedis } from '../notifications/redis';

export type ImageTempCategory =
  | 'advertisements'
  | 'team-logos'
  | 'players'
  | 'profiles'
  | 'settings';

export const IMAGE_TEMP_CATEGORIES: readonly ImageTempCategory[] = [
  'advertisements',
  'team-logos',
  'players',
  'profiles',
  'settings',
];

export const DEFAULT_TEMP_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const CLEANUP_LOCK_KEY = 'gc:cron:cloudinary-temp-images:lock';
const TRASH_PREFIX_RE = /^trash-(\d{13})-/;

const CATEGORY_SET = new Set<string>(IMAGE_TEMP_CATEGORIES);

const SAFE_SEGMENT_RE = /^[A-Za-z0-9_-]{1,120}$/;

function ensureCloudinaryConfigured(): boolean {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) return false;
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
  });
  return true;
}

export function isCloudinaryImageConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim(),
  );
}

export function getTempFolder(category: ImageTempCategory): string {
  return `cricket-live/${category}/temp`;
}

export function getPermanentFolder(category: ImageTempCategory): string {
  return `cricket-live/${category}`;
}

export function getAllTempFolders(): string[] {
  return IMAGE_TEMP_CATEGORIES.map((c) => getTempFolder(c));
}

export function isTempImagePublicId(
  publicId: unknown,
  category?: ImageTempCategory,
): publicId is string {
  if (typeof publicId !== 'string') return false;
  const trimmed = publicId.trim();
  const parts = trimmed.split('/');
  if (parts.length !== 4) return false;
  const [root, cat, sub, leaf] = parts;
  if (root !== 'cricket-live' || sub !== 'temp') return false;
  if (!CATEGORY_SET.has(cat)) return false;
  if (category && cat !== category) return false;
  return SAFE_SEGMENT_RE.test(leaf);
}

export function isPermanentImagePublicId(
  publicId: unknown,
  category: ImageTempCategory,
): publicId is string {
  if (typeof publicId !== 'string') return false;
  const trimmed = publicId.trim();
  const parts = trimmed.split('/');
  if (parts.length !== 3) return false;
  const [root, cat, leaf] = parts;
  if (root !== 'cricket-live' || cat !== category) return false;
  if (leaf === 'temp') return false;
  return SAFE_SEGMENT_RE.test(leaf);
}

/**
 * Safely extract a GullyCast Cloudinary public_id from a https://res.cloudinary.com URL.
 * Returns null for non-Cloudinary or external URLs.
 */
export function extractCloudinaryPublicIdFromUrl(
  url: unknown,
  category?: ImageTempCategory,
): string | null {
  if (typeof url !== 'string' || !url.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'res.cloudinary.com') {
    return null;
  }
  const idx = parsed.pathname.indexOf('/cricket-live/');
  if (idx === -1) return null;
  const after: string = parsed.pathname.slice(idx + 1).replace(/\.[a-zA-Z0-9]{2,5}$/, '');
  const parts = after.split('/');
  if (parts.length === 4 && parts[0] === 'cricket-live' && parts[2] === 'temp' && CATEGORY_SET.has(parts[1]) && SAFE_SEGMENT_RE.test(parts[3])) {
    if (!category || parts[1] === category) return after;
  }
  if (parts.length === 3 && parts[0] === 'cricket-live' && CATEGORY_SET.has(parts[1]) && parts[2] !== 'temp' && SAFE_SEGMENT_RE.test(parts[2])) {
    if (!category || parts[1] === category) return after;
  }
  return null;
}

/**
 * Returns the effective timestamp (ms) used to decide when a temp image expires.
 * For assets moved to temp via moveImageToTemp(), we encode the trash timestamp
 * in the public_id (`trash-<ms>-...`) so old permanent assets still get a true
 * 24-hour grace period before deletion.
 */
export function getTempAssetEffectiveTimeMs(publicId: string, createdAt?: string): number {
  const leaf = publicId.split('/').pop() || '';
  const match = leaf.match(TRASH_PREFIX_RE);
  if (match) {
    const ts = Number(match[1]);
    if (Number.isFinite(ts) && ts > 0) return ts;
  }
  if (createdAt) {
    const parsed = Date.parse(createdAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
}

export function isTempAssetExpired(
  publicId: string,
  createdAt: string | undefined,
  nowMs: number = Date.now(),
  maxAgeMs: number = DEFAULT_TEMP_MAX_AGE_MS,
): boolean {
  const effectiveMs = getTempAssetEffectiveTimeMs(publicId, createdAt);
  return nowMs - effectiveMs >= maxAgeMs;
}

export interface StageImageOptions {
  width?: number;
  height?: number;
  fit?: 'cover' | 'contain' | 'inside';
  position?: string;
  background?: { r: number; g: number; b: number; alpha: number };
  withoutEnlargement?: boolean;
  quality?: number;
  rotate?: boolean;
  publicIdLeaf?: string;
}

export async function stageImageToTemp(
  buffer: Buffer,
  category: ImageTempCategory,
  opts: StageImageOptions = {},
): Promise<{ url: string; public_id: string; bytes: number }> {
  if (!ensureCloudinaryConfigured()) {
    throw new Error('Cloudinary is not configured on the server');
  }

  let pipeline = sharp(buffer);
  if (opts.rotate) pipeline = pipeline.rotate();

  if (opts.width || opts.height) {
    pipeline = pipeline.resize({
      width: opts.width,
      height: opts.height,
      fit: opts.fit || 'inside',
      position: opts.position,
      background: opts.background,
      withoutEnlargement: opts.withoutEnlargement,
    });
  }

  const webpBuffer = await pipeline.webp({ quality: opts.quality ?? 80 }).toBuffer();
  const safeLeaf =
    opts.publicIdLeaf && SAFE_SEGMENT_RE.test(opts.publicIdLeaf)
      ? opts.publicIdLeaf
      : `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;

  const uploaded = await new Promise<{ url: string; public_id: string }>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: getTempFolder(category),
        public_id: safeLeaf,
        resource_type: 'image',
        format: 'webp',
        overwrite: true,
      },
      (err, result) => {
        if (err || !result?.secure_url) {
          return reject(err || new Error('Temp image upload failed'));
        }
        resolve({ url: result.secure_url, public_id: result.public_id });
      },
    );
    stream.end(webpBuffer);
  });

  return { ...uploaded, bytes: webpBuffer.length };
}

/**
 * Promotes a strictly validated temp asset into its permanent Cloudinary folder.
 * Only called when the user explicitly clicks Save / Upload / Confirm.
 */
export async function promoteTempImage(
  tempPublicId: string,
  category: ImageTempCategory,
  targetLeaf?: string,
): Promise<{ url: string; public_id: string }> {
  const trimmed = String(tempPublicId || '').trim();
  if (!isTempImagePublicId(trimmed, category)) {
    throw new Error(`Invalid temporary ${category} image reference`);
  }
  if (!ensureCloudinaryConfigured()) {
    throw new Error('Cloudinary is not configured on the server');
  }
  const sourceLeaf = trimmed.split('/').pop()!;
  const safeTarget =
    targetLeaf && SAFE_SEGMENT_RE.test(targetLeaf) ? targetLeaf : sourceLeaf;
  const destPublicId = `${getPermanentFolder(category)}/${safeTarget}`;

  const moved = await cloudinary.uploader.rename(trimmed, destPublicId, {
    resource_type: 'image',
    overwrite: true,
    invalidate: true,
  });

  return { url: moved.secure_url, public_id: moved.public_id };
}

/**
 * Moves a replaced or deleted permanent image into `<category>/temp/trash-<ms>-<id>`
 * so it stays recoverable for 24 hours before the scheduled cleanup deletes it.
 * Never throws on cleanup failure so user saves/deletes stay resilient.
 */
export async function moveImageToTemp(
  existingPublicId: string | null | undefined,
  category: ImageTempCategory,
): Promise<{ moved: boolean; tempPublicId?: string; skippedReason?: string }> {
  const trimmed = String(existingPublicId || '').trim();
  if (!trimmed) return { moved: false, skippedReason: 'empty' };
  if (isTempImagePublicId(trimmed, category)) {
    return { moved: false, tempPublicId: trimmed, skippedReason: 'already_temp' };
  }
  if (!isPermanentImagePublicId(trimmed, category)) {
    return { moved: false, skippedReason: 'invalid_prefix' };
  }
  if (!ensureCloudinaryConfigured()) {
    return { moved: false, skippedReason: 'cloudinary_unconfigured' };
  }

  const shortRand = crypto.randomBytes(4).toString('hex');
  const destTempId = `${getTempFolder(category)}/trash-${Date.now()}-${shortRand}`;
  try {
    const moved = await cloudinary.uploader.rename(trimmed, destTempId, {
      resource_type: 'image',
      overwrite: true,
      invalidate: true,
    });
    return { moved: true, tempPublicId: moved.public_id };
  } catch (err: any) {
    const msg = String(err?.message || err || '');
    if (/not found/i.test(msg)) {
      return { moved: false, skippedReason: 'not_found' };
    }
    console.warn(`[TempImage] Failed to move ${trimmed} to temp: ${msg}`);
    return { moved: false, skippedReason: 'rename_failed' };
  }
}

/**
 * Best-effort immediate delete for a strictly validated unsaved temp asset
 * (e.g., when a user clears or swaps a staged preview before saving).
 */
export async function discardTempImage(
  tempPublicId: string | null | undefined,
  category?: ImageTempCategory,
): Promise<{ deleted: boolean; skippedReason?: string }> {
  const trimmed = String(tempPublicId || '').trim();
  if (!isTempImagePublicId(trimmed, category)) {
    return { deleted: false, skippedReason: 'invalid_temp_id' };
  }
  if (!ensureCloudinaryConfigured()) {
    return { deleted: false, skippedReason: 'cloudinary_unconfigured' };
  }
  try {
    const res = await cloudinary.uploader.destroy(trimmed, {
      resource_type: 'image',
      invalidate: true,
    });
    return { deleted: res?.result === 'ok' };
  } catch (err: any) {
    console.warn(`[TempImage] Failed to discard ${trimmed}: ${err?.message || err}`);
    return { deleted: false, skippedReason: 'destroy_failed' };
  }
}

export interface TempCleanupResult {
  skipped: boolean;
  reason?: string;
  scanned: number;
  deleted: number;
  skippedRecent: number;
  byFolder: Record<string, { scanned: number; deleted: number; skippedRecent: number }>;
  errors: string[];
}

const MAX_PAGES_PER_FOLDER = 20;
const DELETE_BATCH_SIZE = 100;

/**
 * Scans all GullyCast temp image folders with cursor pagination and deletes
 * ONLY images older than `maxAgeMs` (default: 24 hours).
 * Uses a Redis NX lock when available so multiple server instances do not
 * duplicate Cloudinary Admin API calls.
 */
export async function cleanExpiredTempImages(options: {
  maxAgeMs?: number;
  nowMs?: number;
  useLock?: boolean;
  lockTtlSec?: number;
} = {}): Promise<TempCleanupResult> {
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_TEMP_MAX_AGE_MS;
  const nowMs = options.nowMs ?? Date.now();
  const useLock = options.useLock !== false;
  const lockTtlSec = options.lockTtlSec ?? 300;

  const empty: TempCleanupResult = {
    skipped: false,
    scanned: 0,
    deleted: 0,
    skippedRecent: 0,
    byFolder: {},
    errors: [],
  };

  if (!ensureCloudinaryConfigured()) {
    return { ...empty, skipped: true, reason: 'cloudinary_unconfigured' };
  }

  let acquiredLock = false;
  if (useLock) {
    try {
      const redis = getRedis();
      const res = await redis.set(CLEANUP_LOCK_KEY, String(nowMs), 'EX', lockTtlSec, 'NX');
      if (res !== 'OK') {
        return { ...empty, skipped: true, reason: 'locked_by_another_instance' };
      }
      acquiredLock = true;
    } catch {
      // Redis unavailable — proceed locally without failing cleanup
    }
  }

  try {
    for (const folder of getAllTempFolders()) {
      const stats = { scanned: 0, deleted: 0, skippedRecent: 0 };
      const prefix = `${folder}/`;
      const expiredIds: string[] = [];

      try {
        let nextCursor: string | undefined;
        for (let page = 0; page < MAX_PAGES_PER_FOLDER; page++) {
          const params: Record<string, unknown> = {
            type: 'upload',
            resource_type: 'image',
            prefix,
            max_results: 500,
          };
          if (nextCursor) params.next_cursor = nextCursor;

          const result: any = await cloudinary.api.resources(params);
          const resources: Array<{ public_id?: string; created_at?: string }> =
            Array.isArray(result?.resources) ? result.resources : [];

          for (const item of resources) {
            const pubId = String(item?.public_id || '');
            if (!pubId || !pubId.startsWith(prefix)) continue;
            stats.scanned += 1;
            if (isTempAssetExpired(pubId, item?.created_at, nowMs, maxAgeMs)) {
              expiredIds.push(pubId);
            } else {
              stats.skippedRecent += 1;
            }
          }

          nextCursor = typeof result?.next_cursor === 'string' && result.next_cursor
            ? result.next_cursor
            : undefined;
          if (!nextCursor || resources.length === 0) break;
        }

        for (let i = 0; i < expiredIds.length; i += DELETE_BATCH_SIZE) {
          const batch = expiredIds.slice(i, i + DELETE_BATCH_SIZE);
          await cloudinary.api.delete_resources(batch, {
            resource_type: 'image',
            invalidate: true,
          });
          stats.deleted += batch.length;
        }
      } catch (err: any) {
        const msg = String(err?.message || err || 'unknown error');
        empty.errors.push(`${folder}: ${msg}`);
        console.error(`[TempImage] Cleanup failed for ${folder}:`, msg);
      }

      empty.byFolder[folder] = stats;
      empty.scanned += stats.scanned;
      empty.deleted += stats.deleted;
      empty.skippedRecent += stats.skippedRecent;
    }

    if (empty.deleted > 0 || empty.errors.length > 0) {
      console.log(
        `[TempImage] Cleanup complete: deleted=${empty.deleted}, skippedRecent=${empty.skippedRecent}, scanned=${empty.scanned}, errors=${empty.errors.length}`,
      );
    }
    return empty;
  } finally {
    if (acquiredLock) {
      try {
        await getRedis().del(CLEANUP_LOCK_KEY);
      } catch {
        // Lock will auto-expire via TTL
      }
    }
  }
}
