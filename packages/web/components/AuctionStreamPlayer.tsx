'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  buildYouTubeLiveEmbedUrl,
  formatCompactCount,
  getYouTubeThumbUrl,
  getYouTubeWatchUrl,
  type AuctionStreamStatus,
} from '@/lib/auction';
import { Wordmark } from '@/components/Icon';

interface AuctionStreamPlayerProps {
  videoId: string;
  title: string;
  status?: AuctionStreamStatus;
  viewerCount?: number;
  /** When true, shows lightweight thumbnail poster until tapped (ideal for upcoming streams). */
  posterFirst?: boolean;
  /** Optional custom poster image shown when posterFirst is active. */
  posterUrl?: string;
  /** Optional custom badge label when status is 'ended' (defaults to 'Replay'). */
  replayLabel?: string;
  /** Optional subtitle / venue metadata displayed cleanly in the player footer. */
  footerMeta?: string;
  /** Optional non-blocking overlay slot inside the video stage (e.g. floating reactions). */
  overlayContent?: ReactNode;
  /** Auto-starts playback when iframe mounts. */
  autoplay?: boolean;
  /** Show subtle loading skeleton behind iframe while YouTube initializes. */
  priority?: boolean;
  className?: string;
}

type QualityOption = 'AUTO' | '1080p' | '720p' | '480p' | '360p';

