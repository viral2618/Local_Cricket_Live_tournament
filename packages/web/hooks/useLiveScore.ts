'use client';
import { useEffect, useState, useRef } from 'react';
import { Socket } from 'socket.io-client';
import { appSocket } from '@/lib/appSocket';
import type { MatchScore } from '../lib/scoring';
import {
  setTimeline, pushTimelineEvent, resolveSyncedScoreAt,
  subscribeYtSync, getYtCurrentTime, hasTimeline, isYtPlayheadFresh,
  getLatestTimelineYtSeconds, getEarliestTimelineScore,
} from '@/lib/ytSync';

export type { MatchScore };

const SCORE_CACHE_PREFIX = 'gc:score:';
const LOCAL_SCORE_EVENT = 'gc:local-score';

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

export function readCachedScore(matchId: string): MatchScore | null {
  if (typeof window === 'undefined' || !matchId) return null;
  try {
    const raw = window.localStorage.getItem(`${SCORE_CACHE_PREFIX}${matchId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as MatchScore) : null;
  } catch {
    return null;
  }
}

export function writeCachedScore(matchId: string, score: MatchScore) {
  if (typeof window === 'undefined' || !matchId) return;
  try {
    window.localStorage.setItem(`${SCORE_CACHE_PREFIX}${matchId}`, JSON.stringify(score));
    window.dispatchEvent(new CustomEvent(LOCAL_SCORE_EVENT, { detail: { matchId, score } }));
  } catch {}
}

export function clearCachedScore(matchId: string) {
  if (typeof window === 'undefined' || !matchId) return;
  try {
    window.localStorage.removeItem(`${SCORE_CACHE_PREFIX}${matchId}`);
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

export function useLiveScore(matchId: string, opts?: { syncToVideo?: boolean }) {
  // Hybrid mode on watch page: hydrate instant live score immediately,
  // then smoothly sync to YouTube playhead whenever video ticks are fresh.
  const syncToVideo = opts?.syncToVideo === true;
  const [score, setScore] = useState<MatchScore | null>(() => readCachedScore(matchId));

  useEffect(() => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) return;

    const cached = readCachedScore(matchId);
    if (cached && isMeaningfulScore(cached)) {
      setScore(cached);
    }

    const socket = acquireMatchSocket(matchId);
    let syncMode = false;
    let latestLive: MatchScore | null = cached && isMeaningfulScore(cached) ? cached : null;
    let active = true;

    const currentPlayhead = () => getYtCurrentTime(matchId);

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
          prev.batter2Name === s.batter2Name &&
          prev.batter2Runs === s.batter2Runs &&
          prev.bowlerName === s.bowlerName &&
          prev.bowlerOvers === s.bowlerOvers &&
          prev.bowlerRuns === s.bowlerRuns &&
          prev.bowlerWickets === s.bowlerWickets &&
          prev.matchOver === s.matchOver &&
          prev.isInningOver === s.isInningOver &&
          prev.lastWicket === s.lastWicket &&
          (prev.lastBalls?.length ?? 0) === (s.lastBalls?.length ?? 0) &&
          prev.lastBalls?.[prev.lastBalls.length - 1] === s.lastBalls?.[s.lastBalls.length - 1]
        ) {
          return prev;
        }
        return s;
      });
      if (isMeaningfulScore(s)) {
        try {
          window.localStorage.setItem(`${SCORE_CACHE_PREFIX}${matchId}`, JSON.stringify(s));
        } catch {}
      }
    };

    const canUsePlayheadSync = (): number | null => {
      if (!syncToVideo || !syncMode || !hasTimeline(matchId)) return null;
      const t = currentPlayhead();
      if (t === null || !isYtPlayheadFresh(matchId, 4500)) return null;
      const latestYt = getLatestTimelineYtSeconds(matchId);
      if (latestYt !== null && latestYt - t > 90) return null;
      return t;
    };

    const apply = () => {
      const t = canUsePlayheadSync();
      if (t !== null) {
        const synced = resolveSyncedScoreAt(matchId, t);
        if (synced && isMeaningfulScore(synced)) {
          commitScore(synced);
          return;
        }
        // Playhead IS fresh and timeline IS populated, so video simply hasn't reached
        // the next scored event yet: hold the pre-ball baseline (never spoil latestLive early).
        const baseline = getEarliestTimelineScore(matchId);
        if (baseline) {
          commitScore(baseline, { allowBlank: !isMeaningfulScore(baseline) });
        }
        return;
      }
      // Fallback when playhead is unavailable/stale or timeline is empty: always render
      // latest authoritative score (including a valid fresh 0/0 match) so pages never hang.
      if (latestLive) {
        commitScore(latestLive, { allowBlank: !isMeaningfulScore(latestLive) });
      }
    };

    const hydrateHttp = () => {
      const API = process.env.NEXT_PUBLIC_API_URL || '';
      fetch(`${API}/api/matches/${matchId}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((m) => {
          if (!active || !m?.live_score || typeof m.live_score !== 'object') return;
          const dbScore = m.live_score as MatchScore;
          const dbMeaningful = isMeaningfulScore(dbScore);
          const liveMeaningful = latestLive ? isMeaningfulScore(latestLive) : false;
          if (!dbMeaningful && liveMeaningful) return;
          if (!latestLive || (dbMeaningful && !liveMeaningful) || (dbScore.seq ?? 0) >= (latestLive.seq ?? 0)) {
            latestLive = dbScore;
            apply();
          }
        })
        .catch(() => {});
    };

    const onScore = (s: MatchScore) => {
      if (!s || typeof s !== 'object') return;
      if (!isMeaningfulScore(s) && latestLive && isMeaningfulScore(latestLive)) {
        return;
      }
      latestLive = s;
      apply();
    };

    const onResetDone = (payload: { matchId?: string }) => {
      if (payload?.matchId && payload.matchId !== matchId) return;
      clearCachedScore(matchId);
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
      if (syncToVideo) return;
      const detail = (ev as CustomEvent<{ matchId: string; score: MatchScore }>).detail;
      if (!detail || detail.matchId !== matchId) return;
      latestLive = detail.score;
      setScore(detail.score);
    };

    const onTimeline = (payload: { events?: any[]; epochMs?: number | null; matchId?: string }) => {
      if (!syncToVideo) return;
      syncMode = true;
      setTimeline(matchId, payload?.events || []);
      apply();
    };

    const onEvent = (ev: any) => {
      if (!ev || !syncToVideo) return;
      syncMode = true;
      pushTimelineEvent(matchId, { ytSeconds: ev.ytSeconds, score: ev.score, scoredAt: ev.scoredAt });
      if (ev.score && isMeaningfulScore(ev.score)) {
        latestLive = ev.score;
      }
      apply();
    };

    const onSyncMode = (p?: { mode?: string }) => {
      if (syncToVideo && (!p?.mode || p.mode === 'yt')) {
        syncMode = true;
        apply();
      }
    };

    const onConnect = () => {
      hydrateHttp();
    };

    // Always hydrate live_score immediately over HTTP (never leave watch page stuck at 0/0)
    hydrateHttp();

    socket.on('connect', onConnect);
    socket.on('score', onScore);
    socket.on('score:reset:done', onResetDone);
    socket.on('score:timeline', onTimeline);
    socket.on('score:event', onEvent);
    socket.on('score:sync-mode', onSyncMode);
    window.addEventListener(LOCAL_SCORE_EVENT, onLocalScore);
    if (socket.connected) socket.emit('join:match', matchId);

    const unsub = subscribeYtSync(matchId, () => {
      if (syncMode) apply();
    });

    // Freshness guard: if YouTube iframe pauses or stops sending currentTime ticks,
    // smoothly fall back to latestLive instead of freezing score for minutes.
    const freshnessTimer = syncToVideo
      ? setInterval(() => {
          if (typeof document !== 'undefined' && document.hidden) return;
          if (syncMode) apply();
        }, 2000)
      : null;

    return () => {
      active = false;
      if (freshnessTimer) clearInterval(freshnessTimer);
      socket.off('connect', onConnect);
      socket.off('score', onScore);
      socket.off('score:reset:done', onResetDone);
      socket.off('score:timeline', onTimeline);
      socket.off('score:event', onEvent);
      socket.off('score:sync-mode', onSyncMode);
      window.removeEventListener(LOCAL_SCORE_EVENT, onLocalScore);
      unsub();
      releaseMatchSocket(matchId);
    };
  }, [matchId, syncToVideo]);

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
