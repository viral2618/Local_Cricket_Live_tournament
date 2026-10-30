'use client';
import { useEffect, useState, useRef } from 'react';
import { Socket } from 'socket.io-client';
import { appSocket } from '@/lib/appSocket';
import type { MatchScore } from '../lib/scoring';

export type { MatchScore };

// Shared socket per matchId — ref counted, safe disconnect
const sockets = new Map<string, { socket: Socket; refs: number }>();

function getSocket(matchId: string): Socket {
  const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
  // Only create socket for valid UUIDs
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!matchId || !uuidRegex.test(matchId)) {
    throw new Error(`Invalid matchId: ${matchId}`);
  }
  if (!sockets.has(matchId)) {
    // appSocket survives bfcache restore / tab sleep / network switch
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

export function useLiveScore(matchId: string) {
  const [score, setScore] = useState<MatchScore | null>(null);

  useEffect(() => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) return;
    const socket = getSocket(matchId);
    socket.on('score', setScore);
    // If already connected, request score immediately
    if (socket.connected) socket.emit('join:match', matchId);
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
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) return;
    socketRef.current = getSocket(matchId);
    return () => releaseSocket(matchId);
  }, [matchId]);

  return socketRef;
}
