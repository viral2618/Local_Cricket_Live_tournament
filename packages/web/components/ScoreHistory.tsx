'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveScore, useScoreSocket, type MatchScore } from '@/hooks/useLiveScore';
import {
  getEffectivePlayhead,
  getTimelineEvents,
  hasTimeline,
  isYtSyncActive,
  pushTimelineEvent,
  setTimeline,
  subscribeYtSync,
  type YtSyncEvent,
} from '@/lib/ytSync';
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
  oversSnap?: number;
  ytSeconds?: number | null;
}

interface OverGroup {
  overLabel: number;
  inning: number;
  bowler: string;
  balls: BallEntry[];
  runs: number;
  wickets: number;
  firstYtSec: number | null;
}

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function isKeyBall(code: string): boolean {
  const u = (code || '').trim().toUpperCase();
  return u === '6' || u === '4' || u === 'W' || u === 'OUT';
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

function dispatchJump(matchId: string, seconds: number) {
  if (typeof window === 'undefined') return;
  const target = Math.max(0, Math.floor(seconds) - 4);
  window.dispatchEvent(
    new CustomEvent('gc:player-replay', {
      detail: { matchId, action: 'seek', seconds: target, unified: true },
    }),
  );
  // Bring the player smoothly into view on compact mobile viewports
  if (window.innerWidth < 1024) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function dispatchBackToLive(matchId: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('gc:player-replay', { detail: { matchId, action: 'live' } }),
  );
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
  const alignPrevBallsFromSeedRef = useRef(false);
  const [history, setHistory] = useState<BallEntry[]>([]);
  const [rawDbHistory, setRawDbHistory] = useState<BallEntry[]>([]);
  const [timelineEvents, setTimelineEvents] = useState<YtSyncEvent[]>(() =>
    getTimelineEvents(matchId),
  );
  const [playheadSec, setPlayheadSec] = useState<number | null>(() =>
    syncToVideo ? getEffectivePlayhead(matchId) : null,
  );
  const [syncActive, setSyncActive] = useState<boolean>(() =>
    syncToVideo && isYtSyncActive(matchId) && hasTimeline(matchId),
  );
  const [replayingSec, setReplayingSec] = useState<number | null>(null);

  // Stay subscribed to the shared ytSync timeline & playhead so every ball appears
  // in sync with the video frame and gets an exact replay timestamp
  useEffect(() => {
    const syncNow = () => {
      const latest = getTimelineEvents(matchId);
      setTimelineEvents((prev) =>
        prev.length === latest.length &&
        prev[prev.length - 1]?.ytSeconds === latest[latest.length - 1]?.ytSeconds
          ? prev
          : [...latest],
      );
      setSyncActive(syncToVideo && isYtSyncActive(matchId) && hasTimeline(matchId));
      if (syncToVideo) {
        const eff = getEffectivePlayhead(matchId);
        setPlayheadSec((prev) => {
          if (eff === null) return null;
          if (prev !== null && Math.abs(eff - prev) < 0.25) return prev;
          return eff;
        });
      }
    };
    syncNow();
    return subscribeYtSync(matchId, syncNow);
  }, [matchId, syncToVideo]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;

    const onHistory = (entries: BallEntry[]) => {
      if (!Array.isArray(entries) || entries.length === 0) return;
      // Always keep a copy for playhead-filtered rendering during active YT sync
      // so mid-match joiners see past balls without spoiling future deliveries.
      if (syncToVideo && isYtSyncActive(matchId) && hasTimeline(matchId)) {
        setRawDbHistory(entries);
        seededRef.current = true;
        return;
      }
      if (seededRef.current) return;
      seededRef.current = true;
      alignPrevBallsFromSeedRef.current = true;
      setHistory(entries);
      setRawDbHistory(entries);
      const last = entries[entries.length - 1];
      prevInning.current = last.inning;
      currentOverLabel.current = last.overLabel;
    };

    const onTimeline = (payload: { matchId?: string; events?: YtSyncEvent[] }) => {
      if (payload?.matchId && payload.matchId !== matchId) return;
      if (Array.isArray(payload?.events)) {
        setTimeline(matchId, payload.events);
      }
    };

    const onTimelineEvent = (ev: { matchId?: string; ytSeconds?: number; score?: any; scoredAt?: number }) => {
      if (!ev || (ev.matchId && ev.matchId !== matchId)) return;
      if (typeof ev.ytSeconds === 'number' && Number.isFinite(ev.ytSeconds)) {
        pushTimelineEvent(matchId, { ytSeconds: ev.ytSeconds, score: ev.score, scoredAt: ev.scoredAt ?? Date.now() });
      }
    };

    const onResetDone = () => {
      seededRef.current = false;
      alignPrevBallsFromSeedRef.current = false;
      setHistory([]);
      setRawDbHistory([]);
      prevBallsRef.current = [];
      prevBallsKeyRef.current = '';
      prevInning.current = 1;
      prevOvers.current = 0;
      currentOverLabel.current = 1;
      setReplayingSec(null);
    };

    socket.on('score:history', onHistory);
    socket.on('score:timeline', onTimeline);
    socket.on('score:event', onTimelineEvent);
    socket.on('score:reset:done', onResetDone);
    if (socket.connected) socket.emit('join:match', matchId);
    return () => {
      socket.off('score:history', onHistory);
      socket.off('score:timeline', onTimeline);
      socket.off('score:event', onTimelineEvent);
      socket.off('score:reset:done', onResetDone);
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
        setReplayingSec(null);
      }
      return;
    }

    const curr = score.lastBalls || [];
    const currKey = curr.join('|');
    const oversChanged = score.overs !== prevOvers.current;

    // Right after DB score:history seeds on mid-match join, align baseline refs once
    // without appending a duplicate of the already-loaded last ball.
    if (alignPrevBallsFromSeedRef.current) {
      alignPrevBallsFromSeedRef.current = false;
      prevBallsRef.current = curr;
      prevBallsKeyRef.current = currKey;
      prevInning.current = score.inning;
      prevOvers.current = score.overs;
      if (score.overs > 0) {
        currentOverLabel.current =
          score.overs % 1 === 0 ? Math.max(1, Math.floor(score.overs)) : Math.floor(score.overs) + 1;
      }
      return;
    }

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
      const tls = getTimelineEvents(matchId);
      const matchedEv = [...tls]
        .reverse()
        .find((ev) => ev?.score?.inning === score.inning && ev?.score?.overs === score.overs);
      const entry: BallEntry = {
        ball: newBall,
        bowler: score.bowlerName,
        batter1: score.batter1Name,
        batter1Runs: score.batter1Runs,
        batter2: score.batter2Name,
        batter2Runs: score.batter2Runs,
        overLabel: currentOverLabel.current,
        inning: score.inning,
        oversSnap: score.overs,
        ytSeconds: matchedEv?.ytSeconds ?? null,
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
  }, [score, matchId]);

  // Build lookup of inning + over -> timestamped events from ytSync timeline
  const timelineByInningOver = useMemo(() => {
    const map = new Map<string, YtSyncEvent[]>();
    for (const ev of timelineEvents) {
      const inn = ev?.score?.inning ?? 1;
      const ovRaw = Number(ev?.score?.overs ?? 0);
      const overLabel = Number.isFinite(ovRaw)
        ? (ovRaw > 0 && ovRaw % 1 === 0 ? Math.max(1, Math.floor(ovRaw)) : Math.floor(ovRaw) + 1)
        : 1;
      const key = `${inn}-${overLabel}`;
      const bucket = map.get(key);
      if (bucket) bucket.push(ev);
      else map.set(key, [ev]);
    }
    return map;
  }, [timelineEvents]);

  const { inning1Groups, inning2Groups, hasAnyTimestamps, visibleCount } = useMemo(() => {
    const cutoff = syncActive ? playheadSec : null;
    // Choose the authoritative source list: when synced to a YT timeline with raw DB
    // history available, filter rawDbHistory strictly by video playhead so rewinding
    // hides future balls and joining mid-match shows already-bowled balls accurately.
    const sourceEntries =
      syncActive && rawDbHistory.length > 0 ? rawDbHistory : history;

    // Determine latest score snapshot revealed at or before the current video playhead
    let revealedInn: number | null = null;
    let revealedOverLabel: number | null = null;
    let revealedOvers: number | null = null;
    if (syncActive && cutoff !== null) {
      for (let i = timelineEvents.length - 1; i >= 0; i--) {
        const ev = timelineEvents[i];
        if (typeof ev.ytSeconds === 'number' && ev.ytSeconds <= cutoff + 0.25 && ev.score) {
          revealedInn = Number(ev.score.inning ?? 1);
          const ovRaw = Number(ev.score.overs ?? 0);
          revealedOvers = Number.isFinite(ovRaw) ? ovRaw : 0;
          revealedOverLabel =
            revealedOvers > 0 && revealedOvers % 1 === 0
              ? Math.max(1, Math.floor(revealedOvers))
              : Math.floor(revealedOvers) + 1;
          break;
        }
      }
    }

    const groupMap = new Map<string, OverGroup>();
    const perOverIdx = new Map<string, number>();
    let foundTs = false;
    let shown = 0;

    for (const e of sourceEntries) {
      const key = `${e.inning}-${e.overLabel}`;
      const idx = perOverIdx.get(key) ?? 0;
      perOverIdx.set(key, idx + 1);

      let resolvedTs: number | null =
        typeof e.ytSeconds === 'number' && Number.isFinite(e.ytSeconds)
          ? e.ytSeconds
          : null;
      if (resolvedTs === null) {
        const evs = timelineByInningOver.get(key) || [];
        const bySeq = evs[idx];
        if (bySeq && typeof bySeq.ytSeconds === 'number' && Number.isFinite(bySeq.ytSeconds)) {
          resolvedTs = bySeq.ytSeconds;
        }
      }

      // Strictly hide any future delivery beyond the current video playhead
      if (syncActive) {
        if (cutoff === null) continue;
        if (resolvedTs !== null) {
          if (resolvedTs > cutoff + 0.25) continue;
        } else if (revealedInn !== null && revealedOverLabel !== null) {
          if (e.inning > revealedInn) continue;
          if (e.inning === revealedInn && e.overLabel > revealedOverLabel) continue;
          if (
            e.inning === revealedInn &&
            e.overLabel === revealedOverLabel &&
            typeof e.oversSnap === 'number' &&
            revealedOvers !== null &&
            e.oversSnap > revealedOvers + 0.001
          ) {
            continue;
          }
        } else {
          // No revealed event yet at this playhead — avoid spoiling un-timestamped future balls
          continue;
        }
      }

      if (resolvedTs !== null) foundTs = true;
      shown += 1;

      let g = groupMap.get(key);
      if (!g) {
        g = {
          overLabel: e.overLabel,
          inning: e.inning,
          bowler: e.bowler,
          balls: [],
          runs: 0,
          wickets: 0,
          firstYtSec: null,
        };
        groupMap.set(key, g);
      }
      if (resolvedTs !== null && g.firstYtSec === null) g.firstYtSec = resolvedTs;
      g.balls.push(resolvedTs !== null ? { ...e, ytSeconds: resolvedTs } : e);
      g.runs += ballRuns(e.ball);
      const upper = (e.ball || '').trim().toUpperCase();
      if (upper === 'W' || upper === 'OUT') g.wickets++;
      g.bowler = e.bowler;
    }

    const groups = [...groupMap.values()].reverse();
    return {
      inning1Groups: groups.filter((g) => g.inning === 1),
      inning2Groups: groups.filter((g) => g.inning === 2),
      hasAnyTimestamps: foundTs,
      visibleCount: shown,
    };
  }, [history, rawDbHistory, timelineByInningOver, timelineEvents, syncActive, playheadSec]);

  const handleJump = useCallback(
    (sec: number) => {
      setReplayingSec(sec);
      dispatchJump(matchId, sec);
    },
    [matchId],
  );

  const handleBackToLive = useCallback(() => {
    setReplayingSec(null);
    dispatchBackToLive(matchId);
  }, [matchId]);

  if (visibleCount === 0) {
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
          const keyMoments = og.balls.filter(
            (b) => isKeyBall(b.ball) && typeof b.ytSeconds === 'number' && Number.isFinite(b.ytSeconds),
          );
          return (
            <div key={`${og.inning}-${og.overLabel}`} className="py-3.5 first:pt-2 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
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
                  {og.firstYtSec !== null && (
                    <button
                      type="button"
                      onClick={() => handleJump(og.firstYtSec!)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--gc-border)] bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)] text-[11px] font-semibold text-[var(--gc-ochre-ink)] cursor-pointer transition-colors"
                      title={`Jump video to start of Over ${og.overLabel}`}
                    >
                      <Icon name="play" size={10} />
                      <span>{fmtSec(og.firstYtSec)}</span>
                    </button>
                  )}
                  {og.wickets > 0 && (
                    <span className="font-bold text-[var(--gc-live-ink)]">{og.wickets}W</span>
                  )}
                  <span className="font-bold text-[var(--gc-text)]">{og.runs} runs</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {og.balls.map((b, i) => {
                  const canJump = typeof b.ytSeconds === 'number' && Number.isFinite(b.ytSeconds);
                  const isActive = canJump && replayingSec !== null && Math.abs(replayingSec - b.ytSeconds!) <= 1;
                  const isLatest = og === list[0] && i === og.balls.length - 1;
                  const chip = (
                    <span
                      className="gc-over-chip inline-flex"
                      style={{ animationDelay: `${Math.min(i, 7) * 35}ms` }}
                    >
                      <BallChip code={b.ball} size="sm" pop={isLatest} />
                    </span>
                  );
                  if (canJump) {
                    return (
                      <button
                        key={`${i}-${b.ball}`}
                        type="button"
                        onClick={() => handleJump(b.ytSeconds!)}
                        title={`Replay ${b.ball} at ${fmtSec(b.ytSeconds!)}`}
                        aria-label={`Replay ball ${b.ball} at ${fmtSec(b.ytSeconds!)}`}
                        className={`rounded-full cursor-pointer transition-transform active:scale-95 hover:scale-105 ${
                          isActive ? 'ring-2 ring-[var(--gc-ochre)] ring-offset-1 ring-offset-[var(--gc-bg)]' : ''
                        }`}
                      >
                        {chip}
                      </button>
                    );
                  }
                  return <span key={`${i}-${b.ball}`} className="inline-flex">{chip}</span>;
                })}
              </div>

              {keyMoments.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {keyMoments.map((m, idx) => (
                    <button
                      key={`km-${idx}-${m.ytSeconds}`}
                      type="button"
                      onClick={() => handleJump(m.ytSeconds!)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors ${
                        m.ball.toUpperCase() === 'W' || m.ball.toUpperCase() === 'OUT'
                          ? 'bg-[var(--gc-live-tint)] border-[var(--gc-live)]/35 text-[var(--gc-live-ink)] hover:brightness-110'
                          : m.ball === '6'
                            ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)]/40 text-[var(--gc-ochre-ink)] hover:brightness-110'
                            : 'bg-[var(--gc-green-tint)] border-[var(--gc-green)]/35 text-[var(--gc-green-ink)] hover:brightness-110'
                      }`}
                    >
                      <Icon name="play" size={10} />
                      <span>
                        {m.ball.toUpperCase() === 'W' || m.ball.toUpperCase() === 'OUT'
                          ? 'Wicket'
                          : m.ball === '6'
                            ? 'Six'
                            : 'Four'}{' '}
                        · {fmtSec(m.ytSeconds!)}
                      </span>
                    </button>
                  ))}
                </div>
              )}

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
      <span className="sr-only">Ball by ball, {visibleCount} balls</span>

      {replayingSec !== null && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--gc-ochre)]/45 bg-[var(--gc-ochre-tint)] px-3 py-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--gc-ochre-ink)] tabular-nums">
            <Icon name="play" size={12} />
            Jumping to replay · {fmtSec(replayingSec)}
          </span>
          <button
            type="button"
            onClick={handleBackToLive}
            className="min-h-[30px] px-3 rounded-lg bg-[var(--gc-live)] text-white text-[11.5px] font-bold cursor-pointer hover:brightness-110 transition-all"
          >
            Back to live
          </button>
        </div>
      )}

      {hasAnyTimestamps && replayingSec === null && (
        <p className="text-[11.5px] text-[var(--gc-text-3)]">
          Tap any ball or moment chip to jump straight to that replay.
        </p>
      )}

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
