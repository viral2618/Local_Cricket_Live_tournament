'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import ScoreOverlay from '@/components/ScoreOverlay';
import DrsFloatingPreview from '@/components/DrsFloatingPreview';
import LiveChat from '@/components/LiveChat';
import { BallChip } from '@/components/Ui';
import { Icon } from '@/components/Icon';
import type { MatchScore } from '@/lib/scoring';
import type { ChatMessage } from '@/hooks/useChatMessages';
import type { DrsDecision, DrsReviewPublic } from '@/components/DrsOverlay';
import {
  clearTimeline,
  pushTimelineEvent,
  resolveSyncedScoreAt,
  setYtCurrentTime,
} from '@/lib/ytSync';

const SIM_MATCH_ID = 'gc-sim-sandbox';
const DISPLAY = 'var(--font-gc-display), "Barlow Condensed", "Arial Narrow", sans-serif';

interface SimBall {
  code: string;
  label: string;
  inning: 1 | 2;
  overLabel: number;
  ytSeconds: number;
  runsAdded: number;
  isLegal: boolean;
  isWicket: boolean;
  score: MatchScore;
}

function makeInitialScore(totalOvers: number): MatchScore {
  return {
    battingTeam: 'Gully Kings',
    bowlingTeam: 'Turf Blazers',
    inning: 1,
    matchType: 'T20',
    runs: 0,
    wickets: 0,
    overs: 0,
    totalOvers,
    maxWickets: 10,
    target: null,
    batter1Name: 'Aarav',
    batter1Runs: 0,
    batter1Balls: 0,
    batter1Fours: 0,
    batter1Sixes: 0,
    batter2Name: 'Rohan',
    batter2Runs: 0,
    batter2Balls: 0,
    batter2Fours: 0,
    batter2Sixes: 0,
    bowlerName: 'Vikram',
    bowlerOvers: 0,
    bowlerRuns: 0,
    bowlerWickets: 0,
    lastBalls: [],
    crr: 0,
    rrr: 0,
    partnership: 0,
    partnershipBalls: 0,
    last5OversRuns: 0,
    lastWicket: '',
    tossInfo: 'Gully Kings won toss & bat first',
    isInningOver: false,
    matchOver: false,
    seq: 0,
  };
}

function ballsToOvers(balls: number): number {
  const whole = Math.floor(balls / 6);
  const rem = balls % 6;
  return Number(`${whole}.${rem}`);
}

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

const SCRIPT_POOL = ['0', '1', '1', '2', '4', '4', '6', 'W', 'WD', 'NB', '1', '0', '6', '2'];
const BATTERS = ['Aarav', 'Rohan', 'Kabir', 'Dev', 'Zain', 'Kunal', 'Manav', 'Om'];
const BOWLERS = ['Vikram', 'Samir', 'Arjun', 'Neeraj'];

