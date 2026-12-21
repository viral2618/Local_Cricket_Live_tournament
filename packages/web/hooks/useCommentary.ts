'use client';
import { useEffect, useRef, useState } from 'react';
import { acquireMatchSocket, releaseMatchSocket } from './useLiveScore';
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
  id?: string;
  seq?: number;
  text: string;
  audioUrl: string;
  apiAudioUrl?: string;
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
  const [voice, setVoiceState] = useState('Puck');
  const [voices, setVoices] = useState<Record<string, TtsVoice>>({});
  const socketRef = useRef<any>(null);

  useEffect(() => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) return;

    const socket = acquireMatchSocket(matchId);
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
      // Freshness gate: never speak commentary from a ball that already happened >12s ago
      if (typeof ev.ytSeconds === 'number' && t - ev.ytSeconds > 12) {
        return;
      }
      const key = ev.id || `${ev.ytSeconds}:${ev.audioUrl}`;
      if (key === lastShownKey) return;
      lastShownKey = key;
      setLatest({ id: ev.id, seq: ev.seq, text: ev.text, audioUrl: ev.audioUrl, apiAudioUrl: ev.apiAudioUrl, matchId, ytSeconds: ev.ytSeconds });
    };

    const onConnect = () => {
      socket.emit('commentary:state:get', { matchId });
    };

    const onSyncMode = (p?: { mode?: string }) => {
      if (syncToVideo && (!p?.mode || p.mode === 'yt')) {
        ytMode = true;
        setYtSyncActive(matchId, true);
      }
    };

    const onTimeline = (payload: { events?: YtCommentaryEvent[] }) => {
      if (!syncToVideo) return;
      ytMode = true;
      setYtSyncActive(matchId, true);
      setCommentaryTimeline(matchId, payload?.events || []);
      applySynced();
    };

    const onAudio = (data: CommentaryEvent) => {
      if (data.matchId !== matchId) return;
      if (syncToVideo && (ytMode || typeof data.ytSeconds === 'number')) {
        ytMode = true;
        setYtSyncActive(matchId, true);
        if (typeof data.ytSeconds === 'number') {
          pushCommentaryEvent(matchId, {
            id: data.id,
            seq: data.seq,
            ytSeconds: data.ytSeconds,
            text: data.text,
            audioUrl: data.audioUrl,
            apiAudioUrl: data.apiAudioUrl,
            matchId: data.matchId,
          });
          applySynced();
        }
        return;
      }
      setLatest(data);
    };

    const onState = ({ enabled: e, voice: v, voices: vs }: { enabled: boolean; voice?: string; voices?: Record<string, TtsVoice> }) => {
      setEnabled(e);
      if (v) setVoiceState(v);
      if (vs) setVoices(vs);
    };

    socket.on('connect', onConnect);
    socket.on('score:sync-mode', onSyncMode);
    socket.on('commentary:timeline', onTimeline);
    socket.on('commentary:audio', onAudio);
    socket.on('commentary:state', onState);
    if (socket.connected) onConnect();

    const unsub = subscribeYtSync(matchId, applySynced);

    return () => {
      unsub();
      socket.off('connect', onConnect);
      socket.off('score:sync-mode', onSyncMode);
      socket.off('commentary:timeline', onTimeline);
      socket.off('commentary:audio', onAudio);
      socket.off('commentary:state', onState);
      releaseMatchSocket(matchId);
    };
  }, [matchId, syncToVideo]);

  const setVoice = (v: string) => setVoiceState(v);

  return { latest, enabled, voice, voices, setVoice, socketRef };
}
