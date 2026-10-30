'use client';
/**
 * Public co-streamer publish page — invite link se aata hai:
 *   /publish/[matchId]/[cameraKey]?token=...   (24h JWT)
 * No admin login needed: token verify + camera permission → live.
 */
import { Suspense, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import WebRTCPublisher from '@/components/WebRTCPublisher';
import CricketLogo from '@/components/CricketLogo';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

interface VerifyState {
  status: 'checking' | 'ok' | 'bad';
  reason?: string;
}

function PublishInner() {
  const params = useParams<{ matchId: string; cameraKey: string }>();
  const search = useSearchParams();
  const token = search.get('token') || '';
  const matchId = decodeURIComponent(params.matchId || '');
  const cameraKey = decodeURIComponent(params.cameraKey || '');
  const [verify, setVerify] = useState<VerifyState>({ status: 'checking' });

  useEffect(() => {
    let live = true;
    if (!token) { setVerify({ status: 'bad', reason: 'token missing' }); return; }
    fetch(`${API}/api/streams/webrtc-invite/verify?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((d: { ok: boolean; reason?: string; matchId?: string; cameraKey?: string }) => {
        if (!live) return;
        if (!d.ok) { setVerify({ status: 'bad', reason: d.reason || 'invalid' }); return; }
        if (d.matchId !== matchId || d.cameraKey !== cameraKey) {
          setVerify({ status: 'bad', reason: 'link mismatched' });
          return;
        }
        setVerify({ status: 'ok' });
      })
      .catch(() => live && setVerify({ status: 'bad', reason: 'server unreachable' }));
    return () => { live = false; };
  }, [token, matchId, cameraKey]);

  return (
    <div className="min-h-screen flex flex-col items-center px-4 py-6" style={{ background: 'var(--gc-bg)' }}>
      <div className="w-full max-w-md flex flex-col gap-4">
        <div className="flex items-center justify-center gap-2 pt-2">
          <CricketLogo />
        </div>

        <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 text-center flex flex-col gap-1">
          <p className="font-anton text-[20px] leading-none text-[var(--gc-text)]">Become a Gully Streamer</p>
          <p className="text-[var(--gc-text-3)] text-xs mt-1">
            Is match ke liye tumhe camera slot diya gaya hai — apne phone se niche "Start Broadcasting" daba do.
          </p>
          <div className="flex items-center justify-center gap-2 mt-1 text-[10px] flex-wrap">
            <span className="font-mono select-all bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-full px-2 py-0.5 text-[var(--gc-text-2)]">match: {matchId.slice(0, 8) || '…'}…</span>
            <span className="font-mono select-all bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/30 rounded-full px-2 py-0.5 text-[var(--gc-ochre-ink)]">camera: {cameraKey}</span>
          </div>
        </div>

        {verify.status === 'checking' && (
          <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-8 flex flex-col items-center gap-3">
            <div className="relative w-10 h-10">
              <div className="absolute inset-0 rounded-full border-4 border-[var(--gc-border)]" />
              <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-[var(--gc-ochre)] animate-spin" />
            </div>
            <p className="text-[var(--gc-text-3)] text-xs">Invite link verify ho raha hai…</p>
          </div>
        )}

        {verify.status === 'bad' && (
          <div className="bg-[var(--gc-surface)] border border-[var(--gc-live)]/25 rounded-2xl p-6 flex flex-col items-center text-center gap-2">
            <span className="text-[var(--gc-live-ink)] font-bold text-sm font-anton text-[18px]">Link kaam nahi karega</span>
            <p className="text-[var(--gc-text-3)] text-xs">
              {verify.reason === 'expired'
                ? 'Invite 24 hour mein expire ho gaya — admin se naya link maango.'
                : verify.reason === 'server unreachable'
                  ? 'Server tak pahunch nahi — internet check karo aur page reload karo.'
                  : 'Invite link galat/mita hua hai — admin se naya invite link maango.'}
            </p>
          </div>
        )}

        {verify.status === 'ok' && (
          <WebRTCPublisher matchId={matchId} cameraKey={cameraKey} inviteToken={token} />
        )}

        <p className="text-[var(--gc-text-3)] text-[10px] text-center">
          HTTPS zaroori hai camera ke liye · ek baar mein ek camera · live hone par admin panel mein dikh jayega
        </p>
      </div>
    </div>
  );
}

export default function PublishPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen grid place-items-center" style={{ background: 'var(--gc-bg)' }}>
        <div className="relative w-10 h-10">
          <div className="absolute inset-0 rounded-full border-4 border-[var(--gc-border)]" />
          <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-[var(--gc-ochre)] animate-spin" />
        </div>
      </div>
    }>
      <PublishInner />
    </Suspense>
  );
}
