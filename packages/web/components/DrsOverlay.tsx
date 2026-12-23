'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { acquireMatchSocket, releaseMatchSocket } from '@/hooks/useLiveScore';

export type DrsReviewType = 'run_out' | 'stumping' | 'caught' | 'lbw' | 'boundary';
export type DrsDecision = 'out' | 'not_out' | 'umpires_call';

export interface DrsReviewPublic {
  id: string;
  matchId: string;
  type: DrsReviewType;
  reviewingSide: 'batting' | 'bowling';
  reviewingTeamSlot: 'home' | 'away';
  reviewingTeamName: string;
  note: string;
  ytSeconds: number | null;
  clipStartSec?: number | null;
  clipEndSec?: number | null;
  incidentLabel?: string;
  startedAt: number;
  phase: 'reviewing' | 'decided';
  votes: { out: number; notOut: number };
  decision?: DrsDecision;
  outcome?: 'retained' | 'lost';
  decidedAt?: number;
}

export interface DrsStatePublic {
  matchId: string;
  reviewsLeft: { home: number; away: number };
  active: DrsReviewPublic | null;
  history: DrsReviewPublic[];
}

const DISPLAY = 'var(--font-gc-display), "Barlow Condensed", "Arial Narrow", sans-serif';

const TYPE_LABEL: Record<DrsReviewType, string> = {
  run_out: 'RUN OUT',
  stumping: 'STUMPING',
  caught: 'CAUGHT',
  lbw: 'LBW',
  boundary: 'BOUNDARY CHECK',
};

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function getVoterId(): string {
  if (typeof window === 'undefined') return 'guest';
  const key = 'gc_drs_voter_id';
  let id = window.localStorage.getItem(key);
  if (!id) {
    id = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    try { window.localStorage.setItem(key, id); } catch {}
  }
  return id;
}

function dispatchReplay(matchId: string, action: string, extra?: Record<string, number | boolean>) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('gc:player-replay', { detail: { matchId, action, ...(extra || {}) } }));
}

function resolveReviewWindow(review: DrsReviewPublic | null): { startSec: number; endSec: number } | null {
  if (!review) return null;
  if (
    typeof review.clipStartSec === 'number' &&
    typeof review.clipEndSec === 'number' &&
    Number.isFinite(review.clipStartSec) &&
    Number.isFinite(review.clipEndSec) &&
    review.clipEndSec > review.clipStartSec
  ) {
    return {
      startSec: Math.max(0, Math.floor(review.clipStartSec)),
      endSec: Math.ceil(review.clipEndSec),
    };
  }
  if (typeof review.ytSeconds === 'number' && Number.isFinite(review.ytSeconds) && review.ytSeconds >= 0) {
    const startSec = Math.max(0, Math.floor(review.ytSeconds) - 6);
    return { startSec, endSec: startSec + 10 };
  }
  return null;
}

