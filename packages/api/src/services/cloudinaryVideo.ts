import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { v2 as cloudinary } from 'cloudinary';
import { isSupabaseConfigured, supabase } from './supabase';

export type VideoAspectRatio = '16:9' | '9:16' | '1:1' | 'original';

export interface CloudinaryVideoConfig {
  enabled: boolean;
  configured: boolean;
  cloudName: string;
  folder: string;
  uploadTimeoutMs: number;
  maxFileBytes: number;
  chunkSizeBytes: number;
  largeUploadThresholdBytes: number;
  maxRetries: number;
  monthlyStorageLimitBytes: number;
  monthlyBandwidthLimitBytes: number;
  disabledReason: string | null;
}

export interface UploadVideoClipInput {
  filePath: string;
  allowedBaseDir: string;
  matchId: string;
  highlightId?: string | null;
  clipId: string;
  ownerId?: string | null;
  processingVersion: number;
  aspectRatio?: VideoAspectRatio;
  ytVideoId?: string;
  startSec?: number;
  endSec?: number;
  isManual?: boolean;
  isPublished?: boolean;
  metadata?: Record<string, unknown>;
}

export interface VideoAssetRecord {
  id: string;
  public_id: string | null;
  secure_url: string;
  provider: 'cloudinary' | 'youtube_embed' | 'supabase_storage';
  resource_type: string;
  format: string;
  duration_sec: number;
  width: number;
  height: number;
  bytes: number;
  checksum_sha256: string;
  aspect_ratio: VideoAspectRatio;
  match_id: string | null;
  highlight_id: string | null;
  clip_id: string;
  owner_id: string | null;
  processing_version: number;
  status: 'PENDING' | 'UPLOADING' | 'VERIFYING' | 'READY' | 'FAILED' | 'FALLBACK' | 'DELETED';
  is_published: boolean;
  is_manual: boolean;
  verified_at: string | null;
  created_at: string;
}

export interface UploadVideoClipResult {
  ok: boolean;
  reused?: boolean;
  asset?: VideoAssetRecord;
  errorCode?: string;
  error?: string;
  retryable?: boolean;
  attempts?: number;
}

export interface CloudinaryUsageSnapshot {
  available: boolean;
  source: 'provider';
  fetchedAt: string;
  storageBytes: number | null;
  bandwidthBytes: number | null;
  transformations: number | null;
  creditsUsed: number | null;
  creditsLimit: number | null;
  storageLimitBytes: number | null;
  bandwidthLimitBytes: number | null;
  alerts: string[];
  error?: string;
}

const DEFAULT_FOLDER = 'gullycast/highlights';
const DEFAULT_UPLOAD_TIMEOUT_MS = 90_000;
const DEFAULT_MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB hard cap
const DEFAULT_CHUNK_SIZE_BYTES = 6 * 1024 * 1024; // 6 MB chunked upload
const DEFAULT_MAX_RETRIES = 3;
const SAFE_SEGMENT_RE = /^[a-zA-Z0-9_-]{1,80}$/;

let configuredForCreds = '';

function parsePositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.min(max, Math.floor(n));
}

function sanitizeSegment(input: string, fallback = 'item'): string {
  const cleaned = String(input || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 64);
  return cleaned && SAFE_SEGMENT_RE.test(cleaned) ? cleaned : fallback;
}

function sanitizeFolder(raw: string | undefined): string {
  const cleaned = String(raw || DEFAULT_FOLDER)
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/[^a-zA-Z0-9/_-]/g, '');
  if (!cleaned || cleaned.includes('..')) return DEFAULT_FOLDER;
  return cleaned.slice(0, 80);
}

