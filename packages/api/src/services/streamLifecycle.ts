import { supabase, isSupabaseConfigured } from './supabase';
import { getRedis, isRedisConfigured, isRedisConnected } from '../notifications/redis';
import { emitStreamsChanged, emitToMatch, emitToReels } from './socketHub';
import { invalidateCache, invalidateCacheByPrefix } from './routeCache';
import {
  freezeMatchStreamClock,
  isYouTubeUrl,
  markMatchClockRunning,
  pickCanonicalStream,
} from './streamEpoch';

export type StreamLifecycleStatus = 'LIVE' | 'PAUSED' | 'ENDED' | 'NONE';

export type StreamTerminationReason =
  | 'manual_stop'
  | 'stream_disabled'
  | 'match_completed'
  | 'youtube_complete'
  | 'stream_deleted'
  | 'broadcaster_disconnected'
  | 'health_offline'
  | 'yt_ended'
  | 'hls_ended'
  | 'feed_stopped';

export interface MatchStreamLifecycleState {
  matchId: string;
  status: StreamLifecycleStatus;
  reason?: string;
  streamId?: string | null;
  streamUrl?: string | null;
  ytVideoId?: string | null;
  ytVideoIds?: string[];
  version: number;
  startedAt: number | null;
  endedAt: number | null;
  updatedAt: number;
}

const LIFECYCLE_PREFIX = 'gc:stream:lifecycle:v1:';
const ENDED_YT_PREFIX = 'gc:stream:ended_yt:v1:';
const LIFECYCLE_TTL_SEC = 60 * 60 * 24 * 30;
const ENDED_YT_TTL_SEC = 60 * 60 * 24 * 7;
const DEFAULT_DISCONNECT_GRACE_MS = 15_000;

const memoryLifecycles = new Map<string, MatchStreamLifecycleState>();
const memoryEndedYtVideos = new Map<string, { endedAt: number; matchId: string; reason: string }>();
const disconnectGraceTimers = new Map<string, ReturnType<typeof setTimeout>>();

let customCacheInvalidator: ((matchId?: string) => void) | null = null;

export function registerLifecycleCacheInvalidator(fn: (matchId?: string) => void): void {
  customCacheInvalidator = fn;
}

export function extractYtVideoId(rawUrl?: string | null): string {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m?.[1] || '';
}

function invalidateAllStreamAndReelsCaches(matchId?: string): void {
  if (matchId) {
    invalidateCache(
      `streams:${matchId}`,
      `match:row:${matchId}`,
      'matches:list',
      `highlights:${matchId}`,
      'growth:reels:all',
      'growth:agg:all',
      'growth:agg:week',
      'growth:turf-kings'
    );
  } else {
    invalidateCache('matches:list', 'growth:reels:all', 'growth:agg:all', 'growth:agg:week', 'growth:turf-kings');
    invalidateCacheByPrefix('streams:');
    invalidateCacheByPrefix('match:row:');
    invalidateCacheByPrefix('highlights:');
  }
  invalidateCacheByPrefix('growth:reels:');
  try {
    customCacheInvalidator?.(matchId);
  } catch {}
}

async function persistLifecycle(state: MatchStreamLifecycleState): Promise<void> {
  memoryLifecycles.set(state.matchId, state);
  if (memoryLifecycles.size > 500) {
    const oldest = memoryLifecycles.keys().next().value;
    if (oldest) memoryLifecycles.delete(oldest);
  }
  if (!isRedisConfigured() || !isRedisConnected()) return;
  try {
    await getRedis().set(
      `${LIFECYCLE_PREFIX}${state.matchId}`,
      JSON.stringify(state),
      'EX',
      LIFECYCLE_TTL_SEC
    );
  } catch {}
}

