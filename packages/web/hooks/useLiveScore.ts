'use client';
import { useEffect, useState, useRef } from 'react';
import { Socket } from 'socket.io-client';
import { appSocket } from '@/lib/appSocket';
import { getAdaptivePollMs } from '@/lib/perf';
import type { MatchScore } from '../lib/scoring';
import {
  setTimeline, pushTimelineEvent, resolveSyncedScoreAt,
  subscribeYtSync, hasTimeline, getEarliestTimelineEntry,
  getEffectivePlayhead, setServerSyncAnchor, clearTimelineOnly,
  getServerSyncAnchor, getSyncLagSec, isYtPlayheadFresh,
  type ServerSyncAnchor,
} from '@/lib/ytSync';

export type { MatchScore };

const SCORE_CACHE_PREFIX = 'gc:score:';
const SCORER_CACHE_PREFIX = 'gc:scorer-score:';
const LOCAL_SCORE_EVENT = 'gc:local-score';
const SCORER_SCORE_EVENT = 'gc:scorer-score-event';

export function isMeaningfulScore(s: Partial<MatchScore> | null | undefined): boolean {
  if (!s || typeof s !== 'object') return false;
  return Boolean(
    (s.runs ?? 0) > 0 ||
    (s.wickets ?? 0) > 0 ||
    (s.overs ?? 0) > 0 ||
    (s.inning ?? 1) > 1 ||
    (typeof s.battingTeam === 'string' && s.battingTeam.trim() !== '') ||
    (typeof s.batter1Name === 'string' && s.batter1Name.trim() !== '') ||
    (typeof s.bowlerName === 'string' && s.bowlerName.trim() !== '') ||
    (Array.isArray(s.lastBalls) && s.lastBalls.length > 0)
  );
}

export function readCachedScore(matchId: string, watchMode = false): MatchScore | null {
  if (typeof window === 'undefined' || !matchId) return null;
  try {
    const key = watchMode ? `${SCORE_CACHE_PREFIX}watch:${matchId}` : `${SCORE_CACHE_PREFIX}${matchId}`;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as MatchScore) : null;
  } catch {
    return null;
  }
}

export function writeCachedScore(matchId: string, score: MatchScore, watchMode = false) {
  if (typeof window === 'undefined' || !matchId) return;
  try {
    const key = watchMode ? `${SCORE_CACHE_PREFIX}watch:${matchId}` : `${SCORE_CACHE_PREFIX}${matchId}`;
    window.localStorage.setItem(key, JSON.stringify(score));
    if (!watchMode) {
      window.dispatchEvent(new CustomEvent(LOCAL_SCORE_EVENT, { detail: { matchId, score } }));
    }
  } catch {}
}

/** Writes admin scorer draft score separately so it NEVER leaks into public /watch tabs or bypasses No-Spoiler mode. */
export function writeScorerCachedScore(matchId: string, score: MatchScore) {
  if (typeof window === 'undefined' || !matchId) return;
  try {
    window.localStorage.setItem(`${SCORER_CACHE_PREFIX}${matchId}`, JSON.stringify(score));
    window.dispatchEvent(new CustomEvent(SCORER_SCORE_EVENT, { detail: { matchId, score } }));
  } catch {}
}

export function clearCachedScore(matchId: string) {
  if (typeof window === 'undefined' || !matchId) return;
  try {
    window.localStorage.removeItem(`${SCORE_CACHE_PREFIX}${matchId}`);
    window.localStorage.removeItem(`${SCORE_CACHE_PREFIX}watch:${matchId}`);
    window.localStorage.removeItem(`${SCORER_CACHE_PREFIX}${matchId}`);
    window.localStorage.removeItem(`gc:scorer-ui:${matchId}`);
  } catch {}
}

// Shared socket per matchId - ref counted, safe disconnect
const sockets = new Map<string, { socket: Socket; refs: number }>();

export function acquireMatchSocket(matchId: string): Socket {
  const API = process.env.NEXT_PUBLIC_API_URL || '';
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!matchId || !uuidRegex.test(matchId)) {
    throw new Error(`Invalid matchId: ${matchId}`);
  }
  if (!sockets.has(matchId)) {
    const socket = appSocket(API);
    socket.on('connect', () => socket.emit('join:match', matchId));
    sockets.set(matchId, { socket, refs: 0 });
  }
  sockets.get(matchId)!.refs++;
  return sockets.get(matchId)!.socket;
}

