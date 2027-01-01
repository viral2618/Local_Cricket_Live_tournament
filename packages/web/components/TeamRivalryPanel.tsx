'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { EmptyState, PitchLoader } from '@/components/Ui';
import { Icon } from '@/components/Icon';

interface TeamStandingRow {
  team: string;
  teamKey: string;
  shortName?: string;
  logoUrl?: string | null;
  city: string;
  played: number;
  wins: number;
  losses: number;
  ties: number;
  points: number;
  winRate: number;
  streak: number;
  form: ('W' | 'L' | 'T')[];
  lastMatchDate: string;
  lastVenue: string;
}

interface RivalryPairRow {
  pairKey: string;
  teamA: string;
  teamB: string;
  city: string;
  teamAWins: number;
  teamBWins: number;
  ties: number;
  total: number;
  streakTeam: string;
  streakCount: number;
  lastMatchId: string;
  lastTitle: string;
  lastVenue: string;
  lastDate: string;
  lastWinner: string;
  lastResultText: string;
  recent: { matchId: string; title: string; venue: string; date: string; winner: string; resultText: string }[];
}

function fmtDate(raw: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' });
}

export default function TeamRivalryPanel({
  city,
  onCitiesLoaded,
}: {
  city: string;
  onCitiesLoaded?: (cities: string[]) => void;
}) {
  const [standings, setStandings] = useState<TeamStandingRow[]>([]);
  const [rivalries, setRivalries] = useState<RivalryPairRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const q = city && city !== 'all' ? `?city=${encodeURIComponent(city)}` : '';
    apiFetch(`/api/growth/team-standings${q}`, { cache: 'no-store' })
      .then((res) => {
        if (cancelled) return;
        setStandings(Array.isArray(res?.standings) ? res.standings : []);
        setRivalries(Array.isArray(res?.rivalries) ? res.rivalries : []);
        if (Array.isArray(res?.cities) && res.cities.length > 0) {
          onCitiesLoaded?.(res.cities);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStandings([]);
          setRivalries([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [city, onCitiesLoaded]);

  if (loading) {
    return (
      <div className="py-14 flex justify-center">
        <PitchLoader text="Loading team league…" sub="Calculating streaks & head-to-head Badla records" />
      </div>
    );
  }

  if (standings.length === 0 && rivalries.length === 0) {
    return (
      <div className="gc-card">
        <EmptyState
          art="ball"
          title="No completed team matches yet"
          text="Finish a match on Gullycast and both teams will automatically enter the area league table and Badla rivalry log."
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Area League Table */}
      <section className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-[var(--gc-border)] flex items-center justify-between gap-2 flex-wrap">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--gc-ochre-ink)]">
              Area League Table
            </p>
            <h2 className="font-anton uppercase tracking-[0.02em] text-[22px] leading-tight text-[var(--gc-text)] mt-0.5">
              {city === 'all' ? 'All Grounds Standings' : `${city} Standings`}
            </h2>
          </div>
          <span className="text-[12px] text-[var(--gc-text-3)] tabular-nums">
            2 pts win · 1 pt tie · {standings.length} teams
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[540px]">
            <thead>
              <tr className="border-b border-[var(--gc-border)] bg-[var(--gc-sunken)] text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--gc-text-3)]">
                <th className="py-2.5 pl-4 pr-2 w-10">#</th>
                <th className="py-2.5 px-2">Team</th>
                <th className="py-2.5 px-2 text-center">P</th>
                <th className="py-2.5 px-2 text-center">W</th>
                <th className="py-2.5 px-2 text-center">L</th>
                <th className="py-2.5 px-2 text-center">T</th>
                <th className="py-2.5 px-2 text-center">Pts</th>
                <th className="py-2.5 px-2 text-center">Streak</th>
                <th className="py-2.5 pl-2 pr-4 text-right">Form</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gc-border)] text-[13px]">
              {standings.map((row, idx) => {
                const isTop = idx === 0;
                const streakLabel =
                  row.streak > 0 ? `W${row.streak}` : row.streak < 0 ? `L${Math.abs(row.streak)}` : '—';
                const streakCls =
                  row.streak > 0
                    ? 'bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] border-[var(--gc-green)]/40'
                    : row.streak < 0
                      ? 'bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] border-[var(--gc-live)]/35'
                      : 'bg-[var(--gc-sunken)] text-[var(--gc-text-3)] border-[var(--gc-border)]';
                return (
                  <tr
                    key={row.teamKey}
                    className={isTop ? 'bg-[var(--gc-ochre-tint)]/35' : 'hover:bg-[var(--gc-sunken)]/60 transition-colors'}
                  >
                    <td className="py-3 pl-4 pr-2 font-anton text-[18px] tabular-nums text-[var(--gc-text-2)]">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-2 min-w-[160px]">
                      <div className="flex items-center gap-2.5">
                        {row.logoUrl && (
                          <img
                            src={row.logoUrl}
                            alt=""
                            className="w-7 h-7 rounded-md object-contain bg-[var(--gc-sunken)] border border-[var(--gc-border)] shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--gc-text)] leading-tight truncate">{row.team}</p>
                          <p className="text-[11px] text-[var(--gc-text-3)] truncate mt-0.5">
                            {row.played > 0 ? `${row.city} · ${row.winRate}% win rate` : `${row.city} · No matches yet`}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-2 text-center tabular-nums text-[var(--gc-text-2)]">{row.played}</td>
                    <td className="py-3 px-2 text-center tabular-nums font-semibold text-[var(--gc-green-ink)]">{row.wins}</td>
                    <td className="py-3 px-2 text-center tabular-nums text-[var(--gc-live-ink)]">{row.losses}</td>
                    <td className="py-3 px-2 text-center tabular-nums text-[var(--gc-text-3)]">{row.ties}</td>
                    <td className="py-3 px-2 text-center font-anton text-[18px] tabular-nums text-[var(--gc-text)]">
                      {row.points}
                    </td>
                    <td className="py-3 px-2 text-center">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold tabular-nums ${streakCls}`}>
                        {streakLabel}
                      </span>
                    </td>
                    <td className="py-3 pl-2 pr-4">
                      <div className="flex items-center justify-end gap-1">
                        {row.form.map((f, fi) => (
                          <span
                            key={fi}
                            title={f === 'W' ? 'Won' : f === 'L' ? 'Lost' : 'Tie'}
                            className={`w-5 h-5 rounded text-[10px] font-bold grid place-items-center ${
                              f === 'W'
                                ? 'bg-[var(--gc-green)] text-[var(--gc-bg)]'
                                : f === 'L'
                                  ? 'bg-[var(--gc-live)] text-white'
                                  : 'bg-[var(--gc-ochre)] text-[var(--gc-bg)]'
                            }`}
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Full Badla Rivalries */}
      {rivalries.length > 0 && (
      <section className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--gc-live-ink)]">
              Head-to-Head History
            </p>
            <h2 className="font-anton uppercase tracking-[0.02em] text-[22px] leading-tight text-[var(--gc-text)] mt-0.5">
              Badla Rivalries
            </h2>
          </div>
          <span className="text-[12px] text-[var(--gc-text-3)] tabular-nums">
            {rivalries.length} {rivalries.length === 1 ? 'matchup' : 'matchups'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {rivalries.map((r) => {
            const open = expandedKey === r.pairKey;
            const total = Math.max(1, r.total);
            const pctA = Math.round((r.teamAWins / total) * 100);
            const pctB = Math.round((r.teamBWins / total) * 100);
            const lastDate = fmtDate(r.lastDate);
            return (
              <div
                key={r.pairKey}
                className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] overflow-hidden flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setExpandedKey(open ? null : r.pairKey)}
                  className="p-3.5 text-left flex flex-col gap-2.5 cursor-pointer hover:bg-[var(--gc-raised)]/50 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[var(--gc-text-3)] truncate">
                      {r.city} · {r.total} {r.total === 1 ? 'match' : 'matches'}
                    </span>
                    {r.streakTeam && r.streakCount > 0 ? (
                      <span className="px-2 py-0.5 rounded-md bg-[var(--gc-live-tint)] border border-[var(--gc-live)]/30 text-[var(--gc-live-ink)] font-bold shrink-0 whitespace-nowrap">
                        {r.streakCount >= 2 ? `${r.streakTeam} ${r.streakCount}x streak` : `Badla due`}
                      </span>
                    ) : (
                      <span className="text-[var(--gc-text-3)] shrink-0">Level</span>
                    )}
                  </div>

                  <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                    <p className="font-semibold text-[13.5px] text-[var(--gc-text)] truncate">{r.teamA}</p>
                    <span className="font-anton text-[20px] leading-none tabular-nums text-[var(--gc-text)] px-2">
                      {r.teamAWins} – {r.teamBWins}
                    </span>
                    <p className="font-semibold text-[13.5px] text-[var(--gc-text)] truncate text-right">{r.teamB}</p>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-[var(--gc-raised)] overflow-hidden flex">
                    <div className="h-full bg-[var(--gc-green)]" style={{ width: `${pctA}%` }} />
                    <div className="h-full bg-[var(--gc-ochre)]" style={{ width: `${Math.max(0, 100 - pctA - pctB)}%` }} />
                    <div className="h-full bg-[var(--gc-slate)]" style={{ width: `${pctB}%` }} />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--gc-text-3)]">
                    <span className="truncate">
                      Last: {r.lastWinner} {lastDate ? `(${lastDate})` : ''}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[var(--gc-text-2)] font-semibold shrink-0">
                      {open ? 'Hide' : 'History'}
                      <Icon name={open ? 'chevD' : 'chevR'} size={13} />
                    </span>
                  </div>
                </button>

                {open && r.recent.length > 0 && (
                  <div className="border-t border-[var(--gc-border)] bg-[var(--gc-surface)] divide-y divide-[var(--gc-border)]">
                    {r.recent.map((m) => (
                      <Link
                        key={m.matchId}
                        href={`/match/${m.matchId}/watch`}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--gc-sunken)] transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-[12.5px] font-semibold text-[var(--gc-text)] truncate">
                            {m.winner === 'Tie' ? 'Match tied' : `${m.winner} won`}
                          </p>
                          <p className="text-[11px] text-[var(--gc-text-3)] truncate">
                            {m.resultText || m.venue || m.title}
                          </p>
                        </div>
                        <span className="text-[11px] text-[var(--gc-text-3)] shrink-0 tabular-nums">
                          {fmtDate(m.date)}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
      )}
    </div>
  );
}
