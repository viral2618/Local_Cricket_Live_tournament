import fs from 'fs';
import path from 'path';
import type { Server as SocketIOServer } from 'socket.io';
import { isSupabaseConfigured, supabase } from './supabase';
import {
  deoverlapHighlightWindows,
  enrichHighlight,
  type EnrichedHighlight,
} from '../utils/highlightClip';
import { pickCanonicalStream } from './streamEpoch';
import {
  cleanupTempFileSafe,
  isCloudinaryVideoEnabled,
  recordVideoUsageLog,
  uploadVideoClipToCloudinary,
} from './cloudinaryVideo';
import {
  CLIPS_TEMP_ROOT,
  checkWorkerResources,
  getClipperMode,
  getClipperTools,
  renderValidatedClipMp4,
  resolveYouTubeDirectUrl,
  sweepExpiredTempClips,
} from './videoClipper';

export type HighlightJobStatus = 'queued' | 'processing' | 'ready' | 'ready_windowed';

export type DurableJobState =
  | 'PENDING'
  | 'PROCESSING'
  | 'GENERATED'
  | 'UPLOADING'
  | 'READY'
  | 'FAILED'
  | 'CANCELLED'
  | 'FALLBACK';

export interface HighlightJobClip {
  id: string;
  type: string;
  label: string;
  batter: string;
  ytVideoId: string;
  ytSeconds: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  created_at: string;
  processingVersion?: number;
  status: 'queued' | 'processing' | 'mp4_ready' | 'window_ready' | 'failed';
  durableState?: DurableJobState;
  provider?: 'cloudinary' | 'youtube_embed' | 'local_stream';
  assetId?: string | null;
  clipUrl: string;
  watchUrl: string;
  errorCode?: string;
}

export interface HighlightJobRecord {
  matchId: string;
  status: HighlightJobStatus;
  mode: 'mp4' | 'window';
  total: number;
  processed: number;
  clips: HighlightJobClip[];
  updatedAt: string;
  reason?: string;
}

const JOB_MEMORY_MAX = 200;
const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const STALE_LOCK_MS = 10 * 60 * 1000;
const MAX_JOB_ATTEMPTS = 3;
const WORKER_ID = `gc-worker-${process.pid}`;

const memoryJobs = new Map<string, HighlightJobRecord>();
const pendingQueue: Array<{ matchId: string; io?: SocketIOServer }> = [];
const activeQueuedIds = new Set<string>();
const cancelledClipIds = new Map<string, number>(); // clipId/highlightId -> cancelledAt
const activeAbortControllers = new Map<string, AbortController>(); // matchId -> AbortController

let workerRunning = false;
let shuttingDown = false;
let dbPersistenceAvailable = true; // Auto-backs off gently if migration isn't applied yet

function rememberJob(record: HighlightJobRecord) {
  if (!memoryJobs.has(record.matchId) && memoryJobs.size >= JOB_MEMORY_MAX) {
    const oldest = memoryJobs.keys().next().value;
    if (oldest) memoryJobs.delete(oldest);
  }
  memoryJobs.set(record.matchId, record);
}

async function persistJob(record: HighlightJobRecord): Promise<void> {
  rememberJob(record);
}

function makeJobKey(matchId: string, clipId: string, processingVersion: number): string {
  return `${matchId}:${clipId}:v${Math.max(1, Math.floor(processingVersion || 1))}`;
}

function isMissingRelationError(err: any): boolean {
  const msg = String(err?.message || '').toLowerCase();
  return msg.includes('does not exist') || msg.includes('could not find the table') || err?.code === '42P01';
}

