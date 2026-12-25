'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Highlight,
  getHighlightWindow,
  formatTime,
  formatClipRange,
  ensureYouTubeIframeApi,
  buildClipDownloadUrl,
  buildClipEmbedUrl,
  getYtThumbUrl,
} from '@/lib/highlightClip';
import { useAuthStore } from '@/store/authStore';
import { openWhatsAppShare, shareHighlightNative } from '@/lib/shareClip';

const TYPE_CFG: Record<
  string,
  { bg: string; text: string; solid: string; border: string; label: string; badgeBg: string; badgeText: string }
> = {
  '6': {
    bg: 'var(--gc-ochre-tint)',
    text: 'var(--gc-ochre-ink)',
    solid: 'var(--gc-ochre)',
    border: 'var(--gc-ochre)',
    label: 'Six',
    badgeBg: '#f59e0b',
    badgeText: '#0d111f',
  },
  '4': {
    bg: 'var(--gc-green-tint)',
    text: 'var(--gc-green-ink)',
    solid: 'var(--gc-green)',
    border: 'var(--gc-green)',
    label: 'Four',
    badgeBg: '#10b981',
    badgeText: '#062018',
  },
  'W': {
    bg: 'var(--gc-live-tint)',
    text: 'var(--gc-live-ink)',
    solid: 'var(--gc-live)',
    border: 'var(--gc-live)',
    label: 'Wicket',
    badgeBg: '#ef4444',
    badgeText: '#ffffff',
  },
  'NB': {
    bg: 'var(--gc-maroon-tint)',
    text: 'var(--gc-maroon-ink)',
    solid: 'var(--gc-maroon)',
    border: 'var(--gc-maroon)',
    label: 'No-ball',
    badgeBg: '#6366f1',
    badgeText: '#ffffff',
  },
  'WD': {
    bg: 'var(--gc-sunken)',
    text: 'var(--gc-text-2)',
    solid: 'var(--gc-border-strong)',
    border: 'var(--gc-border-strong)',
    label: 'Wide',
    badgeBg: '#475569',
    badgeText: '#ffffff',
  },
};

function getCfg(type: string) {
  return TYPE_CFG[type] || TYPE_CFG['4'];
}

