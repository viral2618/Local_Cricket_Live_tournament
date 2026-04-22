'use client';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { apiFetch } from '@/lib/api';
import Link from 'next/link';

const TurfMap = dynamic(() => import('@/components/TurfMap'), {
  ssr: false,
  loading: () => (
    <div className="flex-1 flex items-center justify-center h-screen bg-[#09090f]">
      <div className="flex flex-col items-center gap-3">
        <div className="w-7 h-7 border-2 border-white/10 border-t-[#34d399] rounded-full animate-spin" />
        <p className="text-[#8e8e93] text-sm">Loading map...</p>
      </div>
    </div>
  ),
});

export default function TurfsPage() {
  const [turfs, setTurfs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    apiFetch('/api/turfs')
      .then(setTurfs)
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="h-screen bg-[#09090f] text-white flex flex-col overflow-hidden">
      {/* Minimal top bar */}
      <div className="flex items-center gap-3 px-4 h-14 border-b border-white/[0.06] bg-[#09090f]/80 backdrop-blur-xl flex-shrink-0 z-20">
        <Link href="/" className="w-8 h-8 flex items-center justify-center rounded-full bg-white/[0.06] text-[#8e8e93] hover:text-white hover:bg-white/[0.1] transition-all">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M19 12H5"/><polyline points="12 19 5 12 12 5"/></svg>
        </Link>
        <div className="flex-1">
          <p className="text-white font-semibold text-sm leading-none">Nearby Turfs</p>
          <p className="text-[#8e8e93] text-[11px] mt-0.5">Find cricket turfs near you</p>
        </div>
        <div className="flex items-center gap-1.5 bg-[#34d399]/10 border border-[#34d399]/20 rounded-full px-2.5 py-1">
          <div className="w-1.5 h-1.5 rounded-full bg-[#34d399]" />
          <span className="text-[#34d399] text-[11px] font-medium">{turfs.length} Turfs</span>
        </div>
      </div>

      {/* Map */}
      <div className="flex-1 overflow-hidden min-h-0">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <div className="w-7 h-7 border-2 border-white/10 border-t-[#34d399] rounded-full animate-spin" />
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center h-full gap-3">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="1.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            <p className="text-[#8e8e93] text-sm">Failed to load turfs</p>
            <button onClick={() => { setError(false); setLoading(true); apiFetch('/api/turfs').then(setTurfs).catch(() => setError(true)).finally(() => setLoading(false)); }}
              className="text-[#34d399] text-xs border border-[#34d399]/30 px-3 py-1.5 rounded-full hover:bg-[#34d399]/10 transition-all">
              Retry
            </button>
          </div>
        ) : (
          <TurfMap turfs={turfs} />
        )}
      </div>
    </div>
  );
}
