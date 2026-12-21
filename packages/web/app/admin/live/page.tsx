'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { AdminSubHeader, useAdminGuard } from '@/components/AdminShared';
import YouTubeGoLivePanel from '@/components/YouTubeGoLivePanel';

interface MatchOption {
  id: string;
  title: string;
  status?: string;
}

function LiveStudioInner() {
  const { token, isAdmin } = useAdminGuard();
  const searchParams = useSearchParams();
  const initialMatchId = searchParams?.get('matchId') || '';

  const [matches, setMatches] = useState<MatchOption[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState(initialMatchId);
  const [source, setSource] = useState<'phone' | 'prism'>('phone');
  const [loading, setLoading] = useState(true);

  const loadMatches = useCallback(async () => {
    try {
      const data = await apiFetch('/api/matches/mine', { cache: 'no-store' }, token || undefined);
      const list = Array.isArray(data) ? data : [];
      setMatches(list);
      setSelectedMatchId((prev) => {
        if (prev && list.some((m: any) => m.id === prev)) return prev;
        if (initialMatchId && list.some((m: any) => m.id === initialMatchId)) return initialMatchId;
        const liveMatch = list.find((m: any) => m.status === 'live');
        return liveMatch?.id || list[0]?.id || '';
      });
    } catch {
      setMatches([]);
    } finally {
      setLoading(false);
    }
  }, [token, initialMatchId]);

  useEffect(() => {
    if (!isAdmin) return;
    loadMatches();
  }, [isAdmin, loadMatches]);

  if (!isAdmin) return null;

  const activeMatch = matches.find((m) => m.id === selectedMatchId);

  return (
    <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-4 sm:py-7 flex flex-col gap-5">
      <AdminSubHeader
        title="Live Studio"
        subtitle="Go live straight to YouTube from this phone (landscape full-screen) or PRISM Live Studio with zero fees and synced match timing."
      />

      {/* Quick match selector & mode toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-3.5">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setSource('phone')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
              source === 'phone'
                ? 'bg-[var(--gc-live)] text-white'
                : 'bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] border border-[var(--gc-border)]'
            }`}
          >
            Phone Camera (Landscape)
          </button>
          <button
            type="button"
            onClick={() => setSource('prism')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
              source === 'prism'
                ? 'bg-[var(--gc-text)] text-[var(--gc-bg)]'
                : 'bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] border border-[var(--gc-border)]'
            }`}
          >
            PRISM Live / OBS (Free HD)
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeMatch && (
            <Link
              href={`/match/${encodeURIComponent(activeMatch.id)}/watch`}
              className="px-3 py-2 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-xs font-semibold text-[var(--gc-text)] hover:border-[var(--gc-border-strong)]"
            >
              Watch Match →
            </Link>
          )}
          <Link
            href="/admin"
            className="px-3 py-2 rounded-xl border border-[var(--gc-border)] text-xs font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
          >
            ← Admin
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" />
        </div>
      ) : (
        <YouTubeGoLivePanel
          key={source}
          matches={matches}
          selectedMatchId={selectedMatchId}
          token={token}
          onStreamCreated={loadMatches}
          standalone
          defaultSource={source}
        />
      )}

      {/* Concise quick-reference checklist */}
      <div className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4 text-xs text-[var(--gc-text-2)] flex flex-col gap-1.5 leading-relaxed">
        <div className="font-bold text-[var(--gc-text)]">Quick Tips</div>
        {source === 'phone' ? (
          <>
            <p>1. Create the broadcast below → tap <strong>Start Camera Live (Full Screen)</strong>.</p>
            <p>2. It opens in <strong>Landscape full-screen</strong> automatically (use <strong>Landscape 90° / Portrait</strong> button anytime on iPhone).</p>
            <p>3. Use <strong>480p Cool</strong> on mobile data so the phone stays cool and Render stays lag-free.</p>
          </>
        ) : (
          <>
            <p>1. Create the broadcast below → copy <strong>RTMP Server</strong> + <strong>Stream Key</strong> into PRISM Live Studio → Custom RTMP.</p>
            <p>2. Keep PRISM at <strong>720p, 30fps, 2500 kbps</strong> and press Go Live in PRISM first.</p>
            <p>3. Wait 5–10 seconds, then press <strong>Go Live &amp; Sync</strong> below — it automatically steps YouTube to LIVE and attaches the stream to your match.</p>
          </>
        )}
      </div>
    </div>
  );
}

export default function LiveStudioPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-16">
          <div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" />
        </div>
      }
    >
      <LiveStudioInner />
    </Suspense>
  );
}