async function recordEndedYtIds(matchId: string, ytIds: string[], reason: string, endedAt: number): Promise<void> {
  const unique = Array.from(new Set(ytIds.filter((id) => /^[A-Za-z0-9_-]{11}$/.test(id))));
  if (unique.length === 0) return;
  const redisReady = isRedisConfigured() && isRedisConnected();
  for (const vid of unique) {
    memoryEndedYtVideos.set(vid, { endedAt, matchId, reason });
    if (memoryEndedYtVideos.size > 500) {
      const oldest = memoryEndedYtVideos.keys().next().value;
      if (oldest) memoryEndedYtVideos.delete(oldest);
    }
    if (redisReady) {
      void getRedis()
        .set(`${ENDED_YT_PREFIX}${vid}`, JSON.stringify({ endedAt, matchId, reason }), 'EX', ENDED_YT_TTL_SEC)
        .catch(() => {});
    }
  }
}

async function clearEndedYtIds(ytIds: string[]): Promise<void> {
  const unique = Array.from(new Set(ytIds.filter((id) => /^[A-Za-z0-9_-]{11}$/.test(id))));
  if (unique.length === 0) return;
  const redisKeys: string[] = [];
  for (const vid of unique) {
    memoryEndedYtVideos.delete(vid);
    redisKeys.push(`${ENDED_YT_PREFIX}${vid}`);
  }
  if (isRedisConfigured() && isRedisConnected()) {
    void getRedis().del(...redisKeys).catch(() => {});
  }
}

export function clearDisconnectGraceTimer(matchId: string): void {
  const existing = disconnectGraceTimers.get(matchId);
  if (existing) {
    clearTimeout(existing);
    disconnectGraceTimers.delete(matchId);
  }
}

