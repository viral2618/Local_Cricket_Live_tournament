'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import {
  Highlight,
  ClipPaddingMode,
  clampWindowToDuration,
  getHighlightWindow,
  formatTime,
  formatClipRange,
  ensureYouTubeIframeApi,
  buildClipDownloadUrl,
  getYtThumbUrl,
} from '@/lib/highlightClip';
import { useAuthStore } from '@/store/authStore';
import { openWhatsAppShare, shareHighlightNative } from '@/lib/shareClip';

interface Props {
  highlights: Highlight[];
  matchTitle: string;
  matchEnded?: boolean;
  onClose: () => void;
}

const TYPE_CONFIG: Record<string, { ink: string; solid: string; bg: string; border: string; label: string }> = {
  '6': { ink: 'var(--gc-ochre-ink)', solid: 'var(--gc-ochre)', bg: 'var(--gc-ochre-tint)', border: 'var(--gc-ochre)', label: 'SIX' },
  '4': { ink: 'var(--gc-green-ink)', solid: 'var(--gc-green)', bg: 'var(--gc-green-tint)', border: 'var(--gc-green)', label: 'FOUR' },
  'W': { ink: 'var(--gc-live-ink)', solid: 'var(--gc-live)', bg: 'var(--gc-live-tint)', border: 'var(--gc-live)', label: 'WICKET' },
  'NB': { ink: 'var(--gc-maroon-ink)', solid: 'var(--gc-maroon)', bg: 'var(--gc-maroon-tint)', border: 'var(--gc-maroon)', label: 'NO-BALL' },
  'WD': { ink: 'var(--gc-text-2)', solid: 'var(--gc-border-strong)', bg: 'var(--gc-sunken)', border: 'var(--gc-border-strong)', label: 'WIDE' },
};

function getCfg(type: string) {
  return TYPE_CONFIG[type] || TYPE_CONFIG['4'];
}