async function upsertDurableClipJob(params: {
  matchId: string;
  clip: HighlightJobClip;
  state: DurableJobState;
  progressPct: number;
  outputMode: 'window' | 'copy' | 'transcode';
  processingVersion: number;
  attempts?: number;
  errorCode?: string;
  errorMessage?: string;
  assetId?: string | null;
  deadLettered?: boolean;
}): Promise<string | null> {
  if (!isSupabaseConfigured || !dbPersistenceAvailable) return null;
  const nowIso = new Date().toISOString();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.clip.id);
  const jobKey = makeJobKey(params.matchId, params.clip.id, params.processingVersion);

  const payload: Record<string, any> = {
    job_key: jobKey,
    match_id: params.matchId,
    highlight_id: isUuid ? params.clip.id : null,
    clip_id: params.clip.id,
    processing_version: Math.max(1, params.processingVersion),
    status: params.state,
    progress_pct: Math.max(0, Math.min(100, Math.round(params.progressPct))),
    attempts: Math.max(0, Math.round(params.attempts ?? 0)),
    max_attempts: MAX_JOB_ATTEMPTS,
    source_type: 'youtube',
    yt_video_id: params.clip.ytVideoId || '',
    start_sec: Math.max(0, params.clip.startSec),
    end_sec: Math.max(params.clip.startSec + 1, params.clip.endSec),
    target_duration_sec: Math.max(3, Math.min(60, Math.round(params.clip.durationSec))),
    aspect_ratio: '16:9',
    output_mode: params.outputMode,
    asset_id: params.assetId ?? params.clip.assetId ?? null,
    clip_url: params.clip.clipUrl || '',
    fallback_url: params.clip.ytVideoId
      ? `https://www.youtube.com/embed/${params.clip.ytVideoId}?start=${params.clip.startSec}&end=${params.clip.endSec}&autoplay=1&rel=0&modestbranding=1`
      : '',
    error_code: (params.errorCode || '').slice(0, 64),
    error_message: (params.errorMessage || '').slice(0, 300),
    dead_lettered: Boolean(params.deadLettered),
    locked_by: params.state === 'PROCESSING' || params.state === 'UPLOADING' ? WORKER_ID : null,
    locked_at: params.state === 'PROCESSING' || params.state === 'UPLOADING' ? nowIso : null,
    updated_at: nowIso,
  };
  if (params.state === 'PROCESSING') payload.started_at = nowIso;
  if (params.state === 'READY' || params.state === 'FALLBACK' || params.state === 'FAILED' || params.state === 'CANCELLED') {
    payload.completed_at = nowIso;
  }

  try {
    const { data, error } = await supabase
      .from('highlight_jobs')
      .upsert(payload, { onConflict: 'job_key' })
      .select('id')
      .single();
    if (error) {
      if (isMissingRelationError(error)) {
        dbPersistenceAvailable = false;
      }
      return null;
    }
    return data?.id ? String(data.id) : null;
  } catch {
    return null;
  }
}

/** Checks if a highlight was deleted, reverted (DRS NOT OUT), or bumped to a newer version. */
async function isHighlightStillCurrent(
  matchId: string,
  highlightId: string,
  expectedVersion: number
): Promise<boolean> {
  if (cancelledClipIds.has(highlightId)) return false;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(highlightId);
  if (!isSupabaseConfigured || !isUuid) return true;
  try {
    const { data, error } = await supabase
      .from('highlights')
      .select('id, processing_version')
      .eq('id', highlightId)
      .eq('match_id', matchId)
      .maybeSingle();
    if (error) {
      // If processing_version column isn't migrated yet, fall back to existence check only
      if (String(error.message || '').toLowerCase().includes('processing_version')) {
        const { data: legacy } = await supabase
          .from('highlights')
          .select('id')
          .eq('id', highlightId)
          .eq('match_id', matchId)
          .maybeSingle();
        return Boolean(legacy?.id);
      }
      return true;
    }
    if (!data?.id) return false;
    const dbVer = Number((data as any).processing_version || 1);
    return dbVer <= expectedVersion;
  } catch {
    return true;
  }
}

/**
 * Cancels any pending/in-flight clip jobs for an edited, removed, or DRS-reverted highlight
 * so stale clips can never be uploaded or published.
 */
export async function cancelJobsForHighlight(highlightId: string, matchId?: string): Promise<void> {
  if (!highlightId) return;
  cancelledClipIds.set(highlightId, Date.now());
  if (cancelledClipIds.size > 500) {
    const oldest = cancelledClipIds.keys().next().value;
    if (oldest) cancelledClipIds.delete(oldest);
  }

  // Also strip/mark cancelled in memory job snapshot for immediate UI visibility
  if (matchId && memoryJobs.has(matchId)) {
    const rec = memoryJobs.get(matchId)!;
    const target = rec.clips.find((c) => c.id === highlightId);
    if (target && target.durableState !== 'READY') {
      target.durableState = 'CANCELLED';
      target.status = 'failed';
      rec.updatedAt = new Date().toISOString();
    }
  }

  if (!isSupabaseConfigured || !dbPersistenceAvailable) return;
  try {
    const nowIso = new Date().toISOString();
    await supabase
      .from('highlight_jobs')
      .update({
        status: 'CANCELLED',
        error_code: 'highlight_modified_or_removed',
        error_message: 'Cancelled because source highlight was edited, removed, or reverted.',
        locked_by: null,
        locked_at: null,
        completed_at: nowIso,
        updated_at: nowIso,
      })
      .eq('clip_id', highlightId)
      .in('status', ['PENDING', 'PROCESSING', 'GENERATED', 'UPLOADING']);
  } catch {
    // Non-fatal
  }
}

