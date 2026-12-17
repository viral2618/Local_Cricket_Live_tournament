/**
 * Shared in-memory runtime telemetry for Gullycast API:
 * - Live & peak spectator counts per match
 * - Single active scorer lock per match (prevents dual-scorer overwrites)
 * - Live spectator poll state ("Who will win?")
 * - Ad impression & click counters (for Reports & Sponsor ROI)
 * - Notification deduplication cooldown tracker
 */

export interface ScorerLock {
  socketId: string;
  userId: string;
  email: string;
  name: string;
  claimedAt: number;
}

export interface MatchPollState {
  homeVotes: number;
  awayVotes: number;
  voters: Map<string, 'home' | 'away'>;
}

const matchViewers = new Map<string, Set<string>>();
const matchPeakViewers = new Map<string, number>();
const matchCumulativeViewers = new Map<string, number>();
const scorerLocks = new Map<string, ScorerLock>();
const matchPolls = new Map<string, MatchPollState>();

const adImpressionsByAd = new Map<string, number>();
const adClicksByAd = new Map<string, number>();
const adImpressionsByMatch = new Map<string, number>();
const adClicksByMatch = new Map<string, number>();
let totalAdImpressions = 0;
let totalAdClicks = 0;

const recentNotifications = new Map<string, number>();

export function extractYtVideoId(url?: string | null): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const m = trimmed.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );
  return m ? m[1] : '';
}

// ── Viewers ───────────────────────────────────────────────────────────────

export function addMatchViewer(matchId: string, socketId: string): number {
  if (!matchViewers.has(matchId)) matchViewers.set(matchId, new Set());
  const set = matchViewers.get(matchId)!;
  const isNew = !set.has(socketId);
  set.add(socketId);
  const count = set.size;
  const prevPeak = matchPeakViewers.get(matchId) || 0;
  if (count > prevPeak) matchPeakViewers.set(matchId, count);
  if (isNew) {
    matchCumulativeViewers.set(matchId, (matchCumulativeViewers.get(matchId) || 0) + 1);
  }
  return count;
}

export function removeMatchViewer(matchId: string, socketId: string): number {
  matchViewers.get(matchId)?.delete(socketId);
  return matchViewers.get(matchId)?.size ?? 0;
}

export function getMatchViewerCount(matchId: string): number {
  return matchViewers.get(matchId)?.size ?? 0;
}

export function getMatchPeakViewers(matchId: string): number {
  return Math.max(matchPeakViewers.get(matchId) || 0, getMatchViewerCount(matchId));
}

export function getMatchTotalViewers(matchId: string): number {
  return Math.max(matchCumulativeViewers.get(matchId) || 0, getMatchPeakViewers(matchId));
}

export function getGlobalViewerStats() {
  let liveViewers = 0;
  let totalPeak = 0;
  let totalSessions = 0;
  for (const [, set] of matchViewers) liveViewers += set.size;
  for (const [, peak] of matchPeakViewers) totalPeak += peak;
  for (const [, cum] of matchCumulativeViewers) totalSessions += cum;
  return {
    liveViewers,
    totalPeak,
    totalSessions: Math.max(totalSessions, totalPeak, liveViewers),
  };
}

// ── Single Active Scorer Lock ─────────────────────────────────────────────

export function getScorerLock(matchId: string): ScorerLock | null {
  return scorerLocks.get(matchId) || null;
}

export function setScorerLock(matchId: string, lock: ScorerLock): ScorerLock {
  scorerLocks.set(matchId, lock);
  return lock;
}

export function releaseScorerLocksForSocket(socketId: string): string[] {
  const releasedMatchIds: string[] = [];
  for (const [matchId, lock] of scorerLocks.entries()) {
    if (lock.socketId === socketId) {
      scorerLocks.delete(matchId);
      releasedMatchIds.push(matchId);
    }
  }
  return releasedMatchIds;
}

export function clearScorerLock(matchId: string): void {
  scorerLocks.delete(matchId);
}

// ── Spectator Poll ────────────────────────────────────────────────────────

export function getMatchPoll(matchId: string): { homeVotes: number; awayVotes: number; total: number } {
  const p = matchPolls.get(matchId);
  if (!p) return { homeVotes: 0, awayVotes: 0, total: 0 };
  return { homeVotes: p.homeVotes, awayVotes: p.awayVotes, total: p.homeVotes + p.awayVotes };
}

export function voteMatchPoll(
  matchId: string,
  voterId: string,
  side: 'home' | 'away'
): { homeVotes: number; awayVotes: number; total: number } {
  if (!matchPolls.has(matchId)) {
    matchPolls.set(matchId, { homeVotes: 0, awayVotes: 0, voters: new Map() });
  }
  const poll = matchPolls.get(matchId)!;
  const prev = poll.voters.get(voterId);
  if (prev === side) {
    return getMatchPoll(matchId);
  }
  if (prev === 'home') poll.homeVotes = Math.max(0, poll.homeVotes - 1);
  if (prev === 'away') poll.awayVotes = Math.max(0, poll.awayVotes - 1);
  poll.voters.set(voterId, side);
  if (side === 'home') poll.homeVotes += 1;
  else poll.awayVotes += 1;
  // Cap voter map size to avoid unbounded memory growth
  if (poll.voters.size > 10000) {
    const firstKey = poll.voters.keys().next().value;
    if (firstKey) poll.voters.delete(firstKey);
  }
  return getMatchPoll(matchId);
}

export function resetMatchPoll(matchId: string): void {
  matchPolls.delete(matchId);
}

// ── Ad Impressions & Clicks ───────────────────────────────────────────────

export function recordAdImpression(adId: string, matchId?: string | null): void {
  totalAdImpressions += 1;
  adImpressionsByAd.set(adId, (adImpressionsByAd.get(adId) || 0) + 1);
  if (matchId) {
    adImpressionsByMatch.set(matchId, (adImpressionsByMatch.get(matchId) || 0) + 1);
  }
}

export function recordAdClick(adId: string, matchId?: string | null): void {
  totalAdClicks += 1;
  adClicksByAd.set(adId, (adClicksByAd.get(adId) || 0) + 1);
  if (matchId) {
    adClicksByMatch.set(matchId, (adClicksByMatch.get(matchId) || 0) + 1);
  }
}

export function getAdTelemetry(matchId?: string) {
  if (matchId) {
    return {
      views: adImpressionsByMatch.get(matchId) || 0,
      taps: adClicksByMatch.get(matchId) || 0,
    };
  }
  return {
    views: totalAdImpressions,
    taps: totalAdClicks,
  };
}

// ── Notification Dedup Cooldown ───────────────────────────────────────────

export function isDuplicateNotification(key: string, cooldownMs = 120_000): boolean {
  const now = Date.now();
  const prev = recentNotifications.get(key);
  if (prev && now - prev < cooldownMs) return true;
  recentNotifications.set(key, now);
  if (recentNotifications.size > 2000) {
    for (const [k, ts] of recentNotifications.entries()) {
      if (now - ts > cooldownMs * 2) recentNotifications.delete(k);
    }
  }
  return false;
}
