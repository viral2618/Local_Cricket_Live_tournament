'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveScore, useScoreSocket, type MatchScore } from '@/hooks/useLiveScore';
import { Icon } from '@/components/Icon';
import {
  ballChipText,
  generateBallCommentary,
  type CommentaryLang,
  type ScoringEvent,
} from '@/lib/scoring';

interface BallEntry {
  ball: string;
  bowler: string;
  batter1: string;
  batter1Runs: number;
  batter2: string;
  batter2Runs: number;
  overLabel: number;
  inning: number;
  commentary?: string;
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
  if (b === '6' || b === 'FH-6' || b === 'NB+6') return 'bg-[var(--gc-green)] text-[var(--gc-text)]';
  if (b === '4' || b === 'FH-4' || b === 'NB+4' || b === 'WD+4') return 'bg-[var(--gc-slate)] text-[var(--gc-text)]';
  if (b === 'W' || b === 'RO' || b.startsWith('RO+')) return 'bg-[var(--gc-live)] text-[var(--gc-text)]';
  if (b === 'WD' || b.startsWith('WD+')) return 'bg-[var(--gc-ochre)] text-[var(--gc-bg)]';
  if (b === 'NB' || b.startsWith('NB+')) return 'bg-[var(--gc-rust)] text-[var(--gc-text)]';
  if (b === '0') return 'bg-[var(--gc-sunken)] text-[var(--gc-text-3)] border border-[var(--gc-border)]';
  return 'bg-[var(--gc-raised)] text-[var(--gc-text)]';
}

function ballRuns(b: string): number {
  if (b === 'W' || b === '0' || b === 'RO') return 0;
  if (b === 'WD' || b === 'NB') return 1;
  if (b.startsWith('WD+') || b.startsWith('NB+')) {
    const extra = parseInt(b.split('+')[1], 10);
    return 1 + (Number.isFinite(extra) ? extra : 0);
  }
  if (b.startsWith('RO+')) {
    const extra = parseInt(b.split('+')[1], 10);
    return Number.isFinite(extra) ? extra : 0;
  }
  if (b.startsWith('FH-')) {
    const extra = parseInt(b.split('-')[1], 10);
    return Number.isFinite(extra) ? extra : 0;
  }
  const n = parseInt(b, 10);
  return Number.isFinite(n) ? n : 0;
}

function isWicketBall(b: string): boolean {
  return b === 'W' || b === 'RO' || b.startsWith('RO+');
}

function formatBallCommentary(
  code: string,
  batter: string,
  bowler: string,
  overText: string,
  lang: CommentaryLang,
  dismissedName?: string,
): string {
  const isRunOut = code === 'RO' || code.startsWith('RO+');
  const isWicket = code === 'W' || isRunOut;
  return generateBallCommentary({
    code,
    batter,
    bowler,
    runs: ballRuns(code),
    isWicket,
    isRunOut,
    dismissedName: dismissedName || batter,
    overText,
  })[lang];
}

