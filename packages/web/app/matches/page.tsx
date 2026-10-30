'use client';

import { useEffect, useMemo, useState } from 'react';
import AppShell from '@/components/AppShell';
import Watermark from '@/components/Watermark';
import { Icon } from '@/components/Icon';
import {
  Button, Chip, EmptyState, MatchCard, SectionHead, SkeletonCard, type MatchCardData, type Status,
} from '@/components/Ui';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';

interface Match {
  id: string;
  title: string;
  venue: string;
  status: string;
  match_date: string;
  team_home?: string;
  team_away?: string;
  team_logo_home?: string;
  team_logo_away?: string;
}

type Filter = 'all' | Status;

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'live', label: 'Live' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'done', label: 'Completed' },
];

/* Split "A vs B" into two team names. */
function splitTitle(title: string): [string, string] {
  const m = title.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  return m ? [m[1].trim(), m[2].trim()] : [title, 'Guests'];
}

function toCard(m: Match): MatchCardData {
  const [home, away] = m.team_home && m.team_away ? [m.team_home, m.team_away] : splitTitle(m.title);
  const status: Status = m.status === 'live' ? 'live' : m.status === 'completed' ? 'done' : 'upcoming';
  return {
    id: m.id,
    home,
    away,
    homeLogo: m.team_logo_home,
    awayLogo: m.team_logo_away,
    status,
    venue: m.venue,
    format: 'T20',
    overs: status === 'done' ? '20 overs' : undefined,
    starts: status === 'upcoming'
      ? new Date(m.match_date).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
      : undefined,
  };
}

export default function MatchesPage() {
  const { token, isAuthenticated, _hasHydrated } = useAuthStore();
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');

  useEffect(() => {
    if (!_hasHydrated) return;
    apiFetch('/api/matches', {}, token || undefined)
      .then(setMatches)
      .catch(() => setMatches([]))
      .finally(() => setLoading(false));
  }, [_hasHydrated]);

  const counts = useMemo(() => ({
    all: matches.length,
    live: matches.filter((m) => m.status === 'live').length,
    upcoming: matches.filter((m) => m.status === 'upcoming').length,
    done: matches.filter((m) => m.status === 'completed').length,
  }), [matches]);

  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    return matches.filter((m) => {
      const status: Status = m.status === 'live' ? 'live' : m.status === 'completed' ? 'done' : 'upcoming';
      if (filter !== 'all' && status !== filter) return false;
      if (!term) return true;
      return [m.title, m.venue, m.team_home, m.team_away]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
  }, [matches, filter, q]);

  if (!_hasHydrated) return null;

  return (
    <AppShell liveCount={counts.live} onSearch={setQ}>
      <div className="relative min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)]">
        <Watermark />
        <main className="relative mx-auto w-full max-w-[1180px] px-4 sm:px-5 py-7 pb-24 lg:pb-8 flex flex-col gap-6">

        <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--gc-border)] pb-4">
          <div className="min-w-0">
            <h1 className="font-anton text-[clamp(30px,4.5vw,44px)] leading-none tracking-[0.01em]">Matches</h1>
            <p className="text-[13.5px] text-[var(--gc-text-2)] mt-2">
              Every ground streaming through Gullycast.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--gc-live)] bg-[var(--gc-live-tint)] px-2.5 py-1 text-[12px] font-medium text-[var(--gc-live-ink)] tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--gc-live)] animate-pulse" aria-hidden="true" />
              {counts.live} live
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--gc-border)] bg-[var(--gc-sunken)] px-2.5 py-1 text-[12px] text-[var(--gc-text-2)] tabular-nums">
              {counts.upcoming} upcoming
            </span>
          </div>
        </header>

        {/* the filter strip rides under the navbar in glass, chips colour-coded */}
        <div className="sticky top-[52px] z-30 -mx-4 sm:-mx-5 px-4 sm:px-5 py-2.5 gc-glass border-y border-[var(--gc-border)]">
          <div className="flex gap-2 overflow-x-auto no-scrollbar">
            {FILTERS.map((f) => (
              <Chip
                key={f.key}
                on={filter === f.key}
                variant={f.key === 'all' ? undefined : f.key}
                count={counts[f.key]}
                dot={f.key === 'live' ? 'var(--gc-live)' : f.key === 'upcoming' ? 'var(--gc-ochre)' : f.key === 'done' ? 'var(--gc-green)' : undefined}
                onClick={() => setFilter(f.key)}
              >
                {f.label}
              </Chip>
            ))}
          </div>
        </div>

        {loading && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <SkeletonCard /><SkeletonCard /><SkeletonCard /><SkeletonCard /><SkeletonCard /><SkeletonCard />
          </div>
        )}

        {!loading && visible.length === 0 && (
          <div className="gc-card">
            <EmptyState
              art={matches.length === 0 ? 'ball' : 'search'}
              title={matches.length === 0 ? 'No matches yet' : 'No results for that filter'}
              text={matches.length === 0
                ? 'When a ground goes live it will show up here. Check back later.'
                : `Nothing ${filter === 'all' ? '' : filter} right now. Try another filter or clear the search.`}
              action={matches.length === 0 ? undefined : 'Clear filters'}
              onAction={() => { setFilter('all'); setQ(''); }}
            />
          </div>
        )}

        {!loading && visible.length > 0 && (
          <>
            {filter === 'all' && counts.live > 0 && (
              <section>
                <SectionHead title="Live now" pulse />
                {/* key on the filter so a switch replays the stagger */}
                <div key={`live-${filter}`} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {visible.filter((m) => m.status === 'live').map((m, i) => (
                    <div key={m.id} className="opacity-0 animate-float-up" style={{ animationDelay: `${i * 55}ms`, animationFillMode: 'forwards' }}>
                      <MatchCard match={toCard(m)} href={`/match/${m.id}/watch`} />
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section>
              {filter !== 'all' && <SectionHead title={FILTERS.find((f) => f.key === filter)!.label} />}
              {filter === 'all' && counts.upcoming > 0 && <SectionHead title="Starting soon" />}
              <div key={`rest-${filter}`} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {visible
                  .filter((m) => (filter === 'all' ? m.status !== 'live' : true))
                  .map((m, i) => (
                    <div key={m.id} className="opacity-0 animate-float-up" style={{ animationDelay: `${i * 55}ms`, animationFillMode: 'forwards' }}>
                      <MatchCard
                        match={toCard(m)}
                        href={m.status === 'completed' ? `/match/${m.id}/summary` : `/match/${m.id}/watch`}
                      />
                    </div>
                  ))}
              </div>
            </section>

            <div className="flex items-center gap-4 text-[12px] text-[var(--gc-text-3)]">
              <span className="h-px flex-1 bg-[var(--gc-border)]" aria-hidden="true" />
              <span className="tabular-nums whitespace-nowrap">Showing {visible.length} of {matches.length} matches</span>
              <span className="h-px flex-1 bg-[var(--gc-border)]" aria-hidden="true" />
            </div>
          </>
        )}
        </main>
      </div>
    </AppShell>
  );
}
