'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveScore, useScoreSocket, type MatchScore } from '@/hooks/useLiveScore';
import { hasTimeline, isYtSyncActive } from '@/lib/ytSync';
import { Icon } from '@/components/Icon';
import { BallChip } from '@/components/Ui';

interface BallEntry {
  ball: string;
  bowler: string;
  batter1: string;
  batter1Runs: number;
  batter2: string;
  batter2Runs: number;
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

function ballRuns(b: string): number {
  const u = (b || '').trim().toUpperCase();
  if (u === 'W' || u === 'OUT' || u === '0' || u === '•') return 0;
  if (u === 'WD' || u === 'NB') return 1;
  const plusMatch = u.match(/^(?:WD|NB)\+(\d+)$/);
  if (plusMatch) return 1 + parseInt(plusMatch[1], 10);
  const byeMatch = u.match(/^(\d+)(?:LB|B)$/) || u.match(/^(?:LB|B)(\d+)$/);
  if (byeMatch) return parseInt(byeMatch[1], 10);
  const n = parseInt(u, 10);
  return Number.isNaN(n) ? 0 : n;
}

interface Props {
  matchId: string;
  syncToVideo?: boolean;
  /** Optional score passed from parent to skip opening a duplicate live-score hook */
  score?: MatchScore | null;
}

function ScoreHistoryInner({ matchId, syncToVideo = true, score: externalScore }: Props) {
  if (externalScore !== undefined) {
    return (
      <ScoreHistoryContent
        matchId={matchId}
        syncToVideo={syncToVideo}
        score={externalScore}
      />
    );
  }
  return <ScoreHistoryLive matchId={matchId} syncToVideo={syncToVideo} />;
}

function ScoreHistoryLive({ matchId, syncToVideo }: { matchId: string; syncToVideo: boolean }) {
  const score = useLiveScore(matchId, { syncToVideo });
  return <ScoreHistoryContent matchId={matchId} syncToVideo={syncToVideo} score={score} />;
}

function ScoreHistoryContent({
  matchId,
  syncToVideo,
  score,
}: {
  matchId: string;
  syncToVideo: boolean;
  score: MatchScore | null;
}) {
  const socketRef = useScoreSocket(matchId);
  const prevBallsRef = useRef<string[]>([]);
  const prevBallsKeyRef = useRef('');
  const prevInning = useRef(1);
  const prevOvers = useRef(0);
  const currentOverLabel = useRef(1);
  const seededRef = useRef(false);
  const [history, setHistory] = useState<BallEntry[]>([]);

  useEffect(() => {
    if (seededRef.current) return;
    const socket = socketRef.current;
    if (!socket) return;

    const onHistory = (entries: BallEntry[]) => {
      if (seededRef.current || !Array.isArray(entries) || entries.length === 0) return;
      // Avoid spoiling future balls only when an active YT timeline is already synced ahead
      if (syncToVideo && isYtSyncActive(matchId) && hasTimeline(matchId) && prevBallsKeyRef.current !== '') return;
      seededRef.current = true;
      setHistory(entries);
      const last = entries[entries.length - 1];
      prevInning.current = last.inning;
      currentOverLabel.current = last.overLabel;
    };

    socket.on('score:history', onHistory);
    if (socket.connected) socket.emit('join:match', matchId);
    return () => {
      socket.off('score:history', onHistory);
    };
  }, [matchId, syncToVideo, socketRef]);

  useEffect(() => {
    if (!score) return;

    const isReset = score.inning === 1 && score.runs === 0 && score.wickets === 0 && score.overs === 0;
    if (isReset) {
      if (prevBallsKeyRef.current !== '') {
        setHistory([]);
        prevBallsRef.current = [];
        prevBallsKeyRef.current = '';
        prevInning.current = 1;
        prevOvers.current = 0;
        currentOverLabel.current = 1;
      }
      return;
    }

    const curr = score.lastBalls || [];
    const currKey = curr.join('|');
    const oversChanged = score.overs !== prevOvers.current;

    if (currKey === prevBallsKeyRef.current && score.inning === prevInning.current && !oversChanged) {
      return;
    }

    if (score.inning !== prevInning.current) {
      prevInning.current = score.inning;
      prevBallsRef.current = curr;
      prevBallsKeyRef.current = currKey;
      prevOvers.current = 0;
      currentOverLabel.current = 1;
      return;
    }

    const prev = prevBallsRef.current;
    let newBall: string | null = null;
    if (curr.length > prev.length || (curr.length === prev.length && curr.length > 0 && currKey !== prevBallsKeyRef.current)) {
      newBall = curr[curr.length - 1];
    }

    if (newBall !== null) {
      const entry: BallEntry = {
        ball: newBall,
        bowler: score.bowlerName,
        batter1: score.batter1Name,
        batter1Runs: score.batter1Runs,
        batter2: score.batter2Name,
        batter2Runs: score.batter2Runs,
        overLabel: currentOverLabel.current,
        inning: score.inning,
      };
      setHistory((h) => [...h, entry]);
    }

    const prevO = prevOvers.current;
    const currO = score.overs;
    if (oversChanged && (Math.floor(currO) > Math.floor(prevO) || (currO % 1 === 0 && currO > 0 && currO > prevO))) {
      currentOverLabel.current = Math.floor(currO) + 1;
    }

    prevOvers.current = score.overs;
    prevBallsRef.current = curr;
    prevBallsKeyRef.current = currKey;
  }, [score]);

  const { inning1Groups, inning2Groups } = useMemo(() => {
    const groupMap = new Map<string, OverGroup>();
    for (const e of history) {
      const key = `${e.inning}-${e.overLabel}`;
      let g = groupMap.get(key);
      if (!g) {
        g = { overLabel: e.overLabel, inning: e.inning, bowler: e.bowler, balls: [], runs: 0, wickets: 0 };
        groupMap.set(key, g);
      }
      g.balls.push(e);
      g.runs += ballRuns(e.ball);
      const upper = (e.ball || '').trim().toUpperCase();
      if (upper === 'W' || upper === 'OUT') g.wickets++;
      g.bowler = e.bowler;
    }
    // Newest overs at the top so live viewers immediately see the current over
    const groups = [...groupMap.values()].reverse();
    return {
      inning1Groups: groups.filter((g) => g.inning === 1),
      inning2Groups: groups.filter((g) => g.inning === 2),
    };
  }, [history]);

  if (history.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-10 gap-2.5 text-center">
        <Icon name="clock" size={20} className="text-[var(--gc-text-3)]" />
        <p className="text-[var(--gc-text-3)] text-[13.5px]">Waiting for the first ball</p>
      </div>
    );
  }

