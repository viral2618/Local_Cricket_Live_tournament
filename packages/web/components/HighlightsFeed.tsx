'use client';
import { useEffect, useRef, useState } from 'react';
import {
  Highlight,
  getHighlightWindow,
  formatTime,
  formatClipRange,
  getYtThumbUrl,
  ensureYouTubeIframeApi,
  buildClipDownloadUrl,
} from '@/lib/highlightClip';
import { useAuthStore } from '@/store/authStore';
import { openWhatsAppShare, shareHighlightNative } from '@/lib/shareClip';

/* Broadcast bug palette aligned with GullyCast tokens */
const TYPE_CFG: Record<
  string,
  { bg: string; text: string; solid: string; border: string; label: string; short: string }
> = {
  '6': {
    bg: 'var(--gc-ochre-tint)',
    text: 'var(--gc-ochre-ink)',
    solid: 'var(--gc-ochre)',
    border: 'var(--gc-ochre)',
    label: 'SIX',
    short: '6',
  },
  '4': {
    bg: 'var(--gc-green-tint)',
    text: 'var(--gc-green-ink)',
    solid: 'var(--gc-green)',
    border: 'var(--gc-green)',
    label: 'FOUR',
    short: '4',
  },
  'W': {
    bg: 'var(--gc-live-tint)',
    text: 'var(--gc-live-ink)',
    solid: 'var(--gc-live)',
    border: 'var(--gc-live)',
    label: 'WICKET',
    short: 'W',
  },
  'NB': {
    bg: 'var(--gc-maroon-tint)',
    text: 'var(--gc-maroon-ink)',
    solid: 'var(--gc-maroon)',
    border: 'var(--gc-maroon)',
    label: 'NO-BALL',
    short: 'NB',
  },
  'WD': {
    bg: 'var(--gc-sunken)',
    text: 'var(--gc-text-2)',
    solid: 'var(--gc-border-strong)',
    border: 'var(--gc-border-strong)',
    label: 'WIDE',
    short: 'WD',
  },
};

function getCfg(type: string) {
  return TYPE_CFG[type] || TYPE_CFG['4'];
}

