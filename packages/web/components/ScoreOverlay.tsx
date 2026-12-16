'use client';

import { useLiveScore } from '@/hooks/useLiveScore';
import type { MatchScore } from '@/hooks/useLiveScore';
import { useEffect, useRef, useState } from 'react';

interface Props { matchId: string; teamA?: string; teamB?: string; syncToVideo?: boolean; score?: MatchScore | null; }
type EventType = 'SIX' | 'WICKET' | 'WIDE' | 'WIN' | null;

const DURATION = 2000; /* flat broadcast graphics: short, about two seconds */

const DISPLAY = 'var(--font-gc-display), "Barlow Condensed", "Arial Narrow", sans-serif';

/* ── muted confetti for SIX and WIN: flat blocks, no glow ── */
function Confetti({ tone }: { tone: 'plum' | 'gold' }) {
  const colors = tone === 'plum'
    ? ['#7a4e8c', '#9a6cb4', '#b98fd0', '#5e3670']
    : ['#d9a441', '#e8bc6a', '#f0d194', '#b07f2a'];

  const pieces = Array.from({ length: 24 }, (_, i) => ({
    color: colors[i % colors.length],
    fallY: `${110 + Math.random() * 150}px`,
    fallX: `${(Math.random() - 0.5) * 220}px`,
    fallR: `${(Math.random() - 0.5) * 600}deg`,
    left: `${12 + Math.random() * 76}%`,
    delay: `${Math.random() * 0.35}s`,
    size: `${6 + Math.random() * 6}px`,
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
            opacity: 0.7,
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

/* ── flying stumps for WICKET ── */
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

/* ── the flat broadcast band: one solid colour block, condensed type ── */
function Band({
  word, sub, bg, edge, ink, children,
}: {
  word: string; sub: string; bg: string; edge: string; ink: string;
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
            fontSize: 'clamp(56px, 13vw, 108px)',
            lineHeight: 0.9,
            letterSpacing: '.01em',
            color: ink,
            animation: `six-text-slam ${DURATION}ms cubic-bezier(.22,1,.36,1) forwards`,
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
          animation: `six-sub-rise ${DURATION}ms ease forwards`,
        }}
      >
        {sub}
      </div>

      {children}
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

function ScoreOverlayInner({ teamA = 'Team A', teamB = 'Team B', score }: Props & { score: MatchScore | null }) {
  const prevSeq = useRef<number>(-1);
  const [event, setEvent] = useState<EventType>(null);
  const [winnerName, setWinnerName] = useState('');
  const [winnerResult, setWinnerResult] = useState('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [key, setKey] = useState(0);

  /* ball events: SIX, WICKET, WIDE */
  useEffect(() => {
    if (!score) return;
    const seq = score.seq ?? 0;
    if (seq === 0 || seq === prevSeq.current) return;
    prevSeq.current = seq;

    const curr = score.lastBalls;
    const latest = curr[curr.length - 1];
    const detected: EventType =
      latest === '6' ? 'SIX' : latest === 'W' ? 'WICKET' : latest === 'WD' ? 'WIDE' : null;

    if (detected) {
      if (timerRef.current) clearTimeout(timerRef.current);
      setEvent(detected);
      setKey((k) => k + 1);
      timerRef.current = setTimeout(() => setEvent(null), DURATION);
    }
  }, [score?.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  /* win detection: the result card stays until dismissed */
  useEffect(() => {
    if (!score || score.inning !== 2 || !score.target) return;
    const chaseWon = score.runs >= score.target;
    const defenceWon = (score.wickets >= 10 || score.overs >= score.totalOvers) && score.runs < score.target;

    if (chaseWon) {
      const margin = 10 - score.wickets;
      setWinnerName(score.battingTeam);
      setWinnerResult(`won by ${margin} wicket${margin !== 1 ? 's' : ''}`);
    } else if (defenceWon) {
      const margin = score.target - score.runs - 1;
      setWinnerName(score.bowlingTeam);
      setWinnerResult(`won by ${margin} run${margin !== 1 ? 's' : ''}`);
    } else {
      return;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    setEvent('WIN');
    setKey((k) => k + 1);
  }, [score?.inning, score?.runs, score?.wickets, score?.overs, score?.totalOvers, score?.target]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!score) return null;

  return (
    <div className="absolute inset-0 pointer-events-none">
      {/* ── broadcast score pill, top right so it never overlaps the top-left LIVE badge ── */}
      <div className="absolute top-3 right-3 hidden sm:flex items-center gap-3 px-3 py-2 rounded-[10px] bg-[rgba(21,18,16,.86)] border border-[rgba(243,236,224,.18)] animate-score-pill">
        <div className="flex flex-col gap-0.5">
          <span className="text-[#f3ece0] text-xs font-semibold leading-none">{teamA}</span>
          <span className="text-[#8b8073] text-[10px]">vs {teamB}</span>
        </div>
        <div className="w-px h-6 bg-[rgba(243,236,224,.14)]" />
        <div className="flex items-baseline gap-1">
          <span className="text-[#f3ece0] gc-score text-lg leading-none">{score.runs}</span>
          <span className="text-[#b8ac9c] text-sm">/{score.wickets}</span>
        </div>
        <div className="w-px h-6 bg-[rgba(243,236,224,.14)]" />
        <div className="flex flex-col gap-0.5">
          <span className="text-[#b8ac9c] text-[10px] uppercase tracking-wider">Overs</span>
          <span className="text-[#f3ece0] text-xs font-semibold tabular-nums">{score.overs}</span>
        </div>
      </div>

      {/* ── SIX: plum band, muted confetti ── */}
      {event === 'SIX' && (
        <div key={`six-${key}`} className="absolute inset-0" style={{ zIndex: 30 }}>
          <Confetti tone="plum" />
          <Band word="SIX" sub="Maximum" bg="rgba(122,78,140,.92)" edge="#c9a3dd" ink="#fff8f2" />
        </div>
      )}

      {/* ── WICKET: maroon band, flying stumps ── */}
      {event === 'WICKET' && (
        <div key={`wicket-${key}`} className="absolute inset-0" style={{ zIndex: 30 }}>
          <FlyingStumps />
          <Band word="OUT" sub="Wicket" bg="rgba(142,42,42,.92)" edge="#e07575" ink="#fff8f2" />
        </div>
      )}

      {/* ── WIDE: ochre strip ── */}
      {event === 'WIDE' && (
        <div key={`wide-${key}`} className="absolute inset-0" style={{ zIndex: 30 }}>
          <Band word="WIDE" sub="One extra run" bg="rgba(217,164,65,.94)" edge="#f0d194" ink="#2e2410" />
        </div>
      )}

      {/* ── WIN: ochre-gold card that stays until dismissed ── */}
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
            <svg
              width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"
              className="mx-auto mb-3" aria-hidden="true"
            >
              <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
              <path d="M7 6H4.5a1 1 0 0 0-1 1A3.5 3.5 0 0 0 7 10.5" />
              <path d="M17 6h2.5a1 1 0 0 1 1 1A3.5 3.5 0 0 1 17 10.5" />
              <path d="M12 14v3M8.5 20h7" />
            </svg>
            <div
              style={{
                fontFamily: DISPLAY, fontWeight: 600, fontSize: 12,
                letterSpacing: '.14em', textTransform: 'uppercase', opacity: 0.75,
              }}
            >
              Match result
            </div>
            <div style={{ fontFamily: DISPLAY, fontWeight: 700, fontSize: 28, lineHeight: 1.1, margin: '6px 0' }}>
              {winnerName} win
            </div>
            <div style={{ fontSize: 14, opacity: 0.82 }}>{winnerResult}</div>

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
