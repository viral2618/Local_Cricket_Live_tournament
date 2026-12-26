'use client';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { apiFetch } from '@/lib/api';
import AppShell from '@/components/AppShell';

import { PitchLoader } from '@/components/Ui';

const TurfMap = dynamic(() => import('@/components/TurfMap'), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-full bg-[var(--gc-bg)]">
      <PitchLoader text="Loading map…" sub="Mapping turf grounds near you" />
    </div>
  ),
});

export default function TurfsPage() {
  const [turfs, setTurfs] = useState<Record<string, unknown>[]>([]);
  const [turfKings, setTurfKings] = useState<{ venue: string; venueKey: string; kingTeam: string; wins: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = () => {
    setLoading(true);
    setError(false);
    apiFetch('/api/turfs')
      .then((r) => setTurfs(Array.isArray(r) ? r : Array.isArray(r?.turfs) ? r.turfs : []))
      .catch(() => setError(true))
      .finally(() => setLoading(false));
    apiFetch('/api/growth/turf-kings')
      .then((r) => setTurfKings(Array.isArray(r?.kings) ? r.kings : []))
      .catch(() => setTurfKings([]));
  };
  useEffect(load, []);

  return (
    <AppShell>
      {/* Full-viewport globe on mobile (controls inside TurfMap float cleanly above the bottom dock) */}
      <div className="relative h-[100dvh] lg:h-[calc(100dvh-64px)] -mt-5 lg:mt-0 -mb-[calc(74px+env(safe-area-inset-bottom))] lg:mb-0 overflow-hidden bg-[#02040a]">
        {loading ? (
          <div className="flex items-center justify-center h-full bg-[var(--gc-bg)]">
            <PitchLoader text="Finding local turfs…" sub="Locating box cricket pitches and turf grounds near you" />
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
          <TurfMap turfs={turfs as never} turfKings={turfKings} />
        )}
      </div>
    </AppShell>
  );
}
