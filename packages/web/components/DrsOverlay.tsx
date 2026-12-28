'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { acquireMatchSocket, releaseMatchSocket } from '@/hooks/useLiveScore';
import { useAuthStore } from '@/store/authStore';
import { CompletionCheckmark } from '@/components/Ui';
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

function resolveReviewWindow(review: DrsReviewPublic | null): { startSec: number; endSec: number; exactSec: number } | null {
  if (!review) return null;
  const hasExact = typeof review.ytSeconds === 'number' && Number.isFinite(review.ytSeconds) && review.ytSeconds >= 0;
  if (
    typeof review.clipStartSec === 'number' &&
    typeof review.clipEndSec === 'number' &&
    Number.isFinite(review.clipStartSec) &&
    Number.isFinite(review.clipEndSec) &&
    review.clipEndSec > review.clipStartSec
  ) {
    const startSec = Math.max(0, Math.floor(review.clipStartSec));
    const endSec = Math.ceil(review.clipEndSec);
    const exactSec = hasExact ? Math.max(0, Math.floor(review.ytSeconds!)) : Math.round((startSec + endSec) / 2);
    return { startSec, endSec, exactSec };
  }
  if (hasExact) {
    const exactSec = Math.max(0, Math.floor(review.ytSeconds!));
    const startSec = Math.max(0, exactSec - 5);
    return { startSec, endSec: startSec + 10, exactSec };
  }
  return null;
}

/** Shared animated Third Umpire Decision Card rendered for BOTH admins and users. */
export function DrsDecisionCard({
  review,
  primaryLabel = 'Back to live',
  onPrimary,
  audience = 'viewer',
}: {
  review: DrsReviewPublic;
  primaryLabel?: string;
  onPrimary: () => void;
  audience?: 'viewer' | 'scorer';
}) {
  if (!review.decision) return null;
  const totalVotes = review.votes.out + review.votes.notOut;
  const outPct = totalVotes > 0 ? Math.round((review.votes.out / totalVotes) * 100) : 50;
  const notOutPct = totalVotes === 0 ? 50 : 100 - outPct;

  const cfg =
    review.decision === 'out'
      ? {
          label: 'OUT',
          bg: 'linear-gradient(140deg, rgba(138,20,24,0.97) 0%, rgba(56,10,14,0.97) 100%)',
          border: 'rgba(255,107,87,0.72)',
          accent: '#ff6b57',
        }
      : review.decision === 'not_out'
        ? {
            label: 'NOT OUT',
            bg: 'linear-gradient(140deg, rgba(14,88,58,0.97) 0%, rgba(8,40,28,0.97) 100%)',
            border: 'rgba(95,196,138,0.72)',
            accent: '#5fc48a',
          }
        : {
            label: "UMPIRE'S CALL",
            bg: 'linear-gradient(140deg, rgba(122,82,14,0.97) 0%, rgba(48,32,8,0.97) 100%)',
            border: 'rgba(243,197,58,0.72)',
            accent: '#f3c53a',
          };

  return (
    <div
      className="gc-drs-decision-card w-full max-w-[360px] max-h-full overflow-y-auto rounded-xl sm:rounded-2xl border shadow-[0_24px_64px_rgba(0,0,0,0.78)] text-center"
      style={{ background: cfg.bg, borderColor: cfg.border }}
      role="status"
      aria-live="assertive"
    >
      <div className="h-[3px] sm:h-[4px] w-full shrink-0" style={{ background: cfg.accent }} />
      <div className="px-4 py-3 sm:px-6 sm:py-5 flex flex-col items-center gap-1.5 sm:gap-2">
        <div className="flex items-center gap-2">
          <CompletionCheckmark size={18} label="Decision locked" />
          <span
            className="text-[10.5px] sm:text-[11px] font-bold uppercase tracking-[0.16em] text-white/90"
            style={{ fontFamily: DISPLAY }}
          >
            {audience === 'scorer' ? 'Decision Locked' : 'Third Umpire'} · {TYPE_LABEL[review.type]}
          </span>
        </div>
        <p
          className="font-bold leading-[0.98] tracking-[0.04em] break-words"
          style={{ fontFamily: DISPLAY, fontSize: 'clamp(28px, 7vw, 52px)', color: cfg.accent }}
        >
          {cfg.label}
        </p>
        <div className="mt-0.5 flex items-center justify-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] sm:text-xs font-semibold text-white/95">
          <span className="max-w-[180px] truncate">{review.reviewingTeamName}</span>
          <span aria-hidden="true">·</span>
          <span style={{ color: review.outcome === 'retained' ? '#6ee0a0' : '#ff9b8e' }}>
            {review.outcome === 'retained' ? 'REVIEW RETAINED' : 'REVIEW LOST'}
          </span>
        </div>
        {totalVotes > 0 && (
          <p className="text-[10.5px] sm:text-[11px] text-white/80 tabular-nums mt-0.5">
            Fan poll: {outPct}% Out · {notOutPct}% Not Out ({totalVotes})
          </p>
        )}
        <button
          type="button"
          onClick={onPrimary}
          className="mt-1.5 sm:mt-2.5 min-h-[34px] sm:min-h-[38px] px-4 sm:px-5 rounded-lg sm:rounded-xl bg-white/18 hover:bg-white/28 border border-white/25 text-white text-[11.5px] sm:text-xs font-bold cursor-pointer transition-colors"
        >
          {primaryLabel}
        </button>
      </div>
    </div>
  );
}

