'use client';
/**
 * WebRTC viewer (gully mode) — receives the P2P feed of the match publisher.
 * Server is signaling-only (webrtc:signal routing); media flows publisher->viewer
 * directly over the internet. Offline state auto-listens for the publisher.
 */
import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { appSocket } from '@/lib/appSocket';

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
    <div id={`webrtc-player-${matchId}`} className="absolute inset-0 w-full h-full bg-black">
      <video
        ref={videoRef}
        className="w-full h-full object-cover"
        autoPlay
        muted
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
    </div>
  );
}
