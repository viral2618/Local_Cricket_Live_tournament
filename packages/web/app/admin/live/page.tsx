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
  // Confirmed primary workflow: Simple 2-step PRISM/OBS guide with one-tap sync
  const [source, setSource] = useState<'prism' | 'phone'>('prism');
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
        subtitle="Simple 2-step PRISM / OBS setup with zero-spoiler sync, Main Camera highlights, and safe reconnects that never disturb scoring."
      />

      {/* Primary PRISM/OBS mode + backup Phone Camera */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-3.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setSource('prism')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              source === 'prism'
                ? 'bg-[var(--gc-ochre)] text-[var(--gc-bg)]'
                : 'bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] border border-[var(--gc-border)]'
            }`}
          >
            PRISM Live / OBS (Recommended)
          </button>
          <button
            type="button"
            onClick={() => setSource('phone')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
              source === 'phone'
                ? 'bg-[var(--gc-live)] text-white'
                : 'bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] border border-[var(--gc-border)]'
            }`}
          >
            Phone Camera (Backup)
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeMatch && (
            <Link
              href={`/match/${encodeURIComponent(activeMatch.id)}/watch`}
              className="min-h-[42px] inline-flex items-center px-3.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-xs font-semibold text-[var(--gc-text)] hover:border-[var(--gc-border-strong)]"
            >
              Watch Match →
            </Link>
          )}
          <Link
            href="/admin?tab=streams"
            className="min-h-[42px] inline-flex items-center px-3 rounded-xl border border-[var(--gc-border)] text-xs font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
          >
            ← Streams
          </Link>
        </div>
      </div>

      {/* Clear 2-Step Guide Banner */}
      {source === 'prism' && (
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4 flex flex-col gap-1">
            <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--gc-ochre-ink)]">
              Step 1 · Create &amp; Paste Key
            </div>
            <p className="text-xs text-[var(--gc-text-2)] leading-relaxed">
              Select match (<strong>Main Camera</strong> powers highlights), create broadcast, and
              paste <strong>RTMP Server + Stream Key</strong> into PRISM Live / OBS (720p, 30fps,
              2500 kbps).
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4 flex flex-col gap-1">
            <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--gc-green-ink)]">
              Step 2 · Start &amp; One-Tap Sync
            </div>
            <p className="text-xs text-[var(--gc-text-2)] leading-relaxed">
              Press Go Live in PRISM first. When signal shows green, tap{' '}
              <strong>Go Live &amp; Sync</strong>. If internet drops, just press Go Live again in
              PRISM with the same key — scoring stays 100% untouched.
            </p>
          </div>
        </div>
      )}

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
