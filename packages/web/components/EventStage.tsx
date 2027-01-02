'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { apiFetch, invalidateCache } from '@/lib/api';
import { appSocket } from '@/lib/appSocket';
import {
  EVENT_REACTION_EMOJIS,
  EVENT_TROPHY_ARENA_POSTER,
  buildEventShareUrl,
  buildYouTubeLiveEmbedUrl,
  formatChatTime,
  formatCompactCount,
  formatEventSchedule,
  getCountdownParts,
  getYouTubeWatchUrl,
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
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const short = (
    team.shortName ||
    team.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3) ||
    'TM'
  ).toUpperCase();

  const dims =
    size === 'xl'
      ? 'h-20 w-20 sm:h-24 sm:w-24 text-2xl sm:text-3xl'
      : size === 'lg'
      ? 'h-14 w-14 sm:h-16 sm:w-16 text-lg sm:text-xl'
      : size === 'md'
      ? 'h-11 w-11 sm:h-12 sm:w-12 text-sm'
      : 'h-9 w-9 text-xs';

  if (team.logoUrl && !imgFailed) {
    return (
      <div
        className={`${dims} shrink-0 overflow-hidden rounded-xl border border-amber-300/40 bg-black/75 p-1 shadow-[0_0_20px_rgba(245,184,61,0.25)]`}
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
      className={`${dims} grid shrink-0 place-items-center rounded-xl border border-amber-300/50 bg-gradient-to-br from-[#2a200d] via-[#12100b] to-[#2e2008] font-anton tracking-wider text-amber-200 shadow-[0_0_20px_rgba(245,184,61,0.25)]`}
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
  const rowTilt = (index % 3 === 0 ? -4 : index % 3 === 1 ? 0 : 4) * (side === 'left' ? 1 : -1);
  const rotateY = side === 'left' ? 20 : -20;
  const nudge =
    index % 2 === 0
      ? side === 'left'
        ? '-translate-x-2'
        : 'translate-x-2'
      : side === 'left'
      ? 'translate-x-3'
      : '-translate-x-3';

  return (
    <div
      title={team.name}
      style={{
        transform: `perspective(900px) rotateY(${rotateY}deg) rotateZ(${rowTilt}deg)`,
      }}
      className={`group relative flex w-[78px] flex-col items-center gap-1.5 rounded-xl border p-2 transition-transform duration-300 hover:scale-105 lg:w-[92px] ${nudge} ${
        isWinner
          ? 'border-amber-200 bg-gradient-to-b from-[#3d2b06]/95 via-[#181207]/95 to-[#2b1d04]/95 shadow-[0_0_28px_rgba(251,191,36,0.65)]'
          : 'border-amber-400/55 bg-gradient-to-b from-[#171209]/92 via-[#090807]/92 to-[#1f1608]/92 shadow-[0_10px_28px_rgba(0,0,0,0.75)]'
      }`}
    >
      <div
        className="pointer-events-none absolute inset-[2px] rounded-[9px] border border-amber-200/20"
        aria-hidden="true"
      />
      {isWinner && (
        <span className="absolute -top-2.5 text-[14px] leading-none drop-shadow" aria-hidden="true">
          👑
        </span>
      )}
      <TeamEmblem team={team} size="md" />
      <span className="max-w-full truncate font-anton text-[10.5px] uppercase tracking-[0.12em] text-amber-100 lg:text-[11.5px]">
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

    const colors = ['#fde047', '#f59e0b', '#ffffff', '#fbbf24', '#fcd34d', '#d97706'];
    const particles = Array.from({ length: 90 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.4,
      w: 5 + Math.random() * 6,
      h: 3 + Math.random() * 4,
      vx: (Math.random() - 0.5) * 3.2,
      vy: 2.2 + Math.random() * 3.4,
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.22,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1,
    }));

    const start = performance.now();
    const duration = 4200;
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
        ctx.globalAlpha = p.alpha * fade;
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

function TrophyArenaStage({
  stream,
  teams,
  onShare,
  copied,
  onReplayConfetti,
}: {
  stream: EventStream;
  teams: EventTeamSummary[];
  onShare: () => void;
  copied: boolean;
  onReplayConfetti: () => void;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const isUpcoming = stream.status === 'upcoming';
  const isChampionWithWinner = stream.kind === 'champion' && Boolean(stream.winnerTeamName);
  const headline = splitArenaHeadline(stream.headline, stream.kind);
  const scheduleText = formatEventSchedule(stream.scheduledAt);

  useEffect(() => {
    if (!isUpcoming || !stream.scheduledAt) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [isUpcoming, stream.scheduledAt]);

  const countdown = useMemo(
    () => (isUpcoming ? getCountdownParts(stream.scheduledAt, nowMs) : null),
    [isUpcoming, stream.scheduledAt, nowMs]
  );

  // Cap orbiting visual slots to 12 balanced cards (6 left, 6 right) matching Image 2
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
      className="relative isolate overflow-hidden rounded-2xl border border-amber-400/45 bg-[#090704] shadow-[0_24px_80px_rgba(245,158,11,0.18)]"
    >
      {/* Background artwork matching Image 2 */}
      <img
        src={EVENT_TROPHY_ARENA_POSTER}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-20 h-full w-full object-cover object-center opacity-90"
      />
      {/* Cinematic molten vignette for crisp text readability */}
      <div
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_50%_38%,rgba(255,200,55,0.08)_0%,rgba(8,6,4,0.45)_52%,rgba(4,3,2,0.92)_100%)]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[55%] bg-gradient-to-t from-black via-black/75 to-transparent"
        aria-hidden="true"
      />

      {/* Top status bar inside arena */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-4 pt-4 sm:px-6">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-200/95">
          <span
            className={`h-2 w-2 rounded-full ${
              isUpcoming ? 'bg-amber-300' : 'bg-emerald-400'
            }`}
            aria-hidden="true"
          />
          <span>
            {stream.kind === 'opening' ? 'Opening Ceremony' : 'Championship Ceremony'}
          </span>
          <span aria-hidden="true" className="text-amber-300/50">·</span>
          <span className="text-amber-100/80">
            {isUpcoming ? 'Waiting Screen' : 'Standby'}
          </span>
        </div>

        <button
          type="button"
          onClick={onShare}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-300/40 bg-black/55 px-3 text-xs font-semibold text-amber-100 backdrop-blur-sm transition-colors hover:bg-black/75"
        >
          <span>{copied ? 'Link copied' : 'Share'}</span>
        </button>
      </div>

      {/* Central Arena with Left & Right Orbiting Team Cards (md+) */}
      <div className="relative z-10 flex min-h-[360px] flex-col items-center justify-between px-4 pb-6 pt-6 sm:min-h-[460px] sm:px-6 sm:pb-8 md:min-h-[540px]">
        <div className="relative flex w-full max-w-[980px] flex-1 items-center justify-center">
          {/* Left orbiting cards */}
          {leftTeams.length > 0 && (
            <div className="hidden flex-1 flex-col items-start justify-center gap-3 pl-1 md:flex lg:gap-4 lg:pl-4">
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

          {/* Central clear breathing zone framing the trophy in the poster artwork */}
          <div className="flex flex-[1.5] flex-col items-center justify-center py-4 text-center md:py-10">
            {isChampionWithWinner && (
              <div className="mb-3 flex flex-col items-center gap-2 rounded-2xl border border-amber-300/60 bg-black/65 px-5 py-3.5 backdrop-blur-md shadow-[0_0_40px_rgba(251,191,36,0.35)]">
                <span className="text-[10.5px] font-bold uppercase tracking-[0.22em] text-amber-300">
                  Champions
                </span>
                <TeamEmblem
                  team={{
                    name: stream.winnerTeamName || 'Champion',
                    logoUrl: stream.winnerTeamLogo,
                  }}
                  size="lg"
                />
                <p className="font-anton text-2xl uppercase tracking-wide text-amber-100 sm:text-3xl">
                  {stream.winnerTeamName}
                </p>
                <button
                  type="button"
                  onClick={onReplayConfetti}
                  className="mt-1 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-300 to-yellow-500 px-3 text-[11px] font-bold uppercase tracking-wider text-black transition-opacity hover:opacity-90"
                >
                  Celebrate Again
                </button>
              </div>
            )}

            {/* Spacer so trophy in background shines cleanly above headline on non-winner view */}
            {!isChampionWithWinner && (
              <div className="h-[130px] sm:h-[180px] md:h-[210px]" aria-hidden="true" />
            )}

            {/* Signature Image 2 White + Gold Stacked Headline */}
            <h1 className="flex flex-col items-center uppercase leading-[0.86] drop-shadow-[0_10px_28px_rgba(0,0,0,0.92)]">
              {headline.top && (
                <span className="font-anton text-[clamp(34px,6.8vw,68px)] tracking-[0.04em] text-white">
                  {headline.top}
                </span>
              )}
              <span className="bg-gradient-to-b from-[#fff5bd] via-[#ffd447] to-[#e69205] bg-clip-text font-anton text-[clamp(44px,8.6vw,88px)] tracking-[0.03em] text-transparent">
                {headline.bottom}
              </span>
            </h1>

            <p className="mt-3 text-[12px] font-bold uppercase tracking-[0.22em] text-white/95 drop-shadow sm:text-[13.5px]">
              {subtitleLine}
            </p>

            {/* Countdown Timer */}
            {countdown?.active && (
              <div
                aria-label="Countdown to start"
                className="mt-5 grid grid-cols-4 gap-2 sm:gap-3"
              >
                {[
                  { label: 'DAYS', value: countdown.days },
                  { label: 'HRS', value: countdown.hours },
                  { label: 'MIN', value: countdown.minutes },
                  { label: 'SEC', value: countdown.seconds },
                ].map((unit) => (
                  <div
                    key={unit.label}
                    className="flex min-w-[58px] flex-col items-center rounded-xl border border-amber-300/45 bg-black/70 px-2.5 py-2 backdrop-blur-sm sm:min-w-[68px]"
                  >
                    <span className="font-anton text-2xl leading-none tabular-nums text-amber-200 sm:text-3xl">
                      {String(unit.value).padStart(2, '0')}
                    </span>
                    <span className="mt-1 text-[9.5px] font-bold tracking-[0.16em] text-white/75">
                      {unit.label}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Schedule & Venue meta line */}
            {(scheduleText || stream.venue) && (
              <p className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs font-medium text-amber-100/90 sm:text-sm">
                {scheduleText && <span>{scheduleText}</span>}
                {scheduleText && stream.venue && <span aria-hidden="true">·</span>}
                {stream.venue && <span>{stream.venue}</span>}
              </p>
            )}

            {stream.subtitle && (
              <p className="mt-1.5 max-w-md text-xs text-white/80 sm:text-sm">
                {stream.subtitle}
              </p>
            )}

            <p className="mt-4 text-[11.5px] font-semibold uppercase tracking-[0.16em] text-amber-300/90">
              {isUpcoming
                ? 'Stream starting soon · Live chat open below'
                : 'Champion showcase · Live chat open below'}
            </p>
          </div>

          {/* Right orbiting cards */}
          {rightTeams.length > 0 && (
            <div className="hidden flex-1 flex-col items-end justify-center gap-3 pr-1 md:flex lg:gap-4 lg:pr-4">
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

        {/* Mobile Team Strip (<md) so every team logo shines cleanly with zero overlap */}
        {arenaTeams.length > 0 && (
          <div className="mt-4 w-full md:hidden">
            <div className="flex gap-2.5 overflow-x-auto pb-1 no-scrollbar">
              {arenaTeams.map((t) => {
                const winner = isTeamWinner(t);
                return (
                  <div
                    key={t.id}
                    className={`flex w-[74px] shrink-0 flex-col items-center gap-1 rounded-xl border p-2 ${
                      winner
                        ? 'border-amber-200 bg-amber-950/80 shadow-[0_0_18px_rgba(251,191,36,0.5)]'
                        : 'border-amber-400/45 bg-black/75'
                    }`}
                  >
                    <TeamEmblem team={t} size="sm" />
                    <span className="max-w-full truncate font-anton text-[10px] uppercase tracking-[0.1em] text-amber-100">
                      {t.shortName}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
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
  const [mountedOrigin, setMountedOrigin] = useState('');
  const [previewReloadNonce, setPreviewReloadNonce] = useState(0);

  const socketRef = useRef<ReturnType<typeof appSocket> | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const celebratedRef = useRef(false);

  useEffect(() => {
    setMountedOrigin(window.location.origin);
  }, []);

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
  const showPlayer = Boolean(stream && hasVideo && (stream.status === 'live' || stream.status === 'ended'));
  const isLive = stream?.status === 'live';
  const showChampionBanner = Boolean(
    showPlayer && stream?.kind === 'champion' && stream?.winnerTeamName
  );

  return (
    <AppShell>
      <ChampionConfetti triggerKey={confettiTick} />

      <main className="mx-auto flex w-full max-w-[1040px] flex-col gap-5 px-4 pb-24 pt-4 sm:px-5 sm:pt-6">
        {/* Top utility row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/events"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] px-3 text-xs font-semibold text-[var(--gc-text)] transition-colors hover:bg-[var(--gc-raised)]"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="m15 18-6-6 6-6" />
              </svg>
              Finals
            </Link>
            {stream && (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[var(--gc-text)] sm:text-base">
                  {stream.title}
                </p>
              </div>
            )}
          </div>

          {stream && (
            <div className="flex items-center gap-2.5 text-xs text-[var(--gc-text-2)]">
              {isLive && (
                <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-[var(--gc-live)]">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--gc-live)] motion-reduce:animate-none" />
                  Live
                </span>
              )}
              {viewerCount > 0 && (
                <>
                  {isLive && <span aria-hidden="true">·</span>}
                  <span className="tabular-nums font-semibold">
                    {formatCompactCount(viewerCount)} watching
                  </span>
                </>
              )}
              <button
                type="button"
                onClick={handleShare}
                className="inline-flex min-h-[36px] items-center rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] px-3 text-xs font-semibold text-[var(--gc-text)] hover:bg-[var(--gc-raised)]"
              >
                {copied ? 'Copied!' : 'Share'}
              </button>
            </div>
          )}
        </div>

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
              className="inline-flex w-full max-w-md self-center rounded-xl border border-amber-400/35 bg-[var(--gc-surface)] p-1 sm:self-start"
            >
              {items.map(({ stream: item, label }) => {
                const active = item.id === selectedId || item.kind === stream?.kind;
                const itemLive = item.status === 'live';
                return (
                  <Link
                    key={item.id}
                    href={`/events/${item.id}`}
                    className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
                      active
                        ? 'bg-gradient-to-r from-amber-300 to-yellow-500 text-black'
                        : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                    }`}
                  >
                    {itemLive && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          active ? 'bg-red-600' : 'bg-[var(--gc-live)] animate-pulse motion-reduce:animate-none'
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
          <div className="flex min-h-[360px] items-center justify-center rounded-2xl border border-amber-400/25 bg-[var(--gc-surface)]">
            <p className="text-sm font-semibold text-[var(--gc-text-2)]">Loading stage…</p>
          </div>
        )}

        {/* Not Found */}
        {!loading && notFound && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] px-6 py-14 text-center">
            <p className="font-anton text-2xl tracking-wide text-[var(--gc-text)]">
              Event not found
            </p>
            <p className="max-w-sm text-sm text-[var(--gc-text-2)]">
              This ceremony stream may have moved or ended. Check the Finals lobby for active broadcasts.
            </p>
            <Link
              href="/events"
              className="mt-2 inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gc-brand)] px-5 text-xs font-bold text-[var(--gc-brand-on)]"
            >
              Open Finals Lobby
            </Link>
          </div>
        )}

        {/* Active Event Stage */}
        {!loading && stream && (
          <>
            {/* Champion Celebration Hero Strip above video player */}
            {showChampionBanner && (
              <section
                aria-label="Tournament Champions"
                className="relative overflow-hidden rounded-2xl border border-amber-300/60 bg-gradient-to-r from-[#1c1405] via-[#342306] to-[#1c1405] px-5 py-4 shadow-[0_0_40px_rgba(245,158,11,0.22)] sm:px-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-4">
                    <TeamEmblem
                      team={{
                        name: stream.winnerTeamName || 'Champion',
                        logoUrl: stream.winnerTeamLogo,
                      }}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-300">
                        Tournament Champions
                      </p>
                      <h2 className="truncate font-anton text-2xl uppercase tracking-wide text-white sm:text-3xl">
                        {stream.winnerTeamName}
                      </h2>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfettiTick((n) => n + 1)}
                    className="inline-flex min-h-[40px] items-center rounded-xl bg-gradient-to-r from-amber-300 to-yellow-500 px-4 text-xs font-bold uppercase tracking-wider text-black transition-opacity hover:opacity-90"
                  >
                    Celebrate
                  </button>
                </div>
              </section>
            )}

            {/* Video Player (Live / Replay with YouTube ID) OR Trophy Arena Waiting Screen */}
            {showPlayer ? (
              <section
                aria-label={isLive ? 'Live broadcast video' : 'Broadcast replay video'}
                className="relative overflow-hidden rounded-2xl border border-amber-400/40 bg-black shadow-[0_20px_60px_rgba(0,0,0,0.6)]"
              >
                <div className="relative aspect-video w-full bg-black">
                  {mountedOrigin ? (
                    <iframe
                      key={`${stream.youtubeVideoId}-${previewReloadNonce}`}
                      src={buildYouTubeLiveEmbedUrl(stream.youtubeVideoId, {
                        autoplay: isLive,
                        muted: isLive,
                        hideControls: false,
                        enableJsApi: true,
                        origin: mountedOrigin,
                        widgetReferrer: mountedOrigin,
                      })}
                      title={stream.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                      allowFullScreen
                      referrerPolicy="strict-origin-when-cross-origin"
                      className="h-full w-full border-0"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-[#090d14]">
                      <span className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-200/75">
                        Loading live player…
                      </span>
                    </div>
                  )}

                  {/* Floating live emoji reactions */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-2 w-24 overflow-hidden"
                  >
                    {reactions.map((r) => (
                      <span
                        key={r.id}
                        style={{ left: `${r.offsetX}%` }}
                        className="absolute bottom-2 text-2xl drop-shadow animate-[gcFloatUp_2.2s_ease-out_forwards] motion-reduce:hidden"
                      >
                        {r.emoji}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Compact video footer with reliable Reload & Open on YouTube fallback */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-300/20 bg-[#0d0a05] px-4 py-2.5 text-xs text-amber-100/85">
                  <div className="min-w-0 truncate">
                    <span>{stream.subtitle || stream.title}</span>
                    {stream.venue && (
                      <span className="ml-2 text-amber-200/70">· {stream.venue}</span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewReloadNonce((n) => n + 1)}
                      className="inline-flex min-h-[30px] items-center rounded-lg border border-amber-300/30 bg-white/5 px-2.5 text-[11px] font-semibold text-amber-100 hover:bg-white/10"
                    >
                      Reload
                    </button>
                    <a
                      href={getYouTubeWatchUrl(stream.youtubeVideoId)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[30px] items-center rounded-lg border border-amber-300/35 bg-amber-300/10 px-2.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-300/20"
                    >
                      Open on YouTube ↗
                    </a>
                  </div>
                </div>
              </section>
            ) : (
              <div className="relative">
                <TrophyArenaStage
                  stream={stream}
                  teams={teams}
                  onShare={handleShare}
                  copied={copied}
                  onReplayConfetti={() => setConfettiTick((n) => n + 1)}
                />

                {/* Floating reactions work on the waiting screen too! */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-3 z-20 w-24 overflow-hidden"
                >
                  {reactions.map((r) => (
                    <span
                      key={r.id}
                      style={{ left: `${r.offsetX}%` }}
                      className="absolute bottom-6 text-2xl drop-shadow animate-[gcFloatUp_2.2s_ease-out_forwards] motion-reduce:hidden"
                    >
                      {r.emoji}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* CLEAN LIVE CHAT — the ONLY panel below the video/arena */}
            <section
              aria-label="Live chat"
              className="flex flex-col overflow-hidden rounded-2xl border border-amber-400/25 bg-[var(--gc-surface)]"
            >
              {/* Chat Header + Emoji Reactions */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--gc-border)] px-4 py-3">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-[var(--gc-text)]">Live Chat</h2>
                  <span className="text-xs tabular-nums text-[var(--gc-text-3)]">
                    {messages.length}
                  </span>
                </div>

                <div className="flex items-center gap-1" role="group" aria-label="Quick reactions">
                  {EVENT_REACTION_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => handleReaction(emoji)}
                      aria-label={`Send ${emoji} reaction`}
                      className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] text-lg transition-transform hover:scale-105 active:scale-95 motion-reduce:transition-none"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>

              {/* Message Feed */}
              <div
                ref={chatScrollRef}
                onScroll={handleChatScroll}
                className="flex h-[320px] flex-col gap-2.5 overflow-y-auto px-4 py-3 sm:h-[360px]"
              >
                {messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center gap-1.5 text-center">
                    <p className="text-sm font-semibold text-[var(--gc-text-2)]">
                      No messages yet
                    </p>
                    <p className="text-xs text-[var(--gc-text-3)]">
                      Be the first to cheer for your team.
                    </p>
                  </div>
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className="flex items-start gap-2.5">
                      <span
                        style={{ backgroundColor: m.color || '#f5b83d' }}
                        className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-[11px] font-bold uppercase text-black"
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
                    className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] px-3.5 text-sm text-[var(--gc-text)] placeholder-[var(--gc-text-3)] outline-none focus:border-amber-400/70"
                  />
                  <button
                    type="submit"
                    disabled={sending || !chatText.trim()}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-xl bg-gradient-to-r from-amber-300 to-yellow-500 px-5 text-sm font-bold text-black transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {sending ? '…' : 'Send'}
                  </button>
                </div>
              </form>
            </section>
          </>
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
