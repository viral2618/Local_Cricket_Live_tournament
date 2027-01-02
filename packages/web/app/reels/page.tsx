'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { Icon } from '@/components/Icon';
import { EmptyState } from '@/components/Ui';
import { apiFetch, invalidateCache } from '@/lib/api';
import { appSocket } from '@/lib/appSocket';
import { openWhatsAppShare, shareHighlightNative } from '@/lib/shareClip';
import { buildClipEmbedUrl, clampWindowToDuration, formatTime, isTimeInClipWindow } from '@/lib/highlightClip';
import { getAdaptivePollMs, isConstrainedNetwork, isLowEndPerf } from '@/lib/perf';
import { useAuthStore } from '@/store/authStore';

// Lazy-load comments/report drawer so its JS bundle never blocks initial Reels render
const ReelEngagementDrawer = dynamic(() => import('@/components/ReelEngagementDrawer'), {
  ssr: false,
});

const API_URL = process.env.NEXT_PUBLIC_API_URL || '';
const MUTED_STORAGE_KEY = 'gc-reels-muted';
const FEED_CACHE_KEY = 'gc-reels-feed-cache-v1';
const FEED_CACHE_MAX_AGE_MS = 10 * 60 * 1000;
const MP4_PREFETCH_BYTES = 524_288; // 512 KB opening segment for instant start
const YT_REVEAL_DELAY_MS = 220; // Brief poster hold so YouTube start title/overlay settles cleanly
const YT_WARM_REVEAL_DELAY_MS = 80; // Already-warmed iframe reveals almost instantly once playing in window

