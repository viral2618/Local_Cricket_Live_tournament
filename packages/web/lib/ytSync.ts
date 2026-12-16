export type YtSyncEvent = { ytSeconds: number; score: any; scoredAt: number };

const timelines = new Map<string, YtSyncEvent[]>();
const currentTime = new Map<string, number>();
const listeners = new Map<string, Set<() => void>>();

export function setYtCurrentTime(matchId: string, seconds: number) {
  currentTime.set(matchId, seconds);
  const ls = listeners.get(matchId);
  if (ls) ls.forEach((fn) => fn());
}

export function getYtCurrentTime(matchId: string): number | null {
  return currentTime.has(matchId) ? (currentTime.get(matchId) as number) : null;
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
  arr.push(ev);
  if (arr.length > 400) arr.splice(0, arr.length - 400);
  arr.sort((a, b) => a.ytSeconds - b.ytSeconds);
  timelines.set(matchId, arr);
  notify(matchId);
}

export function hasTimeline(matchId: string): boolean {
  const arr = timelines.get(matchId);
  return !!arr && arr.length > 0;
}

export function clearTimeline(matchId: string) {
  timelines.delete(matchId);
  currentTime.delete(matchId);
}

export function resolveSyncedScoreAt(matchId: string, t: number): any | null {
  const arr = timelines.get(matchId);
  if (!arr || arr.length === 0) return null;
  let lo = 0, hi = arr.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].ytSeconds <= t + 0.5) { ans = mid; lo = mid + 1; } else { hi = mid - 1; }
  }
  if (ans < 0) return null;
  return arr[ans].score;
}

export function resolveSyncedScore(matchId: string): any | null {
  const t = currentTime.get(matchId);
  if (t === undefined) return null;
  return resolveSyncedScoreAt(matchId, t);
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
