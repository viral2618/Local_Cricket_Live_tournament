'use client';
import { useEffect, useRef, useState } from 'react';
import { appSocket } from '@/lib/appSocket';

export type CommentaryMood = 'wicket' | 'six' | 'four' | 'clutch' | 'steady';

export interface CommentaryEvent {
  text: string;
  textEn?: string;
  textHi?: string;
  mood?: CommentaryMood;
  lang?: 'en' | 'hi';
  audioUrl: string;
  matchId: string;
}

export interface TtsVoice {
  label: string;
  lang: string;
  gender?: 'M' | 'F';
  defaultLang?: 'en' | 'hi';
}

export function useCommentary(matchId: string) {
  const [latest, setLatest] = useState<CommentaryEvent | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [voice, setVoiceState] = useState('en-IN-PrabhatNeural');
  const [voices, setVoices] = useState<Record<string, TtsVoice>>({});
  const socketRef = useRef<any>(null);

  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || '';
    const socket = appSocket(API);
    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('join:match', matchId);
      socket.emit('commentary:state:get', { matchId });
    });

    socket.on('commentary:audio', (data: CommentaryEvent) => {
      if (data.matchId === matchId) setLatest(data);
    });

    socket.on(
      'commentary:state',
      ({ enabled: e, voice: v, voices: vs }: { enabled: boolean; voice?: string; voices?: Record<string, TtsVoice> }) => {
        setEnabled(e);
        if (v) setVoiceState(v);
        if (vs) setVoices(vs);
      },
    );

    return () => {
      socket.disconnect();
    };
  }, [matchId]);

  const setVoice = (v: string) => setVoiceState(v);

  return { latest, enabled, voice, voices, setVoice, socketRef };
}
