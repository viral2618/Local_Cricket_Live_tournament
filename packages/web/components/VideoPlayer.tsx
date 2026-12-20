'use client';
import { memo, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { setYtCurrentTime, getYtCurrentTime } from '@/lib/ytSync';
import { acquireMatchSocket, releaseMatchSocket } from '@/hooks/useLiveScore';
import Hls from 'hls.js';
import { Wordmark } from '@/components/Icon';
import { PitchLoader } from '@/components/Ui';

export interface Stream {
  key: string;
  label: string;
  hls_url: string;
  cameraKey?: string;
}

interface Props {
  streams: Stream[];
  scoreOverlay?: React.ReactNode;
  reloadKey?: number;
  matchId?: string;
}

const API = process.env.NEXT_PUBLIC_API_URL || '';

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

function getYouTubeEmbedUrl(url: string, origin: string): string {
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
  /* Keep every YouTube branding surface off the player while letting ABR pick
     a smooth bitrate across mobile and multi-tab viewers (no forced vq=hd720). */
  const originParams = origin
    ? `&widget_referrer=${encodeURIComponent(origin)}&origin=${encodeURIComponent(origin)}`
    : '';
  return `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&controls=0&rel=0&modestbranding=1&playsinline=1&enablejsapi=1&showinfo=0&iv_load_policy=3&cc_load_policy=0${originParams}`;
  } catch { return ''; }
}