/** Reads server-side Cloudinary configuration without ever exposing API secrets. */
export function getCloudinaryVideoConfig(): CloudinaryVideoConfig {
  const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = String(process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = String(process.env.CLOUDINARY_API_SECRET || '').trim();
  const configured = Boolean(cloudName && apiKey && apiSecret);

  const flagRaw = String(process.env.CLOUDINARY_VIDEO_ENABLED || '').toLowerCase().trim();
  const explicitlyDisabled = flagRaw === '0' || flagRaw === 'false' || flagRaw === 'off';
  const enabled = configured && !explicitlyDisabled;

  let disabledReason: string | null = null;
  if (!configured) {
    disabledReason = 'Cloudinary credentials are not configured on the server.';
  } else if (explicitlyDisabled) {
    disabledReason = 'Cloudinary video uploads are disabled by CLOUDINARY_VIDEO_ENABLED.';
  }

  return {
    enabled,
    configured,
    cloudName,
    folder: sanitizeFolder(process.env.CLOUDINARY_VIDEO_FOLDER),
    uploadTimeoutMs: parsePositiveInt(process.env.CLOUDINARY_UPLOAD_TIMEOUT_MS, DEFAULT_UPLOAD_TIMEOUT_MS, 10_000, 300_000),
    maxFileBytes: parsePositiveInt(process.env.CLOUDINARY_MAX_FILE_BYTES, DEFAULT_MAX_FILE_BYTES, 1024 * 1024, 200 * 1024 * 1024),
    chunkSizeBytes: parsePositiveInt(process.env.CLOUDINARY_CHUNK_SIZE_BYTES, DEFAULT_CHUNK_SIZE_BYTES, 5 * 1024 * 1024, 20 * 1024 * 1024),
    largeUploadThresholdBytes: 6 * 1024 * 1024,
    maxRetries: DEFAULT_MAX_RETRIES,
    monthlyStorageLimitBytes: parsePositiveInt(process.env.CLOUDINARY_MONTHLY_STORAGE_LIMIT_BYTES, 10 * 1024 * 1024 * 1024, 100 * 1024 * 1024, 5 * 1024 * 1024 * 1024 * 1024),
    monthlyBandwidthLimitBytes: parsePositiveInt(process.env.CLOUDINARY_MONTHLY_BANDWIDTH_LIMIT_BYTES, 20 * 1024 * 1024 * 1024, 100 * 1024 * 1024, 5 * 1024 * 1024 * 1024 * 1024),
    disabledReason,
  };
}

export function isCloudinaryVideoEnabled(): boolean {
  return getCloudinaryVideoConfig().enabled;
}

function ensureCloudinaryConfigured(): CloudinaryVideoConfig {
  const cfg = getCloudinaryVideoConfig();
  if (!cfg.configured) {
    throw new Error(cfg.disabledReason || 'Cloudinary is not configured');
  }
  const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = String(process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = String(process.env.CLOUDINARY_API_SECRET || '').trim();
  const sig = `${cloudName}:${apiKey.slice(0, 4)}:${apiSecret.length}`;
  if (configuredForCreds !== sig) {
    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });
    configuredForCreds = sig;
  }
  return cfg;
}

/** Deterministic, versioned Cloudinary public_id prevents duplicate uploads and stale overwrites. */
export function buildClipPublicId(input: {
  matchId: string;
  highlightId?: string | null;
  clipId: string;
  processingVersion: number;
  folder?: string;
}): string {
  const folder = sanitizeFolder(input.folder || process.env.CLOUDINARY_VIDEO_FOLDER);
  const matchSeg = sanitizeSegment(input.matchId, 'match');
  const clipSeg = sanitizeSegment(input.highlightId || input.clipId, 'clip');
  const ver = Math.max(1, Math.floor(Number(input.processingVersion) || 1));
  return `${folder}/${matchSeg}/${clipSeg}_v${ver}`;
}

/** Ensures a file path stays strictly inside the allowed temporary processing root. */
export function resolveSafeClipPath(filePath: string, allowedBaseDir: string): string | null {
  if (!filePath || !allowedBaseDir) return null;
  const base = path.resolve(allowedBaseDir);
  const resolved = path.resolve(filePath);
  if (resolved === base || !resolved.startsWith(base + path.sep)) {
    return null;
  }
  return resolved;
}

/** Deletes a local temp file safely only when confined within allowedBaseDir. */
export function cleanupTempFileSafe(filePath: string, allowedBaseDir: string): boolean {
  const safePath = resolveSafeClipPath(filePath, allowedBaseDir);
  if (!safePath) return false;
  try {
    if (fs.existsSync(safePath)) {
      fs.unlinkSync(safePath);
      return true;
    }
  } catch {
    // Non-fatal cleanup error
  }
  return false;
}

/** Streaming SHA-256 digest so large video files never spike heap memory. */
export async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

