import { execFile, spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Server as SocketIOServer } from 'socket.io';
import { supabase } from './supabase';
import {
  deoverlapHighlightWindows,
  enrichHighlight,
  type EnrichedHighlight,
} from '../utils/highlightClip';

export type HighlightJobStatus = 'queued' | 'processing' | 'ready' | 'ready_windowed';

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
  status: 'queued' | 'processing' | 'mp4_ready' | 'window_ready' | 'failed';
  clipUrl: string;
  watchUrl: string;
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
const MIN_FREE_RAM_BYTES = 140 * 1024 * 1024;
const MAX_CLIP_BYTES = '12M';
const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const CLIPS_DIR = path.join(os.tmpdir(), 'gc-clips');

const memoryJobs = new Map<string, HighlightJobRecord>();
const pendingQueue: Array<{ matchId: string; io?: SocketIOServer }> = [];
const activeQueuedIds = new Set<string>();
let workerRunning = false;

let cachedTools: { ytDlp: boolean; ffmpeg: boolean; checkedAt: number } | null = null;
const TOOL_TTL_MS = 5 * 60 * 1000;

function checkBinary(name: string): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(name, ['--version'], { timeout: 3000 }, (err) => {
      if (!err) return resolve(true);
      execFile(name, ['-version'], { timeout: 3000 }, (err2) => resolve(!err2));
    });
  });
}

async function getClipperTools() {
  if (cachedTools && Date.now() - cachedTools.checkedAt < TOOL_TTL_MS) return cachedTools;
  const [ytDlp, ffmpeg] = await Promise.all([checkBinary('yt-dlp'), checkBinary('ffmpeg')]);
  cachedTools = { ytDlp, ffmpeg, checkedAt: Date.now() };
  return cachedTools;
}

function getClipperMode(): 'off' | 'copy' | 'transcode' {
  const raw = String(process.env.REEL_SERVER_CLIPPER || 'off').toLowerCase().trim();
  if (raw === 'copy' || raw === 'streamcopy') return 'copy';
  if (raw === 'transcode' || raw === 'mp4' || raw === '1' || raw === 'true') return 'transcode';
  return 'off';
}

function hasEnoughRam(): boolean {
  try {
    return os.freemem() >= MIN_FREE_RAM_BYTES;
  } catch {
    return true;
  }
}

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

export async function getMatchHighlightJob(matchId: string): Promise<HighlightJobRecord | null> {
  if (!matchId) return null;
  return memoryJobs.get(matchId) ?? null;
}

function toJobClip(h: EnrichedHighlight, status: HighlightJobClip['status'], clipUrl?: string): HighlightJobClip {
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
    status,
    clipUrl: clipUrl || fallbackEmbed,
    watchUrl,
  };
}

function mapRawRow(h: any, idx: number): EnrichedHighlight {
  return enrichHighlight({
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
}

function latestTs(list: EnrichedHighlight[]): number {
  let max = 0;
  for (const h of list) {
    const t = Date.parse(h.created_at || '');
    if (Number.isFinite(t) && t > max) max = t;
  }
  return max;
}

async function loadOrderedHighlights(matchId: string): Promise<EnrichedHighlight[]> {
  const { data } = await supabase
    .from('highlights')
    .select('id, type, label, yt_video_id, yt_seconds, batter, created_at')
    .eq('match_id', matchId)
    .order('created_at', { ascending: true });

  if (data && data.length > 0) {
    return deoverlapHighlightWindows(data.map((h: any, i: number) => mapRawRow(h, i)));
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

  let summaryList: EnrichedHighlight[] = [];
  if (summaries && summaries.length > 0) {
    const best = summaries.find((s: any) => Array.isArray(s.highlights) && s.highlights.length > 0);
    if (best && Array.isArray(best.highlights)) {
      summaryList = best.highlights.map((h: any, i: number) =>
        mapRawRow({ ...h, created_at: h.created_at || best.created_at }, i)
      );
    }
  }

  let reelList: EnrichedHighlight[] = [];
  if (matchRow && Array.isArray((matchRow as any).reel_clips) && (matchRow as any).reel_clips.length > 0) {
    const fallbackTs = (matchRow as any).match_date || (matchRow as any).created_at || new Date().toISOString();
    reelList = (matchRow as any).reel_clips.map((c: any, i: number) =>
      mapRawRow({ ...c, created_at: c.created_at || fallbackTs }, i)
    );
  }

  if (reelList.length > 0 && summaryList.length > 0) {
    return deoverlapHighlightWindows(latestTs(reelList) >= latestTs(summaryList) ? reelList : summaryList);
  }
  if (reelList.length > 0) return deoverlapHighlightWindows(reelList);
  if (summaryList.length > 0) return deoverlapHighlightWindows(summaryList);
  return [];
}

function resolveDirectUrl(ytVideoId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'yt-dlp',
      ['--get-url', '-f', 'best[ext=mp4]/best', '--no-playlist', '--', `https://www.youtube.com/watch?v=${ytVideoId}`],
      { timeout: 30000 },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        const first = stdout.trim().split('\n').filter(Boolean)[0];
        if (!first) return reject(new Error('No direct URL returned'));
        resolve(first);
      }
    );
  });
}