function VideoPlayerInner({ streams, scoreOverlay, reloadKey, matchId }: Props) {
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
  const [hasInteracted, setHasInteracted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);
  const fullScreen = isFullscreen || pseudoFullscreen;
  const [showControls, setShowControls] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const [streamEnded, setStreamEnded] = useState(false);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [ytPaused, setYtPaused] = useState(false);
  const ytPausedRef = useRef(false);
  const [ytMuted, setYtMuted] = useState(true);
  const ytMutedRef = useRef(true);
  const [ytBehindSec, setYtBehindSec] = useState(0);
  const [quality, setQuality] = useState('AUTO');
  const qualityRef = useRef('AUTO');
  useEffect(() => { qualityRef.current = quality; }, [quality]);
  const [showQuality, setShowQuality] = useState(false);

  const [mountedOrigin, setMountedOrigin] = useState<string | null>(null);
  useEffect(() => {
    setMountedOrigin(window.location.origin);
  }, []);

  const activeStream = streams.find((s) => s.key === activeCam);

  const { resolvedUrl, streamType, ytEmbedUrl } = useMemo(() => {
  const raw = activeStream?.hls_url ?? '';
  const type = raw ? detectType(raw) : 'hls';
  return {
  resolvedUrl: resolveUrl(raw),
  streamType: type,
  ytEmbedUrl: type === 'youtube' && mountedOrigin !== null ? getYouTubeEmbedUrl(raw, mountedOrigin) : '',
  };
  }, [activeStream?.hls_url, mountedOrigin]);

  const isMjpeg = streamType === 'mjpeg';
  const isYT = streamType === 'youtube';
  const activeUrl = activeStream?.hls_url ?? '';

  // Stream list can change live (admin adds/removes a camera). Keep the
  // selected camera valid instead of leaving the player on a dead key.
  useEffect(() => {
    if (streams.length === 0) {
      if (activeCam) setActiveCam('');
      return;
    }
    if (!streams.some((s) => s.key === activeCam)) setActiveCam(streams[0].key);
  }, [streams, activeCam]);

  const load = useCallback(() => {
  if (!activeUrl || !videoRef.current || isMjpeg || isYT) return;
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
  maxLiveSyncPlaybackRate: 1.5,
  fragLoadingTimeOut: 10000,
  manifestLoadingTimeOut: 10000,
  xhrSetup: (xhr: XMLHttpRequest) => { xhr.withCredentials = false; },
  } as any);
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
  }, [activeUrl, resolvedUrl, isMjpeg, isYT]); // eslint-disable-line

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

  const snapHlsToLive = useCallback((): boolean => {
    const hls = hlsRef.current;
    const video = videoRef.current;
    if (!hls || !video) return false;
    const livePos = hls.liveSyncPosition;
    if (typeof livePos === 'number' && Number.isFinite(livePos) && livePos > 0) {
      if (Math.abs(livePos - video.currentTime) > 1.5) {
        video.currentTime = livePos;
      }
      video.play().catch(() => {});
      pausedRef.current = false;
      setPaused(false);
      return true;
    }
    return false;
  }, []);

  // Keep HLS stream pinned near the live edge after tab switches or slow networks
  useEffect(() => {
    if (isYT || isMjpeg) return;
    const checkLiveEdge = (threshold: number) => {
      if (pausedRef.current || document.visibilityState !== 'visible') return;
      const hls = hlsRef.current;
      const video = videoRef.current;
      if (!hls || !video) return;
      const livePos = hls.liveSyncPosition;
      if (typeof livePos === 'number' && Number.isFinite(livePos) && livePos - video.currentTime > threshold) {
        video.currentTime = livePos;
        if (video.paused) video.play().catch(() => {});
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkLiveEdge(4);
    };
    document.addEventListener('visibilitychange', onVisible);
    const guard = setInterval(() => checkLiveEdge(8), 4000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(guard);
    };
  }, [isYT, isMjpeg]);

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
    const doc = document as any;
    const handler = () => {
      const fs = !!(doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement);
      setIsFullscreen(fs);
      if (fs) { setPseudoFullscreen(false); try { (screen.orientation as any)?.lock?.('landscape').catch?.(() => {}); } catch {} }
      else { try { (screen.orientation as any)?.unlock?.(); } catch {} }
    };
    document.addEventListener('fullscreenchange', handler);
    document.addEventListener('webkitfullscreenchange', handler as EventListener);
    document.addEventListener('MSFullscreenChange', handler as EventListener);
    return () => {
      document.removeEventListener('fullscreenchange', handler);
      document.removeEventListener('webkitfullscreenchange', handler as EventListener);
      document.removeEventListener('MSFullscreenChange', handler as EventListener);
    };
  }, []);

  useEffect(() => {
    if (!pseudoFullscreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPseudoFullscreen(false); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [pseudoFullscreen]);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const ytDurationRef = useRef<number | null>(null);
  const ytTimeRef = useRef<number | null>(null);
  const ytPlayerStateRef = useRef<number | null>(null);
  const userPausedYtRef = useRef(false);
  const lastAutoSeekAtRef = useRef(0);
  const lastInfoAtRef = useRef(0);
  const ytHasPinnedInitialRef = useRef(false);

  const postYtCommand = useCallback((func: string, args: unknown[] | string = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
    } catch {}
  }, []);

  const sendYtHandshake = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try { win.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); } catch {}
    try { win.postMessage('{"event":"listening"}', '*'); } catch {}
    try { win.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }), '*'); } catch {}
  }, []);

  const ytQualityAppliedRef = useRef(false);
  const ytQualityMap: Record<string, string> = useMemo(() => ({
    AUTO: 'default',
    '1080p': 'hd1080',
    '720p': 'hd720',
    '480p': 'large',
    '360p': 'medium',
  }), []);

  const applyYtQuality = useCallback((label: string) => {
    const q = ytQualityMap[label] ?? 'default';
    if (q === 'default') {
      postYtCommand('setPlaybackQualityRange', ['medium', 'hd1080']);
      postYtCommand('setPlaybackQuality', ['default']);
    } else {
      postYtCommand('setPlaybackQualityRange', [q, q]);
      postYtCommand('setPlaybackQuality', [q]);
    }
  }, [postYtCommand, ytQualityMap]);

  const pinYtToLive = useCallback((reason: 'initial' | 'drift' | 'resume' | 'visibility' | 'manual'): boolean => {
    const dur = ytDurationRef.current;
    const win = iframeRef.current?.contentWindow;
    if (dur !== null && Number.isFinite(dur) && dur > 60 && win) {
      // Leave a safe buffer behind YouTube's DVR edge so seekTo never lands past
      // the latest playable segment and causes an infinite rebuffer loop.
      const margin = reason === 'manual' ? 4 : 6;
      const target = Math.max(0, dur - margin);
      postYtCommand('seekTo', [target, true]);
      postYtCommand('playVideo', []);
      lastAutoSeekAtRef.current = Date.now();
      userPausedYtRef.current = false;
      ytPausedRef.current = false;
      setYtPaused(false);
      // Do NOT artificially jump ytCurrentTime here — wait for YouTube's real
      // infoDelivery.currentTime so score & commentary stay locked to actual video.
      return true;
    }
    if (reason === 'manual' && iframeRef.current) {
      postYtCommand('getDuration', []);
      postYtCommand('getCurrentTime', []);
      postYtCommand('playVideo', []);
      if (dur === null) {
        const src = iframeRef.current.src;
        if (src) {
          iframeRef.current.src = '';
          setTimeout(() => { if (iframeRef.current) iframeRef.current.src = src; }, 250);
          setYtMuted(true);
          ytMutedRef.current = true;
          setShowUnmute(true);
          setHasInteracted(false);
        }
      }
      userPausedYtRef.current = false;
      ytPausedRef.current = false;
      setYtPaused(false);
    }
    return false;
  }, [postYtCommand]);

  // --- YT <-> score auto-sync + gentle live-edge pinning ---
  // Listen to YouTube iframe postMessage for real currentTime & live DVR duration.
  useEffect(() => {
    if (!isYT || !matchId) return;
    ytDurationRef.current = null;
    ytTimeRef.current = null;
    ytPlayerStateRef.current = null;
    userPausedYtRef.current = false;
    lastAutoSeekAtRef.current = 0;
    lastInfoAtRef.current = 0;
    ytHasPinnedInitialRef.current = false;
    ytQualityAppliedRef.current = false;
    setYtBehindSec(0);

    const onMsg = (e: MessageEvent) => {
      if (!iframeRef.current || e.source !== iframeRef.current.contentWindow) return;
      let d: any = e.data;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return; } }
      if (!d || typeof d !== 'object') return;
      const info = d.info || (d.event === 'infoDelivery' ? d.info : null);

      let gotInfo = false;
      const dur = info?.duration;
      if (typeof dur === 'number' && isFinite(dur) && dur > 0) {
        ytDurationRef.current = dur;
        gotInfo = true;
      }
      const pState = info?.playerState;
      if (typeof pState === 'number') {
        ytPlayerStateRef.current = pState;
        gotInfo = true;
        // Prefer crisp YouTube HD automatically on fast connections once playing starts,
        // without forcing slow/data-saver phones to stall.
        if (pState === 1 && !ytQualityAppliedRef.current) {
          ytQualityAppliedRef.current = true;
          const q = qualityRef.current;
          if (q !== 'AUTO') {
            applyYtQuality(q);
          } else {
            const conn = (navigator as any)?.connection;
            const slow = conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '3g';
            if (!slow) {
              postYtCommand('setPlaybackQualityRange', ['large', 'hd1080']);
              postYtCommand('setPlaybackQuality', ['hd720']);
            }
          }
        }
      }

      const rawTime = info?.currentTime ?? (d.event === 'infoDelivery' ? d.info?.currentTime : undefined) ?? d.currentTime;
      if (typeof rawTime === 'number' && isFinite(rawTime) && rawTime >= 0) {
        ytTimeRef.current = rawTime;
        setYtCurrentTime(matchId, rawTime);
        gotInfo = true;
      }
      if (gotInfo) lastInfoAtRef.current = Date.now();

      // Normal YouTube Live DVR buffer hovers ~10–18s behind info.duration.
      // Only auto-seek on genuine large drift so viewers never hit a rebuffer loop.
      const liveDur = ytDurationRef.current;
      const curTime = ytTimeRef.current;
      if (liveDur !== null && liveDur > 60 && curTime !== null) {
        const lag = Math.max(0, liveDur - curTime);
        setYtBehindSec(lag > 25 ? Math.round(lag) : 0);

        if (!ytHasPinnedInitialRef.current) {
          ytHasPinnedInitialRef.current = true;
          if (!userPausedYtRef.current && lag > 30) {
            pinYtToLive('initial');
          }
        } else if (
          !userPausedYtRef.current &&
          document.visibilityState === 'visible' &&
          lag > 35 &&
          ytPlayerStateRef.current === 1 &&
          Date.now() - lastAutoSeekAtRef.current > 45000
        ) {
          pinYtToLive('drift');
        }
      }
    };

    const queryPlayer = () => {
      if (document.visibilityState !== 'visible' || ytPausedRef.current) return;
      // Skip polling if YouTube is already pushing infoDelivery updates natively.
      if (lastInfoAtRef.current > 0 && Date.now() - lastInfoAtRef.current < 1800) return;
      postYtCommand('getCurrentTime', []);
      postYtCommand('getDuration', []);
      postYtCommand('getPlayerState', []);
    };

    const onVisibleOrOnline = () => {
      if (document.visibilityState !== 'visible' || userPausedYtRef.current) return;
      postYtCommand('getDuration', []);
      postYtCommand('getCurrentTime', []);
      const dur = ytDurationRef.current;
      const cur = ytTimeRef.current;
      if (
        dur !== null &&
        dur > 60 &&
        (cur === null || dur - cur > 25) &&
        Date.now() - lastAutoSeekAtRef.current > 15000
      ) {
        pinYtToLive('visibility');
      } else {
        postYtCommand('playVideo', []);
      }
    };

    window.addEventListener('message', onMsg);
    document.addEventListener('visibilitychange', onVisibleOrOnline);
    window.addEventListener('online', onVisibleOrOnline);
    sendYtHandshake();
    const t1 = setTimeout(sendYtHandshake, 600);
    const t2 = setTimeout(sendYtHandshake, 1800);
    const poll = setInterval(queryPlayer, 2000);
    return () => {
      window.removeEventListener('message', onMsg);
      document.removeEventListener('visibilitychange', onVisibleOrOnline);
      window.removeEventListener('online', onVisibleOrOnline);
      clearTimeout(t1);
      clearTimeout(t2);
      clearInterval(poll);
    };
  }, [isYT, matchId, ytEmbedUrl, sendYtHandshake, postYtCommand, pinYtToLive]);

  // Report player time to server ONLY for authenticated admin/co-streamer
  // when actively playing with a valid DVR duration, so buffering or second tabs
  // never pollute the shared stream epoch.
  useEffect(() => {
    if (!isYT || !matchId) return;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(matchId)) return;
    let role = '';
    try {
      const raw = localStorage.getItem('cricket-auth');
      if (raw) {
        const parsed = JSON.parse(raw);
        role = String(parsed?.state?.user?.role || '');
      }
    } catch {}
    if (role !== 'admin' && role !== 'co-streamer') return;

    const s = acquireMatchSocket(matchId);
    let lastSent = -1;
    const report = () => {
      try {
        if (ytPlayerStateRef.current !== 1) return;
        const dur = ytDurationRef.current;
        if (dur === null || !isFinite(dur) || dur <= 15 || dur > 86400) return;
        const t = getYtCurrentTime(matchId);
        if (Math.abs(dur - lastSent) >= 2) {
          lastSent = dur;
          s.emit('stream:time:report', {
            matchId,
            ytSeconds: typeof t === 'number' && isFinite(t) ? t : dur,
            duration: dur,
            url: activeUrl,
          });
        }
      } catch {}
    };
    const iv = setInterval(report, 5000);
    const t0 = setTimeout(report, 2500);
    return () => {
      clearInterval(iv);
      clearTimeout(t0);
      releaseMatchSocket(matchId);
    };
  }, [isYT, matchId, activeUrl]);

  function toggleYTPause() {
    if (!iframeRef.current?.contentWindow) return;
    if (ytPaused) {
      userPausedYtRef.current = false;
      ytPausedRef.current = false;
      setYtPaused(false);
      if (!pinYtToLive('resume')) {
        postYtCommand('playVideo', '');
      }
    } else {
      userPausedYtRef.current = true;
      ytPausedRef.current = true;
      setYtPaused(true);
      postYtCommand('pauseVideo', '');
    }
  }

  function muteYT() {
    if (!iframeRef.current?.contentWindow) return;
    postYtCommand('mute', '');
    ytMutedRef.current = true;
    setYtMuted(true);
    setShowUnmute(true);
  }

  function unmuteYT() {
    if (!iframeRef.current?.contentWindow) return;
    postYtCommand('unMute', '');
    postYtCommand('setVolume', [100]);
    ytMutedRef.current = false;
    setYtMuted(false);
    setShowUnmute(false);
    setHasInteracted(true);
  }

  function togglePlay() {
  if (!videoRef.current) return;
  if (videoRef.current.paused) {
    if (!snapHlsToLive()) videoRef.current.play().catch(() => {});
    pausedRef.current = false;
    setPaused(false);
  } else {
    videoRef.current.pause();
    pausedRef.current = true;
    setPaused(true);
  }
  }

  useEffect(() => () => {
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
  }, []);

  function showCtrl() {
  setShowControls(true);
  if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
  controlsTimerRef.current = setTimeout(() => setShowControls(false), 3500);
  }

  async function toggleFullscreen() {
    const el = containerRef.current as any;
    const video = videoRef.current as any;
    const iframe = iframeRef.current as any;
    const doc = document as any;
    const fsEl = doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement;
    try {
      if (pseudoFullscreen) {
        setPseudoFullscreen(false);
        try { (screen.orientation as any)?.unlock?.(); } catch {}
        return;
      }
      if (!fsEl) {
        const req =
          el?.requestFullscreen?.bind(el) ||
          el?.webkitRequestFullscreen?.bind(el) ||
          el?.webkitRequestFullScreen?.bind(el) ||
          el?.msRequestFullscreen?.bind(el) ||
          iframe?.requestFullscreen?.bind(iframe) ||
          iframe?.webkitRequestFullscreen?.bind(iframe) ||
          iframe?.webkitRequestFullScreen?.bind(iframe);
        if (req) {
          try { await req({ navigationUI: 'hide' }); }
          catch { await req(); }
          try { await (screen.orientation as any)?.lock?.('landscape'); } catch {}
          return;
        }
        // Only use native video fullscreen for real video streams (HLS/MJPEG video element).
        // For YouTube we render an iframe; fullscreening the hidden/empty <video> shows a blank screen on iOS.
        if (!isYT && !isMjpeg && video?.webkitEnterFullscreen) { video.webkitEnterFullscreen(); return; }
        if (!isYT && !isMjpeg && video?.webkitEnterFullScreen) { video.webkitEnterFullScreen(); return; }
        setPseudoFullscreen(true);
        try { await (screen.orientation as any)?.lock?.('landscape'); } catch {}
      } else {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
        else if (doc.webkitCancelFullScreen) await doc.webkitCancelFullScreen();
        else if (doc.msExitFullscreen) await doc.msExitFullscreen();
        try { (screen.orientation as any)?.unlock?.(); } catch {}
      }
    } catch {
      if (!fsEl) setPseudoFullscreen((v) => !v);
    }
  }

  const isPlaying = status === 'playing';

  return (
  <div className="flex flex-col gap-0 w-full overflow-hidden bg-[#070a12]">

  {/* ── Main Player ── */}
  <div
  ref={containerRef}
  className={`relative bg-black overflow-hidden ${fullScreen ? 'fixed inset-0 z-[120] w-[100vw] h-[100dvh] max-h-[100dvh]' : 'w-full aspect-video max-h-[78svh] [@media(orientation:landscape)_and_(max-height:560px)]:max-h-[100dvh] [@media(orientation:landscape)_and_(max-height:560px)]:h-[100dvh] [@media(orientation:landscape)_and_(max-height:560px)]:aspect-auto'}`}
  style={fullScreen ? { width: '100vw', height: '100dvh' } : undefined}
  onMouseMove={showCtrl}
  onMouseEnter={showCtrl}
  onMouseLeave={() => setShowControls(false)}
  onTouchStart={showCtrl}
  onClick={() => { if (isPlaying && !isYT) { togglePlay(); } showCtrl(); }}
  >
  {/* YouTube iframe — rendered as background, all YouTube chrome masked */}
  {isYT && (
  <>
  {ytEmbedUrl && (
  <iframe
  ref={iframeRef}
  src={ytEmbedUrl}
  onLoad={sendYtHandshake}
  className="absolute inset-0 w-full h-full"
  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
  allowFullScreen
  tabIndex={-1}
  aria-hidden="true"
  style={{ border: 'none', zIndex: 1, pointerEvents: 'none' }}
  />
  )}
  {/* Click overlay: first tap unmutes, then toggles play/pause */}
  <div
  className="absolute inset-0 cursor-pointer"
  style={{ zIndex: 2 }}
  onClick={() => {
    if (ytMuted && !hasInteracted) { unmuteYT(); return; }
    toggleYTPause();
  }}
  >
  {ytPaused && (
  <div className="absolute inset-0 flex items-center justify-center bg-black/35">
  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-black/60 border border-white/15 flex items-center justify-center">
  <svg width="28" height="28" viewBox="0 0 24 24" fill="white"><polygon points="5 3 19 12 5 21 5 3"/></svg>
  </div>
  </div>
  )}
  </div>
  {/* Top mask: hides YouTube title/channel chrome */}
  <div className="absolute top-0 left-0 right-0 h-14 sm:h-16 bg-gradient-to-b from-black via-black/95 to-transparent" style={{ zIndex: 3, pointerEvents: 'none' }} />
  <div className="absolute top-0 left-0 right-0 h-12 sm:h-14 flex items-center justify-between px-3 sm:px-4" style={{ zIndex: 4, pointerEvents: 'none' }}>
  <div className="flex items-center gap-2 min-w-0">
  <div className="flex items-center gap-1.5 bg-[var(--gc-live)] px-2 py-0.5 rounded-[4px] shrink-0">
  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
  <span className="text-white text-[10px] tracking-[.08em]" style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}>LIVE</span>
  </div>
  <span className="text-white/90 text-[12px] sm:text-[13px] font-medium truncate">{activeStream?.label}</span>
  </div>
  </div>
  {/* Bottom masks: hide YouTube watermark/logo/copy-link chrome */}
  <div className="absolute bottom-0 left-0 right-0 h-20 sm:h-24 bg-gradient-to-t from-black/90 via-black/45 to-transparent" style={{ zIndex: 3, pointerEvents: 'none' }} />
  <div className="absolute bottom-0 right-0 flex items-end" style={{ zIndex: 4, pointerEvents: 'none' }}>
  <div className="flex items-center gap-2 px-3 py-2 sm:px-4 sm:py-2.5 bg-black/80 backdrop-blur-sm border-t border-l border-white/10 rounded-tl-xl">
  <Wordmark height={15} />
  <span className="gc-live-dot" style={{ marginLeft: 2 }} />
  <span style={{ fontSize: 9, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--gc-live-ink)', fontWeight: 700 }}>Live</span>
  </div>
  </div>
  <div className="absolute bottom-0 left-0 w-28 sm:w-36 h-12 sm:h-14 bg-black/80" style={{ zIndex: 3, pointerEvents: 'none' }} />
  {/* Unmute prompt — obvious at start, stays until user unmutes */}
  {ytMuted && showUnmute && (
  <div className="absolute inset-0 flex items-center justify-center" style={{ zIndex: 6, pointerEvents: 'none' }}>
  <button
  style={{ pointerEvents: 'auto' }}
  onClick={(e) => { e.stopPropagation(); unmuteYT(); }}
  className="flex items-center gap-2.5 px-5 sm:px-6 py-3 rounded-full bg-black/75 border border-white/20 text-white text-sm sm:text-[15px] font-semibold hover:bg-black/90 transition-all shadow-lg shadow-black/30"
  >
  <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-[var(--gc-live)]/90">
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
  </span>
  <span className="flex flex-col items-start leading-tight">
  <span>Tap to unmute</span>
  <span className="text-[11px] text-white/60 font-normal">Stream starts muted</span>
  </span>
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
  {!isMjpeg && !isYT && (
  <video ref={videoRef} className="w-full h-full object-cover" autoPlay muted={muted} playsInline />
  )}

  {/* HLS unmute button */}
  {!isYT && !isMjpeg && muted && showUnmute && status === 'playing' && (
  <div className="absolute inset-0 flex items-center justify-center" style={{ zIndex: 6, pointerEvents: 'none' }}>
  <button
  style={{ pointerEvents: 'auto' }}
  onClick={(e) => { e.stopPropagation(); setMuted(false); setShowUnmute(false); setHasInteracted(true); }}
  className="flex items-center gap-2.5 px-5 sm:px-6 py-3 rounded-full bg-black/75 border border-white/20 text-white text-sm sm:text-[15px] font-semibold hover:bg-black/90 transition-all shadow-lg shadow-black/30"
  >
  <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-[var(--gc-live)]/90">
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
  </span>
  <span className="flex flex-col items-start leading-tight">
  <span>Tap to unmute</span>
  <span className="text-[11px] text-white/60 font-normal">Stream starts muted</span>
  </span>
  </button>
  </div>
  )}

  {/* Gradient overlays — sirf non-YT */}
  {!isYT && <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20 pointer-events-none" style={{ zIndex: 2 }} />}

  {/* Loading state — sirf non-YT */}
  {status === 'loading' && !streamEnded && !isYT && (
  <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/75 z-10">
    <PitchLoader sm text="Connecting broadcast…" sub="Buffering high-framerate camera feed" />
  </div>
  )}

  {/* Error state — sirf non-YT */}
  {status === 'error' && !streamEnded && !isYT && (
  <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-black/80">
  <div className="w-16 h-16 rounded-full bg-[var(--gc-live-tint)] border border-[var(--gc-border)] flex items-center justify-center">
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" strokeWidth="2" style={{ stroke: 'var(--gc-live-ink)' }}><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
  </div>
  <div className="text-center flex flex-col gap-1">
  <p className="text-white font-semibold">Stream Unavailable</p>
  <p className="text-white/40 text-xs">{retryCount > 0 ? `Reconnecting... (${retryCount})` : 'Trying to connect'}</p>
  </div>
  <button onClick={load} className="px-5 py-2 rounded-xl bg-[var(--gc-glass-lens)] hover:bg-[var(--gc-glass-pill)] text-[var(--gc-text)] text-sm font-medium border border-[var(--gc-border)] transition-colors">
  Retry
  </button>
  </div>
  )}

  {/* Stream ended */}
  {streamEnded && (
  <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-black/90">
  <div className="w-16 h-16 rounded-full bg-[var(--gc-raised)] border border-[var(--gc-border)] flex items-center justify-center">
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" strokeWidth="1.5" style={{ stroke: 'var(--gc-text-3)' }}><rect x="2" y="2" width="20" height="20" rx="4"/><line x1="8" y1="8" x2="16" y2="16"/><line x1="16" y1="8" x2="8" y2="16"/></svg>
  </div>
  <div className="text-center flex flex-col gap-1">
  <p className="text-white font-semibold">Stream Ended</p>
  <p className="text-white/40 text-xs">The broadcaster stopped the stream</p>
  </div>
  <button onClick={retryMjpeg} className="px-5 py-2 rounded-xl bg-[var(--gc-glass-lens)] hover:bg-[var(--gc-glass-pill)] text-[var(--gc-text)] text-sm font-medium border border-[var(--gc-border)] transition-colors">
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
  <div className="h-full rounded-full w-full" style={{ background: 'linear-gradient(90deg, var(--gc-brand), var(--gc-ochre))' }} />
  </div>
  <span className="text-white/60 text-xs font-medium flex-shrink-0">● LIVE</span>
  </div>

  {/* Buttons row */}
  <div className="flex items-center justify-between gap-1">
  <div className="flex items-center gap-1.5 sm:gap-3">

  {/* Mute / Volume */}
  <button
  onClick={() => setMuted(!muted)}
  className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors  flex-shrink-0"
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

  {/* Go Live — snap to live edge cleanly, reload only if disconnected */}
  <button
  onClick={(e) => {
    e.stopPropagation();
    if (status === 'playing' && snapHlsToLive()) return;
    if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
    setStatus('loading');
    setStreamEnded(false);
    setTimeout(load, 400);
  }}
  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--gc-live-tint)] hover:bg-white/15 border border-[var(--gc-border)] hover:border-[var(--gc-live)] text-[var(--gc-live-ink)] text-[10px] sm:text-xs font-bold transition-colors"
  title="Jump to live edge"
  >
  <span className="w-1.5 h-1.5 rounded-full bg-[var(--gc-live)] animate-pulse flex-shrink-0" />
  <span>Go Live</span>
  </button>

  {/* Quality badge — hidden on mobile */}
  <div className="relative hidden sm:block">
  <button
  onClick={() => setShowQuality(!showQuality)}
  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors "
  >
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
  {quality}
  </button>
  {showQuality && (
  <div className="absolute bottom-10 right-0 bg-[var(--gc-raised)] border border-[var(--gc-border)] rounded-xl overflow-hidden shadow-2xl w-28">
  {['AUTO', '1080p', '720p', '480p', '360p'].map((q) => (
  <button key={q} onClick={() => { setQuality(q); setShowQuality(false); }}
  className={`w-full px-4 py-2 text-xs text-left transition-colors ${quality === q ? 'bg-[var(--gc-brand-tint)] text-[var(--gc-live-ink)] font-bold' : 'text-[var(--gc-text-2)] hover:bg-white/10'}`}>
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
  className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 items-center justify-center transition-colors  hidden sm:flex"
  title="Picture in Picture"
  >
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><rect x="2" y="3" width="20" height="14" rx="2"/><rect x="12" y="11" width="8" height="6" rx="1"/></svg>
  </button>
  )}

  {/* Fullscreen */}
  <button
  onClick={toggleFullscreen}
  className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors "
  title={fullScreen ? 'Exit Fullscreen' : 'Fullscreen'}
  >
  {fullScreen ? (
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

  {/* Controls overlay — YouTube: clean custom controls, no YouTube branding */}
  {isYT && (
  <div style={{ zIndex: 10 }} className={`absolute inset-0 flex flex-col justify-end transition-opacity duration-300 ${showControls || ytPaused ? 'opacity-100' : 'opacity-0'} pointer-events-none`}>
  <div className="pointer-events-auto px-3 sm:px-4 pb-3 sm:pb-4 pt-10 bg-gradient-to-t from-black/75 via-black/20 to-transparent">
  <div className="flex items-center gap-2 sm:gap-3">
  <button
  onClick={(e) => { e.stopPropagation(); toggleYTPause(); }}
  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center transition-colors shrink-0"
  title={ytPaused ? 'Play' : 'Pause'}
  >
  {ytPaused ? (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="white"><polygon points="5 3 19 12 5 21 5 3"/></svg>
  ) : (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="white"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
  )}
  </button>

  <button
  onClick={(e) => { e.stopPropagation(); ytMuted ? unmuteYT() : muteYT(); }}
  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center transition-colors shrink-0"
  title={ytMuted ? 'Unmute' : 'Mute'}
  >
  {ytMuted ? (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
  ) : (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
  )}
  </button>

  <div className="flex-1 flex items-center gap-2 min-w-0">
  <span className="w-1.5 h-1.5 rounded-full bg-[var(--gc-live)] animate-pulse shrink-0" />
  <span className="text-white/75 text-[11px] sm:text-xs font-medium truncate">Live broadcast</span>
  </div>

  <button
  onClick={(e) => {
    e.stopPropagation();
    pinYtToLive('manual');
  }}
  className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg border text-[11px] sm:text-xs font-semibold transition-colors shrink-0 ${
    ytBehindSec > 25 || ytPaused
      ? 'bg-[var(--gc-live-tint)] border-[var(--gc-live)] text-[var(--gc-live-ink)]'
      : 'bg-white/10 hover:bg-white/15 border-white/10 text-white'
  }`}
  title="Jump to live edge"
  >
  <span className="w-1.5 h-1.5 rounded-full bg-[var(--gc-live)] animate-pulse" />
  {ytBehindSec > 25 ? `Go live (-${ytBehindSec}s)` : 'Go live'}
  </button>

  {/* Quality picker — crisp YouTube HD selection */}
  <div className="relative shrink-0">
  <button
  type="button"
  onClick={(e) => { e.stopPropagation(); setShowQuality((v) => !v); }}
  className="flex items-center gap-1 px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/10 text-white text-[11px] font-bold transition-colors"
  title="Video quality"
  >
  {quality === 'AUTO' ? 'HD' : quality}
  </button>
  {showQuality && (
  <div
    onClick={(e) => e.stopPropagation()}
    className="absolute bottom-11 right-0 bg-[var(--gc-raised)] border border-[var(--gc-border)] rounded-xl overflow-hidden shadow-2xl w-28 z-20"
  >
  {['AUTO', '1080p', '720p', '480p', '360p'].map((q) => (
  <button
    key={q}
    type="button"
    onClick={() => {
      setQuality(q);
      setShowQuality(false);
      applyYtQuality(q);
    }}
    className={`w-full px-3.5 py-2 text-xs text-left transition-colors ${quality === q ? 'bg-[var(--gc-brand-tint)] text-[var(--gc-live-ink)] font-bold' : 'text-[var(--gc-text-2)] hover:bg-white/10'}`}
  >
    {q === 'AUTO' ? 'Auto (HD)' : q}
  </button>
  ))}
  </div>
  )}
  </div>

  <button
  onClick={(e) => { e.stopPropagation(); toggleFullscreen(); }}
  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center transition-colors shrink-0"
  title={fullScreen ? 'Exit fullscreen' : 'Fullscreen'}
  >
  {fullScreen ? (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/></svg>
  ) : (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>
  )}
  </button>
  </div>
  </div>
  </div>
  )}
  </div>

  {/* ── Camera switcher ── */}
  {streams.length > 1 && (
  <div className="flex bg-[var(--gc-sunken)] border-t border-[var(--gc-border)]">
  {streams.map((s, i) => (
  <button
  key={`${s.key}-${s.label}-${i}`}
  onClick={() => setActiveCam(s.key)}
  className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-2 transition-all relative ${
  activeCam === s.key ? 'text-[var(--gc-text)] bg-[var(--gc-glass-field)]' : 'text-[var(--gc-text-3)] hover:text-[var(--gc-text-2)]'
  }`}
  >
  {activeCam === s.key && (
  <span className="absolute top-0 left-0 right-0 h-[2px]" style={{ background: 'linear-gradient(90deg, var(--gc-brand), var(--gc-ochre))' }} />
  )}
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="flex-shrink-0"><path d="M23 7 16 12 23 17V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>
  <span className="text-[10px] font-semibold truncate max-w-[80px] sm:max-w-[120px]">{s.label}</span>
  {activeCam === s.key && <span className="w-1 h-1 rounded-full bg-[var(--gc-live)] animate-pulse flex-shrink-0" />}
  </button>
  ))}
  </div>
  )}
  </div>
  );
}

const VideoPlayer = memo(VideoPlayerInner);
export default VideoPlayer;
