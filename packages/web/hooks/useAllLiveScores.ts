'use client';
import { useEffect, useState } from 'react';
import type { MatchScore } from './useLiveScore';

export function useAllLiveScores(matchIds: string[]) {
  const [scores, setScores] = useState<Record<string, MatchScore>>({});
  const [ready, setReady] = useState(false);
  const key = matchIds.join(',');

  useEffect(() => {
    if (matchIds.length === 0) { setReady(true); return; }
    setScores({});
    setReady(false);
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const received = new Set<string>();
    let socks: any[] = [];
    let timer: ReturnType<typeof setTimeout>;

    import('socket.io-client').then(({ io }) => {
      timer = setTimeout(() => setReady(true), 1500);
      socks = matchIds.map((id) => {
        const s = io(API, { transports: ['websocket'], reconnectionAttempts: 3 });
        s.on('connect', () => s.emit('join:match', id));
        s.on('score', (score: MatchScore) => {
          received.add(id);
          setScores((prev) => ({ ...prev, [id]: score }));
          if (received.size === matchIds.length) {
            clearTimeout(timer);
            setReady(true);
          }
        });
        return s;
      });
    });

    return () => {
      clearTimeout(timer);
      socks.forEach((s) => s.disconnect());
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { scores, ready };
}
