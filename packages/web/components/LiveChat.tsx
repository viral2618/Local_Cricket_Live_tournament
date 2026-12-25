'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { Icon } from '@/components/Icon';
import NextBallPredict from '@/components/NextBallPredict';
import type { ChatMessage } from '@/hooks/useChatMessages';

/* Muted stable palette for user avatars */
const COLORS = ['#5fc48a', '#7da2c8', '#f3c53a', '#c97da0', '#a78bd8', '#68b2ba', '#de8652'];

function userColor(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return COLORS[Math.abs(hash) % COLORS.length];
}

const MAX_LEN = 200;
const MAX_VISIBLE_MSGS = 120;

interface BubbleProps {
  msg: ChatMessage;
  isMe: boolean;
  showAvatar: boolean;
}

const ChatBubble = memo(function ChatBubble({ msg, isMe, showAvatar }: BubbleProps) {
  const color = userColor(msg.username);

  return (
    <div className={`flex items-start gap-2 ${isMe ? 'flex-row-reverse' : ''}`}>
      {showAvatar ? (
        <span
          className="w-7 h-7 rounded-full grid place-items-center text-[11px] font-bold shrink-0 mt-0.5"
          style={{ background: `${color}26`, color }}
          aria-hidden="true"
        >
          {msg.username.slice(0, 1).toUpperCase()}
        </span>
      ) : (
        <span className="w-7 shrink-0" aria-hidden="true" />
      )}

      <div className={`flex flex-col gap-0.5 max-w-[80%] min-w-0 ${isMe ? 'items-end' : 'items-start'}`}>
        {showAvatar && (
          <div className={`flex items-center gap-1.5 px-0.5 max-w-[220px] ${isMe ? 'flex-row-reverse' : ''}`}>
            <span className="text-[11px] font-semibold truncate" style={{ color }}>
              {isMe ? 'You' : msg.username}
            </span>
            {typeof msg.streak === 'number' && msg.streak >= 2 && (
              <span
                className="text-[10px] font-bold text-[var(--gc-ochre-ink)] tabular-nums shrink-0 whitespace-nowrap"
                title={`${msg.streak} correct next-ball calls in a row`}
              >
                🔥 {msg.streak}x
              </span>
            )}
          </div>
        )}
        <div
          className={`px-3 py-1.5 text-[13.5px] leading-[1.42] break-words border ${
            isMe
              ? 'bg-[var(--gc-brand-press)] text-[var(--gc-brand-on)] border-[var(--gc-brand-press)] rounded-[12px] rounded-tr-[4px]'
              : 'bg-[var(--gc-raised)] text-[var(--gc-text)] border-[var(--gc-border)] rounded-[12px] rounded-tl-[4px]'
          }`}
        >
          {msg.message}
        </div>
      </div>
    </div>
  );
});

interface Props {
  messages: ChatMessage[];
  connected: boolean;
  onSend: (message: string, username: string) => void;
  /** set false when the parent already draws the header */
  showHeader?: boolean;
  /** Optional break/phase status label (e.g. 'Ad Break', 'Innings Break', 'Match Final') */
  breakLabel?: string | null;
  teamA?: string;
  teamB?: string;
  /** Enables the live 1-tap next-ball prediction strip */
  matchId?: string;
  showPredict?: boolean;
}

const LIVE_CHANTS = ['SIX!', 'OUT!', 'What a ball!', 'Need boundary', 'DRS?'];
const BREAK_CHANTS = ['Who wins?', 'Super over!', 'Great game', 'Next innings hype', 'MVP pick?'];