function deriveEntriesFromEvents(events: ScoringEvent[], lang: CommentaryLang): BallEntry[] {
  const entries: BallEntry[] = [];
  let inning = 1;
  let totalOvers = 20;
  let maxWickets = 10;
  let lastManBats = false;
  let wickets = 0;
  let legalBalls = 0;
  let batter1 = '';
  let batter2 = '';
  let bowler = '';
  const runsByBatter = new Map<string, number>();

  for (const ev of events) {
    if (ev.type === 'match_init') {
      inning = 1;
      totalOvers = ev.totalOvers || 20;
      maxWickets = ev.maxWickets ?? 10;
      lastManBats = !!ev.lastManBats;
      wickets = 0;
      legalBalls = 0;
      batter1 = '';
      batter2 = '';
      bowler = '';
      runsByBatter.clear();
      continue;
    }
    if (ev.type === 'update_rules') {
      if (typeof ev.totalOvers === 'number' && ev.totalOvers > 0) totalOvers = ev.totalOvers;
      if (typeof ev.maxWickets === 'number' && ev.maxWickets >= 1) maxWickets = ev.maxWickets;
      if (typeof ev.lastManBats === 'boolean') lastManBats = ev.lastManBats;
      continue;
    }
    if (ev.type === 'set_openers') {
      batter1 = ev.striker;
      batter2 = ev.nonStriker;
      bowler = ev.bowler;
      continue;
    }
    if (ev.type === 'select_batter') {
      if (ev.slot === 'nonStriker') batter2 = ev.name;
      else batter1 = ev.name;
      continue;
    }
    if (ev.type === 'select_bowler') {
      bowler = ev.name;
      continue;
    }
    if (ev.type === 'swap_strike') {
      [batter1, batter2] = [batter2, batter1];
      continue;
    }
    if (ev.type === 'ball') {
      const overLabel = Math.floor(legalBalls / 6) + 1;
      const isWide = ev.code === 'WD' || ev.code.startsWith('WD+');
      const isNoBall = ev.code === 'NB' || ev.code.startsWith('NB+') || ev.code.startsWith('NB-');
      const isLegal = !isWide && !isNoBall;

      const batRuns = isWide ? 0 : isNoBall
        ? (ev.code.includes('+') ? parseInt(ev.code.split('+')[1], 10) || 0 : 0)
        : ev.code === 'RO' || ev.code.startsWith('RO+')
          ? (ev.runsCompleted ?? (ev.code.includes('+') ? parseInt(ev.code.split('+')[1], 10) || 0 : 0))
          : ev.code === 'W' ? 0 : ballRuns(ev.code);

      if (batter1) runsByBatter.set(batter1, (runsByBatter.get(batter1) || 0) + batRuns);

      const nextLegal = legalBalls + (isLegal ? 1 : 0);
      const overText = `${Math.floor(nextLegal / 6)}.${nextLegal % 6}`;
      const outBatter = ev.outSlot === 'nonStriker' ? batter2 : batter1;

      entries.push({
        ball: ev.code,
        bowler: bowler || 'Bowler',
        batter1,
        batter1Runs: runsByBatter.get(batter1) || 0,
        batter2,
        batter2Runs: runsByBatter.get(batter2) || 0,
        overLabel,
        inning,
        commentary: formatBallCommentary(ev.code, batter1, bowler, overText, lang, outBatter),
      });

      legalBalls = nextLegal;
      if (isWicketBall(ev.code)) wickets += 1;
      if (batRuns % 2 === 1) [batter1, batter2] = [batter2, batter1];
      if (isLegal && legalBalls % 6 === 0) [batter1, batter2] = [batter2, batter1];

      const effectiveAllOut = lastManBats ? maxWickets + 1 : maxWickets;
      if (inning === 1 && (legalBalls >= totalOvers * 6 || wickets >= effectiveAllOut)) {
        inning = 2;
        legalBalls = 0;
        wickets = 0;
        batter1 = '';
        batter2 = '';
        bowler = '';
        runsByBatter.clear();
      }
    }
  }
  return entries;
}

export default function ScoreHistory({
  matchId,
  score: externalScore,
  lang = 'en',
}: {
  matchId: string;
  score?: MatchScore | null;
  lang?: CommentaryLang;
}) {
  if (externalScore !== undefined) {
    return <ScoreHistoryInner matchId={matchId} score={externalScore} lang={lang} />;
  }
  return <ScoreHistoryStandalone matchId={matchId} lang={lang} />;
}

function ScoreHistoryStandalone({ matchId, lang }: { matchId: string; lang: CommentaryLang }) {
  const score = useLiveScore(matchId, { syncToVideo: false });
  return <ScoreHistoryInner matchId={matchId} score={score} lang={lang} />;
}

