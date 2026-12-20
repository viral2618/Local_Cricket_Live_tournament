'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useScoreSocket } from './useLiveScore';

export interface ChatMessage {
  id: string;
  username: string;
  message: string;
  created_at: string;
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

    const onConnectChange = () => setConnected(socket.connected);
    const onHistory = (msgs: ChatMessage[]) => setMessages(Array.isArray(msgs) ? msgs : []);
    const onNewMsg = (msg: ChatMessage) =>
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        const next = prev.length >= 200 ? prev.slice(-199) : prev;
        return [...next, msg];
      });
    const onViewers = (count: number) => viewerCbRef.current?.(count);

    setConnected(socket.connected);
    socket.emit('viewer:join', matchId);

    socket.on('connect', onConnectChange);
    socket.on('disconnect', onConnectChange);
    socket.on('chat:history', onHistory);
    socket.on('chat:message', onNewMsg);
    socket.on('viewers', onViewers);

    return () => {
      socket.emit('viewer:leave', matchId);
      socket.off('connect', onConnectChange);
      socket.off('disconnect', onConnectChange);
      socket.off('chat:history', onHistory);
      socket.off('chat:message', onNewMsg);
      socket.off('viewers', onViewers);
    };
  }, [matchId, socketRef]);

  const sendMessage = useCallback((message: string, username: string) => {
    const socket = socketRef.current;
    const trimmed = message.trim();
    if (!trimmed || !socket) return;
    socket.emit('chat:send', { matchId, message: trimmed, username });
  }, [matchId, socketRef]);

  return { messages, connected, sendMessage };
}