/** Recovers jobs whose worker lock expired after an unexpected restart or crash. */
export async function recoverStaleHighlightJobs(): Promise<number> {
  if (!isSupabaseConfigured || !dbPersistenceAvailable) return 0;
  try {
    const cutoffIso = new Date(Date.now() - STALE_LOCK_MS).toISOString();
    const { data, error } = await supabase
      .from('highlight_jobs')
      .select('id, attempts, max_attempts')
      .in('status', ['PROCESSING', 'UPLOADING'])
      .lt('locked_at', cutoffIso)
      .limit(50);

    if (error || !Array.isArray(data) || data.length === 0) return 0;
    let recovered = 0;
    const nowIso = new Date().toISOString();
    for (const row of data) {
      const attempts = Number(row.attempts || 0);
      const maxAttempts = Number(row.max_attempts || MAX_JOB_ATTEMPTS);
      const exhausted = attempts >= maxAttempts;
      await supabase
        .from('highlight_jobs')
        .update({
          status: exhausted ? 'FAILED' : 'PENDING',
          dead_lettered: exhausted,
          error_code: exhausted ? 'stale_lock_exhausted' : 'stale_lock_recovered',
          error_message: exhausted ? 'Worker lost lock after max retries.' : 'Released expired worker lock for retry.',
          locked_by: null,
          locked_at: null,
          next_retry_at: exhausted ? null : nowIso,
          updated_at: nowIso,
        })
        .eq('id', row.id);
      recovered += 1;
    }
    return recovered;
  } catch {
    return 0;
  }
}

/** Admin helper to list durable highlight processing jobs (paginated). */
export async function listHighlightJobsForAdmin(opts: {
  status?: string;
  matchId?: string;
  limit?: number;
} = {}): Promise<any[]> {
  const limit = Math.max(1, Math.min(100, Math.floor(opts.limit || 40)));
  if (isSupabaseConfigured && dbPersistenceAvailable) {
    try {
      let query = supabase
        .from('highlight_jobs')
        .select('id, job_key, match_id, highlight_id, clip_id, processing_version, status, progress_pct, attempts, max_attempts, source_type, yt_video_id, start_sec, end_sec, target_duration_sec, aspect_ratio, output_mode, asset_id, clip_url, fallback_url, error_code, error_message, dead_lettered, created_at, updated_at, completed_at')
        .order('updated_at', { ascending: false })
        .limit(limit);
      if (opts.status && opts.status !== 'ALL') query = query.eq('status', opts.status);
      if (opts.matchId) query = query.eq('match_id', opts.matchId);
      const { data, error } = await query;
      if (!error && Array.isArray(data)) return data;
      if (isMissingRelationError(error)) dbPersistenceAvailable = false;
    } catch {}
  }

  // Graceful fallback to in-memory job records if DB table is not available yet
  const items: any[] = [];
  for (const rec of memoryJobs.values()) {
    if (opts.matchId && rec.matchId !== opts.matchId) continue;
    for (const c of rec.clips) {
      items.push({
        id: c.id,
        match_id: rec.matchId,
        clip_id: c.id,
        status: c.durableState || (c.status === 'mp4_ready' ? 'READY' : c.status === 'window_ready' ? 'FALLBACK' : 'PENDING'),
        yt_video_id: c.ytVideoId,
        start_sec: c.startSec,
        end_sec: c.endSec,
        clip_url: c.clipUrl,
        error_code: c.errorCode || '',
        updated_at: rec.updatedAt,
      });
    }
  }
  return items.slice(0, limit);
}

