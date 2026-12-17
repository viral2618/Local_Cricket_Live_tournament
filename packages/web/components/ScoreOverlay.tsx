'use client';

import { useLiveScore } from '@/hooks/useLiveScore';
import type { MatchScore } from '@/hooks/useLiveScore';
import { getLegalBalls, getMaxWickets } from '@/lib/scoring';
import { useEffect, useRef, useState } from 'react';

interface Props {
  matchId: string;
  teamA?: string;
  teamB?: string;
  syncToVideo?: boolean;
  score?: MatchScore | null;
}

type EventType = 'SIX' | 'FOUR' | 'WICKET' | 'RUN_OUT' | 'WIDE' | 'NO_BALL' | 'WIN' | null;

const DURATION = 2100;
const DISPLAY = 'var(--font-gc-display), "Barlow Condensed", "Arial Narrow", sans-serif';

function Confetti({ tone }: { tone: 'plum' | 'gold' | 'blue' }) {
  const colors = tone === 'plum'
    ? ['#7a4e8c', '#9a6cb4', '#b98fd0', '#5e3670']
    : tone === 'blue'
      ? ['#3b82f6', '#60a5fa', '#93c5fd', '#2563eb']
      : ['#d9a441', '#e8bc6a', '#f0d194', '#b07f2a'];

  const pieces = Array.from({ length: 20 }, (_, i) => ({
    color: colors[i % colors.length],
    fallY: `${110 + ((i * 37) % 140)}px`,
    fallX: `${((i % 7) - 3) * 34}px`,
    fallR: `${((i % 5) - 2) * 140}deg`,
    left: `${10 + ((i * 19) % 80)}%`,
    delay: `${(i % 5) * 0.06}s`,
    size: `${6 + (i % 5)}px`,
    square: i % 3 === 0,
  }));

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      {pieces.map((p, i) => (
        <span
          key={i}
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: p.left,
            top: '-12px',
            width: p.size,
            height: p.size,
            background: p.color,
            borderRadius: p.square ? '1px' : '50%',
            opacity: 0.72,
            animation: `confetti-fall 1.6s linear ${p.delay} forwards`,
            '--fall-y': p.fallY,
            '--fall-x': p.fallX,
            '--fall-r': p.fallR,
          } as React.CSSProperties}
        />
      ))}
    </div>
  );
}

function FlyingStumps() {
  const stumps = [
    { sx: '-58px', sy: '22px', sr: '-140deg', left: '44%' },
    { sx: '0px', sy: '-70px', sr: '10deg', left: '48.5%' },
    { sx: '58px', sy: '18px', sr: '145deg', left: '53%' },
  ];
  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
      {stumps.map((s, i) => (
        <span
          key={i}
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: s.left,
            display: 'flex',
            gap: '3px',
            animation: `stump-fly 1.4s cubic-bezier(.25,.46,.45,.94) ${i * 0.05}s forwards`,
            '--sx': s.sx, '--sy': s.sy, '--sr': s.sr,
          } as React.CSSProperties}
        >
          {[0, 1, 2].map((j) => (
            <span key={j} style={{ width: 7, height: 42, borderRadius: 2, background: '#d9c39b' }} />
          ))}
        </span>
      ))}
    </div>
  );
}

