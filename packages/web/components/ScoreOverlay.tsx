'use client';
import { useLiveScore } from '@/hooks/useLiveScore';
import { useEffect, useRef, useState } from 'react';

interface Props { matchId: string; teamA?: string; teamB?: string; }
type EventType = 'SIX' | 'WICKET' | 'WIDE' | null;

const DURATION = 2600; // ms total animation duration

// ── Confetti for SIX ──
function Confetti() {
  const pieces = Array.from({ length: 28 }, (_, i) => {
    const colors = ['#22c55e','#facc15','#f97316','#3b82f6','#ec4899','#fff','#a78bfa','#34d399'];
    return {
      color: colors[i % colors.length],
      fallY: `${120 + Math.random() * 160}px`,
      fallX: `${(Math.random() - 0.5) * 260}px`,
      fallR: `${(Math.random() - 0.5) * 720}deg`,
      left: `${10 + Math.random() * 80}%`,
      top: `${5 + Math.random() * 30}%`,
      size: `${6 + Math.random() * 8}px`,
      delay: `${Math.random() * 0.4}s`,
      shape: i % 3 === 0 ? 'circle' : i % 3 === 1 ? 'rect' : 'diamond',
    };
  });

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      {pieces.map((p, i) => (
        <span
          key={i}
          style={{
            position: 'absolute',
            left: p.left,
            top: p.top,
            width: p.size,
            height: p.size,
            backgroundColor: p.color,
            borderRadius: p.shape === 'circle' ? '50%' : p.shape === 'diamond' ? '2px' : '1px',
            transform: p.shape === 'diamond' ? 'rotate(45deg)' : undefined,
            animation: `confetti-fall 1.1s ease-in ${p.delay} forwards`,
            '--fall-y': p.fallY,
            '--fall-x': p.fallX,
            '--fall-r': p.fallR,
          } as React.CSSProperties}
        />
      ))}
    </div>
  );
}

// ── Flying stumps for WICKET ──
function FlyingStumps() {
  const stumps = [
    { sx: '-60px', sy: '-80px', sr: '-135deg', left: '44%', delay: '0s' },
    { sx: '10px',  sy: '-100px', sr: '20deg',  left: '49%', delay: '0.05s' },
    { sx: '65px',  sy: '-75px', sr: '150deg',  left: '54%', delay: '0.1s' },
  ];
  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
      {stumps.map((s, i) => (
        <span
          key={i}
          style={{
            position: 'absolute',
            bottom: '38%',
            left: s.left,
            width: '4px',
            height: '28px',
            backgroundColor: '#d4a96a',
            borderRadius: '2px',
            animation: `stump-fly 0.7s cubic-bezier(0.25,0.46,0.45,0.94) ${s.delay} forwards`,
            '--sy': s.sy,
            '--sx': s.sx,
            '--sr': s.sr,
          } as React.CSSProperties}
        />
      ))}
    </div>
  );
}

// ── Pulsing rings for SIX ──
function Rings() {
  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
      {[0, 0.15, 0.3].map((delay, i) => (
        <span
          key={i}
          style={{
            position: 'absolute',
            width: '120px',
            height: '120px',
            borderRadius: '50%',
            border: '3px solid rgba(34,197,94,0.7)',
            animation: `six-ring-pulse 1s ease-out ${delay}s forwards`,
          }}
        />
      ))}
    </div>
  );
}

