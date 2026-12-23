'use client';

import { memo, useEffect, useRef, useState } from 'react';
import { useLiveScore, type MatchScore } from '@/hooks/useLiveScore';

interface Props {
  matchId: string;
  teamA?: string;
  teamB?: string;
  syncToVideo?: boolean;
  score?: MatchScore | null;
}

type EventType = 'SIX' | 'FOUR' | 'WICKET' | 'WIDE' | 'NOBALL' | 'WIN' | null;

const DISPLAY = 'var(--font-gc-display), "Barlow Condensed", "Arial Narrow", sans-serif';

const DURATIONS: Record<Exclude<EventType, null | 'WIN'>, number> = {
  SIX: 2700,
  FOUR: 2450,
  WICKET: 2750,
  WIDE: 2100,
  NOBALL: 2300,
};

/* Deterministic spark vectors so animations never re-roll during renders */
const SIX_SPARKS = [
  { x: '-54px', y: '-42px', d: '0.18s', s: 4 },
  { x: '-26px', y: '-62px', d: '0.22s', s: 3 },
  { x: '8px', y: '-66px', d: '0.15s', s: 4 },
  { x: '38px', y: '-52px', d: '0.20s', s: 3 },
  { x: '62px', y: '-26px', d: '0.24s', s: 4 },
  { x: '-64px', y: '-14px', d: '0.26s', s: 3 },
  { x: '22px', y: '-34px', d: '0.28s', s: 3 },
  { x: '-14px', y: '-36px', d: '0.19s', s: 3 },
];

const FOUR_SPARKS = [
  { x: '34px', y: '-18px', d: '0.20s', s: 3 },
  { x: '52px', y: '-8px', d: '0.24s', s: 3 },
  { x: '66px', y: '-22px', d: '0.18s', s: 4 },
  { x: '44px', y: '8px', d: '0.28s', s: 3 },
  { x: '26px', y: '-28px', d: '0.22s', s: 3 },
];

function detectBallEvent(code: string | undefined): Exclude<EventType, null | 'WIN'> | null {
  if (!code) return null;
  const upper = code.trim().toUpperCase();
  if (upper === '6') return 'SIX';
  if (upper === '4') return 'FOUR';
  if (upper === 'W' || upper === 'OUT') return 'WICKET';
  if (upper === 'WD' || upper.startsWith('WD+')) return 'WIDE';
  if (upper === 'NB' || upper.startsWith('NB+')) return 'NOBALL';
  return null;
}

/* Realistic wooden cricket stumps + tumbling bails SVG for WICKET */
function ShatteredWicket() {
  return (
    <svg
      viewBox="0 0 96 76"
      className="w-12 h-10 sm:w-16 sm:h-12 shrink-0 overflow-visible"
      aria-hidden="true"
    >
      {/* Shadow base */}
      <ellipse cx="48" cy="68" rx="28" ry="4" fill="rgba(0,0,0,0.42)" />
      {/* Off stump */}
      <g
        style={{
          transformOrigin: '30px 66px',
          animation: 'gc-bc-stump-left 720ms cubic-bezier(.16,.84,.3,1) 80ms forwards',
        }}
      >
        <rect x="27" y="18" width="6" height="48" rx="2.5" fill="#e9d3ab" />
        <rect x="27" y="18" width="2.2" height="48" rx="1" fill="#f8ecd4" opacity="0.65" />
      </g>
      {/* Middle stump */}
      <g
        style={{
          transformOrigin: '48px 66px',
          animation: 'gc-bc-stump-mid 760ms cubic-bezier(.16,.84,.3,1) 40ms forwards',
        }}
      >
        <rect x="45" y="16" width="6" height="50" rx="2.5" fill="#e9d3ab" />
        <rect x="45" y="16" width="2.2" height="50" rx="1" fill="#f8ecd4" opacity="0.65" />
      </g>
      {/* Leg stump */}
      <g
        style={{
          transformOrigin: '66px 66px',
          animation: 'gc-bc-stump-right 720ms cubic-bezier(.16,.84,.3,1) 100ms forwards',
        }}
      >
        <rect x="63" y="18" width="6" height="48" rx="2.5" fill="#e9d3ab" />
        <rect x="63" y="18" width="2.2" height="48" rx="1" fill="#f8ecd4" opacity="0.65" />
      </g>
      {/* Left bail */}
      <rect
        x="29"
        y="13"
        width="17"
        height="4"
        rx="2"
        fill="#f3c53a"
        style={{
          transformOrigin: '37px 15px',
          animation: 'gc-bc-bail-l 860ms cubic-bezier(.2,.78,.32,1) 60ms forwards',
        }}
      />
      {/* Right bail */}
      <rect
        x="50"
        y="13"
        width="17"
        height="4"
        rx="2"
        fill="#f3c53a"
        style={{
          transformOrigin: '58px 15px',
          animation: 'gc-bc-bail-r 880ms cubic-bezier(.2,.78,.32,1) 60ms forwards',
        }}
      />
      {/* Impact red leather ball */}
      <circle
        cx="48"
        cy="34"
        r="5.5"
        fill="#e8452c"
        stroke="#fff3ef"
        strokeWidth="1.2"
        style={{
          transformOrigin: '48px 34px',
          animation: 'gc-bc-ball-dot 620ms ease-out forwards',
        }}
      />
    </svg>
  );
}

