'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { Icon } from '@/components/Icon';
import { EmptyState, PitchLoader } from '@/components/Ui';
import { apiFetch } from '@/lib/api';
import { openWhatsAppShare, shareHighlightNative } from '@/lib/shareClip';
import { buildClipEmbedUrl, formatTime, isTimeInClipWindow } from '@/lib/highlightClip';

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
  const [clipElapsed, setClipElapsed] = useState(0);
  const [clipBlockedId, setClipBlockedId] = useState<string | null>(null);
  const [clipReloadNonce, setClipReloadNonce] = useState(0);
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const [heartBurstId, setHeartBurstId] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  const feedRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const activeIframeRef = useRef<HTMLIFrameElement | null>(null);
  const mutedRef = useRef(muted);
  const lastTapRef = useRef<{ id: string; at: number } | null>(null);
  const burstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSeekAtRef = useRef<number>(0);
  const seekRetriesRef = useRef<number>(0);
  const confirmedReadyIdRef = useRef<string | null>(null);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const loadReels = useCallback((nextCity: string, nextType: string) => {
    setLoading(true);
    setError(false);
    const params = new URLSearchParams({ limit: '50' });
    if (nextCity && nextCity !== 'all') params.set('city', nextCity);
    if (nextType && nextType !== 'ALL') params.set('type', nextType);
    apiFetch(`/api/growth/reels?${params.toString()}`, { cache: 'no-store' })
      .then((res) => {
        const list = Array.isArray(res?.reels) ? (res.reels as ReelItem[]) : [];
        setReels(list);
        if (Array.isArray(res?.cities)) setCities(res.cities);
        setActiveIdx(0);
        setClipReadyId(null);
        setClipBlockedId(null);
        setClipElapsed(0);
        confirmedReadyIdRef.current = null;
        if (feedRef.current) feedRef.current.scrollTop = 0;
      })
      .catch(() => {
        setError(true);
        setReels([]);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadReels(city, type);
  }, [city, type, loadReels]);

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
  }, []);

  const triggerHeartBurst = useCallback((id: string) => {
    toggleLike(id, true);
    setHeartBurstId(id);
    if (burstTimerRef.current) clearTimeout(burstTimerRef.current);
    burstTimerRef.current = setTimeout(() => {
      setHeartBurstId((cur) => (cur === id ? null : cur));
    }, 650);
  }, [toggleLike]);

  const handleSurfaceTap = useCallback((id: string) => {
    const now = Date.now();
    const prev = lastTapRef.current;
    if (prev && prev.id === id && now - prev.at < 290) {
      lastTapRef.current = null;
      triggerHeartBurst(id);
      return;
    }
    lastTapRef.current = { id, at: now };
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
          if (bestIdx >= 0 && bestRatio >= 0.55) {
            setActiveIdx((cur) => (cur === bestIdx ? cur : bestIdx));
          }
        });
      },
      { root, threshold: [0.35, 0.55, 0.78, 0.95] }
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
        setMuted((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIdx, jumpTo]);

  const current = reels[activeIdx] || null;

  const postYt = useCallback((func: string, args: unknown[] = []) => {
    try {
      activeIframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*'
      );
    } catch {}
  }, []);

  const sendYtHandshake = useCallback(() => {
    const win = activeIframeRef.current?.contentWindow;
    if (!win) return;
    try { win.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); } catch {}
    try { win.postMessage('{"event":"listening"}', '*'); } catch {}
    try { win.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }), '*'); } catch {}
    try { win.postMessage(JSON.stringify({ event: 'command', func: 'getCurrentTime', args: [] }), '*'); } catch {}
  }, []);

  // Mute/unmute live via postMessage — zero iframe reload, zero YouTube controls flash
  useEffect(() => {
    if (!current) return;
    if (muted) {
      postYt('mute', []);
    } else {
      postYt('unMute', []);
      postYt('setVolume', [100]);
    }
  }, [muted, current, postYt]);

  // Strict active clip window controller: cuts live DVR streams to [startSec, endSec] and hides YouTube controls until locked
  useEffect(() => {
    if (!current) return;
    confirmedReadyIdRef.current = null;
    seekRetriesRef.current = 0;
    lastSeekAtRef.current = 0;
    setClipReadyId(null);
    setClipBlockedId(null);
    setClipElapsed(0);

    const safeStart = Math.max(0, Math.floor(current.startSec));
    const safeEnd = Math.max(safeStart + 2, Math.ceil(current.endSec));
    const dur = Math.max(1, safeEnd - safeStart);
    let lastInfoAt = 0;
    let lastState = -1;

    const forceSeekStart = (reason: 'init' | 'loop' | 'clamp') => {
      const now = Date.now();
      if (now - lastSeekAtRef.current < 900) return;
      lastSeekAtRef.current = now;
      if (reason === 'clamp') {
        seekRetriesRef.current += 1;
        if (seekRetriesRef.current >= 5) {
          // Stream appears to be live without DVR support for this historical window — never show raw live feed
          postYt('pauseVideo', []);
          setClipReadyId(null);
          confirmedReadyIdRef.current = null;
          setClipBlockedId(current.id);
          return;
        }
      }
      postYt('seekTo', [safeStart, true]);
      postYt('playVideo', []);
      if (mutedRef.current) postYt('mute', []);
      else {
        postYt('unMute', []);
        postYt('setVolume', [100]);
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
      const info = d.info || (d.event === 'infoDelivery' ? d.info : null);
      if (!info) return;

      if (typeof info.playerState === 'number') {
        lastInfoAt = Date.now();
        lastState = info.playerState;
        if (info.playerState === 0) {
          // Reached end -> loop straight back to clip start (NEVER restart video at 0:00)
          seekRetriesRef.current = 0;
          setClipElapsed(0);
          forceSeekStart('loop');
        } else if (info.playerState === 1) {
          if (mutedRef.current) postYt('mute', []);
          else {
            postYt('unMute', []);
            postYt('setVolume', [100]);
          }
          postYt('getCurrentTime', []);
        }
      }

      const rawTime = info.currentTime;
      if (typeof rawTime === 'number' && Number.isFinite(rawTime) && rawTime >= 0) {
        lastInfoAt = Date.now();
        const inside = isTimeInClipWindow(rawTime, safeStart, safeEnd, 1.5, 0.45);

        if (rawTime >= safeEnd - 0.15 && rawTime <= safeEnd + 1.2) {
          // Clean end-of-clip loop
          seekRetriesRef.current = 0;
          setClipElapsed(0);
          forceSeekStart('loop');
          return;
        }

        if (!inside) {
          // Live stream jumped to live edge OR started at 0:00 — keep masked & clamp back to exact clip start!
          if (confirmedReadyIdRef.current === current.id) {
            confirmedReadyIdRef.current = null;
            setClipReadyId(null);
          }
          forceSeekStart('clamp');
          return;
        }

        // Confirmed inside exact clip window!
        seekRetriesRef.current = 0;
        const rel = Math.max(0, Math.min(dur, rawTime - safeStart));
        setClipElapsed(rel);
        if (lastState === 1 && confirmedReadyIdRef.current !== current.id) {
          confirmedReadyIdRef.current = current.id;
          setClipReadyId(current.id);
          setClipBlockedId(null);
        }
      }
    };

    window.addEventListener('message', onMessage);
    const t1 = window.setTimeout(() => {
      sendYtHandshake();
      forceSeekStart('init');
    }, 350);
    const t2 = window.setTimeout(() => {
      sendYtHandshake();
      if (confirmedReadyIdRef.current !== current.id) forceSeekStart('init');
    }, 1150);

    // Poll player state + currentTime tightly so clip cuts accurately and never leaks live
    const poll = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      postYt('getCurrentTime', []);
      postYt('getPlayerState', []);
      if (Date.now() - lastInfoAt > 4000) {
        sendYtHandshake();
      }
    }, 280);

    // Hard safety cap: if YouTube iframe never confirms being inside [safeStart, safeEnd] within 7.5s, keep poster visible instead of flashing live/controls
    const guardTimer = window.setTimeout(() => {
      if (confirmedReadyIdRef.current !== current.id) {
        setClipBlockedId(current.id);
      }
    }, 7500);

    return () => {
      window.removeEventListener('message', onMessage);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(guardTimer);
      window.clearInterval(poll);
    };
  }, [current, postYt, sendYtHandshake, clipReloadNonce]);

  const embedUrlFor = useMemo(
    () => (r: ReelItem) => {
      const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
      return buildClipEmbedUrl(r.ytVideoId, r.startSec, r.endSec, {
        muted: mutedRef.current,
        autoplay: true,
        controls: false,
        origin,
      });
    },
    []
  );

  const activeFilterCount = (type !== 'ALL' ? 1 : 0) + (city !== 'all' ? 1 : 0);

  return (
    <AppShell>
      {/* Cancel AppShell mobile pt-5 so Reels sit edge-to-edge like Instagram Reels */}
      <main className="-mt-5 lg:mt-0 w-full bg-black lg:bg-[var(--gc-bg)]">
        {loading ? (
          <div className="flex items-center justify-center min-h-[calc(100dvh-74px-env(safe-area-inset-bottom))] lg:min-h-[calc(100dvh-64px)] px-4">
            <PitchLoader text="Loading reels…" sub="Gathering turf highlights" />
          </div>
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
                {/* Floating IG-style top overlay (transparent over video!) */}
                <div className="sticky top-0 inset-x-0 z-30 h-0 overflow-visible pointer-events-none">
                  <div className="flex flex-col gap-2 px-3.5 pt-[max(12px,env(safe-area-inset-top))] pointer-events-auto">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="lg:hidden text-white font-bold text-[19px] tracking-[-0.02em] drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)]">
                          Reels
                        </span>
                        {activeFilterCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-white/18 backdrop-blur-md text-[10.5px] font-semibold text-white">
                            {type !== 'ALL' ? TYPE_FILTERS.find((f) => f.key === type)?.label : ''}
                            {type !== 'ALL' && city !== 'all' ? ' · ' : ''}
                            {city !== 'all' ? city : ''}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setMuted((v) => !v)}
                          aria-label={muted ? 'Unmute clip' : 'Mute clip'}
                          className="w-[38px] h-[38px] rounded-full bg-black/38 backdrop-blur-md text-white grid place-items-center cursor-pointer active:scale-90 transition-transform"
                        >
                          <Icon name={muted ? 'volX' : 'vol'} size={17} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowFilters((v) => !v)}
                          aria-label="Filter reels"
                          aria-expanded={showFilters}
                          className="lg:hidden relative w-[38px] h-[38px] rounded-full bg-black/38 backdrop-blur-md text-white grid place-items-center cursor-pointer active:scale-90 transition-transform"
                        >
                          <Icon name="filter" size={17} />
                          {activeFilterCount > 0 && (
                            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#f59e0b]" />
                          )}
                        </button>
                      </div>
                    </div>

                    {showFilters && (
                      <div className="lg:hidden flex items-center gap-1.5 flex-wrap rounded-[14px] bg-black/68 backdrop-blur-xl p-2 border border-white/15">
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
                  const isActive = idx === activeIdx;
                  const isNear = Math.abs(idx - activeIdx) <= 1;
                  const meta = metaFor(r.type);
                  const thumb = `https://i.ytimg.com/vi/${r.ytVideoId}/hqdefault.jpg`;
                  const isLiked = Boolean(likedIds[r.id]);
                  const showBurst = heartBurstId === r.id;
                  const iframeKey = `${r.id}-${clipReloadNonce}`;
                  const playerReady = isActive && clipReadyId === r.id;
                  const clipBlocked = isActive && clipBlockedId === r.id;
                  const clipPct = isActive ? Math.max(0, Math.min(100, (clipElapsed / Math.max(1, r.durationSec)) * 100)) : 0;

                  return (
                    <section
                      key={r.id}
                      data-idx={idx}
                      ref={(el) => { cardRefs.current[idx] = el; }}
                      className="relative w-full h-full snap-start snap-always overflow-hidden bg-black select-none"
                    >
                      {/* Ambient blurred backdrop fills 9:16 seamlessly without cutting off the 16:9 cricket pitch */}
                      <img
                        src={thumb}
                        alt=""
                        aria-hidden="true"
                        referrerPolicy="no-referrer"
                        loading={isNear ? 'eager' : 'lazy'}
                        className="absolute inset-0 w-full h-full object-cover scale-125 blur-2xl opacity-50 pointer-events-none transform-gpu"
                      />

                      {/* Mount ONLY ONE active YouTube player (pointer-events-none keeps YouTube controls/live badge unreachable) */}
                      {isActive && (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <div className="relative w-full aspect-video max-h-full overflow-hidden bg-black">
                            <iframe
                              key={iframeKey}
                              ref={activeIframeRef}
                              src={embedUrlFor(r)}
                              title={r.label}
                              allow="autoplay; encrypted-media; picture-in-picture"
                              onLoad={sendYtHandshake}
                              className={`w-full h-full border-0 pointer-events-none transition-opacity duration-200 ${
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
                            <img
                              src={thumb}
                              alt={r.label}
                              referrerPolicy="no-referrer"
                              loading={isNear ? 'eager' : 'lazy'}
                              className="absolute inset-0 w-full h-full object-cover"
                            />
                            {isActive && (
                              <div className="absolute inset-0 bg-black/35 flex flex-col items-center justify-center gap-2 px-4 text-center">
                                {clipBlocked ? (
                                  <>
                                    <span className="px-3 py-1 rounded-full bg-black/75 border border-white/20 text-[11px] font-semibold text-white">
                                      Stream still live — clip unlocks when broadcast ends
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setClipBlockedId(null);
                                        setClipReloadNonce((n) => n + 1);
                                      }}
                                      className="pointer-events-auto min-h-[30px] px-3 rounded-full bg-white text-black text-[11px] font-bold cursor-pointer active:scale-95 transition-transform"
                                    >
                                      Retry Clip
                                    </button>
                                  </>
                                ) : (
                                  <span className="w-7 h-7 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Double-tap anywhere to burst IG heart */}
                      <button
                        type="button"
                        aria-label="Double tap to like reel"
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
                              className="inline-flex items-center gap-1.5 min-h-[30px] px-2.5 rounded-full bg-white/16 hover:bg-white/25 backdrop-blur-md text-white text-[11.5px] font-semibold transition-colors whitespace-nowrap"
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
                            <span className="w-[34px] h-[34px] rounded-[8px] border-2 border-white/85 overflow-hidden bg-black/70 shadow-lg">
                              <img
                                src={thumb}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </span>
                            <span className="text-[10.5px] font-semibold text-white/85 tabular-nums drop-shadow">
                              {idx + 1}/{reels.length}
                            </span>
                          </Link>
                        </div>
                      </div>

                      {/* Thin IG-style bottom clip duration rail */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] z-20 bg-white/18"
                      >
                        {isActive && (
                          <div
                            className="h-full bg-white/95 transition-[width] duration-200 ease-linear"
                            style={{ width: `${clipPct}%` }}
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
                      className={`w-full text-left px-3 py-2.5 flex items-center gap-2.5 cursor-pointer transition-colors ${
                        active ? 'bg-[var(--gc-raised)]' : 'hover:bg-[var(--gc-sunken)]'
                      }`}
                    >
                      <div className="relative w-14 h-10 rounded-[7px] overflow-hidden bg-black shrink-0">
                        <img
                          src={`https://i.ytimg.com/vi/${r.ytVideoId}/mqdefault.jpg`}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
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
    </AppShell>
  );
}
