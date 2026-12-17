'use client';
import { useEffect, useState, useRef } from 'react';
import { Socket } from 'socket.io-client';
import { appSocket } from '@/lib/appSocket';
import type { MatchScore } from '../lib/scoring';
import {
  setTimeline, pushTimelineEvent, resolveSyncedScoreAt,
  subscribeYtSync, getYtCurrentTime, clearTimeline, hasTimeline,
} from '@/lib/ytSync';

export type { MatchScore };

// Shared socket per matchId - ref counted, safe disconnect
const sockets = new Map<string, { socket: Socket; refs: number }>();

export function getMatchSocket(matchId: string): Socket {
  const API = process.env.NEXT_PUBLIC_API_URL || '';
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!matchId || !uuidRegex.test(matchId)) {
    throw new Error(`Invalid matchId: ${matchId}`);
  }
  if (!sockets.has(matchId)) {
    const socket = appSocket(API);
    socket.on('connect', () => {
      // Full authoritative state resync on every connect & reconnect
      socket.emit('join:match', matchId);
    });
    sockets.set(matchId, { socket, refs: 0 });
  }
  sockets.get(matchId)!.refs++;
  return sockets.get(matchId)!.socket;
}

function releaseSocket(matchId: string) {
  const entry = sockets.get(matchId);
  if (!entry) return;
  entry.refs = Math.max(0, entry.refs - 1);
  if (entry.refs === 0) {
    entry.socket.disconnect();
    sockets.delete(matchId);
  }
}

export function useLiveScore(
  matchId: string,
  opts?: { syncToVideo?: boolean; manualOffsetSec?: number }
) {
  // Default is Instant Real-Time (syncToVideo = false) so scores & wickets appear immediately.
  const syncToVideo = opts?.syncToVideo === true;
  const manualOffsetSec = opts?.manualOffsetSec ?? 0;
  const [score, setScore] = useState<MatchScore | null>(null);
  const offsetRef = useRef(manualOffsetSec);
  offsetRef.current = manualOffsetSec;

  useEffect(() => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) return;

    const socket = getMatchSocket(matchId);
    let syncMode = syncToVideo;
    let epochMs: number | null = null;
    let latestLive: MatchScore | null = null;
    let lastCommittedSeq = -1;

    const currentPlayhead = () => {
      const realT = getYtCurrentTime(matchId);
      if (realT !== null) return Math.max(0, realT + offsetRef.current);
      if (epochMs) return Math.max(0, (Date.now() - epochMs) / 1000 + offsetRef.current);
      return null;
    };

    const commitScore = (s: MatchScore, allowLowerSeq = false) => {
      const incomingSeq = typeof s.seq === 'number' ? s.seq : 0;
      // Server-authoritative monotonic seq guard (except explicit reset or timeline scrub)
      if (!allowLowerSeq && lastCommittedSeq > 0 && incomingSeq > 0 && incomingSeq < lastCommittedSeq) {
        return;
      }
      lastCommittedSeq = incomingSeq;
      setScore(s);
    };

    const apply = () => {
      if (!syncMode || !syncToVideo) {
        if (latestLive) commitScore(latestLive);
        return;
      }
      const t = currentPlayhead();
      if (t === null || !hasTimeline(matchId)) {
        if (latestLive) commitScore(latestLive);
        return;
      }
      const synced = resolveSyncedScoreAt(matchId, t);
      if (synced) {
        commitScore(synced, true);
      } else if (latestLive) {
        // Safe fallback: never freeze blank if playhead is before the first recorded ball
        commitScore(latestLive, true);
      }
    };

    const onScore = (s: MatchScore) => {
      if (!s) return;
      const incomingSeq = typeof s.seq === 'number' ? s.seq : 0;
      const prevLatestSeq = typeof latestLive?.seq === 'number' ? latestLive.seq : -1;
      if (incomingSeq === 0 || incomingSeq >= prevLatestSeq) {
        latestLive = s;
      }
      if (!syncToVideo || !syncMode) {
        commitScore(s, incomingSeq === 0);
      } else {
        apply();
      }
    };

    const onReset = () => {
      lastCommittedSeq = -1;
      latestLive = null;
      clearTimeline(matchId);
    };

    const onTimeline = (payload: { events?: any[]; epochMs?: number | null; matchId?: string }) => {
      if (typeof payload?.epochMs === 'number') epochMs = payload.epochMs;
      setTimeline(matchId, payload?.events || []);
      if (syncToVideo) {
        syncMode = true;
        apply();
      }
    };

    const onEvent = (ev: any) => {
      if (!ev) return;
      pushTimelineEvent(matchId, { ytSeconds: ev.ytSeconds, score: ev.score, scoredAt: ev.scoredAt });
      if (syncToVideo) {
        syncMode = true;
        apply();
      }
    };

    const onEpoch = (e: any) => {
      if (e && typeof e.epochMs === 'number') {
        epochMs = e.epochMs;
        if (syncToVideo && syncMode) apply();
      }
    };

    const onReconnect = () => {
      socket.emit('join:match', matchId);
    };

    socket.on('score', onScore);
    socket.on('score:reset', onReset);
    socket.on('score:timeline', onTimeline);
    socket.on('score:event', onEvent);
    socket.on('stream:epoch', onEpoch);
    socket.on('connect', onReconnect);
    if (socket.connected) socket.emit('join:match', matchId);

    const unsub = subscribeYtSync(matchId, () => {
      if (syncToVideo && syncMode) apply();
    });

    const iv = setInterval(() => {
      if (syncToVideo && syncMode) apply();
    }, 1000);

    return () => {
      socket.off('score', onScore);
      socket.off('score:reset', onReset);
      socket.off('score:timeline', onTimeline);
      socket.off('score:event', onEvent);
      socket.off('stream:epoch', onEpoch);
      socket.off('connect', onReconnect);
      unsub();
      clearInterval(iv);
      releaseSocket(matchId);
      if (!syncToVideo) clearTimeline(matchId);
    };
  }, [matchId, syncToVideo]);

  return score;
}

export function useScoreSocket(matchId: string) {
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) return;
    socketRef.current = getMatchSocket(matchId);
    return () => releaseSocket(matchId);
  }, [matchId]);

  return socketRef;
}
