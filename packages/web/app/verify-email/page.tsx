'use client';
import { useEffect, useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { sendVerificationEmail } from '@/lib/emailjs';
import CricketLogo from '@/components/CricketLogo';

type Status = 'idle' | 'verifying' | 'success' | 'error' | 'resent';

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token');
  const email = searchParams.get('email') || '';

  const [status, setStatus] = useState<Status>(token ? 'verifying' : 'idle');
  const [message, setMessage] = useState('');
  const [resendEmail, setResendEmail] = useState(email);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
  if (!token) return;
  apiFetch(`/api/auth/verify-email?token=${token}`)
  .then((data) => { setStatus('success'); setMessage(data.message); })
  .catch((err) => { setStatus('error'); setMessage(err.message); });
  }, [token]);

  async function handleResend(e: React.FormEvent) {
  e.preventDefault();
  setLoading(true);
  try {
  const { verifyUrl } = await apiFetch('/api/auth/resend-verification', {
  method: 'POST',
  body: JSON.stringify({ email: resendEmail }),
  });
  if (verifyUrl) await sendVerificationEmail(resendEmail, verifyUrl);
  setStatus('resent');
  } catch (err: unknown) {
  setMessage(err instanceof Error ? err.message : 'Failed to resend');
  setStatus('error');
  } finally {
  setLoading(false);
  }
  }

  return (
  <div className="min-h-screen bg-[var(--gc-bg)] flex items-center justify-center p-6">
  <div className="w-full max-w-md flex flex-col gap-6">

  {/* Logo */}
  <div className="flex items-center gap-3 justify-center">
  <div className="w-12 h-12 rounded-xl flex items-center justify-center">
  <CricketLogo size={44} />
  </div>
  <div>
  <span className="text-[var(--gc-text)] font-bold text-xl tracking-tight">Gullycast</span>
  </div>
  </div>

  <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-8 flex flex-col gap-6 text-center">

  {status === 'verifying' && (
  <>
  <div className="w-16 h-16 rounded-full bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/25 flex items-center justify-center mx-auto">
  <svg className="animate-spin text-[var(--gc-green-ink)]" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
  <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
  </svg>
  </div>
  <div>
  <h2 className="text-[var(--gc-text)] font-semibold text-lg">Verifying your email</h2>
  <p className="text-[var(--gc-text-3)] text-sm mt-1">Please wait a moment...</p>
  </div>
  </>
  )}

  {status === 'success' && (
  <>
  <div className="w-16 h-16 rounded-full bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/30 flex items-center justify-center mx-auto">
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--gc-green-ink)" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>
  </div>
  <div>
  <h2 className="text-[var(--gc-text)] font-semibold text-lg">Email Verified!</h2>
  <p className="text-[var(--gc-text-2)] text-sm mt-1">{message}</p>
  </div>
  <button
  onClick={() => router.push('/login')}
  className="w-full py-3 rounded-xl bg-[var(--gc-green)] text-[var(--gc-bg)] font-semibold text-sm hover:opacity-85 transition-all "
  >
  Go to Sign In
  </button>
  </>
  )}

  {status === 'error' && (
  <>
  <div className="w-16 h-16 rounded-full bg-[var(--gc-live-tint)] border border-[var(--gc-live)]/25 flex items-center justify-center mx-auto">
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--gc-maroon-ink)" strokeWidth="2.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
  </div>
  <div>
  <h2 className="text-[var(--gc-text)] font-semibold text-lg">Verification Failed</h2>
  <p className="text-[var(--gc-maroon-ink)] text-sm mt-1">{message}</p>
  </div>
  <button
  onClick={() => setStatus('idle')}
   className="w-full py-3 rounded-xl bg-[var(--gc-glass-field)] border border-[var(--gc-border)] text-[var(--gc-text)] text-sm font-medium hover:bg-[var(--gc-glass-lens)] transition-all"
  >
  Resend Verification Email
  </button>
  <button onClick={() => router.push('/login')} className="text-[var(--gc-text-3)] text-xs hover:text-[var(--gc-text)] transition-colors">
  Back to Sign In
  </button>
  </>
  )}

  {status === 'resent' && (
  <>
  <div className="w-16 h-16 rounded-full bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/25 flex items-center justify-center mx-auto">
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--gc-green-ink)" strokeWidth="2"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
  </div>
  <div>
  <h2 className="text-[var(--gc-text)] font-semibold text-lg">Check your inbox</h2>
  <p className="text-[var(--gc-text-2)] text-sm mt-1">
  If that email is registered and unverified, a new verification link has been sent.
  </p>
  </div>
  <button
  onClick={() => router.push('/login')}
  className="w-full py-3 rounded-xl bg-[var(--gc-green)] text-[var(--gc-bg)] font-semibold text-sm hover:opacity-85 transition-all "
  >
  Back to Sign In
  </button>
  </>
  )}

  {status === 'idle' && (
  <>
  <div className="w-16 h-16 rounded-full bg-[var(--gc-glass-field)] border border-[var(--gc-border)] flex items-center justify-center mx-auto">
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--gc-text-3)" strokeWidth="2"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
  </div>
  <div>
  <h2 className="text-[var(--gc-text)] font-semibold text-lg">Verify your email</h2>
  <p className="text-[var(--gc-text-2)] text-sm mt-1">
  Enter your email address and we&apos;ll send you a new verification link.
  </p>
  </div>

  <form onSubmit={handleResend} className="flex flex-col gap-3 text-left">
  <div className="relative">
  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--gc-text-3)]">
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
  </span>
  <input
  type="email"
  placeholder="you@example.com"
  value={resendEmail}
  onChange={(e) => setResendEmail(e.target.value)}
  required
   className="w-full pl-10 pr-4 py-3 rounded-xl bg-[var(--gc-glass-field)] border border-[var(--gc-border)] text-[var(--gc-text)] placeholder-[var(--gc-text-3)] text-base sm:text-sm outline-none focus:border-[var(--gc-green)] transition-all"
  />
  </div>
  <button
  type="submit"
  disabled={loading}
  className="w-full py-3 rounded-xl bg-[var(--gc-green)] text-[var(--gc-bg)] font-semibold text-sm hover:opacity-85 disabled:opacity-50 transition-all "
  >
  {loading ? 'Sending...' : 'Send Verification Email'}
  </button>
  </form>

  <button onClick={() => router.push('/login')} className="text-[var(--gc-text-3)] text-xs hover:text-[var(--gc-text)] transition-colors">
  Back to Sign In
  </button>
  </>
  )}
  </div>
  </div>
  </div>
  );
}

export default function VerifyEmailPage() {
  return (
  <Suspense fallback={
  <div className="min-h-screen bg-[var(--gc-bg)] flex items-center justify-center">
  <svg className="animate-spin text-[var(--gc-green-ink)]" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
  <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
  </svg>
  </div>
  }>
  <VerifyEmailContent />
  </Suspense>
  );
}
