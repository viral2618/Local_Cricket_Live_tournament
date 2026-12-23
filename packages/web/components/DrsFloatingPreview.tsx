'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { DrsDecision, DrsReviewPublic } from '@/components/DrsOverlay';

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
  const [reloadNonce, setReloadNonce] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const lastInfoAtRef = useRef<number>(0);
  const lastLoopSeekAtRef = useRef<number>(0);
  const speedAppliedOnPlayRef = useRef<number | null>(null);
  const speedRef = useRef(speed);
  const mutedRef = useRef(muted);
  const loopRef = useRef(loop);
  const pausedRef = useRef(paused);

  useEffect(() => { speedRef.current = speed; }, [speed]);
  useEffect(() => { mutedRef.current = muted; }, [muted]);
  useEffect(() => { loopRef.current = loop; }, [loop]);
  useEffect(() => { pausedRef.current = paused; }, [paused]);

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

  const postYt = (func: string, args: unknown[] = []) => {
    try {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*',
      );
    } catch {}
  };

  const sendHandshake = () => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try { win.postMessage(JSON.stringify({ event: 'listening', id: 2, channel: 'widget' }), '*'); } catch {}
    try { win.postMessage('{"event":"listening"}', '*'); } catch {}
    try { win.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }), '*'); } catch {}
  };

  // Listen to YouTube iframe infoDelivery for frame-accurate progress, slow-mo locking, and non-cutting loop
  useEffect(() => {
    if (!ytVideoId || !clipWin || minimized) return;
    lastInfoAtRef.current = 0;
    speedAppliedOnPlayRef.current = null;
    setClipSec(0);
    setPaused(false);

    const onMsg = (e: MessageEvent) => {
      if (!iframeRef.current || e.source !== iframeRef.current.contentWindow) return;
      let d: any = e.data;
      if (typeof d === 'string') {
        try { d = JSON.parse(d); } catch { return; }
      }
      if (!d || typeof d !== 'object') return;
      const info = d.info || (d.event === 'infoDelivery' ? d.info : null);
      if (!info) return;

      const pState = info.playerState;
      if (typeof pState === 'number') {
        lastInfoAtRef.current = Date.now();
        if (pState === 1) {
          setPaused(false);
          // Apply slow-motion speed only once playback actually begins so YouTube never ignores it
          if (speedAppliedOnPlayRef.current !== speedRef.current) {
            speedAppliedOnPlayRef.current = speedRef.current;
            postYt('setPlaybackRate', [speedRef.current]);
          }
          if (mutedRef.current) postYt('mute', []);
          else {
            postYt('unMute', []);
            postYt('setVolume', [100]);
          }
        } else if (pState === 2) {
          setPaused(true);
        } else if (pState === 0 && loopRef.current && review.phase === 'reviewing') {
          postYt('seekTo', [clipWin.startSec, true]);
          postYt('setPlaybackRate', [speedRef.current]);
          postYt('playVideo', []);
          setClipSec(0);
        }
      }

      const rawTime = info.currentTime;
      if (typeof rawTime === 'number' && Number.isFinite(rawTime) && rawTime >= 0) {
        lastInfoAtRef.current = Date.now();
        const rel = Math.max(0, Math.min(clipWin.durationSec, rawTime - clipWin.startSec));
        setClipSec(rel);

        // Accurate end-of-clip loop (waits until ball actually reaches clip end!)
        const nowMs = Date.now();
        if (
          loopRef.current &&
          !pausedRef.current &&
          review.phase === 'reviewing' &&
          rawTime >= clipWin.endSec - 0.15 &&
          nowMs - lastLoopSeekAtRef.current > 1200
        ) {
          lastLoopSeekAtRef.current = nowMs;
          postYt('seekTo', [clipWin.startSec, true]);
          postYt('setPlaybackRate', [speedRef.current]);
          postYt('playVideo', []);
          setClipSec(0);
        }
      }
    };

    window.addEventListener('message', onMsg);
    const t1 = window.setTimeout(sendHandshake, 450);
    const t2 = window.setTimeout(sendHandshake, 1300);
    const poll = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastInfoAtRef.current > 900) {
        postYt('getCurrentTime', []);
        postYt('getPlayerState', []);
      }
    }, 600);

    return () => {
      window.removeEventListener('message', onMsg);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearInterval(poll);
    };
  }, [ytVideoId, clipWin, minimized, review.id, review.phase, reloadNonce]);

  // Apply speed & mute immediately on control change
  useEffect(() => {
    speedAppliedOnPlayRef.current = speed;
    postYt('setPlaybackRate', [speed]);
    if (muted) postYt('mute', []);
    else {
      postYt('unMute', []);
      postYt('setVolume', [100]);
    }
  }, [speed, muted]);

  // Fallback loop only if iframe never emits infoDelivery (prevents premature cutoffs during buffering)
  useEffect(() => {
    if (!loop || !ytVideoId || !clipWin || minimized || paused || review.phase !== 'reviewing') return;
    const cycleMs = Math.max(4500, Math.round((clipWin.durationSec / Math.max(0.25, speed)) * 1000) + 2200);
    const id = window.setInterval(() => {
      if (lastInfoAtRef.current > 0 && Date.now() - lastInfoAtRef.current < 4000) return;
      postYt('seekTo', [clipWin.startSec, true]);
      postYt('setPlaybackRate', [speed]);
      postYt('playVideo', []);
    }, cycleMs);
    return () => window.clearInterval(id);
  }, [loop, ytVideoId, clipWin, speed, minimized, paused, review.phase, review.id]);

  const totalVotes = review.votes.out + review.votes.notOut;
  const outPct = totalVotes > 0 ? Math.round((review.votes.out / totalVotes) * 100) : 50;
  const notOutPct = totalVotes === 0 ? 50 : 100 - outPct;

  const embedSrc = useMemo(() => {
    if (!ytVideoId || !clipWin) return '';
    const params = new URLSearchParams({
      start: String(clipWin.startSec),
      end: String(clipWin.endSec),
      autoplay: '1',
      mute: muted ? '1' : '0',
      playsinline: '1',
      rel: '0',
      modestbranding: '1',
      controls: '1',
      enablejsapi: '1',
      iv_load_policy: '3',
    });
    return `https://www.youtube.com/embed/${ytVideoId}?${params.toString()}`;
  }, [ytVideoId, clipWin, muted, reloadNonce]);

  const replayClip = () => {
    setPaused(false);
    setClipSec(0);
    if (ytVideoId && clipWin) {
      postYt('seekTo', [clipWin.startSec, true]);
      postYt('setPlaybackRate', [speed]);
      postYt('playVideo', []);
      setReloadNonce((n) => (n === 0 ? 1 : n + 1));
    }
    if (clipWin && onReplayMainPlayer) {
      onReplayMainPlayer(clipWin.startSec, clipWin.endSec, speed);
    }
  };

  const togglePlayPause = () => {
    if (!ytVideoId || !clipWin) return;
    if (paused) {
      setPaused(false);
      postYt('setPlaybackRate', [speed]);
      postYt('playVideo', []);
    } else {
      setPaused(true);
      postYt('pauseVideo', []);
    }
  };

  const nudgeClip = (deltaSec: number) => {
    if (!ytVideoId || !clipWin) return;
    const nextRel = Math.max(0, Math.min(clipWin.durationSec - 0.25, clipSec + deltaSec));
    setClipSec(nextRel);
    postYt('seekTo', [clipWin.startSec + nextRel, true]);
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
        className={`${posBase} ${sidePos} max-w-[calc(100vw-20px)] flex items-center gap-2 rounded-full border border-[#f3c53a]/70 bg-[#090d1a]/95 px-3.5 py-2 text-xs font-bold text-white shadow-[0_14px_38px_rgba(0,0,0,0.68)] backdrop-blur-md cursor-pointer hover:brightness-110 transition-all`}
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
      } w-auto max-w-[360px] sm:w-[356px] max-h-[calc(100dvh-116px-env(safe-area-inset-bottom,0px))] lg:max-h-[calc(100dvh-40px)] flex flex-col rounded-2xl border border-[#f3c53a]/60 bg-[#090d1a]/96 backdrop-blur-xl shadow-[0_24px_64px_rgba(0,0,0,0.82)] overflow-hidden text-white`}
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
        {/* Clipped Review Video Preview */}
        {ytVideoId && clipWin ? (
          <div className="relative w-full aspect-video bg-black border-b border-white/12 shrink-0">
            <iframe
              key={`${review.id}-${reloadNonce}`}
              ref={iframeRef}
              src={embedSrc}
              onLoad={sendHandshake}
              title={`DRS Review Clip ${fmtSec(clipWin.startSec)}-${fmtSec(clipWin.endSec)}`}
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
              className="w-full h-full border-0"
            />
            {/* Non-colliding top badge strip */}
            <div className="pointer-events-none absolute inset-x-2 top-2 flex items-center justify-between gap-2">
              <div className="min-w-0 max-w-[calc(100%-46px)] flex items-center gap-1 rounded-md bg-black/80 border border-[#f3c53a]/45 px-2 py-0.5 text-[10px] font-bold text-[#f3c53a] tabular-nums">
                <span className="truncate">{review.incidentLabel || 'REVIEW CLIP'}</span>
                <span className="shrink-0">·</span>
                <span className="shrink-0">{fmtSec(clipWin.startSec)}–{fmtSec(clipWin.endSec)}</span>
              </div>
              <div className="shrink-0 rounded-md bg-black/80 border border-white/15 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                {paused ? 'PAUSE' : `${speed}x`}
              </div>
            </div>
            {/* Live clip progress rail */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-white/20">
              <div
                className="h-full bg-[#f3c53a] transition-[width] duration-200 ease-linear"
                style={{ width: `${progressPct}%` }}
              />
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
                  postYt('setPlaybackRate', [r]);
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
            {mode === 'viewer' && onBackToLive && (
              <button
                type="button"
                onClick={onBackToLive}
                className="h-7 px-2 rounded-lg bg-white/12 hover:bg-white/22 border border-white/20 text-[#ff9b8e] text-[10.5px] font-bold shrink-0 cursor-pointer"
              >
                Live
              </button>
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