function ReelsSkeleton() {
  return (
    <div className="relative mx-auto w-full lg:max-w-[1160px] lg:h-[calc(100dvh-64px)] lg:px-6 lg:py-3 flex items-center justify-center lg:gap-7">
      <div className="relative w-full lg:w-auto lg:aspect-[9/16] h-[calc(100dvh-74px-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-88px)] lg:max-h-[820px] lg:min-w-[360px] bg-[#0b0e18] lg:rounded-[16px] overflow-hidden">
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-full aspect-video bg-white/[0.06] animate-pulse" />
        </div>
        <div className="absolute top-4 inset-x-3.5 flex items-center justify-between">
          <div className="h-5 w-16 rounded-full bg-white/15 animate-pulse" />
          <div className="flex gap-1.5">
            <div className="w-9 h-9 rounded-full bg-white/12 animate-pulse" />
            <div className="lg:hidden w-9 h-9 rounded-full bg-white/12 animate-pulse" />
          </div>
        </div>
        <div className="absolute bottom-4 inset-x-3.5 flex items-end justify-between gap-3">
          <div className="flex-1 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-white/15 animate-pulse shrink-0" />
              <div className="space-y-1.5 flex-1">
                <div className="h-3.5 w-32 rounded bg-white/15 animate-pulse" />
                <div className="h-2.5 w-24 rounded bg-white/10 animate-pulse" />
              </div>
            </div>
            <div className="h-3.5 w-3/4 rounded bg-white/12 animate-pulse" />
            <div className="h-3 w-1/2 rounded bg-white/10 animate-pulse" />
          </div>
          <div className="flex flex-col items-center gap-4 pb-1">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="w-9 h-9 rounded-full bg-white/12 animate-pulse" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

interface ReelItem {
  id: string;
  matchId: string;
  matchTitle: string;
  venue: string;
  city: string;
  matchDate: string;
  type: string;
  label: string;
  batter: string;
  ytVideoId: string;
  ytSeconds: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  createdAt: string;
  streamStatus?: 'LIVE' | 'PAUSED' | 'ENDED';
  isLiveStream?: boolean;
  streamingEnabled?: boolean;
  isRecorded?: boolean;
  streamEndedAt?: number | null;
  streamVersion?: number;
  provider?: 'cloudinary' | 'youtube_embed';
  clipUrl?: string;
}

interface StreamLifecycleEntry {
  status: 'LIVE' | 'PAUSED' | 'ENDED';
  endedAt: number | null;
  version: number;
  reason?: string;
}

const TYPE_META: Record<string, { label: string; color: string; bg: string }> = {
  '6': { label: 'SIX', color: '#fde68a', bg: 'rgba(217, 119, 6, 0.34)' },
  '4': { label: 'FOUR', color: '#a7f3d0', bg: 'rgba(5, 150, 105, 0.34)' },
  'W': { label: 'WICKET', color: '#fecaca', bg: 'rgba(220, 38, 38, 0.38)' },
};

function metaFor(type: string) {
  return TYPE_META[type] || TYPE_META['4'];
}

function initialsOf(name: string): string {
  const words = (name || 'GC').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return words[0].slice(0, 2).toUpperCase();
}

const TYPE_FILTERS = [
  { key: 'ALL', label: 'All' },
  { key: '6', label: '6s' },
  { key: 'W', label: 'Wickets' },
  { key: '4', label: '4s' },
];

export default function ReelsPage() {
  const [reels, setReels] = useState<ReelItem[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [city, setCity] = useState('all');
  const [type, setType] = useState('ALL');
  const [activeIdx, setActiveIdx] = useState(0);
  const [muted, setMuted] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [clipReadyId, setClipReadyId] = useState<string | null>(null);
  const [clipBlockedId, setClipBlockedId] = useState<string | null>(null);
  const [erroredClipIds, setErroredClipIds] = useState<Record<string, boolean>>({});
  const [clipErrorCodeById, setClipErrorCodeById] = useState<Record<string, number>>({});
  const [streamLifecycleByMatch, setStreamLifecycleByMatch] = useState<Record<string, StreamLifecycleEntry>>({});
  const [endedYtIds, setEndedYtIds] = useState<Record<string, boolean>>({});
  const [clipReloadNonce, setClipReloadNonce] = useState(0);
  const [reloadNonceById, setReloadNonceById] = useState<Record<string, number>>({});
  const [filtering, setFiltering] = useState(false);
  const authToken = useAuthStore((s) => s.token);
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const likedIdsRef = useRef<Record<string, boolean>>({});
  const [bookmarkedIds, setBookmarkedIds] = useState<Record<string, boolean>>({});
  const [mp4FailedIds, setMp4FailedIds] = useState<Record<string, boolean>>({});
  const [drawerState, setDrawerState] = useState<{ reelId: string; label: string; mode: 'comments' | 'report' } | null>(null);
  const [heartBurstId, setHeartBurstId] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [lowPowerMode, setLowPowerMode] = useState(false);
  const [constrainedNet, setConstrainedNet] = useState(false);
  const [warmUnlocked, setWarmUnlocked] = useState(false);
  const [warmIframeBudget, setWarmIframeBudget] = useState(0);
  const viewedIdsRef = useRef<Set<string>>(new Set());

  const feedRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const activeIframeRef = useRef<HTMLIFrameElement | null>(null);
  const iframeRefsMap = useRef<Record<string, HTMLIFrameElement | null>>({});
  const iframeSrcCacheRef = useRef<Record<string, string>>({});
  const videoRefsMap = useRef<Record<string, HTMLVideoElement | null>>({});
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const mutedRef = useRef(muted);
  const reelsCountRef = useRef(0);
  const lastTapRef = useRef<{ id: string; at: number } | null>(null);
  const burstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSeekAtRef = useRef<number>(0);
  const seekRetriesRef = useRef<number>(0);
  const confirmedReadyIdRef = useRef<string | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const fetchSeqRef = useRef<number>(0);
  const cityRef = useRef(city);
  const typeRef = useRef(type);
  const activeReelRef = useRef<ReelItem | null>(null);
  const prefetchedThumbsRef = useRef<Set<string>>(new Set());
  const prefetchedMp4Ref = useRef<Set<string>>(new Set());
  const warmReadyIdsRef = useRef<Set<string>>(new Set());
  const mp4PrefetchAbortRef = useRef<AbortController | null>(null);
  const userInteractedRef = useRef(false);
  const ytRevealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showSpinnerId, setShowSpinnerId] = useState<string | null>(null);
  const [pausedByUserId, setPausedByUserId] = useState<string | null>(null);
  const pausedByUserIdRef = useRef<string | null>(null);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Respect hardware low-end / reduced-motion, constrained-network flags, saved speaker preference & warm CDN connections
  useEffect(() => {
    try {
      setLowPowerMode(isLowEndPerf() || document.documentElement.dataset.frost === 'off');
      setConstrainedNet(isConstrainedNetwork());
      const savedMuted = window.localStorage.getItem(MUTED_STORAGE_KEY);
      if (savedMuted === '1' || savedMuted === '0') {
        const nextMuted = savedMuted === '1';
        mutedRef.current = nextMuted;
        setMuted(nextMuted);
      }
      // Inject idempotent preconnect hints so YouTube & Cloudinary TLS handshakes finish faster
      const origins = [
        'https://www.youtube.com',
        'https://s.ytimg.com',
        'https://i.ytimg.com',
        'https://www.google.com',
        'https://res.cloudinary.com',
      ];
      for (const href of origins) {
        if (!document.head.querySelector(`link[rel="preconnect"][href="${href}"]`)) {
          const link = document.createElement('link');
          link.rel = 'preconnect';
          link.href = href;
          link.crossOrigin = 'anonymous';
          document.head.appendChild(link);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    likedIdsRef.current = likedIds;
  }, [likedIds]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    cityRef.current = city;
    typeRef.current = type;
  }, [city, type]);

  useEffect(() => {
    reelsCountRef.current = reels.length;
  }, [reels.length]);

  const setProgressScale = useCallback((ratio: number) => {
    const el = progressBarRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    el.style.transform = `scaleX(${clamped.toFixed(4)})`;
  }, []);

  const applyFeedPayload = useCallback(
    (res: any, opts?: { preserveScroll?: boolean }) => {
      const list = Array.isArray(res?.reels) ? (res.reels as ReelItem[]) : [];
      setReels(list);
      if (Array.isArray(res?.cities)) setCities(res.cities);

      if (Array.isArray(res?.endedYtVideoIds)) {
        setEndedYtIds((prev) => {
          const next = { ...prev };
          for (const vid of res.endedYtVideoIds) {
            if (typeof vid === 'string' && vid) next[vid] = true;
          }
          return next;
        });
      }

      setStreamLifecycleByMatch((prev) => {
        const next = { ...prev };
        if (Array.isArray(res?.endedMatchIds)) {
          for (const mid of res.endedMatchIds) {
            if (typeof mid === 'string' && mid && (!next[mid] || next[mid].version === 0)) {
              next[mid] = { status: 'ENDED', endedAt: next[mid]?.endedAt ?? null, version: next[mid]?.version ?? 0 };
            }
          }
        }
        for (const item of list) {
          if (!item.matchId || !item.streamStatus) continue;
          const serverVer = item.streamVersion ?? 0;
          const cur = next[item.matchId];
          // Guard against race conditions: never let an older version overwrite a newer terminal state
          if (!cur || serverVer > cur.version || (item.streamStatus === 'ENDED' && cur.status !== 'ENDED')) {
            next[item.matchId] = {
              status: item.streamStatus,
              endedAt: item.streamEndedAt ?? null,
              version: Math.max(serverVer, cur?.version ?? 0),
            };
          }
        }
        return next;
      });

      if (!opts?.preserveScroll) {
        setActiveIdx(0);
        setClipReadyId(null);
        setClipBlockedId(null);
        setProgressScale(0);
        confirmedReadyIdRef.current = null;
        if (feedRef.current) feedRef.current.scrollTop = 0;
      } else {
        setActiveIdx((curIdx) => (list.length === 0 ? 0 : Math.min(curIdx, list.length - 1)));
      }
      return list;
    },
    [setProgressScale]
  );

  const loadReels = useCallback(
    (
      nextCity: string,
      nextType: string,
      opts?: { preserveScroll?: boolean; silent?: boolean; forceFresh?: boolean; limit?: number; bootstrapFull?: boolean }
    ) => {
      if (fetchAbortRef.current) {
        fetchAbortRef.current.abort();
      }
      const controller = new AbortController();
      fetchAbortRef.current = controller;
      const reqSeq = ++fetchSeqRef.current;

      const isDefaultFeed = (!nextCity || nextCity === 'all') && (!nextType || nextType === 'ALL');
      let hydratedFromSession = false;
      if (isDefaultFeed && !opts?.forceFresh && !opts?.silent && reelsCountRef.current === 0) {
        try {
          const raw =
            window.localStorage.getItem(FEED_CACHE_KEY) ||
            window.sessionStorage.getItem(FEED_CACHE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (
              parsed &&
              typeof parsed.ts === 'number' &&
              Date.now() - parsed.ts < FEED_CACHE_MAX_AGE_MS &&
              Array.isArray(parsed.payload?.reels) &&
              parsed.payload.reels.length > 0
            ) {
              applyFeedPayload(parsed.payload, { preserveScroll: true });
              setLoading(false);
              hydratedFromSession = true;
            }
          }
        } catch {}
      }

      if (!opts?.silent && !hydratedFromSession) {
        if (reelsCountRef.current === 0) {
          setLoading(true);
        } else {
          setFiltering(true);
        }
        setError(false);
      }

      // Fast first paint on cold cache: fetch 12 reels first, then silently hydrate the full 50-reel feed
      const shouldBootstrap = Boolean(opts?.bootstrapFull && !hydratedFromSession && reelsCountRef.current === 0);
      const limit = shouldBootstrap ? 12 : (opts?.limit ?? 50);
      const params = new URLSearchParams({ limit: String(limit) });
      if (nextCity && nextCity !== 'all') params.set('city', nextCity);
      if (nextType && nextType !== 'ALL') params.set('type', nextType);
      const url = `/api/growth/reels?${params.toString()}`;

      if (opts?.forceFresh) {
        invalidateCache('/api/growth/reels');
      }

      apiFetch(url, { ...(opts?.forceFresh ? { cache: 'no-store' } : {}), signal: controller.signal })
        .then((res) => {
          if (reqSeq !== fetchSeqRef.current) return;
          const fetchedList = Array.isArray(res?.reels) ? res.reels : [];
          if (isDefaultFeed && fetchedList.length > 0 && (!shouldBootstrap || fetchedList.length < limit)) {
            const serialized = JSON.stringify({ ts: Date.now(), payload: res });
            try { window.sessionStorage.setItem(FEED_CACHE_KEY, serialized); } catch {}
            try { window.localStorage.setItem(FEED_CACHE_KEY, serialized); } catch {}
          }
          applyFeedPayload(res, { preserveScroll: opts?.preserveScroll || hydratedFromSession });
          if (!opts?.silent && shouldBootstrap && fetchedList.length >= limit) {
            setLoading(false);
            setFiltering(false);
            loadReels(nextCity, nextType, { preserveScroll: true, silent: true, limit: 50 });
          }
        })
        .catch((err) => {
          if (err?.name === 'AbortError' || reqSeq !== fetchSeqRef.current) return;
          if (!opts?.silent && !hydratedFromSession) {
            setError(true);
            setReels([]);
          }
        })
        .finally(() => {
          if (reqSeq === fetchSeqRef.current && !opts?.silent) {
            setLoading(false);
            setFiltering(false);
          }
        });
    },
    [applyFeedPayload]
  );

  useEffect(() => {
    const isDefault = (!city || city === 'all') && (!type || type === 'ALL');
    loadReels(city, type, { limit: 50, bootstrapFull: isDefault && reelsCountRef.current === 0 });
  }, [city, type, loadReels]);

  useEffect(() => {
    return () => {
      if (fetchAbortRef.current) fetchAbortRef.current.abort();
      if (mp4PrefetchAbortRef.current) mp4PrefetchAbortRef.current.abort();
      if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
      if (ytRevealTimerRef.current) clearTimeout(ytRevealTimerRef.current);
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
    };
  }, []);

  // Real-time stream lifecycle synchronization for Reels (handles manual stop, match completion, unexpected disconnect & reconnect)
  useEffect(() => {
    const socket = appSocket(API_URL);
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    let hasConnectedOnce = false;

    const scheduleSilentRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        loadReels(cityRef.current, typeRef.current, { preserveScroll: true, silent: true, forceFresh: true });
      }, 300);
    };

    const markEndedLocally = (payload: {
      matchId?: string;
      status?: string;
      ytVideoId?: string | null;
      ytVideoIds?: string[];
      endedAt?: number | null;
      version?: number;
      reason?: string;
    }) => {
      const mid = String(payload?.matchId || '');
      const ytList = [
        ...(Array.isArray(payload?.ytVideoIds) ? payload.ytVideoIds : []),
        ...(payload?.ytVideoId ? [payload.ytVideoId] : []),
      ].filter((v): v is string => typeof v === 'string' && v.length > 0);

      if (mid) {
        setStreamLifecycleByMatch((prev) => {
          const cur = prev[mid];
          const incomingVer = typeof payload?.version === 'number' ? payload.version : (cur?.version ?? 0) + 1;
          if (cur && cur.version > incomingVer) return prev;
          return {
            ...prev,
            [mid]: {
              status: 'ENDED',
              endedAt: payload?.endedAt ?? cur?.endedAt ?? Date.now(),
              version: incomingVer,
              reason: payload?.reason,
            },
          };
        });
      }

      if (ytList.length > 0) {
        setEndedYtIds((prev) => {
          const next = { ...prev };
          for (const vid of ytList) next[vid] = true;
          return next;
        });
      }

      setReels((prev) =>
        prev.map((item) => {
          const matchHit = Boolean(mid && item.matchId === mid);
          const ytHit = ytList.includes(item.ytVideoId);
          if (!matchHit && !ytHit) return item;
          return {
            ...item,
            streamStatus: 'ENDED',
            isLiveStream: false,
            streamingEnabled: false,
            streamEndedAt: payload?.endedAt ?? item.streamEndedAt ?? Date.now(),
            streamVersion: Math.max(item.streamVersion ?? 0, payload?.version ?? 0),
          };
        })
      );

      // If the currently visible reel was actively playing a non-recorded live stream that just ended, stop live playback immediately
      const active = activeReelRef.current;
      if (active) {
        const hit = (mid && active.matchId === mid) || ytList.includes(active.ytVideoId);
        if (hit && active.isRecorded === false) {
          try {
            activeIframeRef.current?.contentWindow?.postMessage(
              JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }),
              '*'
            );
          } catch {}
          confirmedReadyIdRef.current = null;
          setClipReadyId(null);
          setClipBlockedId(active.id);
        }
      }

      scheduleSilentRefresh();
    };

    const onConnect = () => {
      socket.emit('reels:join');
      if (hasConnectedOnce) {
        // Reconcile immediately after socket reconnect so missed termination events are never stale
        scheduleSilentRefresh();
      }
      hasConnectedOnce = true;
    };

    const onLifecycleSnapshot = (payload: {
      lifecycles?: Array<{
        matchId: string;
        status: 'LIVE' | 'PAUSED' | 'ENDED' | 'NONE';
        endedAt?: number | null;
        ytVideoId?: string | null;
        ytVideoIds?: string[];
        version?: number;
        reason?: string;
      }>;
    }) => {
      const list = Array.isArray(payload?.lifecycles) ? payload.lifecycles : [];
      if (list.length === 0) return;
      for (const entry of list) {
        if (entry.status === 'ENDED') {
          markEndedLocally(entry);
        } else if (entry.status === 'PAUSED' && entry.matchId) {
          setStreamLifecycleByMatch((prev) => {
            const cur = prev[entry.matchId];
            if (cur && (cur.version > (entry.version ?? 0) || cur.status === 'ENDED')) return prev;
            return {
              ...prev,
              [entry.matchId]: {
                status: 'PAUSED',
                endedAt: null,
                version: entry.version ?? (cur?.version ?? 0) + 1,
                reason: entry.reason,
              },
            };
          });
        }
      }
    };

    const onLifecycle = (payload: {
      matchId?: string;
      status?: 'LIVE' | 'PAUSED' | 'ENDED' | 'NONE';
      ytVideoId?: string | null;
      ytVideoIds?: string[];
      endedAt?: number | null;
      version?: number;
      reason?: string;
    }) => {
      if (!payload?.matchId) return;
      if (payload.status === 'ENDED') {
        markEndedLocally(payload);
        return;
      }
      if (payload.status === 'PAUSED') {
        setStreamLifecycleByMatch((prev) => {
          const cur = prev[payload.matchId!];
          const incomingVer = payload.version ?? (cur?.version ?? 0) + 1;
          if (cur && (cur.version > incomingVer || cur.status === 'ENDED')) return prev;
          return {
            ...prev,
            [payload.matchId!]: {
              status: 'PAUSED',
              endedAt: null,
              version: incomingVer,
              reason: payload.reason,
            },
          };
        });
        return;
      }
      if (payload.status === 'LIVE') {
        setStreamLifecycleByMatch((prev) => {
          const cur = prev[payload.matchId!];
          const incomingVer = payload.version ?? (cur?.version ?? 0) + 1;
          if (cur && cur.version > incomingVer) return prev;
          return {
            ...prev,
            [payload.matchId!]: {
              status: 'LIVE',
              endedAt: null,
              version: incomingVer,
              reason: payload.reason,
            },
          };
        });
        if (payload.ytVideoId) {
          setEndedYtIds((prev) => {
            if (!prev[payload.ytVideoId!]) return prev;
            const next = { ...prev };
            delete next[payload.ytVideoId!];
            return next;
          });
        }
      }
    };

    const onStreamEnded = (payload: any) => markEndedLocally(payload);

    socket.on('connect', onConnect);
    socket.on('reels:lifecycle:snapshot', onLifecycleSnapshot);
    socket.on('reels:lifecycle', onLifecycle);
    socket.on('reels:stream-ended', onStreamEnded);
    socket.on('stream:ended', onStreamEnded);
    if (socket.connected) onConnect();

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      socket.off('connect', onConnect);
      socket.off('reels:lifecycle:snapshot', onLifecycleSnapshot);
      socket.off('reels:lifecycle', onLifecycle);
      socket.off('reels:stream-ended', onStreamEnded);
      socket.off('stream:ended', onStreamEnded);
      socket.emit('reels:leave');
      socket.disconnect();
    };
  }, [loadReels]);

  useEffect(() => {
    return () => {
      if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    };
  }, []);

  // Preload lightweight like marks locally so reactions persist without server load
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('gc-reels-likes');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') setLikedIds(parsed);
      }
    } catch {}
  }, []);

  const toggleLike = useCallback((id: string, forceOn = false) => {
    setLikedIds((prev) => {
      const next = { ...prev, [id]: forceOn ? true : !prev[id] };
      if (!next[id]) delete next[id];
      try {
        window.localStorage.setItem('gc-reels-likes', JSON.stringify(next));
      } catch {}
      return next;
    });
    if (authToken && (!forceOn || !likedIdsRef.current[id])) {
      apiFetch(`/api/reels/${encodeURIComponent(id)}/like`, { method: 'POST' }, authToken).catch(() => {});
    }
  }, [authToken]);

  const toggleBookmark = useCallback((id: string) => {
    setBookmarkedIds((prev) => ({ ...prev, [id]: !prev[id] }));
    if (authToken) {
      apiFetch(`/api/reels/${encodeURIComponent(id)}/bookmark`, { method: 'POST' }, authToken).catch(() => {});
    }
  }, [authToken]);

  const triggerHeartBurst = useCallback((id: string) => {
    toggleLike(id, true);
    setHeartBurstId(id);
    if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    burstTimerRef.current = setTimeout(() => {
      setHeartBurstId((cur) => (cur === id ? null : cur));
    }, 650);
  }, [toggleLike]);

  const handleSurfaceTap = useCallback((id: string) => {
    userInteractedRef.current = true;
    const now = Date.now();
    const prev = lastTapRef.current;
    if (prev && prev.id === id && now - prev.at < 280) {
      lastTapRef.current = null;
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      triggerHeartBurst(id);
      return;
    }
    lastTapRef.current = { id, at: now };
    if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
    singleTapTimerRef.current = setTimeout(() => {
      singleTapTimerRef.current = null;
      // Single tap toggles play/pause on our overlay — never passes click to YouTube's iframe!
      const vid = videoRefsMap.current[id];
      if (!vid && confirmedReadyIdRef.current !== id) return;
      const nextPaused = pausedByUserIdRef.current !== id;
      pausedByUserIdRef.current = nextPaused ? id : null;
      setPausedByUserId(nextPaused ? id : null);
      if (vid) {
        if (nextPaused) {
          vid.pause();
        } else {
          vid.muted = mutedRef.current;
          if (!mutedRef.current) vid.volume = 1;
          vid.play().catch(() => {});
        }
      } else {
        const win = iframeRefsMap.current[id]?.contentWindow;
        if (win) {
          try {
            if (nextPaused) {
              win.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }), '*');
            } else {
              if (mutedRef.current) {
                win.postMessage(JSON.stringify({ event: 'command', func: 'mute', args: [] }), '*');
              } else {
                win.postMessage(JSON.stringify({ event: 'command', func: 'unMute', args: [] }), '*');
                win.postMessage(JSON.stringify({ event: 'command', func: 'setVolume', args: [100] }), '*');
              }
              win.postMessage(JSON.stringify({ event: 'command', func: 'playVideo', args: [] }), '*');
            }
          } catch {}
        }
      }
    }, 280);
  }, [triggerHeartBurst]);

  // GPU-friendly active slide tracking
  useEffect(() => {
    const root = feedRef.current;
    if (!root || reels.length === 0) return;
    let rafId = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          let bestIdx = -1;
          let bestRatio = 0;
          for (const entry of entries) {
            if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
              bestRatio = entry.intersectionRatio;
              bestIdx = Number((entry.target as HTMLElement).dataset.idx);
            }
          }
          if (bestIdx >= 0 && bestRatio >= 0.45) {
            setActiveIdx((cur) => (cur === bestIdx ? cur : bestIdx));
          }
        });
      },
      { root, threshold: [0.25, 0.45, 0.65, 0.85] }
    );
    cardRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [reels]);

  const jumpTo = useCallback((idx: number) => {
    const safe = Math.max(0, Math.min(reels.length - 1, idx));
    const el = cardRefs.current[safe];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    setActiveIdx(safe);
  }, [reels.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        jumpTo(activeIdx + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        jumpTo(activeIdx - 1);
      } else if (e.key.toLowerCase() === 'm') {
        userInteractedRef.current = true;
        const nextMuted = !mutedRef.current;
        mutedRef.current = nextMuted;
        setMuted(nextMuted);
        try {
          window.localStorage.setItem(MUTED_STORAGE_KEY, nextMuted ? '1' : '0');
        } catch {}
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIdx, jumpTo]);

  const current = reels[activeIdx] || null;
  activeReelRef.current = current;
  activeIframeRef.current = current?.id ? iframeRefsMap.current[current.id] ?? null : null;

  const postYtTo = useCallback((reelId: string | null | undefined, func: string, args: unknown[] = []) => {
    if (!reelId) return;
    try {
      iframeRefsMap.current[reelId]?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*'
      );
    } catch {}
  }, []);

  const postYt = useCallback((func: string, args: unknown[] = []) => {
    const win = activeIframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
    } catch {}
  }, []);

  const sendYtHandshakeTo = useCallback((reelId: string | null | undefined) => {
    if (!reelId) return;
    const win = iframeRefsMap.current[reelId]?.contentWindow;
    if (!win) return;
    try { win.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); } catch {}
    try { win.postMessage('{"event":"listening"}', '*'); } catch {}
    try { win.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }), '*'); } catch {}
    try { win.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onError'] }), '*'); } catch {}
    try { win.postMessage(JSON.stringify({ event: 'command', func: 'getCurrentTime', args: [] }), '*'); } catch {}
    try { win.postMessage(JSON.stringify({ event: 'command', func: 'getDuration', args: [] }), '*'); } catch {}
  }, []);

  const sendYtHandshake = useCallback(() => {
    sendYtHandshakeTo(activeReelRef.current?.id);
  }, [sendYtHandshakeTo]);

  // Duplicate-safe hourly view ping when active reel settles
  useEffect(() => {
    if (!current?.id || viewedIdsRef.current.has(current.id)) return;
    const t = window.setTimeout(() => {
      viewedIdsRef.current.add(current.id);
      apiFetch(`/api/reels/${encodeURIComponent(current.id)}/view`, { method: 'POST' }, authToken || undefined).catch(() => {});
    }, 1500);
    return () => window.clearTimeout(t);
  }, [current?.id, authToken]);

  const currentId = current?.id ?? null;
  const currentStartSec = current?.startSec ?? 0;
  const currentEndSec = current?.endSec ?? 0;
  const currentIsRecorded = current?.isRecorded;

  const applyMuteToActive = useCallback(
    (targetMuted: boolean) => {
      const id = activeReelRef.current?.id;
      for (const [vidId, vid] of Object.entries(videoRefsMap.current)) {
        if (!vid) continue;
        if (vidId === id) {
          vid.muted = targetMuted;
          if (!targetMuted) vid.volume = 1;
        } else {
          vid.muted = true;
          if (!vid.paused) vid.pause();
        }
      }
      for (const ifrId of Object.keys(iframeRefsMap.current)) {
        if (ifrId === id) {
          if (targetMuted) {
            postYtTo(ifrId, 'mute', []);
            postYtTo(ifrId, 'setVolume', [0]);
          } else {
            postYtTo(ifrId, 'unMute', []);
            postYtTo(ifrId, 'setVolume', [100]);
          }
        } else {
          postYtTo(ifrId, 'mute', []);
          postYtTo(ifrId, 'setVolume', [0]);
          postYtTo(ifrId, 'pauseVideo', []);
        }
      }
    },
    [postYtTo]
  );

  const toggleMuted = useCallback(() => {
    userInteractedRef.current = true;
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    try {
      window.localStorage.setItem(MUTED_STORAGE_KEY, nextMuted ? '1' : '0');
    } catch {}
    applyMuteToActive(nextMuted);
  }, [applyMuteToActive]);

  // Mute/unmute live via postMessage + DOM property — zero iframe reload, zero audio leak across reels
  useEffect(() => {
    if (!currentId) return;
    applyMuteToActive(muted);
  }, [muted, currentId, applyMuteToActive]);

  // Unlock background preloading immediately once feed mounts (180ms fallback) so Reel 2+ is warm before first swipe
  useEffect(() => {
    if (reels.length === 0 || warmUnlocked) return;
    if (clipReadyId) {
      setWarmUnlocked(true);
      return;
    }
    const timer = window.setTimeout(() => setWarmUnlocked(true), 180);
    return () => window.clearTimeout(timer);
  }, [reels.length, clipReadyId, warmUnlocked]);

  // Mount Reel 2 immediately, then stagger remaining warm YouTube iframes without resetting on every scroll
  useEffect(() => {
    if (!warmUnlocked || reels.length <= 1) {
      setWarmIframeBudget(0);
      return;
    }
    const maxAhead = constrainedNet ? 2 : lowPowerMode ? 3 : 5;
    setWarmIframeBudget((cur) => Math.max(cur, 1));
    let count = 1;
    const timer = window.setInterval(() => {
      count += 1;
      if (count >= maxAhead) {
        setWarmIframeBudget((cur) => Math.max(cur, maxAhead));
        window.clearInterval(timer);
      } else {
        setWarmIframeBudget((cur) => Math.max(cur, count));
      }
    }, 120);
    return () => window.clearInterval(timer);
  }, [warmUnlocked, reels.length, lowPowerMode, constrainedNet]);

  // Guard every background warm YouTube iframe so it stays strictly paused & muted (zero phantom audio leaks!)
  useEffect(() => {
    const onWarmMsg = (e: MessageEvent) => {
      const activeWin = activeIframeRef.current?.contentWindow;
      if (activeWin && e.source === activeWin) return;
      let matchedId = '';
      for (const [id, el] of Object.entries(iframeRefsMap.current)) {
        if (el?.contentWindow && el.contentWindow === e.source && id !== activeReelRef.current?.id) {
          matchedId = id;
          break;
        }
      }
      if (!matchedId) return;
      let d: any = e.data;
      if (typeof d === 'string') {
        try { d = JSON.parse(d); } catch { return; }
      }
      if (!d || typeof d !== 'object') return;
      const info = d.info || (d.event === 'infoDelivery' ? d.info : null);
      if (d.event === 'onReady' || info?.playerState === 5 || info?.playerState === 2 || info?.playerState === 1 || info?.playerState === 3) {
        warmReadyIdsRef.current.add(matchedId);
        if (info?.playerState === 1 || d.event === 'onReady') {
          postYtTo(matchedId, 'mute', []);
          postYtTo(matchedId, 'setVolume', [0]);
          postYtTo(matchedId, 'pauseVideo', []);
        }
      }
    };
    window.addEventListener('message', onWarmMsg);
    return () => window.removeEventListener('message', onWarmMsg);
  }, [postYtTo]);

  // Warm upcoming posters immediately (+1/+2 with zero delay) & prefetch next MP4 opening chunks (+1/+2 in parallel)
  useEffect(() => {
    if (typeof window === 'undefined' || !warmUnlocked || reels.length === 0 || isConstrainedNetwork()) return;
    const isLow = isLowEndPerf();
    const posterCount = isLow ? 5 : 10;
    const mp4Count = isLow ? 4 : 8;

    const thumbTimers: number[] = [];
    for (let offset = 1; offset <= posterCount; offset++) {
      const r = reels[activeIdx + offset];
      if (!r?.ytVideoId) continue;
      const posterUrl = `https://i.ytimg.com/vi/${r.ytVideoId}/hqdefault.jpg`;
      if (prefetchedThumbsRef.current.has(posterUrl)) continue;
      prefetchedThumbsRef.current.add(posterUrl);
      const loadImg = () => {
        const img = new window.Image();
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        img.src = posterUrl;
      };
      if (offset <= 2) {
        loadImg();
      } else {
        const tId = window.setTimeout(loadImg, (offset - 2) * 55);
        thumbTimers.push(tId);
      }
    }

    if (mp4PrefetchAbortRef.current) mp4PrefetchAbortRef.current.abort();
    const ac = new AbortController();
    mp4PrefetchAbortRef.current = ac;
    const mp4Urls: string[] = [];
    for (let offset = 1; offset <= mp4Count; offset++) {
      const r = reels[activeIdx + offset];
      if (r?.provider === 'cloudinary' && r.clipUrl?.startsWith('https://') && !prefetchedMp4Ref.current.has(r.clipUrl)) {
        mp4Urls.push(r.clipUrl);
      }
    }
    if (mp4Urls.length > 0) {
      const fetchChunk = async (url: string) => {
        if (ac.signal.aborted) return;
        prefetchedMp4Ref.current.add(url);
        try {
          const resp = await fetch(url, {
            headers: { Range: `bytes=0-${MP4_PREFETCH_BYTES - 1}` },
            signal: ac.signal,
          });
          await resp.arrayBuffer();
        } catch {
          if (ac.signal.aborted) {
            prefetchedMp4Ref.current.delete(url);
          }
        }
      };
      void (async () => {
        const immediate = mp4Urls.slice(0, 2);
        const queued = mp4Urls.slice(2);
        await Promise.allSettled(immediate.map(fetchChunk));
        for (const url of queued) {
          if (ac.signal.aborted) break;
          await fetchChunk(url);
        }
      })();
    }

    return () => {
      thumbTimers.forEach((id) => window.clearTimeout(id));
      ac.abort();
    };
  }, [activeIdx, reels, warmUnlocked]);

  // Ensure any preloaded non-active videos stay paused & muted, and active MP4 starts instantaneously
  useEffect(() => {
    for (const [id, vid] of Object.entries(videoRefsMap.current)) {
      if (!vid) continue;
      if (id === currentId) {
        vid.muted = mutedRef.current;
        if (!mutedRef.current) vid.volume = 1;
        if (vid.readyState >= 2) {
          confirmedReadyIdRef.current = id;
          setClipReadyId(id);
          setClipBlockedId(null);
        }
        vid.play().catch((err) => {
          // Only fall back to muted on a genuine browser NotAllowedError — NEVER overwrite the user's saved mute preference!
          if (err?.name === 'NotAllowedError') {
            vid.muted = true;
            vid.play().catch(() => {});
          }
        });
      } else {
        vid.muted = true;
        if (!vid.paused) vid.pause();
      }
    }
    // Pause & strictly mute every non-active warm YouTube iframe so only the visible reel ever plays audio
    for (const id of Object.keys(iframeRefsMap.current)) {
      if (id !== currentId) {
        postYtTo(id, 'mute', []);
        postYtTo(id, 'setVolume', [0]);
        postYtTo(id, 'pauseVideo', []);
      }
    }
  }, [currentId, reels, postYtTo]);

  // Strict active clip window controller: cuts live DVR streams to [startSec, endSec] and holds poster briefly so YouTube start overlay never flashes
  useEffect(() => {
    if (!currentId) return;
    confirmedReadyIdRef.current = null;
    seekRetriesRef.current = 0;
    lastSeekAtRef.current = 0;
    pausedByUserIdRef.current = null;
    setPausedByUserId(null);
    setClipReadyId(null);
    setClipBlockedId(null);
    setShowSpinnerId(null);
    setProgressScale(0);
    if (ytRevealTimerRef.current) {
      clearTimeout(ytRevealTimerRef.current);
      ytRevealTimerRef.current = null;
    }
    setErroredClipIds((prev) => {
      if (!prev[currentId]) return prev;
      const next = { ...prev };
      delete next[currentId];
      return next;
    });
    setClipErrorCodeById((prev) => {
      if (!(currentId in prev)) return prev;
      const next = { ...prev };
      delete next[currentId];
      return next;
    });

    // Delay loading spinner slightly so warm instant swipes show zero flicker
    const spinnerDelayTimer = window.setTimeout(() => {
      if (confirmedReadyIdRef.current !== currentId) {
        setShowSpinnerId(currentId);
      }
    }, 450);

    const activeVideo = videoRefsMap.current[currentId];
    if (activeVideo) {
      if (activeVideo.readyState >= 2) {
        confirmedReadyIdRef.current = currentId;
        setClipReadyId(currentId);
      }
      return () => {
        window.clearTimeout(spinnerDelayTimer);
      };
    }

    const safeStart = Math.max(0, Math.floor(currentStartSec));
    const safeEnd = Math.max(safeStart + 2, Math.ceil(currentEndSec));
    let effStart = safeStart;
    let effEnd = safeEnd;
    let effDur = Math.max(1, effEnd - effStart);
    let knownDuration = 0;
    let didClampToDuration = false;
    let lastClampAt = 0;
    let lastInfoAt = 0;
    let lastState = -1;
    let lastKnownTime: number | null = null;
    let prevSampleTime: number | null = null;
    let tempMutedFallback = false;
    let revealScheduled = false;
    let sawError = false;
    let deferredGuardTimer: number | null = null;
    let noTelemetryRevealTimer: number | null = null;
    const mountAt = Date.now();

    const applyDurationClamp = (rawDuration: number): boolean => {
      if (!Number.isFinite(rawDuration) || rawDuration <= 2) return false;
      knownDuration = rawDuration;
      const clamped = clampWindowToDuration(safeStart, safeEnd, rawDuration);
      if (!clamped.clamped) return false;
      const changed =
        !didClampToDuration ||
        Math.abs(clamped.startSec - effStart) >= 1 ||
        Math.abs(clamped.endSec - effEnd) >= 1;
      effStart = clamped.startSec;
      effEnd = clamped.endSec;
      effDur = Math.max(1, clamped.durationSec);
      didClampToDuration = true;
      if (changed) {
        lastClampAt = Date.now();
        seekRetriesRef.current = 0;
        return true;
      }
      return false;
    };

    const applyDesiredAudio = () => {
      if (mutedRef.current || tempMutedFallback) {
        postYt('mute', []);
        postYt('setVolume', [0]);
      } else {
        postYt('unMute', []);
        postYt('setVolume', [100]);
      }
    };

    const revealNow = () => {
      if (ytRevealTimerRef.current) {
        clearTimeout(ytRevealTimerRef.current);
        ytRevealTimerRef.current = null;
      }
      if (activeReelRef.current?.id !== currentId) return;
      confirmedReadyIdRef.current = currentId;
      setClipReadyId(currentId);
      setClipBlockedId(null);
      setShowSpinnerId(null);
    };

    const scheduleCleanReveal = () => {
      if (confirmedReadyIdRef.current === currentId || revealScheduled) return;
      revealScheduled = true;
      const delayMs = warmReadyIdsRef.current.has(currentId) ? YT_WARM_REVEAL_DELAY_MS : YT_REVEAL_DELAY_MS;
      ytRevealTimerRef.current = setTimeout(() => {
        ytRevealTimerRef.current = null;
        if (activeReelRef.current?.id === currentId && lastState === 1) {
          revealNow();
        } else {
          revealScheduled = false;
        }
      }, delayMs);
    };

    const forceSeekStart = (reason: 'init' | 'loop' | 'clamp' | 'duration_clamp') => {
      const now = Date.now();
      if (reason === 'init' && now - lastSeekAtRef.current < 1000) return;
      if (reason === 'clamp' && now - lastSeekAtRef.current < 1000) return;
      if (reason === 'loop' && now - lastSeekAtRef.current < 700) return;
      const isBuffering = lastState === -1 || lastState === 3 || lastState === 5;
      if (reason === 'clamp' && isBuffering && now - mountAt < 12000) {
        return;
      }
      lastSeekAtRef.current = now;
      if (reason === 'clamp') {
        seekRetriesRef.current += 1;
        if (seekRetriesRef.current >= 6) {
          // Before declaring a recorded clip unavailable, check if its timestamp simply drifted past video duration
          if (currentIsRecorded !== false && knownDuration > 2 && !didClampToDuration && applyDurationClamp(knownDuration)) {
            postYt('seekTo', [effStart, true]);
            postYt('playVideo', []);
            applyDesiredAudio();
            return;
          }
          if (currentIsRecorded !== false && knownDuration <= 0 && seekRetriesRef.current === 6) {
            postYt('getDuration', []);
            postYt('seekTo', [effStart, true]);
            postYt('playVideo', []);
            applyDesiredAudio();
            return;
          }
          postYt('pauseVideo', []);
          setClipReadyId(null);
          confirmedReadyIdRef.current = null;
          setClipBlockedId(currentId);
          return;
        }
      }
      postYt('seekTo', [effStart, true]);
      postYt('playVideo', []);
      applyDesiredAudio();
    };

    const handlePlayerState = (state: number) => {
      lastInfoAt = Date.now();
      lastState = state;
      if (state === 0) {
        if (currentIsRecorded !== false) {
          // Recorded PRISM/live VOD whose saved startSec exceeded actual duration: clamp & play valid window
          if (knownDuration > 2 && effStart >= knownDuration - 1.5 && !didClampToDuration && applyDurationClamp(knownDuration)) {
            setProgressScale(0);
            forceSeekStart('duration_clamp');
            return;
          }
          const validClipEnd = lastKnownTime !== null && lastKnownTime >= Math.max(0, effStart - 1);
          if (validClipEnd) {
            seekRetriesRef.current = 0;
            setProgressScale(0);
            forceSeekStart('loop');
            return;
          }
          if ((lastKnownTime === null || knownDuration <= 2) && seekRetriesRef.current < 3) {
            seekRetriesRef.current += 1;
            postYt('getDuration', []);
            if (Date.now() - lastSeekAtRef.current >= 1000) {
              forceSeekStart('init');
            }
            return;
          }
        }
        postYt('pauseVideo', []);
        confirmedReadyIdRef.current = null;
        setClipReadyId(null);
        setClipBlockedId(currentId);
        return;
      }
      if (state === 1 || state === 3 || state === 5) {
        if (pausedByUserIdRef.current === currentId && state === 1) {
          postYt('pauseVideo', []);
          return;
        }
        // Re-apply user's persistent sound preference whenever YT buffers, cues, or starts playing
        applyDesiredAudio();
        if (state === 1 && lastKnownTime !== null && isTimeInClipWindow(lastKnownTime, effStart, effEnd, 1.5, 0.45)) {
          scheduleCleanReveal();
        } else {
          postYt('getCurrentTime', []);
        }
      }
    };

    const onMessage = (e: MessageEvent) => {
      const iframeWin = activeIframeRef.current?.contentWindow;
      if (!iframeWin || e.source !== iframeWin) return;
      let d: any = e.data;
      if (typeof d === 'string') {
        try { d = JSON.parse(d); } catch { return; }
      }
      if (!d || typeof d !== 'object') return;

      if (d.event === 'onError') {
        sawError = true;
        const code = typeof d.info === 'number' ? d.info : Number(d.info);
        if (Number.isFinite(code)) {
          setClipErrorCodeById((prev) => ({ ...prev, [currentId]: code }));
        }
        postYt('pauseVideo', []);
        confirmedReadyIdRef.current = null;
        setClipReadyId(null);
        setErroredClipIds((prev) => ({ ...prev, [currentId]: true }));
        setClipBlockedId(currentId);
        return;
      }

      if (d.event === 'onReady') {
        lastInfoAt = Date.now();
        applyDesiredAudio();
        postYt('seekTo', [effStart, true]);
        postYt('playVideo', []);
        return;
      }

      // YouTube sends raw numeric state in { event: 'onStateChange', info: 1 }
      if (d.event === 'onStateChange' && typeof d.info === 'number') {
        handlePlayerState(d.info);
        return;
      }

      const info = d.info && typeof d.info === 'object' ? d.info : null;
      if (!info) return;

      if (typeof info.duration === 'number' && Number.isFinite(info.duration) && info.duration > 2) {
        const clampedNow = applyDurationClamp(info.duration);
        if (clampedNow && pausedByUserIdRef.current !== currentId) {
          setProgressScale(0);
          forceSeekStart('duration_clamp');
        }
      }

      if (typeof info.playerState === 'number') {
        handlePlayerState(info.playerState);
        if (info.playerState === 0) return;
      }

      const rawTime = info.currentTime;
      if (typeof rawTime === 'number' && Number.isFinite(rawTime) && rawTime >= 0) {
        lastInfoAt = Date.now();
        const isAdvancing = prevSampleTime !== null && rawTime > prevSampleTime + 0.08;
        prevSampleTime = rawTime;
        lastKnownTime = rawTime;
        const now = Date.now();

        // Ignore cold-start / warm-iframe seek tick at 0s before YouTube finishes jumping to effStart
        if (rawTime === 0 && effStart > 2 && now - mountAt < 1800) {
          return;
        }

        // If time is actively advancing, treat as playing even if YouTube skipped re-sending playerState: 1
        if (isAdvancing && lastState !== 1 && pausedByUserIdRef.current !== currentId) {
          lastState = 1;
        }

        // Handle end-of-clip loop cleanly even if a delayed poll overshot effEnd + 1.2s
        if (rawTime >= effEnd - 0.15) {
          seekRetriesRef.current = 0;
          setProgressScale(0);
          forceSeekStart('loop');
          return;
        }

        const inside = isTimeInClipWindow(rawTime, effStart, effEnd, 1.5, 0.45);
        if (!inside) {
          // Warm preloaded iframes start paused (state 2); give them a short seek grace before counting clamp retries
          if (lastState === 2 && pausedByUserIdRef.current !== currentId && now - mountAt < 4500) {
            postYt('seekTo', [effStart, true]);
            postYt('playVideo', []);
            applyDesiredAudio();
            return;
          }
          if (confirmedReadyIdRef.current === currentId) {
            confirmedReadyIdRef.current = null;
            setClipReadyId(null);
          }
          revealScheduled = false;
          if (ytRevealTimerRef.current) {
            clearTimeout(ytRevealTimerRef.current);
            ytRevealTimerRef.current = null;
          }
          forceSeekStart('clamp');
          return;
        }

        seekRetriesRef.current = 0;
        const rel = Math.max(0, Math.min(effDur, rawTime - effStart));
        setProgressScale(rel / effDur);
        if (lastState === 1 || isAdvancing) {
          // If playback already progressed cleanly past +0.2s, reveal immediately so swipes feel instantaneous
          if (rel >= 0.2 && confirmedReadyIdRef.current !== currentId) {
            revealNow();
          } else {
            scheduleCleanReveal();
          }
        }
      }
    };

    window.addEventListener('message', onMessage);
    sendYtHandshake();
    applyDesiredAudio();
    if (warmReadyIdsRef.current.has(currentId)) {
      postYt('seekTo', [effStart, true]);
    }
    postYt('playVideo', []);
    postYt('getCurrentTime', []);
    postYt('getDuration', []);

    const t0 = window.setTimeout(() => {
      if (lastState === -1) {
        sendYtHandshake();
        applyDesiredAudio();
        postYt('playVideo', []);
      }
    }, 150);

    const t1 = window.setTimeout(() => {
      sendYtHandshake();
      if (lastState !== 1 && pausedByUserIdRef.current !== currentId) {
        applyDesiredAudio();
        postYt('playVideo', []);
      }
    }, 380);

    // If strict browser/webview/proxy blocks YouTube postMessage completely (zero events AND zero onError),
    // reveal the actual YouTube embed instead of hiding a working video behind "unavailable"!
    noTelemetryRevealTimer = window.setTimeout(() => {
      if (
        !sawError &&
        currentIsRecorded !== false &&
        lastInfoAt === 0 &&
        confirmedReadyIdRef.current !== currentId &&
        activeReelRef.current?.id === currentId
      ) {
        revealNow();
      }
    }, 4500);

    const poll = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (pausedByUserIdRef.current === currentId) return;
      postYt('getCurrentTime', []);
      postYt('getPlayerState', []);
      if (knownDuration <= 0) {
        postYt('getDuration', []);
      }
      if (Date.now() - lastInfoAt > 2500) {
        sendYtHandshake();
      }
      // On mobile browsers, cross-origin unMute() via postMessage can block autoplay even after page taps.
      // Temporarily mute THIS playback attempt so the clip plays instead of timing out — NEVER overwrites saved mute toggle!
      if (!mutedRef.current && !tempMutedFallback && lastState !== 1 && lastState !== 3 && Date.now() - mountAt > 2600) {
        tempMutedFallback = true;
        postYt('mute', []);
        postYt('setVolume', [0]);
        postYt('playVideo', []);
      }
    }, getAdaptivePollMs(160, 320));

    const guardTimer = window.setTimeout(() => {
      if (confirmedReadyIdRef.current === currentId) return;
      // Give one extra buffer grace window when YouTube is actively buffering or just clamped to real VOD duration
      if (lastState === 3 || Date.now() - lastClampAt < 6000) {
        deferredGuardTimer = window.setTimeout(() => {
          if (confirmedReadyIdRef.current !== currentId) {
            setClipBlockedId(currentId);
          }
        }, 5000);
        return;
      }
      setClipBlockedId(currentId);
    }, 12000);

    return () => {
      window.removeEventListener('message', onMessage);
      window.clearTimeout(spinnerDelayTimer);
      window.clearTimeout(t0);
      window.clearTimeout(t1);
      window.clearTimeout(guardTimer);
      if (deferredGuardTimer) window.clearTimeout(deferredGuardTimer);
      if (noTelemetryRevealTimer) window.clearTimeout(noTelemetryRevealTimer);
      window.clearInterval(poll);
      if (ytRevealTimerRef.current) {
        clearTimeout(ytRevealTimerRef.current);
        ytRevealTimerRef.current = null;
      }
    };
  }, [currentId, currentStartSec, currentEndSec, currentIsRecorded, postYt, sendYtHandshake, clipReloadNonce, reloadNonceById, setProgressScale]);

  const getStableEmbedUrl = useCallback((r: ReelItem, warmOnly: boolean) => {
    const cached = iframeSrcCacheRef.current[r.id];
    if (cached) return cached;
    const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
    // Always start YouTube embeds muted at the URL level so stale cached URLs can NEVER leak audio across swipes;
    // unMute is applied exclusively via postMessage when isActive && !mutedRef.current.
    const url = buildClipEmbedUrl(r.ytVideoId, r.startSec, r.endSec, {
      muted: true,
      autoplay: !warmOnly,
      controls: false,
      origin,
    });
    iframeSrcCacheRef.current[r.id] = url;
    return url;
  }, []);

  const activeFilterCount = (type !== 'ALL' ? 1 : 0) + (city !== 'all' ? 1 : 0);

  return (
    <AppShell>
      {/* Cancel AppShell mobile pt-5 so Reels sit edge-to-edge like Instagram Reels */}
      <main className="-mt-5 lg:mt-0 w-full bg-black lg:bg-[var(--gc-bg)]">
        {loading ? (
          <ReelsSkeleton />
        ) : error ? (
          <div className="flex items-center justify-center min-h-[calc(100dvh-74px-env(safe-area-inset-bottom))] lg:min-h-[calc(100dvh-64px)] px-4 bg-[var(--gc-bg)]">
            <EmptyState
              art="alert"
              title="Could not load reels"
              text="Check your connection and try again."
              action="Retry"
              onAction={() => loadReels(city, type)}
            />
          </div>
        ) : reels.length === 0 ? (
          <div className="flex flex-col items-center justify-center min-h-[calc(100dvh-74px-env(safe-area-inset-bottom))] lg:min-h-[calc(100dvh-64px)] px-4 gap-4 bg-[var(--gc-bg)]">
            <div className="flex items-center gap-1.5 flex-wrap justify-center">
              {TYPE_FILTERS.map((f) => {
                const active = type === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setType(f.key)}
                    className={`min-h-[34px] px-3.5 rounded-full text-[12px] font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--gc-ochre)] text-[#111524]'
                        : 'bg-[var(--gc-surface)] text-[var(--gc-text-2)] border border-[var(--gc-border)]'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
              {cities.length > 0 && (
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  aria-label="Filter reels by city"
                  className="min-h-[34px] px-3 rounded-full bg-[var(--gc-surface)] border border-[var(--gc-border)] text-[12px] font-medium text-[var(--gc-text)] outline-none cursor-pointer"
                >
                  <option value="all">All cities</option>
                  {cities.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              )}
            </div>
            <EmptyState
              art="play"
              title="No highlight reels yet"
              text="Finish a live match with a YouTube stream attached and its top moments appear right here automatically."
            />
          </div>
        ) : (
          <div className="relative mx-auto w-full lg:max-w-[1160px] lg:h-[calc(100dvh-64px)] lg:px-6 lg:py-3 flex items-center justify-center lg:gap-7">
            {/* Desktop minimal left-side title & quick filter strip */}
            <div className="hidden lg:flex flex-col justify-between self-stretch py-4 w-[240px] shrink-0">
              <div>
                <h1 className="text-[22px] font-bold tracking-tight text-[var(--gc-text)]">Reels</h1>
                <p className="text-[12.5px] text-[var(--gc-text-3)] mt-1">
                  Swipe or press ↑ ↓ to watch local turf moments
                </p>

                <div className="mt-5 flex flex-wrap gap-1.5">
                  {TYPE_FILTERS.map((f) => {
                    const active = type === f.key;
                    return (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setType(f.key)}
                        className={`min-h-[32px] px-3 rounded-full text-[12px] font-semibold cursor-pointer transition-colors ${
                          active
                            ? 'bg-[var(--gc-text)] text-[var(--gc-bg)]'
                            : 'bg-[var(--gc-surface)] border border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                        }`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>

                {cities.length > 0 && (
                  <div className="mt-3">
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      aria-label="Filter reels by city"
                      className="w-full min-h-[38px] px-3 rounded-[10px] bg-[var(--gc-surface)] border border-[var(--gc-border)] text-[12.5px] font-medium text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)] cursor-pointer"
                    >
                      <option value="all">All cities</option>
                      {cities.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {current && (
                <div className="rounded-[14px] border border-[var(--gc-border)] bg-[var(--gc-surface)] p-3.5 text-[12px]">
                  <p className="font-semibold text-[var(--gc-text)] truncate">{current.matchTitle}</p>
                  <p className="text-[var(--gc-text-3)] truncate mt-0.5">{current.venue}</p>
                  <div className="flex items-center justify-between gap-2 mt-3">
                    <span className="text-[var(--gc-text-3)] tabular-nums">
                      Clip {activeIdx + 1} of {reels.length}
                    </span>
                    <Link
                      href={`/match/${current.matchId}/watch`}
                      className="font-semibold text-[var(--gc-ochre-ink)] hover:underline whitespace-nowrap"
                    >
                      Open match
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Center Edge-to-Edge IG Reels Stage */}
            <div className="relative w-full lg:w-auto flex items-center justify-center">
              <div
                ref={feedRef}
                className="relative w-full lg:w-auto lg:aspect-[9/16] h-[calc(100dvh-74px-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-88px)] lg:max-h-[820px] lg:min-w-[360px] overflow-y-auto snap-y snap-mandatory overscroll-y-contain no-scrollbar bg-black lg:rounded-[16px] lg:shadow-[0_24px_70px_rgba(0,0,0,0.55)]"
                style={{ WebkitOverflowScrolling: 'touch' }}
              >
                {/* Subtle thin loading strip while switching filters (keeps current reels visible!) */}
                {filtering && (
                  <div
                    aria-hidden="true"
                    className="sticky top-0 inset-x-0 z-40 h-[2px] bg-white/15 overflow-hidden"
                  >
                    <div className="h-full w-1/2 bg-[var(--gc-ochre)] animate-pulse" />
                  </div>
                )}

                {/* Floating IG-style top overlay (transparent over video!) */}
                <div className="sticky top-0 inset-x-0 z-30 h-0 overflow-visible pointer-events-none">
                  <div className="flex flex-col gap-2 px-3.5 pt-[max(12px,env(safe-area-inset-top))] pointer-events-auto">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="lg:hidden text-white font-bold text-[19px] tracking-[-0.02em] drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)]">
                          Reels
                        </span>
                        {activeFilterCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-black/55 text-[10.5px] font-semibold text-white">
                            {type !== 'ALL' ? TYPE_FILTERS.find((f) => f.key === type)?.label : ''}
                            {type !== 'ALL' && city !== 'all' ? ' · ' : ''}
                            {city !== 'all' ? city : ''}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={toggleMuted}
                          aria-label={muted ? 'Unmute all reels' : 'Mute all reels'}
                          title={muted ? 'Sound OFF (tap to turn ON for all reels)' : 'Sound ON for all reels'}
                          className={`w-[38px] h-[38px] rounded-full grid place-items-center cursor-pointer active:scale-90 transition-all ${
                            muted
                              ? 'bg-black/60 text-white border border-white/15'
                              : 'bg-white text-black border border-white shadow-md'
                          }`}
                        >
                          <Icon name={muted ? 'volX' : 'vol'} size={17} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowFilters((v) => !v)}
                          aria-label="Filter reels"
                          aria-expanded={showFilters}
                          className="lg:hidden relative w-[38px] h-[38px] rounded-full bg-black/58 text-white grid place-items-center cursor-pointer active:scale-90 transition-transform"
                        >
                          <Icon name="filter" size={17} />
                          {activeFilterCount > 0 && (
                            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#f59e0b]" />
                          )}
                        </button>
                      </div>
                    </div>

                    {showFilters && (
                      <div className="lg:hidden flex items-center gap-1.5 flex-wrap rounded-[14px] bg-black/85 p-2 border border-white/15">
                        {TYPE_FILTERS.map((f) => {
                          const active = type === f.key;
                          return (
                            <button
                              key={f.key}
                              type="button"
                              onClick={() => {
                                setType(f.key);
                                setShowFilters(false);
                              }}
                              className={`min-h-[32px] px-3 rounded-full text-[12px] font-semibold cursor-pointer transition-colors ${
                                active ? 'bg-white text-black' : 'bg-white/12 text-white/90'
                              }`}
                            >
                              {f.label}
                            </button>
                          );
                        })}
                        {cities.length > 0 && (
                          <select
                            value={city}
                            onChange={(e) => {
                              setCity(e.target.value);
                              setShowFilters(false);
                            }}
                            aria-label="Filter reels by city"
                            className="min-h-[32px] px-2.5 rounded-full bg-white/15 border border-white/20 text-[12px] font-medium text-white outline-none cursor-pointer"
                          >
                            <option value="all" className="text-black">All cities</option>
                            {cities.map((c) => (
                              <option key={c} value={c} className="text-black">{c}</option>
                            ))}
                          </select>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {reels.map((r, idx) => {
                  const delta = idx - activeIdx;
                  const distance = Math.abs(delta);
                  const isActive = idx === activeIdx;
                  const isNear = distance <= 1;
                  const maxRenderAhead = lowPowerMode ? 4 : 6;
                  const isRendered = delta >= -1 && delta <= maxRenderAhead;

                  // Windowed virtualization: keep 1 back + 6 ahead mounted for instant swiping; far slides stay empty snap placeholders
                  if (!isRendered) {
                    return (
                      <section
                        key={r.id}
                        data-idx={idx}
                        ref={(el) => { cardRefs.current[idx] = el; }}
                        className="relative w-full h-full snap-start snap-always bg-black"
                        aria-hidden="true"
                      />
                    );
                  }

                  const meta = metaFor(r.type);
                  const hasYtThumb = Boolean(r.ytVideoId);
                  const thumb = hasYtThumb ? `https://i.ytimg.com/vi/${r.ytVideoId}/hqdefault.jpg` : '';
                  const miniThumb = hasYtThumb ? `https://i.ytimg.com/vi/${r.ytVideoId}/mqdefault.jpg` : '';
                  const isLiked = Boolean(likedIds[r.id]);
                  const showBurst = heartBurstId === r.id;
                  const iframeKey = `${r.id}-${reloadNonceById[r.id] || 0}`;
                  const lcState = streamLifecycleByMatch[r.matchId];
                  const isStreamEnded = Boolean(
                    lcState?.status === 'ENDED' ||
                    endedYtIds[r.ytVideoId] ||
                    r.streamStatus === 'ENDED' ||
                    r.streamingEnabled === false ||
                    r.isRecorded
                  );
                  const isUnplayableEndedLive = isStreamEnded && r.isRecorded === false;
                  const playerReady = isActive && !isUnplayableEndedLive && clipReadyId === r.id;
                  const clipBlocked = isActive && (clipBlockedId === r.id || isUnplayableEndedLive);
                  const clipErrored = Boolean(erroredClipIds[r.id]);
                  const isCloudinaryMp4 = r.provider === 'cloudinary' && Boolean(r.clipUrl?.startsWith('https://')) && !mp4FailedIds[r.id];
                  const isWarmIframeSlot = !isActive && warmUnlocked && (delta === -1 || (delta > 0 && delta <= warmIframeBudget));
                  const shouldMountWarmIframe = isWarmIframeSlot && !isUnplayableEndedLive && !isCloudinaryMp4 && hasYtThumb;
                  const maxMp4Ahead = constrainedNet ? 2 : lowPowerMode ? 3 : 5;
                  const shouldMountMp4 = isCloudinaryMp4 && !isUnplayableEndedLive && (isActive || delta === -1 || (delta > 0 && delta <= maxMp4Ahead));

                  return (
                    <section
                      key={r.id}
                      data-idx={idx}
                      ref={(el) => { cardRefs.current[idx] = el; }}
                      className="relative w-full h-full snap-start snap-always overflow-hidden bg-black select-none"
                    >
                      {/* Lightweight ambient backdrop: uses smaller mqdefault (4× fewer pixels), skipped on low-end/offscreen slides */}
                      {isNear && !lowPowerMode && miniThumb ? (
                        <img
                          src={miniThumb}
                          alt=""
                          aria-hidden="true"
                          referrerPolicy="no-referrer"
                          decoding="async"
                          loading={isActive ? 'eager' : 'lazy'}
                          className="absolute inset-0 w-full h-full object-cover scale-115 blur-xl opacity-45 pointer-events-none"
                        />
                      ) : (
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(45,56,101,0.55),#000_72%)] pointer-events-none"
                        />
                      )}

                      {/* Dual-provider playback with warm 5-slide preloading (instant swipe on both MP4 and YouTube!) */}
                      {shouldMountMp4 && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black">
                          <video
                            key={`mp4-${r.id}`}
                            ref={(el) => {
                              videoRefsMap.current[r.id] = el;
                              if (el) el.muted = isActive ? mutedRef.current : true;
                            }}
                            src={r.clipUrl}
                            poster={thumb || undefined}
                            autoPlay={isActive}
                            loop
                            muted={isActive ? muted : true}
                            playsInline
                            preload={isActive || delta === -1 || (delta > 0 && delta <= 3 && !constrainedNet) ? 'auto' : 'metadata'}
                            onLoadedData={(e) => {
                              e.currentTarget.muted = isActive ? mutedRef.current : true;
                              if (isActive) {
                                confirmedReadyIdRef.current = r.id;
                                setClipReadyId(r.id);
                              }
                            }}
                            onCanPlay={(e) => {
                              e.currentTarget.muted = isActive ? mutedRef.current : true;
                              if (isActive) {
                                confirmedReadyIdRef.current = r.id;
                                setClipReadyId(r.id);
                              }
                            }}
                            onPlaying={(e) => {
                              e.currentTarget.muted = isActive ? mutedRef.current : true;
                              if (isActive) {
                                confirmedReadyIdRef.current = r.id;
                                setClipReadyId(r.id);
                              }
                            }}
                            onTimeUpdate={(e) => {
                              if (!isActive) return;
                              const v = e.currentTarget;
                              const total = v.duration && Number.isFinite(v.duration) ? v.duration : Math.max(1, r.durationSec);
                              setProgressScale((v.currentTime || 0) / total);
                            }}
                            onError={() => {
                              if (isActive) {
                                setMp4FailedIds((prev) => ({ ...prev, [r.id]: true }));
                                setClipReadyId(null);
                              }
                            }}
                            className="w-full h-full object-contain bg-black"
                          />
                        </div>
                      )}
                      {!isCloudinaryMp4 && !isUnplayableEndedLive && (isActive || shouldMountWarmIframe) && (
                        <div className={`absolute inset-0 flex items-center justify-center pointer-events-none ${isActive ? '' : 'z-[1]'}`}>
                          <div className="relative w-full aspect-video max-h-full overflow-hidden bg-black">
                            <iframe
                              key={iframeKey}
                              ref={(el) => {
                                iframeRefsMap.current[r.id] = el;
                                if (isActive) activeIframeRef.current = el;
                              }}
                              src={getStableEmbedUrl(r, !isActive)}
                              title={r.label}
                              loading="eager"
                              referrerPolicy="strict-origin-when-cross-origin"
                              allow="autoplay; encrypted-media; picture-in-picture"
                              onLoad={() => {
                                sendYtHandshakeTo(r.id);
                                if (isActive) {
                                  if (mutedRef.current) {
                                    postYtTo(r.id, 'mute', []);
                                    postYtTo(r.id, 'setVolume', [0]);
                                  } else {
                                    postYtTo(r.id, 'unMute', []);
                                    postYtTo(r.id, 'setVolume', [100]);
                                  }
                                  postYtTo(r.id, 'playVideo', []);
                                  postYtTo(r.id, 'getCurrentTime', []);
                                  // Kick off Reel 2+ warm preloading as soon as Reel 1's iframe loads
                                  setWarmUnlocked(true);
                                } else {
                                  warmReadyIdsRef.current.add(r.id);
                                  postYtTo(r.id, 'mute', []);
                                  postYtTo(r.id, 'setVolume', [0]);
                                  postYtTo(r.id, 'seekTo', [Math.max(0, Math.floor(r.startSec)), true]);
                                  postYtTo(r.id, 'pauseVideo', []);
                                }
                              }}
                              className={`w-full h-full border-0 pointer-events-none transition-opacity duration-150 ${
                                playerReady ? 'opacity-100' : 'opacity-0'
                              }`}
                            />
                          </div>
                        </div>
                      )}

                      {/* Crisp poster overlay sits ON TOP until YouTube confirms playback is strictly inside [startSec, endSec] (eliminates start controls & live flash!) */}
                      {!playerReady && (
                        <div className={`absolute inset-0 ${clipBlocked ? 'z-[6]' : 'z-[3]'} flex items-center justify-center pointer-events-none`}>
                          <div className="relative w-full aspect-video max-h-full overflow-hidden bg-black/75 shadow-[0_18px_50px_rgba(0,0,0,0.65)]">
                            {thumb && (
                              <img
                                src={thumb}
                                alt={r.label}
                                referrerPolicy="no-referrer"
                                decoding="async"
                                fetchPriority={isActive || delta === 1 ? 'high' : 'auto'}
                                loading={isNear || (delta > 0 && delta <= 4) ? 'eager' : 'lazy'}
                                className="absolute inset-0 w-full h-full object-cover"
                              />
                            )}
                            {isActive && (
                              <div className="absolute inset-0 bg-black/35 flex flex-col items-center justify-center gap-2 px-4 text-center">
                                {clipBlocked ? (
                                  <>
                                    <span className="px-3 py-1 rounded-full bg-black/75 border border-white/20 text-[11px] font-semibold text-white">
                                      {isStreamEnded
                                        ? clipErrored
                                          ? clipErrorCodeById[r.id] === 101 || clipErrorCodeById[r.id] === 150
                                            ? 'Embedding disabled on YouTube'
                                            : clipErrorCodeById[r.id] === 100
                                              ? 'Video removed or private on YouTube'
                                              : clipErrorCodeById[r.id] === 153
                                                ? 'YouTube blocked embedded playback'
                                                : 'Stream ended · Recorded clip still processing on YouTube'
                                          : r.isRecorded
                                            ? (lcState?.endedAt ?? r.streamEndedAt ?? 0) > 0 &&
                                              Date.now() - (lcState?.endedAt ?? r.streamEndedAt ?? 0) < 10 * 60 * 1000
                                              ? 'Stream ended — YouTube is processing the replay clip'
                                              : 'Recorded clip unavailable right now'
                                            : 'Live broadcast ended'
                                        : 'Stream still live — clip unlocks when broadcast ends'}
                                    </span>
                                    <div className="flex items-center gap-2">
                                      {(r.isRecorded || !isStreamEnded) && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            delete iframeSrcCacheRef.current[r.id];
                                            setClipBlockedId(null);
                                            setErroredClipIds((prev) => {
                                              if (!prev[r.id]) return prev;
                                              const next = { ...prev };
                                              delete next[r.id];
                                              return next;
                                            });
                                            setClipErrorCodeById((prev) => {
                                              if (!(r.id in prev)) return prev;
                                              const next = { ...prev };
                                              delete next[r.id];
                                              return next;
                                            });
                                            setReloadNonceById((prev) => ({ ...prev, [r.id]: (prev[r.id] || 0) + 1 }));
                                            setClipReloadNonce((n) => n + 1);
                                          }}
                                          className="pointer-events-auto min-h-[30px] px-3 rounded-full bg-white text-black text-[11px] font-bold cursor-pointer active:scale-95 transition-transform"
                                        >
                                          Retry Clip
                                        </button>
                                      )}
                                      {r.ytVideoId && (
                                        <a
                                          href={`https://www.youtube.com/watch?v=${r.ytVideoId}&t=${Math.max(0, Math.floor(r.startSec))}s`}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          onClick={(e) => e.stopPropagation()}
                                          className="pointer-events-auto inline-flex items-center min-h-[30px] px-3 rounded-full bg-white/15 border border-white/25 text-white text-[11px] font-semibold cursor-pointer active:scale-95 transition-transform"
                                        >
                                          Watch on YouTube
                                        </a>
                                      )}
                                    </div>
                                  </>
                                ) : showSpinnerId === r.id ? (
                                  <span className="w-7 h-7 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                                ) : null}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Crisp center pause cue (only when user taps to pause via our overlay — zero YT chrome!) */}
                      {isActive && pausedByUserId === r.id && playerReady && (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 z-[5] grid place-items-center"
                        >
                          <span className="w-14 h-14 rounded-full bg-black/55 border border-white/25 text-white grid place-items-center shadow-lg">
                            <Icon name="play" size={24} className="ml-0.5" />
                          </span>
                        </div>
                      )}

                      {/* Intercept single-tap (play/pause) & double-tap (like) so taps NEVER hit the YouTube iframe or show YT overlay */}
                      <button
                        type="button"
                        aria-label={pausedByUserId === r.id ? 'Play reel' : 'Pause reel or double tap to like'}
                        onClick={() => handleSurfaceTap(r.id)}
                        className="absolute inset-0 z-[4] bg-transparent cursor-default"
                      />

                      {/* Subtle IG contrast scrims */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-0 h-28 z-[5] bg-gradient-to-b from-black/72 via-black/28 to-transparent"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-60 z-[5] bg-gradient-to-t from-black/92 via-black/52 to-transparent"
                      />

                      {/* Center double-tap heart burst */}
                      {showBurst && (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 z-20 grid place-items-center"
                        >
                          <svg
                            width="92"
                            height="92"
                            viewBox="0 0 24 24"
                            fill="#ff3040"
                            className="drop-shadow-[0_10px_28px_rgba(0,0,0,0.55)] animate-ping"
                            style={{ animationDuration: '620ms', animationIterationCount: 1 }}
                          >
                            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                          </svg>
                        </div>
                      )}

                      {/* IG Bottom Overlay: left creator/caption + right vertical action rail */}
                      <div className="absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-3 px-3.5 pb-4">
                        {/* Bottom-left creator & caption stack */}
                        <div className="min-w-0 flex-1 pr-1">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-9 h-9 rounded-full shrink-0 grid place-items-center text-[11.5px] font-bold text-white ring-2 ring-white/85 bg-gradient-to-br from-[#f59e0b] via-[#ef4444] to-[#7c3aed]"
                              aria-hidden="true"
                            >
                              {initialsOf(r.batter || r.matchTitle)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-white font-semibold text-[13.5px] truncate drop-shadow">
                                  {r.batter || r.matchTitle}
                                </span>
                                <span
                                  className="px-1.5 py-[1px] rounded-[5px] text-[10px] font-bold tracking-wide shrink-0"
                                  style={{ color: meta.color, background: meta.bg }}
                                >
                                  {meta.label}
                                </span>
                              </div>
                              <p className="text-white/75 text-[11.5px] truncate">
                                {r.matchTitle}
                              </p>
                            </div>
                          </div>

                          <p className="text-white text-[13.5px] font-medium leading-snug line-clamp-2 mt-2.5 drop-shadow">
                            {r.label}
                          </p>

                          <div className="flex items-center gap-2 text-white/75 text-[11.5px] mt-1.5 min-w-0">
                            <Icon name="pin" size={12} className="shrink-0 opacity-80" />
                            <span className="truncate">{r.venue || r.city}</span>
                            <span aria-hidden="true" className="text-white/40">·</span>
                            <span className="tabular-nums shrink-0">{formatTime(r.startSec)}–{formatTime(r.endSec)}</span>
                          </div>

                          <div className="flex items-center gap-2 mt-2.5">
                            <Link
                              href={`/match/${r.matchId}/watch?tab=report`}
                              className="inline-flex items-center gap-1.5 min-h-[30px] px-2.5 rounded-full bg-white/20 hover:bg-white/30 text-white text-[11.5px] font-semibold transition-colors whitespace-nowrap"
                            >
                              Scorecard
                            </Link>
                            <Link
                              href={`/match/${r.matchId}/highlights`}
                              className="inline-flex items-center gap-1 min-h-[30px] px-2 text-white/85 hover:text-white text-[11.5px] font-medium whitespace-nowrap"
                            >
                              All clips
                              <Icon name="chevR" size={13} />
                            </Link>
                          </div>
                        </div>

                        {/* Right-side vertical IG action rail */}
                        <div className="flex flex-col items-center gap-4 shrink-0 pb-0.5">
                          <button
                            type="button"
                            onClick={() => toggleLike(r.id)}
                            aria-label={isLiked ? 'Unlike reel' : 'Like reel'}
                            className="flex flex-col items-center gap-1 cursor-pointer active:scale-90 transition-transform"
                          >
                            <span className="w-[42px] h-[42px] rounded-full grid place-items-center text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]">
                              <svg
                                width="27"
                                height="27"
                                viewBox="0 0 24 24"
                                fill={isLiked ? '#ff3040' : 'none'}
                                stroke={isLiked ? '#ff3040' : '#ffffff'}
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                className="transition-transform duration-150"
                                style={{ transform: isLiked ? 'scale(1.1)' : 'scale(1)' }}
                              >
                                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
                              </svg>
                            </span>
                            <span className="text-[11px] font-medium text-white drop-shadow">
                              {isLiked ? 'Liked' : 'Like'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setDrawerState({ reelId: r.id, label: r.label, mode: 'comments' })}
                            aria-label="Open comments"
                            className="flex flex-col items-center gap-1 cursor-pointer active:scale-90 transition-transform"
                          >
                            <span className="w-[42px] h-[42px] rounded-full grid place-items-center text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]">
                              <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                              </svg>
                            </span>
                            <span className="text-[11px] font-medium text-white drop-shadow">
                              Chat
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleBookmark(r.id)}
                            aria-label={bookmarkedIds[r.id] ? 'Remove bookmark' : 'Bookmark reel'}
                            className="flex flex-col items-center gap-1 cursor-pointer active:scale-90 transition-transform"
                          >
                            <span className="w-[42px] h-[42px] rounded-full grid place-items-center text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]">
                              <svg width="22" height="22" viewBox="0 0 24 24" fill={bookmarkedIds[r.id] ? '#f59e0b' : 'none'} stroke={bookmarkedIds[r.id] ? '#f59e0b' : '#ffffff'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                              </svg>
                            </span>
                            <span className="text-[11px] font-medium text-white drop-shadow">
                              {bookmarkedIds[r.id] ? 'Saved' : 'Save'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setDrawerState({ reelId: r.id, label: r.label, mode: 'report' })}
                            aria-label="Report reel"
                            className="flex flex-col items-center gap-1 cursor-pointer active:scale-90 transition-transform"
                          >
                            <span className="w-[38px] h-[38px] rounded-full grid place-items-center text-white/90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]">
                              <Icon name="alert" size={19} strokeWidth={1.9} />
                            </span>
                            <span className="text-[10.5px] font-medium text-white/85 drop-shadow">
                              Report
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openWhatsAppShare({
                              label: r.label,
                              matchTitle: r.matchTitle,
                              batter: r.batter,
                              type: r.type,
                              ytVideoId: r.ytVideoId,
                              startSec: r.startSec,
                              endSec: r.endSec,
                            })}
                            aria-label="Share clip on WhatsApp"
                            className="flex flex-col items-center gap-1 cursor-pointer active:scale-90 transition-transform"
                          >
                            <span className="w-[42px] h-[42px] rounded-full grid place-items-center text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]">
                              <Icon name="send" size={24} strokeWidth={1.9} />
                            </span>
                            <span className="text-[11px] font-medium text-white drop-shadow">
                              Share
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              void shareHighlightNative({
                                label: r.label,
                                matchTitle: r.matchTitle,
                                batter: r.batter,
                                type: r.type,
                                ytVideoId: r.ytVideoId,
                                startSec: r.startSec,
                                endSec: r.endSec,
                              });
                            }}
                            aria-label="More share options"
                            className="flex flex-col items-center gap-1 cursor-pointer active:scale-90 transition-transform"
                          >
                            <span className="w-[42px] h-[42px] rounded-full grid place-items-center text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]">
                              <Icon name="share" size={23} strokeWidth={1.9} />
                            </span>
                            <span className="text-[11px] font-medium text-white drop-shadow">
                              Send
                            </span>
                          </button>

                          <Link
                            href={`/match/${r.matchId}/watch`}
                            aria-label="Open match"
                            className="flex flex-col items-center gap-1 active:scale-90 transition-transform"
                          >
                            <span className="w-[34px] h-[34px] rounded-[8px] border-2 border-white/85 overflow-hidden bg-black/70 shadow-lg grid place-items-center">
                              {miniThumb ? (
                                <img
                                  src={miniThumb}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  loading="lazy"
                                  decoding="async"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Icon name="play" size={14} className="text-white/80" />
                              )}
                            </span>
                            <span className="text-[10.5px] font-semibold text-white/85 tabular-nums drop-shadow">
                              {idx + 1}/{reels.length}
                            </span>
                          </Link>
                        </div>
                      </div>

                      {/* Thin IG-style bottom clip duration rail — GPU scaleX via ref (zero React re-renders!) */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] z-20 bg-white/18 overflow-hidden"
                      >
                        {isActive && (
                          <div
                            ref={progressBarRef}
                            className="h-full w-full bg-white/95 origin-left will-change-transform transition-transform duration-200 ease-linear"
                            style={{ transform: 'scaleX(0)' }}
                          />
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>

              {/* Minimal desktop up/down chevrons beside stage */}
              <div className="hidden lg:flex flex-col gap-2.5 ml-4">
                <button
                  type="button"
                  onClick={() => jumpTo(activeIdx - 1)}
                  disabled={activeIdx <= 0}
                  aria-label="Previous reel"
                  className="w-[44px] h-[44px] rounded-full border border-[var(--gc-border)] bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)] text-[var(--gc-text)] grid place-items-center disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <Icon name="chevL" size={18} className="rotate-90" />
                </button>
                <button
                  type="button"
                  onClick={() => jumpTo(activeIdx + 1)}
                  disabled={activeIdx >= reels.length - 1}
                  aria-label="Next reel"
                  className="w-[44px] h-[44px] rounded-full border border-[var(--gc-border)] bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)] text-[var(--gc-text)] grid place-items-center disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <Icon name="chevR" size={18} className="rotate-90" />
                </button>
              </div>
            </div>

            {/* Slim desktop Up Next queue */}
            <aside className="hidden lg:flex flex-col self-stretch my-4 w-[280px] shrink-0 rounded-[16px] border border-[var(--gc-border)] bg-[var(--gc-surface)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--gc-border)] flex items-center justify-between gap-2 shrink-0">
                <span className="text-[13.5px] font-semibold text-[var(--gc-text)]">Up next</span>
                <span className="text-[11.5px] text-[var(--gc-text-3)] tabular-nums">{reels.length} clips</span>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-[var(--gc-border)]">
                {reels.map((r, idx) => {
                  const active = idx === activeIdx;
                  const meta = metaFor(r.type);
                  return (
                    <button
                      key={`q-${r.id}`}
                      type="button"
                      onClick={() => jumpTo(idx)}
                      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 60px' }}
                      className={`w-full text-left px-3 py-2.5 flex items-center gap-2.5 cursor-pointer transition-colors ${
                        active ? 'bg-[var(--gc-raised)]' : 'hover:bg-[var(--gc-sunken)]'
                      }`}
                    >
                      <div className="relative w-14 h-10 rounded-[7px] overflow-hidden bg-black shrink-0 grid place-items-center">
                        {r.ytVideoId ? (
                          <img
                            src={`https://i.ytimg.com/vi/${r.ytVideoId}/mqdefault.jpg`}
                            alt=""
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Icon name="play" size={15} className="text-white/60" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[12.5px] font-semibold text-[var(--gc-text)] truncate">{r.label}</p>
                        <p className="text-[11px] text-[var(--gc-text-3)] truncate mt-0.5">
                          <span className="font-semibold" style={{ color: meta.color === '#fde68a' ? 'var(--gc-ochre-ink)' : meta.color === '#fecaca' ? 'var(--gc-live-ink)' : 'var(--gc-green-ink)' }}>
                            {meta.label}
                          </span>
                          {' · '}
                          <span className="tabular-nums">{r.durationSec}s</span>
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>
          </div>
        )}
      </main>
      {drawerState && (
        <ReelEngagementDrawer
          reelId={drawerState.reelId}
          reelLabel={drawerState.label}
          mode={drawerState.mode}
          onClose={() => setDrawerState(null)}
        />
      )}
    </AppShell>
  );
}