export default function DrsOverlay({ matchId }: { matchId: string }) {
  const [state, setState] = useState<DrsStatePublic | null>(null);
  const [myVotes, setMyVotes] = useState<Record<string, 'out' | 'not_out'>>({});
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [speed, setSpeed] = useState<number>(0.5);
  const [loopClip, setLoopClip] = useState<boolean>(true);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoReplayedIdRef = useRef<string | null>(null);
  const hadActiveRef = useRef(false);

  useEffect(() => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) return;
    const socket = acquireMatchSocket(matchId);

    const onState = (next: DrsStatePublic) => {
      if (!next || next.matchId !== matchId) return;
      setState(next);
      if (next.active?.phase === 'reviewing') {
        hadActiveRef.current = true;
        setDismissedId(null);
        if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
        // Auto-seek viewers straight to the exact incident clip window when review starts
        if (autoReplayedIdRef.current !== next.active.id) {
          autoReplayedIdRef.current = next.active.id;
          const win = resolveReviewWindow(next.active);
          if (win) {
            setSpeed(0.5);
            setLoopClip(true);
            dispatchReplay(matchId, 'clip', {
              startSec: win.startSec,
              endSec: win.endSec,
              rate: 0.5,
              loop: true,
              unified: false,
            });
          }
        }
      } else if (next.active?.phase === 'decided') {
        hadActiveRef.current = true;
        if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
        const decidedId = next.active.id;
        dismissTimerRef.current = setTimeout(() => {
          setDismissedId(decidedId);
          hadActiveRef.current = false;
          dispatchReplay(matchId, 'live');
          setSpeed(1);
        }, 7000);
      } else {
        autoReplayedIdRef.current = null;
        if (hadActiveRef.current) {
          hadActiveRef.current = false;
          dispatchReplay(matchId, 'live');
          setSpeed(1);
        }
      }
    };

    const onConnect = () => {
      socket.emit('drs:state:get', { matchId });
    };

    socket.on('drs:state', onState);
    socket.on('connect', onConnect);
    if (socket.connected) onConnect();

    return () => {
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
      socket.off('drs:state', onState);
      socket.off('connect', onConnect);
      releaseMatchSocket(matchId);
    };
  }, [matchId]);

  const active = state?.active ?? null;
  const clipWin = useMemo(() => resolveReviewWindow(active), [active]);
  const totalVotes = active ? active.votes.out + active.votes.notOut : 0;
  const outPct = useMemo(() => {
    if (!active || totalVotes === 0) return 50;
    return Math.round((active.votes.out / totalVotes) * 100);
  }, [active, totalVotes]);
  const notOutPct = totalVotes === 0 ? 50 : 100 - outPct;

  if (!active || active.id === dismissedId) return null;

  const myVote = myVotes[active.id];

  function vote(choice: 'out' | 'not_out') {
    if (!active || active.phase !== 'reviewing') return;
    setMyVotes((prev) => ({ ...prev, [active.id]: choice }));
    const socket = acquireMatchSocket(matchId);
    socket.emit('drs:vote', {
      matchId,
      reviewId: active.id,
      vote: choice,
      voterId: getVoterId(),
    });
    releaseMatchSocket(matchId);
  }

  function setReplaySpeed(nextRate: number) {
    setSpeed(nextRate);
    dispatchReplay(matchId, 'rate', { rate: nextRate });
  }

  function toggleLoop() {
    const next = !loopClip;
    setLoopClip(next);
    dispatchReplay(matchId, 'loop', { loop: next });
  }

  function replayIncident() {
    const targetRate = speed || 0.5;
    if (clipWin) {
      dispatchReplay(matchId, 'clip', {
        startSec: clipWin.startSec,
        endSec: clipWin.endSec,
        rate: targetRate,
        loop: loopClip,
        unified: false,
      });
    } else {
      setSpeed(0.5);
      dispatchReplay(matchId, 'nudge', { deltaSec: -8 });
      dispatchReplay(matchId, 'rate', { rate: 0.5 });
      dispatchReplay(matchId, 'play');
    }
  }

  function backToLive() {
    setSpeed(1);
    dispatchReplay(matchId, 'live');
  }

  // Phase 2: Big TV Decision Plate
  if (active.phase === 'decided' && active.decision) {
    const cfg =
      active.decision === 'out'
        ? {
            label: 'OUT',
            bg: 'linear-gradient(140deg, rgba(138,20,24,0.97) 0%, rgba(56,10,14,0.97) 100%)',
            border: 'rgba(255,107,87,0.65)',
            accent: '#ff6b57',
          }
        : active.decision === 'not_out'
          ? {
              label: 'NOT OUT',
              bg: 'linear-gradient(140deg, rgba(14,88,58,0.97) 0%, rgba(8,40,28,0.97) 100%)',
              border: 'rgba(95,196,138,0.65)',
              accent: '#5fc48a',
            }
          : {
              label: "UMPIRE'S CALL",
              bg: 'linear-gradient(140deg, rgba(122,82,14,0.97) 0%, rgba(48,32,8,0.97) 100%)',
              border: 'rgba(243,197,58,0.65)',
              accent: '#f3c53a',
            };

    return (
      <div className="absolute inset-0 z-20 flex items-center justify-center p-3 sm:p-6 bg-black/55 backdrop-blur-[2px]">
        <div
          className="w-full max-w-[390px] rounded-2xl border overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.75)] text-center"
          style={{ background: cfg.bg, borderColor: cfg.border }}
        >
          <div className="h-[4px] w-full" style={{ background: cfg.accent }} />
          <div className="px-5 py-5 sm:px-6 sm:py-6 flex flex-col items-center gap-2">
            <span
              className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/80"
              style={{ fontFamily: DISPLAY }}
            >
              Third Umpire · {TYPE_LABEL[active.type]}
            </span>
            <p
              className="font-bold leading-none text-white tracking-[0.04em]"
              style={{ fontFamily: DISPLAY, fontSize: 'clamp(40px, 8vw, 58px)', color: cfg.accent }}
            >
              {cfg.label}
            </p>
            <div className="mt-1 flex items-center gap-2 text-xs font-semibold text-white/90">
              <span>{active.reviewingTeamName}</span>
              <span aria-hidden="true">·</span>
              <span style={{ color: active.outcome === 'retained' ? '#5fc48a' : '#ff8a7a' }}>
                {active.outcome === 'retained' ? 'REVIEW RETAINED' : 'REVIEW LOST'}
              </span>
            </div>
            {totalVotes > 0 && (
              <p className="text-[11px] text-white/70 tabular-nums mt-1">
                Fan poll: {outPct}% Out · {notOutPct}% Not Out ({totalVotes} votes)
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                setDismissedId(active.id);
                backToLive();
              }}
              className="mt-3 min-h-[38px] px-5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold cursor-pointer transition-colors"
            >
              Back to live
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Phase 1: Third Umpire Review in Progress + Exact Incident Clip Slow-Mo Replay + Fan Poll
  return (
    <div className="absolute inset-x-0 bottom-12 sm:bottom-14 z-20 px-2.5 sm:px-4 pointer-events-none flex justify-center">
      <div className="pointer-events-auto w-full max-w-[560px] rounded-2xl border border-[#f3c53a]/50 bg-[#090d1a]/94 backdrop-blur-md shadow-[0_18px_48px_rgba(0,0,0,0.75)] overflow-hidden">
        {/* Broadcast header */}
        <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2 bg-gradient-to-r from-[#5a1618] via-[#2a1220] to-[#0b1020] border-b border-white/10">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-[#ff5a45] animate-pulse shrink-0" />
            <span
              className="text-[12px] sm:text-[13.5px] font-bold uppercase tracking-[0.1em] text-white truncate"
              style={{ fontFamily: DISPLAY }}
            >
              Third Umpire · {TYPE_LABEL[active.type]}
            </span>
          </div>
          <span className="text-[10.5px] font-semibold text-[#f3c53a] shrink-0 whitespace-nowrap tabular-nums">
            {clipWin
              ? `${active.incidentLabel ? `${active.incidentLabel} · ` : ''}${fmtSec(clipWin.startSec)}–${fmtSec(clipWin.endSec)}`
              : `${active.reviewingTeamName} DRS`}
          </span>
        </div>

        {/* Controls + Poll body */}
        <div className="p-2.5 sm:p-3 flex flex-col gap-2.5">
          {active.note && (
            <p className="text-[11px] text-white/75 leading-snug truncate">{active.note}</p>
          )}

          {/* Exact Clip Slow-Mo Replay bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
            <button
              type="button"
              onClick={replayIncident}
              className="h-8 px-2.5 rounded-lg bg-[#f3c53a] text-[#14192d] text-[11px] font-bold shrink-0 cursor-pointer hover:brightness-110 transition-all"
            >
              {clipWin ? 'Replay Clip' : 'Replay Ball'}
            </button>
            {[0.25, 0.5, 1].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setReplaySpeed(r)}
                className={`h-8 px-2 rounded-lg text-[11px] font-bold border shrink-0 cursor-pointer transition-colors ${
                  speed === r
                    ? 'bg-white text-[#0b1020] border-white'
                    : 'bg-white/10 text-white/85 border-white/15 hover:bg-white/20'
                }`}
              >
                {r}x
              </button>
            ))}
            {clipWin && (
              <button
                type="button"
                onClick={toggleLoop}
                className={`h-8 px-2 rounded-lg text-[11px] font-bold border shrink-0 cursor-pointer transition-colors ${
                  loopClip
                    ? 'bg-[#f3c53a]/25 text-[#f3c53a] border-[#f3c53a]/60'
                    : 'bg-white/10 text-white/70 border-white/15 hover:bg-white/20'
                }`}
              >
                Loop
              </button>
            )}
            <button
              type="button"
              onClick={() => dispatchReplay(matchId, 'nudge', { deltaSec: -1 })}
              className="h-8 px-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
            >
              -1s
            </button>
            <button
              type="button"
              onClick={() => dispatchReplay(matchId, 'nudge', { deltaSec: 1 })}
              className="h-8 px-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
            >
              +1s
            </button>
            <button
              type="button"
              onClick={backToLive}
              className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[#ff8a7a] text-[11px] font-bold shrink-0 cursor-pointer ml-auto"
            >
              Live
            </button>
          </div>

          {/* Fan Poll: OUT vs NOT OUT */}
          <div className="flex flex-col gap-1.5">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => vote('out')}
                className={`h-9 rounded-xl border text-xs font-bold flex items-center justify-between px-3 cursor-pointer transition-all ${
                  myVote === 'out'
                    ? 'bg-[#e8452c] border-[#ff8a7a] text-white'
                    : 'bg-[#e8452c]/20 border-[#e8452c]/45 text-[#ffb4a8] hover:bg-[#e8452c]/35'
                }`}
              >
                <span>OUT</span>
                <span className="tabular-nums">{outPct}%</span>
              </button>
              <button
                type="button"
                onClick={() => vote('not_out')}
                className={`h-9 rounded-xl border text-xs font-bold flex items-center justify-between px-3 cursor-pointer transition-all ${
                  myVote === 'not_out'
                    ? 'bg-[#1f9d63] border-[#5fc48a] text-white'
                    : 'bg-[#1f9d63]/20 border-[#1f9d63]/45 text-[#a8f0c8] hover:bg-[#1f9d63]/35'
                }`}
              >
                <span>NOT OUT</span>
                <span className="tabular-nums">{notOutPct}%</span>
              </button>
            </div>
            <div className="h-1.5 w-full rounded-full overflow-hidden bg-white/10 flex">
              <div className="h-full bg-[#e8452c] transition-all duration-300" style={{ width: `${outPct}%` }} />
              <div className="h-full bg-[#1f9d63] transition-all duration-300" style={{ width: `${notOutPct}%` }} />
            </div>
            <div className="flex items-center justify-between text-[10.5px] text-white/60 tabular-nums">
              <span>{totalVotes === 0 ? 'Vote: What do you think?' : `${totalVotes} fan vote${totalVotes === 1 ? '' : 's'}`}</span>
              <span>{state?.reviewsLeft ? `Reviews left · H:${state.reviewsLeft.home} A:${state.reviewsLeft.away}` : ''}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
