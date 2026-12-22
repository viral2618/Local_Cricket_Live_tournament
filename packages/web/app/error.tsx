'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { captureWebError } from '@/lib/sentry';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    captureWebError(error, { digest: error.digest, boundary: 'app/error.tsx' });
  }, [error]);

  return (
    <div className="min-h-[70dvh] flex items-center justify-center p-6 bg-[var(--gc-bg)] text-[var(--gc-text)]">
      <div className="max-w-md w-full rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-6 text-center flex flex-col gap-4">
        <h2 className="font-anton text-[26px] leading-tight">Something went wrong</h2>
        <p className="text-[13.5px] text-[var(--gc-text-2)] leading-relaxed">
          We hit an unexpected issue loading this view. Try refreshing or head back to live matches.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={reset}
            className="min-h-[42px] px-4 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] text-sm font-semibold cursor-pointer hover:opacity-90"
          >
            Try again
          </button>
          <Link
            href="/matches"
            className="min-h-[42px] px-4 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text)] text-sm font-semibold inline-flex items-center hover:bg-[var(--gc-raised)]"
          >
            Live Matches
          </Link>
        </div>
      </div>
    </div>
  );
}
