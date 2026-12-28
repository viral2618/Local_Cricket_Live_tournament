'use client';

import { useEffect, useState, useCallback, useRef, type FormEvent } from 'react';
import Link from 'next/link';
import { apiFetch, invalidateCache } from '@/lib/api';
import { appSocket } from '@/lib/appSocket';
import { isLowEndPerf } from '@/lib/perf';
import { useAuthStore } from '@/store/authStore';
import {
  formatAuctionSchedule,
  formatChatTime,
  formatCompactCount,
  getYouTubeThumbUrl,
  getYouTubeWatchUrl,
  type AuctionChatMessage,
  type AuctionStream,
} from '@/lib/auction';
import AppShell from '@/components/AppShell';
import AuctionStreamPlayer from '@/components/AuctionStreamPlayer';
import AuctionEndingOverlay from '@/components/AuctionEndingOverlay';
import type { Socket } from 'socket.io-client';

interface AuctionSpatialStageProps {
  /** Optional specific stream ID (when used on /auction/[id]). If omitted, selects featured stream. */
  selectedId?: string;
}

function StatusTag({ status, compact = false }: { status: AuctionStream['status']; compact?: boolean }) {
  if (status === 'live') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full bg-[#e8453c] font-semibold tracking-wide text-white ${
          compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
        }`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
        Live
      </span>
    );
  }
  if (status === 'upcoming') {
    return (
      <span
        className={`inline-flex items-center rounded-full bg-[#f5b83d]/20 font-semibold text-[#f7cc66] border border-[#f5b83d]/35 ${
          compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
        }`}
      >
        Upcoming
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center rounded-full bg-white/12 font-medium text-white/80 ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
      }`}
    >
      Replay
    </span>
  );
}

function SignalBarsIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0 text-[#2dd4bf]">
      <rect x="2" y="8" width="2" height="4" rx="1" fill="currentColor" />
      <rect x="6" y="5" width="2" height="10" rx="1" fill="currentColor" />
      <rect x="10" y="3" width="2" height="12" rx="1" fill="currentColor" />
      <rect x="14" y="7" width="2" height="6" rx="1" fill="currentColor" />
    </svg>
  );
}

function SwitcherCard({
  stream,
  active,
}: {
  stream: AuctionStream;
  active: boolean;
}) {
  const [fallback, setFallback] = useState(false);
  const thumb = getYouTubeThumbUrl(stream.youtubeVideoId, fallback ? 'hqdefault' : 'mqdefault');
  const schedule = formatAuctionSchedule(stream.scheduledAt);

  return (
    <Link
      href={`/auction/${stream.id}`}
      className={`group relative flex h-[96px] flex-col justify-between overflow-hidden rounded-2xl border bg-black/40 p-3 transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5b83d] ${
        active
          ? 'border-[#2dd4bf]/70 shadow-[0_0_0_1px_rgba(45,212,191,0.3)]'
          : 'border-white/12 hover:border-white/28'
      }`}
    >
      <img
        src={thumb}
        alt={stream.title}
        loading="lazy"
        decoding="async"
        onError={() => {
          if (!fallback) setFallback(true);
        }}
        className="absolute inset-0 h-full w-full object-cover opacity-55 transition-transform duration-300 ease-out group-hover:scale-[1.04] motion-reduce:transition-none"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/88 via-black/45 to-black/30" />

      <div className="relative z-10 flex items-center justify-between gap-2">
        <StatusTag status={stream.status} compact />
        {active && (
          <span className="text-[10px] font-semibold text-[#5eead4]">Playing</span>
        )}
      </div>

      <div className="relative z-10 min-w-0">
        <p className="truncate text-[13px] font-semibold leading-tight text-white">
          {stream.title}
        </p>
        <p className="mt-0.5 truncate text-[11px] tabular-nums text-white/70">
          {stream.status === 'live'
            ? typeof stream.viewerCount === 'number' && stream.viewerCount > 0
              ? `${formatCompactCount(stream.viewerCount)} watching`
              : 'Live now'
            : stream.status === 'upcoming' && schedule
            ? schedule
            : stream.subtitle || 'Watch replay'}
        </p>
      </div>
    </Link>
  );
}

