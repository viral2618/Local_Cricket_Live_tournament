'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { acquireMatchSocket, releaseMatchSocket } from '@/hooks/useLiveScore';
import DrsFloatingPreview from '@/components/DrsFloatingPreview';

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
  ytVideoId?: string | null;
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
    const startSec = Math.max(0, Math.floor(review.ytSeconds) - 5);
    return { startSec, endSec: startSec + 10 };
  }
  return null;
}

export default function DrsOverlay({ matchId, hasRightRail = false }: { matchId: string; hasRightRail?: boolean }) {
  const [state, setState] = useState<DrsStatePublic | null>(null);
  const [myVotes, setMyVotes] = useState<Record<string, 'out' | 'not_out'>>({});
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoReplayedIdRef = useRef<string | null>(null);
  const mainPlayerReplayedRef = useRef(false);

  useEffect(() => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) return;
    const socket = acquireMatchSocket(matchId);

    const onState = (next: DrsStatePublic) => {
      if (!next || next.matchId !== matchId) return;
      setState(next);
      if (next.active?.phase === 'reviewing') {
        setDismissedId(null);
        if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
        // Only auto-seek the main player when there is no YouTube clip ID for the floating PiP monitor
        if (autoReplayedIdRef.current !== next.active.id) {
          autoReplayedIdRef.current = next.active.id;
          const win = resolveReviewWindow(next.active);
          if (win && !next.active.ytVideoId) {
            mainPlayerReplayedRef.current = true;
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
        if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
        const decidedId = next.active.id;
        dismissTimerRef.current = setTimeout(() => {
          setDismissedId(decidedId);
          if (mainPlayerReplayedRef.current) {
            mainPlayerReplayedRef.current = false;
            dispatchReplay(matchId, 'live');
          }
        }, 7000);
      } else {
        autoReplayedIdRef.current = null;
        if (mainPlayerReplayedRef.current) {
          mainPlayerReplayedRef.current = false;
          dispatchReplay(matchId, 'live');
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

  function backToLive() {
    mainPlayerReplayedRef.current = false;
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
      <div className="absolute inset-0 z-20 flex items-center justify-center p-2 sm:p-5 bg-black/60 backdrop-blur-[2px] overflow-hidden">
        <div
          className="w-full max-w-[360px] max-h-full overflow-y-auto rounded-xl sm:rounded-2xl border shadow-[0_24px_64px_rgba(0,0,0,0.75)] text-center"
          style={{ background: cfg.bg, borderColor: cfg.border }}
        >
          <div className="h-[3px] sm:h-[4px] w-full shrink-0" style={{ background: cfg.accent }} />
          <div className="px-3.5 py-2.5 sm:px-6 sm:py-5 flex flex-col items-center gap-1 sm:gap-2">
            <span
              className="text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.16em] text-white/85"
              style={{ fontFamily: DISPLAY }}
            >
              Third Umpire · {TYPE_LABEL[active.type]}
            </span>
            <p
              className="font-bold leading-[0.98] tracking-[0.04em] break-words"
              style={{ fontFamily: DISPLAY, fontSize: 'clamp(28px, 7vw, 52px)', color: cfg.accent }}
            >
              {cfg.label}
            </p>
            <div className="mt-0.5 flex items-center justify-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] sm:text-xs font-semibold text-white/95">
              <span className="max-w-[180px] truncate">{active.reviewingTeamName}</span>
              <span aria-hidden="true">·</span>
              <span style={{ color: active.outcome === 'retained' ? '#6ee0a0' : '#ff9b8e' }}>
                {active.outcome === 'retained' ? 'REVIEW RETAINED' : 'REVIEW LOST'}
              </span>
            </div>
            {totalVotes > 0 && (
              <p className="text-[10px] sm:text-[11px] text-white/80 tabular-nums mt-0.5">
                Fan poll: {outPct}% Out · {notOutPct}% Not Out ({totalVotes})
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                setDismissedId(active.id);
                backToLive();
              }}
              className="mt-1.5 sm:mt-2.5 min-h-[32px] sm:min-h-[38px] px-4 sm:px-5 rounded-lg sm:rounded-xl bg-white/18 hover:bg-white/28 border border-white/25 text-white text-[11px] sm:text-xs font-bold cursor-pointer transition-colors"
            >
              Back to live
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Phase 1: Floating DRS Review Clip Preview + Slow-Mo Loop + Fan Poll
  return (
    <DrsFloatingPreview
      review={active}
      reviewsLeft={state?.reviewsLeft}
      mode="viewer"
      hasRightRail={hasRightRail}
      myVote={myVote}
      onVote={vote}
      onDismiss={() => setDismissedId(active.id)}
      onReplayMainPlayer={(startSec, endSec, rate) => {
        mainPlayerReplayedRef.current = true;
        dispatchReplay(matchId, 'clip', {
          startSec,
          endSec,
          rate,
          loop: true,
          unified: false,
        });
      }}
      onBackToLive={backToLive}
    />
  );
}
