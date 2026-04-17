'use client';
import { useEffect, useRef, useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useScoreSocket } from '@/hooks/useLiveScore';

interface Message {
  id: string;
  username: string;
  message: string;
  created_at: string;
}

const COLORS = ['#22c55e','#3b82f6','#f59e0b','#ec4899','#8b5cf6','#06b6d4','#f97316'];
function userColor(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return COLORS[Math.abs(hash) % COLORS.length];
}
function avatar(name: string) { return name.slice(0, 1).toUpperCase(); }

export default function LiveChat({ matchId, onViewerCount }: { matchId: string; onViewerCount?: (n: number) => void }) {
  const { user } = useAuthStore();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [connected, setConnected] = useState(false);
  const socketRef = useScoreSocket(matchId);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastMsgCount = useRef(0);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;
    const onConnectChange = () => setConnected(socket.connected);
    setConnected(socket.connected);
    socket.emit('viewer:join', matchId);
    socket.on('connect', onConnectChange);
    socket.on('disconnect', onConnectChange);
    socket.on('chat:history', (msgs: Message[]) => {
      setMessages(msgs);
      lastMsgCount.current = msgs.length;
    });
    const onNewMsg = (msg: Message) => setMessages((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev; // dedupe
      return [...prev, msg];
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

  // Only scroll when new messages arrive, not on history load
  useEffect(() => {
    if (messages.length > lastMsgCount.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
    lastMsgCount.current = messages.length;
  }, [messages]);

  function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    const socket = socketRef.current;
    if (!input.trim() || !socket) return;
    socket.emit('chat:send', {
      matchId,
      message: input.trim(),
      username: user?.email?.split('@')[0] || 'Guest',
    });
    setInput('');
    inputRef.current?.focus();
  }

  return (
    <div className="flex flex-col h-full min-h-[300px] bg-[#111118] border border-white/8 rounded-2xl overflow-hidden">

      {/* Header */}
      <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between bg-white/3">
        <div className="flex items-center gap-2">
          <div className="relative">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          </div>
          <span className="text-white text-sm font-semibold">Live Chat</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-green-500 animate-pulse' : 'bg-zinc-600'}`} />
          <span className="text-zinc-500 text-xs">{connected ? 'Connected' : 'Connecting...'}</span>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-3 flex flex-col gap-1 scrollbar-thin">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
            <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#52525b" strokeWidth="1.5"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            </div>
            <p className="text-zinc-600 text-xs">Koi message nahi abhi<br/>Pehle message karo! 🏏</p>
          </div>
        )}
        {messages.map((msg, i) => {
          const color = userColor(msg.username);
          const isMe = msg.username === (user?.email?.split('@')[0] || 'Guest');
          const showAvatar = i === 0 || messages[i - 1].username !== msg.username;
          return (
            <div key={msg.id} className={`flex items-start gap-2 ${isMe ? 'flex-row-reverse' : ''}`}>
              {/* Avatar */}
              {showAvatar ? (
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5"
                  style={{ backgroundColor: color + '22', color }}
                >
                  {avatar(msg.username)}
                </div>
              ) : (
                <div className="w-7 flex-shrink-0" />
              )}

              {/* Bubble */}
              <div className={`flex flex-col gap-0.5 max-w-[75%] ${isMe ? 'items-end' : 'items-start'}`}>
                {showAvatar && (
                  <span className="text-xs font-semibold px-1" style={{ color }}>
                    {isMe ? 'You' : msg.username}
                  </span>
                )}
                <div className={`px-3 py-2 rounded-2xl text-sm leading-snug ${
                  isMe
                    ? 'bg-green-500 text-white rounded-tr-sm'
                    : 'bg-white/8 text-zinc-200 rounded-tl-sm'
                }`}>
                  {msg.message}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form onSubmit={sendMessage} className="px-3 py-3 border-t border-white/8 flex gap-2 items-center bg-white/2">
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Message likhoo..."
          maxLength={200}
          className="flex-1 bg-white/6 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm placeholder-zinc-600 outline-none focus:border-green-500/40 focus:bg-white/8 transition-all"
        />
        <button
          type="submit"
          disabled={!input.trim()}
          className="w-10 h-10 rounded-xl bg-green-500 hover:bg-green-400 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-all flex-shrink-0"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><path d="m22 2-7 20-4-9-9-4 20-7z"/></svg>
        </button>
      </form>
    </div>
  );
}