/** Admin retry helper for failed/dead-lettered jobs. */
export async function retryFailedHighlightJob(jobId: string, io?: SocketIOServer): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured || !dbPersistenceAvailable) {
    return { ok: false, error: 'Durable job storage is not configured.' };
  }
  const { data: job, error } = await supabase
    .from('highlight_jobs')
    .select('id, match_id, clip_id, status')
    .eq('id', jobId)
    .maybeSingle();
  if (error || !job) return { ok: false, error: 'Job not found.' };
  if (job.status !== 'FAILED' && job.status !== 'FALLBACK') {
    return { ok: false, error: `Job in status ${job.status} cannot be retried.` };
  }
  await supabase
    .from('highlight_jobs')
    .update({
      status: 'PENDING',
      dead_lettered: false,
      attempts: 0,
      error_code: '',
      error_message: '',
      next_retry_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', jobId);
  cancelledClipIds.delete(String(job.clip_id || ''));
  if (job.match_id) {
    void enqueueMatchHighlightJob(String(job.match_id), io);
  }
  return { ok: true };
}

/** Graceful shutdown: aborts active FFmpeg subprocesses cleanly without crashing the API. */
export async function shutdownHighlightWorker(): Promise<void> {
  shuttingDown = true;
  pendingQueue.length = 0;
  for (const ctrl of activeAbortControllers.values()) {
    try { ctrl.abort(); } catch {}
  }
  activeAbortControllers.clear();
  try { sweepExpiredTempClips(); } catch {}
}

export async function getMatchHighlightJob(matchId: string): Promise<HighlightJobRecord | null> {
  if (!matchId) return null;
  return memoryJobs.get(matchId) ?? null;
}

function toJobClip(h: EnrichedHighlight & { processingVersion?: number }, status: HighlightJobClip['status'], clipUrl?: string): HighlightJobClip {
  const safeId = YT_ID_RE.test(h.ytVideoId) ? h.ytVideoId : '';
  const watchUrl = safeId
    ? `https://www.youtube.com/watch?v=${safeId}&t=${h.startSec}s`
    : '';
  const fallbackEmbed = safeId
    ? `https://www.youtube.com/embed/${safeId}?start=${h.startSec}&end=${h.endSec}&autoplay=1&rel=0&modestbranding=1`
    : '';
  return {
    id: h.id,
    type: h.type,
    label: h.label,
    batter: h.batter,
    ytVideoId: h.ytVideoId,
    ytSeconds: h.ytSeconds,
    startSec: h.startSec,
    endSec: h.endSec,
    durationSec: h.durationSec,
    created_at: h.created_at,
    processingVersion: h.processingVersion ?? 1,
    status,
    durableState: status === 'mp4_ready' ? 'READY' : status === 'window_ready' ? 'FALLBACK' : status === 'failed' ? 'FAILED' : 'PENDING',
    provider: 'youtube_embed',
    assetId: null,
    clipUrl: clipUrl || fallbackEmbed,
    watchUrl,
  };
}

function mapRawRow(h: any, idx: number): EnrichedHighlight & { processingVersion: number } {
  const enriched = enrichHighlight({
    id: h.id || `clip-${idx}-${h.yt_seconds ?? h.ytSeconds ?? 0}`,
    type: h.type || '4',
    label: h.label || 'Highlight',
    ytVideoId: h.yt_video_id ?? h.ytVideoId ?? '',
    ytSeconds: Number(h.yt_seconds ?? h.ytSeconds ?? 0) || 0,
    batter: h.batter || '',
    created_at: h.created_at || new Date().toISOString(),
    startSec: typeof h.startSec === 'number' ? h.startSec : undefined,
    endSec: typeof h.endSec === 'number' ? h.endSec : undefined,
    durationSec: typeof h.durationSec === 'number' ? h.durationSec : undefined,
  });
  return {
    ...enriched,
    processingVersion: Math.max(1, Number(h.processing_version ?? h.processingVersion ?? 1) || 1),
  };
}

function latestTs(list: EnrichedHighlight[]): number {
  let max = 0;
  for (const h of list) {
    const t = Date.parse(h.created_at || '');
    if (Number.isFinite(t) && t > max) max = t;
  }
  return max;
}

async function loadOrderedHighlights(matchId: string): Promise<Array<EnrichedHighlight & { processingVersion: number }>> {
  // Safely attempt reading processing_version; fall back if migration not applied yet
  let data: any[] | null = null;
  const first = await supabase
    .from('highlights')
    .select('id, type, label, yt_video_id, yt_seconds, batter, created_at, processing_version')
    .eq('match_id', matchId)
    .order('created_at', { ascending: true });
  if (!first.error && first.data) {
    data = first.data;
  } else {
    const legacy = await supabase
      .from('highlights')
      .select('id, type, label, yt_video_id, yt_seconds, batter, created_at')
      .eq('match_id', matchId)
      .order('created_at', { ascending: true });
    data = legacy.data;
  }

  if (data && data.length > 0) {
    let mapped = data.map((h: any, i: number) => mapRawRow(h, i));
    if (mapped.some((m) => !m.ytVideoId)) {
      try {
        const { data: streamRows } = await supabase
          .from('streams')
          .select('hls_url, camera_name, rtmp_key, is_active')
          .eq('match_id', matchId)
          .order('is_active', { ascending: false })
          .limit(10);
        if (Array.isArray(streamRows) && streamRows.length > 0) {
          const { stream: canonical } = pickCanonicalStream(streamRows);
          const ordered = canonical ? [canonical, ...streamRows.filter((s) => s !== canonical)] : streamRows;
          let fallbackYt = '';
          for (const s of ordered) {
            const match = String((s as any)?.hls_url || '').match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
            if (match) { fallbackYt = match[1]; break; }
          }
          if (fallbackYt) {
            mapped = mapped.map((m) => (m.ytVideoId ? m : { ...m, ytVideoId: fallbackYt }));
          }
        }
      } catch {}
    }
    const versionById = new Map(mapped.map((m) => [m.id, m.processingVersion]));
    return deoverlapHighlightWindows(mapped).map((c) => ({
      ...c,
      processingVersion: versionById.get(c.id) ?? 1,
    }));
  }

  const [{ data: summaries }, { data: matchRow }] = await Promise.all([
    supabase
      .from('match_summaries')
      .select('highlights, created_at')
      .eq('match_id', matchId)
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('matches')
      .select('reel_clips, match_date, created_at')
      .eq('id', matchId)
      .single(),
  ]);

  let summaryList: Array<EnrichedHighlight & { processingVersion: number }> = [];
  if (summaries && summaries.length > 0) {
    const best = summaries.find((s: any) => Array.isArray(s.highlights) && s.highlights.length > 0);
    if (best && Array.isArray(best.highlights)) {
      summaryList = best.highlights.map((h: any, i: number) =>
        mapRawRow({ ...h, created_at: h.created_at || best.created_at }, i)
      );
    }
  }

  let reelList: Array<EnrichedHighlight & { processingVersion: number }> = [];
  if (matchRow && Array.isArray((matchRow as any).reel_clips) && (matchRow as any).reel_clips.length > 0) {
    const fallbackTs = (matchRow as any).match_date || (matchRow as any).created_at || new Date().toISOString();
    reelList = (matchRow as any).reel_clips.map((c: any, i: number) =>
      mapRawRow({ ...c, created_at: c.created_at || fallbackTs }, i)
    );
  }

  const chosen =
    reelList.length > 0 && summaryList.length > 0
      ? (latestTs(reelList) >= latestTs(summaryList) ? reelList : summaryList)
      : (reelList.length > 0 ? reelList : summaryList);

  if (chosen.length === 0) return [];
  const versionById = new Map(chosen.map((m) => [m.id, m.processingVersion]));
  return deoverlapHighlightWindows(chosen).map((c) => ({
    ...c,
    processingVersion: versionById.get(c.id) ?? 1,
  }));
}

async function saveReelClipsToMatch(matchId: string, clips: HighlightJobClip[]) {
  const reelClips = clips
    .filter((c) => c.durableState !== 'CANCELLED' && (c.ytVideoId || c.provider === 'cloudinary'))
    .map((c) => ({
      id: c.id,
      ytVideoId: c.ytVideoId,
      ytSeconds: c.ytSeconds,
      startSec: c.startSec,
      endSec: c.endSec,
      durationSec: c.durationSec,
      type: c.type,
      label: c.label,
      batter: c.batter,
      created_at: c.created_at,
      clipUrl: c.clipUrl,
      provider: c.provider || 'youtube_embed',
      assetId: c.assetId || null,
      processingVersion: c.processingVersion ?? 1,
      status: c.status,
    }));
  if (reelClips.length > 0) {
    try {
      await supabase.from('matches').update({ reel_clips: reelClips }).eq('id', matchId);
    } catch (err) {
      console.error('[HighlightJob] failed to update matches.reel_clips:', err);
    }
  }
}

async function processWindowedJob(matchId: string, io?: SocketIOServer, reason = 'disabled_by_config'): Promise<HighlightJobRecord> {
  const enriched = await loadOrderedHighlights(matchId);
  const clips = enriched.map((h) => toJobClip(h, 'window_ready'));
  const record: HighlightJobRecord = {
    matchId,
    status: 'ready_windowed',
    mode: 'window',
    total: clips.length,
    processed: clips.length,
    clips,
    updatedAt: new Date().toISOString(),
    reason,
  };
  await saveReelClipsToMatch(matchId, clips);
  await persistJob(record);
  io?.to(`match:${matchId}`).emit('highlights:job:update', record);
  return record;
}

async function processJob(matchId: string, io?: SocketIOServer) {
  if (shuttingDown) return;

  const modeEnv = getClipperMode();
  if (modeEnv === 'off') {
    return processWindowedJob(matchId, io, 'disabled_by_config');
  }

  // Opportunistic expired temp file sweep (non-blocking, confined to CLIPS_TEMP_ROOT)
  try { sweepExpiredTempClips(); } catch {}

  const resources = checkWorkerResources(CLIPS_TEMP_ROOT);
  if (!resources.ok) {
    return processWindowedJob(matchId, io, resources.reason || 'resource_constrained');
  }

  const tools = await getClipperTools();
  if (!tools.ytDlp || !tools.ffmpeg) {
    return processWindowedJob(matchId, io, !tools.ytDlp ? 'yt_dlp_not_installed' : 'ffmpeg_not_installed');
  }

  const enriched = await loadOrderedHighlights(matchId);
  const clips = enriched.map((h) => toJobClip(h, 'queued'));
  const record: HighlightJobRecord = {
    matchId,
    status: 'processing',
    mode: 'mp4',
    total: clips.length,
    processed: 0,
    clips,
    updatedAt: new Date().toISOString(),
  };
  await persistJob(record);
  io?.to(`match:${matchId}`).emit('highlights:job:update', record);

  const matchDir = path.join(CLIPS_TEMP_ROOT, matchId.replace(/[^a-zA-Z0-9_-]/g, '') || 'match');
  try {
    fs.mkdirSync(matchDir, { recursive: true });
  } catch {}

  const abortCtrl = new AbortController();
  activeAbortControllers.set(matchId, abortCtrl);
  const directUrlCache = new Map<string, string>();
  const cloudinaryReady = isCloudinaryVideoEnabled();

  try {
    for (let i = 0; i < clips.length; i++) {
      if (shuttingDown || abortCtrl.signal.aborted) break;

      const clip = clips[i];
      const version = clip.processingVersion ?? 1;

      // Guard 1: verify highlight wasn't edited/removed/DRS-reverted before starting heavy work
      const stillValid = await isHighlightStillCurrent(matchId, clip.id, version);
      if (!stillValid) {
        clip.status = 'failed';
        clip.durableState = 'CANCELLED';
        clip.errorCode = 'stale_highlight_cancelled';
        record.processed = i + 1;
        record.updatedAt = new Date().toISOString();
        await upsertDurableClipJob({
          matchId,
          clip,
          state: 'CANCELLED',
          progressPct: 100,
          outputMode: modeEnv,
          processingVersion: version,
          errorCode: 'stale_highlight_cancelled',
        });
        continue;
      }

      // Guard 2: resource check before every single clip
      if (!YT_ID_RE.test(clip.ytVideoId) || !checkWorkerResources(CLIPS_TEMP_ROOT).ok) {
        clip.status = 'window_ready';
        clip.durableState = 'FALLBACK';
        clip.errorCode = !YT_ID_RE.test(clip.ytVideoId) ? 'invalid_yt_id' : 'resource_deferred';
        record.processed = i + 1;
        record.updatedAt = new Date().toISOString();
        await upsertDurableClipJob({
          matchId,
          clip,
          state: 'FALLBACK',
          progressPct: 100,
          outputMode: modeEnv,
          processingVersion: version,
          errorCode: clip.errorCode,
        });
        continue;
      }

      clip.status = 'processing';
      clip.durableState = 'PROCESSING';
      record.updatedAt = new Date().toISOString();
      await upsertDurableClipJob({
        matchId,
        clip,
        state: 'PROCESSING',
        progressPct: 15,
        outputMode: modeEnv,
        processingVersion: version,
        attempts: 1,
      });

      const safeClipId = String(clip.id).replace(/[^a-zA-Z0-9_-]/g, '') || `clip-${i}`;
      const outPath = path.join(matchDir, `${safeClipId}_v${version}.mp4`);

      try {
        let directUrl = directUrlCache.get(clip.ytVideoId);
        if (!directUrl) {
          directUrl = await resolveYouTubeDirectUrl(clip.ytVideoId);
          directUrlCache.set(clip.ytVideoId, directUrl);
        }

        const render = await renderValidatedClipMp4({
          sourceUrl: directUrl,
          outputPath: outPath,
          allowedBaseDir: CLIPS_TEMP_ROOT,
          startSec: clip.startSec,
          endSec: Math.min(clip.startSec + 60, clip.endSec),
          aspectRatio: '16:9',
          mode: modeEnv === 'copy' ? 'copy' : 'transcode',
          timeoutMs: 45_000,
          signal: abortCtrl.signal,
        });

        if (!render.ok) {
          // One failed clip never stops the rest of the match — fall back cleanly
          clip.status = 'window_ready';
          clip.durableState = render.errorCode === 'cancelled' ? 'CANCELLED' : 'FALLBACK';
          clip.errorCode = render.errorCode || 'render_failed';
          await upsertDurableClipJob({
            matchId,
            clip,
            state: clip.durableState,
            progressPct: 100,
            outputMode: modeEnv,
            processingVersion: version,
            attempts: 1,
            errorCode: clip.errorCode,
            errorMessage: render.error,
          });
        } else {
          await upsertDurableClipJob({
            matchId,
            clip,
            state: 'GENERATED',
            progressPct: 60,
            outputMode: modeEnv,
            processingVersion: version,
            attempts: 1,
          });

          // Guard 3: re-verify highlight BEFORE uploading to Cloudinary so cancelled/edited clips are never published
          if (!(await isHighlightStillCurrent(matchId, clip.id, version))) {
            cleanupTempFileSafe(outPath, CLIPS_TEMP_ROOT);
            clip.status = 'failed';
            clip.durableState = 'CANCELLED';
            clip.errorCode = 'stale_after_render';
            await upsertDurableClipJob({
              matchId,
              clip,
              state: 'CANCELLED',
              progressPct: 100,
              outputMode: modeEnv,
              processingVersion: version,
              errorCode: 'stale_after_render',
            });
          } else if (cloudinaryReady) {
            clip.durableState = 'UPLOADING';
            await upsertDurableClipJob({
              matchId,
              clip,
              state: 'UPLOADING',
              progressPct: 75,
              outputMode: modeEnv,
              processingVersion: version,
              attempts: 1,
            });

            const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clip.id);
            const uploadRes = await uploadVideoClipToCloudinary({
              filePath: outPath,
              allowedBaseDir: CLIPS_TEMP_ROOT,
              matchId,
              highlightId: isUuid ? clip.id : null,
              clipId: clip.id,
              processingVersion: version,
              aspectRatio: '16:9',
              ytVideoId: clip.ytVideoId,
              startSec: clip.startSec,
              endSec: clip.endSec,
              isPublished: true,
              metadata: { type: clip.type, label: clip.label, batter: clip.batter },
            });

            // Always remove temp file after upload attempt so /tmp never fills up
            cleanupTempFileSafe(outPath, CLIPS_TEMP_ROOT);

            if (uploadRes.ok && uploadRes.asset?.secure_url) {
              clip.status = 'mp4_ready';
              clip.durableState = 'READY';
              clip.provider = 'cloudinary';
              clip.assetId = uploadRes.asset.id;
              clip.clipUrl = uploadRes.asset.secure_url;

              if (isSupabaseConfigured && isUuid) {
                try {
                  await supabase
                    .from('highlights')
                    .update({ video_asset_id: uploadRes.asset.id, clip_url: uploadRes.asset.secure_url })
                    .eq('id', clip.id)
                    .eq('match_id', matchId);
                } catch {}
              }

              await upsertDurableClipJob({
                matchId,
                clip,
                state: 'READY',
                progressPct: 100,
                outputMode: modeEnv,
                processingVersion: version,
                attempts: uploadRes.attempts || 1,
                assetId: uploadRes.asset.id,
              });
            } else {
              // Upload failed -> keep YouTube embed fallback intact!
              clip.status = 'window_ready';
              clip.durableState = 'FALLBACK';
              clip.provider = 'youtube_embed';
              clip.errorCode = uploadRes.errorCode || 'cloudinary_upload_failed';
              await upsertDurableClipJob({
                matchId,
                clip,
                state: 'FALLBACK',
                progressPct: 100,
                outputMode: modeEnv,
                processingVersion: version,
                attempts: uploadRes.attempts || 1,
                errorCode: clip.errorCode,
                errorMessage: uploadRes.error,
              });
            }
          } else {
            // Cloudinary disabled -> serve signed local stream route while keeping temp file only if needed
            clip.status = 'mp4_ready';
            clip.durableState = 'READY';
            clip.provider = 'local_stream';
            clip.clipUrl = `/api/reel/stream/${encodeURIComponent(clip.ytVideoId)}?start=${clip.startSec}&end=${clip.endSec}&type=${encodeURIComponent(clip.type)}&label=${encodeURIComponent(clip.label)}`;
            await upsertDurableClipJob({
              matchId,
              clip,
              state: 'READY',
              progressPct: 100,
              outputMode: modeEnv,
              processingVersion: version,
              attempts: 1,
            });
          }
        }
      } catch (err: any) {
        cleanupTempFileSafe(outPath, CLIPS_TEMP_ROOT);
        clip.status = 'window_ready';
        clip.durableState = 'FALLBACK';
        clip.errorCode = 'clip_processing_error';
        await recordVideoUsageLog({
          operation: 'upload_failed',
          matchId,
          details: { clipId: clip.id, error: String(err?.message || err).slice(0, 200) },
        });
        await upsertDurableClipJob({
          matchId,
          clip,
          state: 'FALLBACK',
          progressPct: 100,
          outputMode: modeEnv,
          processingVersion: version,
          attempts: 1,
          errorCode: 'clip_processing_error',
          errorMessage: String(err?.message || err).slice(0, 240),
        });
      }

      record.processed = i + 1;
      record.updatedAt = new Date().toISOString();
      await persistJob(record);
      io?.to(`match:${matchId}`).emit('highlights:job:update', record);
    }
  } finally {
    activeAbortControllers.delete(matchId);
  }

  record.status = clips.some((c) => c.status === 'mp4_ready') ? 'ready' : 'ready_windowed';
  record.mode = record.status === 'ready' ? 'mp4' : 'window';
  record.updatedAt = new Date().toISOString();
  await saveReelClipsToMatch(matchId, clips);
  await persistJob(record);
  io?.to(`match:${matchId}`).emit('highlights:job:update', record);
  return record;
}

