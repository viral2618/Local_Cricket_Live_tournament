'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import AuctionStreamPlayer from '@/components/AuctionStreamPlayer';
import { apiFetch, invalidateCache } from '@/lib/api';
import { appSocket } from '@/lib/appSocket';
import {
  EVENT_REACTION_EMOJIS,
  EVENT_TROPHY_ARENA_POSTER,
  buildEventShareUrl,
  formatChatTime,
  formatCompactCount,
  formatEventSchedule,
  getCountdownParts,
  splitArenaHeadline,
  type EventChatMessage,
  type EventStream,
  type EventTeamSummary,
} from '@/lib/events';

interface FloatingReaction {
  id: string;
  emoji: string;
  offsetX: number;
}

function TeamEmblem({
  team,
  size = 'md',
}: {
  team: { name: string; shortName?: string; logoUrl?: string | null };
  size?: 'sm' | 'md' | 'lg';
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const short = (
    team.shortName ||
    team.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3) ||
    'TM'
  ).toUpperCase();

  const dims =
    size === 'lg'
      ? 'h-14 w-14 sm:h-16 sm:w-16 text-lg sm:text-xl'
      : size === 'md'
      ? 'h-11 w-11 text-sm'
      : 'h-8 w-8 text-[11px]';

  if (team.logoUrl && !imgFailed) {
    return (
      <div
        className={`${dims} shrink-0 overflow-hidden rounded-xl border border-amber-300/35 bg-[#0c1020] p-1`}
      >
        <img
          src={team.logoUrl}
          alt={team.name}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="h-full w-full rounded-lg object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dims} grid shrink-0 place-items-center rounded-xl border border-amber-300/40 bg-[#1a1f36] font-anton tracking-wider text-amber-200`}
      aria-hidden="true"
    >
      {short.slice(0, 3)}
    </div>
  );
}

function OrbitTeamCard({
  team,
  side,
  index,
  isWinner,
}: {
  team: EventTeamSummary;
  side: 'left' | 'right';
  index: number;
  isWinner: boolean;
}) {
  const rowTilt = (index % 3 === 0 ? -3 : index % 3 === 1 ? 0 : 3) * (side === 'left' ? 1 : -1);
  const rotateY = side === 'left' ? 16 : -16;
  const nudge =
    index % 2 === 0
      ? side === 'left'
        ? '-translate-x-1.5'
        : 'translate-x-1.5'
      : side === 'left'
      ? 'translate-x-2'
      : '-translate-x-2';

  return (
    <div
      title={team.name}
      style={{
        transform: `perspective(900px) rotateY(${rotateY}deg) rotateZ(${rowTilt}deg)`,
      }}
      className={`relative flex w-[76px] flex-col items-center gap-1.5 rounded-xl border p-2 transition-transform duration-300 hover:scale-105 lg:w-[86px] ${nudge} ${
        isWinner
          ? 'border-[#f3c53a] bg-[#2a2109]/92 shadow-[0_0_24px_rgba(243,197,58,0.45)]'
          : 'border-white/18 bg-[#0e1428]/88 shadow-[0_10px_24px_rgba(0,0,0,0.55)]'
      }`}
    >
      {isWinner && (
        <span className="absolute -top-2.5 text-[13px] leading-none" aria-hidden="true">
          👑
        </span>
      )}
      <TeamEmblem team={team} size="md" />
      <span className="max-w-full truncate font-anton text-[10px] uppercase tracking-[0.12em] text-[#f1eee4] lg:text-[11px]">
        {team.shortName}
      </span>
    </div>
  );
}

function ChampionConfetti({ triggerKey }: { triggerKey: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (triggerKey <= 0) return;
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = canvas.offsetWidth || window.innerWidth;
      canvas.height = canvas.offsetHeight || window.innerHeight;
    };
    resize();

    const colors = ['#f3c53a', '#fde047', '#ffffff', '#fbbf24', '#d9a929'];
    const particles = Array.from({ length: 84 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.4,
      w: 5 + Math.random() * 6,
      h: 3 + Math.random() * 4,
      vx: (Math.random() - 0.5) * 3.1,
      vy: 2.2 + Math.random() * 3.2,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.22,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));

    const start = performance.now();
    const duration = 4000;
    let raf = 0;

    const draw = (now: number) => {
      const elapsed = now - start;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const fade = elapsed > duration - 1200 ? Math.max(0, (duration - elapsed) / 1200) : 1;

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vRot;
        p.vy += 0.03;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }

      if (elapsed < duration) {
        raf = requestAnimationFrame(draw);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [triggerKey]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40 h-full w-full"
    />
  );
}

function FloatingReactionsLayer({ reactions }: { reactions: FloatingReaction[] }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 right-2 z-[6] w-24 overflow-hidden"
    >
      {reactions.map((r) => (
        <span
          key={r.id}
          style={{ left: `${r.offsetX}%` }}
          className="absolute bottom-4 text-2xl drop-shadow animate-[gcFloatUp_2.2s_ease-out_forwards] motion-reduce:hidden"
        >
          {r.emoji}
        </span>
      ))}
    </div>
  );
}

