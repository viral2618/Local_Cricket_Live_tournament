'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveScore } from '@/hooks/useLiveScore';
import type { ReplayUnlockState } from '@/lib/replayUnlock';

const DISPLAY = 'var(--font-gc-display), "Barlow Condensed", "Arial Narrow", sans-serif';

const EVENTS: Record<string, { label: string; sub: string; color: string; bg: string }> = {
  '0':  { label: '0',  sub: 'DOT BALL',     color: '#b8ac9c', bg: 'rgba(20,20,28,0.96)' },
  '1':  { label: '1',  sub: '1 RUN',        color: '#ffffff', bg: 'rgba(12,22,52,0.96)' },
  '2':  { label: '2',  sub: '2 RUNS',       color: '#ffffff', bg: 'rgba(12,22,52,0.96)' },
  '3':  { label: '3',  sub: '3 RUNS',       color: '#ffffff', bg: 'rgba(12,22,52,0.96)' },
  '4':  { label: '4',  sub: 'FOUR!',        color: '#f3c53a', bg: 'rgba(32,18,6,0.96)'  },
  '6':  { label: '6',  sub: 'SIX! MAXIMUM', color: '#4ade80', bg: 'rgba(6,28,14,0.96)'  },
  'W':  { label: 'W',  sub: 'WICKET!',      color: '#ff6b57', bg: 'rgba(42,8,8,0.96)'   },
  'WD': { label: 'WD', sub: 'WIDE BALL',    color: '#f3c53a', bg: 'rgba(35,28,6,0.96)'  },
  'NB': { label: 'NB', sub: 'NO BALL',      color: '#fb923c', bg: 'rgba(40,18,6,0.96)'  },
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
  mode,
  replayUnlock = null,
  onRetry,
}: {
  matchTitle?: string;
  matchId: string;
  streamingEnabled?: boolean;
  feedOffline?: boolean;
  pausedSec?: number | null;
  mode?: 'intro' | 'ended' | 'paused';
  replayUnlock?: ReplayUnlockState | null;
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
      setAnimKey((k) => k + 1);
      timer.current = setTimeout(() => setEvent(null), 2200);
    }
    prevBalls.current = curr;
  }, [score?.lastBalls]); // eslint-disable-line

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const resolvedMode: 'intro' | 'ended' | 'paused' =
    mode ?? (feedOffline ? 'ended' : streamingEnabled ? 'intro' : 'paused');

  const teamA = matchTitle?.split(/\s+vs\.?\s+/i)[0]?.trim() || '';
  const teamB = matchTitle?.split(/\s+vs\.?\s+/i)[1]?.split(' - ')[0]?.trim() || '';
  const cfg = event ? (EVENTS[event] ?? { label: event, sub: '', color: '#fff', bg: 'rgba(10,14,26,0.96)' }) : null;

  const badgeLabel =
    resolvedMode === 'ended'
      ? 'Stream Ended'
      : resolvedMode === 'intro'
        ? 'Live Soon'
        : feedOffline
          ? 'Broadcast Paused'
          : 'Waiting for Stream';

  const badgeColor =
    resolvedMode === 'ended'
      ? '#f87171'
      : resolvedMode === 'intro' || feedOffline
        ? '#f3c53a'
        : '#94a3b8';

  const headline =
    resolvedMode === 'ended'
      ? 'Thanks for Watching'
      : resolvedMode === 'intro'
        ? 'GullyCast Broadcast'
        : feedOffline
          ? 'Stream Paused'
          : 'Wait for Stream Setup';

  const showReplayCountdown = resolvedMode === 'ended' && Boolean(replayUnlock?.locked);
  const unlockClock = useMemo(() => {
    if (!replayUnlock?.unlockAtMs) return '';
    try {
      return new Intl.DateTimeFormat(undefined, {
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date(replayUnlock.unlockAtMs));
    } catch {
      return '';
    }
  }, [replayUnlock?.unlockAtMs]);

  const subline =
    resolvedMode === 'ended'
      ? showReplayCountdown
        ? 'Live broadcast has ended. Full match replay unlocks publicly 3 hours after finish.'
        : 'Live broadcast has ended. Scoreboard & highlights remain available below.'
      : resolvedMode === 'intro'
        ? 'Connecting your live feed — stay tuned, broadcast begins shortly.'
        : feedOffline
          ? 'Broadcast is paused or reconnecting. Live video will resume automatically.'
          : 'Admin has not started the live stream yet. Video will start automatically.';

  return (
    <div className="relative w-full aspect-video rounded-2xl overflow-hidden border border-white/10 bg-[#090d1a] flex flex-col items-center justify-center select-none">
      {/* Real GullyCast stadium dusk backdrop */}
      <img
        src="/splash/stadium-dusk-wide.webp"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover opacity-35 scale-[1.03]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#060912] via-[#090d1a]/75 to-[#060912]/85"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[300px] sm:w-[440px] h-[300px] sm:h-[440px] rounded-full opacity-25 blur-3xl animate-pulse"
        style={{
          background:
            resolvedMode === 'ended'
              ? 'radial-gradient(circle, rgba(248,113,113,0.45) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(243,197,58,0.45) 0%, transparent 70%)',
        }}
      />

      {/* Top matchup strip */}
      <div className="absolute top-0 inset-x-0 z-10 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 border-b border-white/8 bg-black/35 backdrop-blur-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate text-white font-bold text-xs sm:text-sm tracking-wide">
            {teamA || 'Team A'}
          </span>
          <span className="text-[10px] font-bold tracking-[0.2em] text-white/45 shrink-0">VS</span>
          <span className="truncate text-white font-bold text-xs sm:text-sm tracking-wide">
            {teamB || 'Team B'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className="w-2 h-2 rounded-full animate-pulse"
            style={{ background: badgeColor }}
          />
          <span
            className="text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.14em]"
            style={{ color: badgeColor }}
          >
            {badgeLabel}
          </span>
        </div>
      </div>

      {/* Center: Live Ball Event Flash OR Branded GullyCast Intro/End Slate */}
      {cfg ? (
        <div
          key={animKey}
          className="relative z-20 flex flex-col items-center justify-center pointer-events-none"
        >
          <div
            className="absolute inset-0 -z-10"
            style={{ background: cfg.bg }}
          />
          <span
            className="font-black leading-none tracking-tight"
            style={{
              fontSize: 'clamp(82px, 16vw, 132px)',
              color: cfg.color,
              fontFamily: DISPLAY,
              textShadow: `0 0 48px ${cfg.color}aa`,
            }}
          >
            {cfg.label}
          </span>
          <span
            className="mt-1 text-white font-extrabold uppercase tracking-[0.24em]"
            style={{ fontSize: 'clamp(12px, 2vw, 17px)' }}
          >
            {cfg.sub}
          </span>
        </div>
      ) : (
        <div className="relative z-10 flex flex-col items-center text-center px-5 max-w-[460px]">
          <img
            src="/gullycast-logo.svg"
            alt="GullyCast"
            className="h-9 sm:h-12 w-auto mb-3 drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)]"
          />
          <h3
            className="text-[24px] sm:text-[34px] leading-none font-bold uppercase tracking-[0.04em] text-white"
            style={{ fontFamily: DISPLAY }}
          >
            {headline}
          </h3>
          <p className="mt-2 text-[11.5px] sm:text-[13px] text-white/75 leading-relaxed max-w-[380px]">
            {subline}
          </p>
          {showReplayCountdown && replayUnlock && (
            <div className="mt-4 flex flex-col items-center gap-2">
              <div
                aria-label="Full replay unlock countdown"
                className="flex items-center justify-center gap-2 sm:gap-2.5"
              >
                {[
                  { label: 'HRS', value: replayUnlock.hours },
                  { label: 'MIN', value: replayUnlock.minutes },
                  { label: 'SEC', value: replayUnlock.seconds },
                ].map((unit, idx) => (
                  <div key={unit.label} className="flex items-center gap-2 sm:gap-2.5">
                    {idx > 0 && (
                      <span
                        className="font-bold text-lg text-white/35"
                        style={{ fontFamily: DISPLAY }}
                        aria-hidden="true"
                      >
                        :
                      </span>
                    )}
                    <div className="flex min-w-[54px] flex-col items-center rounded-xl border border-white/15 bg-[#121830]/90 px-2.5 py-1.5 sm:min-w-[64px]">
                      <span
                        className="text-2xl sm:text-[26px] font-bold leading-none tabular-nums text-[#f3c53a]"
                        style={{ fontFamily: DISPLAY }}
                      >
                        {String(unit.value).padStart(2, '0')}
                      </span>
                      <span className="mt-0.5 text-[9px] font-bold tracking-[0.14em] text-white/60">
                        {unit.label}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              {unlockClock && (
                <p className="text-[10.5px] font-medium text-[#f3c53a]/85">
                  Auto-opens publicly around {unlockClock}
                </p>
              )}
            </div>
          )}
          {resolvedMode === 'intro' && (
            <div className="mt-4 flex items-center gap-1" aria-hidden="true">
              <span className="w-1 h-3 rounded-full bg-[#f3c53a] animate-bounce" style={{ animationDelay: '0ms' }} />
              <span className="w-1 h-5 rounded-full bg-[#f3c53a] animate-bounce" style={{ animationDelay: '120ms' }} />
              <span className="w-1 h-4 rounded-full bg-[#f3c53a] animate-bounce" style={{ animationDelay: '240ms' }} />
              <span className="w-1 h-2.5 rounded-full bg-[#f3c53a] animate-bounce" style={{ animationDelay: '360ms' }} />
            </div>
          )}
        </div>
      )}

      {/* Bottom status bar */}
      <div className="absolute bottom-0 inset-x-0 z-10 border-t border-white/8 bg-black/45 backdrop-blur-xs px-3 sm:px-4 py-2 flex items-center justify-center gap-2.5 flex-wrap">
        {typeof pausedSec === 'number' && Number.isFinite(pausedSec) && pausedSec > 0 && (
          <span className="text-[10.5px] font-bold font-mono tabular-nums text-[#f3c53a] bg-[#f3c53a]/12 border border-[#f3c53a]/30 px-2 py-0.5 rounded-md">
            Held · {fmtHeldClock(pausedSec)}
          </span>
        )}
        <span className="text-[10.5px] sm:text-[11px] text-white/65 tracking-wide tabular-nums">
          {resolvedMode === 'ended'
            ? showReplayCountdown && replayUnlock
              ? `GullyCast · Public replay unlocks in ${replayUnlock.shortLabel}`
              : 'GullyCast · Auto-resumes if broadcast restarts'
            : resolvedMode === 'intro'
              ? 'GullyCast · Setting up live video feed…'
              : 'GullyCast · Waiting for stream to set up'}
        </span>
        {onRetry && !showReplayCountdown && (
          <button
            type="button"
            onClick={onRetry}
            className="rounded-md bg-white/12 hover:bg-white/22 border border-white/20 text-white text-[11px] font-semibold px-2.5 py-0.5 cursor-pointer transition-colors"
          >
            Retry
          </button>
        )}
      </div>
    </div>
  );
}
