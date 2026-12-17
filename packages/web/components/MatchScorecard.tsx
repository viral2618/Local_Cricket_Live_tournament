'use client';

import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@/components/Icon';
import { quickNote } from '@/components/Feedback';
import { useScoreSocket, type MatchScore } from '@/hooks/useLiveScore';
import {
  computePlayerOfTheMatch,
  legalBallsToOvers,
  type BatterScorecardRow,
  type BowlerScorecardRow,
} from '@/lib/scoring';

interface PollState {
  homeVotes: number;
  awayVotes: number;
  total: number;
}

const REACTION_EMOJIS = ['🔥', '🏏', '👏', '😮', '💥', '🎉'];

export function LiveFanPulse({
  matchId,
  teamA,
  teamB,
}: {
  matchId: string;
  teamA: string;
  teamB: string;
}) {
  const socketRef = useScoreSocket(matchId);
  const [poll, setPoll] = useState<PollState>({ homeVotes: 0, awayVotes: 0, total: 0 });
  const [myVote, setMyVote] = useState<'home' | 'away' | null>(null);
  const [bursts, setBursts] = useState<{ id: string; emoji: string }[]>([]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(`gc_poll_${matchId}`);
      if (saved === 'home' || saved === 'away') setMyVote(saved);
    }
    const socket = socketRef.current;
    if (!socket) return;
    const onPoll = (p: PollState & { matchId?: string }) => {
      if (p.matchId && p.matchId !== matchId) return;
      setPoll({ homeVotes: p.homeVotes || 0, awayVotes: p.awayVotes || 0, total: p.total || 0 });
    };
    const onReaction = (r: { id: string; emoji: string; matchId?: string }) => {
      if (r.matchId && r.matchId !== matchId) return;
      setBursts((prev) => [...prev.slice(-6), { id: r.id, emoji: r.emoji }]);
      setTimeout(() => {
        setBursts((prev) => prev.filter((b) => b.id !== r.id));
      }, 1600);
    };
    socket.on('poll:state', onPoll);
    socket.on('match:reaction', onReaction);
    return () => {
      socket.off('poll:state', onPoll);
      socket.off('match:reaction', onReaction);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, socketRef.current]);

  const vote = (side: 'home' | 'away') => {
    const socket = socketRef.current;
    if (!socket) return;
    let voterId = '';
    if (typeof window !== 'undefined') {
      voterId = localStorage.getItem('gc_voter_id') || '';
      if (!voterId) {
        voterId = `v_${Math.random().toString(36).slice(2, 10)}`;
        localStorage.setItem('gc_voter_id', voterId);
      }
      localStorage.setItem(`gc_poll_${matchId}`, side);
    }
    setMyVote(side);
    socket.emit('poll:vote', { matchId, side, voterId });
  };

  const react = (emoji: string) => {
    socketRef.current?.emit('match:reaction', { matchId, emoji });
  };

  const homePct = poll.total > 0 ? Math.round((poll.homeVotes / poll.total) * 100) : 50;
  const awayPct = poll.total > 0 ? 100 - homePct : 50;

  return (
    <div className="gc-card p-4 flex flex-col gap-3.5 relative overflow-hidden">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-semibold text-[var(--gc-text-2)]">Who will win?</span>
        <span className="text-[11px] text-[var(--gc-text-3)] tabular-nums">
          {poll.total} vote{poll.total === 1 ? '' : 's'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => vote('home')}
          className={`min-h-[40px] px-3 py-2 rounded-[8px] border text-left transition-colors ${
            myVote === 'home'
              ? 'border-[var(--gc-green)] bg-[var(--gc-green-tint)] text-[var(--gc-text)]'
              : 'border-[var(--gc-border)] bg-[var(--gc-sunken)] text-[var(--gc-text-2)] hover:border-[var(--gc-border-strong)]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[12.5px] font-semibold">
            <span className="truncate">{teamA}</span>
            <span className="tabular-nums shrink-0">{homePct}%</span>
          </div>
        </button>
        <button
          type="button"
          onClick={() => vote('away')}
          className={`min-h-[40px] px-3 py-2 rounded-[8px] border text-left transition-colors ${
            myVote === 'away'
              ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre-tint)] text-[var(--gc-text)]'
              : 'border-[var(--gc-border)] bg-[var(--gc-sunken)] text-[var(--gc-text-2)] hover:border-[var(--gc-border-strong)]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[12.5px] font-semibold">
            <span className="truncate">{teamB}</span>
            <span className="tabular-nums shrink-0">{awayPct}%</span>
          </div>
        </button>
      </div>

      <div className="h-1.5 rounded-full overflow-hidden flex bg-[var(--gc-sunken)]">
        <div className="h-full transition-all duration-300" style={{ width: `${homePct}%`, background: 'var(--gc-green)' }} />
        <div className="h-full transition-all duration-300" style={{ width: `${awayPct}%`, background: 'var(--gc-ochre)' }} />
      </div>

      {/* Live reaction strip */}
      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--gc-border)]">
        <span className="text-[11px] text-[var(--gc-text-3)]">Cheer live</span>
        <div className="flex items-center gap-1">
          {REACTION_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => react(em)}
              aria-label={`React ${em}`}
              className="w-8 h-8 rounded-[8px] bg-[var(--gc-sunken)] hover:bg-[var(--gc-raised)] border border-[var(--gc-border)] text-sm active:scale-95 transition-transform"
            >
              {em}
            </button>
          ))}
        </div>
      </div>

      {bursts.length > 0 && (
        <div className="flex items-center gap-1.5 text-sm pointer-events-none" aria-hidden="true">
          {bursts.map((b) => (
            <span key={b.id} className="animate-bounce">{b.emoji}</span>
          ))}
        </div>
      )}
    </div>
  );
}

