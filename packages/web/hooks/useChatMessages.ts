'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useScoreSocket } from './useLiveScore';

export interface ChatMessage {
  id: string;
  username: string;
  message: string;
  created_at: string;
  streak?: number;
}

const VIEWER_ID_KEY = 'gc_viewer_id';
let memViewerId: string | null = null;

function getViewerId(): string {
  if (typeof window === 'undefined') return '';
  try {
    const existing = window.localStorage.getItem(VIEWER_ID_KEY);
    if (existing && existing.length >= 6 && existing.length <= 64) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(VIEWER_ID_KEY, generated);
    return generated;
  } catch {
    if (!memViewerId) {
      memViewerId = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    }
    return memViewerId;
  }
}

export function useChatMessages(matchId: string, onViewerCount?: (n: number) => void) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [connected, setConnected] = useState(false);
  const socketRef = useScoreSocket(matchId);
  const viewerCbRef = useRef(onViewerCount);

  useEffect(() => {
    viewerCbRef.current = onViewerCount;
  }, [onViewerCount]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;

    const viewerId = getViewerId();
    const joinViewer = () => {
      if (matchId) socket.emit('viewer:join', { matchId, viewerId });
    };
    const leaveViewer = () => {
      if (matchId) socket.emit('viewer:leave', { matchId, viewerId });
    };

    const onConnect = () => {
      setConnected(true);
      joinViewer();
    };
    const onDisconnect = () => setConnected(false);
    const onHistory = (msgs: ChatMessage[]) => setMessages(Array.isArray(msgs) ? msgs : []);
    const onNewMsg = (msg: ChatMessage) =>
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        const next = prev.length >= 200 ? prev.slice(-199) : prev;
        return [...next, msg];
      });
    const onViewers = (count: number) => {
      if (typeof count === 'number' && Number.isFinite(count)) {
        viewerCbRef.current?.(Math.max(0, count));
      }
    };

    setConnected(socket.connected);
    if (socket.connected) joinViewer();

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('chat:history', onHistory);
    socket.on('chat:message', onNewMsg);
    socket.on('viewers', onViewers);

    window.addEventListener('pagehide', leaveViewer);
    window.addEventListener('beforeunload', leaveViewer);

    return () => {
      window.removeEventListener('pagehide', leaveViewer);
      window.removeEventListener('beforeunload', leaveViewer);
      leaveViewer();
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('chat:history', onHistory);
      socket.off('chat:message', onNewMsg);
      socket.off('viewers', onViewers);
    };
  }, [matchId, socketRef]);

  const sendMessage = useCallback((message: string, username: string) => {
    const socket = socketRef.current;
    const trimmed = message.trim();
    if (!trimmed || !socket) return;
    socket.emit('chat:send', { matchId, message: trimmed, username, viewerId: getViewerId() });
  }, [matchId, socketRef]);

  return { messages, connected, sendMessage };
}
