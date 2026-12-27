export type YtSyncEvent = { ytSeconds: number; score: any; scoredAt: number };
export type YtCommentaryEvent = {
  id?: string;
  seq?: number;
  ytSeconds: number | null;
  text: string;
  audioUrl: string;
  apiAudioUrl?: string;
  scoredAt?: number;
  matchId?: string;
  momentTag?: string;
  excitement?: string;
};

export interface ServerSyncAnchor {
  matchId?: string;
  mode?: 'yt' | 'hls' | 'live';
  serverNowMs?: number;
  epochMs?: number | null;
  delaySec?: number;
  targetVideoSec?: number | null;
  paused?: boolean;
  frozenSec?: number | null;
  cleared?: boolean;
}

interface StoredSyncAnchor {
  mode: 'yt' | 'hls' | 'live';
  epochMs: number | null;
  delaySec: number;
  serverOffsetMs: number;
  updatedAtMs: number;
  paused: boolean;
  frozenSec: number | null;
}

interface PlayheadState {
  seconds: number;
  updatedAtMs: number;
  paused: boolean;
  buffering: boolean;
  rate: number;
  source: 'yt' | 'hls';
}

const timelines = new Map<string, YtSyncEvent[]>();
const commentaryTimelines = new Map<string, YtCommentaryEvent[]>();
const ytSyncActive = new Map<string, boolean>();
const syncAnchors = new Map<string, StoredSyncAnchor>();
const playheads = new Map<string, PlayheadState>();
const listeners = new Map<string, Set<() => void>>();

// Cap extrapolation window when iframe stops emitting infoDelivery temporarily while playing
const MAX_PLAYING_EXTRAPOLATION_SEC = 18;

export function setYtSyncActive(matchId: string, active: boolean) {
  ytSyncActive.set(matchId, active);
  notify(matchId);
}

export function isYtSyncActive(matchId: string): boolean {
  return ytSyncActive.get(matchId) === true;
}

export function setServerSyncAnchor(matchId: string, anchor: ServerSyncAnchor) {
  if (!matchId || !anchor) return;
  const now = Date.now();
  const prev = syncAnchors.get(matchId);
  if (anchor.cleared) {
    syncAnchors.set(matchId, {
      mode: anchor.mode ?? prev?.mode ?? 'yt',
      epochMs: null,
      delaySec: typeof anchor.delaySec === 'number' && Number.isFinite(anchor.delaySec) && anchor.delaySec >= 0 ? anchor.delaySec : (prev?.delaySec ?? 0),
      serverOffsetMs: typeof anchor.serverNowMs === 'number' && Number.isFinite(anchor.serverNowMs) ? anchor.serverNowMs - now : (prev?.serverOffsetMs ?? 0),
      updatedAtMs: now,
      paused: false,
      frozenSec: null,
    });
    notify(matchId);
    return;
  }
  const serverOffsetMs =
    typeof anchor.serverNowMs === 'number' && Number.isFinite(anchor.serverNowMs)
      ? anchor.serverNowMs - now
      : prev?.serverOffsetMs ?? 0;
  const paused = anchor.paused !== undefined ? Boolean(anchor.paused) : (prev?.paused ?? false);
  const frozenSec =
    typeof anchor.frozenSec === 'number' && Number.isFinite(anchor.frozenSec)
      ? Math.max(0, anchor.frozenSec)
      : paused
        ? (prev?.frozenSec ?? null)
        : null;
  const epochMs =
    anchor.epochMs === null
      ? null
      : typeof anchor.epochMs === 'number' && Number.isFinite(anchor.epochMs)
        ? anchor.epochMs
        : prev?.epochMs ?? null;
  const delaySec =
    typeof anchor.delaySec === 'number' && Number.isFinite(anchor.delaySec) && anchor.delaySec >= 0
      ? anchor.delaySec
      : prev?.delaySec ?? 0;
  const mode = anchor.mode ?? prev?.mode ?? 'yt';
  syncAnchors.set(matchId, { mode, epochMs, delaySec, serverOffsetMs, updatedAtMs: now, paused, frozenSec });
  if (mode === 'yt' && (epochMs !== null || paused)) {
    ytSyncActive.set(matchId, true);
  }
  notify(matchId);
}

export function getServerSyncAnchor(matchId: string): StoredSyncAnchor | null {
  return syncAnchors.get(matchId) ?? null;
}