function renderClipMp4(
  directUrl: string,
  outPath: string,
  startSec: number,
  durationSec: number,
  mode: 'copy' | 'transcode'
): Promise<boolean> {
  return new Promise((resolve) => {
    const args =
      mode === 'copy'
        ? [
            '-y',
            '-hide_banner',
            '-loglevel', 'error',
            '-ss', String(startSec),
            '-t', String(durationSec),
            '-i', directUrl,
            '-c', 'copy',
            '-movflags', '+faststart',
            '-fs', MAX_CLIP_BYTES,
            outPath,
          ]
        : [
            '-y',
            '-hide_banner',
            '-loglevel', 'error',
            '-ss', String(startSec),
            '-t', String(durationSec),
            '-i', directUrl,
            '-threads', '1',
            '-vf', "scale='min(854,iw)':-2",
            '-c:v', 'libx264',
            '-preset', 'ultrafast',
            '-crf', '25',
            '-x264-params', 'rc-lookahead=10:ref=1:bframes=0:threads=1',
            '-c:a', 'aac',
            '-b:a', '96k',
            '-movflags', '+faststart',
            '-fs', MAX_CLIP_BYTES,
            outPath,
          ];

    const ff = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'ignore'] });
    const timer = setTimeout(() => {
      try { ff.kill('SIGTERM'); } catch {}
    }, 45_000);
    ff.on('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
    ff.on('close', (code) => {
      clearTimeout(timer);
      resolve(code === 0 && fs.existsSync(outPath));
    });
  });
}

async function saveReelClipsToMatch(matchId: string, clips: HighlightJobClip[]) {
  const reelClips = clips
    .filter((c) => c.ytVideoId)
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
  const modeEnv = getClipperMode();
  if (modeEnv === 'off') {
    return processWindowedJob(matchId, io, 'disabled_by_config');
  }
  if (!hasEnoughRam()) {
    return processWindowedJob(matchId, io, 'low_memory_guard');
  }
  const tools = await getClipperTools();
  if (!tools.ytDlp || !tools.ffmpeg) {
    return processWindowedJob(matchId, io, !tools.ytDlp ? 'yt_dlp_not_installed' : 'ffmpeg_not_installed');
  }
  const enriched = await loadOrderedHighlights(matchId);

  // Sequential single-worker MP4 clipping (t3.micro safe: max 1 ffmpeg at a time)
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

  const matchDir = path.join(CLIPS_DIR, matchId.replace(/[^a-zA-Z0-9_-]/g, ''));
  try {
    fs.mkdirSync(matchDir, { recursive: true });
  } catch {}

  const directUrlCache = new Map<string, string>();

  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    if (!YT_ID_RE.test(clip.ytVideoId) || !hasEnoughRam()) {
      clip.status = 'window_ready';
      record.processed = i + 1;
      record.updatedAt = new Date().toISOString();
      continue;
    }

    clip.status = 'processing';
    record.updatedAt = new Date().toISOString();
    await persistJob(record);

    try {
      let directUrl = directUrlCache.get(clip.ytVideoId);
      if (!directUrl) {
        directUrl = await resolveDirectUrl(clip.ytVideoId);
        directUrlCache.set(clip.ytVideoId, directUrl);
      }
      const safeClipId = String(clip.id).replace(/[^a-zA-Z0-9_-]/g, '') || `clip-${i}`;
      const outPath = path.join(matchDir, `${safeClipId}.mp4`);
      const ok = await renderClipMp4(
        directUrl,
        outPath,
        clip.startSec,
        Math.max(4, Math.min(12, clip.durationSec)),
        modeEnv === 'copy' ? 'copy' : 'transcode'
      );
      if (ok) {
        clip.status = 'mp4_ready';
        clip.clipUrl = `/api/reel/stream/${encodeURIComponent(clip.ytVideoId)}?start=${clip.startSec}&end=${clip.endSec}&type=${encodeURIComponent(clip.type)}&label=${encodeURIComponent(clip.label)}`;
      } else {
        clip.status = 'window_ready';
      }
    } catch {
      clip.status = 'window_ready';
    }

    record.processed = i + 1;
    record.updatedAt = new Date().toISOString();
    await persistJob(record);
    io?.to(`match:${matchId}`).emit('highlights:job:update', record);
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
  if (workerRunning) return;
  workerRunning = true;
  try {
    while (pendingQueue.length > 0) {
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
 * Safe for t3.micro (1GB RAM, 2 burstable vCPU): processes 1 match / 1 clip at a time
 * and immediately finishes in `ready_windowed` mode when yt-dlp isn't installed.
 */
export async function enqueueMatchHighlightJob(
  matchId: string,
  io?: SocketIOServer
): Promise<HighlightJobRecord> {
  // Lightweight default path: when server-side MP4 clipping is off (t3.micro safe),
  // compute & persist windowed reel metadata immediately with zero worker loop,
  // zero ffmpeg/yt-dlp spawning, and zero RAM spikes.
  if (getClipperMode() === 'off') {
    return processWindowedJob(matchId, io, 'disabled_by_config');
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

  if (!activeQueuedIds.has(matchId)) {
    activeQueuedIds.add(matchId);
    pendingQueue.push({ matchId, io });
    setImmediate(() => {
      void drainQueue();
    });
  }

  return initial;
}