// ── Single Clipped Moment Player Modal ─────────────────────────────────
function ClipPlayerModal({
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

  const playerRef = useRef<any>(null);
  const awaitingSeekRef = useRef(true);
  const loadStartedAtRef = useRef(0);
  const containerIdRef = useRef(`gc-clip-player-${Math.random().toString(36).slice(2, 8)}`);
  const h = clips[idx];
  const cfg = getCfg(h.type);
  const win = getHighlightWindow(h);
  const winRef = useRef(win);
  winRef.current = win;

  const hasPrev = idx > 0;
  const hasNext = idx < clips.length - 1;

  // Initialize / switch YouTube IFrame API player with STRICT startSec -> endSec bounds
  useEffect(() => {
    let cancelled = false;
    let pollId: number | null = null;

    setEnded(false);
    setPlaying(false);
    setElapsed(0);
    setUseIframeFallback(false);
    setPlayerError(null);
    awaitingSeekRef.current = true;
    loadStartedAtRef.current = Date.now();

    const startWatching = (player: any) => {
      if (pollId) window.clearInterval(pollId);
      pollId = window.setInterval(() => {
        if (!player?.getCurrentTime) return;
        const t = Number(player.getCurrentTime()) || 0;
        const curWin = winRef.current;

        // Ignore stale timestamp from the previous clip until YouTube finishes seeking
        if (awaitingSeekRef.current) {
          const nearStart = t >= curWin.startSec - 1 && t < curWin.endSec - 0.5;
          const timedOut = Date.now() - loadStartedAtRef.current > 2800;
          if (nearStart) {
            awaitingSeekRef.current = false;
          } else if (!timedOut) {
            return;
          } else {
            awaitingSeekRef.current = false;
            // Force one clean seek if player stayed out of bounds
            if (t < curWin.startSec - 1 || t >= curWin.endSec - 0.2) {
              try {
                player.seekTo(curWin.startSec, true);
              } catch {}
              return;
            }
          }
        }

        const rel = Math.max(0, Math.min(curWin.durationSec, t - curWin.startSec));
        if (t >= curWin.startSec - 0.5) {
          setElapsed(rel);
        }
        // Hard cutoff: never allow playback to continue into the full video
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
                  if (t >= winRef.current.startSec - 1 && t < winRef.current.endSec - 0.5) {
                    awaitingSeekRef.current = false;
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

  // Keyboard shortcuts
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
    awaitingSeekRef.current = true;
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

  const handleSeekBarClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (useIframeFallback || !playerRef.current?.seekTo || win.durationSec <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetSec = win.startSec + pct * win.durationSec;
    awaitingSeekRef.current = false;
    setEnded(false);
    setElapsed(pct * win.durationSec);
    playerRef.current.seekTo(targetSec, true);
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
        setClipNotice(`Exact clip link copied (${formatClipRange(win.startSec, win.endSec)})`);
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

  const pct = Math.max(0, Math.min(100, (elapsed / Math.max(1, win.durationSec)) * 100));

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[var(--gc-surface)] border border-[var(--gc-border-strong)] rounded-2xl overflow-hidden shadow-2xl flex flex-col opacity-0 animate-float-up"
        style={{ animationFillMode: 'forwards' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--gc-border)] bg-[var(--gc-raised)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="px-2 py-0.5 rounded-[4px] text-[10px] tracking-[0.1em] flex-shrink-0 border"
              style={{
                background: cfg.bg,
                color: cfg.text,
                borderColor: cfg.border,
                fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
                fontWeight: 700,
              }}
            >
              {cfg.label}
            </span>
            <span className="text-[var(--gc-text)] text-sm font-semibold truncate">{h.label}</span>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <span className="text-[var(--gc-text-3)] text-xs tabular-nums hidden sm:inline">
              {idx + 1} / {clips.length}
            </span>
            <button
              onClick={onClose}
              aria-label="Close clip player"
              className="w-8 h-8 rounded-lg bg-[var(--gc-sunken)] hover:bg-[var(--gc-border)] border border-[var(--gc-border)] flex items-center justify-center text-[var(--gc-text)] transition-colors"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {/* 16:9 Clipped Video Stage */}
        <div className="relative w-full bg-black" style={{ aspectRatio: '16/9' }}>
          {useIframeFallback ? (
            playerError ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-black/90">
                <p className="text-white/80 text-sm max-w-xs">{playerError}</p>
                <a
                  href={`https://www.youtube.com/watch?v=${h.ytVideoId}&t=${win.startSec}s`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-lg text-xs font-bold text-black"
                  style={{ background: cfg.solid }}
                >
                  Open Moment on YouTube ({formatTime(win.startSec)})
                </a>
              </div>
            ) : (
              <iframe
                key={`${h.id}-${win.startSec}-${win.endSec}-${iframeReloadKey}`}
                src={`https://www.youtube.com/embed/${h.ytVideoId}?autoplay=1&start=${win.startSec}&end=${win.endSec}&rel=0&modestbranding=1&playsinline=1&controls=1`}
                className="absolute inset-0 w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            )
          ) : (
            <div className="absolute inset-0 w-full h-full">
              <div id={containerIdRef.current} className="w-full h-full" />
              {/* Transparent click layer to toggle play/pause cleanly */}
              {!ended && (
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={playing ? 'Pause clip' : 'Play clip'}
                  className="absolute inset-0 w-full h-full cursor-pointer bg-transparent"
                />
              )}
            </div>
          )}

          {/* Subtle Broadcast Clip Range Bug */}
          <div className="pointer-events-none absolute top-3 right-3 px-2 py-1 rounded bg-black/75 border border-white/15 flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: cfg.solid }} />
            <span className="text-white text-[10px] font-semibold tabular-nums tracking-wide">
              CLIP · {formatTime(win.durationSec)}
            </span>
          </div>

          {clipNotice && (
            <div className="absolute bottom-3 inset-x-3 z-20 px-3 py-2 rounded-lg bg-emerald-600/95 text-white text-xs font-semibold text-center shadow-lg">
              {clipNotice}
            </div>
          )}

          {/* Hard-Stop End Overlay (prevents running into rest of YouTube video) */}
          {ended && (
            <div className="absolute inset-0 bg-black/78 flex flex-col items-center justify-center gap-4 p-4 text-center">
              <div className="flex flex-col items-center gap-1">
                <span
                  className="text-[11px] tracking-[0.16em] uppercase"
                  style={{ color: cfg.text, fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
                >
                  Moment Clip Finished · {formatTime(win.durationSec)}
                </span>
                <p className="text-white font-bold text-lg leading-tight">{h.label}</p>
                {h.batter && <p className="text-white/65 text-xs">{h.batter}</p>}
              </div>
              <div className="flex items-center gap-2.5 flex-wrap justify-center">
                <button
                  onClick={replayClip}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold text-black transition-transform active:scale-95"
                  style={{ background: cfg.solid }}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                    <path d="M3 3v5h5" />
                  </svg>
                  Replay Clip
                </button>
                {hasNext && (
                  <button
                    onClick={() => setIdx((i) => i + 1)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-white/15 hover:bg-white/25 text-white border border-white/20 transition-colors"
                  >
                    Next Highlight
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Scoped Clip Timeline Scrubber */}
        {!useIframeFallback && (
          <div className="px-4 pt-3 pb-1 bg-[var(--gc-surface)] flex flex-col gap-1.5">
            <div
              onClick={handleSeekBarClick}
              role="slider"
              aria-label="Clip playback progress"
              aria-valuemin={0}
              aria-valuemax={win.durationSec}
              aria-valuenow={Math.round(elapsed)}
              className="w-full h-2 rounded-full bg-[var(--gc-sunken)] border border-[var(--gc-border)] overflow-hidden cursor-pointer relative"
            >
              <div
                className="h-full rounded-full transition-[width] duration-150 ease-linear"
                style={{ width: `${pct}%`, background: cfg.solid }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-[var(--gc-text-3)] tabular-nums">
              <span>{formatTime(elapsed)} / {formatTime(win.durationSec)}</span>
              <span>Window {formatClipRange(win.startSec, win.endSec)}</span>
            </div>
          </div>
        )}

        {/* Controls Footer */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-[var(--gc-border)] bg-[var(--gc-surface)] flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => hasPrev && setIdx((i) => i - 1)}
              disabled={!hasPrev}
              className="h-8 px-2.5 rounded-lg bg-[var(--gc-sunken)] hover:bg-[var(--gc-raised)] border border-[var(--gc-border)] text-[var(--gc-text)] text-xs font-semibold disabled:opacity-35 transition-colors flex items-center gap-1"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="m15 18-6-6 6-6" />
              </svg>
              Prev
            </button>
            <button
              onClick={togglePlay}
              disabled={useIframeFallback}
              className="h-8 px-3 rounded-lg border text-xs font-bold transition-colors flex items-center gap-1.5 disabled:opacity-40"
              style={{ background: cfg.bg, color: cfg.text, borderColor: cfg.border }}
            >
              {ended ? 'Replay' : playing ? 'Pause' : 'Play'}
            </button>
            <button
              onClick={() => hasNext && setIdx((i) => i + 1)}
              disabled={!hasNext}
              className="h-8 px-2.5 rounded-lg bg-[var(--gc-sunken)] hover:bg-[var(--gc-raised)] border border-[var(--gc-border)] text-[var(--gc-text)] text-xs font-semibold disabled:opacity-35 transition-colors flex items-center gap-1"
            >
              Next
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {h.batter && (
              <span className="text-xs text-[var(--gc-text-2)] font-medium hidden md:inline truncate max-w-[140px]">
                {h.batter}
              </span>
            )}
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
              aria-label="Share on WhatsApp"
              className="h-8 flex items-center gap-1.5 text-xs font-semibold bg-[#25D366]/15 hover:bg-[#25D366]/25 text-[#16a34a] dark:text-[#86efac] border border-[#25D366]/40 px-2.5 rounded-lg transition-colors cursor-pointer"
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
              aria-label="Share clip"
              className="h-8 flex items-center gap-1 text-[var(--gc-text)] text-xs font-semibold bg-[var(--gc-raised)] hover:bg-[var(--gc-sunken)] border border-[var(--gc-border)] px-2.5 rounded-lg transition-colors cursor-pointer"
            >
              Share
            </button>
            <button
              onClick={downloadClip}
              disabled={downloading}
              className="h-8 flex items-center gap-1.5 text-[var(--gc-text)] text-xs font-semibold bg-[var(--gc-raised)] hover:bg-[var(--gc-sunken)] border border-[var(--gc-border-strong)] px-3 rounded-lg transition-colors disabled:opacity-50"
            >
              {downloading ? (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="animate-spin">
                  <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                </svg>
              ) : (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
              )}
              Save Clip
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Broadcast Card Thumbnail ──────────────────────────────────────────
function HighlightCard({
  h,
  orderNumber,
  index,
  onPlay,
}: {
  h: Highlight;
  orderNumber: number;
  index: number;
  onPlay: () => void;
}) {
  const [imgOk, setImgOk] = useState(true);
  const cfg = getCfg(h.type);
  const win = getHighlightWindow(h);
  const playable = Boolean(h.ytVideoId);

  return (
    <button
      type="button"
      disabled={!playable}
      onClick={onPlay}
      className={`group text-left rounded-2xl overflow-hidden border border-[var(--gc-border)] bg-[var(--gc-surface)] flex flex-col transition-all duration-200 opacity-0 animate-float-up ${
        playable
          ? 'cursor-pointer hover:border-[var(--gc-border-strong)] hover:-translate-y-0.5 hover:shadow-xl hover:shadow-black/25'
          : 'cursor-default opacity-80'
      }`}
      style={{ animationDelay: `${Math.min(index * 40, 320)}ms`, animationFillMode: 'forwards' }}
    >
      {/* 16:9 Broadcast Thumbnail Frame */}
      <div className="relative w-full overflow-hidden bg-[var(--gc-sunken)]" style={{ aspectRatio: '16/9' }}>
        {playable && imgOk ? (
          <img
            src={getYtThumbUrl(h.ytVideoId, 'hqdefault')}
            alt={h.label}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
            onError={(e) => {
              const img = e.currentTarget;
              if (!img.dataset.fb) {
                img.dataset.fb = '1';
                img.src = getYtThumbUrl(h.ytVideoId, 'mqdefault');
              } else {
                setImgOk(false);
              }
            }}
          />
        ) : (
          <div
            className="absolute inset-0 flex items-center justify-center"
            style={{ background: cfg.bg }}
          >
            <span
              className="text-5xl opacity-30 tracking-wider"
              style={{
                color: cfg.text,
                fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
                fontWeight: 800,
              }}
            >
              {cfg.label}
            </span>
          </div>
        )}

        {/* Scrim */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/20" />

        {/* Top-left Broadcast Event Bug */}
        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
          <span
            className="px-2 py-0.5 rounded-[4px] text-[10px] tracking-[0.1em] border shadow-sm"
            style={{
              background: 'rgba(10,12,16,0.82)',
              color: cfg.text,
              borderColor: cfg.border,
              fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
              fontWeight: 700,
            }}
          >
            {cfg.label}
          </span>
        </div>

        {/* Top-right Sequence Index */}
        <span className="absolute top-2.5 right-2.5 text-[10px] font-bold text-white/85 bg-black/65 px-1.5 py-0.5 rounded tabular-nums">
          #{String(orderNumber).padStart(2, '0')}
        </span>

        {/* Center Play Trigger */}
        {playable && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-11 h-11 rounded-full bg-black/65 border border-white/30 group-hover:scale-110 group-hover:bg-white/95 flex items-center justify-center transition-all duration-200 shadow-lg">
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="currentColor"
                className="text-white group-hover:text-black ml-0.5 transition-colors"
              >
                <polygon points="5 3 19 12 5 21 5 3" />
              </svg>
            </div>
          </div>
        )}

        {/* Bottom-left Window Tag + Bottom-right Duration Badge */}
        <div className="absolute inset-x-2.5 bottom-2 flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold text-white/90 tabular-nums truncate">
            {playable ? formatClipRange(win.startSec, win.endSec) : 'No video link'}
          </span>
          <span className="text-[10px] font-bold text-white bg-black/80 border border-white/15 px-1.5 py-0.5 rounded tabular-nums flex-shrink-0">
            {formatTime(win.durationSec)}
          </span>
        </div>
      </div>

      {/* Clean Card Footer */}
      <div className="px-3.5 py-3 flex items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-[var(--gc-text)] text-sm font-semibold leading-snug truncate">
            {h.label}
          </span>
          <div className="flex items-center gap-1.5 text-xs text-[var(--gc-text-3)] min-w-0">
            {h.batter && <span className="truncate">{h.batter}</span>}
            {h.batter && h.created_at && <span>·</span>}
            {h.created_at && (
              <span className="tabular-nums flex-shrink-0">
                {new Date(h.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>
        </div>
        <span
          className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-black border flex-shrink-0"
          style={{ background: cfg.bg, color: cfg.text, borderColor: cfg.border }}
        >
          {cfg.short}
        </span>
      </div>
    </button>
  );
}

// ── Main Highlights Feed ──────────────────────────────────────────────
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
    { key: '6' as const, label: 'Sixes', count: sixesCount, solid: 'var(--gc-ochre)' },
    { key: '4' as const, label: 'Fours', count: foursCount, solid: 'var(--gc-green)' },
    { key: 'W' as const, label: 'Wickets', count: wicketsCount, solid: 'var(--gc-live)' },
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

      <div className="flex flex-col gap-4">
        {/* Section Header */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-1 h-5 rounded-full bg-[var(--gc-ochre)]" />
            <h2
              className="text-[var(--gc-text)] text-xl leading-none tracking-[0.02em]"
              style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
            >
              KEY MOMENTS
            </h2>
            <span className="text-[var(--gc-text-3)] text-xs tabular-nums">
              ({filtered.length})
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSortOrder((o) => (o === 'match' ? 'latest' : 'match'))}
            className="text-[11px] font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] bg-[var(--gc-surface)] border border-[var(--gc-border)] px-2.5 py-1.5 rounded-lg transition-colors"
          >
            {sortOrder === 'match' ? 'Order: Match Flow' : 'Order: Latest First'}
          </button>
        </div>

        {/* Filter Bar */}
        <div className="flex gap-2 overflow-x-auto pb-0.5" style={{ scrollbarWidth: 'none' }}>
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                onClick={() => {
                  setFilter(f.key);
                  setActiveIndex(null);
                }}
                className={`flex-shrink-0 flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                  active
                    ? f.key === 'all'
                      ? 'bg-[var(--gc-text)] text-[var(--gc-bg)] border-[var(--gc-text)]'
                      : 'text-[var(--gc-bg)]'
                    : 'bg-[var(--gc-surface)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:border-[var(--gc-border-strong)]'
                }`}
                style={
                  active && f.key !== 'all' && f.solid
                    ? { background: f.solid, borderColor: f.solid }
                    : undefined
                }
              >
                {f.label}
                <span className="opacity-70 tabular-nums">{f.count}</span>
              </button>
            );
          })}
        </div>

        {/* Empty state */}
        {displayList.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 gap-3 text-center rounded-2xl border border-dashed border-[var(--gc-border-strong)] bg-[var(--gc-surface)]">
            <div className="w-12 h-12 rounded-xl bg-[var(--gc-sunken)] border border-[var(--gc-border)] flex items-center justify-center text-[var(--gc-text-3)]">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <rect x="2" y="4" width="20" height="16" rx="2" />
                <polygon points="10 9 15 12 10 15 10 9" />
              </svg>
            </div>
            <p className="text-[var(--gc-text-2)] text-sm font-medium">
              {highlights.length === 0
                ? 'No YouTube highlight clips were recorded for this match yet.'
                : 'No highlight clips match this filter.'}
            </p>
          </div>
        ) : (
          /* Broadcast 16:9 Card Grid */
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {displayList.map((h, i) => {
              const orderNumber = sortOrder === 'match' ? i + 1 : displayList.length - i;
              const qIdx = h.ytVideoId ? playableQueue.findIndex((p) => p.id === h.id) : -1;
              return (
                <HighlightCard
                  key={h.id}
                  h={h}
                  orderNumber={orderNumber}
                  index={i}
                  onPlay={() => {
                    if (qIdx >= 0) setActiveIndex(qIdx);
                  }}
                />
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