export function releaseMatchSocket(matchId: string) {
  const entry = sockets.get(matchId);
  if (!entry) return;
  entry.refs = Math.max(0, entry.refs - 1);
  if (entry.refs === 0) {
    entry.socket.disconnect();
    sockets.delete(matchId);
  }
}

export function useLiveScore(matchId: string, opts?: { syncToVideo?: boolean; scorerMode?: boolean }) {
  // Hybrid mode on watch page: hydrate instant live score immediately,
  // then smoothly sync to YouTube playhead whenever video ticks are fresh.
  const syncToVideo = opts?.syncToVideo === true;
  const scorerMode = opts?.scorerMode === true;
  const [score, setScore] = useState<MatchScore | null>(() => readCachedScore(matchId, syncToVideo));
  const mountedMatchRef = useRef<string | null>(null);
  const currentScoreRef = useRef<MatchScore | null>(score);
  useEffect(() => {
    currentScoreRef.current = score;
  }, [score]);

  useEffect(() => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) return;

    const isInitialForMatch = mountedMatchRef.current !== matchId;
    mountedMatchRef.current = matchId;

    const cached = isInitialForMatch ? readCachedScore(matchId, syncToVideo) : null;
    if (cached && isMeaningfulScore(cached)) {
      setScore(cached);
    }

    const socket = acquireMatchSocket(matchId);
    let syncMode = false;
    let spoilerActive = false;
    // On mode toggle (Real-Time <-> Video-Sync), keep in-memory valid score ONLY as a visual placeholder
    // while fresh authoritative server state loads — never lock latestLive to stale localStorage cache.
    const existingMem = currentScoreRef.current;
    let latestLive: MatchScore | null =
      cached && isMeaningfulScore(cached)
        ? cached
        : existingMem && isMeaningfulScore(existingMem) && !syncToVideo
          ? null
          : existingMem && isMeaningfulScore(existingMem)
            ? existingMem
            : null;
    let active = true;

    const commitScore = (s: MatchScore, opts?: { allowBlank?: boolean }) => {
      if (!active) return;
      if (!opts?.allowBlank && !isMeaningfulScore(s) && latestLive && isMeaningfulScore(latestLive)) {
        return;
      }
      setScore((prev) => {
        if (prev === s) return prev;
        if (
          prev &&
          prev.seq === s.seq &&
          prev.runs === s.runs &&
          prev.wickets === s.wickets &&
          prev.overs === s.overs &&
          prev.inning === s.inning &&
          prev.target === s.target &&
          prev.battingTeam === s.battingTeam &&
          prev.bowlingTeam === s.bowlingTeam &&
          prev.batter1Name === s.batter1Name &&
          prev.batter1Runs === s.batter1Runs &&
          prev.batter1Balls === s.batter1Balls &&
          prev.batter1Fours === s.batter1Fours &&
          prev.batter1Sixes === s.batter1Sixes &&
          prev.batter2Name === s.batter2Name &&
          prev.batter2Runs === s.batter2Runs &&
          prev.batter2Balls === s.batter2Balls &&
          prev.batter2Fours === s.batter2Fours &&
          prev.batter2Sixes === s.batter2Sixes &&
          prev.bowlerName === s.bowlerName &&
          prev.bowlerOvers === s.bowlerOvers &&
          prev.bowlerRuns === s.bowlerRuns &&
          prev.bowlerWickets === s.bowlerWickets &&
          prev.pendingBatterSlot === s.pendingBatterSlot &&
          prev.pendingBowler === s.pendingBowler &&
          prev.freeHit === s.freeHit &&
          prev.legalBalls === s.legalBalls &&
          prev.extras === s.extras &&
          prev.matchOver === s.matchOver &&
          prev.isInningOver === s.isInningOver &&
          prev.lastWicket === s.lastWicket &&
          (prev.lastBalls?.length ?? 0) === (s.lastBalls?.length ?? 0) &&
          (prev.lastBalls || []).every((b, idx) => b === s.lastBalls?.[idx])
        ) {
          return prev;
        }
        return s;
      });
      if (isMeaningfulScore(s)) {
        try {
          const cacheKey = syncToVideo ? `${SCORE_CACHE_PREFIX}watch:${matchId}` : `${SCORE_CACHE_PREFIX}${matchId}`;
          window.localStorage.setItem(cacheKey, JSON.stringify(s));
        } catch {}
      }
    };

    const canUsePlayheadSync = (): number | null => {
      if (!syncToVideo || !syncMode || !hasTimeline(matchId)) return null;
      // Unified broadcast playhead: smoothly extrapolates while playing, freezes while paused/buffering,
      // and NEVER drops late/rewound viewers (>90s behind) into future spoiler scores!
      return getEffectivePlayhead(matchId);
    };

    const apply = () => {
      const t = canUsePlayheadSync();
      if (t !== null) {
        const synced = resolveSyncedScoreAt(matchId, t);
        if (synced && isMeaningfulScore(synced)) {
          commitScore(synced);
          return;
        }
        // Playhead IS valid and timeline IS populated, so video simply hasn't reached
        // the first scored event yet: hold a clean 0/0 pre-ball state (zero spoiler),
        // UNLESS the viewer is right at live edge, playhead is stale, and an uncalibrated timestamp jumped far ahead.
        const earliest = getEarliestTimelineEntry(matchId);
        if (earliest?.score) {
          const eScore = earliest.score as MatchScore;
          const leadSec = earliest.ytSeconds - t;
          const anchorDelay = getServerSyncAnchor(matchId)?.delaySec ?? 10;
          const syncLag = getSyncLagSec(matchId);
          const atLiveEdge = syncLag === null || syncLag <= 15;
          const implausibleFutureJump =
            atLiveEdge &&
            !isYtPlayheadFresh(matchId, 10000) &&
            leadSec > Math.max(45, anchorDelay + 25);
          if (implausibleFutureJump && latestLive && isMeaningfulScore(latestLive)) {
            commitScore(latestLive);
            return;
          }
          const isFuture = leadSec > 0.5;
          const hasAction = (eScore.runs ?? 0) > 0 || (eScore.wickets ?? 0) > 0 || (eScore.overs ?? 0) > 0;
          if (isFuture && hasAction) {
            commitScore(
              {
                ...eScore,
                runs: 0,
                wickets: 0,
                overs: 0,
                inning: 1,
                target: null,
                batter1Runs: 0,
                batter1Balls: 0,
                batter1Fours: 0,
                batter1Sixes: 0,
                batter2Runs: 0,
                batter2Balls: 0,
                batter2Fours: 0,
                batter2Sixes: 0,
                bowlerOvers: 0,
                bowlerRuns: 0,
                bowlerWickets: 0,
                lastBalls: [],
                crr: 0,
                rrr: 0,
                partnership: 0,
                partnershipBalls: 0,
                last5OversRuns: 0,
                lastWicket: '',
                matchOver: false,
                isInningOver: false,
                seq: 0,
              },
              { allowBlank: true },
            );
          } else {
            commitScore(eScore, { allowBlank: !isMeaningfulScore(eScore) });
          }
        }
        return;
      }
      // In synced YT mode, wait for timeline instead of spoiling raw un-delayed future score
      if (syncToVideo && syncMode && !hasTimeline(matchId) && getServerSyncAnchor(matchId)?.mode === 'yt') {
        if (latestLive && !isMeaningfulScore(latestLive)) {
          commitScore(latestLive, { allowBlank: true });
        }
        return;
      }
      // Fallback ONLY when non-synced view or non-YT stream
      if (latestLive) {
        commitScore(latestLive, { allowBlank: !isMeaningfulScore(latestLive) });
      }
    };

    const hydrateHttp = () => {
      const API = process.env.NEXT_PUBLIC_API_URL || '';
      fetch(`${API}/api/matches/${matchId}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((m) => {
          if (!active || !m) return;
          // On the Watch page, seed server sync anchor & use video-synced score so reload never spoils ahead
          if (syncToVideo && m.sync_state && typeof m.sync_state === 'object') {
            setServerSyncAnchor(matchId, m.sync_state as ServerSyncAnchor);
            if (m.sync_state.mode === 'yt' || m.sync_state.mode === 'hls') {
              syncMode = true;
            }
          }
          const candidate = syncToVideo && m.sync_state?.mode === 'yt'
            ? (m.synced_score ?? null)
            : (m.live_score ?? null);
          if (!candidate || typeof candidate !== 'object') {
            if (syncToVideo && m.sync_state?.mode === 'yt') apply();
            return;
          }
          const serverSpoilerDelay = Number(m.spoiler_delay_sec ?? m.sync_state?.spoilerDelaySec ?? 0);
          if (Number.isFinite(serverSpoilerDelay) && serverSpoilerDelay > 0) {
            spoilerActive = true;
          } else {
            spoilerActive = false;
          }
          const dbScore = candidate as MatchScore;
          const dbMeaningful = isMeaningfulScore(dbScore);
          const liveMeaningful = latestLive ? isMeaningfulScore(latestLive) : false;
          // Under Admin No-Spoiler mode, always trust the server's delayed public score for viewers.
          // For the scorer panel (scorerMode), never let an older delayed score overwrite a newer local score.
          if (spoilerActive && !scorerMode) {
            latestLive = dbScore;
            commitScore(dbScore, { allowBlank: !dbMeaningful });
            return;
          }
          if (!dbMeaningful && liveMeaningful) return;
          if (syncToVideo && m.sync_state?.mode === 'yt') {
            latestLive = dbScore;
            commitScore(dbScore, { allowBlank: !dbMeaningful });
            apply();
            return;
          }
          // In viewer Real-Time mode, fresh server live_score is always authoritative
          // (never let a stale localStorage seq block or pin the display at an older score like 1/0).
          if (!syncToVideo && !scorerMode) {
            latestLive = dbScore;
            commitScore(dbScore, { allowBlank: !dbMeaningful });
            return;
          }
          if (!latestLive || (dbMeaningful && !liveMeaningful) || (dbScore.seq ?? 0) >= (latestLive.seq ?? 0)) {
            latestLive = dbScore;
            apply();
          }
        })
        .catch(() => {});
    };

    const onSpoilerState = (payload: { matchId?: string; delaySec?: number }) => {
      if (payload?.matchId && payload.matchId !== matchId) return;
      spoilerActive = Number(payload?.delaySec ?? 0) > 0;
    };

    const onScorerScore = (s: MatchScore) => {
      if (!scorerMode || !s || typeof s !== 'object') return;
      latestLive = s;
      commitScore(s, { allowBlank: !isMeaningfulScore(s) });
    };

    const onScore = (s: MatchScore) => {
      if (!s || typeof s !== 'object') return;
      if (scorerMode && latestLive && isMeaningfulScore(latestLive) && (s.seq ?? 0) < (latestLive.seq ?? 0)) {
        return;
      }
      if (!spoilerActive && !isMeaningfulScore(s) && latestLive && isMeaningfulScore(latestLive)) {
        return;
      }
      latestLive = s;
      // Do not flash un-delayed raw score if we already know this is a delayed YouTube stream
      if (syncToVideo && syncMode && getServerSyncAnchor(matchId)?.mode === 'yt') {
        if (hasTimeline(matchId)) apply();
        return;
      }
      if (spoilerActive && !scorerMode) {
        commitScore(s, { allowBlank: !isMeaningfulScore(s) });
        return;
      }
      apply();
    };

    const onResetDone = (payload: { matchId?: string }) => {
      if (payload?.matchId && payload.matchId !== matchId) return;
      clearCachedScore(matchId);
      clearTimelineOnly(matchId);
      latestLive = null;
      if (!syncToVideo) {
        setScore((prev) => prev ? {
          ...prev,
          battingTeam: '', bowlingTeam: '',
          runs: 0, wickets: 0, overs: 0, inning: 1, target: null,
          batter1Name: '', batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0,
          batter2Name: '', batter2Runs: 0, batter2Balls: 0, batter2Fours: 0, batter2Sixes: 0,
          bowlerName: '', bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0,
          lastBalls: [], crr: 0, rrr: 0, partnership: 0, partnershipBalls: 0,
          last5OversRuns: 0, lastWicket: '', tossInfo: '',
        } : prev);
      } else {
        setScore(null);
      }
    };

    const onLocalScore = (ev: Event) => {
      if (syncToVideo || spoilerActive) return;
      const detail = (ev as CustomEvent<{ matchId: string; score: MatchScore }>).detail;
      if (!detail || detail.matchId !== matchId) return;
      latestLive = detail.score;
      setScore(detail.score);
    };

    const onLocalScorerScore = (ev: Event) => {
      if (!scorerMode) return;
      const detail = (ev as CustomEvent<{ matchId: string; score: MatchScore }>).detail;
      if (!detail || detail.matchId !== matchId) return;
      latestLive = detail.score;
      setScore(detail.score);
    };

    const onSyncState = (payload: ServerSyncAnchor) => {
      if (!syncToVideo || !payload || (payload.matchId && payload.matchId !== matchId)) return;
      setServerSyncAnchor(matchId, payload);
      if (payload.mode === 'yt' || payload.mode === 'hls') syncMode = true;
      else if (payload.mode === 'live') syncMode = false;
      apply();
    };

    const onTimeline = (payload: { events?: any[]; epochMs?: number | null; delaySec?: number; serverNowMs?: number; matchId?: string; paused?: boolean; frozenSec?: number | null }) => {
      if (!syncToVideo || (payload?.matchId && payload.matchId !== matchId)) return;
      syncMode = true;
      if (payload?.epochMs !== undefined || payload?.serverNowMs !== undefined || payload?.paused !== undefined) {
        setServerSyncAnchor(matchId, {
          matchId,
          epochMs: payload.epochMs,
          delaySec: payload.delaySec,
          serverNowMs: payload.serverNowMs,
          paused: payload.paused,
          frozenSec: payload.frozenSec,
        });
      }
      setTimeline(matchId, payload?.events || []);
      apply();
    };

    const onEvent = (ev: any) => {
      if (!ev || !syncToVideo || (ev.matchId && ev.matchId !== matchId)) return;
      syncMode = true;
      pushTimelineEvent(matchId, { ytSeconds: ev.ytSeconds, score: ev.score, scoredAt: ev.scoredAt });
      if (ev.score && isMeaningfulScore(ev.score)) {
        latestLive = ev.score;
      }
      apply();
    };

    const onSyncMode = (p?: { matchId?: string; mode?: string }) => {
      if (p?.matchId && p.matchId !== matchId) return;
      if (syncToVideo && (!p?.mode || p.mode === 'yt' || p.mode === 'hls')) {
        syncMode = true;
        apply();
      }
    };

    const onConnect = () => {
      hydrateHttp();
      if (syncToVideo) socket.emit('sync:state:get', { matchId, includeTimelines: true });
    };

    // Always hydrate live/synced score immediately over HTTP (never leave watch page stuck at 0/0)
    hydrateHttp();

    socket.on('connect', onConnect);
    socket.on('score', onScore);
    socket.on('score:scorer', onScorerScore);
    socket.on('spoiler:state', onSpoilerState);
    socket.on('score:reset:done', onResetDone);
    socket.on('score:timeline', onTimeline);
    socket.on('score:event', onEvent);
    socket.on('score:sync-mode', onSyncMode);
    socket.on('sync:state', onSyncState);
    window.addEventListener(LOCAL_SCORE_EVENT, onLocalScore);
    window.addEventListener(SCORER_SCORE_EVENT, onLocalScorerScore);
    if (socket.connected) {
      socket.emit('join:match', matchId);
      if (syncToVideo) socket.emit('sync:state:get', { matchId, includeTimelines: true });
    }

    const unsub = subscribeYtSync(matchId, () => {
      if (syncMode) apply();
    });

    // Smooth heartbeat advances extrapolated playhead ticks seamlessly at sub-second precision
    const freshnessTimer = syncToVideo
      ? setInterval(() => {
          if (typeof document !== 'undefined' && document.hidden) return;
          if (syncMode) apply();
        }, getAdaptivePollMs(250, 420))
      : null;

    return () => {
      active = false;
      if (freshnessTimer) clearInterval(freshnessTimer);
      socket.off('connect', onConnect);
      socket.off('score', onScore);
      socket.off('score:scorer', onScorerScore);
      socket.off('spoiler:state', onSpoilerState);
      socket.off('score:reset:done', onResetDone);
      socket.off('score:timeline', onTimeline);
      socket.off('score:event', onEvent);
      socket.off('score:sync-mode', onSyncMode);
      socket.off('sync:state', onSyncState);
      window.removeEventListener(LOCAL_SCORE_EVENT, onLocalScore);
      window.removeEventListener(SCORER_SCORE_EVENT, onLocalScorerScore);
      unsub();
      releaseMatchSocket(matchId);
    };
  }, [matchId, syncToVideo, scorerMode]);

  return score;
}

export function useScoreSocket(matchId: string) {
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) return;
    socketRef.current = acquireMatchSocket(matchId);
    return () => releaseMatchSocket(matchId);
  }, [matchId]);

  return socketRef;
}