const QUALITY_TO_YT: Record<QualityOption, string> = {
  AUTO: 'default',
  '1080p': 'hd1080',
  '720p': 'hd720',
  '480p': 'large',
  '360p': 'medium',
};

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function AuctionStreamPlayer({
  videoId,
  title,
  status = 'live',
  viewerCount,
  posterFirst = false,
  posterUrl,
  replayLabel = 'Replay',
  footerMeta,
  overlayContent,
  autoplay = true,
  priority = false,
  className = '',
}: AuctionStreamPlayerProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const qualityMenuRef = useRef<HTMLDivElement>(null);
  const handshakeTimersRef = useRef<number[]>([]);

  const [mountedOrigin, setMountedOrigin] = useState<string>('');
  const [activated, setActivated] = useState(!posterFirst);
  const [loaded, setLoaded] = useState(false);
  const [thumbFallback, setThumbFallback] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Player state driven by YouTube IFrame postMessage events
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [volume, setVolume] = useState(85);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [seeking, setSeeking] = useState(false);
  const [seekPreview, setSeekPreview] = useState(0);
  const [quality, setQuality] = useState<QualityOption>('AUTO');
  const [showQuality, setShowQuality] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);
  const [rotateFs, setRotateFs] = useState(false);

  const isLive = status === 'live';
  const isReplay = status === 'ended';
  const fullScreen = isFullscreen || pseudoFullscreen;
  const behindSec = isLive && duration > 0 ? Math.max(0, Math.floor(duration - currentTime)) : 0;

  useEffect(() => {
    setMountedOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    setActivated(!posterFirst);
    setLoaded(false);
    setThumbFallback(false);
    setIsPaused(false);
    setHasError(false);
    setCurrentTime(0);
    setDuration(0);
    setShowQuality(false);
    // Keep muted on fresh mount for reliable autoplay across mobile/desktop browsers
    setIsMuted(true);
  }, [videoId, posterFirst]);

  // Close quality menu when clicking outside
  useEffect(() => {
    if (!showQuality) return;
    const onDown = (e: MouseEvent) => {
      if (!qualityMenuRef.current?.contains(e.target as Node)) setShowQuality(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [showQuality]);

  // Keep fullscreen state synced with browser Escape / native controls
  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active) setRotateFs(false);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!pseudoFullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPseudoFullscreen(false);
        setRotateFs(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pseudoFullscreen]);

  const postYtCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
    } catch {
      // ignore cross-origin postMessage failure during unmount
    }
  }, []);

  const clearHandshakeTimers = useCallback(() => {
    for (const id of handshakeTimersRef.current) window.clearTimeout(id);
    handshakeTimersRef.current = [];
  }, []);

  const sendHandshake = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
      win.postMessage('{"event":"listening"}', '*');
      win.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }), '*');
      win.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onError'] }), '*');
      win.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onReady'] }), '*');
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    return () => clearHandshakeTimers();
  }, [clearHandshakeTimers]);

  // Listen to YouTube IFrame postMessage telemetry for real play/pause, mute, duration & time
  useEffect(() => {
    if (!activated || !videoId) return;

    const onMessage = (e: MessageEvent) => {
      if (!e.origin || !e.origin.includes('youtube')) return;
      if (iframeRef.current?.contentWindow && e.source !== iframeRef.current.contentWindow) return;

      let data: Record<string, unknown> | null = null;
      if (typeof e.data === 'string') {
        try {
          data = JSON.parse(e.data) as Record<string, unknown>;
        } catch {
          return;
        }
      } else if (e.data && typeof e.data === 'object') {
        data = e.data as Record<string, unknown>;
      }
      if (!data) return;

      if (data.event === 'onError') {
        setHasError(true);
        return;
      }

      if (data.event === 'onStateChange' && typeof data.info === 'number') {
        const state = data.info;
        // 1 = playing, 2 = paused, 0 = ended, 3 = buffering
        if (state === 1) {
          setIsPaused(false);
          setHasError(false);
        } else if (state === 2 || state === 0) {
          setIsPaused(true);
        }
        return;
      }

      if (data.event === 'infoDelivery' && data.info && typeof data.info === 'object') {
        const info = data.info as Record<string, unknown>;
        if (typeof info.playerState === 'number') {
          if (info.playerState === 1) {
            setIsPaused(false);
            setHasError(false);
          } else if (info.playerState === 2 || info.playerState === 0) {
            setIsPaused(true);
          }
        }
        if (typeof info.muted === 'boolean') setIsMuted(info.muted);
        if (typeof info.volume === 'number' && Number.isFinite(info.volume)) {
          setVolume(Math.max(0, Math.min(100, Math.round(info.volume))));
        }
        if (typeof info.duration === 'number' && Number.isFinite(info.duration) && info.duration > 0) {
          setDuration(info.duration);
        }
        if (typeof info.currentTime === 'number' && Number.isFinite(info.currentTime) && !seeking) {
          setCurrentTime(Math.max(0, info.currentTime));
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activated, videoId, seeking]);

  const handleTogglePlay = useCallback(() => {
    if (!activated) {
      setActivated(true);
      return;
    }
    if (isPaused) {
      postYtCommand('playVideo', []);
      setIsPaused(false);
    } else {
      postYtCommand('pauseVideo', []);
      setIsPaused(true);
    }
  }, [activated, isPaused, postYtCommand]);

  const handleToggleMute = useCallback(() => {
    if (isMuted) {
      const nextVol = volume > 0 ? volume : 85;
      if (volume === 0) setVolume(nextVol);
      postYtCommand('unMute', []);
      postYtCommand('setVolume', [nextVol]);
      setIsMuted(false);
    } else {
      postYtCommand('mute', []);
      setIsMuted(true);
    }
  }, [isMuted, volume, postYtCommand]);

  const handleVolumeChange = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(next)));
      setVolume(clamped);
      postYtCommand('setVolume', [clamped]);
      if (clamped === 0) {
        postYtCommand('mute', []);
        setIsMuted(true);
      } else if (isMuted) {
        postYtCommand('unMute', []);
        setIsMuted(false);
      }
    },
    [isMuted, postYtCommand]
  );

  const handleSeekCommit = useCallback(
    (targetSec: number) => {
      const clamped = Math.max(0, duration > 0 ? Math.min(duration, targetSec) : targetSec);
      setCurrentTime(clamped);
      postYtCommand('seekTo', [clamped, true]);
      setSeeking(false);
    },
    [duration, postYtCommand]
  );

  const handleGoLive = useCallback(() => {
    if (duration > 0) {
      postYtCommand('seekTo', [Math.max(0, duration - 1), true]);
    }
    postYtCommand('playVideo', []);
    setIsPaused(false);
  }, [duration, postYtCommand]);

  const handleQualitySelect = useCallback(
    (q: QualityOption) => {
      setQuality(q);
      setShowQuality(false);
      const ytQ = QUALITY_TO_YT[q];
      postYtCommand('setPlaybackQuality', [ytQ]);
      if (ytQ !== 'default') {
        postYtCommand('setPlaybackQualityRange', [ytQ, ytQ]);
      }
    },
    [postYtCommand]
  );

  const handleRetry = useCallback(() => {
    setHasError(false);
    setLoaded(false);
    setIsPaused(false);
    setReloadNonce((n) => n + 1);
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    if (pseudoFullscreen) {
      setPseudoFullscreen(false);
      setRotateFs(false);
      return;
    }
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        setIsFullscreen(false);
      }
      return;
    }
    const el = wrapperRef.current;
    if (el?.requestFullscreen) {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        // Fallback for iOS Safari / restricted iframe
      }
    }
    setPseudoFullscreen(true);
  }, [pseudoFullscreen]);

  if (!videoId) {
    return (
      <div
        className={`relative flex aspect-video w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-6 text-center ${className}`}
      >
        <p className="text-sm font-medium text-[var(--gc-text-2)]">Stream link unavailable</p>
        <p className="mt-1 text-xs text-[var(--gc-text-3)]">Check back shortly once the broadcast starts.</p>
      </div>
    );
  }

  const thumbUrl = posterUrl || getYouTubeThumbUrl(videoId, thumbFallback ? 'hqdefault' : 'maxresdefault');
  const watchUrl = getYouTubeWatchUrl(videoId);
  const embedUrl = mountedOrigin
    ? buildYouTubeLiveEmbedUrl(videoId, {
        autoplay: autoplay || (posterFirst && activated),
        muted: true,
        hideControls: true,
        enableJsApi: true,
        origin: mountedOrigin,
        widgetReferrer: mountedOrigin,
      })
    : '';

  const frameStyle = className || 'rounded-2xl border border-[var(--gc-border)]';
  const displayedTime = seeking ? seekPreview : currentTime;
  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (displayedTime / duration) * 100)) : 0;

  return (
    <div
      ref={wrapperRef}
      className={`relative flex flex-col overflow-hidden bg-[#090d14] ${frameStyle} ${
        pseudoFullscreen ? 'fixed inset-0 z-[1100] !rounded-none !border-0' : ''
      } ${fullScreen ? 'justify-between bg-black' : ''}`}
      style={
        pseudoFullscreen && rotateFs
          ? {
              width: '100dvh',
              height: '100dvw',
              transform: 'rotate(90deg) translateY(-100%)',
              transformOrigin: 'top left',
            }
          : undefined
      }
    >
      {/* ── VIDEO SURFACE (16:9, YouTube native chrome masked & disabled) ── */}
      <div className={`relative w-full overflow-hidden bg-black ${fullScreen ? 'min-h-0 flex-1' : 'aspect-video'}`}>
        {!activated ? (
          <button
            type="button"
            onClick={() => setActivated(true)}
            aria-label={`Play ${title}`}
            className="group relative h-full w-full cursor-pointer overflow-hidden bg-black focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5b83d]"
          >
            <img
              src={thumbUrl}
              alt={title}
              loading={priority ? 'eager' : 'lazy'}
              decoding="async"
              fetchPriority={priority ? 'high' : 'auto'}
              onError={() => {
                if (!thumbFallback) setThumbFallback(true);
              }}
              className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02] motion-reduce:transition-none"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/30" />
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#f5b83d] text-[#181614] shadow-[0_12px_36px_-8px_rgba(245,184,61,0.7)] transition-transform duration-200 ease-out group-hover:scale-105 group-active:scale-95 motion-reduce:transition-none">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="ml-0.5">
                  <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14z" />
                </svg>
              </span>
            </span>
          </button>
        ) : (
          <>
            {/* Loading shimmer behind iframe */}
            {!loaded && (
              <div aria-hidden="true" className="absolute inset-0 z-[1] flex items-center justify-center bg-[#090d14]">
                <img
                  src={thumbUrl}
                  alt=""
                  loading="eager"
                  decoding="async"
                  onError={() => {
                    if (!thumbFallback) setThumbFallback(true);
                  }}
                  className="h-full w-full object-cover opacity-35"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#060912]/90 via-[#090d1a]/60 to-[#060912]/80" />
                <div className="relative flex flex-col items-center gap-2">
                  <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-[#f5b83d] motion-reduce:animate-none" />
                  <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/75">
                    Connecting stream…
                  </span>
                </div>
              </div>
            )}

            {/* YouTube Iframe with controls=0 & pointerEvents: none so GullyCast owns the UX */}
            {embedUrl && (
              <iframe
                ref={iframeRef}
                key={`${embedUrl}-${reloadNonce}`}
                src={embedUrl}
                title={title}
                tabIndex={-1}
                aria-hidden="true"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                loading={priority ? 'eager' : 'lazy'}
                onLoad={() => {
                  setLoaded(true);
                  clearHandshakeTimers();
                  sendHandshake();
                  handshakeTimersRef.current = [
                    window.setTimeout(sendHandshake, 400),
                    window.setTimeout(sendHandshake, 1200),
                    window.setTimeout(sendHandshake, 2600),
                  ];
                }}
                className={`absolute inset-0 h-full w-full border-0 transition-opacity duration-300 motion-reduce:transition-none ${
                  loaded ? 'opacity-100' : 'opacity-0'
                }`}
                style={{ pointerEvents: 'none', zIndex: 2 }}
              />
            )}

            {/* Full-surface transparent tap target: click/tap anywhere to Play / Pause */}
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPaused ? 'Play stream' : 'Pause stream'}
              className="absolute inset-0 z-[3] flex cursor-pointer items-center justify-center bg-transparent focus:outline-none"
            >
              <span
                className={`flex h-16 w-16 items-center justify-center rounded-full border border-white/25 bg-black/68 text-white shadow-xl backdrop-blur-sm transition-all duration-200 ${
                  isPaused && !hasError ? 'scale-100 opacity-100' : 'pointer-events-none scale-90 opacity-0'
                }`}
              >
                <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="ml-0.5">
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
              </span>
            </button>

            {/* Top GullyCast mask: hides YouTube title / share / CC chrome cleanly */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 z-[4] h-14 bg-gradient-to-b from-black/92 via-black/60 to-transparent sm:h-16"
            />
            <div className="pointer-events-none absolute inset-x-0 top-0 z-[5] flex items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
              <div className="flex min-w-0 items-center gap-2">
                {isLive ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-[5px] bg-[#e8453c] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-white">
                    <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" aria-hidden="true" />
                    Live
                  </span>
                ) : isReplay ? (
                  <span className="inline-flex shrink-0 items-center rounded-[5px] bg-white/18 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-white">
                    {replayLabel}
                  </span>
                ) : (
                  <span className="inline-flex shrink-0 items-center rounded-[5px] bg-[#f5b83d]/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-[#f7cc66]">
                    Upcoming
                  </span>
                )}
                {typeof viewerCount === 'number' && viewerCount > 0 && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-white/12 bg-black/60 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white/95">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true" className="opacity-85">
                      <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                    {formatCompactCount(viewerCount)}
                  </span>
                )}
                <span className="hidden truncate text-xs font-medium text-white/90 sm:inline">
                  {title}
                </span>
              </div>

              {fullScreen && (
                <div className="pointer-events-auto flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRotateFs((r) => !r)}
                    className="h-9 rounded-lg border border-white/20 bg-black/75 px-2.5 text-[11px] font-bold text-white sm:hidden"
                    aria-label="Rotate screen"
                  >
                    {rotateFs ? 'Portrait' : 'Rotate'}
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleFullscreen}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/20 bg-black/75 text-white"
                    aria-label="Exit fullscreen"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.4" aria-hidden="true">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>
              )}
            </div>

            {/* Bottom masks: cover YouTube watermark / corner link with GullyCast wordmark */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 z-[4] h-14 bg-gradient-to-t from-black/85 via-black/35 to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 z-[4] h-10 w-24 bg-black/75 sm:h-11 sm:w-28"
            />
            <div className="pointer-events-none absolute bottom-0 right-0 z-[5] flex items-end">
              <div className="flex items-center gap-1.5 rounded-tl-xl border-l border-t border-white/12 bg-black/88 px-3 py-1.5 sm:px-3.5 sm:py-2">
                <Wordmark height={13} />
                {isLive && <span className="h-1.5 w-1.5 rounded-full bg-[#e8453c] animate-pulse" aria-hidden="true" />}
              </div>
            </div>

            {/* Quick Tap-to-Unmute Pill (visible while muted & playing so audio is 1 tap away) */}
            {loaded && isMuted && !hasError && !isPaused && (
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label="Tap to unmute stream"
                className="absolute bottom-3 left-3 z-[6] inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[#f5b83d]/45 bg-black/80 px-3 text-[11px] font-bold text-[#f7cc66] backdrop-blur-md transition-transform active:scale-95"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" aria-hidden="true">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="17" y1="9" x2="23" y2="15" />
                </svg>
                <span>Tap for Sound</span>
              </button>
            )}

            {/* Error / Reconnect Slate */}
            {hasError && (
              <div className="absolute inset-0 z-[7] flex flex-col items-center justify-center gap-3 bg-[#090d14]/92 px-4 text-center">
                <p className="text-sm font-bold text-white">Stream temporarily unavailable</p>
                <p className="max-w-xs text-xs text-white/65">
                  The broadcast may be paused or restricted for embed. Retry or open the fallback link.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleRetry}
                    className="h-9 cursor-pointer rounded-full bg-white px-4 text-xs font-bold text-[#181614]"
                  >
                    Retry
                  </button>
                  <a
                    href={watchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center rounded-full border border-white/20 bg-white/10 px-4 text-xs font-semibold text-white"
                  >
                    Open Source
                  </a>
                </div>
              </div>
            )}

            <noscript>
              <a
                href={watchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute inset-0 z-20 flex items-center justify-center bg-black/80 text-sm font-semibold text-white underline"
              >
                Watch Broadcast
              </a>
            </noscript>
            {overlayContent}
          </>
        )}
      </div>

      {/* ── GULLYCAST CUSTOM CONTROLS BAR (Always visible, zero YouTube UI) ── */}
      <div className="relative z-20 flex shrink-0 flex-col border-t border-white/10 bg-[#121010]/96">
        {/* Replay Interactive Seek Scrubber */}
        {isReplay && activated && duration > 0 && (
          <div className="flex items-center gap-2.5 px-3 pt-2 sm:px-4">
            <span className="w-10 shrink-0 text-right text-[10px] font-semibold tabular-nums text-white/70">
              {formatTime(displayedTime)}
            </span>
            <div className="relative flex flex-1 items-center">
              <input
                type="range"
                min={0}
                max={Math.floor(duration)}
                step={1}
                value={Math.floor(displayedTime)}
                onChange={(e) => {
                  setSeeking(true);
                  setSeekPreview(Number(e.target.value));
                }}
                onMouseUp={(e) => handleSeekCommit(Number((e.target as HTMLInputElement).value))}
                onTouchEnd={(e) => handleSeekCommit(Number((e.target as HTMLInputElement).value))}
                onKeyUp={(e) => handleSeekCommit(Number((e.target as HTMLInputElement).value))}
                aria-label="Seek replay"
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/18 accent-[#2dd4bf]"
                style={{
                  background: `linear-gradient(90deg, #2dd4bf ${progressPct}%, rgba(255,255,255,0.18) ${progressPct}%)`,
                }}
              />
            </div>
            <span className="w-10 shrink-0 text-[10px] font-semibold tabular-nums text-white/55">
              {formatTime(duration)}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 px-2.5 py-2 sm:px-3.5">
          {/* Left: Play/Pause + Mute + Volume + Live/Time Status */}
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPaused || !activated ? 'Play stream' : 'Pause stream'}
              title={isPaused || !activated ? 'Play' : 'Pause'}
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/12 bg-white/8 text-white transition-colors hover:bg-white/18 active:scale-95"
            >
              {isPaused || !activated ? (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="ml-0.5">
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <rect x="6" y="4" width="4" height="16" rx="1" />
                  <rect x="14" y="4" width="4" height="16" rx="1" />
                </svg>
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              disabled={!activated}
              aria-label={isMuted ? 'Unmute stream' : 'Mute stream'}
              title={isMuted ? 'Unmute' : 'Mute'}
              className={`inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors active:scale-95 disabled:opacity-45 ${
                isMuted && activated
                  ? 'border-[#f5b83d]/45 bg-[#f5b83d]/16 text-[#f7cc66] hover:bg-[#f5b83d]/24'
                  : 'border-white/12 bg-white/8 text-white hover:bg-white/18'
              }`}
            >
              {isMuted ? (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="17" y1="9" x2="23" y2="15" />
                </svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                </svg>
              )}
              <span className="hidden sm:inline">{isMuted ? 'Unmute' : 'Mute'}</span>
            </button>

            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={isMuted ? 0 : volume}
              disabled={!activated}
              onChange={(e) => handleVolumeChange(Number(e.target.value))}
              aria-label="Volume"
              className="hidden h-1 w-16 cursor-pointer accent-[#f5b83d] disabled:opacity-40 md:block"
            />

            {!isReplay && (
              <span className="hidden items-center gap-1.5 pl-1 text-[11px] font-semibold tabular-nums text-white/75 sm:inline-flex">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isLive ? (isPaused ? 'bg-[#f5b83d]' : 'bg-[#e8453c] animate-pulse') : 'bg-white/45'
                  }`}
                  aria-hidden="true"
                />
                {isLive
                  ? isPaused
                    ? 'Paused'
                    : behindSec > 15
                    ? `${formatTime(behindSec)} behind`
                    : 'LIVE'
                  : 'Scheduled'}
              </span>
            )}
          </div>

          {/* Right: Go Live (when live) + Reload + Quality + Rotate (Mobile FS) + Fullscreen */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {isLive && activated && (
              <button
                type="button"
                onClick={handleGoLive}
                title={behindSec > 15 || isPaused ? 'Jump back to live edge' : 'Synced to live'}
                className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-bold transition-colors active:scale-95 ${
                  behindSec > 15 || isPaused
                    ? 'border-[#e8453c] bg-[#e8453c] text-white'
                    : 'border-white/12 bg-white/8 text-white hover:bg-white/18'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    behindSec > 15 || isPaused ? 'bg-white animate-pulse' : 'bg-[#e8453c] animate-pulse'
                  }`}
                  aria-hidden="true"
                />
                <span>{behindSec > 15 || isPaused ? 'Go Live' : 'Live'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleRetry}
              disabled={!activated}
              aria-label="Reload stream"
              title="Reload stream"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-white/12 bg-white/8 text-white/85 transition-colors hover:bg-white/18 hover:text-white active:scale-95 disabled:opacity-40"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8" />
                <path d="M21 3v5h-5" />
              </svg>
            </button>

            <div ref={qualityMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setShowQuality((v) => !v)}
                disabled={!activated}
                aria-label="Video quality"
                title="Video quality"
                className="h-9 cursor-pointer rounded-xl border border-white/12 bg-white/8 px-2.5 text-[11px] font-bold text-white transition-colors hover:bg-white/18 disabled:opacity-40"
              >
                {quality === 'AUTO' ? 'HD' : quality}
              </button>
              {showQuality && (
                <div className="absolute bottom-11 right-0 z-50 w-28 overflow-hidden rounded-xl border border-white/18 bg-[#1b1817]/96 shadow-2xl backdrop-blur-xl">
                  {(['AUTO', '1080p', '720p', '480p', '360p'] as QualityOption[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleQualitySelect(q)}
                      className={`w-full cursor-pointer px-3 py-2 text-left text-xs transition-colors ${
                        quality === q
                          ? 'bg-[#f5b83d]/20 font-bold text-[#f7cc66]'
                          : 'text-white/80 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {q === 'AUTO' ? 'Auto (HD)' : q}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {fullScreen && (
              <button
                type="button"
                onClick={() => setRotateFs((r) => !r)}
                aria-label="Rotate video"
                className="h-9 cursor-pointer rounded-xl border border-white/12 bg-white/8 px-2.5 text-[11px] font-bold text-white sm:hidden"
              >
                {rotateFs ? '90°' : 'Turn'}
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleFullscreen}
              aria-label={fullScreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title={fullScreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/12 bg-white/8 text-white transition-colors hover:bg-white/18 active:scale-95"
            >
              {fullScreen ? (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path d="M8 3v3a2 2 0 0 1-2 2H3" />
                  <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
                  <path d="M3 16h3a2 2 0 0 1 2 2v3" />
                  <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
                </svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path d="M8 3H5a2 2 0 0 0-2 2v3" />
                  <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
                  <path d="M3 16v3a2 2 0 0 0 2 2h3" />
                  <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
                </svg>
              )}
            </button>
          </div>
        </div>
        {footerMeta && (
          <div className="flex items-center justify-between gap-2 border-t border-white/8 px-3.5 py-2 text-[11.5px] text-white/65">
            <span className="truncate">{footerMeta}</span>
            <span className="shrink-0 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/45">
              {isLive ? 'GullyCast Live' : isReplay ? 'Public Replay' : 'GullyCast'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