export default function AuctionSpatialStage({ selectedId }: AuctionSpatialStageProps) {
  const { user, _hasHydrated } = useAuthStore();
  const isAdmin = _hasHydrated && user?.role === 'admin';

  const [streams, setStreams] = useState<AuctionStream[]>([]);
  const [activeStream, setActiveStream] = useState<AuctionStream | null>(null);
  const [viewerCount, setViewerCount] = useState<number>(0);
  const [messages, setMessages] = useState<AuctionChatMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [chatError, setChatError] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [chatCollapsed, setChatCollapsed] = useState(false);
  const [rightTab, setRightTab] = useState<'info' | 'teams'>('info');
  const [mobileTab, setMobileTab] = useState<'chat' | 'teams' | 'info' | 'streams'>('chat');
  const [showFinale, setShowFinale] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevStatusRef = useRef<{ id: string; status: AuctionStream['status'] } | null>(null);
  const activeId = activeStream?.id || '';

  const fetchStreamsAndTarget = useCallback(
    async (forceFresh = false) => {
      try {
        if (forceFresh) {
          invalidateCache('/api/auctions');
          if (selectedId) invalidateCache(`/api/auctions/${selectedId}`);
        }

        const listRes = await apiFetch(
          '/api/auctions',
          forceFresh ? { cache: 'no-store' } : undefined
        );
        const list = Array.isArray(listRes?.streams) ? (listRes.streams as AuctionStream[]) : [];
        setStreams(list);

        if (selectedId) {
          const fromList = list.find((s) => s.id === selectedId);
          if (fromList) {
            setActiveStream(fromList);
            setViewerCount(fromList.viewerCount ?? 0);
            setNotFound(false);
          } else {
            try {
              const detailRes = await apiFetch(
                `/api/auctions/${encodeURIComponent(selectedId)}`,
                forceFresh ? { cache: 'no-store' } : undefined
              );
              if (detailRes?.stream) {
                setActiveStream(detailRes.stream);
                setViewerCount(detailRes.stream.viewerCount ?? 0);
                setNotFound(false);
              } else {
                setActiveStream(null);
                setNotFound(true);
              }
            } catch {
              setActiveStream(null);
              setNotFound(true);
            }
          }
        } else {
          const featured =
            list.find((s) => s.status === 'live') ||
            list.find((s) => s.status === 'upcoming') ||
            list[0] ||
            null;
          setActiveStream(featured);
          setViewerCount(featured?.viewerCount ?? 0);
          setNotFound(false);
        }
      } catch {
        setActiveStream(null);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedId]
  );

  useEffect(() => {
    fetchStreamsAndTarget(false);
  }, [fetchStreamsAndTarget]);

  // Load real chat messages when active stream changes
  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    apiFetch(`/api/auctions/${encodeURIComponent(activeId)}/chat`, { cache: 'no-store' })
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res?.messages) ? (res.messages as AuctionChatMessage[]) : [];
        setMessages(list);
      })
      .catch(() => {
        if (!cancelled) setMessages([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  // Auto-scroll chat to newest message
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: isLowEndPerf() ? 'auto' : 'smooth', block: 'end' });
  }, [messages.length]);

  // Trigger celebratory Ending Animation whenever an active auction flips to 'ended' live
  useEffect(() => {
    if (!activeStream) {
      prevStatusRef.current = null;
      setShowFinale(false);
      return;
    }
    const prev = prevStatusRef.current;
    if (prev && prev.id === activeStream.id && prev.status !== 'ended' && activeStream.status === 'ended') {
      setShowFinale(true);
    } else if (prev && prev.id !== activeStream.id) {
      setShowFinale(false);
    }
    prevStatusRef.current = { id: activeStream.id, status: activeStream.status };
  }, [activeStream]);

  // Isolated Socket.IO connection for lobby + active stream status, viewers, and live chat
  useEffect(() => {
    const apiBase = process.env.NEXT_PUBLIC_API_URL || '';
    const socket = appSocket(apiBase);
    socketRef.current = socket;

    const joinAll = () => {
      socket.emit('auction:lobby:join');
      if (activeId) socket.emit('auction:join', activeId);
    };

    const onConnect = () => {
      joinAll();
      fetchStreamsAndTarget(true);
    };

    const onListUpdate = () => {
      fetchStreamsAndTarget(true);
    };

    const onUpdate = (payload: AuctionStream) => {
      setStreams((prev) => {
        const exists = prev.some((s) => s.id === payload.id);
        return exists
          ? prev.map((s) => (s.id === payload.id ? { ...s, ...payload } : s))
          : [payload, ...prev];
      });
      if (payload.id === activeId) {
        setActiveStream(payload);
        if (typeof payload.viewerCount === 'number') setViewerCount(payload.viewerCount);
      }
    };

    const onViewers = (payload: { id?: string; viewerCount?: number }) => {
      if (payload?.id === activeId && typeof payload.viewerCount === 'number') {
        setViewerCount(payload.viewerCount);
      }
      if (payload?.id && typeof payload.viewerCount === 'number') {
        setStreams((prev) =>
          prev.map((s) => (s.id === payload.id ? { ...s, viewerCount: payload.viewerCount } : s))
        );
      }
    };

    const onDeleted = (payload: { id?: string }) => {
      if (!payload?.id) return;
      setStreams((prev) => prev.filter((s) => s.id !== payload.id));
      if (payload.id === activeId) {
        if (selectedId) {
          setNotFound(true);
          setActiveStream(null);
        } else {
          fetchStreamsAndTarget(true);
        }
      }
    };

    const onChatMessage = (msg: AuctionChatMessage) => {
      if (!msg || msg.auctionId !== activeId) return;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-99), msg]));
    };

    socket.on('connect', onConnect);
    socket.on('auction:list:update', onListUpdate);
    socket.on('auction:update', onUpdate);
    socket.on('auction:viewers', onViewers);
    socket.on('auction:deleted', onDeleted);
    socket.on('auction:chat:message', onChatMessage);

    if (socket.connected) joinAll();

    return () => {
      socket.emit('auction:lobby:leave');
      if (activeId) socket.emit('auction:leave', activeId);
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, [activeId, selectedId, fetchStreamsAndTarget]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleShare = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const url = activeStream
      ? `${window.location.origin}/auction/${activeStream.id}`
      : `${window.location.origin}/auction`;
    const title = activeStream?.title || 'GullyCast Live Auction';
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable
    }
  }, [activeStream]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    fetchStreamsAndTarget(true);
  }, [fetchStreamsAndTarget]);

  const handleToggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (stageRef.current?.requestFullscreen) {
      stageRef.current.requestFullscreen().catch(() => {});
    }
  }, []);

  const handleSendChat = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      if (!activeId || chatSending) return;
      const text = chatText.trim();
      if (!text) return;

      const socket = socketRef.current;
      if (!socket || !socket.connected) {
        setChatError('Connecting… try again in a second.');
        return;
      }

      setChatError('');
      setChatSending(true);
      const clientId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

      socket.emit(
        'auction:chat:send',
        { auctionId: activeId, text, clientId },
        (res?: { ok?: boolean; error?: string; message?: AuctionChatMessage }) => {
          setChatSending(false);
          if (!res?.ok) {
            setChatError(res?.error || 'Could not send message.');
            return;
          }
          setChatText('');
          if (res.message) {
            setMessages((prev) =>
              prev.some((m) => m.id === res.message!.id) ? prev : [...prev.slice(-99), res.message!]
            );
          }
        }
      );
    },
    [activeId, chatSending, chatText]
  );

  const liveCount = streams.filter((s) => s.status === 'live').length;
  const switcherItems = streams.slice(0, 3);
  const scheduleLabel = formatAuctionSchedule(activeStream?.scheduledAt);

  // Recent distinct viewer initials strictly from real chat participants (never fake avatars)
  const realChatAuthors = Array.from(
    new Map(messages.map((m) => [m.author, m.color])).entries()
  ).slice(-3);

  const infoRows: { label: string; value: string }[] = activeStream
    ? [
        {
          label: 'Status',
          value:
            activeStream.status === 'live'
              ? 'Live Now'
              : activeStream.status === 'upcoming'
              ? 'Upcoming'
              : 'Replay',
        },
        { label: 'Watching', value: String(viewerCount) },
        { label: 'Chat Messages', value: String(messages.length) },
        { label: 'Active Streams', value: String(liveCount) },
        { label: 'Source', value: 'YouTube Live' },
        ...(scheduleLabel ? [{ label: 'Scheduled', value: scheduleLabel }] : []),
      ]
    : [];

  return (
    <AppShell liveCount={liveCount}>
      <div
        className="relative w-full overflow-x-clip text-[#f4f1ea]"
        style={{
          background:
            'radial-gradient(62% 52% at 50% 0%, rgba(112,102,90,0.34) 0%, rgba(56,51,45,0.28) 45%, transparent 100%)',
        }}
      >
        {/* Early YouTube preconnect hints for instant video start */}
        <link rel="preconnect" href="https://www.youtube-nocookie.com" />
        <link rel="preconnect" href="https://i.ytimg.com" />

        <div className="mx-auto w-full max-w-[1320px] px-3 pb-6 pt-1 sm:px-5 sm:py-5 lg:px-6 lg:py-6">
          {/* Main Floating Spatial Glass Frame (Fullscreen target) */}
          <main
            ref={stageRef}
            className="gc-low-stage-frame w-full rounded-[22px] border border-white/16 bg-[#2a2622]/82 p-3 shadow-[0_28px_80px_-20px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.18)] backdrop-blur-2xl sm:rounded-[28px] sm:p-4 lg:p-5"
          >
            {/* Compact Inline Stage Toolbar */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3 sm:mb-4 sm:flex-nowrap">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <Link
                  href={selectedId ? '/auction' : '/home'}
                  aria-label={selectedId ? 'All auctions' : 'Back to home'}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-white/14 bg-white/6 px-2.5 text-xs font-semibold text-white/85 transition-colors hover:bg-white/14 hover:text-white"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M15 18l-6-6 6-6" />
                  </svg>
                  <span className="hidden sm:inline">{selectedId ? 'Auctions' : 'Home'}</span>
                </Link>
                {activeStream && <StatusTag status={activeStream.status} compact />}
                {activeStream ? (
                  <h1 className="min-w-0 truncate text-sm font-bold tracking-tight text-white sm:text-base">
                    {activeStream.title}
                  </h1>
                ) : (
                  <span className="min-w-0 truncate text-sm font-bold tracking-tight text-white sm:text-base">
                    Live Auction
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRefresh}
                  aria-label="Refresh streams"
                  title="Refresh streams"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/14 bg-white/6 text-white/80 transition-colors hover:bg-white/14 hover:text-white"
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className={refreshing ? 'animate-spin' : ''}
                  >
                    <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8" />
                    <path d="M21 3v5h-5" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  aria-label="Copy live link"
                  title={copied ? 'Copied!' : 'Share link'}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/14 bg-white/6 px-3 text-xs font-semibold text-white/85 transition-colors hover:bg-white/14 hover:text-white whitespace-nowrap"
                >
                  {copied ? (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#5eead4" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M20 6L9 17l-5-5" />
                    </svg>
                  ) : (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13" />
                    </svg>
                  )}
                  <span className="hidden sm:inline">{copied ? 'Copied' : 'Share'}</span>
                </button>
                {isAdmin && (
                  <Link
                    href="/admin/auction"
                    aria-label="Manage auction streams"
                    className="inline-flex h-9 items-center gap-1 rounded-full border border-[#f5b83d]/40 bg-[#f5b83d]/16 px-3 text-xs font-semibold text-[#f7cc66] transition-colors hover:bg-[#f5b83d]/26 whitespace-nowrap"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                    <span>Manage</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  aria-label="Toggle fullscreen"
                  title="Fullscreen"
                  className="hidden h-9 w-9 items-center justify-center rounded-full border border-white/14 bg-white/6 text-white/80 transition-colors hover:bg-white/14 hover:text-white sm:flex"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                  </svg>
                </button>
              </div>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_350px]" aria-busy="true">
                <div className="space-y-4">
                  <div className="aspect-video w-full animate-pulse rounded-[22px] bg-white/10" />
                  <div className="h-12 w-full animate-pulse rounded-full bg-white/10" />
                  <div className="grid grid-cols-3 gap-3">
                    <div className="h-24 animate-pulse rounded-2xl bg-white/10" />
                    <div className="h-24 animate-pulse rounded-2xl bg-white/10" />
                    <div className="h-24 animate-pulse rounded-2xl bg-white/10" />
                  </div>
                </div>
                <div className="space-y-4">
                  <div className="h-56 animate-pulse rounded-[22px] bg-white/10" />
                  <div className="h-64 animate-pulse rounded-[22px] bg-white/10" />
                </div>
              </div>
            ) : notFound || (!activeStream && selectedId) ? (
              <div className="flex min-h-[420px] flex-col items-center justify-center rounded-[22px] bg-black/28 px-6 py-12 text-center">
                <h1 className="text-xl font-bold text-white">Stream not found</h1>
                <p className="mt-2 max-w-sm text-sm text-white/70">
                  This auction stream may have ended or been removed.
                </p>
                <Link
                  href="/auction"
                  className="mt-6 inline-flex h-11 items-center rounded-full bg-white px-6 text-sm font-semibold text-[#1c1917] transition-transform active:scale-[0.98]"
                >
                  Back to Live Auction
                </Link>
              </div>
            ) : !activeStream ? (
              <div className="flex min-h-[440px] flex-col items-center justify-center rounded-[22px] bg-black/24 px-6 py-14 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-full border border-white/18 bg-white/10 text-white/90">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M15 10l4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14" />
                    <rect x="3" y="6" width="12" height="12" rx="2" />
                  </svg>
                </div>
                <h1 className="mt-5 text-2xl font-bold tracking-tight text-white">
                  No auction stream is live yet
                </h1>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-white/70">
                  Once an organizer pastes the YouTube Live link, the broadcast and live chat will appear right inside this screen.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <Link
                    href="/home"
                    className="inline-flex h-11 items-center rounded-full border border-white/20 bg-white/10 px-5 text-sm font-semibold text-white hover:bg-white/16"
                  >
                    Back to Home
                  </Link>
                  {isAdmin && (
                    <Link
                      href="/admin/auction"
                      className="inline-flex h-11 items-center rounded-full bg-white px-5 text-sm font-semibold text-[#1c1917]"
                    >
                      Add Live Stream
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start xl:grid-cols-[minmax(0,1fr)_350px]">
                {/* LEFT COLUMN: Video + 3-Capsule Status Strip + Stream Switcher */}
                <div className="flex min-w-0 flex-col gap-3.5">
                  {/* Hero Stream Frame with GullyCast custom controls (no YouTube chrome) */}
                  <div className="relative rounded-[18px] shadow-[0_18px_40px_-16px_rgba(0,0,0,0.75)] sm:rounded-[22px]">
                    <AuctionStreamPlayer
                      videoId={activeStream.youtubeVideoId}
                      title={activeStream.title}
                      status={activeStream.status}
                      viewerCount={viewerCount}
                      posterFirst={activeStream.status === 'upcoming'}
                      autoplay
                      priority
                      className="rounded-[18px] border border-white/10 sm:rounded-[22px]"
                    />
                  </div>

                  {/* 3-Capsule Middle Bar (Mirrors reference screenshot 1:1 with real stream data!) */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {/* Left Capsule: Stream Status + Title */}
                    <div className="flex h-12 min-w-0 items-center gap-2.5 rounded-full border border-white/12 bg-black/38 px-3.5">
                      <StatusTag status={activeStream.status} compact />
                      <span className="truncate text-xs font-semibold text-white">
                        {activeStream.title}
                      </span>
                    </div>

                    {/* Center Capsule: Broadcast Signal Bar */}
                    <div className="flex h-12 flex-col justify-center gap-1.5 rounded-full border border-white/12 bg-black/38 px-4">
                      <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider">
                        <span className="text-[#5eead4]">
                          {activeStream.status === 'live'
                            ? 'On Air'
                            : activeStream.status === 'upcoming'
                            ? 'Scheduled'
                            : 'Replay'}
                        </span>
                        <span className="text-white/65">Broadcast</span>
                        <span className="tabular-nums text-[#f5b83d]">
                          {messages.length} msg
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/14">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width:
                              activeStream.status === 'live'
                                ? '78%'
                                : activeStream.status === 'ended'
                                ? '100%'
                                : '32%',
                            background:
                              activeStream.status === 'live'
                                ? 'linear-gradient(90deg, #2dd4bf 0%, #22d3ee 65%, #f5b83d 100%)'
                                : activeStream.status === 'upcoming'
                                ? '#f5b83d'
                                : 'rgba(255,255,255,0.45)',
                          }}
                        />
                      </div>
                    </div>

                    {/* Right Capsule: Real Watching Count */}
                    <div className="flex h-12 items-center justify-between gap-2.5 rounded-full border border-white/12 bg-black/38 px-3.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {realChatAuthors.length > 0 ? (
                          <div className="flex -space-x-2" aria-hidden="true">
                            {realChatAuthors.map(([author, color]) => (
                              <span
                                key={author}
                                className="flex h-6 w-6 items-center justify-center rounded-full border border-black/80 text-[10px] font-bold text-white"
                                style={{ backgroundColor: color }}
                              >
                                {author.charAt(0).toUpperCase()}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/14 text-white/85">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          </span>
                        )}
                        <span className="truncate text-xs font-semibold tabular-nums text-white">
                          {formatCompactCount(viewerCount)} Watching
                        </span>
                      </div>
                      <SignalBarsIcon />
                    </div>
                  </div>

                  {/* Mobile Tab Switcher (only below lg) */}
                  <div className="grid grid-cols-4 gap-1 rounded-full border border-white/12 bg-black/32 p-1 lg:hidden">
                    {(['chat', 'teams', 'info', 'streams'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setMobileTab(tab)}
                        className={`h-10 min-w-0 truncate rounded-full px-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          mobileTab === tab
                            ? 'bg-white text-[#1b1917]'
                            : 'text-white/75 hover:text-white'
                        }`}
                      >
                        {tab === 'chat'
                          ? `Chat${messages.length > 0 ? ` (${messages.length})` : ''}`
                          : tab === 'teams'
                          ? `Teams${activeStream.teams?.length ? ` (${activeStream.teams.length})` : ''}`
                          : tab === 'info'
                          ? 'Info'
                          : 'Streams'}
                      </button>
                    ))}
                  </div>

                  {/* Bottom 3-Card Stream Switcher (Always visible on desktop; tab-gated on mobile) */}
                  <div
                    className={`grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 ${
                      mobileTab === 'streams' ? 'grid' : 'hidden lg:grid'
                    }`}
                  >
                    {switcherItems.map((item) => (
                      <SwitcherCard
                        key={item.id}
                        stream={item}
                        active={item.id === activeStream.id}
                      />
                    ))}
                    {isAdmin && switcherItems.length < 3 && (
                      <Link
                        href="/admin/auction"
                        className="flex h-[96px] flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-white/22 bg-black/22 text-xs font-semibold text-white/75 transition-colors hover:border-white/40 hover:bg-black/32 hover:text-white"
                      >
                        <span className="text-lg leading-none">+</span>
                        <span>Add Stream</span>
                      </Link>
                    )}
                  </div>
                </div>

                {/* RIGHT COLUMN: Stacked Frosted Stream Info + Real Live Chats */}
                <aside className="flex min-w-0 flex-col gap-3.5">
                  {/* Top Glass Card: Stream Info / Live Teams Switcher */}
                  <section
                    className={`rounded-[22px] border border-white/14 bg-black/28 p-4 ${
                      mobileTab === 'info' || mobileTab === 'teams' ? 'block' : 'hidden lg:block'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f5b83d] text-[11px] font-black text-[#181614]">
                        GC
                      </div>
                      {/* Desktop segmented toggle: Info | Teams */}
                      <div className="hidden items-center rounded-full border border-white/12 bg-black/35 p-0.5 lg:flex">
                        <button
                          type="button"
                          onClick={() => setRightTab('info')}
                          className={`h-7 rounded-full px-3 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            rightTab === 'info' ? 'bg-white text-[#181614]' : 'text-white/70 hover:text-white'
                          }`}
                        >
                          Info
                        </button>
                        <button
                          type="button"
                          onClick={() => setRightTab('teams')}
                          className={`h-7 rounded-full px-3 text-[11px] font-semibold transition-colors whitespace-nowrap tabular-nums ${
                            rightTab === 'teams' ? 'bg-white text-[#181614]' : 'text-white/70 hover:text-white'
                          }`}
                        >
                          Teams ({activeStream.teams?.length || 0})
                        </button>
                      </div>
                      <h2 className="text-sm font-bold tracking-tight text-white lg:hidden">
                        {mobileTab === 'teams' ? `Teams (${activeStream.teams?.length || 0})` : 'Stream Info'}
                      </h2>
                      <a
                        href={getYouTubeWatchUrl(activeStream.youtubeVideoId)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open on YouTube"
                        aria-label="Open on YouTube"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/85 transition-colors hover:bg-white/18 hover:text-white"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3" />
                        </svg>
                      </a>
                    </div>

                    {/* Teams View (Live-updated by Admin 2!) */}
                    <div
                      className={`mt-3 max-h-[210px] space-y-2.5 overflow-y-auto pr-1 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.22)_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/22 ${
                        mobileTab === 'teams' ? 'block lg:hidden' : 'hidden'
                      } ${rightTab === 'teams' ? 'lg:block' : 'lg:hidden'}`}
                    >
                      {!activeStream.teams || activeStream.teams.length === 0 ? (
                        <div className="py-6 text-center">
                          <p className="text-xs font-medium text-white/70">No teams added yet</p>
                          <p className="mt-1 text-[11px] text-white/45">
                            Teams added during the live auction will appear here instantly.
                          </p>
                        </div>
                      ) : (
                        activeStream.teams.map((t) => (
                          <div
                            key={t.id}
                            className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2">
                                <span
                                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[9px] font-black text-[#181614]"
                                  style={{ backgroundColor: t.color }}
                                >
                                  {t.shortCode.slice(0, 2)}
                                </span>
                                <span className="truncate text-xs font-bold text-white">{t.name}</span>
                              </div>
                              <span className="shrink-0 text-[10px] font-semibold tabular-nums text-white/55">
                                {t.players?.length || 0} players
                              </span>
                            </div>
                            {t.players && t.players.length > 0 && (
                              <div className="mt-2 grid grid-cols-2 gap-1.5">
                                {t.players.map((p, idx) => (
                                  <div
                                    key={p.id}
                                    className="flex min-w-0 items-center gap-1.5 rounded-lg border border-white/10 bg-black/35 px-2 py-1.5"
                                  >
                                    <span
                                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[9px] font-black text-[#181614]"
                                      style={{ backgroundColor: t.color }}
                                    >
                                      {p.name.charAt(0).toUpperCase()}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-[10.5px] font-semibold leading-tight text-white">
                                        {p.name}
                                      </p>
                                      <p className="text-[8.5px] tabular-nums text-white/45">
                                        #{String(idx + 1).padStart(2, '0')}
                                      </p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>

                    {/* Stream Info View */}
                    <div
                      className={`${
                        mobileTab === 'info' ? 'block lg:hidden' : 'hidden'
                      } ${rightTab === 'info' ? 'lg:block' : 'lg:hidden'}`}
                    >
                      {activeStream.subtitle && (
                        <p className="mt-2.5 text-center text-xs leading-relaxed text-white/70">
                          {activeStream.subtitle}
                        </p>
                      )}

                      <dl className="mt-3 space-y-2">
                        {infoRows.map((row) => (
                          <div
                            key={row.label}
                            className="flex items-center justify-between gap-3 text-xs"
                          >
                            <dt className="text-white/60">{row.label}</dt>
                            <dd className="text-right font-semibold tabular-nums text-white/95">
                              {row.value}
                            </dd>
                          </div>
                        ))}
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <dt className="text-white/60">Teams</dt>
                          <dd className="text-right font-semibold tabular-nums text-white/95">
                            {activeStream.teams?.length || 0}
                          </dd>
                        </div>
                      </dl>

                      <div className="mt-4 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={handleShare}
                          className="inline-flex h-9 items-center justify-center rounded-full bg-white px-3 text-xs font-semibold text-[#181614] transition-transform active:scale-[0.98]"
                        >
                          {copied ? 'Copied' : 'Copy Link'}
                        </button>
                        {activeStream.status === 'ended' ? (
                          <button
                            type="button"
                            onClick={() => setShowFinale(true)}
                            className="inline-flex h-9 items-center justify-center rounded-full border border-[#f5b83d]/45 bg-[#f5b83d]/18 px-3 text-xs font-semibold text-[#f7cc66] hover:bg-[#f5b83d]/28"
                          >
                            View Finale
                          </button>
                        ) : (
                          <a
                            href={getYouTubeWatchUrl(activeStream.youtubeVideoId)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-9 items-center justify-center rounded-full border border-white/18 bg-white/8 px-3 text-xs font-semibold text-white hover:bg-white/14"
                          >
                            YouTube
                          </a>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* Bottom Glass Card: Real-Time Socket.IO Live Chats */}
                  <section
                    className={`flex min-h-0 flex-col overflow-hidden rounded-[22px] border border-white/14 bg-black/28 ${
                      mobileTab === 'chat' ? 'flex' : 'hidden lg:flex'
                    }`}
                  >
                    <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setChatCollapsed((v) => !v)}
                        aria-label={chatCollapsed ? 'Expand live chat' : 'Collapse live chat'}
                        className="hidden h-7 w-7 items-center justify-center rounded-full text-white/65 transition-colors hover:bg-white/12 hover:text-white lg:flex"
                      >
                        {chatCollapsed ? (
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M6 9l6 6 6-6" />
                          </svg>
                        ) : (
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M18 6L6 18M6 6l12 12" />
                          </svg>
                        )}
                      </button>
                      <h2 className="text-sm font-bold tracking-tight text-white">
                        Live Chats
                      </h2>
                      <span className="min-w-[28px] text-right text-[11px] font-semibold tabular-nums text-white/55">
                        {messages.length}
                      </span>
                    </div>

                    {!chatCollapsed && (
                      <>
                        <div className="h-[260px] min-h-0 space-y-3 overflow-y-auto px-4 py-3 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.22)_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/22 hover:[&::-webkit-scrollbar-thumb]:bg-white/35 sm:h-[280px] lg:h-[248px]">
                          {messages.length === 0 ? (
                            <div className="flex h-full min-h-[140px] flex-col items-center justify-center text-center">
                              <p className="text-xs font-medium text-white/70">
                                No messages yet
                              </p>
                              <p className="mt-1 text-[11px] text-white/45">
                                Be the first to say hello.
                              </p>
                            </div>
                          ) : (
                            messages.map((m) => (
                              <div key={m.id} className="flex items-start gap-2.5">
                                <span
                                  className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                                  style={{ backgroundColor: m.color }}
                                  aria-hidden="true"
                                >
                                  {m.author.charAt(0).toUpperCase()}
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-baseline justify-between gap-2">
                                    <span className="truncate text-[11px] font-semibold text-white/85">
                                      {m.author}
                                    </span>
                                    <span className="shrink-0 text-[10px] tabular-nums text-white/45">
                                      {formatChatTime(m.createdAt)}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 break-words text-xs leading-snug text-white/90">
                                    {m.text}
                                  </p>
                                </div>
                              </div>
                            ))
                          )}
                          <div ref={chatEndRef} />
                        </div>

                        {chatError && (
                          <p className="px-4 pb-1 text-[11px] text-[#ff9c8a]" role="alert">
                            {chatError}
                          </p>
                        )}

                        <form
                          onSubmit={handleSendChat}
                          className="shrink-0 border-t border-white/10 p-3"
                        >
                          <div className="flex items-center gap-2 rounded-full border border-white/12 bg-black/38 py-1.5 pl-4 pr-1.5">
                            <input
                              type="text"
                              value={chatText}
                              onChange={(e) => setChatText(e.target.value)}
                              maxLength={280}
                              placeholder="type a message"
                              aria-label="Type a live chat message"
                              className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder:text-white/45 focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={!chatText.trim() || chatSending}
                              aria-label="Send message"
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#181614] transition-transform active:scale-95 disabled:opacity-40"
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                              </svg>
                            </button>
                          </div>
                        </form>
                      </>
                    )}
                  </section>
                </aside>
              </div>
            )}

            {/* Full-Width Squads & Player Cards Showcase (prominently featured once auction ends or as teams build live) */}
            {!loading && activeStream && activeStream.teams && activeStream.teams.length > 0 && (
              <section
                aria-label={activeStream.status === 'ended' ? 'Final auction player cards' : 'Live auction player cards'}
                className="mt-5 border-t border-white/10 pt-5"
              >
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p
                      className={`text-[11px] font-bold uppercase tracking-[0.16em] ${
                        activeStream.status === 'ended' ? 'text-[#f5b83d]' : 'text-[#5eead4]'
                      }`}
                    >
                      {activeStream.status === 'ended' ? 'Final Results' : 'Updating Live'}
                    </p>
                    <h2 className="mt-0.5 text-lg font-bold tracking-tight text-white sm:text-xl">
                      {activeStream.status === 'ended' ? 'Final Auction Squads & Player Cards' : 'Team Squads & Player Cards'}
                    </h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full border border-white/12 bg-black/35 px-3 py-1 text-[11px] font-semibold tabular-nums text-white/80">
                      {activeStream.teams.length} {activeStream.teams.length === 1 ? 'Team' : 'Teams'} ·{' '}
                      {activeStream.teams.reduce((sum, t) => sum + (t.players?.length || 0), 0)} Players
                    </span>
                    {activeStream.status === 'ended' && (
                      <button
                        type="button"
                        onClick={() => setShowFinale(true)}
                        className="inline-flex h-8 cursor-pointer items-center rounded-full border border-[#f5b83d]/45 bg-[#f5b83d]/18 px-3 text-[11px] font-bold text-[#f7cc66] transition-colors hover:bg-[#f5b83d]/28"
                      >
                        Replay Finale
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {activeStream.teams.map((team) => {
                    const players = Array.isArray(team.players) ? team.players : [];
                    return (
                      <article
                        key={team.id}
                        className="flex flex-col overflow-hidden rounded-[20px] border border-white/14 bg-black/32 shadow-[0_14px_34px_-18px_rgba(0,0,0,0.65)]"
                      >
                        {/* Team Header with colored accent bar */}
                        <div
                          className="h-1 w-full"
                          style={{ backgroundColor: team.color }}
                          aria-hidden="true"
                        />
                        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-black text-[#181614] shadow-sm"
                              style={{ backgroundColor: team.color }}
                            >
                              {team.shortCode.slice(0, 2)}
                            </span>
                            <div className="min-w-0">
                              <h3 className="truncate text-sm font-bold text-white">{team.name}</h3>
                              <p className="text-[11px] text-white/55">{team.shortCode}</p>
                            </div>
                          </div>
                          <span className="shrink-0 rounded-full border border-white/12 bg-white/8 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-white/85">
                            {players.length} {players.length === 1 ? 'Player' : 'Players'}
                          </span>
                        </div>

                        {/* Player Cards Grid */}
                        <div className="flex-1 p-3">
                          {players.length === 0 ? (
                            <div className="flex min-h-[72px] items-center justify-center rounded-xl border border-dashed border-white/12 bg-white/[0.02] px-3 py-4 text-center text-xs text-white/45">
                              Waiting for player picks…
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {players.map((p, idx) => (
                                <div
                                  key={p.id}
                                  className="group relative flex min-w-0 items-center gap-2.5 overflow-hidden rounded-xl border border-white/12 bg-white/[0.05] p-2.5 transition-colors hover:border-white/25 hover:bg-white/[0.08]"
                                >
                                  <span
                                    className="pointer-events-none absolute inset-y-0 left-0 w-1"
                                    style={{ backgroundColor: team.color }}
                                    aria-hidden="true"
                                  />
                                  <span
                                    className="ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-black text-[#181614]"
                                    style={{ backgroundColor: team.color }}
                                  >
                                    {p.name.charAt(0).toUpperCase()}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-xs font-bold leading-snug text-white">
                                      {p.name}
                                    </p>
                                    <p className="text-[10px] font-medium tabular-nums text-white/50">
                                      Pick #{String(idx + 1).padStart(2, '0')} · {team.shortCode}
                                    </p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}
          </main>
        </div>

        {/* Celebratory Ending Finale Overlay */}
        {showFinale && activeStream && (
          <AuctionEndingOverlay
            stream={activeStream}
            viewerCount={viewerCount}
            messageCount={messages.length}
            onClose={() => setShowFinale(false)}
          />
        )}
      </div>
    </AppShell>
  );
}