/** Checks that the generated output file is real, non-empty, bounded, and has an MP4/MOV header. */
export async function verifyFileForUpload(
  filePath: string,
  allowedBaseDir: string,
  maxBytes: number
): Promise<{ ok: boolean; resolvedPath?: string; bytes?: number; sha256?: string; errorCode?: string; error?: string }> {
  const resolved = resolveSafeClipPath(filePath, allowedBaseDir);
  if (!resolved) {
    return { ok: false, errorCode: 'invalid_path', error: 'Clip file path is outside the allowed temp directory.' };
  }

  let stat: fs.Stats;
  try {
    stat = await fs.promises.lstat(resolved);
  } catch {
    return { ok: false, errorCode: 'file_missing', error: 'Generated clip file does not exist.' };
  }

  if (stat.isSymbolicLink() || !stat.isFile()) {
    return { ok: false, errorCode: 'invalid_file_type', error: 'Generated clip path is not a regular file.' };
  }
  if (stat.size <= 0) {
    return { ok: false, errorCode: 'zero_byte_output', error: 'Generated clip file is empty (0 bytes).' };
  }
  if (stat.size > maxBytes) {
    return {
      ok: false,
      errorCode: 'file_too_large',
      error: `Generated clip (${stat.size} bytes) exceeds max allowed upload size (${maxBytes} bytes).`,
    };
  }

  // Verify MP4/QuickTime ftyp box signature in first 16 bytes
  let header: Buffer;
  try {
    const fh = await fs.promises.open(resolved, 'r');
    try {
      header = Buffer.alloc(16);
      await fh.read(header, 0, 16, 0);
    } finally {
      await fh.close();
    }
  } catch {
    return { ok: false, errorCode: 'file_unreadable', error: 'Unable to read generated clip header.' };
  }

  const ftypAscii = header.subarray(4, 8).toString('ascii');
  if (ftypAscii !== 'ftyp') {
    return { ok: false, errorCode: 'invalid_video_container', error: 'Generated file is not a valid MP4 container.' };
  }

  const sha256 = await computeFileSha256(resolved);
  return { ok: true, resolvedPath: resolved, bytes: stat.size, sha256 };
}

function isRetryableCloudinaryError(err: any): boolean {
  const status = Number(err?.http_code || err?.statusCode || err?.error?.http_code || 0);
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
    return false;
  }
  const msg = String(err?.message || err?.error?.message || '').toLowerCase();
  if (msg.includes('invalid signature') || msg.includes('invalid api') || msg.includes('unauthorized')) {
    return false;
  }
  return true;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
    promise.then(
      (val) => { clearTimeout(timer); resolve(val); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

function isSafeHttpsUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && u.hostname.length > 0;
  } catch {
    return false;
  }
}

/** Confirms the asset actually exists on Cloudinary and is playable before marking READY. */
export async function verifyCloudinaryVideoAsset(
  publicId: string,
  timeoutMs = 15_000
): Promise<{
  ok: boolean;
  secureUrl?: string;
  format?: string;
  durationSec?: number;
  width?: number;
  height?: number;
  bytes?: number;
  error?: string;
}> {
  try {
    ensureCloudinaryConfigured();
    const res: any = await withTimeout(
      cloudinary.api.resource(publicId, { resource_type: 'video' }),
      timeoutMs,
      'Cloudinary asset verification'
    );
    const secureUrl = res?.secure_url;
    const bytes = Number(res?.bytes || 0);
    const durationSec = Number(res?.duration || 0);
    if (!isSafeHttpsUrl(secureUrl) || bytes <= 0 || durationSec <= 0) {
      return {
        ok: false,
        error: 'Cloudinary returned an incomplete or unplayable video asset.',
      };
    }
    return {
      ok: true,
      secureUrl,
      format: String(res?.format || 'mp4'),
      durationSec,
      width: Number(res?.width || 0),
      height: Number(res?.height || 0),
      bytes,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: String(err?.error?.message || err?.message || 'Cloudinary verification failed').slice(0, 240),
    };
  }
}

