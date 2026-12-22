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

  /* pass over — gentle, dismissible career card sign-in prompt (watching stays open) */
  if (minimized) {
    return (
      <div className="sticky top-14 z-20 flex h-9 items-center justify-center gap-2 border-b border-[var(--gc-border)] bg-[var(--gc-surface)] px-4 text-[12.5px] text-[var(--gc-text-2)]">
        <Icon name="trophy" size={13} />
        <span>Claim your Career Card & follow local teams</span>
        <Link href="/login" className="font-bold text-[var(--gc-brand)] hover:text-[var(--gc-brand-press)]">
          Sign in free
        </Link>
      </div>
    );
  }

  return (
    <div className="sticky top-14 z-20 border-b border-[var(--gc-border)] bg-[var(--gc-surface)] px-4 py-3 animate-slide-down">
      <div className="mx-auto flex max-w-[1180px] items-center gap-3">
        <span className="w-9 h-9 grid place-items-center rounded-[10px] bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)] shrink-0">
          <Icon name="trophy" size={17} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[13.5px] font-bold">Watching is always free — claim your player profile</p>
          <p className="text-[12px] text-[var(--gc-text-2)]">Sign in free to save career stats, download HD 9:16 reels &amp; climb city leaderboards.</p>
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

/* Kept as a no-op export for backwards compatibility — Watch links never block live viewers. */
export function TrialGateOverlay() {
  return null;
}
