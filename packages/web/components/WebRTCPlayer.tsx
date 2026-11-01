'use client';
/**
 * WebRTC viewer (gully mode) — receives the P2P feed of the match publisher.
 * Server is signaling-only (webrtc:signal routing); media flows publisher->viewer
 * directly over the internet. Offline state auto-listens for the publisher.
 */
import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { appSocket } from '@/lib/appSocket';
import { WEBRTC_QUALITIES, WEBRTC_QUALITY_LABELS, WEBRTC_STORAGE_KEY, isWebrtcQuality, type WebrtcQuality } from '@/lib/webrtcQuality';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

const ICE_SERVERS: RTCIceServer[] = (() => {
  const base: RTCIceServer[] = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ];
  const turnUrl = process.env.NEXT_PUBLIC_TURN_URL;
  if (turnUrl) {
    base.push({
      urls: turnUrl,
      username: process.env.NEXT_PUBLIC_TURN_USERNAME,
      credential: process.env.NEXT_PUBLIC_TURN_PASSWORD,
    });
  }
  return base;
})();

export default function WebRTCPlayer({ matchId, cameraKey, label }: { matchId: string; cameraKey?: string; label?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const publisherRef = useRef<string | null>(null);

  // waiting: attached but publisher not live · connecting: negotiating · live: playing
  const [status, setStatus] = useState<'connecting' | 'waiting' | 'connecting-live' | 'live' | 'offline' | 'full'>('connecting');

  // Custom control bar — video starts muted (autoplay policy), "Tap to
  // Unmute" pe audio chalu hoti hai. YT-style: mute/volume, PiP, fullscreen.
  const [muted, setMuted] = useState(true);
  const [volume, setVolume] = useState(1);
  const [showUnmute, setShowUnmute] = useState(true);
  const [showControls, setShowControls] = useState(true);
  const [paused, setPaused] = useState(false);
  const [hasAudio, setHasAudio] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const controlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // viewer-selected quality — pub ko signal, publisher per-viewer sender pe
  // setParameters karta hai (mesh me SFU ke bina bhi chalta hai)
  const [quality, setQualityState] = useState<WebrtcQuality>('auto');
  const [showQuality, setShowQuality] = useState(false);
  const qualityRef = useRef<WebrtcQuality>('auto');

  useEffect(() => {
    try {
      const v = localStorage.getItem(WEBRTC_STORAGE_KEY);
      if (isWebrtcQuality(v)) { qualityRef.current = v; setQualityState(v); }
    } catch { /* private mode */ }
  }, []);

  function sendQuality() {
    const pub = publisherRef.current;
    const socket = socketRef.current;
    if (pub && socket?.connected) {
      socket.emit('webrtc:signal', { matchId, to: pub, kind: 'quality', payload: qualityRef.current });
    }
  }

  function setQuality(q: WebrtcQuality) {
    qualityRef.current = q;
    setQualityState(q);
    setShowQuality(false);
    try { localStorage.setItem(WEBRTC_STORAGE_KEY, q); } catch { /* private mode */ }
    sendQuality();
  }

  // Normalise the camera slot exactly like the server does
  const cam = (cameraKey && cameraKey.trim()) || '__default__';

  function closePeer() {
    if (pcRef.current) {
      try { pcRef.current.close(); } catch {}
      pcRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
  }

  function startPeer(publisherId: string) {
    if (pcRef.current) closePeer();
    publisherRef.current = publisherId;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    pcRef.current = pc;
    pc.ontrack = (e) => {
      if (videoRef.current && e.streams[0]) {
        videoRef.current.srcObject = e.streams[0];
        videoRef.current.play().catch(() => {});
        setStatus('live');
        // one-way latch — renegotiation ke time kabhi false na ho jaaye
        if (e.streams[0].getAudioTracks().length > 0) setHasAudio(true);
      }
    };
    pc.onicecandidate = (e) => {
      if (e.candidate && socketRef.current) {
        socketRef.current.emit('webrtc:signal', { matchId, to: publisherId, kind: 'ice', payload: e.candidate });
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') setStatus('live');
      if (pc.connectionState === 'failed') {
        // publisher NAT hole collapsed — renegotiate from scratch
        closePeer();
        setStatus('waiting');
      }
    };
  }

  // ── control bar handlers ──

  function showCtrl() {
    setShowControls(true);
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
    controlsTimerRef.current = setTimeout(() => setShowControls(false), 3500);
  }

  function togglePlay() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) { v.play().catch(() => {}); setPaused(false); }
    else { v.pause(); setPaused(true); }
  }

  function unmute() {
    const v = videoRef.current;
    setMuted(false);
    setShowUnmute(false);
    v?.play().catch(() => {});
  }

  async function toggleFullscreen() {
    if (!rootRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await rootRef.current.requestFullscreen();
        // Android Chrome pe landscape lock — iOS/desktop me best-effort
        const so = screen.orientation as (ScreenOrientation & { lock?: (o: string) => Promise<void>; unlock?: () => void }) | undefined;
        try { await so?.lock?.('landscape'); } catch { /* unsupported */ }
      } else {
        try { (screen.orientation as ({ unlock?: () => void }) | undefined)?.unlock?.(); } catch { /* unsupported */ }
        await document.exitFullscreen();
      }
    } catch { /* denied — ignore */ }
  }

  async function togglePiP() {
    const v = videoRef.current;
    if (!v) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await v.requestPictureInPicture();
    } catch { /* unsupported/denied — ignore */ }
  }

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (v) { v.muted = muted; v.volume = volume; }
  }, [muted, volume]);

  useEffect(() => () => {
    if (controlsTimerRef.current) clearTimeout(controlsTimerRef.current);
  }, []);

  useEffect(() => {
    const socket = appSocket(API);
    socketRef.current = socket;

    socket.on('connect', () => {
      setStatus('connecting');
      socket.emit('join:match', matchId);
      socket.emit('webrtc:attach', { matchId, cameraKey: cam });
    });
    socket.on('disconnect', () => { closePeer(); setStatus('connecting'); });

    socket.on('webrtc:ready', ({ publisher, cameraKey }: { publisher: string; cameraKey?: string }) => {
      // Ignore events for other cameras (multi-cam match)
      if (cameraKey && cameraKey !== cam) return;
      setStatus('connecting-live');
      startPeer(publisher);
    });
    socket.on('webrtc:publisher', ({ online, cameraKey }: { online: boolean; cameraKey?: string }) => {
      if (cameraKey && cameraKey !== cam) return;
      if (!online) {
        closePeer();
        setStatus('offline');
      } else {
        // publisher came up while we are on the page — attach again
        setStatus('connecting');
        socket.emit('webrtc:attach', { matchId, cameraKey: cam });
      }
    });
    socket.on('webrtc:error', (e: { code?: string }) => {
      if (e?.code === 'room_full') setStatus('full');
    });

    socket.on('webrtc:signal', async ({ from, kind, payload }: { from: string; kind: string; payload: any }) => {
      if (!publisherRef.current || from !== publisherRef.current) return;
      const pc = pcRef.current;
      if (!pc) return;
      try {
        if (kind === 'offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(payload));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('webrtc:signal', { matchId, to: from, kind: 'answer', payload: pc.localDescription });
          // naya peer = selected quality bhejo (publisher reconnect bhi cover)
          sendQuality();
        } else if (kind === 'ice' && payload) {
          await pc.addIceCandidate(new RTCIceCandidate(payload)).catch(() => {});
        }
      } catch {
        // malformed/late signal — connection state handler deals with recovery
      }
    });

    return () => {
      closePeer();
      socket.disconnect();
      socketRef.current = null;
      publisherRef.current = null;
    };
  }, [matchId, cam]);

  const showVideo = status === 'live';

  return (
    <div
      id={`webrtc-player-${matchId}`}
      ref={rootRef}
      className="absolute inset-0 w-full h-full bg-black"
      onMouseMove={showCtrl}
      onMouseEnter={showCtrl}
      onTouchStart={showCtrl}
      onMouseLeave={() => setShowControls(false)}
      onClick={togglePlay}
    >
      <video
        ref={videoRef}
        className="w-full h-full object-cover"
        autoPlay
        muted={muted}
        playsInline
        style={{ display: showVideo ? 'block' : 'none' }}
      />
      {!showVideo && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 px-6 text-center">
          {status === 'offline' && (
            <>
              <div className="w-14 h-14 rounded-full bg-[var(--gc-raised)] border border-[var(--gc-border)] grid place-items-center">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" strokeWidth="1.5" style={{ stroke: 'var(--gc-text-3)' }}>
                  <rect x="2" y="2" width="20" height="20" rx="4" /><line x1="8" y1="8" x2="16" y2="16" /><line x1="16" y1="8" x2="8" y2="16" />
                </svg>
              </div>
              <p className="text-white font-semibold text-sm">Gully cast is offline</p>
              <p className="text-white/40 text-xs">Bola wapas live aa raha hai — YT feed ya score check karte raho</p>
            </>
          )}
          {status === 'full' && (
            <>
              <div className="w-14 h-14 rounded-full bg-[var(--gc-live-tint)] border border-[var(--gc-border)] grid place-items-center">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" strokeWidth="2" style={{ stroke: 'var(--gc-live-ink)' }}>
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                </svg>
              </div>
              <p className="text-white font-semibold text-sm">Gully feed is full</p>
              <p className="text-white/40 text-xs">P2P cap hit (live viewers) — thodi der baad try karo ya YT pe jao</p>
            </>
          )}
          {(status === 'connecting' || status === 'connecting-live' || status === 'waiting') && (
            <>
              <div className="relative w-14 h-14">
                <div className="absolute inset-0 rounded-full border-4 border-[var(--gc-border)]" />
                <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-[var(--gc-brand)] animate-spin" />
              </div>
              <p className="text-white font-semibold text-sm">{status === 'waiting' ? 'Waiting for the gully streamer…' : 'Connecting…'}</p>
              <p className="text-white/40 text-xs">{label}</p>
            </>
          )}
        </div>
      )}

      {/* YT-style unmute tap — audio track aa rahi hai, autoplay policy ne
          bas rokkar rakhi thi. Tap = user gesture, unmute allowed. */}
      {showVideo && hasAudio && muted && showUnmute && (
        <div className="absolute inset-0 flex items-center justify-center" style={{ zIndex: 6, pointerEvents: 'none' }}>
          <button
            style={{ pointerEvents: 'auto' }}
            onClick={(e) => { e.stopPropagation(); unmute(); }}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-black/70 border border-white/20 text-white text-sm font-semibold hover:bg-black/90 transition-all"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
            Tap to Unmute
          </button>
        </div>
      )}

      {/* paused ghost */}
      {showVideo && paused && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/30" style={{ zIndex: 5, pointerEvents: 'none' }}>
          <div className="w-16 h-16 rounded-full bg-black/60 flex items-center justify-center">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="white"><polygon points="5 3 19 12 5 21 5 3"/></svg>
          </div>
        </div>
      )}

      {/* control bar — LIVE badge, mute/volume, adaptive chip, PiP, fullscreen */}
      {showVideo && (
        <div style={{ zIndex: 10 }} className={`absolute inset-0 flex flex-col justify-end transition-opacity duration-300 ${showControls || paused ? 'opacity-100' : 'opacity-0'} pointer-events-none`}>
          <div className="pointer-events-auto px-3 sm:px-4 pb-3 sm:pb-4 flex flex-col gap-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <div className="flex-1 h-1 bg-white/20 rounded-full overflow-hidden">
                <div className="h-full rounded-full w-full" style={{ background: 'linear-gradient(90deg, var(--gc-brand), var(--gc-ochre))' }} />
              </div>
              <span className="text-white/60 text-xs font-medium flex-shrink-0">● LIVE</span>
            </div>
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1.5 sm:gap-2">
                {hasAudio && (
                  <>
                    <button
                      onClick={() => setMuted(!muted)}
                      className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors flex-shrink-0"
                    >
                      {muted ? (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
                      ) : (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
                      )}
                    </button>
                    <input
                      type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume}
                      onChange={(e) => { setVolume(+e.target.value); setMuted(+e.target.value === 0); }}
                      className="w-14 sm:w-20 h-1 accent-white cursor-pointer hidden xs:block"
                    />
                  </>
                )}
              </div>
              <div className="flex items-center gap-1 sm:gap-2">
                {/* quality menu — viewer ki pasand publisher ke per-viewer sender pe */}
                <div className="relative hidden sm:block flex-shrink-0">
                  <button
                    onClick={() => setShowQuality((v) => !v)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors"
                    title="Stream quality"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                    {WEBRTC_QUALITY_LABELS[quality]}
                  </button>
                  {showQuality && (
                    <div className="absolute bottom-10 right-0 bg-[var(--gc-raised)] border border-[var(--gc-border)] rounded-xl overflow-hidden shadow-2xl w-28">
                      {WEBRTC_QUALITIES.map((q) => (
                        <button key={q} onClick={() => setQuality(q)}
                          className={`w-full px-4 py-2 text-xs text-left transition-colors ${quality === q ? 'bg-[var(--gc-brand-tint)] text-[var(--gc-live-ink)] font-bold' : 'text-[var(--gc-text-2)] hover:bg-white/10'}`}>
                          {WEBRTC_QUALITY_LABELS[q]}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && (
                  <button
                    onClick={togglePiP}
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 items-center justify-center transition-colors hidden sm:flex flex-shrink-0"
                    title="Picture in Picture"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2"><rect x="2" y="3" width="20" height="14" rx="2"/><rect x="12" y="11" width="8" height="6" rx="1"/></svg>
                  </button>
                )}
                <button
                  onClick={toggleFullscreen}
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors flex-shrink-0 sm:hidden"
                  title="Landscape mein dekho"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                    <path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10"/><path d="M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
                  </svg>
                </button>
                <button
                  onClick={toggleFullscreen}
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 hidden sm:flex items-center justify-center transition-colors flex-shrink-0"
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
    </div>
  );
}