async function drainQueue() {
  if (workerRunning || shuttingDown) return;
  workerRunning = true;
  try {
    while (pendingQueue.length > 0 && !shuttingDown) {
      const next = pendingQueue.shift();
      if (!next) continue;
      try {
        await processJob(next.matchId, next.io);
      } catch (err) {
        console.error('[HighlightJob] job failed:', next.matchId, err);
      } finally {
        activeQueuedIds.delete(next.matchId);
      }
    }
  } finally {
    workerRunning = false;
  }
}

/**
 * Enqueues a non-blocking sequential highlight clip job for a completed match.
 * Safe default: when REEL_SERVER_CLIPPER=off, completes immediately in `ready_windowed`
 * mode with zero worker loop, zero ffmpeg/yt-dlp spawning, and zero RAM spikes.
 */
export async function enqueueMatchHighlightJob(
  matchId: string,
  io?: SocketIOServer
): Promise<HighlightJobRecord> {
  const modeEnv = getClipperMode();
  if (modeEnv === 'off' || shuttingDown) {
    return processWindowedJob(matchId, io, shuttingDown ? 'worker_shutting_down' : 'disabled_by_config');
  }

  const existing = await getMatchHighlightJob(matchId);
  if (existing && (existing.status === 'queued' || existing.status === 'processing')) {
    return existing;
  }

  const enriched = await loadOrderedHighlights(matchId);
  const queuedClips = enriched.map((h) => toJobClip(h, 'queued'));
  const initial: HighlightJobRecord = {
    matchId,
    status: 'queued',
    mode: 'window',
    total: queuedClips.length,
    processed: 0,
    clips: queuedClips,
    updatedAt: new Date().toISOString(),
  };
  await persistJob(initial);

  // Persist initial PENDING state for deduplication across restarts
  for (const clip of queuedClips) {
    await upsertDurableClipJob({
      matchId,
      clip,
      state: 'PENDING',
      progressPct: 0,
      outputMode: modeEnv,
      processingVersion: clip.processingVersion ?? 1,
    });
  }

  if (!activeQueuedIds.has(matchId)) {
    activeQueuedIds.add(matchId);
    pendingQueue.push({ matchId, io });
    setImmediate(() => {
      void drainQueue();
    });
  }

  return initial;
}
