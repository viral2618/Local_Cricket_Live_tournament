'use client';
import { useEffect, useState } from 'react';

export interface CommentaryEvent {
  text: string;
  audioUrl: string;
  matchId: string;
}

export function useCommentary(matchId: string) {
  const [latest, setLatest] = useState<CommentaryEvent | null>(null);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const { io } = require('socket.io-client');
    const socket = io(API, { transports: ['websocket'] });

    socket.on('connect', () => {
      console.log('[CMT hook] connected, joining match:', matchId);
      socket.emit('join:match', matchId);
      socket.emit('commentary:state:get', { matchId });
    });

    socket.on('commentary:audio', (data: CommentaryEvent) => {
      console.log('[CMT hook] received commentary:audio', { matchId: data.matchId, text: data.text?.slice(0,40), audioUrl: data.audioUrl });
      if (data.matchId === matchId) setLatest(data);
    });

    socket.on('commentary:state', ({ enabled: e }: { enabled: boolean }) => {
      console.log('[CMT hook] commentary:state =>', e);
      setEnabled(e);
    });

    return () => socket.disconnect();
  }, [matchId]);

  return { latest, enabled };
}