// ── Redesigned Highlight Review Player Modal ─────────────────────────────
export function ClipPlayerModal({
  clips,
  initialIndex,
  onClose,
}: {
  clips: Highlight[];
  initialIndex: number;
  onClose: () => void;
}) {
  const [idx, setIdx] = useState(initialIndex);
  const [downloading, setDownloading] = useState(false);
  const [ended, setEnded] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [useIframeFallback, setUseIframeFallback] = useState(false);
  const [iframeReloadKey, setIframeReloadKey] = useState(0);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [clipNotice, setClipNotice] = useState('');
  const [clipReady, setClipReady] = useState(false);
  const [clipBlocked, setClipBlocked] = useState(false);

  const playerRef = useRef<any>(null);
  const awaitingSeekRef = useRef(true);
  const seekRetriesRef = useRef(0);
  const loadStartedAtRef = useRef(0);
  const containerIdRef = useRef(`gc-clip-player-${Math.random().toString(36).slice(2, 8)}`);
  const h = clips[idx];
  const cfg = getCfg(h.type);
  const win = getHighlightWindow(h);
  const winRef = useRef(win);
  winRef.current = win;

  const hasPrev = idx > 0;
  const hasNext = idx < clips.length - 1;

  // Initialize / switch YouTube IFrame API player with STRICT [startSec, endSec] bounds
  useEffect(() => {
    let cancelled = false;
    let pollId: number | null = null;

    setEnded(false);
    setPlaying(false);
    setElapsed(0);
    setClipReady(false);
    setClipBlocked(false);
    setUseIframeFallback(false);
    setPlayerError(null);
    awaitingSeekRef.current = true;
    seekRetriesRef.current = 0;
    loadStartedAtRef.current = Date.now();

    const startWatching = (player: any) => {
      if (pollId) window.clearInterval(pollId);
      pollId = window.setInterval(() => {
        if (!player?.getCurrentTime) return;
        const t = Number(player.getCurrentTime()) || 0;
        const curWin = winRef.current;

        if (awaitingSeekRef.current) {
          const nearStart = t >= Math.max(0, curWin.startSec - 1.5) && t < curWin.endSec - 0.4;
          const elapsedLoad = Date.now() - loadStartedAtRef.current;
          if (nearStart) {
            awaitingSeekRef.current = false;
            seekRetriesRef.current = 0;
            setClipBlocked(false);
            setClipReady(true);
          } else if (elapsedLoad > 1600) {
            if (seekRetriesRef.current < 4) {
              seekRetriesRef.current += 1;
              loadStartedAtRef.current = Date.now();
              try {
                player.seekTo(curWin.startSec, true);
                player.playVideo();
              } catch {}
            } else {
              try { player.pauseVideo(); } catch {}
              setPlaying(false);
              setClipReady(false);
              setClipBlocked(true);
            }
            return;
          } else {
            return;
          }
        }

        if (t < Math.max(0, curWin.startSec - 1.5) || t > curWin.endSec + 1) {
          awaitingSeekRef.current = true;
          setClipReady(false);
          if (seekRetriesRef.current < 4) {
            seekRetriesRef.current += 1;
            loadStartedAtRef.current = Date.now();
            try { player.seekTo(curWin.startSec, true); } catch {}
          } else {
            try { player.pauseVideo(); } catch {}
            setPlaying(false);
            setClipBlocked(true);
          }
          return;
        }

        const rel = Math.max(0, Math.min(curWin.durationSec, t - curWin.startSec));
        if (t >= curWin.startSec - 0.5) setElapsed(rel);

        if (t >= curWin.endSec - 0.15) {
          try { player.pauseVideo(); } catch {}
          setPlaying(false);
          setEnded(true);
          setElapsed(curWin.durationSec);
        }
      }, 150);
    };

    ensureYouTubeIframeApi().then((ok) => {
      if (cancelled) return;
      if (!ok || !(window as any).YT?.Player) {
        setUseIframeFallback(true);
        return;
      }

      if (playerRef.current?.loadVideoById) {
        try {
          playerRef.current.loadVideoById({
            videoId: h.ytVideoId,
            startSeconds: win.startSec,
            endSeconds: win.endSec,
          });
          startWatching(playerRef.current);
          return;
        } catch {}
      }

      try {
        playerRef.current = new (window as any).YT.Player(containerIdRef.current, {
          videoId: h.ytVideoId,
          playerVars: {
            autoplay: 1,
            start: win.startSec,
            end: win.endSec,
            controls: 0,
            disablekb: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            iv_load_policy: 3,
            fs: 0,
          },
          events: {
            onReady: (e: any) => {
              if (cancelled) return;
              try {
                e.target.seekTo(win.startSec, true);
                e.target.playVideo();
              } catch {}
              startWatching(e.target);
            },
            onError: () => {
              if (cancelled) return;
              setPlayerError('YouTube did not allow embedded playback for this clip.');
              setUseIframeFallback(true);
            },
            onStateChange: (e: any) => {
              if (cancelled) return;
              const YTState = (window as any).YT?.PlayerState;
              if (!YTState) return;
              if (e.data === YTState.PLAYING) {
                const t = Number(e.target.getCurrentTime?.()) || 0;
                if (awaitingSeekRef.current) {
                  if (t >= Math.max(0, winRef.current.startSec - 1.5) && t < winRef.current.endSec - 0.4) {
                    awaitingSeekRef.current = false;
                    seekRetriesRef.current = 0;
                    setClipBlocked(false);
                    setClipReady(true);
                  } else {
                    try { e.target.seekTo(winRef.current.startSec, true); } catch {}
                    return;
                  }
                }
                if (t >= winRef.current.endSec - 0.2) {
                  try { e.target.pauseVideo(); } catch {}
                  setPlaying(false);
                  setEnded(true);
                } else {
                  setEnded(false);
                  setPlaying(true);
                }
              } else if (e.data === YTState.PAUSED) {
                setPlaying(false);
              } else if (e.data === YTState.ENDED) {
                if (awaitingSeekRef.current && Date.now() - loadStartedAtRef.current < 1500) {
                  return;
                }
                setPlaying(false);
                setEnded(true);
                setElapsed(winRef.current.durationSec);
              }
            },
          },
        });
      } catch {
        setUseIframeFallback(true);
      }
    });

    return () => {
      cancelled = true;
      if (pollId) window.clearInterval(pollId);
    };
  }, [h.id, h.ytVideoId, win.startSec, win.endSec]);

  useEffect(() => {
    return () => {
      try { playerRef.current?.destroy?.(); } catch {}
      playerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && hasNext) setIdx((i) => i + 1);
      if (e.key === 'ArrowLeft' && hasPrev) setIdx((i) => i - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, hasNext, hasPrev]);

  const replayClip = () => {
    setEnded(false);
    setElapsed(0);
    setClipReady(false);
    setClipBlocked(false);
    awaitingSeekRef.current = true;
    seekRetriesRef.current = 0;
    loadStartedAtRef.current = Date.now();
    if (!useIframeFallback && playerRef.current?.seekTo) {
      playerRef.current.seekTo(win.startSec, true);
      playerRef.current.playVideo();
    } else if (useIframeFallback) {
      setIframeReloadKey((k) => k + 1);
    }
  };

  const togglePlay = () => {
    if (!playerRef.current || useIframeFallback) return;
    if (ended) {
      replayClip();
      return;
    }
    if (playing) playerRef.current.pauseVideo();
    else playerRef.current.playVideo();
  };

  const handleScrub = (nextSec: number) => {
    if (useIframeFallback || !playerRef.current?.seekTo || win.durationSec <= 0) return;
    const clamped = Math.max(0, Math.min(win.durationSec - 0.15, nextSec));
    awaitingSeekRef.current = false;
    setEnded(false);
    setElapsed(clamped);
    playerRef.current.seekTo(win.startSec + clamped, true);
    playerRef.current.playVideo();
  };

  async function downloadClip() {
    if (downloading) return;
    setDownloading(true);
    const API = process.env.NEXT_PUBLIC_API_URL || '';
    const fallbackWatch = `https://www.youtube.com/watch?v=${h.ytVideoId}&t=${win.startSec}s`;
    try {
      const token = useAuthStore.getState().token;
      const res = await fetch(`${API}/api/reel/compile`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          clips: [
            {
              ytVideoId: h.ytVideoId,
              ytSeconds: h.ytSeconds,
              startSec: win.startSec,
              endSec: win.endSec,
              label: h.label,
              type: h.type,
            },
          ],
          matchTitle: h.label,
          clipDuration: win.durationSec,
        }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      const targetUrl = buildClipDownloadUrl(API, data.streamUrl || data.url, data.watchUrl || fallbackWatch);
      if (data.fallback) {
        try {
          await navigator.clipboard.writeText(data.watchUrl || fallbackWatch);
        } catch {}
        setClipNotice(`Clip link copied (${formatClipRange(win.startSec, win.endSec)})`);
        window.setTimeout(() => setClipNotice(''), 3500);
        return;
      }
      const a = document.createElement('a');
      a.href = targetUrl;
      a.download = `${h.label.replace(/[^a-z0-9]/gi, '_')}_${win.startSec}-${win.endSec}s.mp4`;
      a.rel = 'noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      try {
        await navigator.clipboard.writeText(fallbackWatch);
      } catch {}
      setClipNotice(`Clip link copied (${formatClipRange(win.startSec, win.endSec)})`);
      window.setTimeout(() => setClipNotice(''), 3500);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-2.5 sm:p-6 bg-black/88 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-[#0b0e15] border border-white/12 rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[94dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Clean Broadcast Review Top Bar */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs text-white/60">
              <span className="font-bold" style={{ color: cfg.badgeBg }}>
                {cfg.label}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Moment {idx + 1} of {clips.length}
              </span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span className="hidden sm:inline tabular-nums">
                {formatClipRange(win.startSec, win.endSec)}
              </span>
            </div>
            <h3 className="text-white text-sm sm:text-base font-bold truncate mt-0.5">
              {h.label}
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close highlight review"
            className="w-10 h-10 rounded-xl bg-white/8 hover:bg-white/16 border border-white/12 flex items-center justify-center text-white transition-colors shrink-0 cursor-pointer"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* 16:9 Locked Clip Stage */}
        <div className="relative w-full bg-black" style={{ aspectRatio: '16/9' }}>
          {useIframeFallback ? (
            playerError ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-black/95">
                <p className="text-white/80 text-sm max-w-xs">{playerError}</p>
                <a
                  href={`https://www.youtube.com/watch?v=${h.ytVideoId}&t=${win.startSec}s`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] inline-flex items-center px-4 rounded-xl text-xs font-bold text-[#0d111f]"
                  style={{ background: cfg.badgeBg }}
                >
                  Open Moment ({formatTime(win.startSec)})
                </a>
              </div>
            ) : (
              <iframe
                key={`${h.id}-${win.startSec}-${win.endSec}-${iframeReloadKey}`}
                src={buildClipEmbedUrl(h.ytVideoId, win.startSec, win.endSec, {
                  controls: false,
                  autoplay: true,
                  origin: typeof window !== 'undefined' ? window.location.origin : undefined,
                })}
                className="absolute inset-0 w-full h-full border-0 pointer-events-none"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              />
            )
          ) : (
            <div className="absolute inset-0 w-full h-full">
              <div className={`w-full h-full pointer-events-none transition-opacity duration-200 ${clipReady && !clipBlocked ? 'opacity-100' : 'opacity-0'}`}>
                <div id={containerIdRef.current} className="w-full h-full" />
              </div>

              {(!clipReady || clipBlocked) && !ended && (
                <div className="absolute inset-0 z-[15] bg-black flex items-center justify-center">
                  <img
                    src={getYtThumbUrl(h.ytVideoId)}
                    alt={h.label}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-75"
                  />
                  <div className="relative z-10 flex flex-col items-center gap-2.5 px-5 py-4 rounded-xl bg-black/78 border border-white/15 text-center max-w-xs">
                    {clipBlocked ? (
                      <>
                        <p className="text-white text-xs font-semibold leading-snug">
                          Stream still live — clip unlocks when broadcast ends
                        </p>
                        <button
                          type="button"
                          onClick={replayClip}
                          className="min-h-[38px] px-4 rounded-xl bg-white text-[#0d111f] text-xs font-bold cursor-pointer"
                        >
                          Retry Clip
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="w-6 h-6 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                        <span className="text-white/85 text-xs font-medium tabular-nums">
                          Locking clip {formatClipRange(win.startSec, win.endSec)}…
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )}

              {!ended && clipReady && !clipBlocked && (
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={playing ? 'Pause clip' : 'Play clip'}
                  className="absolute inset-0 z-10 w-full h-full cursor-pointer bg-transparent"
                />
              )}
            </div>
          )}

          {clipNotice && (
            <div className="absolute bottom-3 inset-x-3 z-20 px-3 py-2 rounded-xl bg-emerald-600/95 text-white text-xs font-semibold text-center shadow-lg">
              {clipNotice}
            </div>
          )}

          {ended && (
            <div className="absolute inset-0 z-20 bg-black/82 flex flex-col items-center justify-center gap-4 p-5 text-center">
              <p className="text-xs font-semibold text-white/70 tabular-nums">
                Clip complete · {formatTime(win.durationSec)}
              </p>
              <p className="text-white font-bold text-xl leading-tight max-w-md">{h.label}</p>
              <div className="flex items-center gap-2.5 flex-wrap justify-center">
                <button
                  type="button"
                  onClick={replayClip}
                  className="min-h-[42px] px-5 rounded-xl text-xs font-bold text-[#0d111f] cursor-pointer active:scale-95 transition-transform"
                  style={{ background: cfg.badgeBg }}
                >
                  Replay Clip
                </button>
                {hasNext && (
                  <button
                    type="button"
                    onClick={() => setIdx((i) => i + 1)}
                    className="min-h-[42px] px-5 rounded-xl text-xs font-bold bg-white/14 hover:bg-white/22 text-white border border-white/18 cursor-pointer transition-colors"
                  >
                    Next Moment
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Interactive Scoped Review Scrubber */}
        {!useIframeFallback && (
          <div className="px-4 pt-3 pb-2 bg-[#0d111a] flex flex-col gap-1.5 border-b border-white/10">
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-white/70 tabular-nums shrink-0 w-9">
                {formatTime(elapsed)}
              </span>
              <input
                type="range"
                min={0}
                max={win.durationSec}
                step={0.1}
                value={Math.min(win.durationSec, elapsed)}
                onChange={(e) => handleScrub(Number(e.target.value))}
                aria-label="Scrub highlight moment"
                className="flex-1 h-1.5 cursor-pointer"
                style={{ accentColor: cfg.badgeBg }}
              />
              <span className="text-xs font-medium text-white/70 tabular-nums shrink-0 w-9 text-right">
                {formatTime(win.durationSec)}
              </span>
            </div>
          </div>
        )}

        {/* Thumb-Friendly Controls & Share Dock */}
        <div className="px-4 py-3 flex items-center justify-between gap-3 flex-wrap bg-[#0b0e15]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => hasPrev && setIdx((i) => i - 1)}
              disabled={!hasPrev}
              className="min-h-[42px] px-3 rounded-xl bg-white/8 hover:bg-white/16 border border-white/12 text-white text-xs font-semibold disabled:opacity-30 transition-colors cursor-pointer"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={togglePlay}
              disabled={useIframeFallback}
              className="min-h-[42px] px-4 rounded-xl text-xs font-bold text-[#0d111f] disabled:opacity-40 transition-opacity cursor-pointer"
              style={{ background: cfg.badgeBg }}
            >
              {ended ? 'Replay' : playing ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              onClick={() => hasNext && setIdx((i) => i + 1)}
              disabled={!hasNext}
              className="min-h-[42px] px-3 rounded-xl bg-white/8 hover:bg-white/16 border border-white/12 text-white text-xs font-semibold disabled:opacity-30 transition-colors cursor-pointer"
            >
              Next
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => openWhatsAppShare({
                label: h.label,
                batter: h.batter,
                type: h.type,
                ytVideoId: h.ytVideoId,
                startSec: win.startSec,
                endSec: win.endSec,
              })}
              className="min-h-[42px] px-3.5 rounded-xl text-xs font-semibold bg-[#25D366]/18 hover:bg-[#25D366]/28 text-[#86efac] border border-[#25D366]/40 transition-colors cursor-pointer"
            >
              WhatsApp
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await shareHighlightNative({
                  label: h.label,
                  batter: h.batter,
                  type: h.type,
                  ytVideoId: h.ytVideoId,
                  startSec: win.startSec,
                  endSec: win.endSec,
                });
                if (res === 'copied') {
                  setClipNotice('Share caption & link copied!');
                  window.setTimeout(() => setClipNotice(''), 3000);
                }
              }}
              className="min-h-[42px] px-3.5 rounded-xl text-xs font-semibold bg-white/8 hover:bg-white/16 text-white border border-white/14 transition-colors cursor-pointer"
            >
              Share
            </button>
            <button
              type="button"
              onClick={downloadClip}
              disabled={downloading}
              className="min-h-[42px] px-3.5 rounded-xl text-xs font-semibold bg-white/12 hover:bg-white/20 text-white border border-white/18 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {downloading ? 'Saving…' : 'Save Clip'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Redesigned 16:9 Broadcast Moment Card ────────────────────────────────
function HighlightCard({
  h,
  orderNumber,
  onPlay,
}: {
  h: Highlight;
  orderNumber: number;
  onPlay: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const cfg = getCfg(h.type);
  const win = getHighlightWindow(h);
  const playable = Boolean(h.ytVideoId);
  const clockLabel = h.created_at
    ? new Date(h.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : formatTime(h.ytSeconds);

  return (
    <button
      type="button"
      disabled={!playable}
      onClick={onPlay}
      aria-label={`${h.label}${h.batter ? ` by ${h.batter}` : ''}`}
      className={`group flex flex-col gap-2.5 text-left w-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-ochre)] ${
        playable ? 'cursor-pointer' : 'cursor-default opacity-75'
      }`}
    >
      {/* 16:9 Thumbnail Frame */}
      <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-[#0c1017] border border-[var(--gc-border)] group-hover:border-[var(--gc-border-strong)] transition-colors">
        {playable && !imgFailed ? (
          <img
            src={getYtThumbUrl(h.ytVideoId, 'hqdefault')}
            alt={h.label}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div
            className="w-full h-full flex items-center justify-center"
            style={{ background: 'linear-gradient(135deg, #161b26 0%, #0b0e14 100%)' }}
          >
            <span
              className="text-3xl font-extrabold text-white/30"
              style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}
            >
              {cfg.label.toUpperCase()}
            </span>
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/78 via-black/15 to-transparent" />

        {/* Centered Play Affordance */}
        {playable && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-85 group-hover:opacity-100 transition-opacity">
            <span className="w-11 h-11 rounded-full bg-black/65 border border-white/25 text-white flex items-center justify-center backdrop-blur-sm transition-transform duration-200 group-hover:scale-105">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" className="ml-0.5">
                <polygon points="5 3 19 12 5 21 5 3" />
              </svg>
            </span>
          </div>
        )}

        {/* Crisp bottom metadata strip */}
        <div className="pointer-events-none absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2">
          <span
            className="px-2 py-0.5 rounded-[5px] text-[11px] font-extrabold tracking-[0.04em] uppercase"
            style={{ background: cfg.badgeBg, color: cfg.badgeText }}
          >
            {cfg.label}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-black/75 text-[11px] font-semibold text-white tabular-nums">
            {formatTime(win.durationSec)}
          </span>
        </div>
      </div>

      {/* Unboxed Editorial Caption */}
      <div className="flex flex-col gap-0.5 px-0.5 min-w-0">
        <p className="text-sm font-bold text-[var(--gc-text)] truncate group-hover:text-[var(--gc-ochre-ink)] transition-colors">
          {h.label}
        </p>
        <div className="flex items-center gap-1.5 text-xs text-[var(--gc-text-3)] min-w-0">
          <span className="tabular-nums shrink-0">#{orderNumber}</span>
          {h.batter && (
            <>
              <span aria-hidden="true">·</span>
              <span className="truncate">{h.batter}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="tabular-nums shrink-0">{clockLabel}</span>
        </div>
      </div>
    </button>
  );
}

// ── Main Highlights Feed ─────────────────────────────────────────────────
interface Props {
  highlights: Highlight[];
  foursCount: number;
  sixesCount: number;
  wicketsCount: number;
}

export default function HighlightsFeed({ highlights, foursCount, sixesCount, wicketsCount }: Props) {
  const [filter, setFilter] = useState<'all' | '6' | '4' | 'W'>('all');
  const [sortOrder, setSortOrder] = useState<'match' | 'latest'>('match');
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const filtered = filter === 'all' ? highlights : highlights.filter((h) => h.type === filter);
  const displayList = sortOrder === 'latest' ? filtered.slice().reverse() : filtered;
  const playableQueue = displayList.filter((h) => Boolean(h.ytVideoId));

  const FILTERS = [
    { key: 'all' as const, label: 'All Moments', count: highlights.length },
    { key: '6' as const, label: 'Sixes', count: sixesCount },
    { key: '4' as const, label: 'Fours', count: foursCount },
    { key: 'W' as const, label: 'Wickets', count: wicketsCount },
  ];

  return (
    <>
      {activeIndex !== null && playableQueue[activeIndex] && (
        <ClipPlayerModal
          clips={playableQueue}
          initialIndex={activeIndex}
          onClose={() => setActiveIndex(null)}
        />
      )}

      <section className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-baseline gap-2.5">
            <h2
              className="text-2xl leading-none tracking-[0.02em] text-[var(--gc-text)]"
              style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
            >
              Key Moments
            </h2>
            <span className="text-xs font-medium text-[var(--gc-text-3)] tabular-nums">
              {filtered.length} clip{filtered.length === 1 ? '' : 's'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSortOrder((o) => (o === 'match' ? 'latest' : 'match'))}
            className="min-h-[38px] px-3 rounded-lg text-xs font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] bg-[var(--gc-surface)] border border-[var(--gc-border)] transition-colors whitespace-nowrap cursor-pointer"
          >
            {sortOrder === 'match' ? 'Order: Match Flow' : 'Order: Latest First'}
          </button>
        </div>

        {/* Interactive Filter Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--gc-sunken)] border border-[var(--gc-border)] overflow-x-auto no-scrollbar w-fit max-w-full">
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => {
                  setFilter(f.key);
                  setActiveIndex(null);
                }}
                className={`min-h-[36px] shrink-0 px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? 'bg-[var(--gc-surface)] text-[var(--gc-text)] shadow-sm border border-[var(--gc-border)]'
                    : 'text-[var(--gc-text-3)] hover:text-[var(--gc-text)] border border-transparent'
                }`}
              >
                <span>{f.label}</span>
                <span className="tabular-nums opacity-70">{f.count}</span>
              </button>
            );
          })}
        </div>

        {displayList.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-center rounded-2xl border border-dashed border-[var(--gc-border-strong)] bg-[var(--gc-surface)]">
            <p className="text-sm font-medium text-[var(--gc-text-2)]">
              {highlights.length === 0
                ? 'No YouTube highlight clips were recorded for this match yet.'
                : 'No highlight clips match this filter.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-6">
            {displayList.map((h, i) => {
              const orderNumber = sortOrder === 'match' ? i + 1 : displayList.length - i;
              const qIdx = h.ytVideoId ? playableQueue.findIndex((p) => p.id === h.id) : -1;
              return (
                <HighlightCard
                  key={h.id}
                  h={h}
                  orderNumber={orderNumber}
                  onPlay={() => {
                    if (qIdx >= 0) setActiveIndex(qIdx);
                  }}
                />
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