export function isPlaybackFrozen(matchId: string): boolean {
  const ph = playheads.get(matchId);
  if (ph && (ph.paused || ph.buffering)) return true;
  const anchor = syncAnchors.get(matchId);
  if (anchor?.paused) return true;
  return false;
}

/**
 * Canonical room live video second (server-clock-adjusted so every device agrees
 * on the exact same moment regardless of phone clock skew). Holds steady when paused.
 */
export function getRoomLiveVideoSec(matchId: string): number | null {
  const anchor = syncAnchors.get(matchId);
  if (!anchor) return null;
  if (anchor.paused && typeof anchor.frozenSec === 'number') {
    return Math.max(0, anchor.frozenSec);
  }
  if (anchor.epochMs === null) return null;
  const serverNow = Date.now() + anchor.serverOffsetMs;
  return Math.max(0, (serverNow - anchor.epochMs) / 1000);
}

const PLAYHEAD_SS_PREFIX = 'gc_playhead_';
const VIEWER_ID_SS_KEY = 'gc_viewer_id';
const lastSavedSec = new Map<string, number>();

export function getViewerId(): string {
  if (typeof window === 'undefined') return '';
  try {
    let id = sessionStorage.getItem(VIEWER_ID_SS_KEY) || '';
    if (!id) {
      id = `v_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      sessionStorage.setItem(VIEWER_ID_SS_KEY, id);
    }
    return id;
  } catch {
    return '';
  }
}

export function getSavedPlayhead(matchId: string): { videoSec: number; updatedAt: number } | null {
  if (!matchId || typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(`${PLAYHEAD_SS_PREFIX}${matchId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.videoSec === 'number' &&
      Number.isFinite(parsed.videoSec) &&
      typeof parsed.updatedAt === 'number' &&
      Date.now() - parsed.updatedAt <= 90_000
    ) {
      return parsed;
    }
  } catch {}
  return null;
}

function savePlayheadToSession(matchId: string, seconds: number) {
  if (typeof window === 'undefined' || !matchId) return;
  const rounded = Math.floor(seconds);
  if (lastSavedSec.get(matchId) === rounded) return;
  lastSavedSec.set(matchId, rounded);
  try {
    sessionStorage.setItem(
      `${PLAYHEAD_SS_PREFIX}${matchId}`,
      JSON.stringify({ videoSec: Math.round(seconds * 10) / 10, updatedAt: Date.now() }),
    );
  } catch {}
}

export function setYtCurrentTime(matchId: string, seconds: number, source: 'yt' | 'hls' = 'yt') {
  if (!Number.isFinite(seconds) || seconds < 0) return;
  const now = Date.now();
  const prev = playheads.get(matchId);
  // If currentTime is actively advancing, clear any stuck paused/buffering flag
  // (YouTube embeds occasionally emit polled currentTime without a fresh playerState=1).
  const isAdvancing = Boolean(prev && now - prev.updatedAtMs <= 10_000 && seconds - prev.seconds >= 0.15);
  playheads.set(matchId, {
    seconds,
    updatedAtMs: now,
    paused: isAdvancing ? false : (prev?.paused ?? false),
    buffering: isAdvancing ? false : (prev?.buffering ?? false),
    rate: prev?.rate ?? 1,
    source,
  });
  savePlayheadToSession(matchId, seconds);
  // Notify sync listeners at 0.25s steps, on first tick, or on seek jumps (>0.5s)
  if (!prev || Math.floor(prev.seconds * 4) !== Math.floor(seconds * 4) || Math.abs(seconds - prev.seconds) > 0.5) {
    notify(matchId);
  }
}

export function setYtPlaybackState(
  matchId: string,
  state: { paused?: boolean; buffering?: boolean; rate?: number; seconds?: number; source?: 'yt' | 'hls' },
) {
  const now = Date.now();
  const prev = playheads.get(matchId);
  // If we were previously playing and are now pausing/buffering, snapshot the extrapolated position first
  const currentEst = getEffectivePlayheadFromState(prev, now);
  const nextSeconds =
    typeof state.seconds === 'number' && Number.isFinite(state.seconds) && state.seconds >= 0
      ? state.seconds
      : currentEst ?? prev?.seconds;
  if (nextSeconds === undefined) return;
  const next: PlayheadState = {
    seconds: nextSeconds,
    updatedAtMs: now,
    paused: state.paused ?? prev?.paused ?? false,
    buffering: state.buffering ?? prev?.buffering ?? false,
    rate: typeof state.rate === 'number' && Number.isFinite(state.rate) && state.rate > 0 ? state.rate : prev?.rate ?? 1,
    source: state.source ?? prev?.source ?? 'yt',
  };
  playheads.set(matchId, next);
  notify(matchId);
}

function getEffectivePlayheadFromState(state: PlayheadState | undefined, nowMs: number): number | null {
  if (!state) return null;
  if (state.paused || state.buffering) {
    // Freeze score & commentary on exact frame while paused or buffering
    return state.seconds;
  }
  const elapsedSec = Math.max(0, (nowMs - state.updatedAtMs) / 1000);
  const clampedElapsed = Math.min(MAX_PLAYING_EXTRAPOLATION_SEC, elapsedSec);
  return Math.max(0, state.seconds + clampedElapsed * state.rate);
}

/**
 * Single source of truth playhead shared by Scoreboard, ScoreHistory AND Commentary:
 * 1) Real video playhead (frozen on pause/buffer, smoothly extrapolated between iframe ticks)
 * 2) If iframe hasn't ticked yet on boot, falls back to server-canonical room live video second
 */
export function getEffectivePlayhead(matchId: string): number | null {
  const now = Date.now();
  const ph = playheads.get(matchId);
  if (ph) {
    const est = getEffectivePlayheadFromState(ph, now);
    if (est !== null) return est;
  }
  const roomLive = getRoomLiveVideoSec(matchId);
  if (roomLive !== null) {
    // Restore viewer's own last position from sessionStorage only when near live edge
    const saved = getSavedPlayhead(matchId);
    if (saved && roomLive - saved.videoSec <= 8 && saved.videoSec <= roomLive + 1) {
      return saved.videoSec;
    }
    return roomLive;
  }
  return null;
}

export function getYtCurrentTime(matchId: string): number | null {
  const ph = playheads.get(matchId);
  return ph ? ph.seconds : null;
}

export function getYtPlayheadAgeMs(matchId: string): number {
  const ph = playheads.get(matchId);
  if (!ph) return Infinity;
  return Math.max(0, Date.now() - ph.updatedAtMs);
}

export function isYtPlayheadFresh(matchId: string, maxAgeMs = 15000): boolean {
  const ph = playheads.get(matchId);
  if (!ph) return false;
  if (ph.paused || ph.buffering) return true; // Intentionally held at exact frame
  return Math.max(0, Date.now() - ph.updatedAtMs) <= maxAgeMs;
}

export function getSyncLagSec(matchId: string): number | null {
  const roomLive = getRoomLiveVideoSec(matchId);
  const cur = getEffectivePlayhead(matchId);
  if (roomLive === null || cur === null) return null;
  return Math.max(0, roomLive - cur);
}

export function setTimeline(matchId: string, events: YtSyncEvent[]) {
  timelines.set(
    matchId,
    (events || [])
      .filter((e) => typeof e?.ytSeconds === 'number')
      .sort((a, b) => a.ytSeconds - b.ytSeconds || (a.score?.seq ?? 0) - (b.score?.seq ?? 0)),
  );
  notify(matchId);
}

export function pushTimelineEvent(matchId: string, ev: YtSyncEvent) {
  if (!ev || typeof ev.ytSeconds !== 'number') return;
  const arr = timelines.get(matchId) || [];
  const seq = ev.score?.seq;
  if (typeof seq === 'number') {
    const dupIdx = arr.findIndex((x) => x.ytSeconds === ev.ytSeconds && x.score?.seq === seq);
    if (dupIdx >= 0) {
      const prevScore = arr[dupIdx].score;
      const nextScore = ev.score;
      if (
        prevScore?.bowlerName !== nextScore?.bowlerName ||
        prevScore?.batter1Name !== nextScore?.batter1Name ||
        prevScore?.batter2Name !== nextScore?.batter2Name ||
        prevScore?.pendingBowler !== nextScore?.pendingBowler ||
        prevScore?.matchOver !== nextScore?.matchOver
      ) {
        arr[dupIdx] = ev;
        timelines.set(matchId, arr);
        notify(matchId);
      }
      return;
    }
  }
  arr.push(ev);
  if (arr.length > 400) arr.splice(0, arr.length - 400);
  arr.sort((a, b) => a.ytSeconds - b.ytSeconds || (a.score?.seq ?? 0) - (b.score?.seq ?? 0));
  timelines.set(matchId, arr);
  notify(matchId);
}

export function hasTimeline(matchId: string): boolean {
  const arr = timelines.get(matchId);
  return !!arr && arr.length > 0;
}

export function getLatestTimelineYtSeconds(matchId: string): number | null {
  const arr = timelines.get(matchId);
  if (!arr || arr.length === 0) return null;
  const last = arr[arr.length - 1];
  return typeof last?.ytSeconds === 'number' ? last.ytSeconds : null;
}

export function getTimelineEvents(matchId: string): YtSyncEvent[] {
  return timelines.get(matchId) || [];
}

export function getEarliestTimelineEntry(matchId: string): YtSyncEvent | null {
  const arr = timelines.get(matchId);
  if (!arr || arr.length === 0) return null;
  return arr[0] ?? null;
}

export function getEarliestTimelineScore(matchId: string): any | null {
  const arr = timelines.get(matchId);
  if (!arr || arr.length === 0) return null;
  return arr[0]?.score ?? null;
}

export function clearTimeline(matchId: string) {
  timelines.delete(matchId);
  commentaryTimelines.delete(matchId);
  ytSyncActive.delete(matchId);
  syncAnchors.delete(matchId);
  playheads.delete(matchId);
  notify(matchId);
}

export function clearTimelineOnly(matchId: string) {
  timelines.delete(matchId);
  commentaryTimelines.delete(matchId);
  notify(matchId);
}

export function resolveSyncedScoreAt(matchId: string, t: number): any | null {
  const arr = timelines.get(matchId);
  if (!arr || arr.length === 0) return null;
  let lo = 0, hi = arr.length - 1, ans = -1;
  // Strict comparison so delayed viewers never see a ball/wicket early
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].ytSeconds <= t) { ans = mid; lo = mid + 1; } else { hi = mid - 1; }
  }
  if (ans < 0) return null;
  return arr[ans].score;
}

