'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { Icon } from '@/components/Icon';
import type { ChatMessage } from '@/hooks/useChatMessages';

/* Same muted team palette as the avatars, so a person's colour is stable
   everywhere they appear. */
const COLORS = ['#4f8a5b', '#5b7c99', '#d9a441', '#a85f82', '#7a4e8c', '#4f8c93', '#c2703c'];

function userColor(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return COLORS[Math.abs(hash) % COLORS.length];
}

const MAX = 200;

interface Props {
  messages: ChatMessage[];
  connected: boolean;
  onSend: (message: string, username: string) => void;
  /** set false when the parent already draws the header */
  showHeader?: boolean;
}

export default function LiveChat({ messages, connected, onSend, showHeader = true }: Props) {
  const { user } = useAuthStore();
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const prevCountRef = useRef(0);

  const me = user?.email?.split('@')[0] || 'Guest';

  /* scroll only on new messages, never on the initial history load */
  useEffect(() => {
    if (messages.length > prevCountRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
    prevCountRef.current = messages.length;
  }, [messages]);

  function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    onSend(text, me);
    setInput('');
    inputRef.current?.focus();
  }

  const nearLimit = input.length > MAX * 0.9;

  return (
    <div className="flex flex-col h-full min-h-[300px] bg-[var(--gc-surface)] overflow-hidden">

      {showHeader && (
        <div className="px-4 h-[46px] border-b border-[var(--gc-border)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Icon name="users" size={16} className="text-[var(--gc-text-2)]" />
            <span className="text-[13.5px] font-semibold text-[var(--gc-text)]">Live chat</span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--gc-text-3)]">
            <i className={`w-[7px] h-[7px] rounded-full ${connected ? 'bg-[var(--gc-green)]' : 'bg-[var(--gc-text-3)]'}`} />
            {connected ? 'Connected' : 'Connecting'}
          </span>
        </div>
      )}

      {/* messages */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 flex flex-col gap-1">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
            <span className="w-12 h-12 rounded-[10px] grid place-items-center bg-[var(--gc-sunken)] border border-[var(--gc-border)] text-[var(--gc-text-3)]">
              <Icon name="users" size={22} />
            </span>
            <p className="text-[13px] text-[var(--gc-text-3)] leading-[1.5]">
              No messages yet.<br />Be the first to say something.
            </p>
          </div>
        )}

        {messages.map((msg, i) => {
          const color = userColor(msg.username);
          const isMe = msg.username === me;
          /* grouped avatars: consecutive messages from one person share an avatar */
          const showAvatar = i === 0 || messages[i - 1].username !== msg.username;

          return (
            <div key={msg.id} className={`flex items-start gap-2 ${isMe ? 'flex-row-reverse' : ''}`}>
              {showAvatar ? (
                <span
                  className="w-7 h-7 rounded-full grid place-items-center text-[11px] font-bold shrink-0 mt-0.5 border-2 border-[var(--gc-surface)]"
                  style={{ background: `${color}33`, color }}
                  aria-hidden="true"
                >
                  {msg.username.slice(0, 1).toUpperCase()}
                </span>
              ) : (
                <span className="w-7 shrink-0" aria-hidden="true" />
              )}

              <div className={`flex flex-col gap-0.5 max-w-[78%] ${isMe ? 'items-end' : 'items-start'}`}>
                {showAvatar && (
                  <span className="text-[11.5px] font-semibold px-1" style={{ color }}>
                    {isMe ? 'You' : msg.username}
                  </span>
                )}
                <div
                  className={`px-3 py-2 text-[14px] leading-[1.4] border ${
                    isMe
                      ? 'bg-[var(--gc-brand-press)] text-[#fff8f2] border-[var(--gc-brand-press)] rounded-[12px] rounded-tr-[4px]'
                      : 'bg-[var(--gc-raised)] text-[var(--gc-text)] border-[var(--gc-border)] rounded-[12px] rounded-tl-[4px]'
                  }`}
                >
                  {msg.message}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* composer */}
      <form onSubmit={sendMessage} className="px-3 py-3 border-t border-[var(--gc-border)] flex flex-col gap-1.5 shrink-0">
        <div className="flex gap-2 items-end">
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Write a message"
            maxLength={MAX}
            aria-label="Write a message"
            className="flex-1 min-h-[42px] px-3 rounded-[10px] bg-[var(--gc-sunken)] border border-[var(--gc-border-strong)] text-[14.5px] text-[var(--gc-text)] placeholder:text-[var(--gc-text-3)] outline-none focus:border-[var(--gc-brand)] transition-colors"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Send message"
            className="w-[42px] h-[42px] shrink-0 grid place-items-center rounded-[10px] bg-[var(--gc-brand-press)] text-[#fff8f2] disabled:bg-[var(--gc-border)] disabled:text-[var(--gc-text-3)] transition-colors"
          >
            <Icon name="send" size={18} />
          </button>
        </div>

        <div className="flex items-center justify-between text-[11px] text-[var(--gc-text-3)]">
          <span>{connected ? 'Everyone in this match can see your message' : 'Reconnecting'}</span>
          <span className={nearLimit ? 'text-[var(--gc-ochre-ink)] tabular-nums' : 'tabular-nums'}>
            {input.length}/{MAX}
          </span>
        </div>
      </form>
    </div>
  );
}