export async function getMatchStreamLifecycle(matchId: string): Promise<MatchStreamLifecycleState | null> {
  if (!matchId) return null;
  const mem = memoryLifecycles.get(matchId);
  if (mem) return mem;
  if (!isRedisConfigured() || !isRedisConnected()) return null;
  try {
    const raw = await getRedis().get(`${LIFECYCLE_PREFIX}${matchId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as MatchStreamLifecycleState;
      if (parsed && typeof parsed.status === 'string') {
        memoryLifecycles.set(matchId, parsed);
        return parsed;
      }
    }
  } catch {}
  return null;
}

export async function getMatchStreamLifecycleMap(matchIds: string[]): Promise<Map<string, MatchStreamLifecycleState>> {
  const result = new Map<string, MatchStreamLifecycleState>();
  const missing: string[] = [];
  for (const rawId of matchIds) {
    const id = String(rawId || '').trim();
    if (!id || result.has(id)) continue;
    const mem = memoryLifecycles.get(id);
    if (mem) result.set(id, mem);
    else missing.push(id);
  }
  if (missing.length > 0 && isRedisConfigured() && isRedisConnected()) {
    try {
      const keys = missing.map((id) => `${LIFECYCLE_PREFIX}${id}`);
      const values = await Promise.all(keys.map((k) => getRedis().get(k)));
      for (let i = 0; i < missing.length; i++) {
        const raw = values[i];
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw) as MatchStreamLifecycleState;
          if (parsed && typeof parsed.status === 'string') {
            memoryLifecycles.set(missing[i], parsed);
            result.set(missing[i], parsed);
          }
        } catch {}
      }
    } catch {}
  }
  return result;
}

export function getRecentEndedLifecycles(): MatchStreamLifecycleState[] {
  const out: MatchStreamLifecycleState[] = [];
  for (const s of memoryLifecycles.values()) {
    if (s.status === 'ENDED' || s.status === 'PAUSED') out.push(s);
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 60);
}

export function isYtVideoMarkedEndedSync(ytVideoId: string): boolean {
  return Boolean(ytVideoId && memoryEndedYtVideos.has(ytVideoId));
}

export async function markStreamLive(
  matchId: string,
  opts?: {
    streamId?: string | null;
    streamUrl?: string | null;
    ytVideoId?: string | null;
    startedAt?: number;
    broadcast?: boolean;
  }
): Promise<MatchStreamLifecycleState | null> {
  if (!matchId) return null;
  clearDisconnectGraceTimer(matchId);

  const prev = await getMatchStreamLifecycle(matchId);
  const now = Date.now();
  const streamUrl = opts?.streamUrl || prev?.streamUrl || null;
  const ytVideoId = opts?.ytVideoId || extractYtVideoId(streamUrl) || prev?.ytVideoId || null;
  if (ytVideoId) {
    await clearEndedYtIds([ytVideoId]);
  }
  const state: MatchStreamLifecycleState = {
    matchId,
    status: 'LIVE',
    reason: 'stream_started',
    streamId: opts?.streamId ?? prev?.streamId ?? null,
    streamUrl,
    ytVideoId,
    ytVideoIds: ytVideoId ? [ytVideoId] : [],
    version: (prev?.version ?? 0) + 1,
    startedAt: opts?.startedAt ?? prev?.startedAt ?? now,
    endedAt: null,
    updatedAt: now,
  };
  await persistLifecycle(state);
  if (streamUrl) {
    void markMatchClockRunning(matchId, streamUrl).catch(() => {});
  }
  invalidateAllStreamAndReelsCaches(matchId);

  if (opts?.broadcast !== false) {
    emitToMatch(matchId, 'stream:lifecycle', state);
    emitToReels('reels:lifecycle', state);
  }
  return state;
}

export async function pauseMatchStreams(
  matchId: string,
  opts?: {
    reason?: string;
    streamUrl?: string | null;
    streamId?: string | null;
    emitOffline?: boolean;
  }
): Promise<{ state: MatchStreamLifecycleState | null; frozenSec: number }> {
  if (!matchId) return { state: null, frozenSec: 0 };
  const prev = await getMatchStreamLifecycle(matchId);
  const now = Date.now();
  const url = opts?.streamUrl || prev?.streamUrl || '';
  const frozen = await freezeMatchStreamClock(matchId, url || undefined);
  const resolvedUrl = url || frozen.url || '';
  const ytVideoId = extractYtVideoId(resolvedUrl) || prev?.ytVideoId || null;

  const state: MatchStreamLifecycleState = {
    matchId,
    status: 'PAUSED',
    reason: opts?.reason || 'broadcaster_disconnected',
    streamId: opts?.streamId ?? prev?.streamId ?? null,
    streamUrl: resolvedUrl || null,
    ytVideoId,
    ytVideoIds: ytVideoId ? [ytVideoId] : prev?.ytVideoIds || [],
    version: (prev?.version ?? 0) + 1,
    startedAt: prev?.startedAt ?? null,
    endedAt: null,
    updatedAt: now,
  };
  await persistLifecycle(state);
  invalidateAllStreamAndReelsCaches(matchId);

  emitToMatch(matchId, 'stream:epoch', {
    epochMs: null,
    serverNowMs: now,
    url: resolvedUrl,
    delaySec: frozen.delaySec,
    paused: true,
    frozenSec: frozen.frozenSec,
    epochSeconds: Math.floor(frozen.frozenSec),
  });
  emitToMatch(matchId, 'sync:state', {
    matchId,
    mode: resolvedUrl && isYouTubeUrl(resolvedUrl) ? 'yt' : 'hls',
    serverNowMs: now,
    epochMs: null,
    delaySec: frozen.delaySec,
    targetVideoSec: frozen.frozenSec,
    paused: true,
    frozenSec: frozen.frozenSec,
  });
  if (opts?.emitOffline !== false) {
    emitToMatch(matchId, 'stream:feed:offline', {
      matchId,
      url: resolvedUrl,
      frozenSec: frozen.frozenSec,
      reason: state.reason,
    });
  }
  emitToMatch(matchId, 'stream:lifecycle', state);
  emitToReels('reels:lifecycle', state);
  return { state, frozenSec: frozen.frozenSec };
}

export async function terminateMatchStreams(
  matchId: string,
  opts: {
    reason: StreamTerminationReason | string;
    streamId?: string;
    streamUrl?: string;
    ytVideoId?: string;
    deactivateDbStreams?: boolean;
    checkRemainingStreams?: boolean;
    forceEndAll?: boolean;
  }
): Promise<{
  ended: boolean;
  state: MatchStreamLifecycleState | null;
  remainingActiveCount: number;
  endedYtVideoIds: string[];
}> {
  if (!matchId) {
    return { ended: false, state: null, remainingActiveCount: 0, endedYtVideoIds: [] };
  }
  clearDisconnectGraceTimer(matchId);

  const collectedYtIds: string[] = [];
  if (opts.ytVideoId) collectedYtIds.push(opts.ytVideoId);
  if (opts.streamUrl) {
    const vid = extractYtVideoId(opts.streamUrl);
    if (vid) collectedYtIds.push(vid);
  }

  let resolvedUrl = opts.streamUrl || '';

  if (opts.deactivateDbStreams && isSupabaseConfigured) {
    try {
      if (opts.streamId && !opts.forceEndAll) {
        const { data: updatedRow } = await supabase
          .from('streams')
          .update({ is_active: false, health_state: 'offline' })
          .eq('id', opts.streamId)
          .eq('match_id', matchId)
          .select('id, hls_url')
          .maybeSingle();
        if ((updatedRow as any)?.hls_url) {
          resolvedUrl = resolvedUrl || String((updatedRow as any).hls_url);
          const vid = extractYtVideoId((updatedRow as any).hls_url);
          if (vid) collectedYtIds.push(vid);
        }
      } else {
        const { data: updatedRows } = await supabase
          .from('streams')
          .update({ is_active: false, health_state: 'offline' })
          .eq('match_id', matchId)
          .eq('is_active', true)
          .select('id, hls_url');
        for (const r of updatedRows || []) {
          const url = String((r as any)?.hls_url || '');
          if (url) {
            resolvedUrl = resolvedUrl || url;
            const vid = extractYtVideoId(url);
            if (vid) collectedYtIds.push(vid);
          }
        }
      }
    } catch (err: any) {
      console.warn('[StreamLifecycle] failed to deactivate DB streams:', err?.message || err);
    }
  }

  // Check if another active healthy stream keeps this match live (e.g. second camera angle when primary stops)
  let remainingActiveCount = 0;
  if (opts.checkRemainingStreams && !opts.forceEndAll && isSupabaseConfigured) {
    try {
      const { data: remaining } = await supabase
        .from('streams')
        .select('id, camera_name, rtmp_key, hls_url, is_active, health_state, created_at')
        .eq('match_id', matchId)
        .eq('is_active', true);
      const activeHealthy = (remaining || []).filter(
        (s: any) => s.health_state !== 'offline' && s.health_state !== 'dead'
      );
      remainingActiveCount = activeHealthy.length;
      if (remainingActiveCount > 0) {
        const { stream: nextCanonical } = pickCanonicalStream(activeHealthy);
        invalidateAllStreamAndReelsCaches(matchId);
        emitStreamsChanged(matchId, 'updated');
        if (collectedYtIds.length > 0) {
          await recordEndedYtIds(matchId, collectedYtIds, String(opts.reason), Date.now());
        }
        return {
          ended: false,
          state: await getMatchStreamLifecycle(matchId),
          remainingActiveCount,
          endedYtVideoIds: Array.from(new Set(collectedYtIds)),
        };
      }
    } catch {}
  }

  const prev = await getMatchStreamLifecycle(matchId);
  if (!resolvedUrl && prev?.streamUrl) resolvedUrl = prev.streamUrl;
  if (prev?.ytVideoId) collectedYtIds.push(prev.ytVideoId);
  const uniqueYtIds = Array.from(new Set(collectedYtIds.filter((id) => /^[A-Za-z0-9_-]{11}$/.test(id))));

  const frozen = await freezeMatchStreamClock(matchId, resolvedUrl || undefined);
  const finalUrl = resolvedUrl || frozen.url || '';
  const now = Date.now();
  const nextVersion = (prev?.version ?? 0) + 1;

  const state: MatchStreamLifecycleState = {
    matchId,
    status: 'ENDED',
    reason: String(opts.reason || 'manual_stop'),
    streamId: opts.streamId ?? prev?.streamId ?? null,
    streamUrl: finalUrl || null,
    ytVideoId: uniqueYtIds[0] || extractYtVideoId(finalUrl) || null,
    ytVideoIds: uniqueYtIds,
    version: nextVersion,
    startedAt: prev?.startedAt ?? null,
    endedAt: prev?.status === 'ENDED' && prev.endedAt ? prev.endedAt : now,
    updatedAt: now,
  };

  await persistLifecycle(state);
  await recordEndedYtIds(matchId, uniqueYtIds, state.reason || 'ended', state.endedAt || now);

  // CRITICAL: invalidate all caches BEFORE emitting Socket.IO updates so no viewer or Reels fetch races into stale cache
  invalidateAllStreamAndReelsCaches(matchId);
  emitStreamsChanged(matchId, 'ended');

  emitToMatch(matchId, 'stream:epoch', {
    epochMs: null,
    serverNowMs: now,
    url: finalUrl,
    delaySec: frozen.delaySec,
    paused: true,
    ended: true,
    frozenSec: frozen.frozenSec,
    epochSeconds: Math.floor(frozen.frozenSec),
  });
  emitToMatch(matchId, 'sync:state', {
    matchId,
    mode: finalUrl && isYouTubeUrl(finalUrl) ? 'yt' : 'hls',
    serverNowMs: now,
    epochMs: null,
    delaySec: frozen.delaySec,
    targetVideoSec: frozen.frozenSec,
    paused: true,
    ended: true,
    frozenSec: frozen.frozenSec,
  });
  emitToMatch(matchId, 'stream:feed:offline', {
    matchId,
    url: finalUrl,
    ytVideoId: state.ytVideoId,
    frozenSec: frozen.frozenSec,
    reason: state.reason,
    ended: true,
    version: nextVersion,
  });
  emitToMatch(matchId, 'stream:ended', {
    matchId,
    streamId: state.streamId,
    url: finalUrl,
    ytVideoId: state.ytVideoId,
    ytVideoIds: uniqueYtIds,
    reason: state.reason,
    endedAt: state.endedAt,
    version: nextVersion,
  });
  emitToMatch(matchId, 'stream:lifecycle', state);

  const reelsPayload = {
    matchId,
    status: 'ENDED' as const,
    ytVideoId: state.ytVideoId,
    ytVideoIds: uniqueYtIds,
    reason: state.reason,
    endedAt: state.endedAt,
    version: nextVersion,
  };
  emitToReels('reels:stream-ended', reelsPayload);
  emitToReels('stream:ended', reelsPayload);
  emitToReels('reels:lifecycle', state);

  return {
    ended: true,
    state,
    remainingActiveCount: 0,
    endedYtVideoIds: uniqueYtIds,
  };
}

export function scheduleRelayDisconnectGrace(params: {
  matchId: string;
  streamId?: string;
  streamUrl?: string;
  ytVideoId?: string;
  reason?: string;
  graceMs?: number;
}): void {
  const { matchId, streamId, streamUrl, ytVideoId, reason = 'broadcaster_disconnected', graceMs = DEFAULT_DISCONNECT_GRACE_MS } = params;
  if (!matchId) return;
  clearDisconnectGraceTimer(matchId);

  // Immediately pause & notify clients so nobody treats a dropped camera feed as smoothly live
  void pauseMatchStreams(matchId, {
    reason,
    streamId: streamId || null,
    streamUrl: streamUrl || null,
    emitOffline: true,
  });

  const timer = setTimeout(() => {
    disconnectGraceTimers.delete(matchId);
    void (async () => {
      const current = await getMatchStreamLifecycle(matchId);
      if (current && current.status === 'LIVE') {
        // Broadcaster reconnected during grace window
        return;
      }
      await terminateMatchStreams(matchId, {
        reason,
        streamId,
        streamUrl,
        ytVideoId,
        deactivateDbStreams: true,
        checkRemainingStreams: true,
      });
    })();
  }, Math.max(1000, graceMs));

  if (typeof timer.unref === 'function') timer.unref();
  disconnectGraceTimers.set(matchId, timer);
}