/** Best-effort usage log insert; never throws or blocks critical paths. */
export async function recordVideoUsageLog(entry: {
  metricSource?: 'provider' | 'estimated';
  operation: 'upload' | 'upload_failed' | 'transform' | 'bandwidth' | 'delete' | 'orphan_cleanup' | 'retry';
  userId?: string | null;
  matchId?: string | null;
  assetId?: string | null;
  bytes?: number;
  durationSec?: number;
  transformCount?: number;
  estimatedCostInr?: number;
  details?: Record<string, unknown>;
}): Promise<void> {
  if (!isSupabaseConfigured) return;
  try {
    await supabase.from('video_usage_logs').insert({
      metric_source: entry.metricSource || 'estimated',
      operation: entry.operation,
      user_id: entry.userId || null,
      match_id: entry.matchId || null,
      asset_id: entry.assetId || null,
      bytes: Math.max(0, Math.round(Number(entry.bytes || 0))),
      duration_sec: Math.max(0, Number(entry.durationSec || 0)),
      transform_count: Math.max(0, Math.round(Number(entry.transformCount || 0))),
      estimated_cost_inr: Math.max(0, Number(entry.estimatedCostInr || 0)),
      details: entry.details || {},
    });
  } catch {
    // Non-fatal: logging must never break uploads or streaming
  }
}

async function performSingleUpload(
  cfg: CloudinaryVideoConfig,
  filePath: string,
  fileBytes: number,
  publicId: string,
  context: Record<string, string>
): Promise<any> {
  const options: Record<string, any> = {
    resource_type: 'video',
    public_id: publicId,
    overwrite: false,
    unique_filename: false,
    invalidate: true,
    timeout: cfg.uploadTimeoutMs,
    context,
  };

  if (fileBytes >= cfg.largeUploadThresholdBytes) {
    return withTimeout(
      new Promise<any>((resolve, reject) => {
        cloudinary.uploader.upload_large(
          filePath,
          { ...options, chunk_size: cfg.chunkSizeBytes },
          (err, result) => {
            if (err) reject(err);
            else resolve(result);
          }
        );
      }),
      cfg.uploadTimeoutMs,
      'Cloudinary chunked upload'
    );
  }

  return withTimeout(
    cloudinary.uploader.upload(filePath, options),
    cfg.uploadTimeoutMs,
    'Cloudinary upload'
  );
}

/**
 * Validates, deduplicates, uploads (chunked for large files), verifies, and persists
 * a generated MP4 clip to Cloudinary + Supabase `video_assets`.
 */
