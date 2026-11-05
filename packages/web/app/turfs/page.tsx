'use client';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { apiFetch } from '@/lib/api';
import AppShell from '@/components/AppShell';

const TurfMap = dynamic(() => import('@/components/TurfMap'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-full bg-[var(--gc-bg)]">
      <div className="flex flex-col items-center gap-3">
        <div className="w-7 h-7 border-2 border-[var(--gc-border-strong)] border-t-[var(--gc-brand)] rounded-full animate-spin" />
        <p className="text-[var(--gc-text-3)] text-sm">Loading map…</p>
      </div>
    </div>
  ),
});

export default function TurfsPage() {
  const [turfs, setTurfs] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = () => {
    setLoading(true);
    setError(false);
    apiFetch('/api/turfs')
      .then(setTurfs)
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  return (
    <AppShell>
      {/* negative margin cancels the tab-bar padding so the map runs under
          the floating glass tab bar — the Apple Maps immersive look */}
      <div className="relative h-[calc(100dvh-52px)] -mb-[calc(92px+env(safe-area-inset-bottom))] lg:mb-0 overflow-hidden bg-[var(--gc-bg)]">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <div className="flex flex-col items-center gap-3">
              <div className="w-7 h-7 border-2 border-[var(--gc-border-strong)] border-t-[var(--gc-brand)] rounded-full animate-spin" />
              <p className="text-[var(--gc-text-3)] text-sm">Finding turfs…</p>
            </div>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center h-full gap-3 px-6 text-center">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--gc-live)" strokeWidth="1.5">
              <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <p className="text-[var(--gc-text-2)] text-sm">Failed to load turfs</p>
            <button
              onClick={load}
              className="text-[var(--gc-brand)] text-xs border border-[var(--gc-border-strong)] px-4 py-1.5 rounded-full hover:bg-[var(--gc-brand-tint)] transition-all"
            >
              Try again
            </button>
          </div>
        ) : (
          <>
            {/* the page bug: orientation over the map, like a broadcast slate */}
            <div className="absolute top-3 left-3 sm:top-4 sm:left-4 z-[15]">
              <div className="gc-glass rounded-[14px] border border-[var(--gc-glass-line)] px-3.5 py-2.5 shadow-[0_10px_30px_rgba(0,0,0,0.25)]">
                <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[var(--gc-text-3)]">GullyCast</p>
                <p className="text-[14px] font-semibold leading-tight">Turfs near you</p>
              </div>
            </div>
            <TurfMap turfs={turfs as never} />
          </>
        )}
      </div>
    </AppShell>
  );
}