/* Broadcast trajectory arc behind SIX / FOUR */
function TrajectoryArc({ variant }: { variant: 'SIX' | 'FOUR' }) {
  const isSix = variant === 'SIX';
  return (
    <svg
      viewBox="0 0 420 140"
      className="absolute inset-x-0 bottom-0 w-full h-[58%] pointer-events-none overflow-visible"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`gc-arc-${variant}`} x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={isSix ? 'rgba(243,197,58,0.1)' : 'rgba(95,196,138,0.12)'} />
          <stop offset="55%" stopColor={isSix ? '#f3c53a' : '#5fc48a'} />
          <stop offset="100%" stopColor={isSix ? '#e0c7ff' : '#d8ffea'} />
        </linearGradient>
      </defs>
      {isSix ? (
        <path
          d="M 18 128 Q 165 -26 404 42"
          fill="none"
          stroke={`url(#gc-arc-${variant})`}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray="420"
          style={{ animation: 'gc-bc-arc-draw 2500ms cubic-bezier(.16,.84,.3,1) forwards' }}
        />
      ) : (
        <path
          d="M 12 126 Q 210 108 408 82"
          fill="none"
          stroke={`url(#gc-arc-${variant})`}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray="420"
          style={{ animation: 'gc-bc-arc-draw 2250ms cubic-bezier(.16,.84,.3,1) forwards' }}
        />
      )}
    </svg>
  );
}

interface StingConfig {
  badge: string;
  headline: string;
  detail: string;
  context: string;
  bg: string;
  accent: string;
  accentSoft: string;
  ink: string;
  subInk: string;
  duration: number;
}

