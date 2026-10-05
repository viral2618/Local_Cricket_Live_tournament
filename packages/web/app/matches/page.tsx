'use client';

import { useEffect, useMemo, useState } from 'react';
import AppShell from '@/components/AppShell';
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
      <main className="mx-auto w-full max-w-[1180px] px-4 sm:px-5 py-7 pb-24 lg:pb-8 flex flex-col gap-6">

        <header>
          <h1 className="gc-h1">Matches</h1>
          <p className="text-[14px] text-[var(--gc-text-2)] mt-1">
            Every ground streaming through Gullycast.
          </p>
        </header>

        {/* chips carry a colour dot and a count, never colour alone */}
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {FILTERS.map((f) => (
            <Chip
              key={f.key}
              on={filter === f.key}
              count={counts[f.key]}
              dot={f.key === 'live' ? 'var(--gc-live)' : f.key === 'upcoming' ? 'var(--gc-ochre)' : f.key === 'done' ? 'var(--gc-green)' : undefined}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
            </Chip>
          ))}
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
                <SectionHead title="Live now" />
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {visible.filter((m) => m.status === 'live').map((m) => (
                    <MatchCard key={m.id} match={toCard(m)} href={`/match/${m.id}/watch`} />
                  ))}
                </div>
              </section>
            )}

            <section>
              {filter !== 'all' && <SectionHead title={FILTERS.find((f) => f.key === filter)!.label} />}
              {filter === 'all' && counts.upcoming > 0 && <SectionHead title="Starting soon" />}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {visible
                  .filter((m) => (filter === 'all' ? m.status !== 'live' : true))
                  .map((m) => (
                    <MatchCard
                      key={m.id}
                      match={toCard(m)}
                      href={m.status === 'completed' ? `/match/${m.id}/summary` : `/match/${m.id}/watch`}
                    />
                  ))}
              </div>
            </section>

            <p className="text-center text-[12px] text-[var(--gc-text-3)]">
              Showing {visible.length} of {matches.length} matches
            </p>
          </>
        )}
      </main>
    </AppShell>
  );
}