function TrophyArenaStage({
  stream,
  teams,
  nowMs,
  onShare,
  copied,
  onReplayConfetti,
  reactions,
}: {
  stream: EventStream;
  teams: EventTeamSummary[];
  nowMs: number;
  onShare: () => void;
  copied: boolean;
  onReplayConfetti: () => void;
  reactions: FloatingReaction[];
}) {
  const isUpcoming = stream.status === 'upcoming';
  const isChampionWithWinner = stream.kind === 'champion' && Boolean(stream.winnerTeamName);
  const headline = splitArenaHeadline(stream.headline, stream.kind);
  const scheduleText = formatEventSchedule(stream.scheduledAt);

  const countdown = useMemo(
    () => (isUpcoming ? getCountdownParts(stream.scheduledAt, nowMs) : null),
    [isUpcoming, stream.scheduledAt, nowMs]
  );

  const arenaTeams = useMemo(() => teams.slice(0, 12), [teams]);
  const { leftTeams, rightTeams } = useMemo(() => {
    const left: EventTeamSummary[] = [];
    const right: EventTeamSummary[] = [];
    arenaTeams.forEach((t, idx) => {
      if (idx % 2 === 0) left.push(t);
      else right.push(t);
    });
    return { leftTeams: left, rightTeams: right };
  }, [arenaTeams]);

  const isTeamWinner = (team: EventTeamSummary) => {
    if (!isChampionWithWinner) return false;
    if (stream.winnerTeamId && team.id === stream.winnerTeamId) return true;
    return (
      Boolean(stream.winnerTeamName) &&
      team.name.toLowerCase() === stream.winnerTeamName!.toLowerCase()
    );
  };

  const subtitleLine = useMemo(() => {
    const count = teams.length;
    if (count > 0) return `${count} ${count === 1 ? 'TEAM' : 'TEAMS'} · 1 TROPHY · 1 CHAMPION`;
    return stream.kind === 'opening' ? 'OPENING CEREMONY · GRAND STAGE' : 'GRAND FINALE · 1 CHAMPION';
  }, [teams.length, stream.kind]);

  return (
    <section
      aria-label="Championship arena waiting screen"
      className="relative isolate overflow-hidden rounded-2xl border border-[var(--gc-border-strong)] bg-[#0c1124]"
    >
      <img
        src={EVENT_TROPHY_ARENA_POSTER}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-20 h-full w-full object-cover object-center opacity-85"
      />
      <div
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_50%_38%,rgba(243,197,58,0.08)_0%,rgba(12,17,36,0.48)_54%,rgba(8,11,24,0.92)_100%)]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[56%] bg-gradient-to-t from-[#080c1a] via-[#0c1124]/72 to-transparent"
        aria-hidden="true"
      />

      {/* Top status bar inside arena */}
      <div className="relative z-10 flex items-center justify-between gap-2 border-b border-white/10 bg-black/30 px-4 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#f3c53a]">
          <span className="truncate">
            {stream.kind === 'opening' ? 'Opening Ceremony' : 'Championship Finale'}
          </span>
          <span aria-hidden="true" className="text-white/35">·</span>
          <span className="shrink-0 text-white/80">
            {isUpcoming ? 'Starting Soon' : 'Standby'}
          </span>
        </div>

        <button
          type="button"
          onClick={onShare}
          className="inline-flex min-h-[34px] shrink-0 cursor-pointer items-center rounded-lg border border-white/18 bg-black/45 px-3 text-xs font-semibold text-white transition-colors hover:bg-black/65 whitespace-nowrap"
        >
          {copied ? 'Link copied' : 'Share'}
        </button>
      </div>

      {/* Central Arena with Left & Right Orbiting Team Cards (md+) */}
      <div className="relative z-10 flex min-h-[360px] flex-col items-center justify-between px-4 pb-6 pt-5 sm:min-h-[440px] sm:px-6 sm:pb-8">
        <div className="relative flex w-full max-w-[900px] flex-1 items-center justify-center">
          {leftTeams.length > 0 && (
            <div className="hidden flex-1 flex-col items-start justify-center gap-3 pl-1 md:flex lg:gap-3.5">
              {leftTeams.map((t, i) => (
                <OrbitTeamCard
                  key={t.id}
                  team={t}
                  side="left"
                  index={i}
                  isWinner={isTeamWinner(t)}
                />
              ))}
            </div>
          )}

          <div className="flex flex-[1.5] flex-col items-center justify-center py-4 text-center md:py-8">
            {isChampionWithWinner ? (
              <div className="mb-3 flex flex-col items-center gap-2 rounded-2xl border border-[#f3c53a]/50 bg-[#0d1226]/82 px-5 py-3.5 backdrop-blur-sm">
                <span className="text-[10.5px] font-bold uppercase tracking-[0.2em] text-[#f3c53a]">
                  Champions
                </span>
                <TeamEmblem
                  team={{
                    name: stream.winnerTeamName || 'Champion',
                    logoUrl: stream.winnerTeamLogo,
                  }}
                  size="lg"
                />
                <p className="font-anton text-2xl uppercase tracking-wide text-white sm:text-3xl">
                  {stream.winnerTeamName}
                </p>
                <button
                  type="button"
                  onClick={onReplayConfetti}
                  className="mt-1 inline-flex min-h-[34px] cursor-pointer items-center rounded-lg bg-[#f3c53a] px-3.5 text-[11px] font-bold uppercase tracking-wider text-[#151b34] transition-opacity hover:opacity-90 whitespace-nowrap"
                >
                  Celebrate Again
                </button>
              </div>
            ) : (
              <div className="h-[116px] sm:h-[164px] md:h-[188px]" aria-hidden="true" />
            )}

            <h1 className="flex flex-col items-center uppercase leading-[0.88] drop-shadow-[0_8px_24px_rgba(0,0,0,0.88)]">
              {headline.top && (
                <span className="font-anton text-[clamp(30px,5.8vw,58px)] tracking-[0.04em] text-white">
                  {headline.top}
                </span>
              )}
              <span className="font-anton text-[clamp(40px,7.6vw,76px)] tracking-[0.03em] text-[#f3c53a]">
                {headline.bottom}
              </span>
            </h1>

            <p className="mt-3 text-[11.5px] font-bold uppercase tracking-[0.2em] text-white/90 sm:text-[13px]">
              {subtitleLine}
            </p>

            {countdown?.active && (
              <div
                aria-label="Countdown to start"
                className="mt-5 grid grid-cols-4 gap-2 sm:gap-2.5"
              >
                {[
                  { label: 'DAYS', value: countdown.days },
                  { label: 'HRS', value: countdown.hours },
                  { label: 'MIN', value: countdown.minutes },
                  { label: 'SEC', value: countdown.seconds },
                ].map((unit) => (
                  <div
                    key={unit.label}
                    className="flex min-w-[54px] flex-col items-center rounded-xl border border-white/16 bg-[#0f152c]/88 px-2.5 py-2 sm:min-w-[64px]"
                  >
                    <span className="font-anton text-2xl leading-none tabular-nums text-[#f3c53a] sm:text-3xl">
                      {String(unit.value).padStart(2, '0')}
                    </span>
                    <span className="mt-1 text-[9.5px] font-bold tracking-[0.14em] text-white/70">
                      {unit.label}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {(scheduleText || stream.venue) && (
              <p className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs font-medium text-white/85 sm:text-sm">
                {scheduleText && <span>{scheduleText}</span>}
                {scheduleText && stream.venue && <span aria-hidden="true">·</span>}
                {stream.venue && <span>{stream.venue}</span>}
              </p>
            )}

            <p className="mt-3.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#f3c53a]/90">
              {isUpcoming
                ? 'Live video begins here automatically'
                : 'Champion showcase · Live chat open'}
            </p>
          </div>

          {rightTeams.length > 0 && (
            <div className="hidden flex-1 flex-col items-end justify-center gap-3 pr-1 md:flex lg:gap-3.5">
              {rightTeams.map((t, i) => (
                <OrbitTeamCard
                  key={t.id}
                  team={t}
                  side="right"
                  index={i}
                  isWinner={isTeamWinner(t)}
                />
              ))}
            </div>
          )}
        </div>

        {/* Mobile Team Strip (<md) */}
        {arenaTeams.length > 0 && (
          <div className="mt-4 w-full md:hidden">
            <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
              {arenaTeams.map((t) => {
                const winner = isTeamWinner(t);
                return (
                  <div
                    key={t.id}
                    className={`flex w-[70px] shrink-0 flex-col items-center gap-1 rounded-xl border p-2 ${
                      winner
                        ? 'border-[#f3c53a] bg-[#2a2109]/88'
                        : 'border-white/16 bg-[#0f152c]/88'
                    }`}
                  >
                    <TeamEmblem team={t} size="sm" />
                    <span className="max-w-full truncate font-anton text-[10px] uppercase tracking-[0.1em] text-white">
                      {t.shortName}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <FloatingReactionsLayer reactions={reactions} />
    </section>
  );
}

export default function EventStage({ selectedId }: { selectedId: string }) {
  const [stream, setStream] = useState<EventStream | null>(null);
  const [allStreams, setAllStreams] = useState<EventStream[]>([]);
  const [teams, setTeams] = useState<EventTeamSummary[]>([]);
  const [messages, setMessages] = useState<EventChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [viewerCount, setViewerCount] = useState(0);
  const [copied, setCopied] = useState(false);

  const [chatText, setChatText] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState('');
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [confettiTick, setConfettiTick] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const socketRef = useRef<ReturnType<typeof appSocket> | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const celebratedRef = useRef(false);

  const loadInitial = useCallback(async () => {
    if (!selectedId) return;
    setLoading(true);
    setNotFound(false);
    try {
      invalidateCache(`/api/events/${selectedId}`);
      invalidateCache('/api/events');
      const [detailRes, chatRes, listRes] = await Promise.all([
        apiFetch(`/api/events/${selectedId}`, { cache: 'no-store' }),
        apiFetch(`/api/events/${selectedId}/chat`, { cache: 'no-store' }).catch(() => ({ messages: [] })),
        apiFetch('/api/events', { cache: 'no-store' }).catch(() => ({ streams: [] })),
      ]);
      const fetchedStream = detailRes?.stream as EventStream | undefined;
      if (!fetchedStream) {
        setNotFound(true);
        setStream(null);
      } else {
        setStream(fetchedStream);
        setTeams(Array.isArray(detailRes?.teams) ? (detailRes.teams as EventTeamSummary[]) : []);
        setViewerCount(Number(fetchedStream.viewerCount || 0));
      }
      setAllStreams(Array.isArray(listRes?.streams) ? (listRes.streams as EventStream[]) : []);
      setMessages(Array.isArray(chatRes?.messages) ? (chatRes.messages as EventChatMessage[]) : []);
    } catch (err: any) {
      if (err?.status === 404 || String(err?.message || '').toLowerCase().includes('not found')) {
        setNotFound(true);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    celebratedRef.current = false;
    loadInitial();
  }, [loadInitial]);

  // Trigger celebratory gold confetti once when landing on a Champion event with a winner
  useEffect(() => {
    if (
      stream &&
      stream.kind === 'champion' &&
      stream.winnerTeamName &&
      !celebratedRef.current
    ) {
      celebratedRef.current = true;
      setConfettiTick((n) => n + 1);
    }
  }, [stream]);

  // Live 1s clock while waiting for upcoming scheduled start
  const needsLiveClock = Boolean(stream && stream.status === 'upcoming' && stream.scheduledAt);

  useEffect(() => {
    if (!needsLiveClock) return;
    setNowMs(Date.now());
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [needsLiveClock]);

  // Socket.IO realtime updates, viewers, chat & floating reactions
  useEffect(() => {
    if (!selectedId) return;
    const apiBase = process.env.NEXT_PUBLIC_API_URL || '';
    const socket = appSocket(apiBase);
    socketRef.current = socket;

    const joinRoom = () => {
      socket.emit('event:join', selectedId);
      socket.emit('event:lobby:join');
    };

    socket.on('connect', joinRoom);
    if (socket.connected) joinRoom();

    socket.on('event:list:update', (payload: { stream?: EventStream }) => {
      if (payload?.stream?.id) {
        const u = payload.stream;
        setAllStreams((prev) => {
          const exists = prev.some((s) => s.id === u.id);
          return exists ? prev.map((s) => (s.id === u.id ? u : s)) : [...prev, u];
        });
      } else {
        invalidateCache('/api/events');
        apiFetch('/api/events', { cache: 'no-store' })
          .then((r) => {
            if (Array.isArray(r?.streams)) setAllStreams(r.streams as EventStream[]);
          })
          .catch(() => {});
      }
    });

    socket.on('event:update', (updated: EventStream) => {
      if (!updated) return;
      setAllStreams((prev) => {
        const exists = prev.some((s) => s.id === updated.id);
        return exists ? prev.map((s) => (s.id === updated.id ? updated : s)) : [...prev, updated];
      });
      if (updated.id !== selectedId) return;
      setStream((prev) => {
        const gainedWinner =
          updated.kind === 'champion' &&
          updated.winnerTeamName &&
          updated.winnerTeamName !== prev?.winnerTeamName;
        if (gainedWinner) setConfettiTick((n) => n + 1);
        return updated;
      });
      setNowMs(Date.now());
      if (typeof updated.viewerCount === 'number') setViewerCount(updated.viewerCount);
    });

    socket.on('event:viewers', (payload: { id?: string; viewerCount?: number }) => {
      if (payload?.id === selectedId && typeof payload.viewerCount === 'number') {
        setViewerCount(payload.viewerCount);
      }
    });

    socket.on('event:chat:message', (msg: EventChatMessage) => {
      if (!msg || msg.eventId !== selectedId) return;
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg].slice(-100);
      });
    });

    socket.on('event:chat:cleared', (payload: { id?: string }) => {
      if (payload?.id === selectedId) setMessages([]);
    });

    socket.on('event:reaction', (payload: { id?: string; emoji?: string }) => {
      if (!payload?.emoji) return;
      const rid = payload.id || `${Date.now()}-${Math.random()}`;
      const offsetX = 12 + Math.random() * 58;
      setReactions((prev) => [...prev.slice(-14), { id: rid, emoji: payload.emoji!, offsetX }]);
      window.setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== rid));
      }, 2200);
    });

    socket.on('event:deleted', (payload: { id?: string }) => {
      if (payload?.id === selectedId) {
        setNotFound(true);
        setStream(null);
      }
    });

    return () => {
      socket.emit('event:leave', selectedId);
      socket.emit('event:lobby:leave');
      socket.disconnect();
      socketRef.current = null;
    };
  }, [selectedId]);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (!el || !stickToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const handleChatScroll = () => {
    const el = chatScrollRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distFromBottom < 80;
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatText.trim();
    if (!trimmed || sending || !socketRef.current) return;
    setSending(true);
    setChatError('');
    const clientId = `ev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    socketRef.current.emit(
      'event:chat:send',
      { eventId: selectedId, text: trimmed, clientId },
      (res: { ok?: boolean; error?: string; message?: EventChatMessage }) => {
        setSending(false);
        if (!res?.ok) {
          setChatError(res?.error || 'Could not send message.');
          return;
        }
        setChatText('');
        stickToBottomRef.current = true;
        if (res.message) {
          setMessages((prev) =>
            prev.some((m) => m.id === res.message!.id) ? prev : [...prev, res.message!].slice(-100)
          );
        }
      }
    );
  };

  const handleReaction = (emoji: string) => {
    socketRef.current?.emit('event:reaction:send', { eventId: selectedId, emoji });
  };

  const handleShare = async () => {
    const url = buildEventShareUrl(selectedId);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const hasVideo = Boolean(stream?.youtubeVideoId);
  const isLive = stream?.status === 'live';
  const showLivePlayer = Boolean(isLive && hasVideo);
  const showReplayPlayer = Boolean(stream?.status === 'ended' && hasVideo);
  const showPlayer = showLivePlayer || showReplayPlayer;
  const showChampionBanner = Boolean(
    showPlayer && stream?.kind === 'champion' && stream?.winnerTeamName
  );
  const scheduleLabel = stream ? formatEventSchedule(stream.scheduledAt) : '';
  const metaParts = [stream?.subtitle, stream?.venue, scheduleLabel].filter(Boolean);
  const playerFooterMeta = metaParts.join(' · ') || stream?.title || '';

  return (
    <AppShell liveCount={allStreams.filter((s) => s.status === 'live').length}>
      <ChampionConfetti triggerKey={confettiTick} />

      <main className="mx-auto flex w-full max-w-[1280px] flex-col gap-5 px-4 pb-24 pt-4 sm:px-6 sm:pt-6">
        {/* Top Broadcast Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--gc-border)] pb-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/events"
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] px-3 text-xs font-semibold text-[var(--gc-text)] transition-colors hover:bg-[var(--gc-raised)] whitespace-nowrap"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
                <path d="m15 18-6-6 6-6" />
              </svg>
              Finals
            </Link>
            {stream && (
              <div className="min-w-0">
                <h1 className="truncate font-anton text-xl uppercase tracking-wide text-[var(--gc-text)] sm:text-2xl">
                  {stream.title}
                </h1>
                <p className="truncate text-xs text-[var(--gc-text-3)]">
                  {stream.kind === 'opening' ? 'Opening Ceremony' : 'Championship Finale'}
                  {stream.venue ? ` · ${stream.venue}` : ''}
                  {scheduleLabel ? ` · ${scheduleLabel}` : ''}
                </p>
              </div>
            )}
          </div>

          {stream && (
            <div className="flex shrink-0 items-center gap-3 text-xs">
              {isLive && (
                <span className="inline-flex shrink-0 items-center gap-1.5 font-bold uppercase tracking-[0.12em] text-[var(--gc-live-ink)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--gc-live)] animate-pulse motion-reduce:animate-none" aria-hidden="true" />
                  Live
                </span>
              )}
              {showReplayPlayer && (
                <span className="shrink-0 font-bold uppercase tracking-[0.12em] text-[var(--gc-text-2)]">
                  Replay
                </span>
              )}
              {viewerCount > 0 && (
                <span className="shrink-0 font-semibold tabular-nums text-[var(--gc-text-2)]">
                  {formatCompactCount(viewerCount)} watching
                </span>
              )}
              <button
                type="button"
                onClick={handleShare}
                className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] px-3.5 text-xs font-semibold text-[var(--gc-text)] transition-colors hover:bg-[var(--gc-raised)] whitespace-nowrap"
              >
                {copied ? 'Copied' : 'Share'}
              </button>
            </div>
          )}
        </header>

        {/* 2-Way Ceremony Switcher (Opening Ceremony | Final Champion) */}
        {(() => {
          const openingTarget = allStreams.find((s) => s.kind === 'opening');
          const championTarget = allStreams.find((s) => s.kind === 'champion');
          if (!openingTarget || !championTarget) return null;
          const items = [
            { stream: openingTarget, label: 'Opening Ceremony' },
            { stream: championTarget, label: 'Final Champion' },
          ];
          return (
            <nav
              aria-label="Switch ceremony stream"
              className="flex w-full max-w-md items-center gap-1 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-1"
            >
              {items.map(({ stream: item, label }) => {
                const active = item.id === selectedId || item.kind === stream?.kind;
                const itemLive = item.status === 'live';
                return (
                  <Link
                    key={item.id}
                    href={`/events/${item.id}`}
                    className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                        : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                    }`}
                  >
                    {itemLive && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          active ? 'bg-[var(--gc-live)]' : 'bg-[var(--gc-live)] animate-pulse motion-reduce:animate-none'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate">{label}</span>
                  </Link>
                );
              })}
            </nav>
          );
        })()}

        {/* Loading */}
        {loading && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_348px]">
            <div className="aspect-video w-full rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)]" />
            <div className="h-[360px] w-full rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] lg:h-full" />
          </div>
        )}

        {/* Not Found */}
        {!loading && notFound && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] px-6 py-14 text-center">
            <p className="font-anton text-2xl uppercase tracking-wide text-[var(--gc-text)]">
              Event not found
            </p>
            <p className="max-w-sm text-sm text-[var(--gc-text-2)]">
              This ceremony stream may have moved or been removed. Check the Finals lobby for active broadcasts.
            </p>
            <Link
              href="/events"
              className="mt-2 inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gc-brand)] px-5 text-xs font-bold text-[var(--gc-brand-on)] whitespace-nowrap"
            >
              Open Finals Lobby
            </Link>
          </div>
        )}

        {/* Active Broadcast Theater Layout */}
        {!loading && stream && (
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_348px]">
            {/* Left Main Stage */}
            <div className="flex min-w-0 flex-col gap-4">
              {showChampionBanner && (
                <section
                  aria-label="Tournament Champions"
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] px-5 py-4"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <TeamEmblem
                      team={{
                        name: stream.winnerTeamName || 'Champion',
                        logoUrl: stream.winnerTeamLogo,
                      }}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--gc-brand)]">
                        Tournament Champions
                      </p>
                      <h2 className="truncate font-anton text-2xl uppercase tracking-wide text-[var(--gc-text)] sm:text-3xl">
                        {stream.winnerTeamName}
                      </h2>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfettiTick((n) => n + 1)}
                    className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center rounded-xl bg-[var(--gc-brand)] px-4 text-xs font-bold uppercase tracking-wider text-[var(--gc-brand-on)] transition-opacity hover:opacity-90 whitespace-nowrap"
                  >
                    Celebrate
                  </button>
                </section>
              )}

              {/* Primary Stage: GullyCast Live / Replay Player | Trophy Waiting Arena */}
              {showPlayer ? (
                <AuctionStreamPlayer
                  videoId={stream.youtubeVideoId}
                  title={stream.title}
                  status={showLivePlayer ? 'live' : 'ended'}
                  viewerCount={showLivePlayer ? viewerCount : undefined}
                  posterFirst={showReplayPlayer}
                  posterUrl={showReplayPlayer ? EVENT_TROPHY_ARENA_POSTER : undefined}
                  replayLabel="Replay"
                  footerMeta={playerFooterMeta}
                  autoplay={showLivePlayer}
                  priority={showLivePlayer}
                  className="rounded-2xl border border-[var(--gc-border-strong)]"
                  overlayContent={<FloatingReactionsLayer reactions={reactions} />}
                />
              ) : (
                <TrophyArenaStage
                  stream={stream}
                  teams={teams}
                  nowMs={nowMs}
                  onShare={handleShare}
                  copied={copied}
                  onReplayConfetti={() => setConfettiTick((n) => n + 1)}
                  reactions={reactions}
                />
              )}

              {/* Clean Broadcast Info Strip below stage */}
              <section
                aria-label="Broadcast details"
                className="flex flex-col gap-3 rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--gc-text-3)]">
                      {showLivePlayer
                        ? 'Broadcasting live on GullyCast'
                        : showReplayPlayer
                        ? 'Ceremony replay on GullyCast'
                        : 'Ceremony stage ready'}
                    </p>
                    <p className="text-sm leading-relaxed text-[var(--gc-text-2)]">
                      {stream.subtitle ||
                        (showReplayPlayer
                          ? 'Watch the ceremony replay anytime directly inside GullyCast.'
                          : 'Stay on this page for live reactions, crowd chat, and the official ceremony broadcast.')}
                    </p>
                  </div>
                </div>

                {teams.length > 0 && showPlayer && (
                  <div className="flex items-center gap-2 overflow-x-auto border-t border-[var(--gc-border)] pt-3 no-scrollbar">
                    {teams.slice(0, 12).map((t) => (
                      <div
                        key={t.id}
                        title={t.name}
                        className="flex shrink-0 items-center gap-2 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-raised)] px-2 py-1.5"
                      >
                        <TeamEmblem team={t} size="sm" />
                        <span className="font-anton text-[11px] uppercase tracking-wider text-[var(--gc-text)]">
                          {t.shortName}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Right Rail Live Chat */}
            <aside
              aria-label="Live chat"
              className="flex flex-col overflow-hidden rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] lg:sticky lg:top-4"
            >
              {/* Chat Header */}
              <div className="flex items-center justify-between gap-2 border-b border-[var(--gc-border)] px-4 py-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-[var(--gc-text)]">Live Chat</h2>
                  <span className="text-xs font-medium tabular-nums text-[var(--gc-text-3)]">
                    {messages.length}
                  </span>
                </div>
                {viewerCount > 0 && (
                  <span className="text-[11px] font-semibold tabular-nums text-[var(--gc-text-3)]">
                    {formatCompactCount(viewerCount)} here
                  </span>
                )}
              </div>

              {/* Quick Emoji Reactions */}
              <div
                className="flex items-center justify-between gap-1 border-b border-[var(--gc-border)] bg-[var(--gc-raised)]/40 px-3 py-2"
                role="group"
                aria-label="Quick reactions"
              >
                {EVENT_REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleReaction(emoji)}
                    aria-label={`Send ${emoji} reaction`}
                    className="grid h-9 flex-1 cursor-pointer place-items-center rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] text-base transition-transform hover:scale-105 active:scale-95 motion-reduce:transition-none"
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              {/* Message Feed */}
              <div
                ref={chatScrollRef}
                onScroll={handleChatScroll}
                className="flex h-[320px] flex-col gap-2.5 overflow-y-auto px-4 py-3 lg:h-[420px]"
              >
                {messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
                    <p className="text-sm font-semibold text-[var(--gc-text-2)]">
                      No messages yet
                    </p>
                    <p className="text-xs text-[var(--gc-text-3)]">
                      Start cheering for your team below.
                    </p>
                  </div>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className="flex items-start gap-2.5">
                      <span
                        style={{ backgroundColor: m.color || '#f3c53a' }}
                        className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-bold uppercase text-[#151b34]"
                        aria-hidden="true"
                      >
                        {(m.author || 'V').slice(0, 1)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <span
                            className="truncate text-xs font-bold"
                            style={{ color: m.color || 'var(--gc-brand)' }}
                          >
                            {m.author}
                          </span>
                          <span className="shrink-0 text-[10.5px] tabular-nums text-[var(--gc-text-3)]">
                            {formatChatTime(m.createdAt)}
                          </span>
                        </div>
                        <p className="break-words text-sm leading-snug text-[var(--gc-text)]">
                          {m.text}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Composer */}
              <form
                onSubmit={handleSendChat}
                className="flex flex-col gap-1.5 border-t border-[var(--gc-border)] bg-[var(--gc-raised)]/45 p-3"
              >
                {chatError && (
                  <p className="px-1 text-xs font-medium text-[var(--gc-live-ink)]">{chatError}</p>
                )}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    maxLength={280}
                    placeholder="Say something to the crowd…"
                    aria-label="Chat message"
                    className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] px-3.5 text-sm text-[var(--gc-text)] placeholder-[var(--gc-text-3)] outline-none focus:border-[var(--gc-brand)]"
                  />
                  <button
                    type="submit"
                    disabled={sending || !chatText.trim()}
                    className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[var(--gc-brand)] px-4 text-sm font-bold text-[var(--gc-brand-on)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                  >
                    {sending ? '…' : 'Send'}
                  </button>
                </div>
              </form>
            </aside>
          </div>
        )}
      </main>

      <style jsx global>{`
        @keyframes gcFloatUp {
          0% {
            transform: translateY(0) scale(0.85);
            opacity: 0;
          }
          12% {
            opacity: 1;
            transform: translateY(-20px) scale(1.1);
          }
          100% {
            transform: translateY(-260px) scale(0.95);
            opacity: 0;
          }
        }
      `}</style>
    </AppShell>
  );
}