function ScoreHistoryInner({
  matchId,
  score,
  lang,
}: {
  matchId: string;
  score: MatchScore | null;
  lang: CommentaryLang;
}) {
  const socketRef = useScoreSocket(matchId);
  const [dbHistory, setDbHistory] = useState<BallEntry[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Always accept authoritative score:history updates from server (supports initial load, Undo, and Reset!)
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;
    const onHistory = (entries: BallEntry[]) => {
      if (!Array.isArray(entries)) return;
      setDbHistory(entries);
    };
    const onReset = () => setDbHistory([]);
    socket.on('score:history', onHistory);
    socket.on('score:reset', onReset);
    if (socket.connected) socket.emit('join:match', matchId);
    return () => {
      socket.off('score:history', onHistory);
      socket.off('score:reset', onReset);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, socketRef.current]);

  // Prefer event-sourced ballEvents when present (instant, Undo-exact, bilingual commentary!)
  const eventEntries = useMemo(() => {
    if (Array.isArray(score?.ballEvents) && score.ballEvents.length > 0) {
      return deriveEntriesFromEvents(score.ballEvents, lang);
    }
    return null;
  }, [score?.ballEvents, lang]);

  const history = useMemo(() => {
    if (eventEntries && eventEntries.length > 0) return eventEntries;
    if (dbHistory.length > 0) {
      return dbHistory.map((e) => ({
        ...e,
        commentary: formatBallCommentary(e.ball, e.batter1, e.bowler, `${e.overLabel}`, lang),
      }));
    }
    // Lightweight fallback from score.lastBalls if neither ballEvents nor DB history has arrived yet
    if (score && Array.isArray(score.lastBalls) && score.lastBalls.length > 0) {
      return score.lastBalls.map((b) => ({
        ball: b,
        bowler: score.bowlerName || '',
        batter1: score.batter1Name || '',
        batter1Runs: score.batter1Runs || 0,
        batter2: score.batter2Name || '',
        batter2Runs: score.batter2Runs || 0,
        overLabel: Math.max(1, Math.floor(score.overs) + 1),
        inning: score.inning || 1,
        commentary: formatBallCommentary(b, score.batter1Name || '', score.bowlerName || '', `${score.overs}`, lang),
      }));
    }
    return [];
  }, [eventEntries, dbHistory, score, lang]);

  if (history.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-3 border-t border-[var(--gc-border)] text-center">
        <Icon name="clock" size={20} className="text-[var(--gc-text-3)]" />
        <p className="text-[var(--gc-text-3)] text-[13px]">Waiting for the first ball to be bowled</p>
      </div>
    );
  }

  // Group by inning + overLabel (newest over first so fans see latest action without scrolling!)
  const groupMap = new Map<string, OverGroup>();
  for (const e of history) {
    const key = `${e.inning}-${e.overLabel}`;
    if (!groupMap.has(key)) {
      groupMap.set(key, { overLabel: e.overLabel, inning: e.inning, bowler: e.bowler, balls: [], runs: 0, wickets: 0 });
    }
    const g = groupMap.get(key)!;
    g.balls.push(e);
    g.runs += ballRuns(e.ball);
    if (isWicketBall(e.ball)) g.wickets += 1;
    if (e.bowler) g.bowler = e.bowler;
  }

  const groups = [...groupMap.values()].reverse();
  const inning2Groups = groups.filter((g) => g.inning === 2);
  const inning1Groups = groups.filter((g) => g.inning === 1);

  function renderGroups(list: OverGroup[]) {
    return list.map((og) => {
      const last = og.balls[og.balls.length - 1];
      return (
        <div key={`${og.inning}-${og.overLabel}`} className="py-3.5">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[var(--gc-text-3)] text-[10.5px] font-semibold uppercase tracking-widest">
                Over {og.overLabel}
              </span>
              <span className="text-[var(--gc-text-3)]">·</span>
              <span className="text-[var(--gc-text-2)] font-semibold">{og.bowler || '—'}</span>
            </div>
            <div className="flex items-center gap-2 tabular-nums">
              {og.wickets > 0 && <span className="text-[var(--gc-live-ink)] text-xs font-bold">{og.wickets}W</span>}
              <span className="text-[var(--gc-text)] text-xs font-bold">{og.runs} runs</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap mb-2.5">
            {og.balls.map((b, i) => (
              <span
                key={i}
                title={b.commentary}
                className={`min-w-8 h-8 px-1.5 rounded-full text-[11px] font-black flex items-center justify-center tabular-nums ${ballColor(b.ball)}`}
              >
                {ballChipText(b.ball)}
              </span>
            ))}
          </div>

          {last.commentary && (
            <p className="text-[12.5px] text-[var(--gc-text-2)] leading-snug mb-1.5">
              {last.commentary}
            </p>
          )}

          <div className="flex items-center gap-3 text-[11.5px] text-[var(--gc-text-3)]">
            {last.batter1 && (
              <span>
                <span className="text-[var(--gc-text-2)] font-semibold">{last.batter1}</span>
                <span className="ml-1 tabular-nums">{last.batter1Runs}</span>
              </span>
            )}
            {last.batter1 && last.batter2 && <span>·</span>}
            {last.batter2 && (
              <span>
                <span className="text-[var(--gc-text-2)] font-semibold">{last.batter2}</span>
                <span className="ml-1 tabular-nums">{last.batter2Runs}</span>
              </span>
            )}
          </div>
        </div>
      );
    });
  }

  return (
    <div className="w-full border-t border-[var(--gc-border)]">
      <span className="sr-only">Ball by ball, {history.length} balls</span>

      {inning2Groups.length > 0 && (
        <>
          <div className="flex items-center justify-between py-2 bg-[var(--gc-slate-tint)] border-b border-[var(--gc-border)] px-2.5 rounded-[6px] mt-2">
            <span className="text-[var(--gc-slate-ink)] text-[11px] font-bold uppercase tracking-widest">2nd Innings</span>
            <span className="text-[11px] text-[var(--gc-text-3)] tabular-nums">{inning2Groups.length} overs</span>
          </div>
          <div className="flex flex-col divide-y divide-[var(--gc-border)]/50">
            {renderGroups(inning2Groups)}
          </div>
        </>
      )}

      {inning1Groups.length > 0 && (
        <>
          <div className="flex items-center justify-between py-2 bg-[var(--gc-green-tint)] border-y border-[var(--gc-border)] px-2.5 rounded-[6px] mt-2">
            <span className="text-[var(--gc-green-ink)] text-[11px] font-bold uppercase tracking-widest">1st Innings</span>
            <span className="text-[11px] text-[var(--gc-text-3)] tabular-nums">{inning1Groups.length} overs</span>
          </div>
          <div className="flex flex-col divide-y divide-[var(--gc-border)]/50">
            {renderGroups(inning1Groups)}
          </div>
        </>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