function BattingTable({ rows, title }: { rows: BatterScorecardRow[]; title: string }) {
  if (!rows.length) return null;
  return (
    <div className="gc-card overflow-hidden">
      <div className="px-4 py-2.5 border-b border-[var(--gc-border)] flex items-center justify-between">
        <span className="text-[12.5px] font-semibold text-[var(--gc-text)]">{title} · Batting</span>
        <span className="text-[11px] text-[var(--gc-text-3)]">R · B · 4s · 6s · SR</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="text-[10.5px] uppercase tracking-wider text-[var(--gc-text-3)] border-b border-[var(--gc-border)]">
              <th className="py-2 px-4 font-semibold">Batter</th>
              <th className="py-2 px-2 text-right font-semibold">R</th>
              <th className="py-2 px-2 text-right font-semibold">B</th>
              <th className="py-2 px-2 text-right font-semibold">4s</th>
              <th className="py-2 px-2 text-right font-semibold">6s</th>
              <th className="py-2 px-4 text-right font-semibold">SR</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--gc-border)]/50 text-[13px]">
            {rows.map((r) => {
              const sr = r.balls > 0 ? ((r.runs / r.balls) * 100).toFixed(1) : '0.0';
              return (
                <tr key={r.name}>
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-[var(--gc-text)]">
                      {r.name}{!r.out && !r.retired ? '*' : ''}
                    </div>
                    <div className="text-[11px] text-[var(--gc-text-3)]">
                      {r.out ? (r.dismissalText || 'out') : r.retired ? 'retired' : 'not out'}
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right font-bold tabular-nums text-[var(--gc-text)]">{r.runs}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums text-[var(--gc-text-2)]">{r.balls}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums text-[var(--gc-text-3)]">{r.fours}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums text-[var(--gc-text-3)]">{r.sixes}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums text-[var(--gc-text-2)]">{sr}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function BowlingTable({ rows, title }: { rows: BowlerScorecardRow[]; title: string }) {
  if (!rows.length) return null;
  return (
    <div className="gc-card overflow-hidden">
      <div className="px-4 py-2.5 border-b border-[var(--gc-border)] flex items-center justify-between">
        <span className="text-[12.5px] font-semibold text-[var(--gc-text)]">{title} · Bowling</span>
        <span className="text-[11px] text-[var(--gc-text-3)]">O · R · W · Econ</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="text-[10.5px] uppercase tracking-wider text-[var(--gc-text-3)] border-b border-[var(--gc-border)]">
              <th className="py-2 px-4 font-semibold">Bowler</th>
              <th className="py-2 px-2 text-right font-semibold">O</th>
              <th className="py-2 px-2 text-right font-semibold">R</th>
              <th className="py-2 px-2 text-right font-semibold">W</th>
              <th className="py-2 px-4 text-right font-semibold">Econ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--gc-border)]/50 text-[13px]">
            {rows.map((r) => {
              const econ = r.legalBalls > 0 ? ((r.runs * 6) / r.legalBalls).toFixed(2) : '0.00';
              return (
                <tr key={r.name}>
                  <td className="py-2.5 px-4 font-semibold text-[var(--gc-text)]">{r.name}</td>
                  <td className="py-2.5 px-2 text-right tabular-nums text-[var(--gc-text-2)]">
                    {legalBallsToOvers(r.legalBalls)}
                  </td>
                  <td className="py-2.5 px-2 text-right tabular-nums text-[var(--gc-text-2)]">{r.runs}</td>
                  <td className="py-2.5 px-2 text-right font-bold tabular-nums text-[var(--gc-live-ink)]">{r.wickets}</td>
                  <td className="py-2.5 px-4 text-right tabular-nums text-[var(--gc-text-2)]">{econ}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function MatchScorecard({
  score,
  matchTitle,
  matchVenue,
  matchEnded,
}: {
  score: MatchScore | null;
  matchTitle: string;
  matchVenue?: string;
  matchEnded?: boolean;
}) {
  const potm = useMemo(() => (score ? computePlayerOfTheMatch(score) : null), [score]);

  if (!score) {
    return (
      <div className="gc-card p-8 text-center text-[13px] text-[var(--gc-text-3)]">
        Scorecard will populate as soon as the first ball is bowled.
      </div>
    );
  }

  const toRows = <T,>(card?: Record<string, T> | T[] | null): T[] => {
    if (!card) return [];
    return Array.isArray(card) ? card : Object.values(card);
  };

  const inn1 = score.firstInningSummary;
  const inn1Bat = toRows(inn1?.battingCard);
  const inn1Bowl = toRows(inn1?.bowlingCard);
  const currBat = toRows(score.battingCard);
  const currBowl = toRows(score.bowlingCard);

  const shareText = [
    `🏏 ${matchTitle}`,
    matchVenue ? `📍 ${matchVenue}` : null,
    inn1
      ? `${inn1.battingTeam}: ${inn1.runs}/${inn1.wickets} (${inn1.overs} ov)`
      : null,
    `${score.battingTeam}: ${score.runs}/${score.wickets} (${score.overs} ov)`,
    score.resultText ? `🏆 ${score.resultText}` : null,
    potm ? `⭐ Player of the Match: ${potm.name} (${potm.summary})` : null,
    typeof window !== 'undefined' ? `Watch on Gullycast: ${window.location.href}` : null,
  ].filter(Boolean).join('\n');

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      quickNote('Scorecard copied for WhatsApp');
    } catch {}
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Player of the Match + Shareable Result Card */}
      {(matchEnded || score.matchOver || potm) && (
        <div className="gc-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-[var(--gc-ochre)]/40">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-[var(--gc-ochre-ink)]">
              <Icon name="trophy" size={14} />
              {score.resultText || (matchEnded ? 'Match Completed' : 'Top Performer So Far')}
            </div>
            {potm && (
              <p className="mt-1.5 text-[15px] font-bold text-[var(--gc-text)]">
                Player of the Match: {potm.name}
                <span className="ml-2 text-[13px] font-normal text-[var(--gc-text-2)]">{potm.summary}</span>
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
              target="_blank"
              rel="noreferrer"
              className="gc-btn gc-btn--primary text-[12.5px] whitespace-nowrap"
              style={{ minHeight: 38 }}
            >
              <Icon name="share" size={14} /> Share on WhatsApp
            </a>
            <button
              type="button"
              onClick={copySummary}
              className="gc-btn gc-btn--secondary text-[12.5px] whitespace-nowrap"
              style={{ minHeight: 38 }}
            >
              Copy card
            </button>
          </div>
        </div>
      )}

      {/* Current / 2nd Innings Tables */}
      {currBat.length > 0 && (
        <BattingTable rows={currBat} title={score.battingTeam || `Innings ${score.inning}`} />
      )}
      {currBowl.length > 0 && (
        <BowlingTable rows={currBowl} title={score.bowlingTeam || 'Bowling'} />
      )}

      {/* 1st Innings Archived Tables (when in 2nd innings) */}
      {score.inning === 2 && inn1Bat.length > 0 && (
        <>
          <div className="pt-2 border-t border-[var(--gc-border)] flex items-center justify-between">
            <h3 className="text-[12.5px] font-bold uppercase tracking-wider text-[var(--gc-text-3)]">
              1st Innings — {inn1?.battingTeam || score.bowlingTeam} ({inn1?.runs ?? (score.target ? score.target - 1 : 0)}/{inn1?.wickets ?? 0})
            </h3>
          </div>
          <BattingTable rows={inn1Bat} title={inn1?.battingTeam || score.bowlingTeam || '1st Innings'} />
          {inn1Bowl.length > 0 && (
            <BowlingTable rows={inn1Bowl} title={inn1?.bowlingTeam || score.battingTeam || '1st Innings'} />
          )}
        </>
      )}
    </div>
  );
}
