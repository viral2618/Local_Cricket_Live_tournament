'use client';
import { useEffect, useState } from 'react';
import { useScoreSocket } from './useLiveScore';

export interface ChatMessage {
  id: string;
  username: string;
  message: string;
  created_at: string;
}

const MAX_CHAT_HISTORY = 80;
const MAX_CHAT_BUFFER = 100;

export function useChatMessages(matchId: string, onViewerCount?: (n: number) => void) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [connected, setConnected] = useState(false);
  const socketRef = useScoreSocket(matchId);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;

    const onConnectChange = () => setConnected(socket.connected);
    setConnected(socket.connected);
    socket.emit('viewer:join', matchId);

    socket.on('connect', onConnectChange);
    socket.on('disconnect', onConnectChange);
    socket.on('chat:history', (msgs: ChatMessage[]) => {
      const list = Array.isArray(msgs) ? msgs : [];
      setMessages(list.length > MAX_CHAT_HISTORY ? list.slice(-MAX_CHAT_HISTORY) : list);
    });
    const onNewMsg = (msg: ChatMessage) =>
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        const next = [...prev, msg];
        return next.length > MAX_CHAT_BUFFER ? next.slice(-MAX_CHAT_BUFFER) : next;
      });
    socket.on('chat:message', onNewMsg);
    socket.on('viewers', (count: number) => onViewerCount?.(count));

    return () => {
      socket.emit('viewer:leave', matchId);
      socket.off('connect', onConnectChange);
      socket.off('disconnect', onConnectChange);
      socket.off('chat:history');
      socket.off('chat:message', onNewMsg);
      socket.off('viewers');
    };
  }, [matchId]); // eslint-disable-line react-hooks/exhaustive-deps

  function sendMessage(message: string, username: string) {
    const socket = socketRef.current;
    if (!message.trim() || !socket) return;
    socket.emit('chat:send', { matchId, message: message.trim(), username });
  }

  return { messages, connected, sendMessage };
}
