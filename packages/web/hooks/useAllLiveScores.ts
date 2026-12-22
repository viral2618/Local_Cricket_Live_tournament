'use client';
import { useEffect, useState } from 'react';
import type { MatchScore } from './useLiveScore';
import { appSocket } from '@/lib/appSocket';

export function useAllLiveScores(matchIds: string[]) {
  const [scores, setScores] = useState<Record<string, MatchScore>>({});
  const [viewers, setViewers] = useState<Record<string, number>>({});
  const [ready, setReady] = useState(false);
  const key = matchIds.join(',');

  useEffect(() => {
    if (matchIds.length === 0) {
      setScores({});
      setViewers({});
      setReady(true);
      return;
    }

    const API = process.env.NEXT_PUBLIC_API_URL || '';
    const socket = appSocket(API);
    const timer = setTimeout(() => setReady(true), 800);

    const subscribe = () => socket.emit('subscribe:scores', matchIds);
    const onScoresBatch = (batch: Record<string, MatchScore>) => {
      clearTimeout(timer);
      setScores(batch || {});
      setReady(true);
    };
    const onScoreMatch = ({ matchId, score }: { matchId: string; score: MatchScore }) => {
      if (!matchId || !score) return;
      setScores((prev) => ({ ...prev, [matchId]: score }));
    };
    const onViewersBatch = (batch: Record<string, number>) => {
      if (!batch || typeof batch !== 'object') return;
      setViewers((prev) => {
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(batch);
        if (prevKeys.length === nextKeys.length && nextKeys.every((k) => prev[k] === batch[k])) {
          return prev;
        }
        return batch;
      });
    };
    const onViewersMatch = ({ matchId, count }: { matchId: string; count: number }) => {
      if (!matchId || typeof count !== 'number' || !Number.isFinite(count)) return;
      const clamped = Math.max(0, count);
      setViewers((prev) => (prev[matchId] === clamped ? prev : { ...prev, [matchId]: clamped }));
    };

    socket.on('connect', subscribe);
    socket.on('scores:batch', onScoresBatch);
    socket.on('score:match', onScoreMatch);
    socket.on('viewers:batch', onViewersBatch);
    socket.on('viewers:match', onViewersMatch);
    if (socket.connected) subscribe();

    return () => {
      clearTimeout(timer);
      socket.off('connect', subscribe);
      socket.off('scores:batch', onScoresBatch);
      socket.off('score:match', onScoreMatch);
      socket.off('viewers:batch', onViewersBatch);
      socket.off('viewers:match', onViewersMatch);
      socket.disconnect();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { scores, viewers, ready };
}