export function resolveSyncedScore(matchId: string): any | null {
  const t = getEffectivePlayhead(matchId);
  if (t === null) return null;
  return resolveSyncedScoreAt(matchId, t);
}

export function setCommentaryTimeline(matchId: string, events: YtCommentaryEvent[]) {
  commentaryTimelines.set(
    matchId,
    (events || [])
      .filter((e) => typeof e?.ytSeconds === 'number')
      .sort((a, b) => (a.ytSeconds as number) - (b.ytSeconds as number) || (a.seq ?? 0) - (b.seq ?? 0)),
  );
  notify(matchId);
}

export function pushCommentaryEvent(matchId: string, ev: YtCommentaryEvent) {
  if (!ev || typeof ev.ytSeconds !== 'number') return;
  const arr = commentaryTimelines.get(matchId) || [];
  const exists = ev.id
    ? arr.some((x) => x.id === ev.id)
    : arr.some((x) => x.ytSeconds === ev.ytSeconds && x.audioUrl === ev.audioUrl);
  if (exists) return;
  arr.push(ev);
  if (arr.length > 200) arr.splice(0, arr.length - 200);
  arr.sort((a, b) => (a.ytSeconds as number) - (b.ytSeconds as number) || (a.seq ?? 0) - (b.seq ?? 0));
  commentaryTimelines.set(matchId, arr);
  notify(matchId);
}

export function hasCommentaryTimeline(matchId: string): boolean {
  const arr = commentaryTimelines.get(matchId);
  return !!arr && arr.length > 0;
}

export function getLatestCommentaryYtSeconds(matchId: string): number | null {
  const arr = commentaryTimelines.get(matchId);
  if (!arr || arr.length === 0) return null;
  const last = arr[arr.length - 1];
  return typeof last?.ytSeconds === 'number' ? last.ytSeconds : null;
}

export function resolveSyncedCommentaryAt(matchId: string, t: number): YtCommentaryEvent | null {
  const arr = commentaryTimelines.get(matchId);
  if (!arr || arr.length === 0) return null;
  let lo = 0, hi = arr.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((arr[mid].ytSeconds as number) <= t) { ans = mid; lo = mid + 1; } else { hi = mid - 1; }
  }
  if (ans < 0) return null;
  return arr[ans];
}

function notify(matchId: string) {
  const ls = listeners.get(matchId);
  if (ls) ls.forEach((fn) => fn());
}

export function subscribeYtSync(matchId: string, fn: () => void) {
  if (!listeners.has(matchId)) listeners.set(matchId, new Set());
  listeners.get(matchId)!.add(fn);
  return () => { listeners.get(matchId)?.delete(fn); };
}