function LiveChatInner({
  messages,
  connected,
  onSend,
  showHeader = true,
  breakLabel = null,
  teamA = 'Team A',
  teamB = 'Team B',
  matchId,
  showPredict = false,
}: Props) {
  const user = useAuthStore((s) => s.user);
  const [input, setInput] = useState('');
  const [burstLabel, setBurstLabel] = useState<string | null>(null);
  const [votePick, setVotePick] = useState<'A' | 'B' | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const prevCountRef = useRef(0);
  const burstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const me = useMemo(() => (user?.email ? user.email.split('@')[0] : null), [user?.email]);
  const visibleMessages = useMemo(
    () => (messages.length > MAX_VISIBLE_MSGS ? messages.slice(-MAX_VISIBLE_MSGS) : messages),
    [messages]
  );

  useEffect(() => () => {
    if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
  }, []);

  /* Only auto-scroll if a new message arrived AND the viewer is already near the bottom */
  useEffect(() => {
    const el = listRef.current;
    const isNearBottom = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    if (messages.length > prevCountRef.current && isNearBottom) {
      bottomRef.current?.scrollIntoView({ behavior: 'auto' });
    }
    prevCountRef.current = messages.length;
  }, [messages.length]);

  function sendQuick(text: string) {
    if (!text.trim()) return;
    onSend(text, me || 'Guest');
    setBurstLabel(text);
    if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    burstTimerRef.current = setTimeout(() => setBurstLabel(null), 1300);
  }

  function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    onSend(text, me || 'Guest');
    setInput('');
    inputRef.current?.focus();
  }

  const nearLimit = input.length > MAX_LEN * 0.9;
  const chants = breakLabel ? BREAK_CHANTS : LIVE_CHANTS;

  return (
    <div className="flex flex-col h-full min-h-[280px] bg-[var(--gc-surface)] overflow-hidden">
      {showHeader && (
        <div className="px-4 h-[46px] border-b border-[var(--gc-border)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Icon name="users" size={16} className="text-[var(--gc-text-2)]" />
            <span className="text-[13.5px] font-semibold text-[var(--gc-text)]">Match chat</span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--gc-text-3)]">
            <i className={`w-[7px] h-[7px] rounded-full ${connected ? 'bg-[var(--gc-green)]' : 'bg-[var(--gc-ochre)]'}`} />
            {connected ? 'Connected' : 'Connecting'}
          </span>
        </div>
      )}

      {/* Break-time / Fan Hype banner */}
      {breakLabel && (
        <div className="px-3 py-2.5 border-b border-[var(--gc-ochre)]/35 bg-[var(--gc-ochre-tint)] flex flex-col gap-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--gc-ochre-ink)]">
              {breakLabel} · Fan Pulse
            </span>
            <span className="text-[10.5px] text-[var(--gc-text-2)]">Drop your call</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setVotePick('A');
                sendQuick(`Backing ${teamA} to take this!`);
              }}
              className={`min-h-[32px] px-2 rounded-lg border text-[11px] font-bold truncate cursor-pointer transition-colors ${
                votePick === 'A'
                  ? 'bg-[var(--gc-brand)] border-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                  : 'bg-[var(--gc-surface)] border-[var(--gc-border)] text-[var(--gc-text)] hover:bg-[var(--gc-raised)]'
              }`}
            >
              {teamA}
            </button>
            <button
              type="button"
              onClick={() => {
                setVotePick('B');
                sendQuick(`Backing ${teamB} to take this!`);
              }}
              className={`min-h-[32px] px-2 rounded-lg border text-[11px] font-bold truncate cursor-pointer transition-colors ${
                votePick === 'B'
                  ? 'bg-[var(--gc-brand)] border-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                  : 'bg-[var(--gc-surface)] border-[var(--gc-border)] text-[var(--gc-text)] hover:bg-[var(--gc-raised)]'
              }`}
            >
              {teamB}
            </button>
          </div>
        </div>
      )}

      {/* Messages */}
      <div
        ref={listRef}
        className="relative flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3 flex flex-col gap-1.5"
      >
        {burstLabel && (
          <div className="pointer-events-none sticky top-0 z-10 self-center rounded-full bg-[var(--gc-brand)] text-[var(--gc-brand-on)] px-3 py-1 text-[11px] font-bold shadow-md animate-bounce">
            Sent: {burstLabel}
          </div>
        )}

        {visibleMessages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full gap-2.5 text-center px-4">
            <span className="w-11 h-11 rounded-[12px] grid place-items-center bg-[var(--gc-sunken)] border border-[var(--gc-border)] text-[var(--gc-text-3)]">
              <Icon name="users" size={20} />
            </span>
            <p className="text-[13px] text-[var(--gc-text-3)] leading-relaxed">
              {breakLabel
                ? 'Break time! Tap a quick chant below to hype the room.'
                : 'No messages yet. Say hello to fans watching live.'}
            </p>
          </div>
        )}

        {visibleMessages.map((msg, i) => {
          const isMe = Boolean(me && msg.username === me);
          const showAvatar = i === 0 || visibleMessages[i - 1].username !== msg.username;
          return <ChatBubble key={msg.id} msg={msg} isMe={isMe} showAvatar={showAvatar} />;
        })}
        <div ref={bottomRef} />
      </div>

      {/* Live 1-tap next-ball prediction widget */}
      {matchId && showPredict && (
        <NextBallPredict matchId={matchId} />
      )}

      {/* 1-tap quick chants strip */}
      <div className="px-3 pt-2 pb-1 border-t border-[var(--gc-border)] bg-[var(--gc-bg)]/35 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
        {chants.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => sendQuick(c)}
            className="shrink-0 h-7 px-2.5 rounded-full border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] hover:bg-[var(--gc-ochre-tint)] hover:border-[var(--gc-ochre)]/50 text-[11px] font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-ochre-ink)] whitespace-nowrap cursor-pointer transition-colors"
          >
            {c}
          </button>
        ))}
      </div>

      {/* Composer */}
      <form
        onSubmit={sendMessage}
        className="px-3 pt-1.5 pb-2.5 bg-[var(--gc-bg)]/50 flex flex-col gap-1.5 shrink-0"
      >
        <div className="flex gap-2 items-center">
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={breakLabel ? 'Chat during the break…' : 'Write a message'}
            maxLength={MAX_LEN}
            aria-label="Write a message"
            className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-[10px] bg-[var(--gc-sunken)] border border-[var(--gc-border-strong)] text-[14px] text-[var(--gc-text)] placeholder:text-[var(--gc-text-3)] outline-none focus:border-[var(--gc-brand)] transition-colors"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Send message"
            className="w-[44px] h-[44px] shrink-0 grid place-items-center rounded-[10px] bg-[var(--gc-brand-press)] text-[var(--gc-brand-on)] disabled:bg-[var(--gc-border)] disabled:text-[var(--gc-text-3)] transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Icon name="send" size={18} />
          </button>
        </div>

        <div className="flex items-center justify-between text-[11px] text-[var(--gc-text-3)] px-0.5">
          <span>{connected ? 'Live chat for this match' : 'Reconnecting'}</span>
          <span className={nearLimit ? 'text-[var(--gc-ochre-ink)] tabular-nums' : 'tabular-nums'}>
            {input.length}/{MAX_LEN}
          </span>
        </div>
      </form>
    </div>
  );
}

const LiveChat = memo(LiveChatInner);
export default LiveChat;
