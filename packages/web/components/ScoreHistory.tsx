'use client';
import { useEffect, useRef, useState } from 'react';
import { useLiveScore } from '@/hooks/useLiveScore';
import { appSocket } from '@/lib/appSocket';

interface BallEntry {
  ball: string;
  bowler: string;
  batter1: string; batter1Runs: number;
  batter2: string; batter2Runs: number;
  overLabel: number;
  inning: number;
}

interface OverGroup {
  overLabel: number;
  inning: number;
  bowler: string;
  balls: BallEntry[];
  runs: number;
  wickets: number;
}

function ballColor(b: string) {
  if (b === '6') return 'bg-[var(--gc-green)] text-[var(--gc-text)]';
  if (b === '4') return 'bg-[var(--gc-slate)] text-[var(--gc-text)]';
  if (b === 'W') return 'bg-[var(--gc-live)] text-[var(--gc-text)]';
  if (b === 'WD') return 'bg-[var(--gc-ochre)] text-[var(--gc-bg)]';
  if (b === 'NB') return 'bg-[var(--gc-rust)] text-[var(--gc-text)]';
  if (b === '0') return 'bg-[var(--gc-sunken)] text-[var(--gc-text-3)] border border-[var(--gc-border)]';
  return 'bg-[var(--gc-raised)] text-[var(--gc-text)]';
}

function ballRuns(b: string): number {
  if (b === 'W' || b === '0') return 0;
  if (b === 'WD' || b === 'NB') return 1;
  const n = parseInt(b);
  return isNaN(n) ? 0 : n;
}

