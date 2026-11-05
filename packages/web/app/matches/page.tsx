'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { Icon } from '@/components/Icon';
import {
  Chip, EmptyState, SectionHead, SkeletonCard, type Status,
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

function pairOf(m: Match): [string, string] {
  return m.team_home && m.team_away ? [m.team_home, m.team_away] : splitTitle(m.title);
}

function statusOf(m: Match): Status {
  return m.status === 'live' ? 'live' : m.status === 'completed' ? 'done' : 'upcoming';
}

function dayMeta(m: Match) {
  const d = new Date(m.match_date);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const isTmrw = d.toDateString() === new Date(now.getTime() + 864e5).toDateString();
  const day = isToday ? 'Today' : isTmrw ? 'Tmrw' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return { day, time };
}

/* One editorial row: status/date cell, name cell, action cell. The whole row
   navigates; the action names the destination it actually goes to. */
function MatchRow({ m, i }: { m: Match; i: number }) {
  const [home, away] = pairOf(m);
  const st = statusOf(m);
  const { day, time } = dayMeta(m);
  const cta = st === 'live' ? 'Watch live' : st === 'done' ? 'Scorecard' : 'View match';
  const href = st === 'live' ? `/match/${m.id}/watch` : st === 'done' ? `/match/${m.id}/summary` : `/match/${m.id}`;

  return (
    <Link
      href={href}
      className="gcm-row opacity-0 animate-float-up group"
      style={{ animationDelay: `${i * 55}ms`, animationFillMode: 'forwards' }}
    >
      <span className="gcm-tagcell min-w-0">
        {st === 'live' ? (
          <span className="gcm-tag"><i className="gc-live-dot" aria-hidden="true" />Live now</span>
        ) : (
          <span className={`gcm-when ${st === 'upcoming' && day === 'Today' ? 'text-[var(--gc-ochre-ink)]' : ''}`}>
            <span>{day}</span><small>{time}</small>
          </span>
        )}
      </span>
      <span className="min-w-0">
        <strong className="gc-truncate group-hover:underline underline-offset-2">{home} vs {away}</strong>
        <span className="gcm-venue flex items-center gap-1 gc-truncate">
          <Icon name="pin" size={12} />{m.venue || 'Venue TBA'}
        </span>
      </span>
      <span className="gcm-cta shrink-0 tabular-nums">{cta}<Icon name={st === 'live' ? 'play' : 'arrowR'} size={14} /></span>
    </Link>
  );
}

export default function MatchesPage() {
  const { token, _hasHydrated } = useAuthStore();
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
      if (filter !== 'all' && statusOf(m) !== filter) return false;
      if (!term) return true;
      return [m.title, m.venue, m.team_home, m.team_away]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
  }, [matches, filter, q]);

  if (!_hasHydrated) return null;

  const liveRows = visible.filter((m) => statusOf(m) === 'live');
  const soonRows = visible.filter((m) => statusOf(m) === 'upcoming');
  const doneRows = visible.filter((m) => statusOf(m) === 'done');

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
          </header>

          {/* the filter strip rides under the navbar in glass */}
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
                      <div key="live" className="gcm-list">
                        {liveRows.map((m, i) => <MatchRow key={m.id} m={m} i={i} />)}
                      </div>
                    </section>
                  )}

                  {soonRows.length > 0 && (
                    <section>
                      <SectionHead title="Starting soon" />
                      <div key="soon" className="gcm-list">
                        {soonRows.map((m, i) => <MatchRow key={m.id} m={m} i={i} />)}
                      </div>
                    </section>
                  )}

                  {doneRows.length > 0 && (
                    <section>
                      <SectionHead title="Recently finished" />
                      <div key="done" className="gcm-list">
                        {doneRows.map((m, i) => <MatchRow key={m.id} m={m} i={i} />)}
                      </div>
                    </section>
                  )}
                </>
              ) : (
                <section>
                  <SectionHead title={FILTERS.find((f) => f.key === filter)!.label} />
                  <div key={filter} className="gcm-list">
                    {visible.map((m, i) => <MatchRow key={m.id} m={m} i={i} />)}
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
