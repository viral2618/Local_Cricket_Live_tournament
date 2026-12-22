'use client';
import { useEffect, useRef, useState } from 'react';
import { acquireMatchSocket, releaseMatchSocket } from './useLiveScore';
import {
  getYtCurrentTime,
  hasCommentaryTimeline,
  isYtPlayheadFresh,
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
  scoredAt?: number;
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
    let latestLiveCommentary: CommentaryEvent | null = null;

    const showCommentary = (ev: CommentaryEvent) => {
      const key = ev.id || `${ev.ytSeconds ?? 'live'}:${ev.audioUrl}`;
      if (key === lastShownKey) return;
      lastShownKey = key;
      setLatest(ev);
    };

    const applySynced = () => {
      if (!syncToVideo || !ytMode) return;
      const t = getYtCurrentTime(matchId);
      const hasFreshPlayhead = t !== null && isYtPlayheadFresh(matchId, 4500);
      if (hasFreshPlayhead) {
        if (!hasCommentaryTimeline(matchId)) return;
        const ev = resolveSyncedCommentaryAt(matchId, t);
        if (!ev) {
          // Video hasn't reached this ball's ytSeconds yet — wait silently (zero spoiler).
          return;
        }
        // Drop commentary older than 18s behind current playhead (never play 10-ball-old commentary).
        if (typeof ev.ytSeconds === 'number' && t - ev.ytSeconds > 18) {
          return;
        }
        showCommentary({
          id: ev.id,
          seq: ev.seq,
          text: ev.text,
          audioUrl: ev.audioUrl,
          apiAudioUrl: ev.apiAudioUrl,
          matchId,
          ytSeconds: ev.ytSeconds,
          scoredAt: ev.scoredAt,
        });
        return;
      }
      // Fallback only when playhead ticks are paused/unavailable AND clip is recent (<= 25s old).
      if (latestLiveCommentary) {
        const ageMs = typeof latestLiveCommentary.scoredAt === 'number'
          ? Date.now() - latestLiveCommentary.scoredAt
          : 0;
        if (ageMs <= 25000) {
          showCommentary(latestLiveCommentary);
        }
      }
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
      latestLiveCommentary = data;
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
            scoredAt: data.scoredAt,
            matchId: data.matchId,
          });
        }
        applySynced();
        return;
      }
      showCommentary(data);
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