function getStingConfig(
  event: Exclude<EventType, null | 'WIN'>,
  score: MatchScore
): StingConfig {
  const batter = score.batter1Name
    ? `${score.batter1Name} ${score.batter1Runs} (${score.batter1Balls})`
    : score.battingTeam || '';
  const scoreSnap = `${score.runs}/${score.wickets} · ${score.overs} ov`;

  switch (event) {
    case 'SIX':
      return {
        badge: '6',
        headline: 'MAXIMUM',
        detail: '+6 runs over the rope',
        context: batter ? `${batter}  ·  ${scoreSnap}` : scoreSnap,
        bg: 'linear-gradient(112deg, rgba(24,14,48,0.96) 0%, rgba(59,30,104,0.95) 56%, rgba(30,18,56,0.94) 100%)',
        accent: '#f3c53a',
        accentSoft: 'rgba(243,197,58,0.28)',
        ink: '#ffffff',
        subInk: '#e6d8ff',
        duration: DURATIONS.SIX,
      };
    case 'FOUR':
      return {
        badge: '4',
        headline: 'BOUNDARY',
        detail: '+4 runs to the fence',
        context: batter ? `${batter}  ·  ${scoreSnap}` : scoreSnap,
        bg: 'linear-gradient(112deg, rgba(9,32,27,0.96) 0%, rgba(16,84,60,0.95) 56%, rgba(10,36,28,0.94) 100%)',
        accent: '#5fc48a',
        accentSoft: 'rgba(95,196,138,0.28)',
        ink: '#ffffff',
        subInk: '#ccf5de',
        duration: DURATIONS.FOUR,
      };
    case 'WICKET':
      return {
        badge: 'W',
        headline: 'WICKET',
        detail: score.lastWicket || 'Batsman dismissed',
        context: score.bowlerName
          ? `${score.bowlerName} (${score.bowlerWickets}/${score.bowlerRuns})  ·  ${scoreSnap}`
          : scoreSnap,
        bg: 'linear-gradient(112deg, rgba(46,10,12,0.97) 0%, rgba(132,22,22,0.95) 58%, rgba(56,12,14,0.95) 100%)',
        accent: '#ff6b57',
        accentSoft: 'rgba(255,107,87,0.32)',
        ink: '#ffffff',
        subInk: '#ffd6cf',
        duration: DURATIONS.WICKET,
      };
    case 'WIDE':
      return {
        badge: 'WD',
        headline: 'WIDE BALL',
        detail: '+1 extra run · Re-bowl',
        context: scoreSnap,
        bg: 'linear-gradient(112deg, rgba(42,30,8,0.96) 0%, rgba(114,80,14,0.94) 58%, rgba(44,31,8,0.94) 100%)',
        accent: '#f3c53a',
        accentSoft: 'rgba(243,197,58,0.28)',
        ink: '#fffdf5',
        subInk: '#ffe7a1',
        duration: DURATIONS.WIDE,
      };
    case 'NOBALL':
      return {
        badge: 'NB',
        headline: 'NO BALL',
        detail: 'Free hit next · +1 extra',
        context: scoreSnap,
        bg: 'linear-gradient(112deg, rgba(46,20,8,0.97) 0%, rgba(140,52,18,0.94) 58%, rgba(48,22,8,0.94) 100%)',
        accent: '#ff9654',
        accentSoft: 'rgba(255,150,84,0.32)',
        ink: '#fff9f5',
        subInk: '#ffd8bf',
        duration: DURATIONS.NOBALL,
      };
  }
}

