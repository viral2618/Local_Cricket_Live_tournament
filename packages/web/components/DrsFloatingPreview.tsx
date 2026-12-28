'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { DrsDecision, DrsReviewPublic } from '@/components/DrsOverlay';
import { buildClipEmbedUrl, ensureYouTubeIframeApi, getYtThumbUrl } from '@/lib/highlightClip';

const DISPLAY = 'var(--font-gc-display), "Barlow Condensed", "Arial Narrow", sans-serif';
const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const TYPE_LABEL: Record<string, string> = {
  run_out: 'RUN OUT',
  stumping: 'STUMPING',
  caught: 'CAUGHT',
  lbw: 'LBW',
  boundary: 'BOUNDARY CHECK',
};

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}

interface DrsFloatingPreviewProps {
  review: DrsReviewPublic;
  reviewsLeft?: { home: number; away: number };
  mode: 'viewer' | 'scorer';
  hasRightRail?: boolean;
  fallbackYtVideoId?: string | null;
  myVote?: 'out' | 'not_out';
  onVote?: (choice: 'out' | 'not_out') => void;
  onDecision?: (decision: DrsDecision) => void;
  onCancel?: () => void;
  onDismiss?: () => void;
  onReplayMainPlayer?: (startSec: number, endSec: number, rate: number) => void;
  onBackToLive?: () => void;
}