export default function ScoreOverlay({ matchId, teamA = 'Team A', teamB = 'Team B' }: Props) {
  const score = useLiveScore(matchId);
  const prevLastBalls = useRef<string[]>([]);
  const [event, setEvent] = useState<EventType>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [key, setKey] = useState(0); // force remount to restart animation

  useEffect(() => {
    if (!score) return;
    const prev = prevLastBalls.current;
    const curr = score.lastBalls;
    const isNew = curr.length > 0 && (
      curr.length !== prev.length ||
      curr[curr.length - 1] !== prev[prev.length - 1]
    );

    if (isNew) {
      const latest = curr[curr.length - 1];
      const detected: EventType =
        latest === '6' ? 'SIX' :
        latest === 'W' ? 'WICKET' :
        latest === 'WD' ? 'WIDE' : null;

      if (detected) {
        if (timerRef.current) clearTimeout(timerRef.current);
        setEvent(detected);
        setKey(k => k + 1);
        timerRef.current = setTimeout(() => setEvent(null), DURATION);
      }
    }
    prevLastBalls.current = curr;
  }, [score?.lastBalls]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!score) return null;

  return (
    <>
      {/* ── Score pill — top left corner ── */}
      <div className="absolute top-3 left-3 flex items-center gap-3 bg-black/70 backdrop-blur-md px-3 py-2 rounded-xl border border-white/10 animate-score-pill">
        <div className="flex flex-col gap-0.5">
          <span className="text-white text-xs font-semibold leading-none">{teamA}</span>
          <span className="text-zinc-500 text-[10px]">vs {teamB}</span>
        </div>
        <div className="w-px h-6 bg-white/10" />
        <div className="flex items-baseline gap-1">
          <span className="text-white font-bold text-lg tabular-nums leading-none">{score.runs}</span>
          <span className="text-zinc-400 text-sm">/{score.wickets}</span>
        </div>
        <div className="w-px h-6 bg-white/10" />
        <div className="flex flex-col gap-0.5">
          <span className="text-zinc-400 text-[10px] uppercase tracking-wider">Overs</span>
          <span className="text-white text-xs font-semibold tabular-nums">{score.overs}</span>
        </div>
      </div>

      {/* ── SIX ── */}
      {event === 'SIX' && (
        <div key={`six-${key}`} className="absolute inset-0 pointer-events-none overflow-hidden" style={{ zIndex: 30 }}>
          {/* Full screen green flash */}
          <div style={{
            position: 'absolute', inset: 0,
            background: 'radial-gradient(ellipse at center, rgba(34,197,94,0.55) 0%, rgba(0,0,0,0.75) 70%)',
            animation: `six-bg-flash ${DURATION}ms ease forwards`,
          }} />

          <Confetti />
          <Rings />

          {/* Center content */}
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
            {/* SIX text */}
            <div style={{
              fontFamily: 'Arial Black, Arial, sans-serif',
              fontSize: 'clamp(72px, 14vw, 120px)',
              fontWeight: 900,
              lineHeight: 1,
              letterSpacing: '-2px',
              background: 'linear-gradient(180deg, #ffffff 0%, #86efac 40%, #22c55e 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
              filter: 'drop-shadow(0 0 30px rgba(34,197,94,0.9)) drop-shadow(0 4px 16px rgba(0,0,0,0.8))',
              animation: `six-text-slam ${DURATION}ms cubic-bezier(0.22,1,0.36,1) forwards`,
            }}>
              SIX!
            </div>
            {/* Maximum subtitle */}
            <div style={{
              color: '#fff',
              fontSize: '18px',
              fontWeight: 700,
              letterSpacing: '6px',
              textTransform: 'uppercase',
              textShadow: '0 2px 12px rgba(0,0,0,0.8)',
              animation: `six-sub-rise ${DURATION}ms ease forwards`,
            }}>
              ✦ MAXIMUM ✦
            </div>
          </div>
        </div>
      )}

      {/* ── WICKET ── */}
      {event === 'WICKET' && (
        <div key={`wkt-${key}`} className="absolute inset-0 pointer-events-none overflow-hidden" style={{ zIndex: 30 }}>
          {/* Full screen red flash */}
          <div style={{
            position: 'absolute', inset: 0,
            background: 'radial-gradient(ellipse at center, rgba(220,38,38,0.6) 0%, rgba(0,0,0,0.85) 70%)',
            animation: `wicket-bg-flash ${DURATION}ms ease forwards`,
          }} />

          <FlyingStumps />

          {/* Vignette lines */}
          <div style={{
            position: 'absolute', inset: 0,
            background: 'repeating-linear-gradient(0deg, transparent, transparent 3px, rgba(220,38,38,0.04) 3px, rgba(220,38,38,0.04) 4px)',
            animation: `wicket-bg-flash ${DURATION}ms ease forwards`,
          }} />

          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
            <div style={{
              fontFamily: 'Arial Black, Arial, sans-serif',
              fontSize: 'clamp(68px, 13vw, 112px)',
              fontWeight: 900,
              lineHeight: 1,
              letterSpacing: '-1px',
              background: 'linear-gradient(180deg, #ffffff 0%, #fca5a5 40%, #ef4444 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
              filter: 'drop-shadow(0 0 28px rgba(239,68,68,0.95)) drop-shadow(0 4px 16px rgba(0,0,0,0.9))',
              animation: `wicket-text-drop ${DURATION}ms cubic-bezier(0.22,1,0.36,1) forwards`,
            }}>
              OUT!
            </div>
            <div style={{
              color: '#fca5a5',
              fontSize: '17px',
              fontWeight: 700,
              letterSpacing: '5px',
              textTransform: 'uppercase',
              textShadow: '0 2px 12px rgba(0,0,0,0.9)',
              animation: `wicket-sub-rise ${DURATION}ms ease forwards`,
            }}>
              ✦ WICKET ✦
            </div>
          </div>
        </div>
      )}

      {/* ── WIDE ── */}
      {event === 'WIDE' && (
        <div key={`wd-${key}`} className="absolute inset-0 pointer-events-none overflow-hidden" style={{ zIndex: 30 }}>
          {/* Amber flash */}
          <div style={{
            position: 'absolute', inset: 0,
            background: 'radial-gradient(ellipse at center, rgba(245,158,11,0.45) 0%, rgba(0,0,0,0.75) 70%)',
            animation: `wide-bg-flash ${DURATION}ms ease forwards`,
          }} />

          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
            {/* Arrow */}
            <div style={{
              fontSize: 'clamp(32px, 6vw, 52px)',
              lineHeight: 1,
              filter: 'drop-shadow(0 2px 8px rgba(0,0,0,0.7))',
              animation: `wide-arrow-ping ${DURATION}ms ease forwards`,
            }}>
              ◀━━━━━━━━━━▶
            </div>

            <div style={{
              fontFamily: 'Arial Black, Arial, sans-serif',
              fontSize: 'clamp(60px, 12vw, 100px)',
              fontWeight: 900,
              lineHeight: 1,
              letterSpacing: '4px',
              background: 'linear-gradient(180deg, #ffffff 0%, #fde68a 40%, #f59e0b 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
              filter: 'drop-shadow(0 0 24px rgba(245,158,11,0.9)) drop-shadow(0 4px 14px rgba(0,0,0,0.8))',
              animation: `wide-text-slide ${DURATION}ms cubic-bezier(0.22,1,0.36,1) forwards`,
            }}>
              WIDE
            </div>

            <div style={{
              color: '#fde68a',
              fontSize: '16px',
              fontWeight: 700,
              letterSpacing: '5px',
              textTransform: 'uppercase',
              textShadow: '0 2px 10px rgba(0,0,0,0.8)',
              animation: `wide-sub-rise ${DURATION}ms ease forwards`,
            }}>
              ✦ +1 EXTRA ✦
            </div>
          </div>
        </div>
      )}
    </>
  );
}