function Band({
  word, sub, bg, edge, ink, reducedMotion, children,
}: {
  word: string; sub: string; bg: string; edge: string; ink: string;
  reducedMotion: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden">
      <div
        className="absolute left-0 right-0"
        style={{
          top: '34%', height: '32%',
          background: bg,
          borderTop: `2px solid ${edge}`,
          borderBottom: `2px solid ${edge}`,
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <span
          className="gc-live-dot"
          aria-hidden="true"
          style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', background: edge }}
        />
        <span
          style={{
            fontFamily: DISPLAY,
            fontWeight: 700,
            fontSize: 'clamp(48px, 12vw, 102px)',
            lineHeight: 0.9,
            letterSpacing: '.01em',
            color: ink,
            animation: reducedMotion ? undefined : `six-text-slam ${DURATION}ms cubic-bezier(.22,1,.36,1) forwards`,
          }}
        >
          {word}
        </span>
      </div>

      <div
        style={{
          position: 'absolute',
          left: 0, right: 0,
          bottom: '19%',
          textAlign: 'center',
          fontFamily: DISPLAY,
          fontWeight: 600,
          fontSize: 14,
          letterSpacing: '.16em',
          textTransform: 'uppercase',
          color: '#f3ece0',
          animation: reducedMotion ? undefined : `six-sub-rise ${DURATION}ms ease forwards`,
        }}
      >
        {sub}
      </div>

      {!reducedMotion && children}
    </div>
  );
}

export default function ScoreOverlay(props: Props) {
  if (props.score !== undefined) {
    return <ScoreOverlayInner {...props} score={props.score} />;
  }
  return <ScoreOverlayLive {...props} />;
}

function ScoreOverlayLive(props: Props) {
  const liveScore = useLiveScore(props.matchId, { syncToVideo: props.syncToVideo ?? false });
  return <ScoreOverlayInner {...props} score={liveScore} />;
}

function detectBallEvent(code: string | undefined): EventType {
  if (!code) return null;
  if (code === '6' || code === 'FH-6' || code === 'NB+6') return 'SIX';
  if (code === '4' || code === 'FH-4' || code === 'NB+4' || code === 'WD+4') return 'FOUR';
  if (code === 'RO' || code.startsWith('RO+')) return 'RUN_OUT';
  if (code === 'W') return 'WICKET';
  if (code === 'NB' || code.startsWith('NB+')) return 'NO_BALL';
  if (code === 'WD' || code.startsWith('WD+')) return 'WIDE';
  return null;
}

function ScoreOverlayInner({ teamA = 'Team A', teamB = 'Team B', score }: Props & { score: MatchScore | null }) {
  const prevSeq = useRef<number>(-1);
  const prevBallsCount = useRef<number>(0);
  const [event, setEvent] = useState<EventType>(null);
  const [eventSub, setEventSub] = useState<string>('');
  const [winnerName, setWinnerName] = useState('');
  const [winnerResult, setWinnerResult] = useState('');
  const [reducedMotion, setReducedMotion] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [key, setKey] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  /* Ball events: SIX, FOUR, WICKET, RUN OUT, WIDE, NO BALL */
  useEffect(() => {
    if (!score) return;
    const seq = score.seq ?? 0;
    const ballCount = score.ballEvents?.length ?? score.lastBalls?.length ?? 0;

    if (prevSeq.current === -1) {
      prevSeq.current = seq;
      prevBallsCount.current = ballCount;
      return;
    }
    if (seq === 0 || seq === prevSeq.current) return;
    const grew = ballCount >= prevBallsCount.current;
    prevSeq.current = seq;
    prevBallsCount.current = ballCount;

    // Don't replay boundary animation on Undo or non-ball selection changes
    const lastEv = score.ballEvents && score.ballEvents.length > 0
      ? score.ballEvents[score.ballEvents.length - 1]
      : null;
    if (!grew || (lastEv && lastEv.type !== 'ball')) return;

    const latest = score.lastBalls?.[score.lastBalls.length - 1];
    const detected = detectBallEvent(latest);

    if (detected) {
      if (timerRef.current) clearTimeout(timerRef.current);
      setEvent(detected);
      if (detected === 'WICKET' || detected === 'RUN_OUT') {
        setEventSub(score.lastWicket || (detected === 'RUN_OUT' ? 'Run out!' : 'Wicket!'));
      } else if (detected === 'NO_BALL') {
        setEventSub('Free Hit Next Ball');
      } else if (detected === 'SIX') {
        setEventSub(score.batter1Name ? `Maximum by ${score.batter1Name}` : 'Maximum');
      } else if (detected === 'FOUR') {
        setEventSub(score.batter1Name ? `Boundary by ${score.batter1Name}` : 'Boundary');
      } else {
        setEventSub('Extra run');
      }
      setKey((k) => k + 1);
      timerRef.current = setTimeout(() => setEvent(null), DURATION);
    }
  }, [score?.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Win detection */
  useEffect(() => {
    if (!score || score.inning !== 2 || !score.target) return;
    const maxW = getMaxWickets(score);
    const legalBalls = getLegalBalls(score);
    const maxBalls = score.totalOvers * 6;
    const chaseWon = score.runs >= score.target;
    const tied = (score.wickets >= maxW || legalBalls >= maxBalls) && score.runs === score.target - 1;
    const defenceWon = (score.wickets >= maxW || legalBalls >= maxBalls) && score.runs < score.target - 1;

    if (chaseWon) {
      const margin = Math.max(1, maxW - score.wickets);
      setWinnerName(score.battingTeam || teamB);
      setWinnerResult(`won by ${margin} wicket${margin !== 1 ? 's' : ''}`);
    } else if (defenceWon) {
      const margin = score.target - score.runs - 1;
      setWinnerName(score.bowlingTeam || teamA);
      setWinnerResult(`won by ${margin} run${margin !== 1 ? 's' : ''}`);
    } else if (tied) {
      setWinnerName('Match Tied');
      setWinnerResult('Scores level at the end of innings');
    } else {
      return;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    setEvent('WIN');
    setKey((k) => k + 1);
  }, [score?.inning, score?.runs, score?.wickets, score?.legalBalls, score?.overs, score?.totalOvers, score?.target]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!score) return null;

  return (
    <div className="absolute inset-0 pointer-events-none">
      {/* Broadcast score chip top-right */}
      <div className="absolute top-3 right-3 hidden sm:flex items-center gap-3 px-3 py-2 rounded-[10px] bg-[rgba(21,18,16,.88)] border border-[rgba(243,236,224,.18)]">
        <div className="flex flex-col gap-0.5">
          <span className="text-[#f3ece0] text-xs font-semibold leading-none">{score.battingTeam || teamA}</span>
          <span className="text-[#8b8073] text-[10px]">vs {score.bowlingTeam || teamB}</span>
        </div>
        <div className="w-px h-6 bg-[rgba(243,236,224,.14)]" />
        <div className="flex items-baseline gap-1">
          <span className="text-[#f3ece0] gc-score text-lg leading-none tabular-nums">{score.runs}</span>
          <span className="text-[#b8ac9c] text-sm tabular-nums">/{score.wickets}</span>
        </div>
        <div className="w-px h-6 bg-[rgba(243,236,224,.14)]" />
        <div className="flex flex-col gap-0.5">
          <span className="text-[#b8ac9c] text-[10px] uppercase tracking-wider">Overs</span>
          <span className="text-[#f3ece0] text-xs font-semibold tabular-nums">{score.overs}</span>
        </div>
        {score.freeHit && (
          <>
            <div className="w-px h-6 bg-[rgba(243,236,224,.14)]" />
            <span className="text-[#f0d194] text-[10px] font-bold uppercase tracking-wider">Free Hit</span>
          </>
        )}
      </div>

      {event === 'SIX' && (
        <div key={`six-${key}`} className="absolute inset-0" style={{ zIndex: 30 }}>
          <Band word="SIX" sub={eventSub || 'Maximum'} bg="rgba(122,78,140,.92)" edge="#c9a3dd" ink="#fff8f2" reducedMotion={reducedMotion}>
            <Confetti tone="plum" />
          </Band>
        </div>
      )}

      {event === 'FOUR' && (
        <div key={`four-${key}`} className="absolute inset-0" style={{ zIndex: 30 }}>
          <Band word="FOUR" sub={eventSub || 'Boundary'} bg="rgba(37,78,148,.92)" edge="#93c5fd" ink="#fff8f2" reducedMotion={reducedMotion}>
            <Confetti tone="blue" />
          </Band>
        </div>
      )}

      {(event === 'WICKET' || event === 'RUN_OUT') && (
        <div key={`wicket-${key}`} className="absolute inset-0" style={{ zIndex: 30 }}>
          <Band
            word={event === 'RUN_OUT' ? 'RUN OUT' : 'OUT'}
            sub={eventSub || 'Wicket'}
            bg="rgba(142,42,42,.92)"
            edge="#e07575"
            ink="#fff8f2"
            reducedMotion={reducedMotion}
          >
            <FlyingStumps />
          </Band>
        </div>
      )}

      {event === 'WIDE' && (
        <div key={`wide-${key}`} className="absolute inset-0" style={{ zIndex: 30 }}>
          <Band word="WIDE" sub={eventSub || 'Extra run'} bg="rgba(217,164,65,.94)" edge="#f0d194" ink="#2e2410" reducedMotion={reducedMotion} />
        </div>
      )}

      {event === 'NO_BALL' && (
        <div key={`nb-${key}`} className="absolute inset-0" style={{ zIndex: 30 }}>
          <Band word="NO BALL" sub="Free Hit Next Ball" bg="rgba(176,74,38,.94)" edge="#f6b58f" ink="#fff8f2" reducedMotion={reducedMotion} />
        </div>
      )}

      {event === 'WIN' && (
        <div
          key={`win-${key}`}
          className="absolute inset-0 grid place-items-center p-6"
          style={{ zIndex: 32, background: 'rgba(21,18,16,.9)', pointerEvents: 'auto' }}
        >
          <div
            className="w-full max-w-[300px] text-center rounded-[12px] px-5 py-6"
            style={{ background: 'var(--gc-ochre)', color: '#241a08', border: '1px solid #f0d194' }}
          >
            <div style={{ fontFamily: DISPLAY, fontWeight: 600, fontSize: 12, letterSpacing: '.14em', textTransform: 'uppercase', opacity: 0.75 }}>
              Match result
            </div>
            <div style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 28, lineHeight: 1.1, margin: '6px 0' }}>
              {winnerName}
            </div>
            <div style={{ fontSize: 14, opacity: 0.85 }}>{winnerResult}</div>

            <button
              onClick={() => { setEvent(null); setKey((k) => k + 1); }}
              className="mt-5 w-full min-h-[44px] rounded-[10px] px-4 text-[14px] font-bold transition-colors"
              style={{ background: 'rgba(36,26,8,.14)', color: '#241a08', border: '1px solid rgba(36,26,8,.3)' }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
