'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import {
  Chip, EmptyState, MatchCard, PitchLoader, SectionHead, SkeletonCard,
  type Status,
} from '@/components/Ui';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import { useAllLiveScores } from '@/hooks/useAllLiveScores';
import { matchStatusOf, toMatchCard } from '@/lib/matchDisplay';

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

export default function MatchesPage() {
  const { token } = useAuthStore();
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [reminded, setReminded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    apiFetch('/api/matches', {}, token || undefined)
      .then(setMatches)
      .catch(() => setMatches([]))
      .finally(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* live boards ride the socket so the cards breathe with the game */
  const liveIds = useMemo(
    () => matches.filter((m) => m.status === 'live').map((m) => m.id),
    [matches],
  );
  const { scores } = useAllLiveScores(liveIds);

  const counts = useMemo(() => ({
    all: matches.length,
    live: matches.filter((m) => m.status === 'live').length,
    upcoming: matches.filter((m) => m.status === 'upcoming').length,
    done: matches.filter((m) => m.status === 'completed').length,
  }), [matches]);

  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    return matches.filter((m) => {
      if (filter !== 'all' && matchStatusOf(m) !== filter) return false;
      if (!term) return true;
      return [m.title, m.venue, m.team_home, m.team_away]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
  }, [matches, filter, q]);

  const card = (m: Match) => toMatchCard(m, scores[m.id] ?? null, { includeStartsNote: true });
  const hrefFor = (m: Match) => {
    const st = matchStatusOf(m);
    return st === 'live' ? `/match/${m.id}/watch`
      : st === 'done' ? `/match/${m.id}/watch?tab=report`
      : `/match/${m.id}`;
  };
  const toggleRemind = (id: string) => setReminded((r) => ({ ...r, [id]: !r[id] }));

  const liveRows = visible.filter((m) => matchStatusOf(m) === 'live');
  const soonRows = visible.filter((m) => matchStatusOf(m) === 'upcoming');
  const doneRows = visible.filter((m) => matchStatusOf(m) === 'done');

  return (
    <AppShell liveCount={counts.live} onSearch={setQ}>
      <div className="relative">
        <main className="relative mx-auto w-full max-w-[1180px] px-4 sm:px-5 py-7 pb-24 lg:pb-8 flex flex-col gap-6">

          <header className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[.22em] text-[var(--gc-text-3)]">
                {counts.live > 0 ? <i className="gc-live-dot" aria-hidden="true" /> : <i className="gch-dot" aria-hidden="true" />}
                {counts.live > 0 ? `${counts.live} live now` : 'Fixtures & results'}
              </p>
              <h1 className="font-anton text-[clamp(28px,4vw,40px)] leading-[1.05] mt-1.5">Matches</h1>
              <p className="text-[13.5px] text-[var(--gc-text-2)] mt-1.5">
                Every ground streaming through Gullycast.
              </p>
            </div>
            <Link
              href="/leaderboard"
              className="min-h-[40px] px-3.5 rounded-xl border border-[var(--gc-ochre)]/35 bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              City Leaderboard
            </Link>
          </header>

          {/* the filter strip clears the mobile top edge and the desktop floating notch cleanly */}
          <div className="sticky top-0 lg:top-[68px] z-30 -mx-4 px-4 sm:-mx-5 sm:px-5 lg:mx-0 lg:px-3 py-2.5 lg:rounded-2xl bg-[var(--gc-bg)]/95 lg:bg-[var(--gc-surface)]/92 lg:backdrop-blur-xl border-y lg:border border-[var(--gc-border)] lg:shadow-[0_10px_28px_rgba(4,6,11,0.26)]">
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
            <div className="flex flex-col items-center justify-center py-10 gap-8">
              <PitchLoader text="Loading matches…" sub="Fetching live tournaments & ground fixtures" />
              <div className="gc-mcgrid w-full">
                <SkeletonCard /><SkeletonCard /><SkeletonCard /><SkeletonCard /><SkeletonCard /><SkeletonCard />
              </div>
            </div>
          )}

          {!loading && visible.length === 0 && (
            <div className="gc-card">
              <EmptyState
                art={matches.length === 0 ? 'ball' : 'search'}
                title={matches.length === 0 ? 'No matches yet' : 'No results for that filter'}
                text={matches.length === 0
                  ? 'When a ground goes live it will show up here. Check back later.'
                  : `Nothing ${filter === 'all' ? '' : FILTERS.find((f) => f.key === filter)?.label.toLowerCase() ?? filter} right now. Try another filter or clear the search.`}
                action={matches.length === 0 ? undefined : 'Clear filters'}
                onAction={() => { setFilter('all'); setQ(''); }}
              />
            </div>
          )}

          {!loading && visible.length > 0 && (
            <>
              {filter === 'all' ? (
                <>
                  {liveRows.length > 0 && (
                    <section>
                      <SectionHead title="Live now" pulse />
                      <div key="live" className="gc-mcgrid">
                        {liveRows.map((m, i) => (
                          <div
                            key={m.id}
                            className="opacity-0 animate-float-up"
                            style={{ animationDelay: `${i * 70}ms`, animationFillMode: 'forwards' }}
                          >
                            <MatchCard
                              match={card(m)}
                              href={hrefFor(m)}
                              wide={i === 0}
                              action="Watch live"
                              secondary={{ label: 'Scorecard', href: `/match/${m.id}/watch?tab=history` }}
                            />
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {soonRows.length > 0 && (
                    <section>
                      <SectionHead title="Starting soon" />
                      <div key="soon" className="gc-mcgrid">
                        {soonRows.map((m, i) => (
                          <div
                            key={m.id}
                            className="opacity-0 animate-float-up"
                            style={{ animationDelay: `${i * 70}ms`, animationFillMode: 'forwards' }}
                          >
                            <MatchCard
                              match={card(m)}
                              href={hrefFor(m)}
                              onRemind={() => toggleRemind(m.id)}
                              remindOn={!!reminded[m.id]}
                            />
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {doneRows.length > 0 && (
                    <section>
                      <SectionHead title="Recently finished" />
                      <div key="done" className="gc-mcgrid">
                        {doneRows.map((m, i) => (
                          <div
                            key={m.id}
                            className="opacity-0 animate-float-up"
                            style={{ animationDelay: `${i * 65}ms`, animationFillMode: 'forwards' }}
                          >
                            <MatchCard match={card(m)} href={hrefFor(m)} action="Scorecard" />
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </>
              ) : (
                <section>
                  <SectionHead title={FILTERS.find((f) => f.key === filter)!.label} />
                  <div key={filter} className="gc-mcgrid">
                    {visible.map((m, i) => (
                      <div
                        key={m.id}
                        className="opacity-0 animate-float-up"
                        style={{ animationDelay: `${i * 65}ms`, animationFillMode: 'forwards' }}
                      >
                        <MatchCard
                          match={card(m)}
                          href={hrefFor(m)}
                          wide={filter === 'live' && i === 0}
                          action={filter === 'live' ? 'Watch live' : filter === 'done' ? 'Scorecard' : undefined}
                          secondary={filter === 'live' && i === 0 ? { label: 'Scorecard', href: `/match/${m.id}/watch?tab=history` } : undefined}
                          onRemind={filter === 'upcoming' ? () => toggleRemind(m.id) : undefined}
                          remindOn={!!reminded[m.id]}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <div className="flex items-center gap-4 text-[12px] text-[var(--gc-text-3)]">
                <span className="h-px flex-1 bg-[var(--gc-border)]" aria-hidden="true" />
                <span className="tabular-nums whitespace-nowrap">Showing {visible.length} of {matches.length}</span>
                <span className="h-px flex-1 bg-[var(--gc-border)]" aria-hidden="true" />
              </div>
            </>
          )}
        </main>
      </div>
    </AppShell>
  );
}