/* Realistic lower-third TV broadcast event sting */
function BroadcastEventSting({
  event,
  score,
}: {
  event: Exclude<EventType, null | 'WIN'>;
  score: MatchScore;
}) {
  const cfg = getStingConfig(event, score);
  const dur = `${cfg.duration}ms`;
  const isWicket = event === 'WICKET';
  const isSix = event === 'SIX';
  const isFour = event === 'FOUR';
  const isWide = event === 'WIDE';
  const sparks = isSix ? SIX_SPARKS : isFour ? FOUR_SPARKS : [];

  return (
    <div
      className="gc-bc-anim absolute inset-0 pointer-events-none overflow-hidden"
      style={{
        zIndex: 30,
        animation: isWicket ? 'gc-bc-impact-jolt 420ms ease-out' : undefined,
      }}
    >
      {/* Subtle lower edge atmospheric tint so the graphic sits naturally in the video */}
      <div
        className="absolute inset-x-0 bottom-0 h-[55%]"
        style={{
          background:
            isWicket
              ? 'linear-gradient(to top, rgba(90,10,12,0.62) 0%, rgba(90,10,12,0.16) 52%, transparent 100%)'
              : isSix
                ? 'linear-gradient(to top, rgba(28,12,56,0.58) 0%, rgba(28,12,56,0.14) 52%, transparent 100%)'
                : isFour
                  ? 'linear-gradient(to top, rgba(8,40,28,0.54) 0%, rgba(8,40,28,0.12) 52%, transparent 100%)'
                  : 'linear-gradient(to top, rgba(16,14,10,0.48) 0%, transparent 100%)',
          animation: `gc-bc-vignette ${dur} ease forwards`,
        }}
      />

      {/* Trajectory arc for boundaries */}
      {(isSix || isFour) && <TrajectoryArc variant={isSix ? 'SIX' : 'FOUR'} />}

      {/* Lower-third broadcast plate */}
      <div className="absolute inset-x-0 bottom-[10%] sm:bottom-[12%] flex justify-center px-3 sm:px-6">
        <div
          className="relative w-full max-w-[540px]"
          style={{
            animation: `gc-bc-plate-in ${dur} cubic-bezier(.16,1,.3,1) forwards`,
          }}
        >
          {/* Wide umpire expanding lines */}
          {isWide && (
            <>
              <span
                aria-hidden="true"
                className="hidden sm:block absolute right-full mr-2.5 top-1/2 -translate-y-1/2 h-[3px] w-14 rounded-full origin-right"
                style={{
                  background: `linear-gradient(to left, ${cfg.accent}, transparent)`,
                  animation: `gc-bc-wide-arm-l ${dur} cubic-bezier(.16,1,.3,1) forwards`,
                }}
              />
              <span
                aria-hidden="true"
                className="hidden sm:block absolute left-full ml-2.5 top-1/2 -translate-y-1/2 h-[3px] w-14 rounded-full origin-left"
                style={{
                  background: `linear-gradient(to right, ${cfg.accent}, transparent)`,
                  animation: `gc-bc-wide-arm-r ${dur} cubic-bezier(.16,1,.3,1) forwards`,
                }}
              />
            </>
          )}

          {/* Main skewed broadcast plate */}
          <div
            className="relative overflow-hidden rounded-[12px] border flex items-center gap-3 sm:gap-4 px-3.5 sm:px-5 py-2.5 sm:py-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.62)]"
            style={{
              background: cfg.bg,
              borderColor: cfg.accentSoft,
            }}
          >
            {/* Top metallic accent rule */}
            <span
              aria-hidden="true"
              className="absolute top-0 left-0 right-0 h-[3px] origin-left"
              style={{
                background:
                  event === 'NOBALL'
                    ? `repeating-linear-gradient(125deg, ${cfg.accent} 0 10px, #2c1208 10px 18px)`
                    : `linear-gradient(90deg, ${cfg.accent}, rgba(255,255,255,0.85), ${cfg.accent})`,
                animation: `gc-bc-bar-sweep ${dur} cubic-bezier(.16,1,.3,1) forwards`,
              }}
            />

            {/* Diagonal light sheen sweep */}
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-0 w-[34%] pointer-events-none"
              style={{
                background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.28), transparent)',
                animation: `gc-bc-sheen ${dur} ease-out forwards`,
              }}
            />

            {/* Left graphic emblem */}
            <div className="relative shrink-0 flex items-center justify-center min-w-[52px] sm:min-w-[68px]">
              {/* Deterministic burst sparks for SIX / FOUR */}
              {sparks.map((sp, i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  className="absolute rounded-full pointer-events-none"
                  style={{
                    width: sp.s,
                    height: sp.s,
                    background: cfg.accent,
                    ['--sp-x' as string]: sp.x,
                    ['--sp-y' as string]: sp.y,
                    animation: `gc-bc-spark 900ms cubic-bezier(.16,.84,.3,1) ${sp.d} forwards`,
                  }}
                />
              ))}

              {isWicket ? (
                <ShatteredWicket />
              ) : (
                <span
                  className="relative font-bold tabular-nums leading-[0.86] select-none"
                  style={{
                    fontFamily: DISPLAY,
                    fontSize: event.length > 4 ? 'clamp(30px, 6vw, 42px)' : 'clamp(44px, 8.5vw, 62px)',
                    color: cfg.accent,
                    textShadow: '0 4px 18px rgba(0,0,0,0.45)',
                    animation: `gc-bc-num-pop ${dur} cubic-bezier(.16,1,.3,1) forwards`,
                  }}
                >
                  {cfg.badge}
                </span>
              )}
            </div>

            {/* Hairline separator */}
            <span
              aria-hidden="true"
              className="w-px self-stretch my-1 shrink-0"
              style={{ background: cfg.accentSoft }}
            />

            {/* Broadcast typography stack */}
            <div className="min-w-0 flex-1 flex flex-col justify-center">
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <span
                  className="font-bold uppercase leading-none tracking-[0.06em]"
                  style={{
                    fontFamily: DISPLAY,
                    fontSize: 'clamp(22px, 4.4vw, 34px)',
                    color: cfg.ink,
                  }}
                >
                  {cfg.headline}
                </span>
                <span
                  className="text-[11px] sm:text-[12.5px] font-semibold leading-none truncate"
                  style={{ color: cfg.subInk }}
                >
                  {cfg.detail}
                </span>
              </div>
              <p
                className="mt-1 text-[11px] sm:text-[12px] font-medium tabular-nums truncate opacity-90"
                style={{ color: '#f1eee4' }}
              >
                {cfg.context}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const ScoreOverlay = memo(function ScoreOverlay(props: Props) {
  if (props.score !== undefined) {
    return <ScoreOverlayInner {...props} score={props.score} />;
  }
  return <ScoreOverlayLive {...props} />;
});

