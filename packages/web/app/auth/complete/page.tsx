'use client';
import { Suspense, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { Wordmark } from '@/components/Icon';

function AuthCompleteInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const setAuth = useAuthStore((s) => s.setAuth);
  const startedRef = useRef(false);
  const rawNext = searchParams.get('next') || '';
  const safeNext = /^\/(claim\/[A-Za-z0-9_-]{8,128}|profile|dev)$/.test(rawNext) ? rawNext : '/home';

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    let cancelled = false;

    fetch('/api/auth/oauth/session', {
      credentials: 'include',
      cache: 'no-store',
    })
      .then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || 'OAuth session expired. Please try again.');
        }
        return res.json();
      })
      .then(({ token: sessionToken, user }) => {
        if (cancelled) return;
        if (sessionToken && user) {
          setAuth(sessionToken, user);
          router.replace(safeNext);
        } else {
          router.replace('/login?oauth_error=Missing+sign-in+session.+Please+try+again.');
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'OAuth session expired. Please try again.';
          router.replace(`/login?oauth_error=${encodeURIComponent(msg)}`);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [setAuth, router, safeNext]);

  return (
    <div className="gc-card p-8 flex flex-col gap-4 text-center w-full">
      <div className="w-16 h-16 rounded-full bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/25 flex items-center justify-center mx-auto">
        <svg className="animate-spin text-[var(--gc-green-ink)]" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21 12a9 9 0 1 1-6.219-8.56" />
        </svg>
      </div>
      <p className="text-[var(--gc-text)] font-semibold text-lg">Signing you in...</p>
      <p className="text-[var(--gc-text-3)] text-sm">Verifying your Google session securely...</p>
    </div>
  );
}

export default function AuthCompletePage() {
  return (
    <div className="min-h-screen bg-[var(--gc-bg)] flex items-center justify-center p-6">
      <div className="w-full max-w-md flex flex-col gap-6 items-center">
        <div className="flex items-center justify-center py-1">
          <Wordmark height={40} priority />
        </div>
        <Suspense
          fallback={
            <div className="gc-card p-8 flex flex-col gap-4 text-center w-full">
              <div className="w-16 h-16 rounded-full bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/25 flex items-center justify-center mx-auto">
                <svg className="animate-spin text-[var(--gc-green-ink)]" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                </svg>
              </div>
              <p className="text-[var(--gc-text)] font-semibold text-lg">Signing you in...</p>
            </div>
          }
        >
          <AuthCompleteInner />
        </Suspense>
      </div>
    </div>
  );
}