export default function HighlightReel({ highlights, matchTitle, matchEnded = true, onClose }: Props) {
  const clips = highlights.filter((h) => Boolean(h.ytVideoId));
  const playerRef = useRef<any>(null);
  const pollRef = useRef<number | null>(null);
  const playerHostRef = useRef<HTMLDivElement | null>(null);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [paddingMode, setPaddingMode] = useState<ClipPaddingMode>('standard');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [finishedAll, setFinishedAll] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [fade, setFade] = useState(true);
  const [showBug, setShowBug] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [ytReady, setYtReady] = useState(false);
  const [clipNotice, setClipNotice] = useState('');
  const [clipReady, setClipReady] = useState(false);
  const [clipBlocked, setClipBlocked] = useState(false);

  const clipsRef = useRef(clips);
  const currentIdxRef = useRef(0);
  const paddingModeRef = useRef<ClipPaddingMode>('standard');
  const advancingRef = useRef(false);
  const awaitingSeekRef = useRef(true);
  const seekRetriesRef = useRef(0);
  const loadStartedAtRef = useRef(0);
  const bugTimerRef = useRef<number | null>(null);
  const hasClips = clips.length > 0;

  clipsRef.current = clips;
  currentIdxRef.current = currentIdx;
  paddingModeRef.current = paddingMode;

  useEffect(() => {
    if (clips.length > 0 && currentIdx >= clips.length) {
      const clamped = clips.length - 1;
      setCurrentIdx(clamped);
      currentIdxRef.current = clamped;
    }
  }, [clips.length, currentIdx]);

  const currentClip = clips[currentIdx] ?? clips[0];
  const cfg = currentClip ? getCfg(currentClip.type) : null;
  const activeWindow = currentClip ? getHighlightWindow(currentClip, paddingMode) : { startSec: 0, endSec: 12, durationSec: 12 };

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const flashBug = useCallback(() => {
    if (bugTimerRef.current !== null) {
      window.clearTimeout(bugTimerRef.current);
      bugTimerRef.current = null;
    }
    setShowBug(true);
    bugTimerRef.current = window.setTimeout(() => {
      setShowBug(false);
      bugTimerRef.current = null;
    }, 2600);
  }, []);

  const loadClip = useCallback(
    (idx: number) => {
      const list = clipsRef.current;
      if (!list.length) return;
      const safeIdx = Math.max(0, Math.min(list.length - 1, idx));
      const isSameIdx = safeIdx === currentIdxRef.current;
      currentIdxRef.current = safeIdx;
      advancingRef.current = false;
      awaitingSeekRef.current = true;
      seekRetriesRef.current = 0;
      loadStartedAtRef.current = Date.now();
      setCurrentIdx(safeIdx);
      setClipReady(false);
      setClipBlocked(false);
      setFinishedAll(false);
      setElapsed(0);
      setFade(false);
      window.setTimeout(() => setFade(true), 80);
      flashBug();
      if (isSameIdx) {
        setReloadNonce((n) => n + 1);
      }
    },
    [flashBug]
  );

  useEffect(() => {
    let active = true;
    ensureYouTubeIframeApi().then((ok) => {
      if (active && ok) setYtReady(true);
    });
    return () => { active = false; };
  }, []);

  // Re-mount a fresh YT.Player whenever current clip or trim window changes so YouTube never
  // ignores startSeconds or carries stale endSeconds/getCurrentTime from the previous clip.
  useEffect(() => {
    if (!ytReady || !hasClips || finishedAll) return;
    const activeClip = clips[currentIdx];
    if (!activeClip || !playerHostRef.current) return;
    let cancelled = false;
    const win = getHighlightWindow(activeClip, paddingMode);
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

    advancingRef.current = false;
    awaitingSeekRef.current = true;
    seekRetriesRef.current = 0;
    loadStartedAtRef.current = Date.now();
    setClipReady(false);
    setClipBlocked(false);
    setPlaying(false);
    setElapsed(0);
    flashBug();

    const destroyPlayer = () => {
      stopPolling();
      try { playerRef.current?.destroy?.(); } catch {}
      playerRef.current = null;
      if (playerHostRef.current) {
        playerHostRef.current.innerHTML = '';
      }
    };

    const startPolling = (player: any) => {
      stopPolling();
      pollRef.current = window.setInterval(() => {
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
          if (elapsedLoad < 300 && t === 0 && targetStart > 2) return;
          const nearStart = t >= Math.max(0, targetStart - 1.5) && t < targetEnd - 0.35;
          if (nearStart && (pState === 1 || pState === 2 || elapsedLoad > 500)) {
            awaitingSeekRef.current = false;
            seekRetriesRef.current = 0;
            setClipBlocked(false);
            setClipReady(true);
            setElapsed(Math.max(0, Math.min(targetDur, t - targetStart)));
          } else if (isLoading && elapsedLoad < 14000) {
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

        if (t >= targetEnd - 0.2 && !advancingRef.current) {
          advancingRef.current = true;
          const nextIdx = currentIdxRef.current + 1;
          if (nextIdx >= clipsRef.current.length) {
            try { player.pauseVideo(); } catch {}
            setPlaying(false);
            setFinishedAll(true);
            setElapsed(targetDur);
          } else {
            loadClip(nextIdx);
          }
        }
      }, 150);
    };

    destroyPlayer();
    const mountEl = document.createElement('div');
    mountEl.className = 'w-full h-full';
    playerHostRef.current.appendChild(mountEl);

    const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
    playerRef.current = new (window as any).YT.Player(mountEl, {
      videoId: activeClip.ytVideoId,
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
          startPolling(e.target);
        },
        onError: () => {
          if (cancelled) return;
          const nextIdx = currentIdxRef.current + 1;
          if (nextIdx < clipsRef.current.length) {
            loadClip(nextIdx);
          } else {
            setPlaying(false);
            setFinishedAll(true);
          }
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
            setPlaying(true);
            setFinishedAll(false);
            setElapsed(Math.max(0, Math.min(targetDur, t - targetStart)));
          } else if (e.data === YTState.PAUSED) {
            setPlaying(false);
          } else if (e.data === YTState.ENDED && !advancingRef.current) {
            if (awaitingSeekRef.current && Date.now() - loadStartedAtRef.current < 2500) {
              return;
            }
            advancingRef.current = true;
            const nextIdx = currentIdxRef.current + 1;
            if (nextIdx >= clipsRef.current.length) {
              setPlaying(false);
              setFinishedAll(true);
            } else {
              loadClip(nextIdx);
            }
          }
        },
      },
    });

    return () => {
      cancelled = true;
      if (bugTimerRef.current !== null) {
        window.clearTimeout(bugTimerRef.current);
        bugTimerRef.current = null;
      }
      destroyPlayer();
    };
  }, [ytReady, hasClips, finishedAll, currentIdx, paddingMode, reloadNonce, activeWindow.startSec, activeWindow.endSec, clips, flashBug, loadClip, stopPolling]);

  // Reload active clip smoothly when user changes Tight/Standard/Extended padding
  const changePadding = (mode: ClipPaddingMode) => {
    setPaddingMode(mode);
    paddingModeRef.current = mode;
  };

  const goNext = useCallback(() => {
    const nextIdx = currentIdxRef.current + 1;
    if (nextIdx >= clipsRef.current.length) {
      setPlaying(false);
      setFinishedAll(true);
      return;
    }
    loadClip(nextIdx);
  }, [loadClip]);

  const goPrev = useCallback(() => {
    loadClip(Math.max(0, currentIdxRef.current - 1));
  }, [loadClip]);

  const togglePlay = () => {
    if (finishedAll) {
      loadClip(0);
      return;
    }
    if (!playerRef.current) return;
    if (playing) playerRef.current.pauseVideo();
    else playerRef.current.playVideo();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'ArrowLeft') goPrev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, goNext, goPrev]);

  async function downloadCurrentClip() {
    if (!currentClip || downloading) return;
    setDownloading(true);
    const API = process.env.NEXT_PUBLIC_API_URL || '';
    const win = getHighlightWindow(currentClip, paddingMode);
    const fallbackWatch = `https://www.youtube.com/watch?v=${currentClip.ytVideoId}&t=${win.startSec}s`;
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
              ytVideoId: currentClip.ytVideoId,
              ytSeconds: currentClip.ytSeconds,
              startSec: win.startSec,
              endSec: win.endSec,
              label: currentClip.label,
              type: currentClip.type,
            },
          ],
          matchTitle,
          clipDuration: win.durationSec,
        }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      const url = buildClipDownloadUrl(API, data.streamUrl || data.url, data.watchUrl || fallbackWatch);
      if (data.fallback) {
        try {
          await navigator.clipboard.writeText(data.watchUrl || fallbackWatch);
        } catch {}
        setClipNotice(`Server MP4 slicer off — exact clip link copied (${formatClipRange(win.startSec, win.endSec)})`);
        window.setTimeout(() => setClipNotice(''), 3800);
        return;
      }
      const a = document.createElement('a');
      a.href = url;
      a.download = `${currentClip.label.replace(/[^a-z0-9]/gi, '_')}_${win.startSec}-${win.endSec}s.mp4`;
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

  if (!clips.length) {
    return (
      <div className="fixed inset-0 z-[200] bg-black flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-4 text-center max-w-sm">
          <div className="w-14 h-14 rounded-2xl bg-white/5 border border-white/15 flex items-center justify-center">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.8">
              <polygon points="5 3 19 12 5 21 5 3" />
            </svg>
          </div>
          <p className="text-white/75 text-sm">No playable YouTube highlight clips were found for this match yet.</p>
          <button onClick={onClose} className="text-white bg-white/15 hover:bg-white/25 px-5 py-2 rounded-lg text-sm font-semibold">
            Close
          </button>
        </div>
      </div>
    );
  }

  const clipPct = Math.max(0, Math.min(100, (elapsed / Math.max(1, activeWindow.durationSec)) * 100));

  return (
    <div className="fixed inset-0 z-[200] bg-[#050608] flex flex-col select-none">
      {/* Top Broadcast Bar */}
      <div className="relative z-20 flex items-center justify-between gap-2 px-3 sm:px-6 h-14 bg-gradient-to-b from-black/90 to-transparent flex-shrink-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          {cfg && (
            <span
              className="hidden sm:inline-block px-2 py-0.5 rounded-[4px] text-[10px] tracking-[0.12em] border flex-shrink-0"
              style={{
                background: 'rgba(10,12,16,0.85)',
                color: cfg.ink,
                borderColor: cfg.border,
                fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
                fontWeight: 700,
              }}
            >
              HIGHLIGHT REEL
            </span>
          )}
          <div className="flex flex-col min-w-0">
            <span className="text-white font-semibold text-sm truncate">{matchTitle}</span>
            <span className="text-white/55 text-[11px] tabular-nums truncate">
              Clip {currentIdx + 1}/{clips.length} · {formatClipRange(activeWindow.startSec, activeWindow.endSec)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
          {currentClip && (
            <>
              <button
                type="button"
                onClick={() => openWhatsAppShare({
                  label: currentClip.label,
                  matchTitle,
                  batter: currentClip.batter,
                  type: currentClip.type,
                  ytVideoId: currentClip.ytVideoId,
                  startSec: activeWindow.startSec,
                  endSec: activeWindow.endSec,
                })}
                title="Share clip on WhatsApp"
                aria-label="Share clip on WhatsApp"
                className="h-9 px-2.5 sm:px-3 rounded-lg bg-[#25D366]/20 hover:bg-[#25D366]/30 border border-[#25D366]/45 flex items-center gap-1.5 text-[#86efac] text-xs font-semibold transition-colors cursor-pointer"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.6 14.1c-.2.6-1.3 1.2-1.9 1.3-.5.1-1.1.1-1.8-.1-.4-.1-1-.3-1.7-.6-3-1.3-4.9-4.3-5.1-4.5-.2-.2-1.2-1.6-1.2-3.1s.8-2.2 1.1-2.5c.3-.3.6-.4.8-.4h.6c.2 0 .4 0 .6.5.2.5.8 1.9.8 2s.1.3 0 .5-.2.3-.3.5l-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.2 1.4 2.6 1.6.3.1.5.1.7-.1s.8-.9 1-1.2c.2-.3.4-.3.7-.2s1.8.8 2.1 1 .5.2.6.4c.1.1.1.8-.1 1.4Z" />
                </svg>
                <span className="hidden sm:inline">WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await shareHighlightNative({
                    label: currentClip.label,
                    matchTitle,
                    batter: currentClip.batter,
                    type: currentClip.type,
                    ytVideoId: currentClip.ytVideoId,
                    startSec: activeWindow.startSec,
                    endSec: activeWindow.endSec,
                  });
                  if (res === 'copied') {
                    setClipNotice('Share caption & link copied — paste on Instagram / WhatsApp!');
                    window.setTimeout(() => setClipNotice(''), 3500);
                  }
                }}
                title="Share clip"
                aria-label="Share clip"
                className="h-9 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 flex items-center gap-1.5 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <circle cx="18" cy="5" r="3" />
                  <circle cx="6" cy="12" r="3" />
                  <circle cx="18" cy="19" r="3" />
                  <line x1="8.6" y1="13.5" x2="15.4" y2="17.5" />
                  <line x1="15.4" y1="6.5" x2="8.6" y2="10.5" />
                </svg>
              </button>
            </>
          )}
          <button
            onClick={downloadCurrentClip}
            disabled={downloading}
            title="Save current clipped moment"
            className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 flex items-center gap-1.5 text-white text-xs font-semibold transition-colors disabled:opacity-50"
          >
            {downloading ? (
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" className="animate-spin">
                <path d="M21 12a9 9 0 1 1-6.219-8.56" />
              </svg>
            ) : (
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
            )}
            <span className="hidden sm:inline">Save Clip</span>
          </button>
          <button
            onClick={onClose}
            aria-label="Close highlight reel"
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white transition-colors"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      </div>

      {/* Main 16:9 Stage (Letterboxed cleanly so YouTube frame never crops batters) */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center px-2 sm:px-6">
        <div
          className="relative w-full max-w-5xl bg-black rounded-xl overflow-hidden border border-white/10 shadow-2xl"
          style={{ aspectRatio: '16/9', maxHeight: '100%', opacity: fade ? 1 : 0, transition: 'opacity 0.18s ease' }}
        >
          <div className={`w-full h-full pointer-events-none transition-opacity duration-200 ${clipReady && !clipBlocked ? 'opacity-100' : 'opacity-0'}`}>
            <div ref={playerHostRef} className="w-full h-full" />
          </div>

          {/* Poster / lock mask hides YouTube start controls and prevents flashing raw live frames */}
          {currentClip && (!clipReady || clipBlocked) && !finishedAll && (
            <div className="absolute inset-0 z-10 bg-black flex items-center justify-center">
              <img
                src={getYtThumbUrl(currentClip.ytVideoId)}
                alt={currentClip.label}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-80"
              />
              <div className="relative z-10 flex flex-col items-center gap-3 px-5 py-4 rounded-xl bg-black/72 border border-white/15 text-center max-w-sm">
                {clipBlocked ? (
                  <>
                    <p className="text-white text-sm font-semibold">
                      {matchEnded
                        ? 'Recorded clip still processing on YouTube — try again shortly'
                        : 'Stream still live — clip unlocks when broadcast ends'}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => loadClip(currentIdx)}
                        className="px-4 py-1.5 rounded-lg bg-white text-black text-xs font-bold cursor-pointer"
                      >
                        Retry Clip
                      </button>
                      {currentIdx + 1 < clips.length && (
                        <button
                          type="button"
                          onClick={goNext}
                          className="px-4 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold border border-white/20 cursor-pointer"
                        >
                          Next Clip
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <span className="w-7 h-7 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                    <span className="text-white/85 text-xs font-semibold tabular-nums">
                      Loading clip {formatClipRange(activeWindow.startSec, activeWindow.endSec)}…
                    </span>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Subtle Broadcast Lower-Third Bug */}
          {cfg && currentClip && showBug && !finishedAll && (
            <div className="pointer-events-none absolute top-4 left-4 flex items-center gap-2 bg-black/80 border border-white/15 rounded-lg px-3 py-1.5">
              <span className="w-2 h-2 rounded-full" style={{ background: cfg.solid }} />
              <span
                className="text-xs tracking-[0.12em]"
                style={{
                  color: cfg.ink,
                  fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
                  fontWeight: 700,
                }}
              >
                {cfg.label}
              </span>
              <span className="text-white/40">|</span>
              <span className="text-white text-xs font-semibold truncate max-w-[200px]">
                {currentClip.batter || currentClip.label}
              </span>
            </div>
          )}

          {/* End of Reel Overlay */}
          {finishedAll && (
            <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center gap-4 p-6 text-center">
              <span
                className="text-xs tracking-[0.18em] text-[var(--gc-ochre-ink)]"
                style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
              >
                HIGHLIGHT REEL COMPLETE
              </span>
              <p className="text-white text-2xl font-bold">{matchTitle}</p>
              <p className="text-white/60 text-sm">{clips.length} exact match moments played</p>
              <div className="flex items-center gap-3 mt-1">
                <button
                  onClick={() => loadClip(0)}
                  className="px-5 py-2.5 rounded-lg bg-[var(--gc-ochre)] text-black font-bold text-xs flex items-center gap-1.5"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                    <path d="M3 3v5h5" />
                  </svg>
                  Replay All Clips
                </button>
                <button
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold text-xs border border-white/20"
                >
                  Back to Highlights
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Reel Controls + Thumbnail Strip */}
      <div className="relative z-20 px-4 sm:px-6 pt-3 pb-5 bg-gradient-to-t from-black via-black/95 to-transparent flex flex-col gap-3 flex-shrink-0 max-w-5xl w-full mx-auto">
        {clipNotice && (
          <div className="px-3 py-2 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-semibold text-center">
            {clipNotice}
          </div>
        )}
        {/* Segmented Progress Bar */}
        <div className="flex gap-1">
          {clips.map((c, i) => {
            const cCfg = getCfg(c.type);
            return (
              <button
                key={c.id}
                onClick={() => loadClip(i)}
                aria-label={`Jump to clip ${i + 1}: ${c.label}`}
                className="flex-1 h-1.5 rounded-full overflow-hidden bg-white/15 relative"
              >
                <div
                  className="absolute inset-y-0 left-0 rounded-full"
                  style={{
                    width: i < currentIdx ? '100%' : i === currentIdx ? `${finishedAll ? 100 : clipPct}%` : '0%',
                    background: cCfg.solid,
                    transition: i === currentIdx ? 'width 0.14s linear' : 'width 0.2s',
                  }}
                />
              </button>
            );
          })}
        </div>

        {/* Info + Playback Row */}
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {cfg && (
              <span
                className="px-2 py-0.5 rounded-[4px] text-[10px] tracking-[0.1em] border flex-shrink-0"
                style={{
                  background: cfg.bg,
                  color: cfg.ink,
                  borderColor: cfg.border,
                  fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
                  fontWeight: 700,
                }}
              >
                {cfg.label}
              </span>
            )}
            <span className="text-white text-sm font-semibold truncate">{currentClip?.label}</span>
            <span className="text-white/50 text-xs tabular-nums flex-shrink-0 hidden sm:inline">
              {formatTime(elapsed)} / {formatTime(activeWindow.durationSec)}
            </span>
          </div>

          {/* Transport Controls */}
          <div className="flex items-center gap-2.5">
            <button
              onClick={goPrev}
              disabled={currentIdx === 0}
              aria-label="Previous clip"
              className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-25 flex items-center justify-center text-white border border-white/10 transition-colors"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>

            <button
              onClick={togglePlay}
              aria-label={playing ? 'Pause' : 'Play'}
              className="w-11 h-11 rounded-full flex items-center justify-center text-black transition-transform active:scale-95"
              style={{ background: cfg?.solid || 'var(--gc-ochre)' }}
            >
              {playing ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="6" y="4" width="4" height="16" rx="1" />
                  <rect x="14" y="4" width="4" height="16" rx="1" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" className="ml-0.5">
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
              )}
            </button>

            <button
              onClick={goNext}
              disabled={currentIdx >= clips.length - 1 && finishedAll}
              aria-label="Next clip"
              className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-25 flex items-center justify-center text-white border border-white/10 transition-colors"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </div>

          {/* Clip Cut Length Selector */}
          <div className="flex items-center gap-1 bg-white/5 border border-white/10 p-1 rounded-lg">
            {([
              { key: 'tight', label: 'Tight' },
              { key: 'standard', label: 'Standard' },
              { key: 'extended', label: 'Long' },
            ] as const).map((m) => (
              <button
                key={m.key}
                onClick={() => changePadding(m.key)}
                className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors ${
                  paddingMode === m.key
                    ? 'bg-white text-black'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Broadcast Thumbnail Queue Strip */}
        <div className="flex gap-2.5 overflow-x-auto py-1 no-scrollbar">
          {clips.map((h, i) => {
            const active = i === currentIdx;
            const win = getHighlightWindow(h, paddingMode);
            const hCfg = getCfg(h.type);
            return (
              <button
                key={h.id}
                type="button"
                onClick={() => loadClip(i)}
                aria-label={`${h.label} (${formatTime(win.durationSec)})`}
                className={`group relative flex-shrink-0 w-[132px] aspect-video rounded-lg overflow-hidden bg-[#10141c] cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${
                  active
                    ? 'ring-2 ring-white scale-[1.03] opacity-100'
                    : 'opacity-65 hover:opacity-100 border border-white/10'
                }`}
              >
                <img
                  src={getYtThumbUrl(h.ytVideoId, 'mqdefault')}
                  alt={h.label}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                <div className="pointer-events-none absolute inset-x-1.5 bottom-1 flex items-center justify-between gap-1 text-[10px] font-bold">
                  <span style={{ color: hCfg.ink }}>{hCfg.label}</span>
                  <span className="text-white/90 tabular-nums">{formatTime(win.durationSec)}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
