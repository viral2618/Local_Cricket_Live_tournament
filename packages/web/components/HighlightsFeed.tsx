'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Highlight,
  clampWindowToDuration,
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
  matchEnded = true,
  onClose,
}: {
  clips: Highlight[];
  initialIndex: number;
  matchEnded?: boolean;
  onClose: () => void;
}) {
  const safeInitial = clips.length > 0 ? Math.max(0, Math.min(clips.length - 1, initialIndex)) : 0;
  const [idx, setIdx] = useState(safeInitial);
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

  const [reloadNonce, setReloadNonce] = useState(0);

  const playerRef = useRef<any>(null);
  const playerHostRef = useRef<HTMLDivElement | null>(null);
  const fallbackIframeRef = useRef<HTMLIFrameElement | null>(null);
  const awaitingSeekRef = useRef(true);
  const seekRetriesRef = useRef(0);
  const loadStartedAtRef = useRef(0);

  useEffect(() => {
    setIdx(safeInitial);
  }, [safeInitial]);

  useEffect(() => {
    if (clips.length > 0 && idx >= clips.length) {
      setIdx(clips.length - 1);
    }
  }, [clips.length, idx]);

  const h = clips[idx] ?? clips[0];
  const cfg = getCfg(h?.type || '4');
  const win = h ? getHighlightWindow(h) : { startSec: 0, endSec: 12, durationSec: 12 };
  const winRef = useRef(win);
  winRef.current = win;

  const hasPrev = idx > 0;
  const hasNext = idx < clips.length - 1;

  // Initialize a clean YT.Player instance per clip with STRICT [startSec, endSec] bounds.
  // Creating a fresh player per clip avoids YouTube IFrame API's same-videoId `loadVideoById` bug
  // where startSeconds is ignored and stale endSeconds/getCurrentTime leak across moments.
  useEffect(() => {
    if (!h || useIframeFallback) return;
    let cancelled = false;
    let pollId: number | null = null;
    let targetStart = win.startSec;
    let targetEnd = win.endSec;
    let targetDur = win.durationSec;

    const syncWindowToDuration = (player: any) => {
      const rawDur = typeof player?.getDuration === 'function' ? Number(player.getDuration()) : 0;
      if (!Number.isFinite(rawDur) || rawDur <= 2) return false;
      const clamped = clampWindowToDuration(win.startSec, win.endSec, rawDur);
      if (!clamped.clamped) return false;
      const changed = Math.abs(clamped.startSec - targetStart) >= 1 || Math.abs(clamped.endSec - targetEnd) >= 1;
      targetStart = clamped.startSec;
      targetEnd = clamped.endSec;
      targetDur = Math.max(1, clamped.durationSec);
      return changed;
    };

    setEnded(false);
    setPlaying(false);
    setElapsed(0);
    setClipReady(false);
    setClipBlocked(false);
    setPlayerError(null);
    awaitingSeekRef.current = true;
    seekRetriesRef.current = 0;
    loadStartedAtRef.current = Date.now();

    const destroyCurrentPlayer = () => {
      try { playerRef.current?.destroy?.(); } catch {}
      playerRef.current = null;
      if (playerHostRef.current) {
        playerHostRef.current.innerHTML = '';
      }
    };

    const startWatching = (player: any) => {
      if (pollId) window.clearInterval(pollId);
      pollId = window.setInterval(() => {
        if (cancelled || !player?.getCurrentTime) return;
        if (syncWindowToDuration(player)) {
          awaitingSeekRef.current = true;
          seekRetriesRef.current = 0;
          loadStartedAtRef.current = Date.now();
          try {
            player.seekTo(targetStart, true);
            player.playVideo();
          } catch {}
          return;
        }
        const pState = typeof player.getPlayerState === 'function' ? player.getPlayerState() : 1;
        const t = Number(player.getCurrentTime()) || 0;
        const isLoading = pState === -1 || pState === 3 || pState === 5;
        const elapsedLoad = Date.now() - loadStartedAtRef.current;

        if (awaitingSeekRef.current) {
          // Ignore stale initial ticks before YT player finishes initializing new playerVars
          if (elapsedLoad < 300 && t === 0 && targetStart > 2) return;
          const nearStart = t >= Math.max(0, targetStart - 1.5) && t < targetEnd - 0.35;
          if (nearStart && (pState === 1 || pState === 2 || elapsedLoad > 500)) {
            awaitingSeekRef.current = false;
            seekRetriesRef.current = 0;
            setClipBlocked(false);
            setClipReady(true);
            setElapsed(Math.max(0, Math.min(targetDur, t - targetStart)));
          } else if (isLoading && elapsedLoad < 14000) {
            // Do not count retries while YouTube is actively buffering a DVR seek
            return;
          } else if (elapsedLoad > 1800) {
            if (seekRetriesRef.current < 5) {
              seekRetriesRef.current += 1;
              loadStartedAtRef.current = Date.now();
              try {
                player.seekTo(targetStart, true);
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

        if (t < Math.max(0, targetStart - 1.5) || t > targetEnd + 1) {
          if (isLoading && elapsedLoad < 14000) return;
          awaitingSeekRef.current = true;
          setClipReady(false);
          if (seekRetriesRef.current < 5) {
            seekRetriesRef.current += 1;
            loadStartedAtRef.current = Date.now();
            try {
              player.seekTo(targetStart, true);
              player.playVideo();
            } catch {}
          } else {
            try { player.pauseVideo(); } catch {}
            setPlaying(false);
            setClipBlocked(true);
          }
          return;
        }

        const rel = Math.max(0, Math.min(targetDur, t - targetStart));
        if (t >= targetStart - 0.5) setElapsed(rel);

        if (t >= targetEnd - 0.15) {
          try { player.pauseVideo(); } catch {}
          setPlaying(false);
          setEnded(true);
          setElapsed(targetDur);
        }
      }, 150);
    };

    ensureYouTubeIframeApi().then((ok) => {
      if (cancelled) return;
      if (!ok || !(window as any).YT?.Player || !playerHostRef.current) {
        setUseIframeFallback(true);
        return;
      }

      destroyCurrentPlayer();
      const mountEl = document.createElement('div');
      mountEl.className = 'w-full h-full';
      playerHostRef.current.appendChild(mountEl);

      try {
        const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
        playerRef.current = new (window as any).YT.Player(mountEl, {
          videoId: h.ytVideoId,
          playerVars: {
            autoplay: 1,
            start: targetStart,
            end: targetEnd,
            controls: 0,
            disablekb: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            iv_load_policy: 3,
            fs: 0,
            enablejsapi: 1,
            ...(origin ? { origin } : {}),
          },
          events: {
            onReady: (e: any) => {
              if (cancelled) return;
              try {
                e.target.seekTo(targetStart, true);
                e.target.playVideo();
              } catch {}
              startWatching(e.target);
            },
            onError: () => {
              if (cancelled) return;
              if (pollId) {
                window.clearInterval(pollId);
                pollId = null;
              }
              destroyCurrentPlayer();
              setPlayerError('YouTube did not allow embedded playback for this clip.');
              setUseIframeFallback(true);
            },
            onStateChange: (e: any) => {
              if (cancelled) return;
              const YTState = (window as any).YT?.PlayerState;
              if (!YTState) return;
              if (e.data === YTState.CUED) {
                try {
                  e.target.seekTo(targetStart, true);
                  e.target.playVideo();
                } catch {}
              } else if (e.data === YTState.PLAYING) {
                const t = Number(e.target.getCurrentTime?.()) || 0;
                if (t < Math.max(0, targetStart - 1.5) || t >= targetEnd - 0.35) {
                  awaitingSeekRef.current = true;
                  setClipReady(false);
                  try { e.target.seekTo(targetStart, true); } catch {}
                  return;
                }
                awaitingSeekRef.current = false;
                seekRetriesRef.current = 0;
                setClipBlocked(false);
                setClipReady(true);
                setEnded(false);
                setPlaying(true);
                setElapsed(Math.max(0, Math.min(targetDur, t - targetStart)));
              } else if (e.data === YTState.PAUSED) {
                setPlaying(false);
              } else if (e.data === YTState.ENDED) {
                if (awaitingSeekRef.current && Date.now() - loadStartedAtRef.current < 2500) {
                  return;
                }
                setPlaying(false);
                setEnded(true);
                setElapsed(targetDur);
              }
            },
          },
        });
      } catch {
        destroyCurrentPlayer();
        setUseIframeFallback(true);
      }
    });

    return () => {
      cancelled = true;
      if (pollId) window.clearInterval(pollId);
      destroyCurrentPlayer();
    };
  }, [h?.id, h?.ytVideoId, win.startSec, win.endSec, reloadNonce, useIframeFallback]);

  // Enforce seek & window bounds even on raw iframe fallback mode
  useEffect(() => {
    if (!h || !useIframeFallback || playerError) return;
    const targetStart = win.startSec;
    const targetEnd = win.endSec;
    const postCmd = (func: string, args: unknown[] = []) => {
      try {
        fallbackIframeRef.current?.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func, args }),
          '*'
        );
      } catch {}
    };
    const sendInit = () => {
      const w = fallbackIframeRef.current?.contentWindow;
      if (!w) return;
      try { w.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); } catch {}
      postCmd('seekTo', [targetStart, true]);
      postCmd('playVideo', []);
    };
    const onMsg = (ev: MessageEvent) => {
      const w = fallbackIframeRef.current?.contentWindow;
      if (!w || ev.source !== w) return;
      let d: any = ev.data;
      if (typeof d === 'string') {
        try { d = JSON.parse(d); } catch { return; }
      }
      const rawTime = d?.info?.currentTime;
      if (typeof rawTime === 'number' && Number.isFinite(rawTime)) {
        if (rawTime < Math.max(0, targetStart - 1.5)) {
          postCmd('seekTo', [targetStart, true]);
        } else if (rawTime >= targetEnd - 0.15) {
          postCmd('pauseVideo', []);
          setEnded(true);
          setPlaying(false);
          setElapsed(win.durationSec);
        }
      }
    };
    window.addEventListener('message', onMsg);
    const t1 = window.setTimeout(sendInit, 500);
    const t2 = window.setTimeout(sendInit, 1400);
    const poll = window.setInterval(() => postCmd('getCurrentTime', []), 350);
    return () => {
      window.removeEventListener('message', onMsg);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearInterval(poll);
    };
  }, [h?.id, win.startSec, win.endSec, win.durationSec, useIframeFallback, playerError, iframeReloadKey]);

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
    if (!useIframeFallback && playerRef.current?.seekTo && !clipBlocked) {
      playerRef.current.seekTo(win.startSec, true);
      playerRef.current.playVideo();
    } else if (useIframeFallback) {
      setIframeReloadKey((k) => k + 1);
    } else {
      setReloadNonce((n) => n + 1);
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

  if (!h) return null;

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
          {/* Keep YT.Player container permanently mounted so fallback <-> next clip never detaches the host DOM node */}
          <div className={useIframeFallback ? 'hidden' : 'absolute inset-0 w-full h-full'}>
            <div className={`w-full h-full pointer-events-none transition-opacity duration-200 ${clipReady && !clipBlocked ? 'opacity-100' : 'opacity-0'}`}>
              <div ref={playerHostRef} className="w-full h-full" />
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
                        {matchEnded
                          ? 'Recorded clip still processing on YouTube — try again shortly'
                          : 'Stream still live — clip unlocks when broadcast ends'}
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

          {useIframeFallback && (
            playerError ? (
              <div className="absolute inset-0 z-[18] flex flex-col items-center justify-center gap-3 p-6 text-center bg-black/95">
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
                ref={fallbackIframeRef}
                key={`${h.id}-${win.startSec}-${win.endSec}-${iframeReloadKey}`}
                src={buildClipEmbedUrl(h.ytVideoId, win.startSec, win.endSec, {
                  controls: false,
                  autoplay: true,
                  origin: typeof window !== 'undefined' ? window.location.origin : undefined,
                })}
                className="absolute inset-0 z-[18] w-full h-full border-0 pointer-events-none"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              />
            )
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

// ── Broadcast 16:9 Highlight Video Card ──────────────────────────────────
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
        playable ? 'cursor-pointer' : 'cursor-default opacity-70'
      }`}
    >
      {/* 16:9 Video Thumbnail Frame */}
      <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-[var(--gc-sunken)] border border-[var(--gc-border)] group-hover:border-[var(--gc-border-strong)] transition-colors duration-150">
        {playable && !imgFailed ? (
          <img
            src={getYtThumbUrl(h.ytVideoId, 'hqdefault')}
            alt={`${cfg.label}: ${h.label}`}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1 bg-[var(--gc-surface)]">
            <span
              className="text-3xl font-bold text-[var(--gc-text-3)]"
              style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}
            >
              {cfg.label.toUpperCase()}
            </span>
            <span className="text-[11px] font-medium text-[var(--gc-text-3)]">
              {playable ? 'Preview unavailable' : 'Timestamp only'}
            </span>
          </div>
        )}

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />

        {/* Centered Play Trigger */}
        {playable && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-90 group-hover:opacity-100 transition-opacity duration-150">
            <span className="w-11 h-11 rounded-full bg-black/70 border border-white/25 text-white flex items-center justify-center transition-transform duration-150 group-hover:scale-105">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" className="ml-0.5" aria-hidden="true">
                <polygon points="5 3 19 12 5 21 5 3" />
              </svg>
            </span>
          </div>
        )}

        {/* Crisp bottom overlay metadata */}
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

      {/* Unboxed Editorial Metadata */}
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
export type HighlightCategoryKey = 'match' | 'best' | '6' | '4' | 'W' | 'recent';

interface Props {
  highlights: Highlight[];
  foursCount: number;
  sixesCount: number;
  wicketsCount: number;
  matchEnded?: boolean;
}

export default function HighlightsFeed({ highlights, foursCount, sixesCount, wicketsCount, matchEnded = true }: Props) {
  const [category, setCategory] = useState<HighlightCategoryKey>('match');
  const [sortOrder, setSortOrder] = useState<'match' | 'latest'>('match');
  const [activeQueue, setActiveQueue] = useState<{ clips: Highlight[]; index: number } | null>(null);

  // Best Moments ranks wickets & sixes first while preserving natural order within tiers
  const impactScore = (t: string) => (t === 'W' ? 3 : t === '6' ? 2 : t === '4' ? 1 : 0);
  const bestMomentsList = highlights
    .filter((h) => h.type === 'W' || h.type === '6')
    .slice()
    .sort((a, b) => impactScore(b.type) - impactScore(a.type));

  const recentHighlightsList = highlights.slice().reverse();

  const effectiveBase = (() => {
    switch (category) {
      case 'best':
        return bestMomentsList;
      case '6':
        return highlights.filter((h) => h.type === '6');
      case '4':
        return highlights.filter((h) => h.type === '4');
      case 'W':
        return highlights.filter((h) => h.type === 'W');
      case 'recent':
        return recentHighlightsList;
      case 'match':
      default:
        return highlights;
    }
  })();

  const displayList =
    category === 'recent'
      ? effectiveBase
      : sortOrder === 'latest'
        ? effectiveBase.slice().reverse()
        : effectiveBase;

  const playableQueue = displayList.filter((h) => Boolean(h.ytVideoId));
  const recentSpotlight = highlights.length >= 4 && category === 'match' && sortOrder === 'match'
    ? highlights.filter((h) => Boolean(h.ytVideoId)).slice(-3).reverse()
    : [];

  const CATEGORIES: { key: HighlightCategoryKey; label: string; count: number }[] = [
    { key: 'match', label: 'Match Highlights', count: highlights.length },
    { key: 'best', label: 'Best Moments', count: bestMomentsList.length },
    { key: '6', label: 'Sixes', count: sixesCount },
    { key: '4', label: 'Fours', count: foursCount },
    { key: 'W', label: 'Wickets', count: wicketsCount },
    { key: 'recent', label: 'Recent Highlights', count: Math.min(highlights.length, recentHighlightsList.length) },
  ];

  const activeCategoryLabel = CATEGORIES.find((c) => c.key === category)?.label || 'Match Highlights';

  const openClipFrom = (queue: Highlight[], clipId: string) => {
    const idx = queue.findIndex((c) => c.id === clipId);
    if (idx >= 0) setActiveQueue({ clips: queue, index: idx });
  };

  return (
    <>
      {activeQueue && activeQueue.clips[activeQueue.index] && (
        <ClipPlayerModal
          clips={activeQueue.clips}
          initialIndex={activeQueue.index}
          matchEnded={matchEnded}
          onClose={() => setActiveQueue(null)}
        />
      )}

      <section className="flex flex-col gap-6">
        {/* Category Switcher + Ordering */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Highlight categories"
            className="flex items-center gap-1 p-1 rounded-xl bg-[var(--gc-sunken)] border border-[var(--gc-border)] overflow-x-auto no-scrollbar max-w-full"
          >
            {CATEGORIES.map((c) => {
              const active = category === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setCategory(c.key);
                    setActiveQueue(null);
                  }}
                  className={`min-h-[38px] shrink-0 px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                    active
                      ? 'bg-[var(--gc-surface)] text-[var(--gc-text)] border border-[var(--gc-border-strong)]'
                      : 'text-[var(--gc-text-3)] hover:text-[var(--gc-text)] border border-transparent'
                  }`}
                >
                  <span>{c.label}</span>
                  <span className="tabular-nums opacity-70">{c.count}</span>
                </button>
              );
            })}
          </div>

          {category !== 'recent' && (
            <button
              type="button"
              onClick={() => setSortOrder((o) => (o === 'match' ? 'latest' : 'match'))}
              className="min-h-[40px] px-3.5 rounded-lg text-xs font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] bg-[var(--gc-surface)] border border-[var(--gc-border)] transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
            >
              {sortOrder === 'match' ? 'Order: Match Flow' : 'Order: Latest First'}
            </button>
          )}
        </div>

        {/* Recent Highlights Quick Shelf when viewing full Match Highlights */}
        {recentSpotlight.length > 0 && (
          <div className="flex flex-col gap-3 pb-2 border-b border-[var(--gc-border)]">
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-2.5">
                <h2
                  className="text-xl leading-none tracking-[0.02em] text-[var(--gc-text)]"
                  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
                >
                  Recent Highlights
                </h2>
                <span className="text-xs text-[var(--gc-text-3)]">Latest moments from the match</span>
              </div>
              <button
                type="button"
                onClick={() => setCategory('recent')}
                className="min-h-[36px] text-xs font-semibold text-[var(--gc-ochre-ink)] hover:underline underline-offset-4 whitespace-nowrap cursor-pointer"
              >
                View all recent
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {recentSpotlight.map((h) => (
                <HighlightCard
                  key={`recent-${h.id}`}
                  h={h}
                  orderNumber={Math.max(1, highlights.findIndex((item) => item.id === h.id) + 1)}
                  onPlay={() => openClipFrom(recentSpotlight, h.id)}
                />
              ))}
            </div>
          </div>
        )}

        {/* Section Header */}
        <div className="flex items-baseline justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <h2
              className="text-2xl leading-none tracking-[0.02em] text-[var(--gc-text)]"
              style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
            >
              {activeCategoryLabel}
            </h2>
            <span className="text-xs font-medium text-[var(--gc-text-3)] tabular-nums">
              {displayList.length} clip{displayList.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        {/* Empty State vs Video Grid */}
        {displayList.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 px-6 gap-3 text-center rounded-2xl border border-dashed border-[var(--gc-border-strong)] bg-[var(--gc-surface)]">
            <p className="text-sm font-semibold text-[var(--gc-text)]">
              {highlights.length === 0
                ? 'No highlight clips captured yet'
                : `No clips in ${activeCategoryLabel}`}
            </p>
            <p className="text-xs text-[var(--gc-text-3)] max-w-sm">
              {highlights.length === 0
                ? 'Clips are automatically created from boundaries and wickets when a YouTube live stream is synced to the match.'
                : 'Try another category tab or view all captured match highlights.'}
            </p>
            {highlights.length > 0 && category !== 'match' && (
              <button
                type="button"
                onClick={() => setCategory('match')}
                className="min-h-[40px] mt-1 px-4 rounded-lg bg-[var(--gc-raised)] hover:bg-[var(--gc-sunken)] border border-[var(--gc-border)] text-xs font-semibold text-[var(--gc-text)] cursor-pointer transition-colors"
              >
                Show Match Highlights
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-6">
            {displayList.map((h, i) => {
              const orderNumber =
                category === 'recent' || sortOrder === 'latest'
                  ? displayList.length - i
                  : i + 1;
              return (
                <HighlightCard
                  key={h.id}
                  h={h}
                  orderNumber={orderNumber}
                  onPlay={() => openClipFrom(playableQueue, h.id)}
                />
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}

