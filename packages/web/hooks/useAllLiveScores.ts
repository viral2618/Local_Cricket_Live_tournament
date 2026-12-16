'use client';
import { useEffect, useState } from 'react';
import type { MatchScore } from './useLiveScore';
import { appSocket } from '@/lib/appSocket';

export function useAllLiveScores(matchIds: string[]) {
  const [scores, setScores] = useState<Record<string, MatchScore>>({});
  const [ready, setReady] = useState(false);
  const key = matchIds.join(',');

  useEffect(() => {
    if (matchIds.length === 0) {
      setScores({});
      setReady(true);
      return;
    }

    const API = process.env.NEXT_PUBLIC_API_URL || '';
    const socket = appSocket(API);
    const timer = setTimeout(() => setReady(true), 800);

    const subscribe = () => socket.emit('subscribe:scores', matchIds);
    socket.on('connect', subscribe);
    if (socket.connected) subscribe();

    socket.on('scores:batch', (batch: Record<string, MatchScore>) => {
      clearTimeout(timer);
      setScores(batch || {});
      setReady(true);
    });

    socket.on('score:match', ({ matchId, score }: { matchId: string; score: MatchScore }) => {
      if (!matchId || !score) return;
      setScores((prev) => ({ ...prev, [matchId]: score }));
    });

    return () => {
      clearTimeout(timer);
      socket.disconnect();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { scores, ready };
}