  function renderOverList(list: OverGroup[]) {
    return (
      <div className="divide-y divide-[var(--gc-border)]">
        {list.map((og) => {
          const last = og.balls[og.balls.length - 1];
          return (
            <div key={`${og.inning}-${og.overLabel}`} className="py-3.5 first:pt-2 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[12px] font-bold text-[var(--gc-text)] tabular-nums shrink-0">
                    Over {og.overLabel}
                  </span>
                  <span aria-hidden="true" className="text-[var(--gc-text-3)]">·</span>
                  <span className="text-[12.5px] font-medium text-[var(--gc-text-2)] truncate">
                    {og.bowler || 'Bowler'}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-[12.5px] tabular-nums">
                  {og.wickets > 0 && (
                    <span className="font-bold text-[var(--gc-live-ink)]">{og.wickets}W</span>
                  )}
                  <span className="font-bold text-[var(--gc-text)]">{og.runs} runs</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {og.balls.map((b, i) => (
                  <BallChip key={`${i}-${b.ball}`} code={b.ball} size="sm" />
                ))}
              </div>

              {(last.batter1 || last.batter2) && (
                <div className="flex items-center gap-2.5 text-[12px] text-[var(--gc-text-3)] flex-wrap">
                  {last.batter1 && (
                    <span className="tabular-nums">
                      <span className="text-[var(--gc-text-2)] font-medium">{last.batter1}</span>{' '}
                      {last.batter1Runs}
                    </span>
                  )}
                  {last.batter1 && last.batter2 && <span aria-hidden="true">·</span>}
                  {last.batter2 && (
                    <span className="tabular-nums">
                      <span className="text-[var(--gc-text-2)] font-medium">{last.batter2}</span>{' '}
                      {last.batter2Runs}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col gap-4">
      <span className="sr-only">Ball by ball, {history.length} balls</span>

      {inning2Groups.length > 0 && (
        <div>
          <p className="text-[11.5px] font-semibold text-[var(--gc-slate-ink)] pb-2 border-b border-[var(--gc-border)]">
            2nd Innings
          </p>
          {renderOverList(inning2Groups)}
        </div>
      )}

      {inning1Groups.length > 0 && (
        <div>
          <p className="text-[11.5px] font-semibold text-[var(--gc-green-ink)] pb-2 border-b border-[var(--gc-border)]">
            1st Innings
          </p>
          {renderOverList(inning1Groups)}
        </div>
      )}
    </div>
  );
}

const ScoreHistory = memo(ScoreHistoryInner);
export default ScoreHistory;
