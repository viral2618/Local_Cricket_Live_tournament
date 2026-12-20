'use client';
import { useEffect, useRef, useState } from 'react';
import { appSocket } from '@/lib/appSocket';
import {
  getYtCurrentTime,
  pushCommentaryEvent,
  resolveSyncedCommentaryAt,
  setCommentaryTimeline,
  setYtSyncActive,
  subscribeYtSync,
  type YtCommentaryEvent,
} from '@/lib/ytSync';

export interface CommentaryEvent {
  text: string;
  audioUrl: string;
  matchId: string;
  ytSeconds?: number | null;
}

export interface TtsVoice {
  label: string;
  lang: string;
}

export function useCommentary(matchId: string, opts?: { syncToVideo?: boolean }) {
  const syncToVideo = opts?.syncToVideo === true;
  const [latest, setLatest] = useState<CommentaryEvent | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [voice, setVoiceState] = useState('en-IN-PrabhatNeural');
  const [voices, setVoices] = useState<Record<string, TtsVoice>>({});
  const socketRef = useRef<any>(null);

  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || '';
    const socket = appSocket(API);
    socketRef.current = socket;
    let ytMode = false;
    let lastShownKey = '';

    const applySynced = () => {
      if (!syncToVideo || !ytMode) return;
      const t = getYtCurrentTime(matchId);
      if (t === null) return;
      const ev = resolveSyncedCommentaryAt(matchId, t);
      if (!ev) {
        if (lastShownKey !== '') {
          lastShownKey = '';
          setLatest(null);
        }
        return;
      }
      const key = `${ev.ytSeconds}:${ev.audioUrl}`;
      if (key === lastShownKey) return;
      lastShownKey = key;
      setLatest({ text: ev.text, audioUrl: ev.audioUrl, matchId, ytSeconds: ev.ytSeconds });
    };

    socket.on('connect', () => {
      socket.emit('join:match', matchId);
      socket.emit('commentary:state:get', { matchId });
    });

    socket.on('score:sync-mode', (p?: { mode?: string }) => {
      if (syncToVideo && (!p?.mode || p.mode === 'yt')) {
        ytMode = true;
        setYtSyncActive(matchId, true);
      }
    });

    socket.on('commentary:timeline', (payload: { events?: YtCommentaryEvent[] }) => {
      if (!syncToVideo) return;
      ytMode = true;
      setYtSyncActive(matchId, true);
      setCommentaryTimeline(matchId, payload?.events || []);
      applySynced();
    });

    socket.on('commentary:audio', (data: CommentaryEvent) => {
      if (data.matchId !== matchId) return;
      if (syncToVideo && (ytMode || typeof data.ytSeconds === 'number')) {
        ytMode = true;
        setYtSyncActive(matchId, true);
        if (typeof data.ytSeconds === 'number') {
          pushCommentaryEvent(matchId, {
            ytSeconds: data.ytSeconds,
            text: data.text,
            audioUrl: data.audioUrl,
            matchId: data.matchId,
          });
          applySynced();
        }
        return;
      }
      setLatest(data);
    });

    socket.on('commentary:state', ({ enabled: e, voice: v, voices: vs }: { enabled: boolean; voice?: string; voices?: Record<string, TtsVoice> }) => {
      setEnabled(e);
      if (v) setVoiceState(v);
      if (vs) setVoices(vs);
    });

    const unsub = subscribeYtSync(matchId, applySynced);

    return () => {
      unsub();
      socket.disconnect();
    };
  }, [matchId, syncToVideo]);

  const setVoice = (v: string) => setVoiceState(v);

  return { latest, enabled, voice, voices, setVoice, socketRef };
}
