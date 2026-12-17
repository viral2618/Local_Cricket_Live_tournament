'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import AppShell from '@/components/AppShell';
import { Icon } from '@/components/Icon';
import { EmptyState, PitchLoader } from '@/components/Ui';
import { apiFetch } from '@/lib/api';

interface PlayerAgg {
  name: string;
  team: string;
  matches: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  wickets: number;
  runsConceded: number;
  legalBalls: number;
}

type BoardTab = 'orange' | 'purple' | 'sixes' | 'economy';

function toRows(card: any): any[] {
  if (!card) return [];
  return Array.isArray(card) ? card : Object.values(card);
}

export default function LeaderboardPage() {
  const [matches, setMatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<BoardTab>('orange');

  useEffect(() => {
    apiFetch('/api/matches')
      .then((rows) => setMatches(Array.isArray(rows) ? rows : []))
      .catch(() => setMatches([]))
      .finally(() => setLoading(false));
  }, []);

  const players = useMemo(() => {
    const map = new Map<string, PlayerAgg>();
    const seenInMatch = new Map<string, Set<string>>();

    const ensure = (name: string, team: string, matchId: string): PlayerAgg => {
      const key = name.trim().toLowerCase();
      let row = map.get(key);
      if (!row) {
        row = {
          name: name.trim(),
          team: team || '',
          matches: 0,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          wickets: 0,
          runsConceded: 0,
          legalBalls: 0,
        };
        map.set(key, row);
      }
      if (!row.team && team) row.team = team;
      if (!seenInMatch.has(key)) seenInMatch.set(key, new Set());
      if (!seenInMatch.get(key)!.has(matchId)) {
        seenInMatch.get(key)!.add(matchId);
        row.matches += 1;
      }
      return row;
    };

    const ingestInning = (matchId: string, batTeam: string, bowlTeam: string, batCard: any, bowlCard: any) => {
      for (const b of toRows(batCard)) {
        if (!b?.name) continue;
        const p = ensure(b.name, batTeam, matchId);
        p.runs += Number(b.runs) || 0;
        p.balls += Number(b.balls) || 0;
        p.fours += Number(b.fours) || 0;
        p.sixes += Number(b.sixes) || 0;
      }
      for (const bw of toRows(bowlCard)) {
        if (!bw?.name) continue;
        const p = ensure(bw.name, bowlTeam, matchId);
        p.wickets += Number(bw.wickets) || 0;
        p.runsConceded += Number(bw.runs) || 0;
        p.legalBalls += Number(bw.legalBalls) || 0;
      }
    };

    for (const m of matches) {
      const s = m?.live_score;
      if (!s || typeof s !== 'object') continue;
      if (s.firstInningSummary) {
        ingestInning(
          m.id,
          s.firstInningSummary.battingTeam || '',
          s.firstInningSummary.bowlingTeam || '',
          s.firstInningSummary.battingCard,
          s.firstInningSummary.bowlingCard,
        );
      }
      ingestInning(m.id, s.battingTeam || '', s.bowlingTeam || '', s.battingCard, s.bowlingCard);
    }

    return Array.from(map.values());
  }, [matches]);

  const ranked = useMemo(() => {
    if (tab === 'orange') {
      return [...players].filter((p) => p.runs > 0 || p.balls > 0).sort((a, b) => b.runs - a.runs || a.balls - b.balls);
    }
    if (tab === 'purple') {
      return [...players].filter((p) => p.wickets > 0).sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded);
    }
    if (tab === 'sixes') {
      return [...players].filter((p) => p.sixes > 0 || p.fours > 0).sort((a, b) => b.sixes - a.sixes || b.fours - a.fours);
    }
    return [...players]
      .filter((p) => p.legalBalls >= 6)
      .sort((a, b) => (a.runsConceded * 6) / a.legalBalls - (b.runsConceded * 6) / b.legalBalls);
  }, [players, tab]);

  const TABS: { key: BoardTab; label: string }[] = [
    { key: 'orange', label: 'Orange Cap · Runs' },
    { key: 'purple', label: 'Purple Cap · Wickets' },
    { key: 'sixes', label: 'Sixes King' },
    { key: 'economy', label: 'Best Economy' },
  ];

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-[1040px] px-4 sm:px-6 py-7 flex flex-col gap-6">
        <div className="flex items-end justify-between gap-4 flex-wrap border-b border-[var(--gc-border)] pb-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[.18em] text-[var(--gc-ochre-ink)]">
              Season Stats
            </p>
            <h1 className="gc-h1 mt-1">Player Leaderboards</h1>
            <p className="text-[13.5px] text-[var(--gc-text-2)] mt-1">
              Live rankings calculated automatically from recorded match scorecards.
            </p>
          </div>
          <Link href="/matches" className="gc-btn gc-btn--secondary whitespace-nowrap" style={{ minHeight: 38 }}>
            <Icon name="arrowL" size={14} /> All matches
          </Link>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {TABS.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`h-9 px-3.5 rounded-[8px] border text-[12.5px] font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)]'
                    : 'border-[var(--gc-border)] bg-[var(--gc-surface)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="py-12 flex justify-center">
            <PitchLoader text="Calculating season stats…" sub="Aggregating runs, wickets & strike rates" />
          </div>
        ) : ranked.length === 0 ? (
          <div className="gc-card">
            <EmptyState
              art="trophy"
              title="No player stats yet"
              text="Once matches are scored ball-by-ball, top batters and bowlers appear here automatically."
            />
          </div>
        ) : (
          <div className="gc-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wider text-[var(--gc-text-3)] border-b border-[var(--gc-border)] bg-[var(--gc-sunken)]">
                    <th className="py-2.5 px-4 font-semibold w-12">#</th>
                    <th className="py-2.5 px-4 font-semibold">Player</th>
                    <th className="py-2.5 px-3 text-right font-semibold">M</th>
                    {(tab === 'orange' || tab === 'sixes') ? (
                      <>
                        <th className="py-2.5 px-3 text-right font-semibold">Runs</th>
                        <th className="py-2.5 px-3 text-right font-semibold">Balls</th>
                        <th className="py-2.5 px-3 text-right font-semibold">4s</th>
                        <th className="py-2.5 px-3 text-right font-semibold">6s</th>
                        <th className="py-2.5 px-4 text-right font-semibold">SR</th>
                      </>
                    ) : (
                      <>
                        <th className="py-2.5 px-3 text-right font-semibold">Wkts</th>
                        <th className="py-2.5 px-3 text-right font-semibold">Overs</th>
                        <th className="py-2.5 px-3 text-right font-semibold">Runs</th>
                        <th className="py-2.5 px-4 text-right font-semibold">Econ</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--gc-border)]/60 text-[13.5px]">
                  {ranked.map((p, idx) => {
                    const sr = p.balls > 0 ? ((p.runs / p.balls) * 100).toFixed(1) : '0.0';
                    const overs = `${Math.floor(p.legalBalls / 6)}.${p.legalBalls % 6}`;
                    const econ = p.legalBalls > 0 ? ((p.runsConceded * 6) / p.legalBalls).toFixed(2) : '0.00';
                    return (
                      <tr key={p.name} className="hover:bg-[var(--gc-sunken)]/50">
                        <td className="py-3 px-4 font-bold tabular-nums text-[var(--gc-text-3)]">{idx + 1}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[var(--gc-text)]">{p.name}</div>
                          {p.team && <div className="text-[11.5px] text-[var(--gc-text-3)]">{p.team}</div>}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-[var(--gc-text-2)]">{p.matches}</td>
                        {(tab === 'orange' || tab === 'sixes') ? (
                          <>
                            <td className="py-3 px-3 text-right font-bold tabular-nums text-[var(--gc-text)]">{p.runs}</td>
                            <td className="py-3 px-3 text-right tabular-nums text-[var(--gc-text-2)]">{p.balls}</td>
                            <td className="py-3 px-3 text-right tabular-nums text-[var(--gc-text-3)]">{p.fours}</td>
                            <td className="py-3 px-3 text-right font-bold tabular-nums text-[var(--gc-ochre-ink)]">{p.sixes}</td>
                            <td className="py-3 px-4 text-right tabular-nums text-[var(--gc-text-2)]">{sr}</td>
                          </>
                        ) : (
                          <>
                            <td className="py-3 px-3 text-right font-bold tabular-nums text-[var(--gc-live-ink)]">{p.wickets}</td>
                            <td className="py-3 px-3 text-right tabular-nums text-[var(--gc-text-2)]">{overs}</td>
                            <td className="py-3 px-3 text-right tabular-nums text-[var(--gc-text-2)]">{p.runsConceded}</td>
                            <td className="py-3 px-4 text-right font-bold tabular-nums text-[var(--gc-green-ink)]">{econ}</td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </AppShell>
  );
}
