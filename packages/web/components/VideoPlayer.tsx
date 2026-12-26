'use client';
import { memo, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  setYtCurrentTime,
  getYtCurrentTime,
  setYtPlaybackState,
  setServerSyncAnchor,
  getRoomLiveVideoSec,
  type ServerSyncAnchor,
} from '@/lib/ytSync';
import { acquireMatchSocket, releaseMatchSocket } from '@/hooks/useLiveScore';
import Hls from 'hls.js';
import { Wordmark } from '@/components/Icon';
import { PitchLoader } from '@/components/Ui';

export interface Stream {
  key: string;
  label: string;
  hls_url: string;
  cameraKey?: string;
  offsetSec?: number;
  isPrimary?: boolean;
}

interface Props {
  streams: Stream[];
  scoreOverlay?: React.ReactNode;
  reloadKey?: number;
  matchId?: string;
  viewerCount?: number | null;
  onStreamOffline?: (info?: { reason?: string }) => void;
  onStreamOnline?: () => void;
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
  /* Keep YouTube branding off the player while requesting crisp 720p HD start. */
  const originParams = origin
    ? `&widget_referrer=${encodeURIComponent(origin)}&origin=${encodeURIComponent(origin)}`
    : '';
  return `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&controls=0&rel=0&modestbranding=1&playsinline=1&enablejsapi=1&showinfo=0&iv_load_policy=3&cc_load_policy=0&vq=hd720${originParams}`;
  } catch { return ''; }
}

