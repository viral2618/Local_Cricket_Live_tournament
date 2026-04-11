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
}

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

// Proxy karo agar local IP hai (CORS fix)
function resolveUrl(url: string): string {
  if (!url) return url;
  const isLocalIp = /^https?:\/\/(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(url);
  if (isLocalIp) return `${API}/api/streams/proxy?url=${encodeURIComponent(url)}`;
  return url;
}

// .m3u8 se end hota hai toh HLS, warna MJPEG/direct
function detectMjpeg(url: string): boolean {
  const clean = url.split('?')[0].toLowerCase();
  return !clean.endsWith('.m3u8') && !clean.endsWith('.ts');
}

export default function VideoPlayer({ streams, scoreOverlay }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const controlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [activeCam, setActiveCam] = useState(streams[0]?.key ?? '');
  const [status, setStatus] = useState<'loading' | 'playing' | 'error'>('loading');
  const [muted, setMuted] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPip, setIsPip] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const [streamEnded, setStreamEnded] = useState(false);

  const activeStream = streams.find((s) => s.key === activeCam);

  const { resolvedUrl, isMjpeg } = useMemo(() => {
    const raw = activeStream?.hls_url ?? '';
    return {
      resolvedUrl: resolveUrl(raw),
      isMjpeg: raw ? detectMjpeg(raw) : false,
    };
  }, [activeStream?.hls_url]);

  const load = useCallback(() => {
    if (!activeStream || !videoRef.current || isMjpeg) return;
    setStatus('loading');
    setStreamEnded(false);

    if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
    if (retryRef.current) { clearTimeout(retryRef.current); retryRef.current = null; }

    const video = videoRef.current;
    const src = resolvedUrl;

    if (Hls.isSupported()) {
      const hls = new Hls({
        lowLatencyMode: true,
        backBufferLength: 2,
        maxBufferLength: 4,
        maxMaxBufferLength: 8,
        liveSyncDurationCount: 2,
        liveMaxLatencyDurationCount: 4,
        liveDurationInfinity: true,
        highBufferWatchdogPeriod: 1,
        fragLoadingTimeOut: 10000,
        manifestLoadingTimeOut: 10000,
        xhrSetup: (xhr) => { xhr.withCredentials = false; },
      });
      hlsRef.current = hls;
      hls.loadSource(src);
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
          retryRef.current = setTimeout(() => { hls.destroy(); hlsRef.current = null; load(); }, 3000);
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      // Safari native HLS
      video.src = src;
      video.onloadedmetadata = () => { video.play().catch(() => {}); setStatus('playing'); };
      video.onerror = () => {
        setStatus('error');
        setRetryCount((c) => c + 1);
        retryRef.current = setTimeout(load, 3000);
      };
    } else {
      setStatus('error');
    }
  }, [activeStream, resolvedUrl, isMjpeg]); // eslint-disable-line react-hooks/exhaustive-deps

  // MJPEG retry
  const retryMjpeg = useCallback(() => {
    if (!imgRef.current || !resolvedUrl) return;
    const sep = resolvedUrl.includes('?') ? '&' : '?';
    imgRef.current.src = `${resolvedUrl}${sep}_t=${Date.now()}`;
  }, [resolvedUrl]);

  useEffect(() => {
    if (isMjpeg) {
      setStatus('loading');
      setStreamEnded(false);
      return;
    }
    load();
    return () => {
      hlsRef.current?.destroy();
      hlsRef.current = null;
      if (retryRef.current) clearTimeout(retryRef.current);
    };
  }, [load, isMjpeg]);

  // Reset on cam switch
  useEffect(() => {
    setStatus('loading');
    setStreamEnded(false);
    setRetryCount(0);
  }, [activeCam]);

  function resetControlsTimer() {
    setShowControls(true);
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
    controlsTimerRef.current = setTimeout(() => setShowControls(false), 3000);
  }

  async function toggleFullscreen() {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  }

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  async function togglePip() {
    if (!videoRef.current) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        setIsPip(false);
      } else {
        await videoRef.current.requestPictureInPicture();
        setIsPip(true);
      }
    } catch { /* PiP not supported */ }
  }

  return (
    <div className="flex flex-col gap-3 w-full">
      <div
        ref={containerRef}
        className="relative w-full aspect-video bg-black rounded-2xl overflow-hidden group"
        onMouseMove={resetControlsTimer}
        onMouseEnter={resetControlsTimer}
        onMouseLeave={() => setShowControls(false)}
        onTouchStart={resetControlsTimer}
      >
        {/* MJPEG — img tag */}
        {isMjpeg && (
          <img
            ref={imgRef}
            src={resolvedUrl}
            className="w-full h-full object-contain"
            alt="Live Stream"
            style={{ background: '#000' }}
            onLoad={() => { setStreamEnded(false); setStatus('playing'); }}
            onError={() => {
              setStreamEnded(true);
              setTimeout(retryMjpeg, 3000);
            }}
          />
        )}

        {/* HLS — video tag */}
        {!isMjpeg && (
          <video
            ref={videoRef}
            className="w-full h-full object-cover"
            autoPlay
            muted={muted}
            playsInline
          />
        )}

        {/* Loading spinner */}
        {status === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 gap-3">
            <div className="w-12 h-12 border-4 border-white/10 border-t-green-500 rounded-full animate-spin" />
            <p className="text-zinc-400 text-sm">Connecting to stream...</p>
          </div>
        )}

        {/* Stream ended */}
        {streamEnded && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/95 gap-4">
            <div className="w-16 h-16 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#71717a" strokeWidth="1.5"><rect x="2" y="2" width="20" height="20" rx="4"/><line x1="8" y1="8" x2="16" y2="16"/><line x1="16" y1="8" x2="8" y2="16"/></svg>
            </div>
            <div className="text-center flex flex-col gap-1">
              <p className="text-white font-semibold text-base">Stream has ended</p>
              <p className="text-zinc-500 text-sm">Broadcaster ne stream band kar di</p>
            </div>
            <button onClick={retryMjpeg} className="px-4 py-2 rounded-lg bg-white/10 text-white text-xs hover:bg-white/20 transition-colors border border-white/10">
              Retry
            </button>
          </div>
        )}

        {/* HLS error */}
        {!streamEnded && status === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/90 gap-4">
            <div className="w-14 h-14 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            </div>
            <div className="text-center">
              <p className="text-white text-sm font-medium">Stream unavailable</p>
              <p className="text-zinc-500 text-xs mt-1">
                {retryCount > 0 ? `Reconnecting... (attempt ${retryCount})` : 'Trying to reconnect...'}
              </p>
            </div>
            <button onClick={load} className="px-4 py-2 rounded-lg bg-white/10 text-white text-xs hover:bg-white/20 transition-colors border border-white/10">
              Retry Now
            </button>
          </div>
        )}

        {/* Score overlay */}
        {status === 'playing' && scoreOverlay && (
          <div className="absolute inset-0 z-10 pointer-events-none">
            {scoreOverlay}
          </div>
        )}

        {/* Live badge */}
        {status === 'playing' && (
          <div className="absolute top-3 right-3 flex items-center gap-1.5 bg-black/60 backdrop-blur-sm px-2.5 py-1 rounded-full border border-white/10">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
            <span className="text-white text-xs font-semibold tracking-wider">LIVE</span>
          </div>
        )}

        {/* Controls */}
        <div className={`absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent p-4 flex items-end justify-between transition-opacity duration-300 ${showControls || status !== 'playing' ? 'opacity-100' : 'opacity-0'}`}>
          <div className="flex items-center gap-2">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#a1a1aa" strokeWidth="2"><path d="M23 7 16 12 23 17V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>
            <span className="text-zinc-300 text-xs font-medium">{activeStream?.label}</span>
          </div>
          <div className="flex items-center gap-2">
            {/* Mute — sirf HLS ke liye */}
            {!isMjpeg && (
              <button
                onClick={() => setMuted(!muted)}
                className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
                title={muted ? 'Unmute' : 'Mute'}
              >
                {muted ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
                )}
              </button>
            )}
            {/* PiP — sirf HLS ke liye */}
            {!isMjpeg && typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && (
              <button
                onClick={togglePip}
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${isPip ? 'bg-green-500/30' : 'bg-white/10 hover:bg-white/20'}`}
                title="Picture in Picture"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><rect x="2" y="3" width="20" height="14" rx="2"/><rect x="12" y="11" width="8" height="6" rx="1"/></svg>
              </button>
            )}
            {/* Fullscreen */}
            <button
              onClick={toggleFullscreen}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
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

      {/* Camera switcher */}
      {streams.length > 1 && (
        <div className="flex gap-2 flex-wrap">
          {streams.map((s, i) => (
            <button
              key={s.key}
              onClick={() => setActiveCam(s.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all duration-200 ${
                activeCam === s.key
                  ? 'bg-green-500 text-white shadow-lg shadow-green-500/25'
                  : 'bg-white/5 border border-white/10 text-zinc-400 hover:text-white hover:bg-white/10'
              }`}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M23 7 16 12 23 17V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>
              {s.label}
              {activeCam === s.key
                ? <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                : <span className="text-zinc-600 text-xs">CAM {i + 1}</span>
              }
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