export default function MatchSimulator() {
  const [totalOvers, setTotalOvers] = useState<number>(2);
  const [liveScore, setLiveScore] = useState<MatchScore>(() => makeInitialScore(2));
  const [balls, setBalls] = useState<SimBall[]>([]);
  const [clockSec, setClockSec] = useState<number>(12);
  const [viewerLagSec, setViewerLagSec] = useState<number>(0);
  const [autoPlay, setAutoPlay] = useState<boolean>(false);
  const [adBreak, setAdBreak] = useState<boolean>(false);
  const [drsReview, setDrsReview] = useState<DrsReviewPublic | null>(null);
  const [reviewsLeft, setReviewsLeft] = useState({ home: 2, away: 2 });
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      id: 'sim-1',
      username: 'TurfFan',
      message: 'Welcome to Match Simulator — test scoring, late-joiner sync & DRS safely!',
      created_at: new Date().toISOString(),
    },
  ]);
  const [nextBatterIdx, setNextBatterIdx] = useState(2);
  const legalBallsRef = useRef(0);
  const bowlerBallsRef = useRef(0);

  useEffect(() => {
    clearTimeline(SIM_MATCH_ID);
    return () => {
      clearTimeline(SIM_MATCH_ID);
    };
  }, []);

  const resetMatch = useCallback((overs = totalOvers) => {
    setAutoPlay(false);
    setAdBreak(false);
    setDrsReview(null);
    setReviewsLeft({ home: 2, away: 2 });
    legalBallsRef.current = 0;
    bowlerBallsRef.current = 0;
    setNextBatterIdx(2);
    setClockSec(12);
    setViewerLagSec(0);
    setBalls([]);
    clearTimeline(SIM_MATCH_ID);
    const fresh = makeInitialScore(overs);
    setLiveScore(fresh);
    setChatMessages([
      {
        id: `sim-reset-${Date.now()}`,
        username: 'Simulator',
        message: `New ${overs}-over simulation ready. Tap any ball or hit Auto-Play!`,
        created_at: new Date().toISOString(),
      },
    ]);
  }, [totalOvers]);

  const applyBall = useCallback(
    (code: string) => {
      if (liveScore.matchOver) return;
      const upper = code.trim().toUpperCase();
      const nextClock = clockSec + 8;

      if (liveScore.isInningOver && liveScore.inning === 1) {
        // Start 2nd innings cleanly
        legalBallsRef.current = 0;
        bowlerBallsRef.current = 0;
        const target = liveScore.runs + 1;
        const inn2: MatchScore = {
          ...makeInitialScore(totalOvers),
          battingTeam: 'Turf Blazers',
          bowlingTeam: 'Gully Kings',
          inning: 2,
          target,
          batter1Name: 'Kunal',
          batter2Name: 'Dev',
          bowlerName: 'Arjun',
          tossInfo: `Target ${target} in ${totalOvers} ov`,
          seq: liveScore.seq + 1,
        };
        setLiveScore(inn2);
        setClockSec(nextClock);
        pushTimelineEvent(SIM_MATCH_ID, { ytSeconds: nextClock, score: inn2, scoredAt: Date.now() });
        setChatMessages((prev) => [
          ...prev.slice(-40),
          {
            id: `c-${Date.now()}`,
            username: 'Umpire',
            message: `2nd Innings started! Turf Blazers need ${target} off ${totalOvers * 6} balls.`,
            created_at: new Date().toISOString(),
          },
        ]);
        return;
      }

      const isWide = upper === 'WD';
      const isNoBall = upper === 'NB';
      const isWicket = upper === 'W';
      const isLegal = !isWide && !isNoBall;
      const runsAdded = isWide || isNoBall ? 1 : isWicket ? 0 : parseInt(upper, 10) || 0;

      const prevLegal = legalBallsRef.current;
      const nextLegal = isLegal ? prevLegal + 1 : prevLegal;
      legalBallsRef.current = nextLegal;

      const prevBowlerBalls = bowlerBallsRef.current;
      const nextBowlerBalls = isLegal ? prevBowlerBalls + 1 : prevBowlerBalls;
      bowlerBallsRef.current = nextBowlerBalls;

      const totalRuns = liveScore.runs + runsAdded;
      const totalWickets = isWicket ? liveScore.wickets + 1 : liveScore.wickets;
      const oversDec = ballsToOvers(nextLegal);
      const maxBalls = totalOvers * 6;
      const ballsLeft = Math.max(0, maxBalls - nextLegal);
      const crr = nextLegal > 0 ? Number(((totalRuns / nextLegal) * 6).toFixed(2)) : 0;
      const rrr =
        liveScore.inning === 2 && liveScore.target !== null && ballsLeft > 0
          ? Number((((Math.max(0, liveScore.target - totalRuns)) / ballsLeft) * 6).toFixed(2))
          : 0;

      const b1Runs = liveScore.batter1Runs + (isLegal && !isWicket ? runsAdded : 0);
      const b1Balls = liveScore.batter1Balls + (isLegal ? 1 : 0);
      const b1Fours = liveScore.batter1Fours + (upper === '4' ? 1 : 0);
      const b1Sixes = liveScore.batter1Sixes + (upper === '6' ? 1 : 0);
      const overComplete = isLegal && nextLegal % 6 === 0;

      const chaseWon = liveScore.inning === 2 && liveScore.target !== null && totalRuns >= liveScore.target;
      const innEnded = totalWickets >= (liveScore.maxWickets ?? 10) || nextLegal >= maxBalls || chaseWon;
      const matchOver = liveScore.inning === 2 && innEnded;

      let nextB1Name = liveScore.batter1Name;
      let nextB1Runs = b1Runs;
      let nextB1Balls = b1Balls;
      let nextB1Fours = b1Fours;
      let nextB1Sixes = b1Sixes;
      let nextB2Name = liveScore.batter2Name;
      let nextB2Runs = liveScore.batter2Runs;
      let nextB2Balls = liveScore.batter2Balls;
      let nextB2Fours = liveScore.batter2Fours;
      let nextB2Sixes = liveScore.batter2Sixes;
      let lastWicket = liveScore.lastWicket;
      let partnership = isWicket ? 0 : liveScore.partnership + runsAdded;
      let partnershipBalls = isWicket ? 0 : liveScore.partnershipBalls + (isLegal ? 1 : 0);

      if (isWicket) {
        lastWicket = `${liveScore.batter1Name} b ${liveScore.bowlerName} (${liveScore.batter1Runs})`;
        nextB1Name = BATTERS[nextBatterIdx % BATTERS.length];
        nextB1Runs = 0;
        nextB1Balls = 0;
        nextB1Fours = 0;
        nextB1Sixes = 0;
        setNextBatterIdx((i) => i + 1);
      } else if (runsAdded % 2 === 1 && !overComplete) {
        // Rotate strike
        [nextB1Name, nextB2Name] = [nextB2Name, nextB1Name];
        [nextB1Runs, nextB2Runs] = [nextB2Runs, nextB1Runs];
        [nextB1Balls, nextB2Balls] = [nextB2Balls, nextB1Balls];
        [nextB1Fours, nextB2Fours] = [nextB2Fours, nextB1Fours];
        [nextB1Sixes, nextB2Sixes] = [nextB2Sixes, nextB1Sixes];
      }

      const prevLastBalls = prevLegal > 0 && prevLegal % 6 === 0 && isLegal ? [] : liveScore.lastBalls;
      const nextBowlerName =
        overComplete && !innEnded
          ? BOWLERS[Math.floor(nextLegal / 6) % BOWLERS.length]
          : liveScore.bowlerName;
      if (overComplete && !innEnded) bowlerBallsRef.current = 0;

      const updated: MatchScore = {
        ...liveScore,
        runs: totalRuns,
        wickets: totalWickets,
        overs: oversDec,
        crr,
        rrr,
        batter1Name: nextB1Name,
        batter1Runs: nextB1Runs,
        batter1Balls: nextB1Balls,
        batter1Fours: nextB1Fours,
        batter1Sixes: nextB1Sixes,
        batter2Name: nextB2Name,
        batter2Runs: nextB2Runs,
        batter2Balls: nextB2Balls,
        batter2Fours: nextB2Fours,
        batter2Sixes: nextB2Sixes,
        bowlerName: nextBowlerName,
        bowlerOvers: ballsToOvers(overComplete && !innEnded ? 0 : nextBowlerBalls),
        bowlerRuns: overComplete && !innEnded ? 0 : liveScore.bowlerRuns + runsAdded,
        bowlerWickets: overComplete && !innEnded ? 0 : liveScore.bowlerWickets + (isWicket ? 1 : 0),
        lastBalls: [...prevLastBalls, upper].slice(-12),
        partnership,
        partnershipBalls,
        lastWicket,
        isInningOver: innEnded && liveScore.inning === 1,
        matchOver,
        seq: liveScore.seq + 1,
      };

      const overLabel = Math.floor(prevLegal / 6) + 1;
      const entry: SimBall = {
        code: upper,
        label: upper === 'W' ? 'Wicket' : upper === '6' ? 'Six' : upper === '4' ? 'Four' : upper,
        inning: liveScore.inning as 1 | 2,
        overLabel,
        ytSeconds: nextClock,
        runsAdded,
        isLegal,
        isWicket,
        score: updated,
      };

      setClockSec(nextClock);
      setLiveScore(updated);
      setBalls((prev) => [...prev, entry]);
      pushTimelineEvent(SIM_MATCH_ID, { ytSeconds: nextClock, score: updated, scoredAt: Date.now() });
      if (matchOver) setAutoPlay(false);

      if (upper === '6' || upper === '4' || isWicket) {
        setChatMessages((prev) => [
          ...prev.slice(-40),
          {
            id: `ev-${Date.now()}`,
            username: upper === '6' ? 'StandCrowd' : isWicket ? 'BowlerClub' : 'Commentary',
            message:
              upper === '6'
                ? `HUGE SIX! ${liveScore.batter1Name} clears the rope!`
                : upper === '4'
                  ? `Cracking boundary FOUR by ${liveScore.batter1Name}!`
                  : `WICKET! ${lastWicket}`,
            created_at: new Date().toISOString(),
          },
        ]);
      }
    },
    [liveScore, clockSec, totalOvers, nextBatterIdx],
  );

  // Auto-play driver
  useEffect(() => {
    if (!autoPlay || liveScore.matchOver || drsReview?.phase === 'reviewing') return;
    const t = window.setInterval(() => {
      const pick = SCRIPT_POOL[Math.floor(Math.random() * SCRIPT_POOL.length)];
      applyBall(pick);
    }, 1500);
    return () => window.clearInterval(t);
  }, [autoPlay, liveScore.matchOver, drsReview?.phase, applyBall]);

  // Late-joiner playhead simulation
  const viewerPlayhead = Math.max(0, clockSec - viewerLagSec);
  useEffect(() => {
    setYtCurrentTime(SIM_MATCH_ID, viewerPlayhead, 'yt');
  }, [viewerPlayhead]);

  const delayedViewerScore = useMemo<MatchScore>(() => {
    const resolved = resolveSyncedScoreAt(SIM_MATCH_ID, viewerPlayhead);
    if (resolved) return resolved as MatchScore;
    return makeInitialScore(totalOvers);
  }, [viewerPlayhead, totalOvers, liveScore.seq]);

  const startSimulatedDrs = () => {
    setAutoPlay(false);
    const clipAnchor = balls.length > 0 ? balls[balls.length - 1].ytSeconds : clockSec;
    const review: DrsReviewPublic = {
      id: `sim-drs-${Date.now()}`,
      matchId: SIM_MATCH_ID,
      type: 'run_out',
      reviewingSide: 'bowling',
      reviewingTeamSlot: 'away',
      reviewingTeamName: liveScore.bowlingTeam || 'Turf Blazers',
      note: 'Direct hit at striker end — checking slow-mo freeze frame',
      ytSeconds: clipAnchor,
      ytVideoId: null,
      clipStartSec: Math.max(0, clipAnchor - 5),
      clipEndSec: Math.max(5, clipAnchor + 5),
      incidentLabel: 'SIM REVIEW CLIP',
      startedAt: Date.now(),
      phase: 'reviewing',
      votes: { out: 14, notOut: 9 },
    };
    setDrsReview(review);
  };

  const resolveDrs = (decision: DrsDecision) => {
    if (!drsReview) return;
    const retained = decision === 'out' || decision === 'umpires_call';
    if (!retained) {
      setReviewsLeft((prev) => ({
        ...prev,
        [drsReview.reviewingTeamSlot]: Math.max(0, prev[drsReview.reviewingTeamSlot] - 1),
      }));
    }
    setDrsReview({
      ...drsReview,
      phase: 'decided',
      decision,
      outcome: retained ? 'retained' : 'lost',
      decidedAt: Date.now(),
    });
    setTimeout(() => setDrsReview(null), 3200);
  };

  const breakLabel = adBreak
    ? 'Ad Break'
    : liveScore.matchOver
      ? 'Match Final'
      : liveScore.isInningOver
        ? 'Innings Break'
        : null;

  const isDelayedSpoiled =
    viewerLagSec > 0 &&
    (delayedViewerScore.runs > liveScore.runs || delayedViewerScore.seq > liveScore.seq);

  return (
    <div
      className="min-h-[100dvh] w-full pb-[max(6rem,calc(5.5rem+env(safe-area-inset-bottom,0px)))] lg:pb-10"
      style={{ background: 'var(--gc-bg)', color: 'var(--gc-text)' }}
    >
      <div className="mx-auto max-w-[1220px] px-4 sm:px-6 pt-4 sm:pt-6 flex flex-col gap-5">
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--gc-border)]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/45 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[var(--gc-ochre-ink)]">
                Sandbox · Zero DB Writes
              </span>
              <span className="text-xs text-[var(--gc-text-3)] tabular-nums">
                Clock {fmtSec(clockSec)}
              </span>
            </div>
            <h1
              className="mt-1 font-bold leading-tight text-[var(--gc-text)]"
              style={{ fontFamily: DISPLAY, fontSize: 'clamp(26px, 4vw, 36px)' }}
            >
              Live Match Simulator
            </h1>
            <p className="text-[13px] text-[var(--gc-text-2)]">
              Test ball-by-ball replay jumps, late-joiner sync, DRS previews, overlays &amp; break-time chat safely before going live.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <select
              value={totalOvers}
              onChange={(e) => {
                const ov = Number(e.target.value);
                setTotalOvers(ov);
                resetMatch(ov);
              }}
              className="min-h-[40px] px-3 rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] text-xs font-semibold text-[var(--gc-text)]"
            >
              <option value={2}>2 Overs Sprint</option>
              <option value={5}>5 Overs Match</option>
              <option value={10}>10 Overs Match</option>
            </select>
            <Link
              href="/home"
              className="min-h-[40px] px-3.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)] text-xs font-semibold text-[var(--gc-text-2)] inline-flex items-center gap-1.5"
            >
              <Icon name="arrowL" size={14} />
              Home
            </Link>
          </div>
        </header>

        {/* Main Grid */}
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.95fr)] items-start">
          {/* Left: Simulated Broadcast Stage + Controls + Replay Timeline */}
          <div className="flex flex-col gap-5 min-w-0">
            {/* Simulated 16:9 Stage using REAL ScoreOverlay */}
            <div className="relative w-full aspect-video rounded-2xl overflow-hidden border border-[var(--gc-border-strong)] bg-gradient-to-br from-[#0b1320] via-[#10201c] to-[#090d1a]">
              <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/60">
                  {adBreak ? 'SPONSOR AD BREAK' : `VIEWER PLAYHEAD · ${fmtSec(viewerPlayhead)}`}
                </span>
                <p
                  className="mt-1 font-bold text-white tabular-nums leading-none"
                  style={{ fontFamily: DISPLAY, fontSize: 'clamp(44px, 9vw, 82px)' }}
                >
                  {delayedViewerScore.runs}/{delayedViewerScore.wickets}
                </p>
                <p className="mt-1.5 text-xs sm:text-sm font-semibold text-white/80 tabular-nums">
                  {delayedViewerScore.battingTeam} · {delayedViewerScore.overs}/{delayedViewerScore.totalOvers} ov
                  {delayedViewerScore.target ? ` · Target ${delayedViewerScore.target}` : ''}
                </p>
                {viewerLagSec > 0 && (
                  <span className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#f3c53a]/20 border border-[#f3c53a]/50 text-[11px] font-bold text-[#f3c53a] tabular-nums">
                    Simulating {viewerLagSec}s late viewer
                  </span>
                )}
              </div>

              <ScoreOverlay
                matchId={SIM_MATCH_ID}
                teamA="Gully Kings"
                teamB="Turf Blazers"
                score={delayedViewerScore}
              />

              {drsReview?.phase === 'decided' && drsReview.decision && (
                <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/65 p-4">
                  <div className="rounded-2xl border border-[#f3c53a]/60 bg-[#0b1020]/95 px-6 py-4 text-center">
                    <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#f3c53a]">
                      Third Umpire Decision
                    </p>
                    <p
                      className="text-3xl font-bold uppercase mt-1"
                      style={{
                        fontFamily: DISPLAY,
                        color:
                          drsReview.decision === 'out'
                            ? '#ff6b57'
                            : drsReview.decision === 'not_out'
                              ? '#5fc48a'
                              : '#f3c53a',
                      }}
                    >
                      {drsReview.decision.replace('_', ' ')}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Scoring Controls */}
            <section className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-[14px] font-bold text-[var(--gc-text)]">
                  Simulate Next Ball
                </h2>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setAutoPlay((v) => !v)}
                    disabled={liveScore.matchOver}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-40 ${
                      autoPlay
                        ? 'bg-[var(--gc-live)] text-white'
                        : 'bg-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                    }`}
                  >
                    {autoPlay ? 'Pause Auto-Play' : 'Auto-Play Match'}
                  </button>
                  <button
                    type="button"
                    onClick={() => resetMatch(totalOvers)}
                    className="min-h-[34px] px-3 rounded-lg border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] text-xs font-semibold text-[var(--gc-text)] cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              </div>

              {liveScore.isInningOver && liveScore.inning === 1 ? (
                <button
                  type="button"
                  onClick={() => applyBall('0')}
                  className="w-full min-h-[44px] rounded-xl bg-[var(--gc-ochre)] text-[#111524] font-bold text-sm cursor-pointer hover:brightness-105"
                >
                  Start 2nd Innings (Target {liveScore.runs + 1})
                </button>
              ) : (
                <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                  {['0', '1', '2', '4', '6', 'W', 'WD', 'NB'].map((code) => (
                    <button
                      key={code}
                      type="button"
                      disabled={liveScore.matchOver}
                      onClick={() => applyBall(code)}
                      className={`min-h-[44px] rounded-xl border text-sm font-bold cursor-pointer disabled:opacity-40 transition-transform active:scale-95 ${
                        code === 'W'
                          ? 'bg-[var(--gc-live-tint)] border-[var(--gc-live)]/50 text-[var(--gc-live-ink)]'
                          : code === '6'
                            ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)]/50 text-[var(--gc-ochre-ink)]'
                            : code === '4'
                              ? 'bg-[var(--gc-green-tint)] border-[var(--gc-green)]/50 text-[var(--gc-green-ink)]'
                              : 'bg-[var(--gc-raised)] border-[var(--gc-border)] text-[var(--gc-text)]'
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-[var(--gc-border)]">
                <button
                  type="button"
                  onClick={startSimulatedDrs}
                  className="min-h-[36px] px-3 rounded-lg bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/45 text-xs font-bold text-[var(--gc-ochre-ink)] cursor-pointer"
                >
                  Trigger DRS Review
                </button>
                <button
                  type="button"
                  onClick={() => setAdBreak((v) => !v)}
                  className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                    adBreak
                      ? 'bg-[var(--gc-live)] border-[var(--gc-live)] text-white'
                      : 'bg-[var(--gc-raised)] border-[var(--gc-border)] text-[var(--gc-text-2)]'
                  }`}
                >
                  {adBreak ? 'End Ad Break' : 'Simulate Ad Break'}
                </button>
              </div>
            </section>

            {/* Late-Joiner Sync Checker */}
            <section className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h2 className="text-[14px] font-bold text-[var(--gc-text)]">
                    Late-Joiner Sync Check
                  </h2>
                  <p className="text-[12px] text-[var(--gc-text-3)]">
                    Drag behind live edge to verify delayed viewers never see future spoiler scores.
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-md text-[11px] font-bold tabular-nums bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] border border-[var(--gc-green)]/35">
                  {isDelayedSpoiled ? 'Spoiler Leak Detected' : 'Zero Spoiler Verified'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={64}
                step={4}
                value={viewerLagSec}
                onChange={(e) => setViewerLagSec(Number(e.target.value))}
                className="w-full accent-[var(--gc-ochre)]"
                aria-label="Viewer lag seconds"
              />
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] p-3">
                  <p className="text-[var(--gc-text-3)] font-semibold">Scorer Live ({fmtSec(clockSec)})</p>
                  <p className="mt-1 text-lg font-bold text-[var(--gc-text)] tabular-nums">
                    {liveScore.runs}/{liveScore.wickets} ({liveScore.overs})
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--gc-ochre)]/40 bg-[var(--gc-ochre-tint)] p-3">
                  <p className="text-[var(--gc-ochre-ink)] font-semibold">
                    Viewer (-{viewerLagSec}s · {fmtSec(viewerPlayhead)})
                  </p>
                  <p className="mt-1 text-lg font-bold text-[var(--gc-text)] tabular-nums">
                    {delayedViewerScore.runs}/{delayedViewerScore.wickets} ({delayedViewerScore.overs})
                  </p>
                </div>
              </div>
            </section>

            {/* Replay-Jump Timeline */}
            <section className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-[14px] font-bold text-[var(--gc-text)]">
                  Ball-by-Ball Replay Jump ({balls.length})
                </h2>
                {viewerLagSec > 0 && (
                  <button
                    type="button"
                    onClick={() => setViewerLagSec(0)}
                    className="min-h-[28px] px-2.5 rounded-lg bg-[var(--gc-live)] text-white text-[11px] font-bold cursor-pointer"
                  >
                    Snap to Live
                  </button>
                )}
              </div>
              {balls.length === 0 ? (
                <p className="text-xs text-[var(--gc-text-3)]">
                  Bowl a few balls above — tap any ball chip to jump the viewer playhead directly to it.
                </p>
              ) : (
                <div className="flex items-center gap-2 flex-wrap">
                  {balls.map((b, idx) => (
                    <button
                      key={`${idx}-${b.ytSeconds}`}
                      type="button"
                      onClick={() => setViewerLagSec(Math.max(0, clockSec - b.ytSeconds))}
                      className="flex flex-col items-center gap-0.5 cursor-pointer group"
                      title={`Jump to ${fmtSec(b.ytSeconds)}`}
                    >
                      <BallChip code={b.code} size="sm" />
                      <span className="text-[9.5px] font-mono text-[var(--gc-text-3)] group-hover:text-[var(--gc-ochre-ink)] tabular-nums">
                        {fmtSec(b.ytSeconds)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right: Live Chat with Break-Time Fan Pulse */}
          <div className="rounded-2xl border border-[var(--gc-border)] overflow-hidden h-[500px] lg:h-[680px] lg:sticky lg:top-6 bg-[var(--gc-surface)]">
            <LiveChat
              messages={chatMessages}
              connected
              onSend={(msg, username) =>
                setChatMessages((prev) => [
                  ...prev.slice(-60),
                  { id: `u-${Date.now()}-${Math.random()}`, username, message: msg, created_at: new Date().toISOString() },
                ])
              }
              breakLabel={breakLabel}
              teamA="Gully Kings"
              teamB="Turf Blazers"
            />
          </div>
        </div>
      </div>

      {/* Real Floating DRS Review Preview */}
      {drsReview?.phase === 'reviewing' && (
        <DrsFloatingPreview
          review={drsReview}
          reviewsLeft={reviewsLeft}
          mode="scorer"
          hasRightRail={false}
          onDecision={resolveDrs}
          onCancel={() => setDrsReview(null)}
        />
      )}
    </div>
  );
}
