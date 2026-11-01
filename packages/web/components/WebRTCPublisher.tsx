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
import { useAuthStore } from '@/store/authStore';
import { applyQualityToSender, isWebrtcQuality, type WebrtcQuality } from '@/lib/webrtcQuality';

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

/* Highlight clip capture — admin score tap (6/4/W/NB/wide) se server is
 * camera pe `highlight:clip:trigger` bhejta hai. Publisher apnea local
 * stream ke `durationMs` record karta hai (MediaRecorder) aur raw bytes
 * ko /api/highlights/:matchId/:id/clip pe upload karta hai — clip ka
 * public URL highlight row pe chala jaata hai. YT backfill abhi bhi kaam
 * karta hai, WebRTC feed ke liye ye video source hai. */
type ClipState = 'idle' | 'recording' | 'uploading' | 'saved' | 'failed';

function pickClipMime(rec: any): string {
  const candidates = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4', 'video/ogg'];
  if (typeof rec?.isTypeSupported === 'function') {
    for (const c of candidates) if (rec.isTypeSupported(c)) return c;
    return '';
  }
  return ''; // Safari-style fallback — recorder without mimeType
}

function mimeToExt(mime: string): string {
  if (mime.startsWith('video/mp4')) return 'mp4';
  if (mime.startsWith('video/ogg')) return 'ogg';
  return 'webm';
}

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
  // false = mic track absent (denied) ya user ne mute mara
  const [micOn, setMicOn] = useState(true);

  // highlight clip capture state
  const [clipState, setClipState] = useState<ClipState>('idle');
  const [clipMsg, setClipMsg] = useState('');
  const recorderRef = useRef<MediaRecorder | null>(null);
  const clipChunksRef = useRef<Blob[]>([]);
  const clipBusyRef = useRef(false);

  // landscape hint — portrait mein gully match chhota/pixelated dikhta hai
  const [portrait, setPortrait] = useState(false);
  useEffect(() => {
    const check = () => setPortrait(window.innerHeight > window.innerWidth);
    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  function resetClipUI() {
    setClipState('idle');
    setClipMsg('');
  }

  function onClipTrigger(t: { matchId: string; highlightId: string; durationMs?: number; label?: string }) {
    if (!publishing || !t?.highlightId) return;
    if (t.matchId !== matchId) return;
    if (clipBusyRef.current) {
      setClipState('failed');
      setClipMsg('Ek clip already record ho raha hai — is highlight ka clip miss hua');
      setTimeout(resetClipUI, 6000);
      return;
    }
    const stream = localStreamRef.current;
    const MR: any = (window as any).MediaRecorder;
    if (!stream || !MR) {
      setClipState('failed');
      setClipMsg('Is browser pe clip recording support nahi — YT link backfill use karo');
      setTimeout(resetClipUI, 6000);
      return;
    }
    let mime = '';
    try {
      mime = pickClipMime(MR);
      const opts: any = {};
      if (mime) { opts.mimeType = mime; opts.videoBitsPerSecond = 2_500_000; }
      const rec: MediaRecorder = new MR(stream, opts);
      recorderRef.current = rec;
      clipChunksRef.current = [];
      const actualMime = rec.mimeType || mime || 'video/webm';
      rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) clipChunksRef.current.push(e.data); };
      rec.onerror = () => {
        clipBusyRef.current = false;
        recorderRef.current = null;
        setClipState('failed');
        setClipMsg('Clip recording error — highlight pending (YT backfill possible)');
        setTimeout(resetClipUI, 6000);
      };
      rec.onstop = async () => {
        recorderRef.current = null;
        clipBusyRef.current = false;
        const blob = new Blob(clipChunksRef.current, { type: actualMime.split(';')[0] });
        if (blob.size < 1_000) {
          setClipState('failed');
          setClipMsg('Clip recording khali — event repeated nahi hai, dobara try jab naya event aaye');
          setTimeout(resetClipUI, 6000);
          return;
        }
        setClipState('uploading');
        setClipMsg('Clip upload ho raha hai…');
        const token = inviteToken || useAuthStore.getState().token || '';
        try {
          const r = await fetch(
            `${API}/api/highlights/${matchId}/${t.highlightId}/clip?ext=${mimeToExt(actualMime)}`,
            { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : undefined, body: blob },
          );
          const j: any = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || `Upload fail (${r.status})`);
          setClipState('saved');
          setClipMsg('✓ Clip save — match ke Highlights feed mein play/download');
        } catch (e: any) {
          setClipState('failed');
          setClipMsg(`Clip upload fail: ${e?.message || e}`);
        }
        setTimeout(resetClipUI, 8000);
      };
      rec.start(1_000);
      clipBusyRef.current = true;
      setClipState('recording');
      setClipMsg(`⏺ REC ${Math.round((t.durationMs || 12_000) / 1000)}s clip — ${t.label || 'highlight'}`);
      const ms = Math.min(Math.max(t.durationMs || 12_000, 4_000), 60_000);
      setTimeout(() => {
        try {
          if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
        } catch { /* already stopped */ }
      }, ms + 300);
    } catch (e: any) {
      clipBusyRef.current = false;
      recorderRef.current = null;
      setClipState('failed');
      setClipMsg(`Clip record nahi hua: ${e?.message || e}`);
      setTimeout(resetClipUI, 6000);
    }
  }

  async function start() {
    setError('');
    if (!matchId) return;
    if (inviteToken && !cameraKey) { setError('Invite link mein camera key missing hai'); return; }
    try {
      // Back camera on phones. Mic denied/blocked hona common hai — us case
      // me bina audio publish karte raho (audio-only fail pura broadcast
      // rokna nahi chahiye).
      const video: MediaTrackConstraints = { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video, audio: true });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
      }
      setMicOn(stream.getAudioTracks().length > 0);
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
    setMicOn(true);
    try {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
    } catch { /* already inactive */ }
    recorderRef.current = null;
    clipBusyRef.current = false;
    clipChunksRef.current = [];
    resetClipUI();
    pcsRef.current.forEach((pc) => { try { pc.close(); } catch {} });
    pcsRef.current.clear();
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    if (previewRef.current) previewRef.current.srcObject = null;
  }

  function toggleMic() {
    const tracks = localStreamRef.current?.getAudioTracks() ?? [];
    const next = !(tracks[0]?.enabled ?? false);
    tracks.forEach((t) => { t.enabled = next; });
    setMicOn(next && tracks.length > 0);
  }

  useEffect(() => {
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
      // Crisp start — default encoder weak wifi pe jaldi pisakti hai; 720p
      // ceiling de do, bandwidth pressure aane pe browser khud ghatayega.
      try {
        const vs = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (vs) {
          const p = vs.getParameters();
          if (!Array.isArray(p.encodings) || p.encodings.length === 0) p.encodings = [{}];
          p.encodings[0].maxBitrate = 2_600_000;
          p.encodings[0].scaleResolutionDownBy = 1;
          await vs.setParameters(p);
        }
      } catch { /* Safari/kabhi reject — chute nahi, stream chalte rahegi */ }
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
        } else if (kind === 'quality') {
          // is VIEWER ka dedicated sender — per-viewer quality mesh me possible
          if (isWebrtcQuality(payload)) {
            const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
            if (sender) {
              try { await applyQualityToSender(sender, payload as WebrtcQuality); } catch { /* Safari */ }
            }
          }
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
    socket.on('highlight:clip:trigger', onClipTrigger);
    socket.on('connect', onOnline);
    socket.on('disconnect', onOffline);
    if (socket.connected) publish();

    return () => {
      socket.off('webrtc:viewer', newViewer);
      socket.off('webrtc:signal', onSignal);
      socket.off('webrtc:error', onWebRTCError);
      socket.off('highlight:clip:trigger', onClipTrigger);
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
        {clipState === 'recording' && (
          <div className="absolute top-3 left-3 flex items-center gap-1.5 bg-black/70 border border-[var(--gc-live)]/60 rounded-full px-2.5 py-1">
            <span className="w-2 h-2 rounded-full bg-[var(--gc-live)] animate-pulse" />
            <span className="text-[10px] font-bold text-white tracking-wide">REC CLIP</span>
          </div>
        )}
        {clipState === 'uploading' && (
          <div className="absolute top-3 left-3 bg-black/70 border border-[var(--gc-brand)]/60 rounded-full px-2.5 py-1">
            <span className="text-[10px] font-bold text-white tracking-wide">CLIP UPLOAD…</span>
          </div>
        )}
        {publishing && portrait && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-black/75 border border-white/15 rounded-full px-3 py-1.5 whitespace-nowrap">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
              <path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10"/><path d="M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
            </svg>
            <span className="text-[10px] font-bold text-white tracking-wide">Phone LANDSCAPE pakdo — stream wide jayega</span>
          </div>
        )}
      </div>

      <div className="flex gap-2">
        {publishing && (
          <button onClick={toggleMic}
            title={micOn ? 'Mic mute karo' : 'Mic unmute karo'}
            className={`shrink-0 w-11 grid place-items-center rounded-xl border transition-colors ${
              micOn
                ? 'bg-[var(--gc-raised)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                : 'bg-[var(--gc-maroon)] border-[var(--gc-maroon)] text-white'
            }`}
          >
            {micOn ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-10"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-10"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>
            )}
          </button>
        )}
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

      {publishing && !micOn && (
        <p className="text-[var(--gc-ochre)] text-xs">
          ⚠ Mic nahi chal raha — audio go off karo phir jab Audio ON ho jab tak viewers ko sirf video dikhega
        </p>
      )}

      <p className="text-[var(--gc-text-3)] text-[10px]">
        Mesh cap 8 viewers — usse bade audience ke liye YT feed yaad rakho. HTTPS zaroori hai camera ke liye.
      </p>

      {error && <p className="text-[var(--gc-maroon-ink)] text-xs">{error}</p>}
      {clipMsg && (
        <p className={`text-xs ${clipState === 'failed' ? 'text-[var(--gc-maroon-ink)]' : 'text-[var(--gc-green-ink)]'}`}>{clipMsg}</p>
      )}
    </div>
  );
}