export async function uploadVideoClipToCloudinary(
  input: UploadVideoClipInput
): Promise<UploadVideoClipResult> {
  const cfg = getCloudinaryVideoConfig();
  if (!cfg.enabled) {
    return {
      ok: false,
      errorCode: 'cloudinary_disabled',
      error: cfg.disabledReason || 'Cloudinary video service is disabled.',
      retryable: false,
    };
  }

  ensureCloudinaryConfigured();

  const fileCheck = await verifyFileForUpload(input.filePath, input.allowedBaseDir, cfg.maxFileBytes);
  if (!fileCheck.ok || !fileCheck.resolvedPath || !fileCheck.bytes || !fileCheck.sha256) {
    return {
      ok: false,
      errorCode: fileCheck.errorCode || 'invalid_file',
      error: fileCheck.error || 'Clip file failed validation.',
      retryable: false,
    };
  }

  const publicId = buildClipPublicId({
    matchId: input.matchId,
    highlightId: input.highlightId,
    clipId: input.clipId,
    processingVersion: input.processingVersion,
    folder: cfg.folder,
  });

  // 1) Duplicate / idempotency check in Supabase first
  if (isSupabaseConfigured) {
    try {
      const { data: existing } = await supabase
        .from('video_assets')
        .select('*')
        .eq('public_id', publicId)
        .is('deleted_at', null)
        .maybeSingle();

      if (existing && existing.status === 'READY' && existing.checksum_sha256 === fileCheck.sha256 && isSafeHttpsUrl(existing.secure_url)) {
        return { ok: true, reused: true, asset: existing as VideoAssetRecord, attempts: 0 };
      }
    } catch {
      // Table may not be migrated yet; continue safely
    }
  }

  // 2) Remote idempotency check: if exact public_id already exists & is playable on Cloudinary, reuse it
  const alreadyRemote = await verifyCloudinaryVideoAsset(publicId, 10_000);
  if (alreadyRemote.ok && alreadyRemote.secureUrl) {
    const persisted = await persistReadyAsset(input, publicId, alreadyRemote, fileCheck.sha256);
    if (persisted) {
      return { ok: true, reused: true, asset: persisted, attempts: 0 };
    }
  }

  // 3) Upload with exponential backoff + jitter (max 3 attempts)
  const context: Record<string, string> = {
    match_id: sanitizeSegment(input.matchId, 'match'),
    clip_id: sanitizeSegment(input.clipId, 'clip'),
    processing_version: String(Math.max(1, input.processingVersion)),
  };
  if (input.highlightId) {
    context.highlight_id = sanitizeSegment(input.highlightId, 'hl');
  }

  let lastErr: any = null;
  let uploadedRes: any = null;
  let attempts = 0;

  for (let attempt = 1; attempt <= cfg.maxRetries; attempt++) {
    attempts = attempt;
    try {
      uploadedRes = await performSingleUpload(cfg, fileCheck.resolvedPath, fileCheck.bytes, publicId, context);
      if (!uploadedRes || !isSafeHttpsUrl(uploadedRes.secure_url)) {
        throw new Error('Invalid Cloudinary upload response: missing secure_url.');
      }
      break;
    } catch (err: any) {
      lastErr = err;
      const retryable = isRetryableCloudinaryError(err);
      await recordVideoUsageLog({
        operation: attempt < cfg.maxRetries && retryable ? 'retry' : 'upload_failed',
        userId: input.ownerId,
        matchId: input.matchId,
        bytes: fileCheck.bytes,
        details: {
          attempt,
          publicId,
          error: String(err?.error?.message || err?.message || 'upload_error').slice(0, 200),
        },
      });
      if (!retryable || attempt >= cfg.maxRetries) {
        return {
          ok: false,
          errorCode: retryable ? 'upload_retries_exhausted' : 'upload_permanent_error',
          error: String(lastErr?.error?.message || lastErr?.message || 'Cloudinary upload failed').slice(0, 240),
          retryable,
          attempts,
        };
      }
      const baseDelay = 1000 * Math.pow(2, attempt - 1);
      const jitter = Math.floor(Math.random() * 400);
      await sleep(Math.min(10_000, baseDelay + jitter));
    }
  }

  // 4) Post-upload verification — NEVER mark READY just because upload returned
  const verified = await verifyCloudinaryVideoAsset(publicId, 20_000);
  if (!verified.ok || !verified.secureUrl) {
    // Best-effort cleanup of partial/unplayable upload
    try {
      await cloudinary.uploader.destroy(publicId, { resource_type: 'video', invalidate: true });
    } catch {
      // Ignore cleanup failures
    }
    return {
      ok: false,
      errorCode: 'verification_failed',
      error: verified.error || 'Uploaded asset could not be verified as playable.',
      retryable: true,
      attempts,
    };
  }

  const asset = await persistReadyAsset(input, publicId, verified, fileCheck.sha256);
  await recordVideoUsageLog({
    metricSource: 'provider',
    operation: 'upload',
    userId: input.ownerId,
    matchId: input.matchId,
    assetId: asset?.id || null,
    bytes: verified.bytes || fileCheck.bytes,
    durationSec: verified.durationSec || 0,
    details: { publicId, format: verified.format || 'mp4', processingVersion: input.processingVersion },
  });

  if (!asset) {
    return {
      ok: false,
      errorCode: 'asset_persist_failed',
      error: 'Video uploaded and verified, but failed to persist metadata in Supabase.',
      retryable: true,
      attempts,
    };
  }

  return { ok: true, reused: false, asset, attempts };
}

async function persistReadyAsset(
  input: UploadVideoClipInput,
  publicId: string,
  verified: {
    secureUrl?: string;
    format?: string;
    durationSec?: number;
    width?: number;
    height?: number;
    bytes?: number;
  },
  sha256: string
): Promise<VideoAssetRecord | null> {
  if (!isSupabaseConfigured || !verified.secureUrl) return null;
  const nowIso = new Date().toISOString();
  const row = {
    public_id: publicId,
    secure_url: verified.secureUrl,
    provider: 'cloudinary',
    resource_type: 'video',
    format: verified.format || 'mp4',
    duration_sec: verified.durationSec || 0,
    width: verified.width || 0,
    height: verified.height || 0,
    bytes: verified.bytes || 0,
    checksum_sha256: sha256,
    aspect_ratio: input.aspectRatio || '16:9',
    match_id: input.matchId || null,
    highlight_id: input.highlightId || null,
    clip_id: input.clipId,
    owner_id: input.ownerId || null,
    processing_version: Math.max(1, input.processingVersion),
    status: 'READY',
    is_published: Boolean(input.isPublished),
    is_manual: Boolean(input.isManual),
    yt_video_id: input.ytVideoId || '',
    start_sec: Number(input.startSec || 0),
    end_sec: Number(input.endSec || 0),
    failure_reason: '',
    metadata: input.metadata || {},
    verified_at: nowIso,
    updated_at: nowIso,
  };

  try {
    const { data, error } = await supabase
      .from('video_assets')
      .upsert(row, { onConflict: 'public_id' })
      .select('*')
      .single();
    if (error || !data) {
      console.warn('[CloudinaryVideo] video_assets upsert failed:', error?.message || 'empty response');
      return null;
    }
    return data as VideoAssetRecord;
  } catch (err: any) {
    console.warn('[CloudinaryVideo] video_assets upsert error:', err?.message || err);
    return null;
  }
}