export default ScoreOverlay;

function ScoreOverlayLive(props: Props) {
  const liveScore = useLiveScore(props.matchId, { syncToVideo: props.syncToVideo ?? false });
  return <ScoreOverlayInner {...props} score={liveScore} />;
}

const ScoreOverlayInner = memo(function ScoreOverlayInner({
  teamA = 'Team A',
  teamB = 'Team B',
  score,
}: Props & { score: MatchScore | null }) {
  const prevSeq = useRef<number>(-1);
  const prevBallCount = useRef<number>(-1);
  const prevLastBall = useRef<string | undefined>(undefined);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [event, setEvent] = useState<EventType>(null);
  const [eventKey, setEventKey] = useState(0);
  const [winnerName, setWinnerName] = useState('');
  const [winnerResult, setWinnerResult] = useState('');

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  /* Ball event detection: fire only on forward progression (never on rewind/sync-back or reset) */
  useEffect(() => {
    if (!score) return;
    const seq = score.seq ?? 0;
    const balls = score.lastBalls || [];
    const count = balls.length;
    const latest = count > 0 ? balls[count - 1] : undefined;

    const isReset =
      score.inning === 1 && score.runs === 0 && score.wickets === 0 && score.overs === 0 && count === 0;
    if (isReset) {
      prevSeq.current = seq;
      prevBallCount.current = 0;
      prevLastBall.current = undefined;
      if (timerRef.current) clearTimeout(timerRef.current);
      setEvent(null);
      return;
    }

    // Seed baseline on first mount so viewers joining mid-match don't get a stale flash
    if (prevSeq.current === -1 && prevBallCount.current === -1) {
      prevSeq.current = seq;
      prevBallCount.current = count;
      prevLastBall.current = latest;
      return;
    }

    const seqMovedForward =
      seq > 0 &&
      seq > prevSeq.current &&
      (prevSeq.current <= 0 || seq - prevSeq.current <= 2);
    const ballChangedFallback =
      seq === 0 &&
      (count === prevBallCount.current + 1 ||
        (count > 0 && count === prevBallCount.current && latest !== prevLastBall.current));

    prevSeq.current = seq;
    prevBallCount.current = count;
    prevLastBall.current = latest;

    if (!seqMovedForward && !ballChangedFallback) return;

    const detected = detectBallEvent(latest);
    if (!detected) return;

    if (timerRef.current) clearTimeout(timerRef.current);
    setEvent(detected);
    setEventKey((k) => k + 1);
    timerRef.current = setTimeout(() => setEvent(null), DURATIONS[detected]);
  }, [score]);

  /* Win detection: stays visible until dismissed or rewound before result */
  useEffect(() => {
    if (!score || score.inning !== 2 || !score.target) {
      setEvent((prev) => (prev === 'WIN' ? null : prev));
      return;
    }
    const maxW = score.maxWickets ?? 10;
    const chaseWon = score.runs >= score.target;
    const defenceWon =
      (score.wickets >= maxW || score.overs >= score.totalOvers) && score.runs < score.target;

    if (chaseWon) {
      const margin = Math.max(0, maxW - score.wickets);
      setWinnerName(score.battingTeam || teamA);
      setWinnerResult(`won by ${margin} wicket${margin !== 1 ? 's' : ''}`);
    } else if (defenceWon) {
      const margin = Math.max(0, score.target - score.runs - 1);
      setWinnerName(score.bowlingTeam || teamB);
      setWinnerResult(`won by ${margin} run${margin !== 1 ? 's' : ''}`);
    } else {
      setEvent((prev) => (prev === 'WIN' ? null : prev));
      return;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    setEvent('WIN');
    setEventKey((k) => k + 1);
  }, [score?.inning, score?.runs, score?.wickets, score?.overs, score?.totalOvers, score?.target, score?.battingTeam, score?.bowlingTeam, teamA, teamB]);

  if (!score) return null;

  return (
    <div className="absolute inset-0 pointer-events-none select-none">
      {/* Compact top-right world-feed score bug (desktop/tablet; mobile uses strip below) */}
      <div className="absolute top-[var(--gc-score-bug-top,0.75rem)] right-3 hidden sm:flex items-center gap-2.5 px-3 py-1.5 rounded-[8px] bg-[#0b1020]/92 border border-[#f1eee4]/16 shadow-lg">
        <div className="flex flex-col min-w-0">
          <span
            className="text-[#f1eee4] text-[12px] font-bold uppercase leading-none tracking-[0.04em] truncate max-w-[110px]"
            style={{ fontFamily: DISPLAY }}
          >
            {score.battingTeam || teamA}
          </span>
          <span className="text-[#a9acc4] text-[10px] leading-tight truncate max-w-[110px]">
            {score.inning === 2 && score.target ? `Tgt ${score.target}` : `vs ${score.bowlingTeam || teamB}`}
          </span>
        </div>
        <span className="w-px h-6 bg-[#f1eee4]/16" aria-hidden="true" />
        <div className="flex items-baseline gap-1.5 tabular-nums">
          <span
            className="text-[#ffffff] text-[20px] font-bold leading-none"
            style={{ fontFamily: DISPLAY }}
          >
            {score.runs}/{score.wickets}
          </span>
          <span className="text-[#c3c6d8] text-[11px] font-semibold leading-none">
            {score.overs}
          </span>
        </div>
      </div>

      {/* Live ball-event broadcast sting */}
      {event && event !== 'WIN' && (
        <BroadcastEventSting key={`${event}-${eventKey}`} event={event} score={score} />
      )}

      {/* Match Result championship card */}
      {event === 'WIN' && (
        <div
          key={`win-${eventKey}`}
          className="absolute inset-0 grid place-items-center p-4 sm:p-6 pointer-events-auto"
          style={{ zIndex: 32, background: 'rgba(7,10,18,0.82)' }}
        >
          <div
            className="gc-bc-anim w-full max-w-[340px] rounded-[16px] overflow-hidden border border-[#f3c53a]/40 shadow-[0_24px_64px_rgba(0,0,0,0.68)]"
            style={{
              background: 'linear-gradient(160deg, #1a2140 0%, #10152b 100%)',
              animation: 'gc-bc-card-in 360ms cubic-bezier(.16,1,.3,1) forwards',
            }}
          >
            <div className="h-[3px] w-full bg-[#f3c53a]" />
            <div className="px-6 py-6 text-center text-[#f1eee4]">
              <svg
                width="42"
                height="42"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#f3c53a"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mx-auto mb-3"
                aria-hidden="true"
              >
                <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
                <path d="M7 6H4.5a1 1 0 0 0-1 1A3.5 3.5 0 0 0 7 10.5" />
                <path d="M17 6h2.5a1 1 0 0 1 1 1A3.5 3.5 0 0 1 17 10.5" />
                <path d="M12 14v3M8.5 20h7" />
              </svg>
              <p
                className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#f3c53a]"
                style={{ fontFamily: DISPLAY }}
              >
                Match result
              </p>
              <p
                className="mt-1.5 text-[30px] font-bold leading-tight"
                style={{ fontFamily: DISPLAY }}
              >
                {winnerName} win
              </p>
              <p className="mt-1 text-[14px] text-[#c3c6d8]">{winnerResult}</p>
              <button
                type="button"
                onClick={() => {
                  setEvent(null);
                  setEventKey((k) => k + 1);
                }}
                className="mt-5 w-full min-h-[44px] rounded-[10px] bg-[#f3c53a] hover:bg-[#f7d45f] text-[#151b34] text-[14px] font-bold transition-colors cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
