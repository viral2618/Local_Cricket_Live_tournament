export type YtSyncEvent = { ytSeconds: number; score: any; scoredAt: number };
export type YtCommentaryEvent = { id?: string; seq?: number; ytSeconds: number | null; text: string; audioUrl: string; apiAudioUrl?: string; scoredAt?: number; matchId?: string };

const timelines = new Map<string, YtSyncEvent[]>();
const commentaryTimelines = new Map<string, YtCommentaryEvent[]>();
const ytSyncActive = new Map<string, boolean>();
const currentTime = new Map<string, number>();
const lastTickAt = new Map<string, number>();
const listeners = new Map<string, Set<() => void>>();

export function setYtSyncActive(matchId: string, active: boolean) {
  ytSyncActive.set(matchId, active);
  notify(matchId);
}

export function isYtSyncActive(matchId: string): boolean {
  return ytSyncActive.get(matchId) === true;
}

export function setYtCurrentTime(matchId: string, seconds: number) {
  const prev = currentTime.get(matchId);
  currentTime.set(matchId, seconds);
  lastTickAt.set(matchId, Date.now());
  // Server ytSeconds uses integer seconds: only wake sync listeners when the integer second changes
  // (or on the first tick / large seek jump), cutting sub-second listener churn by ~3-4x.
  if (prev === undefined || Math.floor(prev) !== Math.floor(seconds) || Math.abs(seconds - prev) > 1) {
    notify(matchId);
  }
}

export function getYtCurrentTime(matchId: string): number | null {
  return currentTime.has(matchId) ? (currentTime.get(matchId) as number) : null;
}

export function getYtPlayheadAgeMs(matchId: string): number {
  const ts = lastTickAt.get(matchId);
  if (typeof ts !== 'number') return Infinity;
  return Math.max(0, Date.now() - ts);
}

export function isYtPlayheadFresh(matchId: string, maxAgeMs = 4500): boolean {
  return getYtPlayheadAgeMs(matchId) <= maxAgeMs;
}

export function setTimeline(matchId: string, events: YtSyncEvent[]) {
  timelines.set(
    matchId,
    (events || [])
      .filter((e) => typeof e?.ytSeconds === 'number')
      .sort((a, b) => a.ytSeconds - b.ytSeconds),
  );
  notify(matchId);
}

export function pushTimelineEvent(matchId: string, ev: YtSyncEvent) {
  if (!ev || typeof ev.ytSeconds !== 'number') return;
  const arr = timelines.get(matchId) || [];
  const seq = ev.score?.seq;
  if (typeof seq === 'number' && arr.some((x) => x.ytSeconds === ev.ytSeconds && x.score?.seq === seq)) {
    return;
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

export function getEarliestTimelineScore(matchId: string): any | null {
  const arr = timelines.get(matchId);
  if (!arr || arr.length === 0) return null;
  return arr[0]?.score ?? null;
}

export function clearTimeline(matchId: string) {
  timelines.delete(matchId);
  commentaryTimelines.delete(matchId);
  ytSyncActive.delete(matchId);
  currentTime.delete(matchId);
  lastTickAt.delete(matchId);
}

export function clearTimelineOnly(matchId: string) {
  timelines.delete(matchId);
}

export function resolveSyncedScoreAt(matchId: string, t: number): any | null {
  const arr = timelines.get(matchId);
  if (!arr || arr.length === 0) return null;
  let lo = 0, hi = arr.length - 1, ans = -1;
  // Strict comparison (no +0.5s early-reveal window) so delayed viewers never see a ball early
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].ytSeconds <= t) { ans = mid; lo = mid + 1; } else { hi = mid - 1; }
  }
  if (ans < 0) return null;
  return arr[ans].score;
}

export function resolveSyncedScore(matchId: string): any | null {
  const t = currentTime.get(matchId);
  if (t === undefined) return null;
  return resolveSyncedScoreAt(matchId, t);
}

export function setCommentaryTimeline(matchId: string, events: YtCommentaryEvent[]) {
  commentaryTimelines.set(
    matchId,
    (events || [])
      .filter((e) => typeof e?.ytSeconds === 'number')
      .sort((a, b) => (a.ytSeconds as number) - (b.ytSeconds as number)),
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
