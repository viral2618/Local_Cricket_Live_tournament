'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { Socket } from 'socket.io-client';
import { appSocket } from '@/lib/appSocket';
import { AdminCard, inputCls, selectCls } from './AdminShared';
import { Icon } from './Icon';

const YouTubeThumbnailDesigner = dynamic(() => import('./YouTubeThumbnailDesigner'), {
  ssr: false,
  loading: () => (
    <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-6 text-center text-xs text-[var(--gc-text-3)]">
      Loading thumbnail designer…
    </div>
  ),
});

interface MatchOption {
  id: string;
  title: string;
}

interface YouTubeBroadcastSummary {
  id: string;
  title: string;
  lifeCycleStatus: string;
  privacyStatus: string;
  watchUrl: string;
  boundStreamId: string | null;
}

interface YouTubeStatus {
  connected: boolean;
  configured: boolean;
  redirectUri: string;
  channelId?: string;
  channelTitle?: string;
  channelThumbnail?: string;
  hasChannel?: boolean;
  liveEnabled?: boolean;
  errorCode?: 'api_disabled' | 'live_not_enabled' | 'embed_not_allowed' | 'unknown';
  enableApiUrl?: string;
  setupError?: string;
  broadcasts?: YouTubeBroadcastSummary[];
  relayAvailable?: boolean;
}

interface LiveSession {
  broadcastId: string;
  streamId: string;
  watchUrl: string;
  embedUrl: string;
  rtmpServerUrl: string;
  streamKey: string;
  rtmpFullUrl: string;
  privacyStatus: 'unlisted' | 'public';
  latencyPreference: 'ultraLow' | 'low' | 'normal';
  syncDelaySec: number;
  savedToMatch: boolean;
  matchStreamId: string | null;
  relayId?: string | null;
  relayAvailable?: boolean;
  offsetSec?: number;
  cameraName?: string;
  thumbnailStatus?: 'queued' | 'applied' | 'skipped' | 'failed';
  thumbnailMessage?: string;
}

interface Props {
  matches: MatchOption[];
  selectedMatchId: string;
  token?: string | null;
  onStreamCreated: () => void;
  standalone?: boolean;
  defaultSource?: 'phone' | 'prism';
}