export default function DrsOverlay({ matchId, hasRightRail = false }: { matchId: string; hasRightRail?: boolean }) {
  const userRole = useAuthStore((s) => s.user?.role || '');
  const isAdminOrScorer = userRole === 'admin' || userRole === 'co-streamer';

  const [state, setState] = useState<DrsStatePublic | null>(null);
  const [myVotes, setMyVotes] = useState<Record<string, 'out' | 'not_out'>>({});
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [stagePaused, setStagePaused] = useState(true);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoPausedIdRef = useRef<string | null>(null);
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
        // Immediately pause the main watch player at the EXACT event timestamp for both admins and users
        if (autoPausedIdRef.current !== next.active.id) {
          autoPausedIdRef.current = next.active.id;
          const win = resolveReviewWindow(next.active);
          if (win) {
            mainPlayerReplayedRef.current = true;
            setStagePaused(true);
            dispatchReplay(matchId, 'freeze', {
              seconds: win.exactSec,
              unified: true,
            });
          }
        }
      } else if (next.active?.phase === 'decided') {
        if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
        const decidedId = next.active.id;
        const ageMs =
          typeof next.active.decidedAt === 'number' ? Date.now() - next.active.decidedAt : 0;
        if (ageMs >= 15_000) {
          setDismissedId(decidedId);
          return;
        }
        const remainingMs = Math.max(1000, Math.min(9000, 15_000 - ageMs));
        dismissTimerRef.current = setTimeout(() => {
          setDismissedId(decidedId);
          if (mainPlayerReplayedRef.current) {
            mainPlayerReplayedRef.current = false;
            dispatchReplay(matchId, 'live');
          }
        }, remainingMs);
      } else {
        if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
        autoPausedIdRef.current = null;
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

  function sendAdminDecision(decision: DrsDecision) {
    if (!active || !isAdminOrScorer) return;
    const socket = acquireMatchSocket(matchId);
    socket.emit('drs:decision', { matchId, decision });
    releaseMatchSocket(matchId);
  }

  function cancelAdminReview() {
    if (!isAdminOrScorer) return;
    const socket = acquireMatchSocket(matchId);
    socket.emit('drs:close', { matchId });
    releaseMatchSocket(matchId);
  }

  function backToLive() {
    mainPlayerReplayedRef.current = false;
    setStagePaused(false);
    dispatchReplay(matchId, 'live');
  }

  function toggleStagePause() {
    const next = !stagePaused;
    setStagePaused(next);
    dispatchReplay(matchId, next ? 'pause' : 'play');
  }

  // Phase 2: Big animated TV Decision Card (for BOTH admins & users)
  if (active.phase === 'decided' && active.decision) {
    return (
      <div className="absolute inset-0 z-20 flex items-center justify-center p-2 sm:p-5 bg-black/60 backdrop-blur-[2px] overflow-hidden">
        <DrsDecisionCard
          review={active}
          audience={isAdminOrScorer ? 'scorer' : 'viewer'}
          primaryLabel="Back to live"
          onPrimary={() => {
            setDismissedId(active.id);
            backToLive();
          }}
        />
      </div>
    );
  }

  // Phase 1: Interactive Freeze-Frame Bar on Watch Stage + Floating DRS Review Preview (admin decisions + fan poll)
  return (
    <>
      {clipWin && (
        <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-between gap-2 px-2.5 sm:px-4 py-2 bg-gradient-to-t from-black/92 via-black/78 to-transparent flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[#d93829] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-white shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
              {stagePaused ? 'DRS Paused' : 'DRS Replay'}
            </span>
            <span className="text-[11px] font-mono font-bold text-[#f3c53a] tabular-nums truncate">
              {TYPE_LABEL[active.type]} · {fmtSec(clipWin.exactSec)}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={toggleStagePause}
              className="h-7 px-2.5 rounded-md bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[10.5px] font-bold cursor-pointer"
            >
              {stagePaused ? 'Play' : 'Pause'}
            </button>
            <button
              type="button"
              onClick={() => dispatchReplay(matchId, 'nudge', { deltaSec: -1 })}
              className="h-7 px-2 rounded-md bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[10.5px] font-bold cursor-pointer tabular-nums"
              title="Back 1 second"
            >
              -1s
            </button>
            <button
              type="button"
              onClick={() => dispatchReplay(matchId, 'nudge', { deltaSec: 1 })}
              className="h-7 px-2 rounded-md bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[10.5px] font-bold cursor-pointer tabular-nums"
              title="Forward 1 second"
            >
              +1s
            </button>
            <button
              type="button"
              onClick={() => {
                setStagePaused(false);
                dispatchReplay(matchId, 'clip', {
                  startSec: clipWin.startSec,
                  endSec: clipWin.endSec,
                  rate: 0.5,
                  loop: true,
                  unified: true,
                });
              }}
              className="h-7 px-2.5 rounded-md bg-[#f3c53a] hover:brightness-110 text-[#111524] text-[10.5px] font-bold cursor-pointer"
            >
              0.5x Clip
            </button>
            <button
              type="button"
              onClick={backToLive}
              className="h-7 px-2.5 rounded-md bg-white/15 hover:bg-white/25 border border-white/25 text-[#ff9b8e] text-[10.5px] font-bold cursor-pointer"
            >
              Live
            </button>
          </div>
        </div>
      )}

      <DrsFloatingPreview
        review={active}
        reviewsLeft={state?.reviewsLeft}
        mode={isAdminOrScorer ? 'scorer' : 'viewer'}
        hasRightRail={hasRightRail}
        myVote={myVote}
        onVote={vote}
        onDecision={isAdminOrScorer ? sendAdminDecision : undefined}
        onCancel={isAdminOrScorer ? cancelAdminReview : undefined}
        onDismiss={() => setDismissedId(active.id)}
        onReplayMainPlayer={(startSec, endSec, rate) => {
          mainPlayerReplayedRef.current = true;
          setStagePaused(false);
          dispatchReplay(matchId, 'clip', {
            startSec,
            endSec,
            rate,
            loop: true,
            unified: true,
          });
        }}
        onBackToLive={backToLive}
      />
    </>
  );
}
