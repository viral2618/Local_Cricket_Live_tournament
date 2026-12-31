// Custom YouTube Live thumbnail uploader (no bundled templates, no auto-poster overlay).
// User uploads a ready image (normalized in RAM to 1280x720 JPEG <2MB) and it uploads in background on Go Live.
import sharp from 'sharp';
import { getRedis } from '../notifications/redis';
import { emitToMatch } from './socketHub';

const YT_THUMB_WIDTH = 1280;
const YT_THUMB_HEIGHT = 720;
const YT_MAX_BYTES = 1_950_000; // YouTube hard cap is 2 MB
const TEMPLATE_REDIS_KEY = 'gc:yt:thumb-template:v1';
const TEMPLATE_MAX_INPUT_BYTES = 6 * 1024 * 1024;
const ALLOWED_TEMPLATE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

let memoryTemplateBuf: Buffer | null = null;

export type ThumbnailUploadStatus = 'queued' | 'applied' | 'skipped' | 'failed';

export interface ThumbnailUploadResult {
  status: ThumbnailUploadStatus;
  message: string;
  usedCustomTemplate?: boolean;
  updatedAt?: string;
}

const jobStatusMap = new Map<string, ThumbnailUploadResult>();
const MAX_STATUS_ENTRIES = 100;

function recordJobStatus(broadcastId: string, result: ThumbnailUploadResult) {
  if (jobStatusMap.size >= MAX_STATUS_ENTRIES) {
    const oldestKey = jobStatusMap.keys().next().value;
    if (oldestKey) jobStatusMap.delete(oldestKey);
  }
  jobStatusMap.set(broadcastId, { ...result, updatedAt: new Date().toISOString() });
}

export function getThumbnailJobStatus(broadcastId: string): ThumbnailUploadResult | null {
  return jobStatusMap.get(broadcastId) || null;
}

// Reusable custom YouTube thumbnail management (stored transiently in RAM + Redis, normalized to 1280x720 JPEG <2MB)
export async function saveCustomTemplateImage(buffer: Buffer, mimeType: string): Promise<{ bytes: number }> {
  if (!ALLOWED_TEMPLATE_MIMES.has(mimeType)) {
    throw new Error('Only PNG, JPG, or WebP thumbnail images are allowed.');
  }
  if (!buffer || buffer.byteLength === 0 || buffer.byteLength > TEMPLATE_MAX_INPUT_BYTES) {
    throw new Error('Thumbnail image must be smaller than 6 MB.');
  }

  let normalized = await sharp(buffer)
    .resize(YT_THUMB_WIDTH, YT_THUMB_HEIGHT, { fit: 'cover', position: 'center' })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();

  if (normalized.byteLength > YT_MAX_BYTES) {
    normalized = await sharp(buffer)
      .resize(YT_THUMB_WIDTH, YT_THUMB_HEIGHT, { fit: 'cover', position: 'center' })
      .jpeg({ quality: 76, mozjpeg: true })
      .toBuffer();
  }
  if (normalized.byteLength > YT_MAX_BYTES) {
    normalized = await sharp(buffer)
      .resize(YT_THUMB_WIDTH, YT_THUMB_HEIGHT, { fit: 'cover', position: 'center' })
      .jpeg({ quality: 62 })
      .toBuffer();
  }

  memoryTemplateBuf = normalized;
  try {
    await getRedis().set(TEMPLATE_REDIS_KEY, normalized.toString('base64'));
  } catch {}
  return { bytes: normalized.byteLength };
}

export async function getCustomTemplateBuffer(): Promise<Buffer | null> {
  if (memoryTemplateBuf && memoryTemplateBuf.byteLength > 0) return memoryTemplateBuf;
  try {
    const b64 = await getRedis().get(TEMPLATE_REDIS_KEY);
    if (b64) {
      const buf = Buffer.from(b64, 'base64');
      if (buf.byteLength > 0) {
        memoryTemplateBuf = buf;
        return buf;
      }
    }
  } catch {}
  return null;
}

