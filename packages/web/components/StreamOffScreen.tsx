'use client';
import { useEffect, useRef, useState } from 'react';
import { useLiveScore } from '@/hooks/useLiveScore';

const EVENTS: Record<string, { label: string; sub: string; color: string; bg: string }> = {
  '0':  { label: '0',  sub: 'DOT BALL',     color: '#b8ac9c', bg: 'rgba(30,30,40,0.97)' },
  '1':  { label: '1',  sub: '1 RUN',        color: '#ffffff', bg: 'rgba(15,25,60,0.97)' },
  '2':  { label: '2',  sub: '2 RUNS',       color: '#ffffff', bg: 'rgba(15,25,60,0.97)' },
  '3':  { label: '3',  sub: '3 RUNS',       color: '#ffffff', bg: 'rgba(15,25,60,0.97)' },
  '4':  { label: '4',  sub: 'FOUR!',        color: '#e8bc6a', bg: 'rgba(30,15,5,0.97)'  },
  '6':  { label: '6',  sub: 'SIX! MAXIMUM', color: '#7fbe8c', bg: 'rgba(5,25,10,0.97)'  },
  'W':  { label: 'W',  sub: 'WICKET!',      color: '#e07575', bg: 'rgba(40,5,5,0.97)'   },
  'WD': { label: 'WD', sub: 'WIDE BALL',    color: '#e8bc6a', bg: 'rgba(35,28,5,0.97)'  },
  'NB': { label: 'NB', sub: 'NO BALL',      color: '#d18a5a', bg: 'rgba(40,18,5,0.97)'  },
};

function fmtHeldClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function StreamOffScreen({
  matchTitle,
  matchId,
  streamingEnabled = false,
  feedOffline = false,
  pausedSec = null,
  onRetry,
}: {
  matchTitle?: string;
  matchId: string;
  streamingEnabled?: boolean;
  feedOffline?: boolean;
  pausedSec?: number | null;
  onRetry?: () => void;
}) {
  const score = useLiveScore(matchId);
  const prevBalls = useRef<string[]>([]);
  const [event, setEvent] = useState<string | null>(null);
  const [animKey, setAnimKey] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!score) return;
    const curr = score.lastBalls;
    const prev = prevBalls.current;
    const isNew = curr.length > 0 && (
      curr.length !== prev.length ||
      curr[curr.length - 1] !== prev[prev.length - 1]
    );
    if (isNew) {
      const latest = curr[curr.length - 1];
      if (timer.current) clearTimeout(timer.current);
      setEvent(latest);
      setAnimKey(k => k + 1);
      timer.current = setTimeout(() => setEvent(null), 2200);
    }
    prevBalls.current = curr;
  }, [score?.lastBalls]); // eslint-disable-line

  const teamA = matchTitle?.split(' vs ')[0]?.trim() || '';
  const teamB = matchTitle?.split(' vs ')[1]?.trim() || '';
  const cfg = event ? (EVENTS[event] ?? { label: event, sub: '', color: '#fff' }) : null;

  return (
    <div style={{
      width: '100%', aspectRatio: '16/9', position: 'relative',
      background: '#151210',
      borderRadius: 16, overflow: 'hidden',
      border: '1px solid rgba(255,255,255,0.06)',
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
    }}>

      {/* ── Top: Team names + Stream Paused ── */}
      <div style={{
        position: 'absolute', top: 0, left: 0, right: 0,
        padding: '14px 20px',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12,
        borderBottom: '1px solid rgba(255,255,255,0.05)',
        background: 'rgba(255,255,255,0.02)',
      }}>
        <span style={{ color: '#f3ece0', fontWeight: 700, fontSize: 'clamp(12px,2vw,15px)' }}>
          {teamA || '—'}
        </span>
        <span style={{
          color: '#4c4239', fontSize: 11, fontWeight: 600,
          background: 'rgba(255,255,255,0.05)',
          padding: '2px 10px', borderRadius: 999,
          letterSpacing: 2,
        }}>
          VS
        </span>
        <span style={{ color: '#f3ece0', fontWeight: 700, fontSize: 'clamp(12px,2vw,15px)' }}>
          {teamB || '—'}
        </span>

        {/* Stream Paused badge — right side */}
        <div style={{
          position: 'absolute', right: 16,
          display: 'flex', alignItems: 'center', gap: 6,
        }}>
          <span style={{
            width: 7, height: 7, borderRadius: '50%',
            background: streamingEnabled && !feedOffline ? '#e5a93c' : '#c2703c', display: 'inline-block',
            animation: 'pulseDot 1.4s ease-in-out infinite',
          }} />
          <span style={{ color: streamingEnabled && !feedOffline ? '#e5a93c' : '#c2703c', fontSize: 11, fontWeight: 700, letterSpacing: 2, textTransform: 'uppercase' }}>
            {streamingEnabled && !feedOffline ? 'Connecting Stream' : 'Stream Off'}
          </span>
        </div>
      </div>

      {/* ── Center: Ball event ── */}
      {cfg ? (
        <div key={animKey} style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          pointerEvents: 'none', gap: 0,
        }}>
          {/* full-screen flash */}
          <div style={{
            position: 'absolute', inset: 0,
            background: cfg.bg,
            animation: 'iplFlash 2.4s ease forwards',
          }} />
          {/* side swoosh lines */}
          <div style={{
            position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none',
          }}>
            <div style={{
              position: 'absolute', top: '50%', left: '-10%',
              width: '120%', height: 3,
              background: `linear-gradient(90deg, transparent, ${cfg.color}66, transparent)`,
              animation: 'iplSwoosh 0.5s ease forwards',
            }} />
            <div style={{
              position: 'absolute', top: 'calc(50% - 18px)', left: '-10%',
              width: '120%', height: 1.5,
              background: `linear-gradient(90deg, transparent, ${cfg.color}33, transparent)`,
              animation: 'iplSwoosh 0.5s ease 0.05s forwards',
            }} />
            <div style={{
              position: 'absolute', top: 'calc(50% + 18px)', left: '-10%',
              width: '120%', height: 1.5,
              background: `linear-gradient(90deg, transparent, ${cfg.color}33, transparent)`,
              animation: 'iplSwoosh 0.5s ease 0.1s forwards',
            }} />
          </div>
          {/* big number */}
          <span style={{
            position: 'relative',
            fontSize: 'clamp(90px, 18vw, 140px)',
            fontWeight: 900,
            lineHeight: 1,
            color: cfg.color,
            fontFamily: 'Arial Black, Arial, sans-serif',
            letterSpacing: -4,
            textShadow: `0 0 60px ${cfg.color}cc, 0 0 120px ${cfg.color}44`,
            animation: 'iplNumPop 0.4s cubic-bezier(0.22,1,0.36,1) forwards',
          }}>
            {cfg.label}
          </span>
          {/* sub label */}
          <span style={{
            position: 'relative',
            color: '#fff',
            fontSize: 'clamp(12px, 2.2vw, 18px)',
            fontWeight: 800,
            letterSpacing: 6,
            textTransform: 'uppercase',
            marginTop: 4,
            textShadow: '0 2px 12px rgba(0,0,0,0.9)',
            animation: 'iplSubRise 0.5s ease 0.15s both',
          }}>
            {cfg.sub}
          </span>
        </div>
      ) : (
        /* ── Idle state ── */
        <div style={{ color: '#3a332d', fontSize: 13, letterSpacing: 2, textTransform: 'uppercase' }}>

        </div>
      )}

      {/* ── Bottom bar ── */}
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0,
        borderTop: '1px solid rgba(255,255,255,0.05)',
        padding: '8px 16px',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12,
        flexWrap: 'wrap',
      }}>
        {typeof pausedSec === 'number' && Number.isFinite(pausedSec) && pausedSec > 0 && (
          <span style={{
            color: '#e5a93c',
            fontSize: 11,
            fontWeight: 700,
            fontVariantNumeric: 'tabular-nums',
            background: 'rgba(229,169,60,0.1)',
            border: '1px solid rgba(229,169,60,0.25)',
            padding: '2px 8px',
            borderRadius: 6,
          }}>
            Timer Held · {fmtHeldClock(pausedSec)}
          </span>
        )}
        <span style={{ color: '#8f8478', fontSize: 11 }}>
          {feedOffline
            ? 'Live video feed stopped — auto-resuming from here when next stream starts'
            : streamingEnabled
              ? 'Stream ON hai — video feed connect ho rahi hai…'
              : 'Admin stream shuru karenge tab live aayega'}
        </span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            style={{
              background: 'rgba(255,255,255,0.08)',
              border: '1px solid rgba(255,255,255,0.16)',
              color: '#f3ece0',
              fontSize: 11,
              fontWeight: 600,
              padding: '3px 10px',
              borderRadius: 6,
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        )}
      </div>

      <style>{`
        @keyframes iplFlash {
          0%   { opacity: 0; }
          8%   { opacity: 1; }
          70%  { opacity: 1; }
          100% { opacity: 0; }
        }
        @keyframes iplNumPop {
          0%   { opacity: 0; transform: scale(2.5) rotate(-6deg); filter: blur(8px); }
          50%  { opacity: 1; transform: scale(0.92) rotate(1deg); filter: blur(0); }
          70%  { transform: scale(1.04); }
          100% { transform: scale(1) rotate(0deg); }
        }
        @keyframes iplSubRise {
          from { opacity: 0; transform: translateY(16px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes iplSwoosh {
          from { transform: translateX(-100%); opacity: 0; }
          to   { transform: translateX(100%);  opacity: 1; }
        }
        @keyframes pulseDot {
          0%,100% { transform: scale(1);   opacity: 1; }
          50%     { transform: scale(1.6); opacity: 0.4; }
        }
      `}</style>
    </div>
  );
}
