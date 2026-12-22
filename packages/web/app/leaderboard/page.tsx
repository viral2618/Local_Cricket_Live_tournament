'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import { Chip, EmptyState, PitchLoader, SectionHead } from '@/components/Ui';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { renderCareerCardDataUrl, type CareerCardPlayer } from '@/lib/careerCard';
import { quickNote } from '@/components/Feedback';

interface PlayerRow extends CareerCardPlayer {
  slug: string;
  recentMatches?: { matchId: string; title: string; venue: string; date: string; runs: number; sixes: number; wickets: number }[];
}

export default function LeaderboardPage() {
  const router = useRouter();
  const { token, isAuthenticated } = useAuthStore();
  const [period, setPeriod] = useState<'week' | 'all'>('all');
  const [city, setCity] = useState<string>('all');
  const [sort, setSort] = useState<'impact' | 'runs' | 'sixes' | 'wickets'>('impact');
  const [players, setPlayers] = useState<PlayerRow[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Career Card Modal
  const [cardPlayer, setCardPlayer] = useState<PlayerRow | null>(null);
  const [cardDataUrl, setCardDataUrl] = useState<string>('');

  // Claim flow
  const [claiming, setClaiming] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({ period, city, sort });
    apiFetch(`/api/growth/leaderboard?${params.toString()}`, { cache: 'no-store' })
      .then((res) => {
        setPlayers(Array.isArray(res?.players) ? res.players : []);
        if (Array.isArray(res?.cities)) {
          setCities(res.cities);
          setCity((prev) => (prev !== 'all' && !res.cities.includes(prev) ? 'all' : prev));
        }
      })
      .catch(() => setPlayers([]))
      .finally(() => setLoading(false));
  }, [period, city, sort]);

  const visiblePlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return players;
    return players.filter(
      (p) => p.name.toLowerCase().includes(q) || p.city.toLowerCase().includes(q)
    );
  }, [players, search]);

  function openCareerCard(p: PlayerRow) {
    setCardPlayer(p);
    try {
      const origin = typeof window !== 'undefined' ? window.location.host : 'gullycast.app';
      setCardDataUrl(renderCareerCardDataUrl(p, origin));
    } catch {
      setCardDataUrl('');
    }
  }

  function downloadCareerCard() {
    if (!cardDataUrl || !cardPlayer) return;
    const a = document.createElement('a');
    a.href = cardDataUrl;
    a.download = `gullycast-${cardPlayer.slug}-card.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    quickNote('Career card saved');
  }

  async function claimPlayerHandle(playerName: string) {
    if (!isAuthenticated() || !token) {
      router.push('/login');
      return;
    }
    setClaiming(playerName);
    try {
      await apiFetch(
        '/api/growth/claim-player',
        { method: 'POST', body: JSON.stringify({ playerName }) },
        token
      );
      setPlayers((prev) =>
        prev.map((p) => (p.name === playerName ? { ...p, claimed: true } : p))
      );
      setCardPlayer((cp) => {
        if (!cp || cp.name !== playerName) return cp;
        const updated = { ...cp, claimed: true };
        try {
          const origin = typeof window !== 'undefined' ? window.location.host : 'gullycast.app';
          setCardDataUrl(renderCareerCardDataUrl(updated, origin));
        } catch {}
        return updated;
      });
      quickNote(`Claimed player handle: ${playerName}`);
    } catch (e: any) {
      quickNote(e?.message || 'Could not claim handle');
    } finally {
      setClaiming(null);
    }
  }

  return (
    <AppShell onSearch={setSearch}>
      <div className="relative">
        <main className="relative mx-auto w-full max-w-[1180px] px-4 sm:px-5 py-7 pb-24 lg:pb-10 flex flex-col gap-6">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--gc-ochre-ink)]">
                Verified ground stats
              </p>
              <h1 className="font-anton text-[clamp(28px,4vw,40px)] leading-[1.05] mt-1.5">
                City Leaderboard
              </h1>
              <p className="text-[13.5px] text-[var(--gc-text-2)] mt-1.5">
                Top batters, six-hitters, and strike bowlers across local turf matches. Claim your name to download your Career Card.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/profile"
                className="min-h-[42px] px-4 rounded-xl bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] text-[var(--gc-brand-on)] text-[13px] font-bold inline-flex items-center justify-center"
              >
                My Career Card
              </Link>
              <Link
                href="/turfs"
                className="min-h-[42px] px-4 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)] text-[var(--gc-text-2)] text-[13px] font-semibold inline-flex items-center justify-center"
              >
                Explore Turfs
              </Link>
            </div>
          </header>

          {/* Filter controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)]">
            <div className="flex flex-wrap items-center gap-2">
              <Chip on={period === 'week'} onClick={() => setPeriod('week')}>
                This Week
              </Chip>
              <Chip on={period === 'all'} onClick={() => setPeriod('all')}>
                All Time
              </Chip>
              <span aria-hidden="true" className="text-[var(--gc-text-3)] px-1">·</span>
              {(['impact', 'runs', 'sixes', 'wickets'] as const).map((s) => (
                <Chip key={s} on={sort === s} onClick={() => setSort(s)}>
                  {s === 'impact' ? 'Impact' : s === 'runs' ? 'Most Runs' : s === 'sixes' ? 'Sixes' : 'Wickets'}
                </Chip>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="city-filter" className="text-xs text-[var(--gc-text-3)] font-medium">
                City
              </label>
              <select
                id="city-filter"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="min-h-[38px] rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] px-3 text-xs font-semibold text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
              >
                <option value="all">All Grounds</option>
                {cities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <div className="py-12 flex justify-center">
              <PitchLoader text="Calculating city rankings…" sub="Aggregating live & completed match scorecards" />
            </div>
          ) : visiblePlayers.length === 0 ? (
            <div className="gc-card">
              <EmptyState
                art="ball"
                title="No player stats recorded yet"
                text="Score a live match on Gullycast and every batter and bowler will automatically appear in your city rankings."
                action="View Matches"
                onAction={() => router.push('/matches')}
              />
            </div>
          ) : (
            <section className="flex flex-col gap-3">
              <SectionHead title={`Top ${visiblePlayers.length} players`} />
              <div className="gc-card overflow-hidden divide-y divide-[var(--gc-border)]">
                {visiblePlayers.map((p, idx) => (
                  <div
                    key={p.slug}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--gc-raised)]/60 transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span
                        className={`w-9 h-9 rounded-xl font-anton text-[18px] grid place-items-center shrink-0 border ${
                          idx === 0
                            ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)]/45 text-[var(--gc-ochre-ink)]'
                            : idx === 1
                              ? 'bg-[var(--gc-slate-tint)] border-[var(--gc-slate)]/35 text-[var(--gc-text)]'
                              : idx === 2
                                ? 'bg-[var(--gc-green-tint)] border-[var(--gc-green)]/35 text-[var(--gc-green-ink)]'
                                : 'bg-[var(--gc-sunken)] border-[var(--gc-border)] text-[var(--gc-text-3)]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className="text-[15.5px] font-bold text-[var(--gc-text)] truncate">
                            {p.name}
                          </h2>
                          {p.claimed && (
                            <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--gc-green-ink)]">
                              Verified
                            </span>
                          )}
                        </div>
                        <p className="text-[12.5px] text-[var(--gc-text-3)] truncate tabular-nums">
                          {p.city} · {p.matches} {p.matches === 1 ? 'match' : 'matches'} · Impact {p.impactScore}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-4">
                      <div className="flex items-center gap-4 text-[13px] tabular-nums">
                        <div>
                          <span className="text-[var(--gc-text-3)] text-[11px] block">RUNS</span>
                          <strong className="font-bold text-[var(--gc-text)]">{p.runs}</strong>
                        </div>
                        <div>
                          <span className="text-[var(--gc-text-3)] text-[11px] block">SR</span>
                          <strong className="font-semibold text-[var(--gc-text-2)]">{p.strikeRate.toFixed(1)}</strong>
                        </div>
                        <div>
                          <span className="text-[var(--gc-text-3)] text-[11px] block">6s</span>
                          <strong className="font-bold text-[var(--gc-ochre-ink)]">{p.sixes}</strong>
                        </div>
                        <div>
                          <span className="text-[var(--gc-text-3)] text-[11px] block">WKTS</span>
                          <strong className="font-bold text-[var(--gc-live-ink)]">{p.wickets}</strong>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openCareerCard(p)}
                          className="min-h-[38px] px-3 rounded-xl border border-[var(--gc-ochre)]/35 bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] text-xs font-bold whitespace-nowrap cursor-pointer"
                        >
                          Career Card
                        </button>
                        {!p.claimed && (
                          <button
                            type="button"
                            disabled={claiming === p.name}
                            onClick={() => claimPlayerHandle(p.name)}
                            className="min-h-[38px] px-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] text-xs font-semibold whitespace-nowrap cursor-pointer"
                          >
                            {claiming === p.name ? 'Saving…' : 'Claim'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Career Card Preview & Download Modal */}
      {cardPlayer && (
        <div
          className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setCardPlayer(null)}
        >
          <div
            className="w-full max-w-[440px] rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] overflow-hidden flex flex-col max-h-[92dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[var(--gc-border)] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--gc-ochre-ink)]">
                  Gullycast Player Card
                </p>
                <h3 className="text-[16px] font-bold truncate">{cardPlayer.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setCardPlayer(null)}
                className="w-9 h-9 rounded-lg border border-[var(--gc-border)] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-4 flex justify-center overflow-y-auto bg-[var(--gc-bg)]/50">
              {cardDataUrl ? (
                <img
                  src={cardDataUrl}
                  alt={`${cardPlayer.name} career stat card`}
                  className="w-full max-w-[320px] rounded-xl border border-[var(--gc-border)] shadow-xl"
                />
              ) : (
                <p className="text-sm text-[var(--gc-text-3)] py-10">Could not render card.</p>
              )}
            </div>
            <div className="px-5 py-4 border-t border-[var(--gc-border)] flex items-center justify-between gap-2">
              {!cardPlayer.claimed ? (
                <button
                  type="button"
                  onClick={() => claimPlayerHandle(cardPlayer.name)}
                  className="min-h-[42px] px-4 rounded-xl border border-[var(--gc-border)] text-xs font-semibold text-[var(--gc-text)] cursor-pointer"
                >
                  Claim Handle
                </button>
              ) : (
                <span className="text-xs font-semibold text-[var(--gc-green-ink)]">Verified Player</span>
              )}
              <button
                type="button"
                onClick={downloadCareerCard}
                disabled={!cardDataUrl}
                className="min-h-[42px] px-4 rounded-xl bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] text-[var(--gc-brand-on)] text-xs font-bold cursor-pointer"
              >
                Download PNG
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
