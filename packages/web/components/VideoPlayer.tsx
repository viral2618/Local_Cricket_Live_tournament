'use client';
import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import Hls from 'hls.js';

export interface Stream {
  key: string;
  label: string;
  hls_url: string;
}

interface Props {
  streams: Stream[];
  scoreOverlay?: React.ReactNode;
  reloadKey?: number;
}

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

function resolveUrl(url: string): string {
  if (!url) return url;
  const isLocalIp = /^https?:\/\/(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(url);
  if (isLocalIp) return `${API}/api/streams/proxy?url=${encodeURIComponent(url)}`;
  return url;
}

function detectType(url: string): 'hls' | 'mjpeg' | 'youtube' {
  if (!url) return 'hls';
  if (url.includes('youtube.com') || url.includes('youtu.be')) return 'youtube';
  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.m3u8') || clean.endsWith('.ts')) return 'hls';
  return 'mjpeg';
}

function getYouTubeEmbedUrl(url: string): string {
  try {
    const u = new URL(url);
    let videoId: string | null = null;
    if (u.hostname.includes('youtube.com')) {
      videoId = u.searchParams.get('v');
      if (!videoId && u.pathname.startsWith('/live/')) videoId = u.pathname.split('/live/')[1]?.split('?')[0];
    } else if (u.hostname === 'youtu.be') {
      videoId = u.pathname.slice(1).split('?')[0];
    }
    if (!videoId) return '';
    return `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&controls=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1&showinfo=0&iv_load_policy=3&vq=hd720&hd=1&origin=${typeof window !== 'undefined' ? window.location.origin : ''}`;
  } catch { return ''; }
}

export default function VideoPlayer({ streams, scoreOverlay, reloadKey }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [activeCam, setActiveCam] = useState(streams[0]?.key ?? '');
  const [status, setStatus] = useState<'loading' | 'playing' | 'error'>('loading');
  const [muted, setMuted] = useState(true);
  const [showUnmute, setShowUnmute] = useState(true);
  const [volume, setVolume] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const [streamEnded, setStreamEnded] = useState(false);
  const [paused, setPaused] = useState(false);
  const [quality, setQuality] = useState('AUTO');
  const [showQuality, setShowQuality] = useState(false);

  const activeStream = streams.find((s) => s.key === activeCam);

  const { resolvedUrl, streamType, ytEmbedUrl } = useMemo(() => {
    const raw = activeStream?.hls_url ?? '';
    const type = raw ? detectType(raw) : 'hls';
    return {
      resolvedUrl: resolveUrl(raw),
      streamType: type,
      ytEmbedUrl: type === 'youtube' ? getYouTubeEmbedUrl(raw) : '',
    };
  }, [activeStream?.hls_url]);

  const isMjpeg = streamType === 'mjpeg';
  const isYT = streamType === 'youtube';

  const load = useCallback(() => {
    if (!activeStream || !videoRef.current || isMjpeg || isYT) return;
    setStatus('loading');
    setStreamEnded(false);
    if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
    if (retryRef.current) { clearTimeout(retryRef.current); retryRef.current = null; }

    const video = videoRef.current;
    if (Hls.isSupported()) {
      const hls = new Hls({
        lowLatencyMode: true,
        backBufferLength: 4,
        maxBufferLength: 8,
        maxMaxBufferLength: 16,
        liveSyncDurationCount: 2,
        liveMaxLatencyDurationCount: 5,
        liveDurationInfinity: true,
        fragLoadingTimeOut: 10000,
        manifestLoadingTimeOut: 10000,
        xhrSetup: (xhr) => { xhr.withCredentials = false; },
      });
      hlsRef.current = hls;
      hls.loadSource(resolvedUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => {});
        setStatus('playing');
        setRetryCount(0);
      });
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) {
          setStatus('error');
          setRetryCount((c) => c + 1);
          retryRef.current = setTimeout(() => { hls.destroy(); hlsRef.current = null; load(); }, 4000);
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = resolvedUrl;
      video.onloadedmetadata = () => { video.play().catch(() => {}); setStatus('playing'); };
      video.onerror = () => { setStatus('error'); retryRef.current = setTimeout(load, 4000); };
    } else {
      setStatus('error');
    }
  }, [activeStream, resolvedUrl, isMjpeg]); // eslint-disable-line

  const retryMjpeg = useCallback(() => {
    if (!imgRef.current || !resolvedUrl) return;
    const sep = resolvedUrl.includes('?') ? '&' : '?';
    imgRef.current.src = `${resolvedUrl}${sep}_t=${Date.now()}`;
  }, [resolvedUrl]);

  useEffect(() => {
    if (isMjpeg || isYT) { setStatus('playing'); setStreamEnded(false); return; }
    load();
    return () => {
      if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
      if (retryRef.current) { clearTimeout(retryRef.current); retryRef.current = null; }
      // Stop video download immediately on unmount/stream change
      if (videoRef.current) { videoRef.current.pause(); videoRef.current.src = ''; videoRef.current.load(); }
    };
  }, [load, isMjpeg, isYT]);

  useEffect(() => {
    if (reloadKey === undefined || reloadKey === 0) return;
    // Force reload: destroy HLS and restart
    if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
    if (retryRef.current) { clearTimeout(retryRef.current); retryRef.current = null; }
    if (videoRef.current) { videoRef.current.pause(); videoRef.current.src = ''; videoRef.current.load(); }
    setStatus('loading');
    setStreamEnded(false);
    setTimeout(load, 800);
  }, [reloadKey]); // eslint-disable-line

  useEffect(() => {
    if (videoRef.current) { videoRef.current.volume = volume; videoRef.current.muted = muted; }
  }, [volume, muted]);

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [ytPaused, setYtPaused] = useState(false);
  const [ytMuted, setYtMuted] = useState(true);

  function toggleYTPause() {
    if (!iframeRef.current?.contentWindow) return;
    if (ytPaused) {
      iframeRef.current.contentWindow.postMessage('{"event":"command","func":"playVideo","args":""}', '*');
      setYtPaused(false);
    } else {
      iframeRef.current.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
      setYtPaused(true);
    }
  }

  function unmuteYT() {
    if (!iframeRef.current?.contentWindow) return;
    iframeRef.current.contentWindow.postMessage('{"event":"command","func":"unMute","args":""}', '*');
    iframeRef.current.contentWindow.postMessage('{"event":"command","func":"setVolume","args":[100]}', '*');
    setYtMuted(false);
    setShowUnmute(false);
  }

  function togglePlay() {
    if (!videoRef.current) return;
    if (videoRef.current.paused) { videoRef.current.play().catch(() => {}); setPaused(false); }
    else { videoRef.current.pause(); setPaused(true); }
  }

  function showCtrl() {
    setShowControls(true);
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
    controlsTimerRef.current = setTimeout(() => setShowControls(false), 3500);
  }

  async function toggleFullscreen() {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) await containerRef.current.requestFullscreen();
    else await document.exitFullscreen();
  }

  const isPlaying = status === 'playing';

  return (
    <div className="flex flex-col gap-0 w-full rounded-2xl overflow-hidden shadow-2xl shadow-black/60">

      {/* ── Main Player ── */}
      <div
        ref={containerRef}
        className="relative w-full bg-black"
        style={{ aspectRatio: '16/9' }}
        onMouseMove={showCtrl}
        onMouseEnter={showCtrl}
        onMouseLeave={() => setShowControls(false)}
        onTouchStart={showCtrl}
        onClick={() => { if (isPlaying && !isYT) { togglePlay(); } showCtrl(); }}
      >
        {/* YouTube iframe — controls=0 so our custom UI shows */}
        {isYT && (
          <>
            <iframe
              ref={iframeRef}
              src={ytEmbedUrl}
              className="absolute inset-0 w-full h-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              style={{ border: 'none', zIndex: 1 }}
            />
            {/* Click overlay for pause/play */}
            <div
              className="absolute inset-0 cursor-pointer"
              style={{ zIndex: 2 }}
              onClick={toggleYTPause}
            >
              {ytPaused && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                  <div className="w-16 h-16 rounded-full bg-black/60 flex items-center justify-center">
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="white"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                  </div>
                </div>
              )}
            </div>
            {/* Cover YT title + show match info */}
            <div className="absolute top-0 left-0 right-0 h-9 flex items-center justify-center gap-2 bg-black" style={{ zIndex: 3 }}>
              <div className="flex items-center gap-1 bg-red-600 px-2 py-0.5 rounded">
                <span className="w-1 h-1 rounded-full bg-white animate-pulse" />
                <span className="text-white text-[10px] font-bold tracking-widest">LIVE</span>
              </div>
              <span className="text-white text-[11px] font-medium truncate max-w-[60%]">{activeStream?.label}</span>
            </div>
            {/* Cover YT watermark bottom-right */}
            <div className="absolute bottom-0 right-0 w-36 h-10 bg-black" style={{ zIndex: 3 }} />
            {/* Unmute button */}
            {ytMuted && showUnmute && (
              <div className="absolute inset-0 flex items-center justify-center" style={{ zIndex: 6, pointerEvents: 'none' }}>
                <button
                  style={{ pointerEvents: 'auto' }}
                  onClick={(e) => { e.stopPropagation(); unmuteYT(); }}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-black/70 border border-white/20 text-white text-sm font-semibold backdrop-blur-sm hover:bg-black/90 transition-all"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
                  Tap to Unmute
                </button>
              </div>
            )}
          </>
        )}

        {/* MJPEG */}
        {isMjpeg && (
          <img ref={imgRef} src={resolvedUrl} className="w-full h-full object-cover"
            alt="Live" style={{ background: '#000' }}
            onLoad={() => { setStreamEnded(false); setStatus('playing'); }}
            onError={() => { setStreamEnded(true); setTimeout(retryMjpeg, 3000); }}
          />
        )}

        {/* HLS video */}
        {!isMjpeg && (
          <video ref={videoRef} className="w-full h-full object-cover" autoPlay muted={muted} playsInline />
        )}

        {/* HLS unmute button */}
        {!isYT && !isMjpeg && muted && showUnmute && status === 'playing' && (
          <div className="absolute inset-0 flex items-center justify-center" style={{ zIndex: 6, pointerEvents: 'none' }}>
            <button
              style={{ pointerEvents: 'auto' }}
              onClick={(e) => { e.stopPropagation(); setMuted(false); setShowUnmute(false); }}
              className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-black/70 border border-white/20 text-white text-sm font-semibold backdrop-blur-sm hover:bg-black/90 transition-all"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
              Tap to Unmute
            </button>
          </div>
        )}

        {/* Gradient overlays — sirf non-YT */}
        {!isYT && <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20 pointer-events-none" style={{ zIndex: 2 }} />}

        {/* Loading state — sirf non-YT */}
        {status === 'loading' && !streamEnded && !isYT && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/60 backdrop-blur-sm">
            <div className="relative w-16 h-16">
              <div className="absolute inset-0 rounded-full border-4 border-white/10" />
              <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-blue-500 animate-spin" />
              <div className="absolute inset-2 rounded-full border-4 border-transparent border-t-purple-400 animate-spin" style={{ animationDuration: '0.7s', animationDirection: 'reverse' }} />
            </div>
            <div className="flex flex-col items-center gap-1">
              <p className="text-white font-semibold text-sm">Loading Stream...</p>
              <p className="text-white/40 text-xs">Please wait</p>
            </div>
          </div>
        )}

        {/* Error state — sirf non-YT */}
        {status === 'error' && !streamEnded && !isYT && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-black/80">
            <div className="w-16 h-16 rounded-full bg-red-500/15 border border-red-500/30 flex items-center justify-center">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            </div>
            <div className="text-center flex flex-col gap-1">
              <p className="text-white font-semibold">Stream Unavailable</p>
              <p className="text-white/40 text-xs">{retryCount > 0 ? `Reconnecting... (${retryCount})` : 'Trying to connect'}</p>
            </div>
            <button onClick={load} className="px-5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-medium border border-white/10 transition-colors">
              Retry
            </button>
          </div>
        )}

        {/* ── Stream ended ── */}
        {streamEnded && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-black/90">
            <div className="w-16 h-16 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#71717a" strokeWidth="1.5"><rect x="2" y="2" width="20" height="20" rx="4"/><line x1="8" y1="8" x2="16" y2="16"/><line x1="16" y1="8" x2="8" y2="16"/></svg>
            </div>
            <div className="text-center flex flex-col gap-1">
              <p className="text-white font-semibold">Stream Ended</p>
              <p className="text-white/40 text-xs">Broadcaster ne stream band kar di</p>
            </div>
            <button onClick={retryMjpeg} className="px-5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-medium border border-white/10 transition-colors">
              Retry
            </button>
          </div>
        )}

        {/* Score overlay — always render, independent of stream status */}
        {scoreOverlay && (
          <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 4 }}>{scoreOverlay}</div>
        )}

        {/* Controls overlay — HLS/MJPEG */}
        {!isYT && (
        <div style={{ zIndex: 10 }} className={`absolute inset-0 flex flex-col justify-end transition-opacity duration-300 ${showControls || !isPlaying ? 'opacity-100' : 'opacity-0'} pointer-events-none`}>

          {/* Bottom controls bar */}
          <div className="pointer-events-auto px-4 pb-4 flex flex-col gap-2">

            {/* Progress bar — fake live indicator */}
            <div className="flex items-center gap-2">
              <div className="flex-1 h-1 bg-white/20 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-blue-500 to-purple-500 rounded-full w-full" />
              </div>
              <span className="text-white/60 text-xs font-medium flex-shrink-0">● LIVE</span>
            </div>

            {/* Buttons row */}
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1.5 sm:gap-3">

                {/* Mute / Volume */}
                <button
                  onClick={() => setMuted(!muted)}
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors backdrop-blur-sm flex-shrink-0"
                >
                  {muted ? (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
                  ) : (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
                  )}
                </button>

                {/* Volume slider — hidden on xs */}
                <input
                  type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume}
                  onChange={(e) => { setVolume(+e.target.value); setMuted(+e.target.value === 0); }}
                  className="w-14 sm:w-20 h-1 accent-white cursor-pointer hidden xs:block"
                />

                {/* Stream title */}
                <span className="text-white/70 text-xs font-medium hidden sm:block truncate max-w-[80px]">{activeStream?.label}</span>
              </div>

              <div className="flex items-center gap-1 sm:gap-2">

                {/* Go Live — force restart */}
                <button
                  onClick={(e) => { e.stopPropagation(); if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; } setStatus('loading'); setStreamEnded(false); setTimeout(load, 500); }}
                  className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-400 text-[10px] sm:text-xs font-bold transition-colors backdrop-blur-sm"
                  title="Stream reload karo"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse flex-shrink-0" />
                  <span className="hidden sm:inline">Go Live</span>
                </button>

                {/* Quality badge — hidden on mobile */}
                <div className="relative hidden sm:block">
                  <button
                    onClick={() => setShowQuality(!showQuality)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors backdrop-blur-sm"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                    {quality}
                  </button>
                  {showQuality && (
                    <div className="absolute bottom-10 right-0 bg-zinc-900/95 backdrop-blur-sm border border-white/10 rounded-xl overflow-hidden shadow-2xl w-28">
                      {['AUTO', '1080p', '720p', '480p', '360p'].map((q) => (
                        <button key={q} onClick={() => { setQuality(q); setShowQuality(false); }}
                          className={`w-full px-4 py-2 text-xs text-left transition-colors ${quality === q ? 'bg-blue-600 text-white' : 'text-white/70 hover:bg-white/10'}`}>
                          {q}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* PiP — hidden on mobile */}
                {typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && (
                  <button
                    onClick={async () => {
                      if (!videoRef.current) return;
                      try {
                        if (document.pictureInPictureElement) await document.exitPictureInPicture();
                        else await videoRef.current.requestPictureInPicture();
                      } catch {}
                    }}
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 items-center justify-center transition-colors backdrop-blur-sm hidden sm:flex"
                    title="Picture in Picture"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><rect x="2" y="3" width="20" height="14" rx="2"/><rect x="12" y="11" width="8" height="6" rx="1"/></svg>
                  </button>
                )}

                {/* Fullscreen */}
                <button
                  onClick={toggleFullscreen}
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors backdrop-blur-sm"
                  title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                >
                  {isFullscreen ? (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/></svg>
                  ) : (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
        )}

        {/* Controls overlay — YouTube: fullscreen + Go Live */}
        {isYT && (
          <div style={{ zIndex: 10 }} className={`absolute inset-0 flex flex-col justify-end transition-opacity duration-300 ${showControls ? 'opacity-100' : 'opacity-0'} pointer-events-none`}>
            <div className="pointer-events-auto px-4 pb-4 flex items-center justify-end gap-2">
              {/* Go Live — reload iframe */}
              <button
                onClick={(e) => { e.stopPropagation(); if (iframeRef.current) { const src = iframeRef.current.src; iframeRef.current.src = ''; setTimeout(() => { if (iframeRef.current) iframeRef.current.src = src; }, 300); } }}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-400 text-xs font-bold transition-colors backdrop-blur-sm"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" />
                Go Live
              </button>
              {/* Fullscreen */}
              <button
                onClick={toggleFullscreen}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors backdrop-blur-sm"
                title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
              >
                {isFullscreen ? (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/></svg>
                ) : (
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Camera switcher ── */}
      {streams.length > 1 && (
        <div className="flex bg-zinc-900 border-t border-white/5">
          {streams.map((s, i) => (
            <button
              key={`${s.key}-${s.label}-${i}`}
              onClick={() => setActiveCam(s.key)}
              className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2 transition-all relative ${
                activeCam === s.key ? 'text-white bg-white/5' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {activeCam === s.key && (
                <span className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-blue-500 to-purple-500" />
              )}
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="flex-shrink-0"><path d="M23 7 16 12 23 17V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>
              <span className="text-[10px] font-semibold truncate max-w-[80px] sm:max-w-[120px]">{s.label}</span>
              {activeCam === s.key && <span className="w-1 h-1 rounded-full bg-red-500 animate-pulse flex-shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
