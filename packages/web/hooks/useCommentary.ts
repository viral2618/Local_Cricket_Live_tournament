'use client';
import { useEffect, useRef, useState } from 'react';

export interface CommentaryEvent {
  text: string;
  audioUrl: string;
  matchId: string;
}

export interface TtsVoice {
  label: string;
  lang: string;
}

export function useCommentary(matchId: string) {
  const [latest, setLatest] = useState<CommentaryEvent | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [voice, setVoiceState] = useState('en-IN-PrabhatNeural');
  const [voices, setVoices] = useState<Record<string, TtsVoice>>({});
  const socketRef = useRef<any>(null);

  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const { io } = require('socket.io-client');
    const socket = io(API, { transports: ['websocket'] });
    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('[CMT hook] connected, joining match:', matchId.replace(/[\r\n]/g, ''));
      socket.emit('join:match', matchId);
      socket.emit('commentary:state:get', { matchId });
    });

    socket.on('commentary:audio', (data: CommentaryEvent) => {
      console.log('[CMT hook] received commentary:audio', { matchId: data.matchId, text: data.text?.slice(0,40)?.replace(/[\r\n]/g, ''), audioUrl: data.audioUrl?.replace(/[\r\n]/g, '') });
      if (data.matchId === matchId) setLatest(data);
    });

    socket.on('commentary:state', ({ enabled: e, voice: v, voices: vs }: { enabled: boolean; voice?: string; voices?: Record<string, TtsVoice> }) => {
      console.log('[CMT hook] commentary:state =>', e, v?.replace(/[\r\n]/g, ''));
      setEnabled(e);
      if (v) setVoiceState(v);
      if (vs) setVoices(vs);
    });

    return () => socket.disconnect();
  }, [matchId]);

  const setVoice = (v: string) => setVoiceState(v);

  return { latest, enabled, voice, voices, setVoice, socketRef };
}
