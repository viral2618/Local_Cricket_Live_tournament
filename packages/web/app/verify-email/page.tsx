'use client';
import { useEffect, useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { Icon, Wordmark } from '@/components/Icon';
import { Button, Notice } from '@/components/Ui';
import { anim } from '@/lib/motion';

type Status = 'idle' | 'verifying' | 'success' | 'error' | 'resent';

const STRIP: Record<Status, string> = {
  idle: 'vc-strip',
  verifying: 'vc-strip vc-strip--ochre',
  success: 'vc-strip vc-strip--green',
  resent: 'vc-strip vc-strip--green',
  error: 'vc-strip vc-strip--red',
};

function Seal({ tone, children }: { tone: 'ochre' | 'green' | 'red' | 'plain'; children: React.ReactNode }) {
  return (
    <div className={`vc-seal ${tone === 'plain' ? '' : `vc-seal--${tone}`}`} aria-hidden="true">
      {children}
    </div>
  );
}

function SpinningBall() {
  return (
    <div className="vc-ball" aria-hidden="true">
      <span className="vc-seam" />
    </div>
  );
}

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token');
  const email = searchParams.get('email') || '';

  const [status, setStatus] = useState<Status>(token ? 'verifying' : 'idle');
  const [message, setMessage] = useState('');
  const [resendEmail, setResendEmail] = useState(email);
  const [loading, setLoading] = useState(false);
  const [resendError, setResendError] = useState('');

  useEffect(() => {
    if (!token) return;
    apiFetch(`/api/auth/verify-email?token=${encodeURIComponent(token)}`)
      .then((data) => { setStatus('success'); setMessage(data.message); })
      .catch((err) => { setStatus('error'); setMessage(err.message); });
  }, [token]);

  async function handleResend(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setResendError('');
    try {
      const data = await apiFetch('/api/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email: resendEmail }),
      });
      if (data?.emailSent === false) {
        setResendError('Email could not be sent right now. Try again in a minute.');
        return;
      }
      setStatus('resent');
    } catch (err: unknown) {
      setResendError(err instanceof Error ? err.message : "Couldn't send the link. Try again.");
    } finally {
      setLoading(false);
    }
  }

  function toIdle() {
    setMessage('');
    setStatus('idle');
  }

  return (
    <div className="min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)] flex flex-col">

      <header className="flex items-center justify-center px-5 pt-7 pb-2">
        <Wordmark height={34} priority />
      </header>

      <main className="flex-1 flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-[420px]">

          <div className="relative overflow-hidden rounded-[20px] border border-[var(--gc-border)] bg-[var(--gc-surface)]">
            <span className={STRIP[status]} aria-hidden="true" />

            <div key={status} aria-live="polite" className="p-7 sm:p-8 opacity-0 animate-float-up" style={anim(0)}>

              {status === 'verifying' && (
                <div className="flex flex-col items-center gap-5 text-center">
                  <Seal tone="ochre"><SpinningBall /></Seal>
                  <div className="flex flex-col gap-1.5">
                    <h1 className="gc-h1 text-[26px]">Checking your link</h1>
                    <p className="text-[13.5px] text-[var(--gc-text-2)]">One moment while we confirm it&apos;s you.</p>
                  </div>
                </div>
              )}

              {status === 'success' && (
                <div className="flex flex-col items-center gap-5 text-center">
                  <Seal tone="green">
                    <svg className="gc-draw" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  </Seal>
                  <div className="flex flex-col gap-1.5">
                    <h1 className="gc-h1 text-[26px]">Email verified</h1>
                    <p className="text-[13.5px] text-[var(--gc-text-2)]">
                      {message || 'You can sign in now.'}
                    </p>
                  </div>
                  <Button variant="primary" className="w-full" onClick={() => router.push('/login')}>
                    Go to sign in
                  </Button>
                </div>
              )}

              {status === 'error' && (
                <div className="flex flex-col items-center gap-5 text-center">
                  <Seal tone="red">
                    <Icon name="alert" size={30} />
                  </Seal>
                  <div className="flex flex-col gap-1.5">
                    <h1 className="gc-h1 text-[26px]">That link didn&apos;t work</h1>
                    <p className="text-[13.5px] text-[var(--gc-text-2)]">
                      {message || 'The link may have expired. Send yourself a new one.'}
                    </p>
                  </div>
                  <div className="flex flex-col items-center gap-3 w-full">
                    <Button variant="primary" className="w-full" onClick={toIdle}>
                      Send a new link
                    </Button>
                    <button
                      onClick={() => router.push('/login')}
                      className="text-[12.5px] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors"
                    >
                      Back to sign in
                    </button>
                  </div>
                </div>
              )}

              {status === 'resent' && (
                <div className="flex flex-col items-center gap-5 text-center">
                  <Seal tone="green"><Icon name="mail" size={30} /></Seal>
                  <div className="flex flex-col gap-1.5">
                    <h1 className="gc-h1 text-[26px]">Check your inbox</h1>
                    <p className="text-[13.5px] text-[var(--gc-text-2)]">
                      If that email is registered and unverified, a new link is on its way. Give it a minute.
                    </p>
                  </div>
                  <div className="flex flex-col items-center gap-3 w-full">
                    <Button variant="primary" className="w-full" onClick={() => router.push('/login')}>
                      Back to sign in
                    </Button>
                    <button
                      onClick={toIdle}
                      className="text-[12.5px] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors"
                    >
                      Send to a different email
                    </button>
                  </div>
                </div>
              )}

              {status === 'idle' && (
                <div className="flex flex-col gap-5">
                  <div className="flex flex-col items-center gap-4 text-center">
                    <Seal tone="plain"><Icon name="mail" size={30} /></Seal>
                    <div className="flex flex-col gap-1.5">
                      <h1 className="gc-h1 text-[26px]">Verify your email</h1>
                      <p className="text-[13.5px] text-[var(--gc-text-2)]">
                        Enter your email and we&apos;ll send a fresh verification link.
                      </p>
                    </div>
                  </div>

                  {resendError && <Notice tone="red" icon="alert">{resendError}</Notice>}

                  <form onSubmit={handleResend} className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="verify-email" className="gc-label">Email</label>
                      <div className="relative gc-fwrap">
                        <span className="gc-ficon absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                          <Icon name="mail" size={15} />
                        </span>
                        <input
                          id="verify-email"
                          type="email"
                          placeholder="you@example.com"
                          autoComplete="email"
                          value={resendEmail}
                          onChange={(e) => setResendEmail(e.target.value)}
                          required
                          className="gc-input pl-9!"
                        />
                      </div>
                    </div>
                    <Button type="submit" variant="primary" className="w-full" loading={loading}>
                      Send link
                    </Button>
                  </form>

                  <button
                    onClick={() => router.push('/login')}
                    className="text-[12.5px] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors mx-auto"
                  >
                    Back to sign in
                  </button>
                </div>
              )}

            </div>
          </div>

          <p className="mt-4 text-center text-[12px] text-[var(--gc-text-3)]">
            Verification links expire after 24 hours.
          </p>

        </div>
      </main>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-[var(--gc-bg)] flex items-center justify-center">
        <span className="gc-spin text-[var(--gc-green-ink)]" aria-label="Loading" />
      </div>
    }>
      <VerifyEmailContent />
    </Suspense>
  );
}
