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

function getSocket(matchId: string): Socket {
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

function releaseSocket(matchId: string) {
  const entry = sockets.get(matchId);
  if (!entry) return;
  entry.refs = Math.max(0, entry.refs - 1);
  if (entry.refs === 0) {
    entry.socket.disconnect();
    sockets.delete(matchId);
  }
}

export function useLiveScore(matchId: string, opts?: { syncToVideo?: boolean }) {
  // Only sync on watch page (video present). Scorer/admin panels stay realtime.
  const syncToVideo = opts?.syncToVideo === true;
  const [score, setScore] = useState<MatchScore | null>(null);

  useEffect(() => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) return;

    const socket = getSocket(matchId);
    let syncMode = false;
    let epochMs: number | null = null;
    let latestLive: MatchScore | null = null;
    let currentShown = false;

    const currentPlayhead = () => {
      const realT = getYtCurrentTime(matchId);
      if (realT !== null) return realT;
      if (epochMs) return Math.max(0, (Date.now() - epochMs) / 1000);
      return null;
    };

    const commitScore = (s: MatchScore) => {
      currentShown = true;
      setScore(s);
    };

    const apply = () => {
      if (!syncMode) {
        if (latestLive) commitScore(latestLive);
        return;
      }
      const t = currentPlayhead();
      if (t === null) {
        if (!hasTimeline(matchId) && latestLive) commitScore(latestLive);
        return;
      }
      const synced = resolveSyncedScoreAt(matchId, t);
      if (synced) {
        commitScore(synced);
      } else if (!hasTimeline(matchId) && latestLive) {
        // Timeline empty -> show live score; once timeline has events, never leak future score ahead of t
        commitScore(latestLive);
      } else if (!currentShown && latestLive && !hasTimeline(matchId)) {
        commitScore(latestLive);
      }
    };

    const onScore = (s: MatchScore) => {
      latestLive = s;
      if (!syncMode) commitScore(s);
    };

    const onTimeline = (payload: { events?: any[]; epochMs?: number | null; matchId?: string }) => {
      if (!syncToVideo) return;
      syncMode = true;
      if (typeof payload?.epochMs === 'number') epochMs = payload.epochMs;
      setTimeline(matchId, payload?.events || []);
      apply();
    };

    const onEvent = (ev: any) => {
      if (!ev || !syncToVideo) return;
      syncMode = true;
      pushTimelineEvent(matchId, { ytSeconds: ev.ytSeconds, score: ev.score, scoredAt: ev.scoredAt });
      apply();
    };

    const onSyncMode = () => { if (syncToVideo) syncMode = true; };

    const onEpoch = (e: any) => {
      if (e && typeof e.epochMs === 'number') {
        epochMs = e.epochMs;
        if (syncMode) apply();
      }
    };

    socket.on('score', onScore);
    socket.on('score:timeline', onTimeline);
    socket.on('score:event', onEvent);
    socket.on('score:sync-mode', onSyncMode);
    socket.on('stream:epoch', onEpoch);
    if (socket.connected) socket.emit('join:match', matchId);

    const unsub = subscribeYtSync(matchId, () => {
      if (syncMode) apply();
    });

    // Tick to advance estimated playhead until real player time arrives.
    const iv = setInterval(() => {
      if (syncMode && epochMs && getYtCurrentTime(matchId) === null) {
        apply();
      }
    }, 1000);

    return () => {
      socket.off('score', onScore);
      socket.off('score:timeline', onTimeline);
      socket.off('score:event', onEvent);
      socket.off('score:sync-mode', onSyncMode);
      socket.off('stream:epoch', onEpoch);
      unsub();
      clearInterval(iv);
      releaseSocket(matchId);
      clearTimeline(matchId);
    };
  }, [matchId, syncToVideo]);

  return score;
}

export function useScoreSocket(matchId: string) {
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) return;
    socketRef.current = getSocket(matchId);
    return () => releaseSocket(matchId);
  }, [matchId]);

  return socketRef;
}
