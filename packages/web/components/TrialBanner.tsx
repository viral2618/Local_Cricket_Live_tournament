'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon } from './Icon';
import { Button } from './Ui';
import { useAuthStore } from '@/store/authStore';
import { TRIAL_NUDGE_MS, formatTrialLeft, trialExpired, trialMsLeft } from '@/lib/trial';

/* Slim bar under the header while the free pass is running out, and a
   persistent one once it is over. Browsing is never blocked — the watch
   page is where the wall goes up (see TrialGateOverlay). */
export default function TrialBanner() {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const isAuthed = useAuthStore((s) => s.isAuthenticated);
  const [msLeft, setMsLeft] = useState<number | null>(null);
  const [minimized, setMinimized] = useState(false);

  useEffect(() => {
    if (!hasHydrated || isAuthed()) { setMsLeft(null); return; }
    const tick = () => setMsLeft(trialMsLeft());
    tick();
    const t = setInterval(tick, 30000);
    return () => clearInterval(t);
  }, [hasHydrated, isAuthed]);

  useEffect(() => {
    setMinimized(sessionStorage.getItem('gc_trial_min') === '1');
  }, []);

  const minimize = () => {
    sessionStorage.setItem('gc_trial_min', '1');
    setMinimized(true);
  };

  if (msLeft == null) return null;
  const expired = msLeft <= 0;

  /* plenty of time left — stay quiet */
  if (!expired && msLeft > TRIAL_NUDGE_MS) return null;

  /* last stretch — small countdown chip */
  if (!expired) {
    return (
      <div className="sticky top-14 z-20 flex h-9 items-center justify-center gap-2 border-b border-[var(--gc-border)] bg-[var(--gc-ochre-tint)] px-4 text-[12.5px] text-[var(--gc-text)]">
        <Icon name="clock" size={13} />
        <span>
          Free pass: <b className="gc-score">{formatTrialLeft(msLeft)}</b> left
        </span>
        <Link
          href="/login"
          className="font-bold underline underline-offset-2 hover:no-underline"
          style={{ color: 'var(--gc-ochre-ink)' }}
        >
          Sign in
        </Link>
      </div>
    );
  }

  /* pass over — persistent but dismissible to a slim row */
  if (minimized) {
    return (
      <div className="sticky top-14 z-20 flex h-9 items-center justify-center gap-2 border-b border-[var(--gc-border)] bg-[var(--gc-surface)] px-4 text-[12.5px] text-[var(--gc-text-2)]">
        <Icon name="clock" size={13} />
        <span>Free pass over</span>
        <Link href="/login" className="font-bold text-[var(--gc-brand)] hover:text-[var(--gc-brand-press)]">
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="sticky top-14 z-20 border-b border-[var(--gc-border)] bg-[var(--gc-surface)] px-4 py-3 animate-slide-down">
      <div className="mx-auto flex max-w-[1180px] items-center gap-3">
        <span className="w-9 h-9 grid place-items-center rounded-[10px] bg-[var(--gc-live-tint)] border border-[var(--gc-live)] text-[var(--gc-live-ink)] shrink-0">
          <Icon name="clock" size={17} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[13.5px] font-bold">Your 24-hour free pass is over</p>
          <p className="text-[12px] text-[var(--gc-text-2)]">Sign in to keep watching — everything you follow stays put.</p>
        </div>
        <Link href="/login" className="shrink-0"><Button size="sm">Sign in</Button></Link>
        <button
          onClick={minimize}
          aria-label="Dismiss for now"
          className="shrink-0 w-8 h-8 grid place-items-center rounded-[8px] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors"
        >
          <Icon name="x" size={15} />
        </button>
      </div>
    </div>
  );
}

/* Full-screen wall for the watch page once the pass is over. */
export function TrialGateOverlay() {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const isAuthed = useAuthStore((s) => s.isAuthenticated);
  const router = useRouter();
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    if (hasHydrated && !isAuthed()) setExpired(trialExpired());
  }, [hasHydrated, isAuthed]);

  if (!expired) return null;

  return (
    <div className="min-h-screen bg-[var(--gc-bg)] grid place-items-center px-5">
      <div className="gc-card p-7 sm:p-9 max-w-[420px] w-full text-center flex flex-col items-center gap-4 animate-float-up">
        <span className="w-12 h-12 grid place-items-center rounded-full bg-[var(--gc-live-tint)] border border-[var(--gc-live)] text-[var(--gc-live-ink)]">
          <Icon name="clock" size={22} />
        </span>
        <div>
          <h1 className="gc-h2">Your free pass is over</h1>
          <p className="text-[13.5px] text-[var(--gc-text-2)] mt-1.5">
            You watched free for 24 hours. Sign in to keep the stream running — it takes a minute.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
          <Button size="lg" icon="arrowR" onClick={() => router.push('/login')}>Sign in</Button>
          <Button size="lg" variant="ghost" onClick={() => router.push('/home')}>Back to home</Button>
        </div>
      </div>
    </div>
  );
}