export async function hasCustomTemplate(): Promise<boolean> {
  const buf = await getCustomTemplateBuffer();
  return Boolean(buf && buf.byteLength > 0);
}

export async function clearCustomTemplate(): Promise<void> {
  memoryTemplateBuf = null;
  try {
    await getRedis().del(TEMPLATE_REDIS_KEY);
  } catch {}
}

/**
 * Uploads ONLY the user's custom uploaded thumbnail straight to YouTube Data API v3.
 * Never generates bundled template posters and never throws.
 */
export async function uploadCustomYouTubeThumbnail(params: {
  accessToken: string;
  broadcastId: string;
}): Promise<ThumbnailUploadResult> {
  const { accessToken, broadcastId } = params;
  if (!accessToken || !broadcastId) {
    return { status: 'skipped', message: 'Missing broadcast details for thumbnail upload.' };
  }

  const buffer = await getCustomTemplateBuffer();
  if (!buffer || buffer.byteLength === 0) {
    return {
      status: 'skipped',
      usedCustomTemplate: false,
      message: 'No custom thumbnail uploaded — skipped cleanly.',
    };
  }

  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 12000);
  try {
    const uploadUrl = `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(
      broadcastId
    )}&uploadType=media`;

    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'image/jpeg',
        'Content-Length': String(buffer.byteLength),
      },
      body: new Uint8Array(buffer),
      signal: ctrl.signal,
    });

    if (res.ok) {
      return {
        status: 'applied',
        usedCustomTemplate: true,
        message: 'Custom thumbnail uploaded to YouTube.',
      };
    }

    let detail = '';
    try {
      const data: any = await res.json();
      detail = String(data?.error?.message || data?.error?.errors?.[0]?.reason || '');
    } catch {}

    if (/forbidden|not allowed|custom thumbnail|verify|phone/i.test(detail) || res.status === 403) {
      return {
        status: 'failed',
        usedCustomTemplate: true,
        message:
          'YouTube blocked custom thumbnail upload — verify your YouTube channel once with your phone number to unlock custom thumbnails.',
      };
    }

    return {
      status: 'failed',
      usedCustomTemplate: true,
      message: detail
        ? `Thumbnail upload skipped (${detail.slice(0, 90)}).`
        : `Thumbnail upload returned HTTP ${res.status}.`,
    };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    return {
      status: 'failed',
      usedCustomTemplate: true,
      message: isAbort
        ? 'Thumbnail upload timed out — stream is still live and ready.'
        : 'Thumbnail upload skipped — stream is still live and ready.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Schedules custom thumbnail upload as a non-blocking background task so Go Live returns immediately.
 */
export function enqueueYouTubeThumbnailJob(params: {
  accessToken: string;
  broadcastId: string;
  matchId?: string;
}): ThumbnailUploadResult {
  const initial: ThumbnailUploadResult = {
    status: 'queued',
    usedCustomTemplate: true,
    message: 'Uploading custom thumbnail in background…',
    updatedAt: new Date().toISOString(),
  };
  recordJobStatus(params.broadcastId, initial);

  setImmediate(() => {
    void uploadCustomYouTubeThumbnail({
      accessToken: params.accessToken,
      broadcastId: params.broadcastId,
    })
      .then((res) => {
        recordJobStatus(params.broadcastId, res);
        if (params.matchId) {
          emitToMatch(params.matchId, 'youtube:thumbnail:status', {
            matchId: params.matchId,
            broadcastId: params.broadcastId,
            ...res,
          });
        }
      })
      .catch(() => {
        const failed: ThumbnailUploadResult = {
          status: 'failed',
          usedCustomTemplate: true,
          message: 'Background thumbnail upload failed — stream is unaffected.',
        };
        recordJobStatus(params.broadcastId, failed);
        if (params.matchId) {
          emitToMatch(params.matchId, 'youtube:thumbnail:status', {
            matchId: params.matchId,
            broadcastId: params.broadcastId,
            ...failed,
          });
        }
      });
  });

  return initial;
}