export default function DrsFloatingPreview({
  review,
  reviewsLeft,
  mode,
  hasRightRail = false,
  fallbackYtVideoId,
  myVote,
  onVote,
  onDecision,
  onCancel,
  onDismiss,
  onReplayMainPlayer,
  onBackToLive,
}: DrsFloatingPreviewProps) {
  const [minimized, setMinimized] = useState(false);
  const [dockSide, setDockSide] = useState<'right' | 'left'>('right');
  const [speed, setSpeed] = useState<number>(0.5);
  const [loop, setLoop] = useState<boolean>(true);
  const [muted, setMuted] = useState<boolean>(true);
  const [paused, setPaused] = useState<boolean>(false);
  const [clipSec, setClipSec] = useState<number>(0);
  const [frameLocked, setFrameLocked] = useState<boolean>(false);
  const [clipBlocked, setClipBlocked] = useState<boolean>(false);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [useIframeFallback, setUseIframeFallback] = useState<boolean>(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const playerHostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<any>(null);
  const lastLoopSeekAtRef = useRef<number>(0);
  const seekRetriesRef = useRef<number>(0);
  const frameLockedRef = useRef<boolean>(false);
  const speedAppliedOnPlayRef = useRef<number | null>(null);
  const speedRef = useRef(speed);
  const mutedRef = useRef(muted);
  const loopRef = useRef(loop);
  const pausedRef = useRef(paused);
  const effectiveWinRef = useRef<{ startSec: number; endSec: number; durationSec: number } | null>(null);

  useEffect(() => { speedRef.current = speed; }, [speed]);
  useEffect(() => { mutedRef.current = muted; }, [muted]);
  useEffect(() => { loopRef.current = loop; }, [loop]);
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  useEffect(() => { frameLockedRef.current = frameLocked; }, [frameLocked]);

  const ytVideoId = useMemo(() => {
    const raw = (review.ytVideoId || fallbackYtVideoId || '').trim();
    return YT_ID_RE.test(raw) ? raw : null;
  }, [review.ytVideoId, fallbackYtVideoId]);

  const clipWin = useMemo(() => {
    if (
      typeof review.clipStartSec === 'number' &&
      typeof review.clipEndSec === 'number' &&
      Number.isFinite(review.clipStartSec) &&
      Number.isFinite(review.clipEndSec) &&
      review.clipEndSec > review.clipStartSec
    ) {
      const startSec = Math.max(0, Math.floor(review.clipStartSec));
      const endSec = Math.ceil(review.clipEndSec);
      return { startSec, endSec, durationSec: Math.max(3, endSec - startSec) };
    }
    if (typeof review.ytSeconds === 'number' && Number.isFinite(review.ytSeconds) && review.ytSeconds >= 0) {
      const startSec = Math.max(0, Math.floor(review.ytSeconds) - 5);
      return { startSec, endSec: startSec + 10, durationSec: 10 };
    }
    return null;
  }, [review.clipStartSec, review.clipEndSec, review.ytSeconds]);

  effectiveWinRef.current = clipWin;

  const cmdYt = (func: string, args: unknown[] = []) => {
    if (!useIframeFallback && playerRef.current) {
      try {
        const p = playerRef.current;
        if (typeof p[func] === 'function') {
          p[func](...args);
          return;
        }
      } catch {}
    }
    try {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*',
      );
    } catch {}
  };

  const applyEffectiveWindow = (rawDuration: number) => {
    if (!clipWin) return clipWin;
    let startSec = clipWin.startSec;
    let endSec = clipWin.endSec;
    // On live broadcasts, clamp window dynamically inside YouTube's seekable DVR duration
    if (Number.isFinite(rawDuration) && rawDuration > 8) {
      if (startSec > rawDuration - 3) {
        startSec = Math.max(0, Math.floor(rawDuration - 8));
      }
      if (endSec > rawDuration - 0.5) {
        endSec = Math.max(startSec + 3, Math.floor(rawDuration - 0.5));
      }
    }
    const next = { startSec, endSec, durationSec: Math.max(3, endSec - startSec) };
    effectiveWinRef.current = next;
    return next;
  };

  // Mount dedicated YT.Player for live DVR / VOD DRS review clip with buffer-aware locking
  useEffect(() => {
    if (!ytVideoId || !clipWin || minimized || useIframeFallback) return;
    let cancelled = false;
    let pollId: number | null = null;

    lastLoopSeekAtRef.current = 0;
    seekRetriesRef.current = 0;
    speedAppliedOnPlayRef.current = null;
    frameLockedRef.current = false;
    effectiveWinRef.current = clipWin;
    setFrameLocked(false);
    setClipBlocked(false);
    setClipSec(0);
    setPaused(false);
    const mountedAt = Date.now();

    const destroyPlayer = () => {
      if (pollId) {
        window.clearInterval(pollId);
        pollId = null;
      }
      try { playerRef.current?.destroy?.(); } catch {}
      playerRef.current = null;
      if (playerHostRef.current) playerHostRef.current.innerHTML = '';
    };

    const applyAudioAndSpeed = (player: any) => {
      try {
        if (speedAppliedOnPlayRef.current !== speedRef.current) {
          speedAppliedOnPlayRef.current = speedRef.current;
          player.setPlaybackRate?.(speedRef.current);
        }
        if (mutedRef.current) player.mute?.();
        else {
          player.unMute?.();
          player.setVolume?.(100);
        }
      } catch {}
    };

    const startPoll = (player: any) => {
      if (pollId) window.clearInterval(pollId);
      pollId = window.setInterval(() => {
        if (cancelled || !player?.getCurrentTime) return;
        const pState = typeof player.getPlayerState === 'function' ? player.getPlayerState() : 1;
        const dur = typeof player.getDuration === 'function' ? Number(player.getDuration()) || 0 : 0;
        const win = applyEffectiveWindow(dur) || clipWin;
        const rawTime = Number(player.getCurrentTime()) || 0;
        const nowMs = Date.now();
        const isLoading = pState === -1 || pState === 3 || pState === 5;

        const lowerBound = Math.max(0, win.startSec - 1.5);
        const upperBound = win.endSec + 1.2;

        if (!frameLockedRef.current) {
          if (nowMs - mountedAt < 350 && rawTime === 0 && win.startSec > 2) return;
          const inside = rawTime >= lowerBound && rawTime < win.endSec - 0.25;
          if (inside && (pState === 1 || pState === 2 || nowMs - mountedAt > 600)) {
            frameLockedRef.current = true;
            seekRetriesRef.current = 0;
            setClipBlocked(false);
            setFrameLocked(true);
            applyAudioAndSpeed(player);
            setClipSec(Math.max(0, Math.min(win.durationSec, rawTime - win.startSec)));
          } else if (isLoading && nowMs - mountedAt < 16000) {
            // Never abort or fail while YouTube DVR is buffering
            return;
          } else if (nowMs - lastLoopSeekAtRef.current > 1500) {
            lastLoopSeekAtRef.current = nowMs;
            if (seekRetriesRef.current < 6) {
              seekRetriesRef.current += 1;
              try {
                player.seekTo(win.startSec, true);
                player.playVideo();
                applyAudioAndSpeed(player);
              } catch {}
            } else if (nowMs - mountedAt >= 16000) {
              try { player.pauseVideo(); } catch {}
              setPaused(true);
              setClipBlocked(true);
            }
          }
          return;
        }

        // Strict active playback window guard
        if (rawTime < lowerBound || rawTime > upperBound) {
          if (isLoading && nowMs - lastLoopSeekAtRef.current < 10000) return;
          if (nowMs - lastLoopSeekAtRef.current > 1200) {
            lastLoopSeekAtRef.current = nowMs;
            if (seekRetriesRef.current < 5) {
              seekRetriesRef.current += 1;
              frameLockedRef.current = false;
              setFrameLocked(false);
              try {
                player.seekTo(win.startSec, true);
                player.playVideo();
                applyAudioAndSpeed(player);
              } catch {}
            } else {
              try { player.pauseVideo(); } catch {}
              setPaused(true);
              setClipBlocked(true);
            }
          }
          return;
        }

        const rel = Math.max(0, Math.min(win.durationSec, rawTime - win.startSec));
        setClipSec(rel);

        if (rawTime >= win.endSec - 0.15 && !pausedRef.current) {
          if (loopRef.current && review.phase === 'reviewing') {
            if (nowMs - lastLoopSeekAtRef.current > 900) {
              lastLoopSeekAtRef.current = nowMs;
              try {
                player.seekTo(win.startSec, true);
                player.playVideo();
                applyAudioAndSpeed(player);
              } catch {}
              setClipSec(0);
            }
          } else {
            try { player.pauseVideo(); } catch {}
            setPaused(true);
            setClipSec(win.durationSec);
          }
        }
      }, 200);
    };

    ensureYouTubeIframeApi().then((ok) => {
      if (cancelled) return;
      if (!ok || !(window as any).YT?.Player || !playerHostRef.current) {
        setUseIframeFallback(true);
        return;
      }

      destroyPlayer();
      const mountEl = document.createElement('div');
      mountEl.className = 'w-full h-full';
      playerHostRef.current.appendChild(mountEl);

      try {
        const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
        playerRef.current = new (window as any).YT.Player(mountEl, {
          videoId: ytVideoId,
          playerVars: {
            autoplay: 1,
            mute: mutedRef.current ? 1 : 0,
            start: clipWin.startSec,
            end: clipWin.endSec,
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
              const dur = typeof e.target.getDuration === 'function' ? Number(e.target.getDuration()) || 0 : 0;
              const win = applyEffectiveWindow(dur) || clipWin;
              try {
                if (mutedRef.current) e.target.mute();
                e.target.seekTo(win.startSec, true);
                e.target.playVideo();
                applyAudioAndSpeed(e.target);
              } catch {}
              startPoll(e.target);
            },
            onError: () => {
              if (cancelled) return;
              destroyPlayer();
              setClipBlocked(true);
            },
            onStateChange: (e: any) => {
              if (cancelled) return;
              const YTState = (window as any).YT?.PlayerState;
              if (!YTState) return;
              const dur = typeof e.target.getDuration === 'function' ? Number(e.target.getDuration()) || 0 : 0;
              const win = applyEffectiveWindow(dur) || clipWin;
              if (e.data === YTState.CUED) {
                try {
                  e.target.seekTo(win.startSec, true);
                  e.target.playVideo();
                } catch {}
              } else if (e.data === YTState.PLAYING) {
                setPaused(false);
                applyAudioAndSpeed(e.target);
                const t = Number(e.target.getCurrentTime?.()) || 0;
                if (t >= Math.max(0, win.startSec - 1.5) && t < win.endSec - 0.25) {
                  frameLockedRef.current = true;
                  seekRetriesRef.current = 0;
                  setClipBlocked(false);
                  setFrameLocked(true);
                  setClipSec(Math.max(0, Math.min(win.durationSec, t - win.startSec)));
                } else {
                  try { e.target.seekTo(win.startSec, true); } catch {}
                }
              } else if (e.data === YTState.PAUSED) {
                setPaused(true);
              } else if (e.data === YTState.ENDED) {
                if (!frameLockedRef.current && Date.now() - mountedAt < 2500) return;
                if (loopRef.current && review.phase === 'reviewing') {
                  try {
                    e.target.seekTo(win.startSec, true);
                    e.target.playVideo();
                  } catch {}
                  setClipSec(0);
                } else {
                  setPaused(true);
                  setClipSec(win.durationSec);
                }
              }
            },
          },
        });
      } catch {
        destroyPlayer();
        setUseIframeFallback(true);
      }
    });

    return () => {
      cancelled = true;
      destroyPlayer();
    };
  }, [ytVideoId, clipWin, minimized, review.id, review.phase, reloadNonce, useIframeFallback]);

  // Fallback iframe postMessage handshake when YT IFrame JS script isn't available
  useEffect(() => {
    if (!ytVideoId || !clipWin || minimized || !useIframeFallback) return;
    frameLockedRef.current = false;
    setFrameLocked(false);
    setClipBlocked(false);
    const mountedAt = Date.now();
    const sendInit = () => {
      const w = iframeRef.current?.contentWindow;
      if (!w) return;
      try { w.postMessage(JSON.stringify({ event: 'listening', id: 2, channel: 'widget' }), '*'); } catch {}
      cmdYt('seekTo', [clipWin.startSec, true]);
      cmdYt('playVideo', []);
    };
    const onMsg = (e: MessageEvent) => {
      if (!iframeRef.current || e.source !== iframeRef.current.contentWindow) return;
      let d: any = e.data;
      if (typeof d === 'string') {
        try { d = JSON.parse(d); } catch { return; }
      }
      const info = d?.info || (d?.event === 'infoDelivery' ? d.info : null);
      if (!info) return;
      const dur = typeof info.duration === 'number' ? info.duration : 0;
      const win = applyEffectiveWindow(dur) || clipWin;
      if (typeof info.currentTime === 'number' && Number.isFinite(info.currentTime)) {
        const rawTime = info.currentTime;
        if (rawTime >= Math.max(0, win.startSec - 1.5) && rawTime <= win.endSec + 1) {
          if (!frameLockedRef.current) {
            frameLockedRef.current = true;
            setFrameLocked(true);
            setClipBlocked(false);
          }
          setClipSec(Math.max(0, Math.min(win.durationSec, rawTime - win.startSec)));
          if (rawTime >= win.endSec - 0.15 && !pausedRef.current) {
            if (loopRef.current && review.phase === 'reviewing') {
              cmdYt('seekTo', [win.startSec, true]);
            } else {
              cmdYt('pauseVideo', []);
              setPaused(true);
            }
          }
        } else if (Date.now() - mountedAt > 1200) {
          cmdYt('seekTo', [win.startSec, true]);
        }
      }
    };
    window.addEventListener('message', onMsg);
    const t1 = window.setTimeout(sendInit, 450);
    const t2 = window.setTimeout(sendInit, 1300);
    const poll = window.setInterval(() => cmdYt('getCurrentTime', []), 250);
    return () => {
      window.removeEventListener('message', onMsg);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearInterval(poll);
    };
  }, [ytVideoId, clipWin, minimized, useIframeFallback, review.id, review.phase, reloadNonce]);

  // Apply speed & mute immediately on control change
  useEffect(() => {
    speedAppliedOnPlayRef.current = speed;
    cmdYt('setPlaybackRate', [speed]);
    if (muted) cmdYt('mute', []);
    else {
      cmdYt('unMute', []);
      cmdYt('setVolume', [100]);
    }
  }, [speed, muted]);

  const totalVotes = review.votes.out + review.votes.notOut;
  const outPct = totalVotes > 0 ? Math.round((review.votes.out / totalVotes) * 100) : 50;
  const notOutPct = totalVotes === 0 ? 50 : 100 - outPct;

  const embedSrc = useMemo(() => {
    if (!ytVideoId || !clipWin) return '';
    return buildClipEmbedUrl(ytVideoId, clipWin.startSec, clipWin.endSec, {
      muted: mutedRef.current,
      autoplay: true,
      controls: false,
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
    });
  }, [ytVideoId, clipWin]);

  const replayClip = () => {
    const activeWin = effectiveWinRef.current || clipWin;
    setPaused(false);
    setClipBlocked(false);
    seekRetriesRef.current = 0;
    setClipSec(0);
    if (ytVideoId && activeWin) {
      if (!frameLockedRef.current || clipBlocked) {
        setReloadNonce((n) => n + 1);
      } else {
        cmdYt('seekTo', [activeWin.startSec, true]);
        cmdYt('setPlaybackRate', [speed]);
        cmdYt('playVideo', []);
      }
    }
    if (activeWin && onReplayMainPlayer) {
      onReplayMainPlayer(activeWin.startSec, activeWin.endSec, speed);
    }
  };

  const togglePlayPause = () => {
    const activeWin = effectiveWinRef.current || clipWin;
    if (!ytVideoId || !activeWin) return;
    if (clipSec >= activeWin.durationSec - 0.15) {
      replayClip();
      return;
    }
    if (paused) {
      setPaused(false);
      cmdYt('setPlaybackRate', [speed]);
      cmdYt('playVideo', []);
    } else {
      setPaused(true);
      cmdYt('pauseVideo', []);
    }
  };

  const nudgeClip = (deltaSec: number) => {
    const activeWin = effectiveWinRef.current || clipWin;
    if (!ytVideoId || !activeWin) return;
    const nextRel = Math.max(0, Math.min(activeWin.durationSec - 0.25, clipSec + deltaSec));
    setClipSec(nextRel);
    cmdYt('seekTo', [activeWin.startSec + nextRel, true]);
  };

  const scrubClip = (nextRel: number) => {
    const activeWin = effectiveWinRef.current || clipWin;
    if (!ytVideoId || !activeWin) return;
    const clamped = Math.max(0, Math.min(activeWin.durationSec - 0.2, nextRel));
    setClipSec(clamped);
    cmdYt('seekTo', [activeWin.startSec + clamped, true]);
  };

  const progressPct = clipWin ? Math.max(0, Math.min(100, (clipSec / clipWin.durationSec) * 100)) : 0;

  // Safe positioning: clears mobile gc-dock + safe-area inset AND desktop Watch chat rail
  const posBase =
    'fixed bottom-[calc(92px+env(safe-area-inset-bottom,0px))] lg:bottom-5 z-[185]';
  const sidePos =
    dockSide === 'left'
      ? 'left-2.5 sm:left-5'
      : hasRightRail
        ? 'right-2.5 sm:right-5 lg:right-[356px] xl:right-[388px]'
        : 'right-2.5 sm:right-5';

  if (minimized) {
    return (
      <button
        type="button"
        onClick={() => setMinimized(false)}
        className={`${posBase} ${sidePos} gc-low-drs-surface max-w-[calc(100vw-20px)] flex items-center gap-2 rounded-full border border-[#f3c53a]/70 bg-[#090d1a]/95 px-3.5 py-2 text-xs font-bold text-white shadow-[0_14px_38px_rgba(0,0,0,0.68)] backdrop-blur-md cursor-pointer hover:brightness-110 transition-all`}
      >
        <span className="w-2 h-2 rounded-full bg-[#ff5a45] animate-pulse shrink-0" />
        <span className="uppercase tracking-[0.06em] whitespace-nowrap" style={{ fontFamily: DISPLAY }}>
          DRS Preview
        </span>
        {clipWin && (
          <span className="text-[10.5px] font-mono text-[#f3c53a] tabular-nums whitespace-nowrap">
            {fmtSec(clipWin.startSec)}–{fmtSec(clipWin.endSec)}
          </span>
        )}
      </button>
    );
  }

  return (
    <aside
      aria-label="Floating DRS review preview"
      className={`${posBase} ${
        dockSide === 'left'
          ? 'left-2.5 right-2.5 mx-auto sm:mx-0 sm:right-auto sm:left-5'
          : hasRightRail
            ? 'left-2.5 right-2.5 mx-auto sm:mx-0 sm:left-auto sm:right-5 lg:right-[356px] xl:right-[388px]'
            : 'left-2.5 right-2.5 mx-auto sm:mx-0 sm:left-auto sm:right-5'
      } gc-low-drs-surface w-auto max-w-[360px] sm:w-[356px] max-h-[calc(100dvh-116px-env(safe-area-inset-bottom,0px))] lg:max-h-[calc(100dvh-40px)] flex flex-col rounded-2xl border border-[#f3c53a]/60 bg-[#090d1a]/96 backdrop-blur-xl shadow-[0_24px_64px_rgba(0,0,0,0.82)] overflow-hidden text-white`}
    >
      {/* Sticky header — never scrolled out or hidden */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 bg-gradient-to-r from-[#5a1618] via-[#2a1220] to-[#0b1020] border-b border-white/12">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-[#ff5a45] animate-pulse shrink-0" />
          <span
            className="text-[12.5px] font-bold uppercase tracking-[0.08em] text-white truncate"
            style={{ fontFamily: DISPLAY }}
          >
            {mode === 'scorer' ? 'Admin DRS' : 'Third Umpire'} · {TYPE_LABEL[review.type] || review.type}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setDockSide((s) => (s === 'right' ? 'left' : 'right'))}
            className="hidden sm:inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/12 hover:bg-white/25 text-white text-[11px] font-bold leading-none cursor-pointer"
            title={dockSide === 'right' ? 'Move preview to left' : 'Move preview to right'}
            aria-label="Move DRS preview side"
          >
            ⇄
          </button>
          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/12 hover:bg-white/25 text-white text-[13px] font-bold leading-none cursor-pointer"
            title="Minimize preview"
            aria-label="Minimize DRS preview"
          >
            –
          </button>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/12 hover:bg-white/25 text-white text-[12px] font-bold leading-none cursor-pointer"
              title="Close preview"
              aria-label="Close DRS preview"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* Scrollable body so landscape / short phones never clip controls */}
      <div className="overflow-y-auto overscroll-contain flex flex-col">
        {/* Strictly-Locked Clipped Review Video Preview (zero YouTube controls / zero live leakage) */}
        {ytVideoId && clipWin ? (
          <div className="shrink-0 border-b border-white/12 bg-black">
            <div className="relative w-full aspect-video bg-black overflow-hidden">
              {useIframeFallback ? (
                <iframe
                  key={`${review.id}-${reloadNonce}`}
                  ref={iframeRef}
                  src={embedSrc}
                  title={`DRS Review Clip ${fmtSec(clipWin.startSec)}-${fmtSec(clipWin.endSec)}`}
                  allow="autoplay; encrypted-media; picture-in-picture"
                  className={`w-full h-full border-0 pointer-events-none transition-opacity duration-200 ${
                    frameLocked && !clipBlocked ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              ) : (
                <div
                  ref={playerHostRef}
                  className={`w-full h-full pointer-events-none transition-opacity duration-200 ${
                    frameLocked && !clipBlocked ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              )}
              {/* Mask overlay hides start controls & prevents flashing raw live video while locking window */}
              {(!frameLocked || clipBlocked) && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-black">
                  <img
                    src={getYtThumbUrl(ytVideoId)}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-55"
                  />
                  <div className="relative z-10 flex flex-col items-center gap-2 px-3 py-2.5 rounded-xl bg-black/78 border border-white/15 text-center max-w-[85%]">
                    {clipBlocked ? (
                      <>
                        <span className="text-[11px] font-semibold text-white leading-snug">
                          Could not lock live DVR clip — retry or watch on main feed
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap justify-center">
                          <button
                            type="button"
                            onClick={replayClip}
                            className="h-7 px-3 rounded-lg bg-[#f3c53a] text-[#111524] text-[10.5px] font-bold cursor-pointer"
                          >
                            Retry Clip
                          </button>
                          {onReplayMainPlayer && (
                            <button
                              type="button"
                              onClick={() => onReplayMainPlayer(clipWin.startSec, clipWin.endSec, speed)}
                              className="h-7 px-2.5 rounded-lg bg-white/15 text-white border border-white/25 text-[10.5px] font-semibold cursor-pointer"
                            >
                              Main Player
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        <span className="w-5 h-5 rounded-full border-2 border-white/30 border-t-[#f3c53a] animate-spin" />
                        <span className="text-[10.5px] font-semibold text-[#f3c53a] tabular-nums">
                          Locking DRS clip {fmtSec(clipWin.startSec)}–{fmtSec(clipWin.endSec)}…
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )}
              {/* Non-colliding top badge strip */}
              <div className="pointer-events-none absolute inset-x-2 top-2 z-20 flex items-center justify-between gap-2">
                <div className="min-w-0 max-w-[calc(100%-52px)] flex items-center gap-1 rounded-md bg-black/82 border border-[#f3c53a]/45 px-2 py-0.5 text-[10px] font-bold text-[#f3c53a] tabular-nums">
                  <span className="truncate">{review.incidentLabel || 'REVIEW CLIP'}</span>
                  <span className="shrink-0">·</span>
                  <span className="shrink-0">{fmtSec(clipWin.startSec)}–{fmtSec(clipWin.endSec)}</span>
                </div>
                <div className="shrink-0 rounded-md bg-black/82 border border-white/15 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                  {paused ? 'PAUSE' : `${speed}x`}
                </div>
              </div>
              {/* Bottom progress rail */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-1 bg-white/20">
                <div
                  className="h-full bg-[#f3c53a] transition-[width] duration-150 ease-linear"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {/* Event-only scrubber restricted strictly to [startSec, endSec] */}
            <div className="flex items-center gap-2 px-2.5 py-1.5 bg-[#0b1020]">
              <span className="text-[10px] font-mono text-white/70 tabular-nums shrink-0">
                {fmtSec(clipWin.startSec)}
              </span>
              <input
                type="range"
                min={0}
                max={clipWin.durationSec}
                step={0.1}
                value={Math.min(clipWin.durationSec, clipSec)}
                onChange={(e) => scrubClip(Number(e.target.value))}
                aria-label="Scrub within DRS event clip"
                className="flex-1 h-1.5 accent-[#f3c53a] cursor-pointer"
              />
              <span className="text-[10px] font-mono text-white/70 tabular-nums shrink-0">
                {fmtSec(clipWin.endSec)}
              </span>
            </div>
          </div>
        ) : (
          <div className="px-3 py-2.5 border-b border-white/12 bg-[#0e1426] flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <p className="text-[11.5px] font-semibold text-[#f3c53a] truncate">
                {review.incidentLabel || 'Live DRS Review'}
              </p>
              <p className="text-[10.5px] text-white/75 tabular-nums">
                {clipWin
                  ? `Moment: ${fmtSec(clipWin.startSec)}–${fmtSec(clipWin.endSec)}`
                  : 'Stream clip timestamp unavailable'}
              </p>
            </div>
            {clipWin && onReplayMainPlayer && (
              <button
                type="button"
                onClick={replayClip}
                className="h-7 px-2.5 rounded-lg bg-[#f3c53a] text-[#111524] text-[10.5px] font-bold shrink-0 cursor-pointer"
              >
                Replay
              </button>
            )}
          </div>
        )}

        {/* Controls & poll body */}
        <div className="p-2.5 flex flex-col gap-2">
          {review.note && (
            <p className="text-[11px] text-white/85 leading-snug line-clamp-2 break-words">{review.note}</p>
          )}

          {/* Speed / Loop / Replay controls — wrap cleanly on 320px */}
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={replayClip}
              className="h-7 px-2.5 rounded-lg bg-[#f3c53a] text-[#111524] text-[10.5px] font-bold shrink-0 cursor-pointer hover:brightness-110"
            >
              Replay
            </button>
            {[0.25, 0.5, 1].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setSpeed(r);
                  cmdYt('setPlaybackRate', [r]);
                  if (clipWin && onReplayMainPlayer && mode === 'viewer') {
                    onReplayMainPlayer(clipWin.startSec, clipWin.endSec, r);
                  }
                }}
                className={`h-7 px-2 rounded-lg text-[10.5px] font-bold border shrink-0 cursor-pointer transition-colors ${
                  speed === r
                    ? 'bg-white text-[#0b1020] border-white'
                    : 'bg-white/12 text-white/90 border-white/20 hover:bg-white/22'
                }`}
              >
                {r}x
              </button>
            ))}
            {ytVideoId && clipWin && (
              <>
                <button
                  type="button"
                  onClick={togglePlayPause}
                  className="h-7 px-2 rounded-lg bg-white/12 hover:bg-white/22 border border-white/20 text-white text-[10.5px] font-bold shrink-0 cursor-pointer"
                >
                  {paused ? 'Play' : 'Pause'}
                </button>
                <button
                  type="button"
                  onClick={() => nudgeClip(-1)}
                  className="h-7 px-1.5 rounded-lg bg-white/12 hover:bg-white/22 border border-white/20 text-white/90 text-[10.5px] font-bold shrink-0 cursor-pointer tabular-nums"
                  title="Step back 1 second"
                >
                  -1s
                </button>
                <button
                  type="button"
                  onClick={() => nudgeClip(1)}
                  className="h-7 px-1.5 rounded-lg bg-white/12 hover:bg-white/22 border border-white/20 text-white/90 text-[10.5px] font-bold shrink-0 cursor-pointer tabular-nums"
                  title="Step forward 1 second"
                >
                  +1s
                </button>
                <button
                  type="button"
                  onClick={() => setLoop((v) => !v)}
                  className={`h-7 px-2 rounded-lg text-[10.5px] font-bold border shrink-0 cursor-pointer ${
                    loop
                      ? 'bg-[#f3c53a]/25 text-[#f3c53a] border-[#f3c53a]/65'
                      : 'bg-white/12 text-white/80 border-white/20'
                  }`}
                >
                  Loop
                </button>
                <button
                  type="button"
                  onClick={() => setMuted((v) => !v)}
                  className="h-7 px-2 rounded-lg bg-white/12 hover:bg-white/22 border border-white/20 text-white/90 text-[10.5px] font-semibold shrink-0 cursor-pointer"
                >
                  {muted ? 'Unmute' : 'Mute'}
                </button>
                <span className="text-[10px] font-mono text-white/75 tabular-nums ml-auto shrink-0">
                  {clipSec.toFixed(1)}s/{clipWin.durationSec}s
                </span>
              </>
            )}
          </div>

          {/* Live Fan Poll Bar */}
          <div className="flex flex-col gap-1">
            {mode === 'viewer' && onVote && review.phase === 'reviewing' ? (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onVote('out')}
                  className={`min-h-[34px] rounded-lg border text-[11px] font-bold flex items-center justify-between px-2.5 cursor-pointer transition-all ${
                    myVote === 'out'
                      ? 'bg-[#e8452c] border-[#ff9b8e] text-white'
                      : 'bg-[#e8452c]/25 border-[#e8452c]/55 text-[#ffd0c8] hover:bg-[#e8452c]/40'
                  }`}
                >
                  <span>OUT</span>
                  <span className="tabular-nums">{outPct}%</span>
                </button>
                <button
                  type="button"
                  onClick={() => onVote('not_out')}
                  className={`min-h-[34px] rounded-lg border text-[11px] font-bold flex items-center justify-between px-2.5 cursor-pointer transition-all ${
                    myVote === 'not_out'
                      ? 'bg-[#1f9d63] border-[#6ee0a0] text-white'
                      : 'bg-[#1f9d63]/25 border-[#1f9d63]/55 text-[#c2f7da] hover:bg-[#1f9d63]/40'
                  }`}
                >
                  <span>NOT OUT</span>
                  <span className="tabular-nums">{notOutPct}%</span>
                </button>
              </div>
            ) : null}

            <div className="h-1.5 w-full rounded-full overflow-hidden bg-white/15 flex">
              <div className="h-full bg-[#ff5a45] transition-all duration-300" style={{ width: `${outPct}%` }} />
              <div className="h-full bg-[#2bc279] transition-all duration-300" style={{ width: `${notOutPct}%` }} />
            </div>
            <div className="flex items-center justify-between gap-2 text-[10.5px] text-white/75 tabular-nums flex-wrap">
              <span className="truncate">
                {totalVotes === 0
                  ? 'Fan poll: awaiting votes'
                  : `${outPct}% Out · ${notOutPct}% Not Out (${totalVotes})`}
              </span>
              {reviewsLeft && (
                <span className="shrink-0 text-white/80">H:{reviewsLeft.home} · A:{reviewsLeft.away}</span>
              )}
            </div>
          </div>

          {/* Admin / Scorer Decision Controls directly inside the floating review monitor */}
          {mode === 'scorer' && review.phase === 'reviewing' && onDecision && (
            <div className="flex flex-col gap-1.5 pt-1.5 border-t border-white/12">
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => onDecision('out')}
                  className="min-h-[38px] rounded-lg bg-[#d93829] hover:brightness-110 text-white text-[11px] font-bold cursor-pointer"
                >
                  OUT
                </button>
                <button
                  type="button"
                  onClick={() => onDecision('not_out')}
                  className="min-h-[38px] rounded-lg bg-[#1a8a56] hover:brightness-110 text-white text-[11px] font-bold cursor-pointer"
                >
                  NOT OUT
                </button>
                <button
                  type="button"
                  onClick={() => onDecision('umpires_call')}
                  className="min-h-[38px] rounded-lg bg-[#f3c53a] hover:brightness-110 text-[#111524] text-[10.5px] font-bold leading-tight px-1 cursor-pointer whitespace-normal"
                >
                  Umpire&apos;s Call
                </button>
              </div>
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="h-7 rounded-lg border border-white/20 text-[10.5px] font-semibold text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  Cancel review
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
