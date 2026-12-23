'use client';
import { useEffect, useRef, useState } from 'react';
import { acquireMatchSocket, releaseMatchSocket } from './useLiveScore';
import {
  getEffectivePlayhead,
  hasCommentaryTimeline,
  pushCommentaryEvent,
  resolveSyncedCommentaryAt,
  setCommentaryTimeline,
  setServerSyncAnchor,
  setYtSyncActive,
  subscribeYtSync,
  type ServerSyncAnchor,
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
    let lastPlayheadSec = -1;
    let latestLiveCommentary: CommentaryEvent | null = null;

    const showCommentary = (ev: CommentaryEvent) => {
      const key = ev.id || `${ev.ytSeconds ?? 'live'}:${ev.audioUrl}`;
      if (key === lastShownKey) return;
      lastShownKey = key;
      setLatest(ev);
    };

    const applySynced = () => {
      if (!syncToVideo || !ytMode) return;
      const t = getEffectivePlayhead(matchId);
      if (t !== null) {
        // Reset dedupe when user rewinds/seeks backwards so matching ball commentary replays cleanly
        if (lastPlayheadSec >= 0 && t < lastPlayheadSec - 3) {
          lastShownKey = '';
        }
        lastPlayheadSec = t;
        if (!hasCommentaryTimeline(matchId)) return;
        const ev = resolveSyncedCommentaryAt(matchId, t);
        if (!ev) {
          // Video hasn't reached this ball's ytSeconds yet — wait silently (zero spoiler).
          return;
        }
        // Only play commentary near the current playhead (skip very stale >22s old balls)
        if (typeof ev.ytSeconds === 'number' && t - ev.ytSeconds > 22) {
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
      // Fallback only when no playhead or server anchor exists at all
      if (!hasCommentaryTimeline(matchId) && latestLiveCommentary) {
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

    const onSyncState = (payload: ServerSyncAnchor) => {
      if (!syncToVideo || !payload || (payload.matchId && payload.matchId !== matchId)) return;
      setServerSyncAnchor(matchId, payload);
      if (payload.mode === 'yt' || payload.mode === 'hls') ytMode = true;
      applySynced();
    };

    socket.on('connect', onConnect);
    socket.on('score:sync-mode', onSyncMode);
    socket.on('sync:state', onSyncState);
    socket.on('commentary:timeline', onTimeline);
    socket.on('commentary:audio', onAudio);
    socket.on('commentary:state', onState);
    if (socket.connected) onConnect();

    const unsub = subscribeYtSync(matchId, applySynced);
    const syncTick = syncToVideo
      ? setInterval(() => {
          if (typeof document !== 'undefined' && document.hidden) return;
          if (ytMode) applySynced();
        }, 1000)
      : null;

    return () => {
      if (syncTick) clearInterval(syncTick);
      unsub();
      socket.off('connect', onConnect);
      socket.off('score:sync-mode', onSyncMode);
      socket.off('sync:state', onSyncState);
      socket.off('commentary:timeline', onTimeline);
      socket.off('commentary:audio', onAudio);
      socket.off('commentary:state', onState);
      releaseMatchSocket(matchId);
    };
  }, [matchId, syncToVideo]);

  const setVoice = (v: string) => setVoiceState(v);

  return { latest, enabled, voice, voices, setVoice, socketRef };
}