export default function YouTubeGoLivePanel({
  matches,
  selectedMatchId,
  token,
  onStreamCreated,
  standalone = false,
  defaultSource = 'phone',
}: Props) {
  const [status, setStatus] = useState<YouTubeStatus | null>(null);
  const [checking, setChecking] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState<string>('');
  const [notice, setNotice] = useState('');

  const [streamPurpose, setStreamPurpose] = useState<'match' | 'auction' | 'opening' | 'champion'>('match');
  const [matchId, setMatchId] = useState(selectedMatchId || '');
  const [cameraName, setCameraName] = useState('Main Camera');
  const [title, setTitle] = useState('');
  const [savingToEvent, setSavingToEvent] = useState(false);
  const [savedEventUrl, setSavedEventUrl] = useState<string | null>(null);
  const [privacy, setPrivacy] = useState<'unlisted' | 'public'>('unlisted');
  const [latency, setLatency] = useState<'ultraLow' | 'low' | 'normal'>('ultraLow');
  const [autoThumbnail, setAutoThumbnail] = useState(true);
  const [hasCustomTemplate, setHasCustomTemplate] = useState(false);
  const [templatePreviewUrl, setTemplatePreviewUrl] = useState<string | null>(null);
  const [templateBusy, setTemplateBusy] = useState(false);
  const [templateNote, setTemplateNote] = useState('');
  const [thumbMode, setThumbMode] = useState<'closed' | 'designer' | 'upload'>('closed');

  const [liveSession, setLiveSession] = useState<LiveSession | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [ingestState, setIngestState] = useState<{
    streamStatus: string;
    healthStatus: string;
    lifeCycleStatus: string;
  } | null>(null);

  // Built-in FREE in-browser camera broadcaster (no Larix / no 60-min limit)
  const [camLive, setCamLive] = useState(false);
  const [camStarting, setCamStarting] = useState(false);
  const [camFacing, setCamFacing] = useState<'environment' | 'user'>('environment');
  const [camMicOn, setCamMicOn] = useState(true);
  const [camQuality, setCamQuality] = useState<'480p' | '720p'>('480p');
  const [camFullscreen, setCamFullscreen] = useState(false);
  const [camRotate, setCamRotate] = useState(false);
  const [camSeconds, setCamSeconds] = useState(0);
  const [camMbSent, setCamMbSent] = useState(0);
  const [camMode, setCamMode] = useState('');
  const [camError, setCamError] = useState('');
  const [showExternalDetails, setShowExternalDetails] = useState(defaultSource === 'prism');
  const [showPhoneBackup, setShowPhoneBackup] = useState(defaultSource !== 'prism');
  const [everActive, setEverActive] = useState(false);

  const previewRef = useRef<HTMLVideoElement>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const relaySocketRef = useRef<Socket | null>(null);
  const camTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const wakeLockRef = useRef<any>(null);
  const bytesSentRef = useRef(0);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (selectedMatchId) {
      setMatchId(selectedMatchId);
      const found = matches.find((m) => m.id === selectedMatchId);
      if (found && !title) setTitle(found.title);
    }
  }, [selectedMatchId, matches]);

  const fetchStatus = useCallback(async () => {
    setChecking(true);
    try {
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch('/api/youtube/status', {
        credentials: 'include',
        cache: 'no-store',
        headers,
      });
      const raw = await res.text();
      let data: any = null;
      try {
        data = raw ? JSON.parse(raw) : null;
      } catch {
        data = null;
      }
      if (res.ok && data) {
        setStatus(data);
        setError('');
      } else if (data?.error) {
        setError(data.error);
      } else if (res.status === 404) {
        setError('YouTube API proxy (/api/youtube/status) is not deployed yet on this web build. Push latest code & redeploy Vercel.');
      } else {
        setError(`YouTube setup API returned HTTP ${res.status}.`);
      }
    } catch {
      setError('Could not reach YouTube setup API.');
    } finally {
      setChecking(false);
    }
  }, [token]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  // Handle same-tab OAuth redirect completion (used automatically in installed PWAs or when popups are blocked)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      const oauthResult = url.searchParams.get('yt_oauth');
      if (!oauthResult) return;
      const oauthErr = url.searchParams.get('yt_error');
      url.searchParams.delete('yt_oauth');
      url.searchParams.delete('yt_error');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      if (oauthResult === 'success') {
        setError('');
        setNotice('YouTube account connected.');
        setConnecting(false);
        fetchStatus();
      } else {
        setNotice('');
        setError(oauthErr || 'YouTube connection failed. Please try again.');
        setConnecting(false);
      }
    } catch {}
  }, [fetchStatus]);

  // Listen for OAuth popup completion with strict same-origin & source validation
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const type = event.data?.type;
      if (type === 'OAUTH_AUTH_SUCCESS') {
        setConnecting(false);
        setError('');
        setNotice('YouTube account connected.');
        popupRef.current = null;
        fetchStatus();
      } else if (type === 'OAUTH_AUTH_ERROR') {
        setConnecting(false);
        setError(event.data?.error || 'YouTube connection failed.');
        popupRef.current = null;
      }
    }
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [fetchStatus]);

  // Poll camera ingest health while a live session is active
  useEffect(() => {
    if (!liveSession) return;
    let active = true;
    const check = async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try {
        const headers: Record<string, string> = {};
        if (token) headers['Authorization'] = `Bearer ${token}`;
        const res = await fetch(
          `/api/youtube/stream-status/${encodeURIComponent(liveSession.streamId)}?broadcastId=${encodeURIComponent(liveSession.broadcastId)}`,
          { credentials: 'include', cache: 'no-store', headers }
        );
        if (!res.ok || !active) return;
        const data = await res.json();
        if (active) {
          setIngestState(data);
          if (data?.streamStatus === 'active' || data?.lifeCycleStatus === 'live') {
            setEverActive(true);
          }
        }
      } catch {}
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    check();
    const id = setInterval(check, 5000);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [liveSession, token]);

  // Poll background YouTube thumbnail upload status until resolved
  useEffect(() => {
    const broadcastId = liveSession?.broadcastId;
    if (!broadcastId || liveSession?.thumbnailStatus !== 'queued') return;
    let active = true;
    let attempts = 0;
    const maxAttempts = 12;

    const poll = async () => {
      attempts += 1;
      try {
        const headers: Record<string, string> = {};
        if (token) headers['Authorization'] = `Bearer ${token}`;
        const res = await fetch(
          `/api/youtube/thumbnail-status/${encodeURIComponent(broadcastId)}`,
          { credentials: 'include', cache: 'no-store', headers }
        );
        if (!res.ok || !active) return;
        const data = await res.json();
        if (!active || !data?.status || data.status === 'queued') {
          if (attempts >= maxAttempts) clearInterval(timer);
          return;
        }
        clearInterval(timer);
        if (data.status === 'unknown') return;
        setLiveSession((prev) =>
          prev && prev.broadcastId === broadcastId
            ? {
                ...prev,
                thumbnailStatus: data.status,
                thumbnailMessage: data.message || prev.thumbnailMessage,
              }
            : prev
        );
        if (data.message) {
          setNotice((prev) => {
            const base = prev
              .replace(/\s*Uploading custom thumbnail in background…/g, '')
              .trim();
            return base ? `${base} ${data.message}` : data.message;
          });
        }
      } catch {
        if (attempts >= maxAttempts) clearInterval(timer);
      }
    };

    const timer = setInterval(() => {
      void poll();
    }, 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [liveSession?.broadcastId, liveSession?.thumbnailStatus, token]);

  const stopBuiltInCamera = useCallback((silent = false) => {
    if (camTimerRef.current) {
      clearInterval(camTimerRef.current);
      camTimerRef.current = null;
    }
    if (recorderRef.current) {
      try {
        if (recorderRef.current.state !== 'inactive') recorderRef.current.stop();
      } catch {}
      recorderRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (previewRef.current) {
      previewRef.current.srcObject = null;
    }
    if (relaySocketRef.current) {
      try { relaySocketRef.current.emit('yt-relay:stop'); } catch {}
      try { relaySocketRef.current.disconnect(); } catch {}
      relaySocketRef.current = null;
    }
    if (wakeLockRef.current) {
      try { wakeLockRef.current.release?.(); } catch {}
      wakeLockRef.current = null;
    }
    setCamLive(false);
    setCamStarting(false);
    setCamFullscreen(false);
    setCamRotate(false);
    setCamMode('');
    try { (screen.orientation as any)?.unlock?.(); } catch {}
    if (!silent) {
      setNotice('Camera stream stopped.');
    }
  }, []);

  useEffect(() => {
    return () => {
      stopBuiltInCamera(true);
    };
  }, [stopBuiltInCamera]);

  // Prefer H.264 first so Render uses ZERO-CPU passthrough (-c:v copy) instead of transcoding!
  function pickSupportedMime(): { mime: string; isH264: boolean } {
    if (typeof MediaRecorder === 'undefined') return { mime: '', isH264: false };
    const candidates: Array<{ mime: string; isH264: boolean }> = [
      { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', isH264: true },
      { mime: 'video/mp4;codecs=avc1,mp4a.40.2', isH264: true },
      { mime: 'video/mp4', isH264: true },
      { mime: 'video/webm;codecs=h264,opus', isH264: true },
      { mime: 'video/webm;codecs=vp8,opus', isH264: false },
      { mime: 'video/webm', isH264: false },
    ];
    for (const c of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(c.mime)) return c;
      } catch {}
    }
    return { mime: '', isH264: false };
  }

  async function startBuiltInCamera() {
    if (!liveSession?.relayId) {
      setCamError('Stream relay session missing. Click "+ Add Another Camera" to create a fresh broadcast.');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCamError('This browser does not support camera access. Open GullyCast in Safari (iOS) or Chrome (Android).');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setCamError('Your browser does not support MediaRecorder live streaming. Use PRISM Live Studio or the free YouTube mobile app.');
      return;
    }

    setCamError('');
    setError('');
    setNotice('');
    setCamStarting(true);
    setCamFullscreen(true);
    // Auto-switch into true landscape orientation on mobile phones
    try {
      const isPortraitPhone =
        typeof window !== 'undefined' &&
        window.innerWidth <= 900 &&
        window.innerHeight > window.innerWidth;
      if (isPortraitPhone) setCamRotate(true);
      (screen.orientation as any)?.lock?.('landscape')?.then(() => {
        setCamRotate(false);
      }).catch(() => {});
    } catch {}
    bytesSentRef.current = 0;
    setCamMbSent(0);
    setCamSeconds(0);

    try {
      const is720 = camQuality === '720p';
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: camFacing },
          width: { ideal: is720 ? 1280 : 854 },
          height: { ideal: is720 ? 720 : 480 },
          aspectRatio: { ideal: 16 / 9 },
          frameRate: { ideal: 24, max: 24 },
        },
        audio: camMicOn
          ? { echoCancellation: true, noiseSuppression: true }
          : false,
      });
      mediaStreamRef.current = stream;
      if (previewRef.current) {
        previewRef.current.srcObject = stream;
        previewRef.current.play().catch(() => {});
      }

      // Keep phone screen awake while streaming so iOS/Android doesn't lock & kill the camera
      try {
        const wl = (navigator as any).wakeLock;
        if (wl?.request) {
          wakeLockRef.current = await wl.request('screen');
        }
      } catch {}

      const apiUrl = process.env.NEXT_PUBLIC_API_URL || '';
      const sock = appSocket(apiUrl);
      relaySocketRef.current = sock;

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Could not connect to streaming server.')), 10000);
        if (sock.connected) {
          clearTimeout(timeout);
          resolve();
          return;
        }
        sock.once('connect', () => {
          clearTimeout(timeout);
          resolve();
        });
        sock.once('connect_error', (err) => {
          clearTimeout(timeout);
          reject(err || new Error('Socket connection failed.'));
        });
      });

      sock.on('yt-relay:status', (st: { state: string; mode?: string; message?: string }) => {
        if (st.mode) setCamMode(st.mode);
        if (st.state === 'error') {
          setCamError(st.message || 'Relay stopped with an error.');
          stopBuiltInCamera(true);
        } else if (st.state === 'stopped') {
          stopBuiltInCamera(true);
        }
      });

      const chosen = pickSupportedMime();
      const hasAudio = stream.getAudioTracks().length > 0;
      const ack = await new Promise<{ ok: boolean; mode?: string; error?: string }>((resolve) => {
        const t = setTimeout(() => resolve({ ok: false, error: 'Server relay did not respond.' }), 10000);
        sock.emit(
          'yt-relay:start',
          {
            relayId: liveSession.relayId,
            hasAudio,
            isH264: chosen.isH264,
            quality: camQuality,
          },
          (res: any) => {
            clearTimeout(t);
            resolve(res || { ok: false, error: 'Failed to start relay.' });
          }
        );
      });

      if (!ack.ok) {
        throw new Error(ack.error || 'Could not start built-in camera relay.');
      }
      if (ack.mode) setCamMode(ack.mode);

      const videoBps = is720 ? 1_500_000 : 950_000;
      const recorder = new MediaRecorder(
        stream,
        chosen.mime
          ? { mimeType: chosen.mime, videoBitsPerSecond: videoBps, audioBitsPerSecond: 96_000 }
          : { videoBitsPerSecond: videoBps }
      );
      recorderRef.current = recorder;

      recorder.ondataavailable = async (ev) => {
        if (!ev.data || ev.data.size === 0) return;
        const s = relaySocketRef.current;
        if (!s || !s.connected) return;
        try {
          const buf = await ev.data.arrayBuffer();
          bytesSentRef.current += buf.byteLength;
          s.emit('yt-relay:chunk', buf);
        } catch {}
      };

      recorder.onerror = () => {
        setCamError('Camera recorder interrupted. Please try starting again.');
        stopBuiltInCamera(true);
      };

      // 1500ms chunk cadence reduces WebSocket overhead, phone CPU heat & Render jitter
      recorder.start(1500);
      setCamLive(true);
      setCamStarting(false);
      setNotice('Camera is LIVE to YouTube! YouTube auto-starts in ~5–15s and syncs with the scoreboard.');
      // Update timer & Uploaded MB counter once per second (avoids extra React re-renders per chunk)
      camTimerRef.current = setInterval(() => {
        setCamSeconds((s) => s + 1);
        setCamMbSent(bytesSentRef.current / (1024 * 1024));
      }, 1000);
    } catch (err: any) {
      stopBuiltInCamera(true);
      setCamError(err?.message || 'Failed to access camera or start live stream.');
    }
  }

  function fmtDur(sec: number) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return h > 0
      ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function isStandalonePwa(): boolean {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.matchMedia?.('(display-mode: fullscreen)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true
    );
  }

  function buildOAuthReturnPath(): string {
    if (typeof window === 'undefined') return '/admin/live';
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('yt_oauth');
      url.searchParams.delete('yt_error');
      return `${url.pathname}${url.search}`;
    } catch {
      return '/admin/live';
    }
  }

  async function requestAuthUrl(mode: 'popup' | 'redirect', headers: Record<string, string>) {
    const params = new URLSearchParams({
      mode,
      returnTo: buildOAuthReturnPath(),
    });
    const res = await fetch(`/api/youtube/auth/url?${params.toString()}`, {
      credentials: 'include',
      headers,
    });
    const data = await res.json();
    return { res, data };
  }

  async function handleConnect() {
    setError('');
    setNotice('');
    setConnecting(true);
    try {
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      // In installed PWA standalone mode (iOS/Android), OAuth popups fail or lose window.opener.
      // Use a clean same-tab redirect that returns straight back to this screen.
      if (isStandalonePwa()) {
        const { res, data } = await requestAuthUrl('redirect', headers);
        if (!res.ok || !data?.url) {
          setError(data?.error || 'Unable to start Google sign-in.');
          setConnecting(false);
          return;
        }
        window.location.assign(data.url);
        return;
      }

      const { res, data } = await requestAuthUrl('popup', headers);
      if (!res.ok || !data?.url) {
        setError(data?.error || 'Unable to start Google sign-in.');
        setConnecting(false);
        return;
      }
      const popup = window.open(data.url, 'yt_oauth_popup', 'width=600,height=700');
      if (!popup) {
        // Popup blocked by browser/webview — gracefully fall back to same-tab redirect.
        const fallback = await requestAuthUrl('redirect', headers);
        if (!fallback.res.ok || !fallback.data?.url) {
          setError(fallback.data?.error || 'Unable to start Google sign-in.');
          setConnecting(false);
          return;
        }
        window.location.assign(fallback.data.url);
        return;
      }
      popupRef.current = popup;
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      pollTimerRef.current = setInterval(() => {
        if (popup.closed) {
          if (pollTimerRef.current) clearInterval(pollTimerRef.current);
          popupRef.current = null;
          setConnecting(false);
          fetchStatus();
        }
      }, 600);
    } catch {
      setError('Failed to open Google sign-in.');
      setConnecting(false);
    }
  }

  async function handleDisconnect() {
    setError('');
    setNotice('');
    try {
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      await fetch('/api/youtube/disconnect', {
        method: 'POST',
        credentials: 'include',
        headers,
      });
      stopBuiltInCamera(true);
      setLiveSession(null);
      setIngestState(null);
      setEverActive(false);
      setNotice('YouTube account disconnected.');
      fetchStatus();
    } catch {
      setError('Failed to disconnect YouTube.');
    }
  }

  const loadCustomThumbPreview = useCallback(async (authToken: string) => {
    try {
      const res = await fetch('/api/youtube/thumbnail-template/image', {
        credentials: 'include',
        headers: { Authorization: `Bearer ${authToken}` },
        cache: 'no-store',
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      setTemplatePreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return objUrl;
      });
    } catch {}
  }, []);

  useEffect(() => {
    if (!token) return;
    fetch('/api/youtube/thumbnail-template', {
      credentials: 'include',
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (typeof d?.hasCustomTemplate === 'boolean') {
          setHasCustomTemplate(d.hasCustomTemplate);
          if (d.hasCustomTemplate) void loadCustomThumbPreview(token);
        }
      })
      .catch(() => {});
  }, [token, loadCustomThumbPreview]);

  useEffect(() => {
    return () => {
      if (templatePreviewUrl) URL.revokeObjectURL(templatePreviewUrl);
    };
  }, [templatePreviewUrl]);

  const uploadThumbnailBlob = useCallback(
    async (file: Blob | File, filename = 'custom-thumbnail.jpg') => {
      if (!token) return;
      setTemplateBusy(true);
      setTemplateNote('');
      try {
        const form = new FormData();
        form.append('template', file, filename);
        const res = await fetch('/api/youtube/thumbnail-template', {
          method: 'POST',
          credentials: 'include',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
        const data = await res.json();
        if (!res.ok) {
          setTemplateNote(data?.error || 'Could not upload thumbnail.');
          return;
        }
        setHasCustomTemplate(true);
        setAutoThumbnail(true);
        await loadCustomThumbPreview(token);
        setThumbMode('closed');
        setTemplateNote('Custom thumbnail ready (1280×720 JPEG). It uploads in background when you go live.');
      } catch {
        setTemplateNote('Network error uploading thumbnail.');
      } finally {
        setTemplateBusy(false);
      }
    },
    [token, loadCustomThumbPreview]
  );

  async function handleTemplateUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    await uploadThumbnailBlob(file, file.name || 'custom-thumbnail.jpg');
  }

  async function handleResetTemplate() {
    if (!token) return;
    setTemplateBusy(true);
    setTemplateNote('');
    try {
      const res = await fetch('/api/youtube/thumbnail-template', {
        method: 'DELETE',
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setHasCustomTemplate(false);
        setTemplatePreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
        setTemplateNote('Custom thumbnail removed.');
      }
    } catch {
      setTemplateNote('Could not remove thumbnail.');
    } finally {
      setTemplateBusy(false);
    }
  }

  async function handleSaveToCeremony(targetKind: 'opening' | 'champion', session: LiveSession) {
    if (!token) {
      setError('Admin login token missing — please sign in again.');
      return;
    }
    setSavingToEvent(true);
    setError('');
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };
      const listRes = await fetch('/api/admin/events', {
        headers,
        credentials: 'include',
        cache: 'no-store',
      });
      const listData = await listRes.json().catch(() => ({}));
      if (!listRes.ok) {
        setError(listData?.error || 'Could not load existing ceremony events.');
        return;
      }
      const list = Array.isArray(listData?.streams) ? listData.streams : [];
      const existing = list.find((s: any) => s.kind === targetKind);

      const defaultTitle =
        title.trim() ||
        (targetKind === 'opening'
          ? 'Opening Ceremony — Match Kickoff'
          : 'Grand Finale — Champion Ceremony');

      const payload: Record<string, unknown> = {
        youtubeUrl: session.watchUrl,
        status: 'live',
        exclusiveLive: true,
      };

      let eventId = existing?.id || '';
      if (existing) {
        const res = await fetch(`/api/admin/events/${encodeURIComponent(existing.id)}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          setError(errData?.error || 'Could not update Ceremony event.');
          return;
        }
      } else {
        const res = await fetch('/api/admin/events', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            id: targetKind === 'opening' ? 'opening-ceremony' : 'final-champion',
            title: defaultTitle,
            kind: targetKind,
            headline: targetKind === 'opening' ? 'OPENING NIGHT' : 'ONE LAST BATTLE',
            ...payload,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data?.error || 'Could not create Ceremony event.');
          return;
        }
        eventId = data?.stream?.id || '';
      }

      if (eventId) {
        setSavedEventUrl(`/events/${eventId}`);
        setNotice(
          `Linked YouTube URL to ${targetKind === 'opening' ? 'Opening Ceremony' : 'Final Champion'} (/events/${eventId}). Your RTMP URL & Stream Key backup stays safely in All Streams below.`
        );
      }
    } catch {
      setError('Network error while saving to Ceremony page.');
    } finally {
      setSavingToEvent(false);
    }
  }

  function handleSelectPurpose(next: 'match' | 'auction' | 'opening' | 'champion') {
    setStreamPurpose(next);
    setSavedEventUrl(null);
    setError('');
    if (next === 'match') {
      setCameraName('Main Camera');
      const found = matches.find((m) => m.id === matchId);
      if (found) setTitle(found.title);
    } else if (next === 'auction') {
      setCameraName('Auction Stage');
      setTitle('Live Player Auction');
    } else if (next === 'opening') {
      setCameraName('Opening Ceremony');
      setTitle('Opening Ceremony — Match Kickoff');
    } else {
      setCameraName('Ceremony');
      setTitle('Grand Finale — Champion Ceremony');
    }
  }

  async function handleGoLive(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setErrorCode('');
    setNotice('');
    setSavedEventUrl(null);
    const activeMatchId = streamPurpose === 'match' ? matchId : '';
    const effectiveTitle =
      title.trim() || (activeMatchId ? matches.find((m) => m.id === activeMatchId)?.title : '') || '';
    if (!effectiveTitle) {
      setError(
        streamPurpose === 'match'
          ? 'Select a match or enter a broadcast title.'
          : 'Enter a broadcast title.'
      );
      return;
    }

    setCreating(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const defaultCam =
        streamPurpose === 'auction'
          ? 'Auction Stage'
          : streamPurpose === 'opening'
          ? 'Opening Ceremony'
          : streamPurpose === 'champion'
          ? 'Ceremony'
          : 'Main Camera';

      const res = await fetch('/api/youtube/go-live', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          matchId: activeMatchId || undefined,
          purpose: streamPurpose,
          title: effectiveTitle,
          privacyStatus: privacy,
          latencyPreference: latency,
          cameraName: cameraName.trim() || defaultCam,
          autoThumbnail,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorCode(String(data?.errorCode || ''));
        setError(data?.error || 'Failed to create YouTube broadcast.');
        return;
      }
      const resolvedCam = cameraName.trim() || defaultCam;
      setLiveSession({ ...data, cameraName: resolvedCam });
      setEverActive(false);
      setIngestState({ streamStatus: 'ready', healthStatus: 'noData', lifeCycleStatus: 'created' });
      const offsetNote =
        (data.offsetSec ?? 0) > 0
          ? ` Clock resumed at +${fmtDur(data.offsetSec)} (scoring untouched).`
          : '';
      const thumbNote = data.thumbnailMessage ? ` ${data.thumbnailMessage}` : '';
      setNotice(
        (data.savedToMatch
          ? `YouTube broadcast created and attached to the match! Sync delay set to ${data.syncDelaySec}s. URL & Stream Key saved below in All Streams.${offsetNote}`
          : streamPurpose === 'auction'
          ? 'Auction broadcast created & saved below in All Streams (YouTube URL + RTMP & Stream Key backup).'
          : streamPurpose === 'opening' || streamPurpose === 'champion'
          ? `${streamPurpose === 'opening' ? 'Opening Ceremony' : 'Final Champion'} broadcast created & saved below in All Streams (YouTube URL + RTMP & Stream Key backup).`
          : 'YouTube broadcast created & saved below in All Streams (YouTube URL + RTMP & Stream Key backup).') + thumbNote
      );
      onStreamCreated();
    } catch {
      setError('Network error while creating YouTube broadcast.');
    } finally {
      setCreating(false);
    }
  }

  async function handleTransition(broadcastStatus: 'live' | 'complete', attempt = 0) {
    if (!liveSession) return;
    if (attempt === 0) {
      setError('');
      setNotice('');
    }
    setTransitioning(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const activeMatchId = streamPurpose === 'match' ? matchId : '';

      const res = await fetch('/api/youtube/transition', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          broadcastId: liveSession.broadcastId,
          broadcastStatus,
          latencyPreference: liveSession.latencyPreference,
          matchId: activeMatchId || undefined,
          cameraName: cameraName.trim() || 'Main Camera',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || `Could not switch broadcast to ${broadcastStatus}.`);
        setTransitioning(false);
        return;
      }

      const nextLife = data.lifeCycleStatus || broadcastStatus;
      if (nextLife === 'live' || data.streamStatus === 'active') {
        setEverActive(true);
      }
      setIngestState((prev) => ({
        streamStatus: data.streamStatus && data.streamStatus !== 'unknown'
          ? data.streamStatus
          : prev?.streamStatus || 'active',
        healthStatus: prev?.healthStatus || 'good',
        lifeCycleStatus: nextLife,
      }));

      if (data.attached || (broadcastStatus === 'live' && nextLife === 'live') || broadcastStatus === 'complete' || data.streamEnded) {
        onStreamCreated();
      }
      if (broadcastStatus === 'complete' && camLive) {
        stopBuiltInCamera(true);
      }

      setNotice(
        data?.message ||
          (broadcastStatus === 'live'
            ? 'Broadcast is LIVE and scoreboard timer is synced!'
            : 'Broadcast ended. Replay is saved automatically on YouTube.')
      );

      // Auto-retry cleanly when YouTube is stepping through testStarting/liveStarting
      if (broadcastStatus === 'live' && data.retryRecommended && nextLife !== 'live' && attempt < 4) {
        setTimeout(() => {
          void handleTransition('live', attempt + 1);
        }, 3000);
        return;
      }
    } catch {
      setError('Network error while updating broadcast status.');
    }
    setTransitioning(false);
  }

  function copyValue(label: string, value: string) {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 1600);
  }

  const callbackUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/youtube/callback`
      : status?.redirectUri || '/api/youtube/callback';

  return (
    <AdminCard title={standalone ? 'Live Broadcast Studio' : 'YouTube Direct Go Live'}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[var(--gc-text-3)] text-[11px] leading-relaxed flex-1 min-w-[200px]">
            Connect your YouTube account once — GullyCast creates the broadcast, attaches it to your
            match, and locks the live score sync timer for viewers.
          </p>
          {!standalone && (
            <Link
              href={matchId ? `/admin/live?matchId=${encodeURIComponent(matchId)}` : '/admin/live'}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--gc-live)] text-white text-[11px] font-bold hover:opacity-90"
            >
              Open Live Studio →
            </Link>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-[var(--gc-live)]/30 bg-[var(--gc-live-tint)] px-3.5 py-2.5 text-xs text-[var(--gc-live-ink)] flex flex-col gap-2">
            <div className="leading-relaxed">{error}</div>
            {(errorCode === 'embed_not_allowed' || errorCode === 'live_not_enabled') && (
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="https://studio.youtube.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--gc-ochre)] text-[#090c12] font-bold text-[11px] hover:opacity-90"
                >
                  Open YouTube Studio →
                </a>
                <span className="text-[11px] text-[var(--gc-text-2)]">
                  Settings → Channel → Feature eligibility → Advanced features enable karein.
                </span>
              </div>
            )}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-[var(--gc-green)]/30 bg-[var(--gc-green-tint)] px-3 py-2 text-xs text-[var(--gc-green-ink)]">
            {notice}
          </div>
        )}

        {checking ? (
          <div className="text-xs text-[var(--gc-text-3)] py-2">Checking YouTube connection…</div>
        ) : !status?.configured ? (
          <div className="rounded-xl border border-[var(--gc-ochre)]/30 bg-[var(--gc-ochre-tint)] px-3.5 py-3 flex flex-col gap-2 text-xs text-[var(--gc-text-2)]">
            <div className="font-semibold text-[var(--gc-ochre-ink)]">
              Google OAuth setup needed for auto Go Live
            </div>
            <p className="leading-relaxed">
              Add <code className="font-mono text-[var(--gc-text)]">GOOGLE_CLIENT_ID</code> and{' '}
              <code className="font-mono text-[var(--gc-text)]">GOOGLE_CLIENT_SECRET</code> in your
              environment secrets, and add this authorized redirect URI in Google Cloud Console:
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 min-w-0 truncate rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--gc-text)]">
                {callbackUrl}
              </code>
              <button
                type="button"
                onClick={() => copyValue('cb', callbackUrl)}
                className="shrink-0 px-2.5 py-1.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] text-[11px] font-semibold text-[var(--gc-text)]"
              >
                {copiedField === 'cb' ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        ) : !status.connected ? (
          <button
            type="button"
            onClick={handleConnect}
            disabled={connecting}
            className="w-full py-2.5 px-4 rounded-xl bg-[var(--gc-live)] hover:opacity-90 text-white font-bold text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-50"
          >
            <Icon name="video" size={16} />
            <span>{connecting ? 'Waiting for Google sign-in…' : 'Connect YouTube Account'}</span>
          </button>
        ) : (
          <div className="flex flex-col gap-3">
            {/* Connected channel + setup check */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] px-3 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                {status.channelThumbnail ? (
                  <img
                    src={status.channelThumbnail}
                    alt={status.channelTitle || 'YouTube channel'}
                    className="w-8 h-8 rounded-full object-cover shrink-0 border border-[var(--gc-border)]"
                  />
                ) : (
                  <span className="w-8 h-8 rounded-full bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] grid place-items-center shrink-0">
                    <Icon name="video" size={15} />
                  </span>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--gc-text)] truncate">
                    {status.channelTitle || 'YouTube connected'}
                  </div>
                  <div className="text-[11px] text-[var(--gc-text-3)]">
                    {status.liveEnabled
                      ? 'Ready for live streaming'
                      : status.errorCode === 'api_disabled'
                        ? 'YouTube Data API v3 disabled in Google Cloud'
                        : status.errorCode === 'live_not_enabled'
                          ? 'Live streaming not enabled on channel yet'
                          : 'YouTube setup check needs attention'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={fetchStatus}
                  className="text-[11px] px-2.5 py-1 rounded-lg border border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
                >
                  Recheck
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="text-[11px] px-2.5 py-1 rounded-lg border border-[var(--gc-border)] text-[var(--gc-live-ink)] hover:bg-[var(--gc-live-tint)]"
                >
                  Disconnect
                </button>
              </div>
            </div>

            {status.setupError && (
              <div className="rounded-xl border border-[var(--gc-ochre)]/40 bg-[var(--gc-ochre-tint)] px-3.5 py-3 text-xs text-[var(--gc-ochre-ink)] flex flex-col gap-2">
                <div className="leading-relaxed">{status.setupError}</div>
                {status.errorCode === 'api_disabled' && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <a
                      href={status.enableApiUrl || 'https://console.cloud.google.com/apis/library/youtube.googleapis.com'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--gc-ochre)] text-[#090c12] font-bold text-[11px] hover:opacity-90"
                    >
                      Enable YouTube Data API v3 →
                    </a>
                    <span className="text-[11px] text-[var(--gc-text-2)]">
                      Enable karke 1–2 min ruken, phir <strong>Recheck</strong> dabayein.
                    </span>
                  </div>
                )}
                {(status.errorCode === 'embed_not_allowed' || status.errorCode === 'live_not_enabled') && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <a
                      href="https://studio.youtube.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--gc-ochre)] text-[#090c12] font-bold text-[11px] hover:opacity-90"
                    >
                      Open YouTube Studio →
                    </a>
                    <span className="text-[11px] text-[var(--gc-text-2)]">
                      Settings → Channel → Feature eligibility → Advanced features enable karein.
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* One-click broadcast creation form */}
            {!liveSession ? (
              <form onSubmit={handleGoLive} className="flex flex-col gap-2.5">
                {/* Stream purpose toggle: hides Match dropdown for Auction / Opening / Final */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--gc-text-3)]">
                    Stream For
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-1">
                    {(
                      [
                        { id: 'match', label: 'Match' },
                        { id: 'auction', label: 'Auction' },
                        { id: 'opening', label: 'Opening Ceremony' },
                        { id: 'champion', label: 'Final Champion' },
                      ] as const
                    ).map((opt) => {
                      const active = streamPurpose === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleSelectPurpose(opt.id)}
                          className={`min-h-[36px] rounded-lg px-2.5 text-[11.5px] font-bold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[var(--gc-ochre)] text-[#0d111f]'
                              : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {streamPurpose === 'match' && (
                  <select
                    className={`${selectCls} w-full`}
                    value={matchId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setMatchId(id);
                      const found = matches.find((m) => m.id === id);
                      if (found) setTitle(found.title);
                    }}
                  >
                    <option value="">-- Attach to Match (recommended) --</option>
                    {matches.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                  </select>
                )}

                {streamPurpose !== 'match' && (
                  <p className="rounded-xl border border-[var(--gc-ochre)]/30 bg-[var(--gc-ochre-tint)] px-3 py-2 text-[11.5px] text-[var(--gc-ochre-ink)]">
                    {streamPurpose === 'auction'
                      ? 'Standalone Auction stream — saved automatically in All Streams below with YouTube URL & Stream Key backup.'
                      : `Standalone ${
                          streamPurpose === 'opening' ? 'Opening Ceremony' : 'Final Champion'
                        } stream — saved automatically in All Streams below with YouTube URL & Stream Key backup.`}
                  </p>
                )}

                <input
                  className={inputCls}
                  placeholder={
                    streamPurpose === 'match'
                      ? 'Broadcast Title (e.g. Mumbai XI vs Pune Royals)'
                      : streamPurpose === 'auction'
                      ? 'Broadcast Title (e.g. Live Player Auction)'
                      : streamPurpose === 'opening'
                      ? 'Broadcast Title (e.g. Opening Ceremony)'
                      : 'Broadcast Title (e.g. Grand Finale — Champion Ceremony)'
                  }
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    className={inputCls}
                    placeholder="Camera / Angle Name"
                    value={cameraName}
                    onChange={(e) => setCameraName(e.target.value)}
                  />
                  <select
                    className={selectCls}
                    value={privacy}
                    onChange={(e) => setPrivacy(e.target.value as 'unlisted' | 'public')}
                  >
                    <option value="unlisted">Unlisted (app only)</option>
                    <option value="public">Public on YouTube</option>
                  </select>
                  <select
                    className={selectCls}
                    value={latency}
                    onChange={(e) =>
                      setLatency(e.target.value as 'ultraLow' | 'low' | 'normal')
                    }
                  >
                    <option value="ultraLow">Ultra-low sync (~10s glass lag)</option>
                    <option value="low">Low latency (~14s) — smooth on 4G</option>
                    <option value="normal">Normal (~22s) — best stability</option>
                  </select>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10.5px] font-semibold text-[var(--gc-text-3)] mr-1">
                    {streamPurpose === 'match' ? 'Multi-cam preset:' : 'Angle preset:'}
                  </span>
                  {(streamPurpose === 'match'
                    ? ['Main Camera', 'Bowler End', 'Boundary Cam', 'Side Angle', 'Ceremony']
                    : streamPurpose === 'auction'
                    ? ['Auction Stage', 'Ceremony', 'Host Cam', 'Wide Angle']
                    : ['Ceremony', 'Opening Ceremony', 'Stage Cam', 'Trophy Cam', 'Main Camera']
                  ).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCameraName(preset)}
                      className={`text-[10.5px] px-2 py-1 rounded-md border font-semibold transition-colors ${
                        cameraName === preset
                          ? 'bg-[var(--gc-text)] text-[var(--gc-bg)] border-[var(--gc-text)]'
                          : 'bg-[var(--gc-surface)] text-[var(--gc-text-2)] border-[var(--gc-border)] hover:border-[var(--gc-border-strong)]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] px-3 py-2.5 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="flex items-center gap-2 text-xs font-semibold text-[var(--gc-text)] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={autoThumbnail}
                        disabled={!hasCustomTemplate}
                        onChange={(e) => setAutoThumbnail(e.target.checked)}
                        className="w-4 h-4 accent-[var(--gc-green)] disabled:opacity-40"
                      />
                      Custom YouTube thumbnail
                    </label>
                    <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--gc-sunken)] border border-[var(--gc-border)]">
                      <button
                        type="button"
                        onClick={() => setThumbMode((m) => (m === 'designer' ? 'closed' : 'designer'))}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                          thumbMode === 'designer'
                            ? 'bg-[var(--gc-ochre)] text-[#0d111f]'
                            : 'text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                        }`}
                      >
                        {thumbMode === 'designer' ? 'Hide Designer' : 'Design Custom'}
                      </button>
                      <label className="px-2.5 py-1 rounded-md text-[11px] font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] cursor-pointer whitespace-nowrap">
                        {templateBusy
                          ? 'Saving…'
                          : hasCustomTemplate
                            ? 'Replace'
                            : 'Upload'}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="sr-only"
                          disabled={templateBusy}
                          onChange={handleTemplateUpload}
                        />
                      </label>
                    </div>
                  </div>

                  {thumbMode === 'designer' && (
                    <div className="pt-1 border-t border-[var(--gc-border)]/70">
                      <YouTubeThumbnailDesigner
                        defaultTitle={title || matches.find((m) => m.id === matchId)?.title || ''}
                        busy={templateBusy}
                        onUseThumbnail={uploadThumbnailBlob}
                      />
                    </div>
                  )}

                  {hasCustomTemplate && templatePreviewUrl && thumbMode !== 'designer' && (
                    <div className="flex items-start gap-2.5 flex-wrap">
                      <div className="overflow-hidden rounded-lg border border-[var(--gc-border)] bg-black aspect-video w-[220px] max-w-full shrink-0">
                        <img
                          src={templatePreviewUrl}
                          alt="Custom YouTube thumbnail preview"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={templateBusy}
                        onClick={handleResetTemplate}
                        className="text-[11px] font-semibold text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)] cursor-pointer mt-1"
                      >
                        Remove thumbnail
                      </button>
                    </div>
                  )}

                  <p className="text-[11px] text-[var(--gc-text-3)] leading-snug">
                    {hasCustomTemplate
                      ? 'Auto-resized to 1280×720 JPEG and uploaded in background when you go live.'
                      : 'Design your own poster thumbnail or upload PNG/JPG/WebP (max 6 MB).'}
                    {templateNote ? ` · ${templateNote}` : ''}
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={creating || !status.liveEnabled}
                  className="w-full py-2.5 rounded-xl bg-[var(--gc-brand-press)] hover:opacity-90 text-white font-bold text-sm transition-all disabled:opacity-45"
                >
                  {creating ? 'Creating YouTube Broadcast…' : 'Go Live on YouTube'}
                </button>
              </form>
            ) : (
              /* Active broadcast details: PRISM-first 2-step workflow (or Phone first) + reconnect safety */
              (() => {
                const activeCamName = liveSession.cameraName || cameraName.trim() || 'Main Camera';
                const normCam = activeCamName.toLowerCase();
                const isMainCam =
                  normCam === 'main camera' ||
                  normCam === 'main cam' ||
                  normCam === 'main' ||
                  normCam.includes('primary');
                const life = ingestState?.lifeCycleStatus || 'created';
                const streamSt = ingestState?.streamStatus || 'waiting';
                const isSignalLost =
                  everActive &&
                  life !== 'complete' &&
                  (streamSt === 'noData' || streamSt === 'inactive');
                const isPrismPrimary = defaultSource === 'prism';

                const resetToNewSegment = () => {
                  stopBuiltInCamera(true);
                  setLiveSession(null);
                  setIngestState(null);
                  setEverActive(false);
                  setCamError('');
                  setNotice(
                    `Ready to start a new segment for ${activeCamName}. Scoring and match clock stay untouched.`
                  );
                };

                const rtmpCredentialsBlock = (
                  <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] p-3 flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-[var(--gc-text)]">
                        {isPrismPrimary
                          ? 'Step 1 · Paste into PRISM Live / OBS'
                          : 'External App Credentials (PRISM Live / OBS / YouTube)'}
                      </div>
                      <span className="text-[10.5px] font-semibold text-[var(--gc-green-ink)]">
                        100% Free · HD · No Heat
                      </span>
                    </div>
                    {isPrismPrimary && (
                      <p className="text-[11px] text-[var(--gc-text-3)] leading-relaxed">
                        Open <strong>PRISM Live</strong> → <strong>Live</strong> →{' '}
                        <strong>Custom RTMP</strong>, paste the Server &amp; Stream Key below, press{' '}
                        <strong>Go Live</strong> in PRISM, then tap{' '}
                        <strong>Go Live &amp; Sync</strong> below.
                      </p>
                    )}

                    <div className="flex flex-col gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="w-24 shrink-0 text-[var(--gc-text-3)]">RTMP Full URL</span>
                        <code className="flex-1 min-w-0 truncate rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)] px-2.5 py-1.5 font-mono text-[11px]">
                          {showKey ? liveSession.rtmpFullUrl : `${liveSession.rtmpServerUrl}/••••••••`}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyValue('full', liveSession.rtmpFullUrl)}
                          className="shrink-0 px-2.5 py-1.5 rounded-lg bg-[var(--gc-text)] text-[var(--gc-bg)] text-[11px] font-bold"
                        >
                          {copiedField === 'full' ? 'Copied' : 'Copy'}
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="w-24 shrink-0 text-[var(--gc-text-3)]">RTMP Server</span>
                        <code className="flex-1 min-w-0 truncate rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)] px-2.5 py-1.5 font-mono text-[11px]">
                          {liveSession.rtmpServerUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyValue('rtmp', liveSession.rtmpServerUrl)}
                          className="shrink-0 px-2.5 py-1.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] text-[11px] font-semibold"
                        >
                          {copiedField === 'rtmp' ? 'Copied' : 'Copy'}
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="w-24 shrink-0 text-[var(--gc-text-3)]">Stream Key</span>
                        <code className="flex-1 min-w-0 truncate rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)] px-2.5 py-1.5 font-mono text-[11px]">
                          {showKey ? liveSession.streamKey : '••••••••••••••••••••'}
                        </code>
                        <button
                          type="button"
                          onClick={() => setShowKey((s) => !s)}
                          className="shrink-0 px-2 py-1.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] text-[11px]"
                        >
                          {showKey ? 'Hide' : 'Show'}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyValue('key', liveSession.streamKey)}
                          className="shrink-0 px-2.5 py-1.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] text-[11px] font-semibold"
                        >
                          {copiedField === 'key' ? 'Copied' : 'Copy'}
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="w-24 shrink-0 text-[var(--gc-text-3)]">YouTube URL</span>
                        <code className="flex-1 min-w-0 truncate rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)] px-2.5 py-1.5 font-mono text-[11px]">
                          {liveSession.watchUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyValue('url', liveSession.watchUrl)}
                          className="shrink-0 px-2.5 py-1.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] text-[11px] font-semibold"
                        >
                          {copiedField === 'url' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  </div>
                );

                const phoneCameraBlock = (
                  <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] p-3 flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="text-xs font-bold text-[var(--gc-text)]">
                        Stream from This Phone (Backup · Free · No Time Limit)
                      </div>
                      {camLive && (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tabular-nums text-[var(--gc-live-ink)]">
                          <span className="w-2 h-2 rounded-full bg-[var(--gc-live)] animate-pulse" />
                          LIVE {fmtDur(camSeconds)} · Uploaded {camMbSent.toFixed(1)} MB
                        </span>
                      )}
                    </div>

                    {camError && (
                      <div className="rounded-lg border border-[var(--gc-live)]/30 bg-[var(--gc-live-tint)] px-2.5 py-2 text-[11px] text-[var(--gc-live-ink)]">
                        {camError}
                      </div>
                    )}

                    {liveSession.relayAvailable === false ? (
                      <p className="text-[11px] text-[var(--gc-ochre-ink)] leading-relaxed">
                        Direct browser relay needs FFmpeg on your API server. Stream 100% free with{' '}
                        <strong>no time limit &amp; zero phone heat</strong> using{' '}
                        <strong>PRISM Live Studio</strong> or <strong>OBS</strong>.
                      </p>
                    ) : (
                      <>
                        {/* Single persistent video preview container — supports TRUE Landscape 90° fullscreen on iOS/Android */}
                        <div
                          className={
                            camLive || camStarting
                              ? camFullscreen
                                ? camRotate
                                  ? 'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rotate-90 origin-center w-[100dvh] h-[100vw] z-[9999] bg-black flex flex-col'
                                  : 'fixed inset-0 z-[9999] bg-black flex flex-col'
                                : 'relative w-full rounded-xl bg-black aspect-video overflow-hidden border border-[var(--gc-border)]'
                              : 'hidden'
                          }
                        >
                          <video
                            ref={previewRef}
                            muted
                            playsInline
                            autoPlay
                            disablePictureInPicture
                            className={
                              camFullscreen
                                ? 'flex-1 w-full h-full min-h-0 object-cover'
                                : 'w-full h-full object-cover'
                            }
                          />

                          {/* YouTube-style minimal top HUD */}
                          <div
                            className="absolute top-0 left-0 right-0 flex items-center justify-between gap-2 px-3 py-2.5 bg-gradient-to-b from-black/75 to-transparent"
                            style={{
                              paddingTop:
                                camFullscreen && !camRotate
                                  ? 'max(12px, env(safe-area-inset-top))'
                                  : '10px',
                            }}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="inline-flex items-center gap-1.5 rounded-md bg-[#E62117] px-2 py-0.5 text-[11px] font-extrabold text-white tracking-wide">
                                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                                {camLive ? `LIVE ${fmtDur(camSeconds)}` : 'STARTING'}
                              </span>
                              <span className="text-[11px] font-semibold text-white/90 truncate">
                                {activeCamName} · {camQuality}
                                {camMode === 'copy' ? ' · Direct' : ''}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {camFullscreen && (
                                <button
                                  type="button"
                                  onClick={() => setCamRotate((r) => !r)}
                                  className="h-9 px-3 rounded-lg bg-black/55 border border-white/25 text-white text-[11px] font-bold"
                                >
                                  {camRotate ? 'Portrait' : 'Landscape 90°'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  if (camFullscreen) {
                                    setCamFullscreen(false);
                                    setCamRotate(false);
                                    try { (screen.orientation as any)?.unlock?.(); } catch {}
                                  } else {
                                    setCamFullscreen(true);
                                    const portrait =
                                      typeof window !== 'undefined' &&
                                      window.innerWidth <= 900 &&
                                      window.innerHeight > window.innerWidth;
                                    if (portrait) setCamRotate(true);
                                  }
                                }}
                                className="h-9 px-3 rounded-lg bg-black/55 border border-white/25 text-white text-[11px] font-bold"
                              >
                                {camFullscreen ? 'Exit Full' : 'Full Screen'}
                              </button>
                            </div>
                          </div>

                          {/* YouTube-style minimal bottom controls bar */}
                          {camFullscreen && (
                            <div
                              className="absolute bottom-0 left-0 right-0 flex flex-wrap items-center justify-between gap-2 px-3 py-3 bg-gradient-to-t from-black/85 to-transparent"
                              style={{
                                paddingBottom: !camRotate
                                  ? 'max(14px, env(safe-area-inset-bottom))'
                                  : '12px',
                              }}
                            >
                              <div className="flex items-center gap-2 text-[11px] font-semibold text-white/90 tabular-nums">
                                <span>Uploaded: {camMbSent.toFixed(1)} MB</span>
                                <span>·</span>
                                <span>YT: {streamSt}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                {life !== 'live' && (
                                  <button
                                    type="button"
                                    disabled={transitioning}
                                    onClick={() => handleTransition('live')}
                                    className="h-10 px-3.5 rounded-full bg-[#16a34a] text-white text-xs font-bold disabled:opacity-50"
                                  >
                                    {transitioning ? 'Going Live…' : 'Go Live & Sync'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCamFullscreen(false);
                                    setCamRotate(false);
                                  }}
                                  className="h-10 px-3.5 rounded-full bg-white/15 border border-white/25 text-white text-xs font-bold"
                                >
                                  Minimize
                                </button>
                                <button
                                  type="button"
                                  onClick={() => stopBuiltInCamera(false)}
                                  className="h-10 px-4 rounded-full bg-[#E62117] text-white text-xs font-bold"
                                >
                                  Stop Live
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {!camLive ? (
                            <button
                              type="button"
                              onClick={startBuiltInCamera}
                              disabled={camStarting}
                              className="flex-1 min-w-[160px] py-2.5 px-3 rounded-xl bg-[var(--gc-live)] hover:opacity-90 text-white font-bold text-xs disabled:opacity-50"
                            >
                              {camStarting ? 'Starting camera…' : 'Start Camera Live (Full Screen)'}
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setCamFullscreen(true)}
                                className="flex-1 min-w-[130px] py-2.5 px-3 rounded-xl bg-[var(--gc-text)] text-[var(--gc-bg)] font-bold text-xs"
                              >
                                Open Full Screen
                              </button>
                              <button
                                type="button"
                                onClick={() => stopBuiltInCamera(false)}
                                className="flex-1 min-w-[120px] py-2.5 px-3 rounded-xl bg-[#272c38] hover:opacity-90 text-white font-bold text-xs"
                              >
                                Stop Camera
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            disabled={camLive || camStarting}
                            onClick={() =>
                              setCamQuality((q) => (q === '480p' ? '720p' : '480p'))
                            }
                            className="py-2.5 px-3 rounded-xl border border-[var(--gc-border)] text-[var(--gc-text)] text-xs font-semibold disabled:opacity-40"
                            title="480p keeps phone cooler and runs smoother on Render"
                          >
                            {camQuality === '480p' ? '480p Cool' : '720p HD'}
                          </button>
                          <button
                            type="button"
                            disabled={camLive || camStarting}
                            onClick={() =>
                              setCamFacing((f) => (f === 'environment' ? 'user' : 'environment'))
                            }
                            className="py-2.5 px-3 rounded-xl border border-[var(--gc-border)] text-[var(--gc-text)] text-xs font-semibold disabled:opacity-40"
                          >
                            {camFacing === 'environment' ? 'Back Cam' : 'Front Cam'}
                          </button>
                          <button
                            type="button"
                            disabled={camLive || camStarting}
                            onClick={() => setCamMicOn((m) => !m)}
                            className="py-2.5 px-3 rounded-xl border border-[var(--gc-border)] text-[var(--gc-text)] text-xs font-semibold disabled:opacity-40"
                          >
                            {camMicOn ? 'Mic On' : 'Mic Off'}
                          </button>
                        </div>
                        <p className="text-[10.5px] text-[var(--gc-text-3)] leading-relaxed">
                          <strong>480p Cool</strong> preset keeps phone battery cooler &amp; runs
                          smoothly on Render. For <strong>zero phone heat + HD 1080p</strong>, use{' '}
                          <strong>PRISM Live Studio</strong> (100% free, unlimited time).
                        </p>
                      </>
                    )}
                  </div>
                );

                return (
                  <div className="rounded-xl border border-[var(--gc-green)]/30 bg-[var(--gc-surface)] p-3.5 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-[var(--gc-text)]">
                          {life === 'live' ? 'LIVE on YouTube' : `Broadcast ready (${life})`}
                        </span>
                        <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-md border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)]">
                          {isMainCam
                            ? 'Highlight Source: Main Camera'
                            : `Angle: ${activeCamName} (Main Camera used for highlights)`}
                        </span>
                      </div>
                      <span className="text-[11px] font-medium tabular-nums text-[var(--gc-text-2)]">
                        Feed: {streamSt} · Sync delay: {liveSession.syncDelaySec}s
                        {(liveSession.offsetSec ?? 0) > 0 && (
                          <> · Resumed at +{fmtDur(liveSession.offsetSec ?? 0)}</>
                        )}
                      </span>
                    </div>

                    {/* Signal Lost reconnect banner — only shown after feed was previously active */}
                    {isSignalLost && (
                      <div className="rounded-xl border border-[var(--gc-ochre)]/45 bg-[var(--gc-ochre-tint)] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="text-[11.5px] text-[var(--gc-ochre-ink)] leading-relaxed">
                          <strong>Signal Lost — Scoring Safe &amp; Untouched.</strong> Press{' '}
                          <strong>Go Live</strong> again in PRISM/OBS with the same stream key to
                          resume this stream seamlessly, or start a new segment on the same match
                          clock.
                        </div>
                        <button
                          type="button"
                          onClick={resetToNewSegment}
                          className="shrink-0 px-3 py-1.5 rounded-lg bg-[var(--gc-ochre)] text-[#090c12] font-bold text-[11px] hover:opacity-90"
                        >
                          Start New Segment
                        </button>
                      </div>
                    )}

                    {/* Primary & Secondary source ordering based on defaultSource */}
                    {isPrismPrimary ? (
                      <>
                        {rtmpCredentialsBlock}
                        <button
                          type="button"
                          onClick={() => setShowPhoneBackup((v) => !v)}
                          className="text-left text-[11px] font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] flex items-center justify-between px-1"
                        >
                          <span>Use Phone Camera instead (Backup · Free · In-Browser)</span>
                          <span>{showPhoneBackup ? '▲' : '▼'}</span>
                        </button>
                        {showPhoneBackup && phoneCameraBlock}
                      </>
                    ) : (
                      <>
                        {phoneCameraBlock}
                        <button
                          type="button"
                          onClick={() => setShowExternalDetails((v) => !v)}
                          className="text-left text-[11px] font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] flex items-center justify-between px-1"
                        >
                          <span>Use External App instead (Free: PRISM Live / OBS / YouTube)</span>
                          <span>{showExternalDetails ? '▲' : '▼'}</span>
                        </button>
                        {showExternalDetails && rtmpCredentialsBlock}
                      </>
                    )}

                    <div className="flex flex-wrap gap-2">
                      {(() => {
                        const isLive = life === 'live';
                        const isVideoActive = streamSt === 'active';
                        return (
                          <button
                            type="button"
                            disabled={transitioning || isLive}
                            onClick={() => handleTransition('live')}
                            className="flex-1 min-w-[160px] py-2.5 px-3 rounded-xl bg-[var(--gc-green)] text-white font-bold text-xs disabled:opacity-45"
                          >
                            {isLive
                              ? 'Live & Synced ✓'
                              : transitioning
                                ? 'Going Live on YouTube…'
                                : isVideoActive
                                  ? 'Step 2 · Go Live & Sync'
                                  : 'Step 2 · Go Live & Sync (Check Feed)'}
                          </button>
                        );
                      })()}
                      {streamPurpose === 'match' && matchId && (
                        <Link
                          href={`/match/${encodeURIComponent(matchId)}/watch`}
                          className="py-2.5 px-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text)] text-xs font-semibold"
                        >
                          Watch Match →
                        </Link>
                      )}
                      {streamPurpose === 'auction' && (
                        <Link
                          href="/admin/auction"
                          className="py-2.5 px-3 rounded-xl border border-[var(--gc-ochre)]/45 bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] text-xs font-bold"
                        >
                          Open Auction Manager →
                        </Link>
                      )}
                      {(streamPurpose === 'opening' || streamPurpose === 'champion') && liveSession && (
                        savedEventUrl ? (
                          <Link
                            href={savedEventUrl}
                            className="py-2.5 px-3 rounded-xl bg-[var(--gc-ochre)] text-[#0d111f] text-xs font-bold"
                          >
                            Open {streamPurpose === 'opening' ? 'Opening' : 'Champion'} Stage →
                          </Link>
                        ) : (
                          <button
                            type="button"
                            disabled={savingToEvent}
                            onClick={() => handleSaveToCeremony(streamPurpose, liveSession)}
                            className="py-2.5 px-3 rounded-xl bg-[var(--gc-ochre)] text-[#0d111f] text-xs font-bold disabled:opacity-50"
                          >
                            {savingToEvent
                              ? 'Saving…'
                              : `Save to ${streamPurpose === 'opening' ? 'Opening Ceremony' : 'Final Champion'}`}
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        disabled={
                          transitioning ||
                          life === 'complete' ||
                          life === 'created' ||
                          life === 'ready'
                        }
                        onClick={() => handleTransition('complete')}
                        className="flex-1 py-2 px-3 rounded-xl border border-[var(--gc-live)]/30 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] font-bold text-xs disabled:opacity-40"
                      >
                        End Broadcast
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          stopBuiltInCamera(true);
                          setLiveSession(null);
                          setIngestState(null);
                          setEverActive(false);
                          setCamError('');
                          setCameraName((prev) =>
                            prev === 'Main Camera'
                              ? 'Bowler End'
                              : prev === 'Bowler End'
                                ? 'Boundary Cam'
                                : 'Side Angle'
                          );
                        }}
                        className="py-2 px-3 rounded-xl border border-[var(--gc-border)] text-[var(--gc-text)] text-xs font-semibold"
                      >
                        + Add Another Camera
                      </button>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        )}
      </div>
    </AdminCard>
  );
}