function VideoPlayerInner({ streams, scoreOverlay, reloadKey, matchId, viewerCount, onStreamOffline, onStreamOnline }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [activeCam, setActiveCam] = useState(streams[0]?.key ?? '');
  const [status, setStatus] = useState<'loading' | 'playing' | 'error'>('loading');
  const [muted, setMuted] = useState(true);
  const [volume, setVolume] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pseudoFullscreen, setPseudoFullscreen] = useState(false);
  const [rotateFs, setRotateFs] = useState(false);
  const fullScreen = isFullscreen || pseudoFullscreen;
  const [retryCount, setRetryCount] = useState(0);
  const [streamEnded, setStreamEnded] = useState(false);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [ytPaused, setYtPaused] = useState(false);
  const ytPausedRef = useRef(false);
  const [ytIframeLoaded, setYtIframeLoaded] = useState(false);
  const [ytMuted, setYtMuted] = useState(true);
  const ytMutedRef = useRef(true);
  const [ytBehindSec, setYtBehindSec] = useState(0);
  const [ytSyncingLive, setYtSyncingLive] = useState(false);
  const [quality, setQuality] = useState('AUTO');
  const qualityRef = useRef('AUTO');
  useEffect(() => { qualityRef.current = quality; }, [quality]);
  const [showQuality, setShowQuality] = useState(false);
  const [syncTimerSec, setSyncTimerSec] = useState<number | null>(null);
  const [syncClockPaused, setSyncClockPaused] = useState(false);
  const epochRef = useRef<{ epochMs: number; offsetMs: number; paused?: boolean; frozenSec?: number | null } | null>(null);
  const fsWrapperRef = useRef<HTMLDivElement>(null);
  const onStreamOfflineRef = useRef(onStreamOffline);
  const onStreamOnlineRef = useRef(onStreamOnline);
  useEffect(() => { onStreamOfflineRef.current = onStreamOffline; }, [onStreamOffline]);
  useEffect(() => { onStreamOnlineRef.current = onStreamOnline; }, [onStreamOnline]);
  const localOfflineEmittedRef = useRef(false);
  const hlsFailsRef = useRef(0);
  const mjpegFailsRef = useRef(0);

  const [mountedOrigin, setMountedOrigin] = useState<string | null>(null);
  useEffect(() => {
    setMountedOrigin(window.location.origin);
  }, []);

  const activeStream = streams.find((s) => s.key === activeCam);
  const activeOffsetRef = useRef(0);
  // Keep ref updated synchronously so the very first postMessage after switching cameras
  // uses the new camera's offset instead of the previous camera's offset.
  activeOffsetRef.current =
    typeof activeStream?.offsetSec === 'number' && Number.isFinite(activeStream.offsetSec)
      ? Math.max(0, activeStream.offsetSec)
      : 0;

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

  const emitFeedOffline = useCallback((reason: string, opts?: { broadcast?: boolean; maskPlayer?: boolean }) => {
    const shouldMask = opts?.maskPlayer ?? true;
    const shouldBroadcast = opts?.broadcast ?? true;
    if (shouldMask) setStreamEnded(true);
    if (shouldBroadcast && !localOfflineEmittedRef.current) {
      localOfflineEmittedRef.current = true;
      if (matchId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(matchId)) {
        try {
          const s = acquireMatchSocket(matchId);
          s.emit('stream:feed:offline', { matchId, reason, url: activeUrl });
          releaseMatchSocket(matchId);
        } catch {}
      }
    }
    if (shouldMask) {
      onStreamOfflineRef.current?.({ reason });
    }
  }, [matchId, activeUrl]);

  const emitFeedOnline = useCallback((rawPlayerSec?: number, opts?: { force?: boolean }) => {
    hlsFailsRef.current = 0;
    mjpegFailsRef.current = 0;
    setStreamEnded(false);
    const wasOffline = localOfflineEmittedRef.current;
    localOfflineEmittedRef.current = false;
    if ((wasOffline || opts?.force) && matchId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(matchId)) {
      try {
        const s = acquireMatchSocket(matchId);
        s.emit('stream:feed:online', { matchId, url: activeUrl, rawPlayerSec });
        releaseMatchSocket(matchId);
      } catch {}
    }
    onStreamOnlineRef.current?.();
  }, [matchId, activeUrl]);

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
  emitFeedOnline(video.currentTime);
  });
  hls.on(Hls.Events.ERROR, (_e, data) => {
  if (data.fatal) {
  setStatus('error');
  hlsFailsRef.current += 1;
  setRetryCount((c) => c + 1);
  if (hlsFailsRef.current >= 2) {
    emitFeedOffline(data?.details ? `hls_${data.details}` : 'hls_fatal');
  }
  retryRef.current = setTimeout(() => { hls.destroy(); hlsRef.current = null; load(); }, 4000);
  }
  });
  } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
  video.src = resolvedUrl;
  video.onloadedmetadata = () => { video.play().catch(() => {}); setStatus('playing'); emitFeedOnline(video.currentTime); };
  video.onerror = () => {
    setStatus('error');
    hlsFailsRef.current += 1;
    if (hlsFailsRef.current >= 2) emitFeedOffline('hls_native_error');
    retryRef.current = setTimeout(load, 4000);
  };
  } else {
  setStatus('error');
  }
  }, [activeUrl, resolvedUrl, isMjpeg, isYT, emitFeedOffline, emitFeedOnline]); // eslint-disable-line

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
      if (pausedRef.current || drsReplayRef.current.active || document.visibilityState !== 'visible') return;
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
  if (isYT) {
    setYtReloadNonce((n) => n + 1);
    return;
  }
  // Force reload: destroy HLS and restart
  if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
  if (retryRef.current) { clearTimeout(retryRef.current); retryRef.current = null; }
  if (videoRef.current) { videoRef.current.pause(); videoRef.current.src = ''; videoRef.current.load(); }
  setStatus('loading');
  setStreamEnded(false);
  setTimeout(load, 800);
  }, [reloadKey, isYT]); // eslint-disable-line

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
    if (fullScreen) {
      document.documentElement.dataset.gcVideoFs = '1';
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setPseudoFullscreen(false);
          setRotateFs(false);
        }
      };
      window.addEventListener('keydown', onKey);
      return () => {
        delete document.documentElement.dataset.gcVideoFs;
        document.body.style.overflow = prev;
        window.removeEventListener('keydown', onKey);
      };
    } else {
      delete document.documentElement.dataset.gcVideoFs;
      setRotateFs(false);
    }
  }, [fullScreen]);

  // Shared server-authoritative match timer synced across ALL cameras & viewers
  useEffect(() => {
    if (!matchId) return;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(matchId)) return;
    const s = acquireMatchSocket(matchId);
    const onEpoch = (payload: { epochMs?: number | null; serverNowMs?: number; delaySec?: number; paused?: boolean; frozenSec?: number | null; cleared?: boolean }) => {
      const offsetMs =
        typeof payload?.serverNowMs === 'number' && Number.isFinite(payload.serverNowMs)
          ? payload.serverNowMs - Date.now()
          : 0;
      if (payload?.paused) {
        const held = typeof payload.frozenSec === 'number' && Number.isFinite(payload.frozenSec)
          ? Math.max(0, Math.floor(payload.frozenSec))
          : syncTimerSec ?? 0;
        epochRef.current = { epochMs: Date.now(), offsetMs, paused: true, frozenSec: held };
        setSyncClockPaused(true);
        setSyncTimerSec(held);
        setServerSyncAnchor(matchId, {
          matchId,
          mode: isYT ? 'yt' : 'hls',
          epochMs: null,
          serverNowMs: payload.serverNowMs,
          delaySec: payload.delaySec,
          paused: true,
          frozenSec: payload.frozenSec ?? held,
        });
        return;
      }
      setSyncClockPaused(false);
      if (typeof payload?.epochMs === 'number' && Number.isFinite(payload.epochMs)) {
        epochRef.current = { epochMs: payload.epochMs, offsetMs, paused: false, frozenSec: null };
        setSyncTimerSec(Math.max(0, Math.floor((Date.now() + offsetMs - payload.epochMs) / 1000)));
        setServerSyncAnchor(matchId, {
          matchId,
          mode: isYT ? 'yt' : 'hls',
          epochMs: payload.epochMs,
          serverNowMs: payload.serverNowMs,
          delaySec: payload.delaySec,
          paused: false,
          frozenSec: null,
        });
      } else {
        epochRef.current = null;
        setSyncTimerSec(null);
        setServerSyncAnchor(matchId, {
          matchId,
          mode: isYT ? 'yt' : 'hls',
          epochMs: null,
          serverNowMs: payload?.serverNowMs,
          delaySec: payload?.delaySec,
          paused: false,
          frozenSec: null,
          cleared: Boolean(payload?.cleared),
        });
      }
    };
    const onSyncState = (payload: ServerSyncAnchor) => {
      if (!payload || (payload.matchId && payload.matchId !== matchId)) return;
      setServerSyncAnchor(matchId, payload);
      const offsetMs =
        typeof payload.serverNowMs === 'number' && Number.isFinite(payload.serverNowMs)
          ? payload.serverNowMs - Date.now()
          : 0;
      if (payload.paused) {
        const held = typeof payload.frozenSec === 'number' && Number.isFinite(payload.frozenSec)
          ? Math.max(0, Math.floor(payload.frozenSec))
          : syncTimerSec ?? 0;
        epochRef.current = { epochMs: Date.now(), offsetMs, paused: true, frozenSec: held };
        setSyncClockPaused(true);
        setSyncTimerSec(held);
        return;
      }
      setSyncClockPaused(false);
      if (typeof payload.epochMs === 'number' && Number.isFinite(payload.epochMs)) {
        epochRef.current = { epochMs: payload.epochMs, offsetMs, paused: false, frozenSec: null };
      }
    };
    s.on('stream:epoch', onEpoch);
    s.on('sync:state', onSyncState);
    s.emit('stream:epoch:get', { matchId });
    s.emit('sync:state:get', { matchId });
    const tick = setInterval(() => {
      const ep = epochRef.current;
      if (!ep || ep.paused) return;
      setSyncTimerSec(Math.max(0, Math.floor((Date.now() + ep.offsetMs - ep.epochMs) / 1000)));
    }, 1000);
    return () => {
      s.off('stream:epoch', onEpoch);
      s.off('sync:state', onSyncState);
      clearInterval(tick);
      releaseMatchSocket(matchId);
    };
  }, [matchId, isYT]); // eslint-disable-line

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const ytDurationRef = useRef<number | null>(null);
  const ytSeekableEndRef = useRef<number | null>(null);
  const ytFirstDurRef = useRef<number | null>(null);
  const ytMaxDurRef = useRef<number | null>(null);
  const ytTimeRef = useRef<number | null>(null);
  const ytPlayerStateRef = useRef<number | null>(null);
  const userPausedYtRef = useRef(false);
  const lastAutoSeekAtRef = useRef(0);
  const seekingToLiveAtRef = useRef(0);
  const liveSeekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const liveRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastInfoAtRef = useRef(0);
  const lastTimeTickAtRef = useRef(0);
  const ytHasPinnedInitialRef = useRef(false);
  const drsReplayRef = useRef<{ active: boolean; startSec: number | null; endSec: number | null; loop: boolean }>({
    active: false,
    startSec: null,
    endSec: null,
    loop: false,
  });
  const drsLoopSeekAtRef = useRef(0);
  const [ytReloadNonce, setYtReloadNonce] = useState(0);

  const postYtCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try {
      const safeArgs = Array.isArray(args) ? args : [];
      win.postMessage(JSON.stringify({ event: 'command', func, args: safeArgs }), '*');
    } catch {}
  }, []);

  const sendYtHandshake = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    try { win.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); } catch {}
    try { win.postMessage('{"event":"listening"}', '*'); } catch {}
    try { win.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }), '*'); } catch {}
    try { win.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onError'] }), '*'); } catch {}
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

  // Resolve the true live edge in player-raw seconds, protecting against inflated
  // scheduled broadcast lengths (e.g. YouTube reporting duration=3233s on a live stream).
  const getYtLiveEdgeRaw = useCallback((): number | null => {
    const seekableEnd = ytSeekableEndRef.current;
    if (seekableEnd !== null && Number.isFinite(seekableEnd) && seekableEnd > 0) {
      return seekableEnd;
    }
    const dur = ytDurationRef.current;
    const cur = ytTimeRef.current;
    const roomLiveUnified = matchId ? getRoomLiveVideoSec(matchId) : null;
    const roomLiveRaw =
      roomLiveUnified !== null && Number.isFinite(roomLiveUnified)
        ? Math.max(0, roomLiveUnified - activeOffsetRef.current)
        : null;
    if (
      roomLiveRaw !== null &&
      roomLiveRaw > 10 &&
      dur !== null &&
      dur - roomLiveRaw > 120 &&
      (cur === null || cur <= roomLiveRaw + 60)
    ) {
      return roomLiveRaw;
    }
    return dur !== null && Number.isFinite(dur) && dur > 0 ? dur : roomLiveRaw;
  }, [matchId]);

  const pinYtToLive = useCallback((reason: 'initial' | 'drift' | 'resume' | 'visibility' | 'manual'): boolean => {
    const liveEdge = getYtLiveEdgeRaw();
    const win = iframeRef.current?.contentWindow;
    if (reason === 'manual') {
      // Always exit replay / slow-mo mode when user explicitly taps Go Live
      drsReplayRef.current = { active: false, startSec: null, endSec: null, loop: false };
      postYtCommand('setPlaybackRate', [1]);
      setYtBehindSec(0);
      setYtSyncingLive(true);
      seekingToLiveAtRef.current = Date.now();
      if (liveSeekTimerRef.current) clearTimeout(liveSeekTimerRef.current);
      if (liveRetryTimerRef.current) clearTimeout(liveRetryTimerRef.current);
    }
    if (liveEdge !== null && Number.isFinite(liveEdge) && liveEdge > 22 && win) {
      // Leave a safe margin behind YouTube's live DVR edge so seekTo lands inside
      // an actual playable segment instead of overshooting and snapping back to 0.
      const margin = liveEdge > 45 ? (reason === 'manual' ? 6 : 8) : 3;
      const maxPlayable = Math.max(0, liveEdge - margin);
      const roomLiveUnified = matchId ? getRoomLiveVideoSec(matchId) : null;
      const roomLiveRaw =
        roomLiveUnified !== null && Number.isFinite(roomLiveUnified)
          ? Math.max(0, roomLiveUnified - activeOffsetRef.current)
          : null;
      const target =
        reason !== 'manual' &&
        roomLiveRaw !== null &&
        roomLiveRaw >= 0 &&
        roomLiveRaw <= maxPlayable &&
        maxPlayable - roomLiveRaw <= 45
          ? roomLiveRaw
          : maxPlayable;
      postYtCommand('setPlaybackRate', [1]);
      postYtCommand('seekTo', [target, true]);
      postYtCommand('playVideo', []);
      lastAutoSeekAtRef.current = Date.now();
      seekingToLiveAtRef.current = Date.now();
      userPausedYtRef.current = false;
      ytPausedRef.current = false;
      setYtPaused(false);
      setYtBehindSec(0);
      if (matchId) setYtPlaybackState(matchId, { paused: false, buffering: false, rate: 1, source: 'yt' });

      if (reason === 'manual') {
        liveSeekTimerRef.current = setTimeout(() => {
          postYtCommand('getDuration', []);
          postYtCommand('getCurrentTime', []);
          postYtCommand('playVideo', []);
        }, 550);
        // Verify after 2.2s that the seek actually landed near live; retry once with a safer margin if needed
        liveRetryTimerRef.current = setTimeout(() => {
          const edgeNow = getYtLiveEdgeRaw();
          const curNow = ytTimeRef.current;
          if (
            edgeNow !== null &&
            edgeNow > 45 &&
            curNow !== null &&
            edgeNow - curNow > 45 &&
            !userPausedYtRef.current
          ) {
            postYtCommand('seekTo', [Math.max(0, edgeNow - 10), true]);
            postYtCommand('playVideo', []);
            seekingToLiveAtRef.current = Date.now();
          }
          setYtSyncingLive(false);
        }, 2200);
      }
      // Do NOT artificially jump ytCurrentTime here — wait for YouTube's real
      // infoDelivery.currentTime so score & commentary stay locked to actual video.
      return true;
    }
    if (reason === 'manual' && iframeRef.current) {
      postYtCommand('getDuration', []);
      postYtCommand('getCurrentTime', []);
      postYtCommand('playVideo', []);
      if (liveEdge === null) {
        const src = iframeRef.current.src;
        if (src) {
          iframeRef.current.src = '';
          setTimeout(() => { if (iframeRef.current) iframeRef.current.src = src; }, 250);
          setYtMuted(true);
          ytMutedRef.current = true;
        }
      }
      userPausedYtRef.current = false;
      ytPausedRef.current = false;
      setYtPaused(false);
      liveRetryTimerRef.current = setTimeout(() => setYtSyncingLive(false), 1800);
    }
    return false;
  }, [matchId, postYtCommand, getYtLiveEdgeRaw]);

  // --- YT <-> score auto-sync + gentle live-edge pinning + feed-drop watchdog ---
  // Listen to YouTube iframe postMessage for real currentTime, live DVR duration, and ended/error/stall states.
  useEffect(() => {
    if (!isYT || !matchId) return;
    ytDurationRef.current = null;
    ytSeekableEndRef.current = null;
    ytFirstDurRef.current = null;
    ytMaxDurRef.current = null;
    ytTimeRef.current = null;
    ytPlayerStateRef.current = null;
    userPausedYtRef.current = false;
    lastAutoSeekAtRef.current = 0;
    seekingToLiveAtRef.current = 0;
    lastInfoAtRef.current = 0;
    lastTimeTickAtRef.current = 0;
    ytHasPinnedInitialRef.current = false;
    ytQualityAppliedRef.current = false;
    localOfflineEmittedRef.current = false;
    setStreamEnded(false);
    setYtIframeLoaded(false);
    setYtBehindSec(0);
    setYtSyncingLive(false);

    const mountedAtMs = Date.now();
    let lastProgressAtMs = mountedAtMs;
    let lastProgressVal: number | null = null;
    let nudgedAtMs = 0;
    let ytEndedConfirmTimer: ReturnType<typeof setTimeout> | null = null;
    let sentPlayingOnlinePulse = false;

    const clearEndedConfirm = () => {
      if (ytEndedConfirmTimer) {
        clearTimeout(ytEndedConfirmTimer);
        ytEndedConfirmTimer = null;
      }
    };

    const onMsg = (e: MessageEvent) => {
      if (!iframeRef.current || e.source !== iframeRef.current.contentWindow) return;
      let d: any = e.data;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return; } }
      if (!d || typeof d !== 'object') return;
      if (d.event === 'onError') {
        const code = String(d.info ?? '');
        // Codes 2 (invalid param/transient reload) and 5 (HTML5 playback hiccup) are often transient on live embeds;
        // do not lock the whole room into "Stream Ended" for them.
        if (code === '2' || code === '5') {
          postYtCommand('playVideo', []);
          return;
        }
        // Hard embed errors (100/101/150) only mask THIS player locally without freezing other viewers.
        emitFeedOffline(`yt_error_${code}`, { broadcast: false, maskPlayer: true });
        return;
      }
      const info = d.info || (d.event === 'infoDelivery' ? d.info : null);

      let gotInfo = false;
      const seekableEnd = info?.progressState?.seekableEnd;
      if (typeof seekableEnd === 'number' && isFinite(seekableEnd) && seekableEnd > 0) {
        ytSeekableEndRef.current = seekableEnd;
        gotInfo = true;
      }
      const dur = info?.duration;
      if (typeof dur === 'number' && isFinite(dur) && dur > 0) {
        ytDurationRef.current = dur;
        if (ytFirstDurRef.current === null) ytFirstDurRef.current = dur;
        if (ytMaxDurRef.current === null || dur > ytMaxDurRef.current) ytMaxDurRef.current = dur;
        gotInfo = true;
      }
      const pState = info?.playerState;
      if (typeof pState === 'number') {
        ytPlayerStateRef.current = pState;
        gotInfo = true;
        if (pState === 0) {
          // Confirm YouTube genuinely stayed in ENDED state (not a brief live DVR/PRISM reconnect blip)
          if (!ytEndedConfirmTimer) {
            postYtCommand('getPlayerState', []);
            ytEndedConfirmTimer = setTimeout(() => {
              ytEndedConfirmTimer = null;
              if (ytPlayerStateRef.current === 0) {
                emitFeedOffline('yt_ended', { broadcast: true, maskPlayer: true });
              }
            }, 3500);
          }
          return;
        } else if (pState === 1) {
          clearEndedConfirm();
          lastProgressAtMs = Date.now();
          if (localOfflineEmittedRef.current || !sentPlayingOnlinePulse) {
            sentPlayingOnlinePulse = true;
            emitFeedOnline(ytTimeRef.current ?? undefined, { force: true });
          }
          if (!userPausedYtRef.current) {
            ytPausedRef.current = false;
            setYtPaused(false);
          }
          setYtPlaybackState(matchId, { paused: false, buffering: false, source: 'yt' });
          // Re-apply user's unmute preference cleanly after switching cameras!
          if (!ytMutedRef.current) {
            postYtCommand('unMute', []);
            postYtCommand('setVolume', [100]);
          }
          if (!ytQualityAppliedRef.current) {
            ytQualityAppliedRef.current = true;
            const q = qualityRef.current;
            if (q !== 'AUTO') {
              applyYtQuality(q);
            } else {
              const conn = (navigator as any)?.connection;
              const slow = conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g';
              if (!slow) {
                postYtCommand('setPlaybackQualityRange', ['hd720', 'hd1080']);
                postYtCommand('setPlaybackQuality', ['hd720']);
              }
            }
          }
        } else if (pState === 2) {
          clearEndedConfirm();
          ytPausedRef.current = true;
          setYtPaused(true);
          setYtPlaybackState(matchId, { paused: true, buffering: false, source: 'yt' });
        } else if (pState === 3 || pState === -1) {
          // Buffering / unstarted — treat as alive so the live player never flashes "Stream Ended"
          clearEndedConfirm();
          lastProgressAtMs = Date.now();
          if (pState === 3) {
            setYtPlaybackState(matchId, { buffering: true, source: 'yt' });
          }
        }
      }

      const rawTime = info?.currentTime ?? (d.event === 'infoDelivery' ? d.info?.currentTime : undefined) ?? d.currentTime;
      if (typeof rawTime === 'number' && isFinite(rawTime) && rawTime >= 0) {
        ytTimeRef.current = rawTime;
        lastTimeTickAtRef.current = Date.now();
        if (lastProgressVal === null || Math.abs(rawTime - lastProgressVal) >= 0.1) {
          clearEndedConfirm();
          lastProgressVal = rawTime;
          lastProgressAtMs = Date.now();
          if (localOfflineEmittedRef.current && ytPlayerStateRef.current !== 2) {
            emitFeedOnline(rawTime, { force: true });
          }
        }
        // Convert per-camera raw seconds to unified match timeline seconds
        setYtCurrentTime(matchId, rawTime + activeOffsetRef.current, 'yt');
        gotInfo = true;
      }
      if (gotInfo) lastInfoAtRef.current = Date.now();

      // Strictly clamp & loop DRS incident clip window during Third Umpire review (cooldown avoids seekTo spam)
      if (drsReplayRef.current.active) {
        const curT = ytTimeRef.current;
        const { startSec, endSec, loop } = drsReplayRef.current;
        const nowMs = Date.now();
        if (startSec !== null && endSec !== null && curT !== null) {
          if (curT < Math.max(0, startSec - 0.75) && nowMs - drsLoopSeekAtRef.current > 1100) {
            drsLoopSeekAtRef.current = nowMs;
            postYtCommand('seekTo', [Math.max(0, startSec), true]);
          } else if (curT >= endSec - 0.15) {
            if (loop && nowMs - drsLoopSeekAtRef.current > 1100) {
              drsLoopSeekAtRef.current = nowMs;
              postYtCommand('seekTo', [Math.max(0, startSec), true]);
            } else if (!loop) {
              postYtCommand('pauseVideo', []);
            }
          }
        }
        return;
      }

      // Normal YouTube Live DVR buffer hovers ~10–26s behind the live edge.
      // Use seekableEnd / server room-live edge instead of raw inflated duration,
      // and suppress stale pre-seek lag values immediately after seeking.
      const liveEdge = getYtLiveEdgeRaw();
      const curTime = ytTimeRef.current;
      if (liveEdge !== null && liveEdge > 22 && curTime !== null) {
        const lag = Math.max(0, liveEdge - curTime);
        const nowMs = Date.now();
        const inSeekGrace = seekingToLiveAtRef.current > 0 && nowMs - seekingToLiveAtRef.current < 4500;
        const atInitialZero = curTime < 1 && !userPausedYtRef.current;
        const isConfirmedLiveStream =
          (ytSeekableEndRef.current !== null && ytSeekableEndRef.current > 0) ||
          (ytMaxDurRef.current !== null && ytFirstDurRef.current !== null && ytMaxDurRef.current - ytFirstDurRef.current >= 1) ||
          (matchId ? getRoomLiveVideoSec(matchId) !== null : false);

        if (inSeekGrace) {
          if (lag <= 25) {
            seekingToLiveAtRef.current = 0;
            setYtSyncingLive(false);
          }
          setYtBehindSec(0);
        } else if (atInitialZero || lag > 21600 || !isConfirmedLiveStream) {
          setYtBehindSec(0);
        } else {
          setYtBehindSec(liveEdge > 60 && lag > 30 ? Math.round(lag) : 0);
        }

        if (!ytHasPinnedInitialRef.current) {
          ytHasPinnedInitialRef.current = true;
          if (!userPausedYtRef.current && lag > 20) {
            pinYtToLive('initial');
          }
        } else if (
          isConfirmedLiveStream &&
          liveEdge > 60 &&
          !userPausedYtRef.current &&
          document.visibilityState === 'visible' &&
          lag > 40 &&
          !inSeekGrace &&
          ytPlayerStateRef.current === 1 &&
          nowMs - lastAutoSeekAtRef.current > 45000
        ) {
          pinYtToLive('drift');
        }
      }
    };

    const queryPlayer = () => {
      if (document.visibilityState !== 'visible' || ytPausedRef.current) return;
      // Skip polling only if YouTube recently pushed an actual currentTime tick (not just duration/state metadata).
      if (lastTimeTickAtRef.current > 0 && Date.now() - lastTimeTickAtRef.current < 900) return;
      postYtCommand('getCurrentTime', []);
      postYtCommand('getDuration', []);
      postYtCommand('getPlayerState', []);
    };

    const checkWatchdog = () => {
      if (document.visibilityState !== 'visible') return;
      if (
        userPausedYtRef.current ||
        ytPausedRef.current ||
        ytPlayerStateRef.current === 3 ||
        ytPlayerStateRef.current === -1 ||
        drsReplayRef.current.active
      ) {
        lastProgressAtMs = Date.now();
        return;
      }
      const nowMs = Date.now();
      const idleMs = nowMs - lastProgressAtMs;
      // Gently nudge stalled YouTube embeds back into playback — NEVER mask the live player
      // or freeze the room clock just because iframe postMessage is slow or buffering.
      if (lastProgressVal !== null && idleMs >= 10000 && nowMs - nudgedAtMs >= 8000) {
        nudgedAtMs = nowMs;
        postYtCommand('getCurrentTime', []);
        postYtCommand('getPlayerState', []);
        if (ytPlayerStateRef.current !== 0) {
          postYtCommand('playVideo', []);
        }
      }
    };

    const onVisibleOrOnline = () => {
      if (document.visibilityState !== 'visible' || userPausedYtRef.current) return;
      lastProgressAtMs = Date.now();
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
    const poll = setInterval(queryPlayer, 1000);
    const watchdog = setInterval(checkWatchdog, 2000);
    return () => {
      window.removeEventListener('message', onMsg);
      document.removeEventListener('visibilitychange', onVisibleOrOnline);
      window.removeEventListener('online', onVisibleOrOnline);
      clearTimeout(t1);
      clearTimeout(t2);
      clearEndedConfirm();
      if (liveSeekTimerRef.current) clearTimeout(liveSeekTimerRef.current);
      if (liveRetryTimerRef.current) clearTimeout(liveRetryTimerRef.current);
      clearInterval(poll);
      clearInterval(watchdog);
    };
  }, [isYT, matchId, ytEmbedUrl, sendYtHandshake, postYtCommand, pinYtToLive, getYtLiveEdgeRaw, emitFeedOffline, emitFeedOnline]);

  // Report live-edge YouTube player time to keep score & commentary aligned automatically.
  // Admin / co-streamer send authoritative stream:time:report; regular live-edge viewers
  // contribute median-filtered stream:live-edge telemetry so guest watch tabs sync seamlessly too.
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
    const isTrustedReporter = role === 'admin' || role === 'co-streamer';

    const s = acquireMatchSocket(matchId);
    let lastSentTime = -1;
    const report = () => {
      try {
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
        if (ytPlayerStateRef.current !== 1 || userPausedYtRef.current || drsReplayRef.current.active) return;
        const rawT = ytTimeRef.current;
        if (rawT === null || !isFinite(rawT) || rawT < 0.5 || rawT > 86400) return;
        const dur = ytDurationRef.current;
        if (dur !== null && isFinite(dur) && dur > 0 && dur - rawT > 28) return; // viewer rewound — ignore
        const unifiedT = getYtCurrentTime(matchId) ?? (rawT + activeOffsetRef.current);
        if (Math.abs(unifiedT - lastSentTime) >= 1) {
          lastSentTime = unifiedT;
          s.emit(isTrustedReporter ? 'stream:time:report' : 'stream:live-edge', {
            matchId,
            ytSeconds: unifiedT,
            duration: dur !== null && isFinite(dur) && dur > 0 ? dur : undefined,
            url: activeUrl,
          });
        }
      } catch {}
    };
    const iv = setInterval(report, isTrustedReporter ? 3000 : 15000);
    const t0 = setTimeout(report, isTrustedReporter ? 1500 : 2500 + Math.floor(Math.random() * 4000));
    return () => {
      clearInterval(iv);
      clearTimeout(t0);
      releaseMatchSocket(matchId);
    };
  }, [isYT, matchId, activeUrl]);

  function toggleYTPause() {
    if (!iframeRef.current?.contentWindow) return;
    if (ytPausedRef.current) {
      userPausedYtRef.current = false;
      ytPausedRef.current = false;
      setYtPaused(false);
      if (!pinYtToLive('resume')) {
        postYtCommand('playVideo', []);
      }
    } else {
      userPausedYtRef.current = true;
      ytPausedRef.current = true;
      setYtPaused(true);
      postYtCommand('pauseVideo', []);
    }
  }

  function muteYT() {
    if (!iframeRef.current?.contentWindow) return;
    postYtCommand('mute', []);
    ytMutedRef.current = true;
    setYtMuted(true);
  }

  function unmuteYT() {
    if (!iframeRef.current?.contentWindow) return;
    postYtCommand('unMute', []);
    postYtCommand('setVolume', [100]);
    ytMutedRef.current = false;
    setYtMuted(false);
  }

  function applyHlsQuality(label: string) {
    const hls = hlsRef.current;
    if (!hls || !Array.isArray(hls.levels) || hls.levels.length === 0) return;
    if (label === 'AUTO') {
      hls.currentLevel = -1;
      return;
    }
    const targetH = parseInt(label, 10);
    if (!Number.isFinite(targetH)) {
      hls.currentLevel = -1;
      return;
    }
    let bestIdx = 0;
    let bestDiff = Infinity;
    hls.levels.forEach((lvl: any, idx: number) => {
      const diff = Math.abs((lvl?.height || 0) - targetH);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = idx;
      }
    });
    hls.currentLevel = bestIdx;
  }

  function toggleHlsMute() {
    const next = !muted;
    setMuted(next);
    if (videoRef.current) {
      videoRef.current.muted = next;
      if (!next) {
        if (volume === 0) {
          setVolume(1);
          videoRef.current.volume = 1;
        }
        videoRef.current.play().catch(() => {});
      }
    }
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

  function handleGoLive() {
    if (isYT) {
      drsReplayRef.current = { active: false, startSec: null, endSec: null, loop: false };
      pinYtToLive('manual');
      return;
    }
    if (isMjpeg) {
      retryMjpeg();
      return;
    }
    if (status === 'playing' && snapHlsToLive()) return;
    if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
    setStatus('loading');
    setStreamEnded(false);
    pausedRef.current = false;
    setPaused(false);
    setTimeout(load, 300);
  }

  // DRS Third Umpire replay control bridge (exact clip window / loop / slow-mo rate / nudge / back to live)
  useEffect(() => {
    if (!matchId) return;
    let seqTimer: ReturnType<typeof setTimeout> | null = null;
    const onReplay = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        matchId?: string;
        action?: string;
        seconds?: number;
        startSec?: number;
        endSec?: number;
        deltaSec?: number;
        rate?: number;
        loop?: boolean;
        unified?: boolean;
      }>).detail;
      if (!detail || detail.matchId !== matchId) return;
      const action = detail.action;
      if (seqTimer) {
        clearTimeout(seqTimer);
        seqTimer = null;
      }
      if (isYT) {
        const offsetToSub = detail.unified === true ? activeOffsetRef.current : 0;
        const liveEdge = getYtLiveEdgeRaw();
        if (action === 'clip' && typeof detail.startSec === 'number' && Number.isFinite(detail.startSec)) {
          let rawStart = Math.max(0, detail.startSec - offsetToSub);
          let rawEnd =
            typeof detail.endSec === 'number' && Number.isFinite(detail.endSec)
              ? Math.max(rawStart + 2, detail.endSec - offsetToSub)
              : rawStart + 10;
          if (liveEdge !== null && liveEdge > 8) {
            if (rawStart > liveEdge - 3) {
              rawStart = Math.max(0, Math.floor(liveEdge - 8));
            }
            if (rawEnd > liveEdge - 0.5) {
              rawEnd = Math.max(rawStart + 3, Math.floor(liveEdge - 0.5));
            }
          }
          const targetRate = typeof detail.rate === 'number' ? detail.rate : 0.5;
          drsReplayRef.current = {
            active: true,
            startSec: rawStart,
            endSec: rawEnd,
            loop: detail.loop !== false,
          };
          drsLoopSeekAtRef.current = Date.now();
          userPausedYtRef.current = true;
          setYtPlaybackState(matchId, { seconds: rawStart + activeOffsetRef.current, paused: false, buffering: false, rate: targetRate, source: 'yt' });
          postYtCommand('seekTo', [rawStart, true]);
          seqTimer = setTimeout(() => {
            postYtCommand('setPlaybackRate', [targetRate]);
            postYtCommand('playVideo', []);
          }, 140);
        } else if (action === 'loop' && typeof detail.loop === 'boolean') {
          drsReplayRef.current = { ...drsReplayRef.current, loop: detail.loop };
        } else if (action === 'freeze' && typeof detail.seconds === 'number' && Number.isFinite(detail.seconds)) {
          let rawSec = Math.max(0, detail.seconds - offsetToSub);
          if (liveEdge !== null && liveEdge > 8 && rawSec > liveEdge - 1) {
            rawSec = Math.max(0, Math.floor(liveEdge - 2));
          }
          drsReplayRef.current = { ...drsReplayRef.current, active: true, loop: false };
          userPausedYtRef.current = true;
          ytPausedRef.current = true;
          setYtPaused(true);
          setYtPlaybackState(matchId, { seconds: rawSec + activeOffsetRef.current, paused: true, buffering: false, source: 'yt' });
          postYtCommand('seekTo', [rawSec, true]);
          postYtCommand('pauseVideo', []);
          seqTimer = setTimeout(() => {
            postYtCommand('seekTo', [rawSec, true]);
            postYtCommand('pauseVideo', []);
          }, 220);
        } else if (action === 'seek' && typeof detail.seconds === 'number' && Number.isFinite(detail.seconds)) {
          let rawSec = Math.max(0, detail.seconds - offsetToSub);
          if (liveEdge !== null && liveEdge > 8 && rawSec > liveEdge - 1) {
            rawSec = Math.max(0, Math.floor(liveEdge - 2));
          }
          drsReplayRef.current = { ...drsReplayRef.current, active: true };
          userPausedYtRef.current = true;
          setYtPlaybackState(matchId, { seconds: rawSec + activeOffsetRef.current, source: 'yt' });
          postYtCommand('seekTo', [rawSec, true]);
        } else if (action === 'nudge' && typeof detail.deltaSec === 'number') {
          const base = ytTimeRef.current ?? ytDurationRef.current ?? 0;
          const target = Math.max(0, base + detail.deltaSec);
          const { endSec } = drsReplayRef.current;
          const keepLoop = endSec !== null && target < endSec - 0.5 ? drsReplayRef.current.loop : false;
          drsReplayRef.current = { ...drsReplayRef.current, active: true, loop: keepLoop };
          userPausedYtRef.current = true;
          setYtPlaybackState(matchId, { seconds: target + activeOffsetRef.current, source: 'yt' });
          postYtCommand('seekTo', [target, true]);
        } else if (action === 'rate' && typeof detail.rate === 'number') {
          setYtPlaybackState(matchId, { rate: detail.rate, source: 'yt' });
          postYtCommand('setPlaybackRate', [detail.rate]);
        } else if (action === 'pause') {
          userPausedYtRef.current = true;
          setYtPlaybackState(matchId, { paused: true, source: 'yt' });
          postYtCommand('pauseVideo', []);
        } else if (action === 'play') {
          setYtPlaybackState(matchId, { paused: false, buffering: false, source: 'yt' });
          postYtCommand('playVideo', []);
        } else if (action === 'live') {
          drsReplayRef.current = { active: false, startSec: null, endSec: null, loop: false };
          setYtPlaybackState(matchId, { paused: false, buffering: false, rate: 1, source: 'yt' });
          postYtCommand('setPlaybackRate', [1]);
          userPausedYtRef.current = false;
          pinYtToLive('manual');
        }
        return;
      }
      const video = videoRef.current;
      if (!video) return;
      if (action === 'clip' && typeof detail.startSec === 'number' && Number.isFinite(detail.startSec)) {
        const rawStart = Math.max(0, detail.startSec);
        const rawEnd = typeof detail.endSec === 'number' && Number.isFinite(detail.endSec) ? detail.endSec : rawStart + 10;
        drsReplayRef.current = { active: true, startSec: rawStart, endSec: rawEnd, loop: detail.loop !== false };
        try { video.currentTime = rawStart; } catch {}
        if (typeof detail.rate === 'number') video.playbackRate = detail.rate;
        setYtPlaybackState(matchId, { seconds: rawStart, paused: false, rate: video.playbackRate || 1, source: 'hls' });
        video.play().catch(() => {});
      } else if (action === 'loop' && typeof detail.loop === 'boolean') {
        drsReplayRef.current = { ...drsReplayRef.current, loop: detail.loop };
      } else if (action === 'freeze' && typeof detail.seconds === 'number' && Number.isFinite(detail.seconds)) {
        const target = Math.max(0, detail.seconds);
        drsReplayRef.current = { ...drsReplayRef.current, active: true, loop: false };
        try { video.currentTime = target; } catch {}
        video.pause();
        pausedRef.current = true;
        setPaused(true);
        setYtPlaybackState(matchId, { seconds: target, paused: true, buffering: false, source: 'hls' });
      } else if (action === 'seek' && typeof detail.seconds === 'number' && Number.isFinite(detail.seconds)) {
        drsReplayRef.current = { ...drsReplayRef.current, active: true };
        try { video.currentTime = Math.max(0, detail.seconds); } catch {}
        setYtPlaybackState(matchId, { seconds: Math.max(0, detail.seconds), source: 'hls' });
      } else if (action === 'nudge' && typeof detail.deltaSec === 'number') {
        drsReplayRef.current = { ...drsReplayRef.current, active: true };
        const nextSec = Math.max(0, video.currentTime + detail.deltaSec);
        try { video.currentTime = nextSec; } catch {}
        setYtPlaybackState(matchId, { seconds: nextSec, source: 'hls' });
      } else if (action === 'rate' && typeof detail.rate === 'number') {
        video.playbackRate = detail.rate;
        setYtPlaybackState(matchId, { rate: detail.rate, source: 'hls' });
      } else if (action === 'pause') {
        video.pause();
        setYtPlaybackState(matchId, { paused: true, source: 'hls' });
      } else if (action === 'play') {
        setYtPlaybackState(matchId, { paused: false, buffering: false, source: 'hls' });
        video.play().catch(() => {});
      } else if (action === 'live') {
        drsReplayRef.current = { active: false, startSec: null, endSec: null, loop: false };
        video.playbackRate = 1;
        setYtPlaybackState(matchId, { paused: false, buffering: false, rate: 1, source: 'hls' });
        snapHlsToLive();
      }
    };
    window.addEventListener('gc:player-replay', onReplay);
    const videoEl = !isYT && !isMjpeg ? videoRef.current : null;
    const onHlsTimeUpdate = () => {
      if (!videoEl) return;
      if (Number.isFinite(videoEl.currentTime) && videoEl.currentTime >= 0) {
        setYtCurrentTime(matchId, videoEl.currentTime + activeOffsetRef.current, 'hls');
      }
      if (!drsReplayRef.current.active) return;
      const { startSec, endSec, loop } = drsReplayRef.current;
      const nowMs = Date.now();
      if (loop && startSec !== null && endSec !== null && videoEl.currentTime >= endSec - 0.15 && nowMs - drsLoopSeekAtRef.current > 1200) {
        drsLoopSeekAtRef.current = nowMs;
        try { videoEl.currentTime = Math.max(0, startSec); } catch {}
      }
    };
    const onHlsPause = () => {
      if (videoEl) setYtPlaybackState(matchId, { seconds: videoEl.currentTime, paused: true, buffering: false, source: 'hls' });
    };
    const onHlsPlay = () => {
      if (videoEl) setYtPlaybackState(matchId, { seconds: videoEl.currentTime, paused: false, buffering: false, rate: videoEl.playbackRate || 1, source: 'hls' });
    };
    const onHlsWaiting = () => {
      if (videoEl) setYtPlaybackState(matchId, { seconds: videoEl.currentTime, buffering: true, source: 'hls' });
    };
    if (videoEl) {
      videoEl.addEventListener('timeupdate', onHlsTimeUpdate);
      videoEl.addEventListener('pause', onHlsPause);
      videoEl.addEventListener('playing', onHlsPlay);
      videoEl.addEventListener('waiting', onHlsWaiting);
    }
    return () => {
      if (seqTimer) clearTimeout(seqTimer);
      window.removeEventListener('gc:player-replay', onReplay);
      if (videoEl) {
        videoEl.removeEventListener('timeupdate', onHlsTimeUpdate);
        videoEl.removeEventListener('pause', onHlsPause);
        videoEl.removeEventListener('playing', onHlsPlay);
        videoEl.removeEventListener('waiting', onHlsWaiting);
      }
    };
  }, [matchId, isYT, isMjpeg, postYtCommand, pinYtToLive, snapHlsToLive]);

  async function toggleFullscreen() {
    const wrapper = fsWrapperRef.current as any;
    const video = videoRef.current as any;
    const doc = document as any;
    const fsEl = doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement;
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth <= 900;

    try {
      if (pseudoFullscreen) {
        setPseudoFullscreen(false);
        setRotateFs(false);
        try { (screen.orientation as any)?.unlock?.(); } catch {}
        return;
      }
      if (!fsEl) {
        // On iOS Safari/PWA, requestFullscreen on a <div> is unsupported or breaks YouTube iframes.
        // Use clean CSS viewport fullscreen (+ optional rotate-90 button) so video & controls fill the screen!
        if (isIos && isYT) {
          setPseudoFullscreen(true);
          return;
        }
        if (isIos && !isYT && !isMjpeg && video?.webkitEnterFullscreen) {
          video.webkitEnterFullscreen();
          return;
        }
        const req =
          wrapper?.requestFullscreen?.bind(wrapper) ||
          wrapper?.webkitRequestFullscreen?.bind(wrapper) ||
          wrapper?.webkitRequestFullScreen?.bind(wrapper) ||
          wrapper?.msRequestFullscreen?.bind(wrapper);
        if (req) {
          try { await req({ navigationUI: 'hide' }); }
          catch { await req(); }
          try { await (screen.orientation as any)?.lock?.('landscape'); } catch {}
          return;
        }
        setPseudoFullscreen(true);
        if (isMobileViewport) {
          try { await (screen.orientation as any)?.lock?.('landscape'); } catch {}
        }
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

  function formatSyncClock(totalSec: number): string {
    const safe = Math.max(0, Math.floor(totalSec));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    return h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function formatBehindLive(totalSec: number): string {
    const safe = Math.max(0, Math.floor(totalSec));
    if (safe < 60) return `-${safe}s`;
    if (safe < 3600) return `-${Math.floor(safe / 60)}m`;
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    return m > 0 ? `-${h}h ${m}m` : `-${h}h`;
  }

  const effectivePaused = isYT ? ytPaused : paused;
  const effectiveMuted = isYT ? ytMuted : muted;

  return (
  <div
    ref={fsWrapperRef}
    className={`flex flex-col gap-0 w-full bg-[#070a12] ${
      fullScreen
        ? rotateFs
          ? 'gc-player-fs-rotated'
          : 'gc-player-fs-active'
        : 'overflow-hidden'
    }`}
  >

  {/* ── Pure Video Stage (NO Tap-to-Unmute overlay, NO floating controls blocking pitch) ── */}
  <div
    ref={containerRef}
    className={`relative bg-black overflow-hidden ${
      fullScreen
        ? 'flex-1 w-full min-h-0'
        : 'w-full aspect-video max-h-[78svh] [@media(orientation:landscape)_and_(max-height:560px)]:max-h-[82dvh]'
    }`}
    onClick={() => {
      if (isYT) toggleYTPause();
      else if (status === 'playing' && !isMjpeg) togglePlay();
    }}
  >
    {/* YouTube iframe — rendered cleanly with all YouTube chrome masked */}
    {isYT && (
      <>
        {/* Instant branded backdrop while iframe connects so stream start never flashes blank black */}
        <div
          aria-hidden="true"
          className={`absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#090d1a] transition-opacity duration-300 ${
            ytIframeLoaded ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
          style={{ zIndex: 0 }}
        >
          <img
            src="/splash/stadium-dusk-wide.webp"
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-30"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#060912]/90 via-[#090d1a]/65 to-[#060912]/80" />
          <div className="relative flex flex-col items-center gap-2">
            <div className="w-7 h-7 rounded-full border-2 border-white/20 border-t-[#f3c53a] animate-spin" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/75">
              Connecting live stream…
            </span>
          </div>
        </div>
        {ytEmbedUrl && (
          <iframe
            ref={iframeRef}
            key={`${activeCam}-${ytReloadNonce}`}
            src={ytEmbedUrl}
            onLoad={() => {
              setYtIframeLoaded(true);
              sendYtHandshake();
            }}
            className={`absolute inset-0 w-full h-full transition-opacity duration-300 ${
              ytIframeLoaded ? 'opacity-100' : 'opacity-0'
            }`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            tabIndex={-1}
            aria-hidden="true"
            style={{ border: 'none', zIndex: 1, pointerEvents: 'none' }}
          />
        )}
        {/* Transparent tap layer: toggles play/pause cleanly */}
        <div
          className="absolute inset-0 cursor-pointer"
          style={{ zIndex: 2 }}
        >
          <div
            className={`absolute inset-0 flex items-center justify-center bg-black/35 transition-opacity duration-200 ${
              ytPaused && !streamEnded ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-black/65 border border-white/20 flex items-center justify-center">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="white"><polygon points="5 3 19 12 5 21 5 3"/></svg>
            </div>
          </div>
        </div>
        {/* Top mask: hides YouTube title/channel chrome */}
        <div className="absolute top-0 left-0 right-0 h-14 sm:h-16 bg-gradient-to-b from-black via-black/95 to-transparent" style={{ zIndex: 3, pointerEvents: 'none' }} />
        <div className="absolute top-0 left-0 right-0 h-12 sm:h-14 flex items-center justify-between px-3 sm:px-4" style={{ zIndex: 5, pointerEvents: 'none' }}>
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex items-center gap-1.5 bg-[var(--gc-live)] px-2 py-0.5 rounded-[4px] shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
              <span className="text-white text-[10px] tracking-[.08em]" style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}>LIVE</span>
            </div>
            {viewerCount != null && (
              <div
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] bg-black/65 border border-white/12 text-white/95 text-[11px] sm:text-[12px] font-semibold tabular-nums leading-none shrink-0"
                aria-label={`${viewerCount.toLocaleString()} watching now`}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="opacity-85 shrink-0" aria-hidden="true">
                  <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                <span>{viewerCount.toLocaleString()}</span>
                <span className="hidden md:inline text-white/75 font-medium">watching</span>
              </div>
            )}
            <span className="text-white/90 text-[12px] sm:text-[13px] font-medium truncate">{activeStream?.label}</span>
          </div>
          {fullScreen && (
            <div className="flex items-center gap-2 shrink-0" style={{ pointerEvents: 'auto' }}>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setRotateFs((r) => !r); }}
                className="h-9 px-2.5 rounded-lg bg-black/75 border border-white/20 text-white text-[11px] font-bold sm:hidden"
                aria-label="Rotate screen"
              >
                {rotateFs ? 'Portrait' : 'Rotate'}
              </button>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); toggleFullscreen(); }}
                className="h-9 w-9 rounded-lg bg-black/75 border border-white/20 text-white flex items-center justify-center"
                aria-label="Exit fullscreen"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.4"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
          )}
        </div>
        {/* Bottom masks: hide YouTube watermark/logo/copy-link chrome */}
        <div className="absolute bottom-0 left-0 right-0 h-16 sm:h-20 bg-gradient-to-t from-black/85 via-black/35 to-transparent" style={{ zIndex: 3, pointerEvents: 'none' }} />
        <div className="absolute bottom-0 right-0 flex items-end" style={{ zIndex: 4, pointerEvents: 'none' }}>
          <div className="flex items-center gap-2 px-3 py-1.5 sm:px-4 sm:py-2 bg-black/85 border-t border-l border-white/10 rounded-tl-xl">
            <Wordmark height={14} />
            <span className="gc-live-dot" style={{ marginLeft: 2 }} />
            <span style={{ fontSize: 9, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--gc-live-ink)', fontWeight: 700 }}>Live</span>
          </div>
        </div>
        <div className="absolute bottom-0 left-0 w-24 sm:w-32 h-10 sm:h-12 bg-black/80" style={{ zIndex: 3, pointerEvents: 'none' }} />
      </>
    )}

    {/* MJPEG */}
    {isMjpeg && (
      <img
        ref={imgRef}
        src={resolvedUrl}
        className="w-full h-full object-contain bg-black"
        alt="Live"
        onLoad={() => { setStreamEnded(false); setStatus('playing'); emitFeedOnline(); }}
        onError={() => {
          setStreamEnded(true);
          mjpegFailsRef.current += 1;
          if (mjpegFailsRef.current >= 2) emitFeedOffline('mjpeg_offline');
          setTimeout(retryMjpeg, 3000);
        }}
      />
    )}

    {/* HLS video */}
    {!isMjpeg && !isYT && (
      <video
        ref={videoRef}
        className="w-full h-full object-contain bg-black"
        autoPlay
        muted={muted}
        playsInline
        onPlay={() => { pausedRef.current = false; setPaused(false); emitFeedOnline(videoRef.current?.currentTime); }}
        onPause={() => { pausedRef.current = true; setPaused(true); }}
        onEnded={() => { setStreamEnded(true); emitFeedOffline('hls_ended'); }}
      />
    )}

    {/* Translucent watching counter (top-left, clear of top-right score bug) for non-YT */}
    {!isYT && viewerCount != null && (
      <div
        className="absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] bg-black/65 border border-white/12 text-white/95 text-[11px] sm:text-[12px] font-semibold tabular-nums leading-none pointer-events-none"
        aria-label={`${viewerCount.toLocaleString()} watching now`}
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="opacity-85 shrink-0" aria-hidden="true">
          <path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        <span>{viewerCount.toLocaleString()}</span>
        <span className="hidden md:inline text-white/75 font-medium">watching</span>
      </div>
    )}

    {/* Fullscreen Exit/Rotate controls (top-right) for non-YT */}
    {!isYT && fullScreen && (
      <div className="absolute top-3 right-3 z-20 flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setRotateFs((r) => !r); }}
          className="h-9 px-2.5 rounded-lg bg-black/75 border border-white/20 text-white text-[11px] font-bold sm:hidden"
        >
          {rotateFs ? 'Portrait' : 'Rotate'}
        </button>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); toggleFullscreen(); }}
          className="h-9 w-9 rounded-lg bg-black/75 border border-white/20 text-white flex items-center justify-center"
          aria-label="Exit fullscreen"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.4"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
    )}

    {/* Loading state — sirf non-YT */}
    {status === 'loading' && !streamEnded && !isYT && (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/75 z-10">
        <PitchLoader sm text="Connecting broadcast…" sub="Buffering high-framerate camera feed" />
      </div>
    )}

    {/* Error state — sirf non-YT */}
    {status === 'error' && !streamEnded && !isYT && (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-black/80 z-10">
        <div className="w-16 h-16 rounded-full bg-[var(--gc-live-tint)] border border-[var(--gc-border)] flex items-center justify-center">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" strokeWidth="2" style={{ stroke: 'var(--gc-live-ink)' }}><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        </div>
        <div className="text-center flex flex-col gap-1">
          <p className="text-white font-semibold">Stream Unavailable</p>
          <p className="text-white/40 text-xs">{retryCount > 0 ? `Reconnecting... (${retryCount})` : 'Trying to connect'}</p>
        </div>
        <button type="button" onClick={(e) => { e.stopPropagation(); load(); }} className="px-5 py-2 rounded-xl bg-[var(--gc-glass-lens)] hover:bg-[var(--gc-glass-pill)] text-[var(--gc-text)] text-sm font-medium border border-[var(--gc-border)] transition-colors">
          Retry
        </button>
      </div>
    )}

    {/* Stream ended / paused — branded GullyCast slate with smooth fade */}
    <div
      className={`absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#090d1a] z-10 overflow-hidden px-4 text-center transition-opacity duration-300 ${
        streamEnded ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
      aria-hidden={!streamEnded}
    >
      {streamEnded && (
        <>
        <img
          src="/splash/stadium-dusk-wide.webp"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#060912] via-[#090d1a]/75 to-[#060912]/85"
        />
        <img
          src="/gullycast-logo.svg"
          alt="GullyCast"
          className="relative h-9 sm:h-11 w-auto drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)]"
        />
        <div className="relative flex flex-col gap-1">
          <p className="text-white font-bold uppercase tracking-[0.06em] text-base sm:text-lg">
            {isYT ? 'Broadcast Paused' : 'Stream Ended'}
          </p>
          <p className="text-white/70 text-xs max-w-[300px]">
            {isYT
              ? 'Live feed paused or reconnecting. Tap Retry or wait — it will resume automatically.'
              : 'Thanks for watching on GullyCast. Broadcast ended by organizer.'}
          </p>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (isYT) {
              setStreamEnded(false);
              setYtIframeLoaded(false);
              localOfflineEmittedRef.current = false;
              const src = iframeRef.current?.src;
              if (iframeRef.current && src) {
                iframeRef.current.src = '';
                setTimeout(() => { if (iframeRef.current) iframeRef.current.src = src; }, 120);
              }
            } else {
              retryMjpeg();
            }
          }}
          className="relative px-4 py-1.5 rounded-lg bg-white/12 hover:bg-white/22 text-white text-xs font-semibold border border-white/20 transition-colors cursor-pointer"
        >
          Retry
        </button>
        </>
      )}
    </div>

    {/* Score overlay — always render, independent of stream status; nudge below Exit button in fullscreen */}
    {scoreOverlay && (
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ zIndex: 4, '--gc-score-bug-top': fullScreen ? '3.75rem' : '0.75rem' } as React.CSSProperties}
      >
        {scoreOverlay}
      </div>
    )}
  </div>

  {/* ── ALWAYS-VISIBLE FUNCTIONAL CONTROLS BAR BELOW VIDEO ── */}
  <div className="relative z-20 flex items-center justify-between gap-2 px-2.5 sm:px-4 py-2 bg-[#0a0f1c] border-t border-white/10 shrink-0">
    {/* Left: Play/Pause + Mute/Unmute + Volume + Live Sync Clock */}
    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
      {!isMjpeg && (
        <button
          type="button"
          onClick={() => (isYT ? toggleYTPause() : togglePlay())}
          aria-label={effectivePaused ? 'Play stream' : 'Pause stream'}
          title={effectivePaused ? 'Play' : 'Pause'}
          className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center text-white transition-colors shrink-0 cursor-pointer active:scale-95"
        >
          {effectivePaused ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>
          )}
        </button>
      )}

      <button
        type="button"
        onClick={() => (isYT ? (ytMuted ? unmuteYT() : muteYT()) : toggleHlsMute())}
        aria-label={effectiveMuted ? 'Unmute stream' : 'Mute stream'}
        title={effectiveMuted ? 'Unmute' : 'Mute'}
        className={`h-10 px-2.5 sm:px-3 rounded-xl border flex items-center gap-1.5 text-xs font-semibold transition-colors shrink-0 cursor-pointer active:scale-95 ${
          effectiveMuted
            ? 'bg-[var(--gc-live-tint)] border-[var(--gc-live)]/50 text-[var(--gc-live-ink)] hover:bg-[var(--gc-live)]/25'
            : 'bg-white/10 hover:bg-white/20 border-white/10 text-white'
        }`}
      >
        {effectiveMuted ? (
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
        ) : (
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
        )}
        <span className="hidden xs:inline">{effectiveMuted ? 'Unmute' : 'Mute'}</span>
      </button>

      {!isYT && !isMjpeg && (
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={muted ? 0 : volume}
          onChange={(e) => {
            const v = +e.target.value;
            setVolume(v);
            setMuted(v === 0);
            if (videoRef.current) {
              videoRef.current.volume = v;
              videoRef.current.muted = v === 0;
            }
          }}
          aria-label="Volume"
          className="w-16 h-1 accent-white cursor-pointer hidden md:block"
        />
      )}

      {/* Synced Multi-Camera Match Clock */}
      <div className="flex items-center gap-1.5 min-w-0 pl-1">
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${syncClockPaused ? 'bg-[var(--gc-ochre)]' : 'bg-[var(--gc-live)] animate-pulse'}`} />
        <span className="text-white/80 text-[11px] font-semibold tabular-nums truncate">
          {syncTimerSec !== null
            ? `${formatSyncClock(syncTimerSec)}${syncClockPaused ? ' · Paused' : ''}`
            : 'LIVE'}
        </span>
      </div>
    </div>

    {/* Right: Go Live + Quality + PiP (HLS) + Rotate (Mobile FS) + Fullscreen */}
    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
      <button
        type="button"
        onClick={handleGoLive}
        title={isYT && ytBehindSec > 30 ? 'Jump back to live edge' : 'Sync to live edge'}
        className={`h-10 px-2.5 sm:px-3 rounded-xl border text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95 ${
          ytBehindSec > 30 || effectivePaused
            ? 'bg-[var(--gc-live)] border-[var(--gc-live)] text-white'
            : 'bg-white/10 hover:bg-white/20 border-white/10 text-white'
        }`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${ytSyncingLive ? 'bg-[var(--gc-ochre)] animate-ping' : ytBehindSec > 30 || effectivePaused ? 'bg-white animate-pulse' : 'bg-[var(--gc-live)] animate-pulse'}`} />
        <span>
          {ytSyncingLive
            ? 'Syncing…'
            : isYT && ytBehindSec > 30
              ? `Live (${formatBehindLive(ytBehindSec)})`
              : effectivePaused
                ? 'Go Live'
                : 'Live'}
        </span>
      </button>

      {/* Quality picker — functional for BOTH YouTube & HLS */}
      {!isMjpeg && (
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowQuality((v) => !v)}
            className="h-10 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/10 text-white text-[11px] font-bold transition-colors cursor-pointer"
            title="Video quality"
          >
            {quality === 'AUTO' ? 'HD' : quality}
          </button>
          {showQuality && (
            <div className="absolute bottom-12 right-0 bg-[var(--gc-raised)] border border-[var(--gc-border-strong)] rounded-xl overflow-hidden shadow-2xl w-28 z-50">
              {['AUTO', '1080p', '720p', '480p', '360p'].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setQuality(q);
                    setShowQuality(false);
                    if (isYT) applyYtQuality(q);
                    else applyHlsQuality(q);
                  }}
                  className={`w-full px-3.5 py-2 text-xs text-left transition-colors ${quality === q ? 'bg-[var(--gc-brand-tint)] text-[var(--gc-live-ink)] font-bold' : 'text-[var(--gc-text-2)] hover:bg-white/10'}`}
                >
                  {q === 'AUTO' ? 'Auto (HD)' : q}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Rotate button on mobile fullscreen */}
      {fullScreen && (
        <button
          type="button"
          onClick={() => setRotateFs((r) => !r)}
          className="h-10 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/10 text-white text-[11px] font-bold sm:hidden"
          aria-label="Rotate video"
        >
          {rotateFs ? '90°' : 'Turn'}
        </button>
      )}

      {/* Fullscreen */}
      <button
        type="button"
        onClick={toggleFullscreen}
        aria-label={fullScreen ? 'Exit fullscreen' : 'Enter fullscreen'}
        title={fullScreen ? 'Exit Fullscreen' : 'Fullscreen'}
        className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center text-white transition-colors shrink-0 cursor-pointer active:scale-95"
      >
        {fullScreen ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2"><path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/></svg>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>
        )}
      </button>
    </div>
  </div>

  {/* ── Synced Multi-Camera Switcher ── */}
  {streams.length > 1 && (
    <div className="flex bg-[var(--gc-sunken)] border-t border-[var(--gc-border)] shrink-0 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
      {streams.map((s, i) => {
        const active = activeCam === s.key;
        return (
          <button
            key={`${s.key}-${s.label}-${i}`}
            type="button"
            onClick={() => {
              setActiveCam(s.key);
              setYtPaused(false);
              ytPausedRef.current = false;
              userPausedYtRef.current = false;
            }}
            className={`flex-1 min-w-[110px] flex items-center justify-center gap-1.5 py-2.5 px-3 transition-all relative cursor-pointer ${
              active ? 'text-[var(--gc-text)] bg-[var(--gc-glass-field)]' : 'text-[var(--gc-text-3)] hover:text-[var(--gc-text-2)]'
            }`}
          >
            {active && (
              <span className="absolute top-0 left-0 right-0 h-[2px]" style={{ background: 'linear-gradient(90deg, var(--gc-brand), var(--gc-ochre))' }} />
            )}
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="flex-shrink-0"><path d="M23 7 16 12 23 17V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>
            <span className="text-[11px] font-semibold truncate max-w-[110px]">{s.label}</span>
            {active && <span className="w-1.5 h-1.5 rounded-full bg-[var(--gc-live)] animate-pulse flex-shrink-0" />}
          </button>
        );
      })}
    </div>
  )}
  </div>
  );
}

const VideoPlayer = memo(VideoPlayerInner);
export default VideoPlayer;
