'use client';
/**
 * Gully publisher — phone/PC camera becomes the live P2P source for one
 * camera slot of a match. Two modes:
 *  - admin mode (no inviteToken): appSocket with the admin's auth store JWT
 *  - invite mode (inviteToken given): plain socket bound to the co-streamer
 *    JWT — used by the public /publish page (no admin login needed)
 * Mesh cap lives on the server; this side only:
 *   getUserMedia -> per-viewer RTCPeerConnection -> offer/answer/ice via signaling.
 * Must run on HTTPS (Vercel/localhost) for camera permission.
 */
import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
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

interface Props {
  matchId: string;
  matchTitle?: string;
  cameraKey?: string;
  cameraName?: string;
  inviteToken?: string;
}

export default function WebRTCPublisher({ matchId, matchTitle, cameraKey, cameraName, inviteToken }: Props) {
  const previewRef = useRef<HTMLVideoElement>(null);
  const socketRef = useRef<Socket | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  // viewer socketId -> active peer connection
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());

  const [publishing, setPublishing] = useState(false);
  const [viewerCount, setViewerCount] = useState(0);
  const [error, setError] = useState('');

  async function start() {
    setError('');
    if (!matchId) return;
    if (inviteToken && !cameraKey) { setError('Invite link mein camera key missing hai'); return; }
    try {
      // Back camera on phones, best-effort audio
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true,
      });
      localStreamRef.current = stream;
      if (previewRef.current) {
        previewRef.current.srcObject = stream;
        previewRef.current.play().catch(() => {});
      }
      if (!socketRef.current) {
        socketRef.current = inviteToken
          ? io(API, { transports: ['websocket'], auth: { token: inviteToken } })
          : appSocket(API);
      }
      // Listeners attach in the publishing effect, then publish — so a fast
      // viewer attach can never race past the `webrtc:viewer` handler.
      setPublishing(true);
    } catch (e: any) {
      setError(e?.name === 'NotAllowedError'
        ? 'Camera permission denied — browser se allow karo (HTTPS needed)'
        : `Camera open nahi hua: ${e?.message || e}`);
    }
  }

  function stop() {
    publishing && socketRef.current?.emit('webrtc:unpublish', { matchId, cameraKey });
    setPublishing(false);
    setViewerCount(0);
    pcsRef.current.forEach((pc) => { try { pc.close(); } catch {} });
    pcsRef.current.clear();
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    if (previewRef.current) previewRef.current.srcObject = null;
  }

  useEffect(() => {
    // match switch = stop everything
    if (!publishing) {
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      if (previewRef.current) previewRef.current.srcObject = null;
    }
  }, [matchId]); // eslint-disable-line

  useEffect(() => {
    if (!publishing) return;
    const socket = socketRef.current;
    if (!socket) return;

    const newViewer = async ({ viewer }: { viewer: string; matchId: string }) => {
      const stream = localStreamRef.current;
      if (!stream) return;
      const old = pcsRef.current.get(viewer);
      if (old) { try { old.close(); } catch {} pcsRef.current.delete(viewer); }
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      pcsRef.current.set(viewer, pc);
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      pc.onicecandidate = (e) => {
        if (e.candidate) socket.emit('webrtc:signal', { matchId, to: viewer, kind: 'ice', payload: e.candidate });
      };
      // Mesh slot count for admin feedback
      setViewerCount(pcsRef.current.size);
      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: false,
          offerToReceiveVideo: false,
        });
        await pc.setLocalDescription(offer);
        socket.emit('webrtc:signal', { matchId, to: viewer, kind: 'offer', payload: pc.localDescription });
      } catch (e: any) {
        setError(`Offer fail: ${e?.message || e}`);
      }
    };

    const onSignal = async ({ from, kind, payload }: { from: string; kind: string; payload: any }) => {
      const pc = pcsRef.current.get(from);
      if (!pc) return;
      try {
        if (kind === 'answer') {
          if (pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(payload));
          }
        } else if (kind === 'ice' && payload) {
          await pc.addIceCandidate(new RTCIceCandidate(payload)).catch(() => {});
        } else if (kind === 'bye') {
          pcsRef.current.get(from)?.close();
          pcsRef.current.delete(from);
          setViewerCount(pcsRef.current.size);
        }
      } catch {}
    };

    const publish = () => socket.emit('webrtc:publish', { matchId, cameraKey });

    // Socket.io drops all rooms/signaling state on a blip — re-announce this
    // camera so viewers re-attach without a page reload.
    const onOnline = () => {
      setError('');
      publish();
    };
    const onOffline = () => {
      setError('Connection gaya — reconnect hone par dobara live ho jayega');
      pcsRef.current.forEach((pc) => { try { pc.close(); } catch {} });
      pcsRef.current.clear();
      setViewerCount(0);
    };
    const onWebRTCError = (e: { code?: string }) => {
      if (e?.code === 'forbidden') {
        setError('Publish allowed nahi — login/invite link check karo (ya link expire ho gaya)');
      } else if (e?.code === 'slot_taken') {
        // Is slot pe already koi live hai — broadcast state hatao, phone free
        // rakho tab tak jab tak naya (alag) invite link na mile.
        setError('Is camera slot pe already koi live hai — har broadcaster ko APNA alag invite link chahiye (alag camera naam). Admin se naya link mango.');
        setPublishing(false);
        setViewerCount(0);
        pcsRef.current.forEach((pc) => { try { pc.close(); } catch {} });
        pcsRef.current.clear();
      }
    };

    socket.on('webrtc:viewer', newViewer);
    socket.on('webrtc:signal', onSignal);
    socket.on('webrtc:error', onWebRTCError);
    socket.on('connect', onOnline);
    socket.on('disconnect', onOffline);
    if (socket.connected) publish();

    return () => {
      socket.off('webrtc:viewer', newViewer);
      socket.off('webrtc:signal', onSignal);
      socket.off('webrtc:error', onWebRTCError);
      socket.off('connect', onOnline);
      socket.off('disconnect', onOffline);
    };
  }, [publishing, matchId, cameraKey]);

  // Cleanup on unmount (navigating away from admin panel)
  useEffect(() => () => {
    try { socketRef.current?.emit('webrtc:unpublish', { matchId, cameraKey }); } catch {}
    pcsRef.current.forEach((pc) => { try { pc.close(); } catch {} });
    pcsRef.current.clear();
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    socketRef.current?.disconnect();
  }, []); // eslint-disable-line

  return (
    <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[var(--gc-text)] font-semibold text-sm">Go Live — Camera (WebRTC)</p>
          <p className="text-[var(--gc-text-3)] text-xs mt-0.5">
            Phone/PC camera seedha viewers tak. {matchTitle ? `Feed: ${matchTitle}` : ''}{cameraKey ? ` · Camera: ${cameraName || cameraKey}` : ''}
          </p>
        </div>
        {publishing && (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/30 text-[var(--gc-green-ink)] animate-pulse">
            LIVE · {viewerCount} viewer{viewerCount === 1 ? '' : 's'}
          </span>
        )}
      </div>

      <div className="relative w-full aspect-video bg-black rounded-xl overflow-hidden">
        <video
          ref={previewRef}
          className="w-full h-full object-cover"
          muted
          autoPlay
          playsInline
          style={{ display: publishing ? 'block' : 'none' }}
        />
        {!publishing && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[var(--gc-sunken)]">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-[var(--gc-text-3)]">
              <path d="M23 7 16 12 23 17V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/>
            </svg>
            <p className="text-[var(--gc-text-3)] text-xs">Preview off — Go Live dabao</p>
          </div>
        )}
      </div>

      <div className="flex gap-2">
        {!publishing ? (
          <button onClick={start} disabled={!matchId}
            className="flex-1 bg-[var(--gc-live)] disabled:opacity-40 text-white font-semibold py-2.5 rounded-xl text-sm transition-colors">
            ▶ Start Broadcasting
          </button>
        ) : (
          <button onClick={stop}
            className="flex-1 bg-[var(--gc-maroon)] text-white font-semibold py-2.5 rounded-xl text-sm transition-colors">
            ■ Stop Broadcast
          </button>
        )}
      </div>

      <p className="text-[var(--gc-text-3)] text-[10px]">
        Mesh cap 8 viewers — usse bade audience ke liye YT feed yaad rakho. HTTPS zaroori hai camera ke liye.
      </p>

      {error && <p className="text-[var(--gc-maroon-ink)] text-xs">{error}</p>}
    </div>
  );
}
