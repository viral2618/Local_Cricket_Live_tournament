'use client';
import { useEffect, useState, useRef } from 'react';
import { io, Socket } from 'socket.io-client';

export interface MatchScore {
  battingTeam: string; bowlingTeam: string;
  runs: number; wickets: number; overs: number; totalOvers: number;
  matchType: string; inning: number; target: number | null;
  batter1Name: string; batter1Runs: number; batter1Balls: number; batter1Fours: number; batter1Sixes: number;
  batter2Name: string; batter2Runs: number; batter2Balls: number; batter2Fours: number; batter2Sixes: number;
  bowlerName: string; bowlerOvers: number; bowlerRuns: number; bowlerWickets: number;
  lastBalls: string[]; crr: number; rrr: number;
  partnership: number; partnershipBalls: number; last5OversRuns: number;
  lastWicket: string; tossInfo: string;
}

// Shared socket per matchId — ref counted, safe disconnect
const sockets = new Map<string, { socket: Socket; refs: number }>();

function getSocket(matchId: string): Socket {
  const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
  if (!sockets.has(matchId)) {
    const socket = io(API, { transports: ['websocket'], reconnectionAttempts: 5, reconnectionDelay: 1000 });
    socket.on('connect', () => socket.emit('join:match', matchId));
    socket.emit('join:match', matchId);
    sockets.set(matchId, { socket, refs: 0 });
  }
  sockets.get(matchId)!.refs++;
  return sockets.get(matchId)!.socket;
}

function releaseSocket(matchId: string) {
  const entry = sockets.get(matchId);
  if (!entry) return;
  entry.refs = Math.max(0, entry.refs - 1);
  // Only disconnect when truly no consumers left
  if (entry.refs === 0) {
    // Small delay — prevents flicker on fast remount (StrictMode, route change)
    setTimeout(() => {
      const e = sockets.get(matchId);
      if (e && e.refs === 0) {
        e.socket.disconnect();
        sockets.delete(matchId);
      }
    }, 300);
  }
}

export function useLiveScore(matchId: string) {
  const [score, setScore] = useState<MatchScore | null>(null);

  useEffect(() => {
    if (!matchId) return;
    const socket = getSocket(matchId);
    socket.on('score', setScore);
    // If socket already has score cached, request fresh
    socket.emit('join:match', matchId);
    return () => {
      socket.off('score', setScore);
      releaseSocket(matchId);
    };
  }, [matchId]);

  return score;
}

export function useScoreSocket(matchId: string) {
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!matchId) return;
    socketRef.current = getSocket(matchId);
    return () => releaseSocket(matchId);
  }, [matchId]);

  return socketRef;
}