export default function ScoreHistory({ matchId }: { matchId: string }) {
  const score = useLiveScore(matchId);
  const prevBallsStr = useRef<string>('');
  const prevInning = useRef<number>(1);
  const prevOvers = useRef<number>(0);
  const currentOverLabel = useRef<number>(1);
  const [history, setHistory] = useState<BallEntry[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const seededRef = useRef(false);

  // Seed full history from DB when user joins mid-match
  useEffect(() => {
    if (seededRef.current) return;
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const socket = appSocket(API);
    socket.on('connect', () => socket.emit('join:match', matchId));
    socket.on('score:history', (entries: BallEntry[]) => {
      if (seededRef.current || entries.length === 0) return;
      seededRef.current = true;
      setHistory(entries);
      // Sync refs to last entry so live updates continue correctly
      const last = entries[entries.length - 1];
      prevInning.current = last.inning;
      currentOverLabel.current = last.overLabel;
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
    });
    return () => { socket.disconnect(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId]);

  useEffect(() => {
    if (!score) return;

    // Reset detection: inning back to 1 with clean slate
    const isReset = score.inning === 1 && score.runs === 0 && score.wickets === 0 && score.overs === 0;
    if (isReset && history.length > 0) {
      setHistory([]);
      prevBallsStr.current = '';
      prevInning.current = 1;
      prevOvers.current = 0;
      currentOverLabel.current = 1;
      return;
    }

    const currStr = JSON.stringify(score.lastBalls);
    const oversChanged = score.overs !== prevOvers.current;
    if (currStr === prevBallsStr.current && score.inning === prevInning.current && !oversChanged) return;

    // Inning changed (1→2): reset all counters
    if (score.inning !== prevInning.current) {
      prevInning.current = score.inning;
      prevBallsStr.current = currStr;
      prevOvers.current = 0;
      currentOverLabel.current = 1;
      return;
    }

    // Detect over boundary AFTER the previous ball completed it
    // Update label for the NEXT ball, not the current one
    const prevO = prevOvers.current;
    const currO = score.overs;

    const prev: string[] = prevBallsStr.current ? JSON.parse(prevBallsStr.current) : [];
    const curr = score.lastBalls;

    let newBall: string | null = null;

    if (curr.length > prev.length) {
      newBall = curr[curr.length - 1];
    } else if (curr.length === prev.length && curr.length > 0 && currStr !== prevBallsStr.current) {
      newBall = curr[curr.length - 1];
    } else if (curr.length < prev.length) {
      // lastBalls shrank — just update refs, no new ball
    }

    if (newBall !== null) {
      const entry: BallEntry = {
        ball: newBall,
        bowler: score.bowlerName,
        batter1: score.batter1Name, batter1Runs: score.batter1Runs,
        batter2: score.batter2Name, batter2Runs: score.batter2Runs,
        overLabel: currentOverLabel.current,
        inning: score.inning,
      };
      setHistory(h => [...h, entry]);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
    }

    // Advance over label AFTER stamping the ball — only once per overs change
    if (oversChanged && (Math.floor(currO) > Math.floor(prevO) || (currO % 1 === 0 && currO > 0 && currO > prevO))) {
      currentOverLabel.current = Math.floor(currO) + 1;
    }

    prevOvers.current = score.overs;
    prevBallsStr.current = currStr;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(score?.lastBalls), score?.inning, score?.runs, score?.wickets, score?.overs]);

  if (history.length === 0) {
    return (
      <div className="w-full bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl overflow-hidden">
        <div className="flex items-center gap-2 px-5 py-3.5 border-b border-[var(--gc-border)]">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" strokeWidth="2" style={{ stroke: 'var(--gc-text-3)' }}>
            <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
          </svg>
          <span className="text-[var(--gc-text)] font-bold text-sm">Score History</span>
        </div>
        <div className="flex flex-col items-center justify-center py-10 gap-3">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" strokeWidth="1.5" style={{ stroke: 'var(--gc-border-strong)' }}>
            <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
          </svg>
          <p className="text-[var(--gc-text-3)] text-xs">Waiting for the match to start</p>
        </div>
      </div>
    );
  }

  // Group by inning + overLabel
  const groupMap = new Map<string, OverGroup>();
  for (const e of history) {
    const key = `${e.inning}-${e.overLabel}`;
    if (!groupMap.has(key)) {
      groupMap.set(key, { overLabel: e.overLabel, inning: e.inning, bowler: e.bowler, balls: [], runs: 0, wickets: 0 });
    }
    const g = groupMap.get(key)!;
    g.balls.push(e);
    g.runs += ballRuns(e.ball);
    if (e.ball === 'W') g.wickets++;
    g.bowler = e.bowler;
  }
  // oldest over first → newest last (start to end order)
  const groups = [...groupMap.values()];

  // Split into innings for section headers
  const inning1Groups = groups.filter(g => g.inning === 1);
  const inning2Groups = groups.filter(g => g.inning === 2);
  const hasInning2 = inning2Groups.length > 0;

  function renderGroups(list: OverGroup[]) {
    return list.map((og) => {
      const last = og.balls[og.balls.length - 1];
      return (
        <div key={`${og.inning}-${og.overLabel}`} className="px-5 py-3.5">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-2">
              <span className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-widest">Over {og.overLabel}</span>
              <span className="text-[var(--gc-text-3)] text-[10px]">·</span>
              <span className="text-[var(--gc-text-2)] text-xs font-semibold">{og.bowler || '—'}</span>
            </div>
            <div className="flex items-center gap-2">
              {og.wickets > 0 && <span className="text-[var(--gc-live-ink)] text-xs font-bold">{og.wickets}W</span>}
              <span className="text-[var(--gc-text)] text-xs font-bold tabular-nums">{og.runs} runs</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap mb-2.5">
            {og.balls.map((b, i) => (
              <span key={i} className={`w-8 h-8 rounded-full text-[11px] font-black flex items-center justify-center ${ballColor(b.ball)}`}>
                {b.ball}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-3 text-xs">
            {last.batter1 && (
              <span>
                <span className="text-[var(--gc-text-2)] font-semibold">{last.batter1}</span>
                <span className="text-[var(--gc-text-3)] ml-1">{last.batter1Runs}</span>
              </span>
            )}
            {last.batter1 && last.batter2 && <span className="text-[var(--gc-text-3)]">·</span>}
            {last.batter2 && (
              <span>
                <span className="text-[var(--gc-text-2)] font-semibold">{last.batter2}</span>
                <span className="text-[var(--gc-text-3)] ml-1">{last.batter2Runs}</span>
              </span>
            )}
          </div>
        </div>
      );
    });
  }

  return (
    <div className="w-full bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3.5 border-b border-[var(--gc-border)]">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" strokeWidth="2" style={{ stroke: 'var(--gc-text-3)' }}>
          <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
        </svg>
        <span
          className="text-[var(--gc-text)] text-[16px] leading-none"
          style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 600, letterSpacing: '.01em' }}
        >
          Score History
        </span>
        <span className="ml-auto text-[var(--gc-text-3)] text-xs">{history.length} ball{history.length !== 1 ? 's' : ''}</span>
      </div>

      {/* 1st Innings — always first */}
      {inning1Groups.length > 0 && (
        <>
          <div className="flex items-center gap-2 px-5 py-2 bg-[var(--gc-green-tint)] border-b border-[var(--gc-border)]">
            <span className="text-[var(--gc-green-ink)] text-[10px] font-bold uppercase tracking-widest">1st Innings</span>
          </div>
          <div className="flex flex-col divide-y divide-[var(--gc-border)]/40">
            {renderGroups(inning1Groups)}
          </div>
        </>
      )}

      {/* 2nd Innings — always after 1st */}
      {hasInning2 && (
        <>
          <div className={`flex items-center gap-2 px-5 py-2 bg-[var(--gc-slate-tint)] border-y border-[var(--gc-border)] ${inning1Groups.length > 0 ? '' : 'border-b-0'}`}>
            <span className="text-[var(--gc-slate-ink)] text-[10px] font-bold uppercase tracking-widest">2nd Innings</span>
          </div>
          <div className="flex flex-col divide-y divide-[var(--gc-border)]/40">
            {renderGroups(inning2Groups)}
          </div>
        </>
      )}

      {/* Scroll anchor — always at bottom */}
      <div ref={bottomRef} />
    </div>
  );
}