/**
 * Deletes a Cloudinary video asset ONLY when no other published reel references it.
 */
export async function safeDeleteCloudinaryVideo(
  publicId: string,
  opts: { excludeAssetId?: string; dryRun?: boolean; userId?: string | null } = {}
): Promise<{ ok: boolean; deleted: boolean; skippedReason?: string; error?: string }> {
  if (!publicId || typeof publicId !== 'string') {
    return { ok: false, deleted: false, skippedReason: 'missing_public_id' };
  }
  const cfg = getCloudinaryVideoConfig();
  if (!cfg.configured) {
    return { ok: false, deleted: false, skippedReason: 'cloudinary_unconfigured' };
  }

  if (isSupabaseConfigured) {
    try {
      let query = supabase
        .from('video_assets')
        .select('id, is_published, status')
        .eq('public_id', publicId)
        .eq('is_published', true)
        .is('deleted_at', null);

      if (opts.excludeAssetId) {
        query = query.neq('id', opts.excludeAssetId);
      }

      const { data: refs } = await query.limit(5);
      if (Array.isArray(refs) && refs.length > 0) {
        return {
          ok: true,
          deleted: false,
          skippedReason: `still_referenced_by_${refs.length}_published_asset`,
        };
      }
    } catch {
      return { ok: false, deleted: false, skippedReason: 'reference_check_failed' };
    }
  }

  if (opts.dryRun) {
    return { ok: true, deleted: false, skippedReason: 'dry_run' };
  }

  try {
    ensureCloudinaryConfigured();
    await withTimeout(
      cloudinary.uploader.destroy(publicId, { resource_type: 'video', invalidate: true }),
      20_000,
      'Cloudinary video delete'
    );
    if (isSupabaseConfigured) {
      await supabase
        .from('video_assets')
        .update({ status: 'DELETED', is_published: false, deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('public_id', publicId);
    }
    await recordVideoUsageLog({
      metricSource: 'provider',
      operation: 'delete',
      userId: opts.userId || null,
      details: { publicId },
    });
    return { ok: true, deleted: true };
  } catch (err: any) {
    return {
      ok: false,
      deleted: false,
      error: String(err?.error?.message || err?.message || 'Delete failed').slice(0, 240),
    };
  }
}

/** Finds Cloudinary videos under the app folder that have no active row in Supabase `video_assets`. */
export async function listOrphanedCloudinaryAssets(
  maxResults = 100
): Promise<{ ok: boolean; orphans: Array<{ publicId: string; bytes: number; createdAt: string; secureUrl: string }>; error?: string }> {
  const cfg = getCloudinaryVideoConfig();
  if (!cfg.configured) {
    return { ok: false, orphans: [], error: 'Cloudinary is not configured.' };
  }
  if (!isSupabaseConfigured) {
    return { ok: false, orphans: [], error: 'Supabase is not configured — cannot safely identify orphans.' };
  }

  try {
    ensureCloudinaryConfigured();
    const limit = Math.max(1, Math.min(500, Math.floor(maxResults)));
    const listed: any = await withTimeout(
      cloudinary.api.resources({
        type: 'upload',
        resource_type: 'video',
        prefix: cfg.folder,
        max_results: limit,
      }),
      20_000,
      'Cloudinary orphan scan'
    );

    const resources: any[] = Array.isArray(listed?.resources) ? listed.resources : [];
    const publicIds = resources.map((r) => String(r?.public_id || '')).filter(Boolean);
    if (publicIds.length === 0) return { ok: true, orphans: [] };

    const { data: activeRows, error } = await supabase
      .from('video_assets')
      .select('public_id')
      .in('public_id', publicIds)
      .is('deleted_at', null);

    if (error) {
      return { ok: false, orphans: [], error: `DB lookup failed: ${error.message}` };
    }

    const activeSet = new Set((activeRows || []).map((r: any) => String(r?.public_id || '')));
    const orphans = resources
      .filter((r) => r?.public_id && !activeSet.has(String(r.public_id)))
      .map((r) => ({
        publicId: String(r.public_id),
        bytes: Number(r.bytes || 0),
        createdAt: String(r.created_at || ''),
        secureUrl: isSafeHttpsUrl(r.secure_url) ? r.secure_url : '',
      }));

    return { ok: true, orphans };
  } catch (err: any) {
    return {
      ok: false,
      orphans: [],
      error: String(err?.error?.message || err?.message || 'Orphan scan failed').slice(0, 240),
    };
  }
}

/**
 * Fetches actual provider-reported Cloudinary usage metrics (never fabricates estimates).
 */
export async function getCloudinaryUsageSnapshot(): Promise<CloudinaryUsageSnapshot> {
  const fetchedAt = new Date().toISOString();
  const cfg = getCloudinaryVideoConfig();
  if (!cfg.configured) {
    return {
      available: false,
      source: 'provider',
      fetchedAt,
      storageBytes: null,
      bandwidthBytes: null,
      transformations: null,
      creditsUsed: null,
      creditsLimit: null,
      storageLimitBytes: cfg.monthlyStorageLimitBytes,
      bandwidthLimitBytes: cfg.monthlyBandwidthLimitBytes,
      alerts: [],
      error: cfg.disabledReason || 'Cloudinary is not configured.',
    };
  }

  try {
    ensureCloudinaryConfigured();
    const usage: any = await withTimeout(cloudinary.api.usage(), 15_000, 'Cloudinary usage query');
    const storageBytes = typeof usage?.storage?.usage === 'number' ? usage.storage.usage : null;
    const bandwidthBytes = typeof usage?.bandwidth?.usage === 'number' ? usage.bandwidth.usage : null;
    const transformations = typeof usage?.transformations?.usage === 'number' ? usage.transformations.usage : null;
    const creditsUsed = typeof usage?.credits?.usage === 'number' ? usage.credits.usage : null;
    const creditsLimit = typeof usage?.credits?.limit === 'number' ? usage.credits.limit : null;

    const alerts: string[] = [];
    if (storageBytes !== null && storageBytes >= cfg.monthlyStorageLimitBytes * 0.8) {
      alerts.push(`Cloudinary storage reached ${Math.round((storageBytes / cfg.monthlyStorageLimitBytes) * 100)}% of configured limit.`);
    }
    if (bandwidthBytes !== null && bandwidthBytes >= cfg.monthlyBandwidthLimitBytes * 0.8) {
      alerts.push(`Cloudinary bandwidth reached ${Math.round((bandwidthBytes / cfg.monthlyBandwidthLimitBytes) * 100)}% of configured limit.`);
    }
    if (creditsUsed !== null && creditsLimit && creditsUsed >= creditsLimit * 0.8) {
      alerts.push(`Cloudinary credits reached ${Math.round((creditsUsed / creditsLimit) * 100)}% of plan limit.`);
    }

    return {
      available: true,
      source: 'provider',
      fetchedAt,
      storageBytes,
      bandwidthBytes,
      transformations,
      creditsUsed,
      creditsLimit,
      storageLimitBytes: cfg.monthlyStorageLimitBytes,
      bandwidthLimitBytes: cfg.monthlyBandwidthLimitBytes,
      alerts,
    };
  } catch (err: any) {
    return {
      available: false,
      source: 'provider',
      fetchedAt,
      storageBytes: null,
      bandwidthBytes: null,
      transformations: null,
      creditsUsed: null,
      creditsLimit: null,
      storageLimitBytes: cfg.monthlyStorageLimitBytes,
      bandwidthLimitBytes: cfg.monthlyBandwidthLimitBytes,
      alerts: [],
      error: String(err?.error?.message || err?.message || 'Unable to fetch Cloudinary usage').slice(0, 240),
    };
  }
}
