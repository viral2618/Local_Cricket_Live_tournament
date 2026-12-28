'use client';

import { useEffect, useRef, useState } from 'react';
import { acquireMatchSocket, releaseMatchSocket } from '@/hooks/useLiveScore';
import { DrsDecisionCard, type DrsDecision, type DrsReviewType, type DrsStatePublic } from '@/components/DrsOverlay';
import DrsFloatingPreview from '@/components/DrsFloatingPreview';

interface Props {
  matchId: string;
  teamHome: string;
  teamAway: string;
  battingTeam?: string;
  hasBatterPrompt?: boolean;
  hasWicketModal?: boolean;
  lastBallWasWicket?: boolean;
  canUndo?: boolean;
  lastBallYtSeconds?: number | null;
  lastWicketYtSeconds?: number | null;
  currentStreamYtSeconds?: number | null;
  ytVideoId?: string;
  lastBallLabel?: string;
  onRevertWicketForDrs?: (reason?: string) => void;
  onCloseWicketPrompts?: () => void;
  onRecordDrsWicket?: (kind: 'run_out' | 'stumping' | 'caught' | 'lbw') => void;
}

const REVIEW_TYPES: { id: DrsReviewType; label: string }[] = [
  { id: 'run_out', label: 'Run Out' },
  { id: 'stumping', label: 'Stumping' },
  { id: 'caught', label: 'Caught' },
  { id: 'lbw', label: 'LBW' },
  { id: 'boundary', label: 'Boundary' },
];

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export default function DrsScorerPanel({
  matchId,
  teamHome,
  teamAway,
  battingTeam,
  hasBatterPrompt = false,
  hasWicketModal = false,
  lastBallWasWicket = false,
  canUndo = false,
  lastBallYtSeconds = null,
  lastWicketYtSeconds = null,
  currentStreamYtSeconds = null,
  ytVideoId = '',
  lastBallLabel = '',
  onRevertWicketForDrs,
  onCloseWicketPrompts,
  onRecordDrsWicket,
}: Props) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<DrsStatePublic | null>(null);
  const [reviewType, setReviewType] = useState<DrsReviewType>('run_out');
  const [side, setSide] = useState<'batting' | 'bowling'>('bowling');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [decisionNote, setDecisionNote] = useState('');
  const [clipOffsetSec, setClipOffsetSec] = useState(0);
  const [clipSource, setClipSource] = useState<'wicket' | 'ball' | 'now'>('wicket');
  const [dismissedDecisionId, setDismissedDecisionId] = useState<string | null>(null);

  useEffect(() => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) return;
    const s = acquireMatchSocket(matchId);

    const onState = (next: DrsStatePublic) => {
      if (next?.matchId !== matchId) return;
      setState(next);
      if (
        next.active?.phase === 'decided' &&
        typeof next.active.decidedAt === 'number' &&
        Date.now() - next.active.decidedAt > 15_000
      ) {
        setDismissedDecisionId(next.active.id);
      }
    };
    const onConnect = () => {
      s.emit('drs:state:get', { matchId });
    };
    s.on('drs:state', onState);
    s.on('connect', onConnect);
    if (s.connected) onConnect();

    return () => {
      s.off('drs:state', onState);
      s.off('connect', onConnect);
      releaseMatchSocket(matchId);
    };
  }, [matchId]);

  const prevOpenRef = useRef(false);
  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;
    setClipOffsetSec(0);
    if (lastWicketYtSeconds !== null && lastBallWasWicket) {
      setClipSource('wicket');
    } else if (lastBallYtSeconds !== null) {
      setClipSource('ball');
    } else {
      setClipSource('now');
    }
  }, [open, lastWicketYtSeconds, lastBallYtSeconds, lastBallWasWicket]);

  const homeName = teamHome || 'Home';
  const awayName = teamAway || 'Away';
  const battingSlot: 'home' | 'away' =
    battingTeam && battingTeam.toLowerCase() === awayName.toLowerCase() ? 'away' : 'home';
  const bowlingSlot: 'home' | 'away' = battingSlot === 'home' ? 'away' : 'home';
  const selectedSlot = side === 'batting' ? battingSlot : bowlingSlot;
  const selectedTeamName = selectedSlot === 'home' ? homeName : awayName;

  const active = state?.active ?? null;
  const isReviewing = active?.phase === 'reviewing';
  const reviewsLeft = state?.reviewsLeft ?? { home: 2, away: 2 };
  const totalVotes = active ? active.votes.out + active.votes.notOut : 0;
  const outPct = active && totalVotes > 0 ? Math.round((active.votes.out / totalVotes) * 100) : 50;

  const baseIncidentSec =
    clipSource === 'wicket' && lastWicketYtSeconds !== null
      ? lastWicketYtSeconds
      : clipSource === 'ball' && lastBallYtSeconds !== null
        ? lastBallYtSeconds
        : currentStreamYtSeconds;
  const selectedIncidentSec =
    typeof baseIncidentSec === 'number' && Number.isFinite(baseIncidentSec)
      ? Math.max(0, Math.round(baseIncidentSec + clipOffsetSec))
      : null;

  function triggerDrs() {
    setError('');
    setDecisionNote('');
    const incidentLabel =
      clipSource === 'wicket' && lastWicketYtSeconds !== null
        ? `Wicket clip`
        : clipSource === 'ball' && lastBallYtSeconds !== null
          ? (lastBallLabel ? `Ball: ${lastBallLabel}` : 'Last ball clip')
          : 'Appeal clip';
    const s = acquireMatchSocket(matchId);
    s.emit(
      'drs:start',
      {
        matchId,
        type: reviewType,
        reviewingSide: side,
        reviewingTeamSlot: selectedSlot,
        reviewingTeamName: selectedTeamName,
        note: note.trim(),
        ytVideoId: ytVideoId || undefined,
        incidentYtSeconds: selectedIncidentSec,
        incidentLabel,
      },
      (res: any) => {
        if (res && !res.ok) setError(res.error || 'Could not start DRS review');
        else {
          setNote('');
          setOpen(false); // Reveal the floating DRS review preview immediately
        }
      }
    );
    releaseMatchSocket(matchId);
  }

  function sendDecision(decision: DrsDecision) {
    setError('');
    setDecisionNote('');
    const activeType = active?.type ?? reviewType;
    const isDismissalReview = activeType !== 'boundary';
    const s = acquireMatchSocket(matchId);
    s.emit('drs:decision', { matchId, decision }, (res: any) => {
      if (res && !res.ok) {
        setError(res.error || 'Could not lock decision');
        return;
      }
      // Automatically clean up pending wicket modal / "who got out / new batter" prompt when DRS gives NOT OUT!
      if (decision === 'not_out' && isDismissalReview) {
        if (hasBatterPrompt && lastBallWasWicket && canUndo && onRevertWicketForDrs) {
          onRevertWicketForDrs('DRS NOT OUT — Pending wicket reverted automatically');
          setDecisionNote('NOT OUT: Pending wicket removed & batter prompt closed. Score the ball normally.');
        } else if (hasWicketModal || hasBatterPrompt) {
          onCloseWicketPrompts?.();
          setDecisionNote('NOT OUT: Wicket prompt closed — batter stays at the crease.');
        } else if (lastBallWasWicket && canUndo && onRevertWicketForDrs) {
          onRevertWicketForDrs('DRS NOT OUT — Last wicket reverted');
          setDecisionNote('NOT OUT: Last wicket reverted — batter stays at the crease.');
        } else {
          setDecisionNote('NOT OUT: No wicket — batter stays at the crease.');
        }
      } else if (decision === 'out' && isDismissalReview) {
        if (lastBallWasWicket || hasBatterPrompt) {
          setDecisionNote('OUT confirmed: Wicket stands on scorecard.');
        } else {
          setDecisionNote('OUT confirmed: Tap "Record Wicket" below to update scorecard.');
        }
      } else if (decision === 'umpires_call') {
        setDecisionNote("Umpire's Call: On-field call stands.");
      }
    });
    releaseMatchSocket(matchId);
  }

  function closeReview() {
    setDecisionNote('');
    const s = acquireMatchSocket(matchId);
    s.emit('drs:close', { matchId });
    releaseMatchSocket(matchId);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError('');
          setOpen(true);
        }}
        className={`min-h-[40px] px-3.5 rounded-xl text-[13px] font-bold border whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
          isReviewing
            ? 'bg-[var(--gc-live)] border-[var(--gc-live)] text-white'
            : 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)]/50 text-[var(--gc-ochre-ink)] hover:border-[var(--gc-ochre)]'
        }`}
      >
        {isReviewing && <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
        DRS Review
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full sm:max-w-md max-h-[90dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[var(--gc-surface)] border border-[var(--gc-border-strong)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col gap-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h3 className="text-[17px] font-bold text-[var(--gc-text)]">Third Umpire / DRS</h3>
                <p className="text-xs text-[var(--gc-text-3)] tabular-nums break-words">
                  {homeName}: {reviewsLeft.home} left · {awayName}: {reviewsLeft.away} left
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-9 h-9 shrink-0 rounded-xl bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] flex items-center justify-center cursor-pointer"
                aria-label="Close DRS panel"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            {error && (
              <p className="text-xs font-semibold text-[var(--gc-live-ink)] bg-[var(--gc-live-tint)] border border-[var(--gc-live)]/30 rounded-xl px-3 py-2">
                {error}
              </p>
            )}

            {decisionNote && (
              <div className="rounded-xl border border-[var(--gc-green)]/40 bg-[var(--gc-green-tint)] px-3 py-2.5 flex flex-col gap-2">
                <p className="text-xs font-semibold text-[var(--gc-green-ink)]">{decisionNote}</p>
                {active?.phase === 'decided' && active.decision === 'out' && active.type !== 'boundary' && !lastBallWasWicket && !hasBatterPrompt && onRecordDrsWicket && (
                  <button
                    type="button"
                    onClick={() => {
                      const kind = active.type as 'run_out' | 'stumping' | 'caught' | 'lbw';
                      onRecordDrsWicket(kind);
                      setOpen(false);
                    }}
                    className="min-h-[38px] rounded-lg bg-[#d93829] hover:brightness-110 text-white text-xs font-bold cursor-pointer"
                  >
                    Record {active.type.replace('_', ' ').toUpperCase()} Now
                  </button>
                )}
              </div>
            )}

            {!isReviewing && (!active || active.phase === 'decided') && (
              <div className="flex flex-col gap-3">
                {active?.phase === 'decided' && (
                  <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] px-3 py-2.5 flex items-center justify-between gap-2">
                    <div className="text-xs min-w-0 break-words">
                      <span className="font-bold text-[var(--gc-text)] uppercase">{active.decision?.replace('_', ' ')}</span>
                      <span className="text-[var(--gc-text-3)]">
                        {' · '}{active.outcome === 'retained' ? 'Retained' : 'Lost'}
                        {active.decision === 'not_out'
                          ? ' · Batter NOT OUT'
                          : active.decision === 'out'
                            ? ' · Batter OUT'
                            : ' · On-field call stands'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={closeReview}
                      className="shrink-0 text-[11px] font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] px-2 py-1 rounded-md cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-[var(--gc-text-2)]">Who took the review?</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSide('bowling')}
                      className={`min-h-[44px] rounded-xl border text-xs font-bold px-2.5 py-2 leading-tight break-words [overflow-wrap:anywhere] cursor-pointer transition-colors ${
                        side === 'bowling'
                          ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]'
                          : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)]'
                      }`}
                    >
                      Bowling ({bowlingSlot === 'home' ? homeName : awayName})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSide('batting')}
                      className={`min-h-[44px] rounded-xl border text-xs font-bold px-2.5 py-2 leading-tight break-words [overflow-wrap:anywhere] cursor-pointer transition-colors ${
                        side === 'batting'
                          ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]'
                          : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)]'
                      }`}
                    >
                      Batting ({battingSlot === 'home' ? homeName : awayName})
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-[var(--gc-text-2)]">Check type</span>
                  <div className="flex flex-wrap gap-1.5">
                    {REVIEW_TYPES.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setReviewType(t.id)}
                        className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          reviewType === t.id
                            ? 'bg-[var(--gc-brand)] border-[var(--gc-brand)] text-[var(--gc-brand-on)]'
                            : 'bg-[var(--gc-raised)] border-[var(--gc-border)] text-[var(--gc-text-2)]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Exact Replay Clip Anchor */}
                <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between flex-wrap gap-x-2 gap-y-1">
                    <span className="text-[11px] font-semibold text-[var(--gc-text-2)]">Replay clip moment</span>
                    <span className="text-[11px] font-mono font-bold text-[var(--gc-ochre-ink)] tabular-nums whitespace-nowrap">
                      {selectedIncidentSec !== null
                        ? `${fmtSec(Math.max(0, selectedIncidentSec - 5))} → ${fmtSec(Math.max(0, selectedIncidentSec - 5) + 10)}`
                        : 'Stream clock unsynced'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {lastWicketYtSeconds !== null && (
                      <button
                        type="button"
                        onClick={() => { setClipSource('wicket'); setClipOffsetSec(0); }}
                        className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap cursor-pointer ${
                          clipSource === 'wicket'
                            ? 'bg-[var(--gc-live-tint)] border-[var(--gc-live)] text-[var(--gc-live-ink)]'
                            : 'bg-[var(--gc-surface)] border-[var(--gc-border)] text-[var(--gc-text-2)]'
                        }`}
                      >
                        Last Wicket ({fmtSec(lastWicketYtSeconds)})
                      </button>
                    )}
                    {lastBallYtSeconds !== null && (
                      <button
                        type="button"
                        onClick={() => { setClipSource('ball'); setClipOffsetSec(0); }}
                        className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap cursor-pointer ${
                          clipSource === 'ball'
                            ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]'
                            : 'bg-[var(--gc-surface)] border-[var(--gc-border)] text-[var(--gc-text-2)]'
                        }`}
                      >
                        Last Ball ({fmtSec(lastBallYtSeconds)})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => { setClipSource('now'); setClipOffsetSec(-10); }}
                      className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap cursor-pointer ${
                        clipSource === 'now'
                          ? 'bg-[var(--gc-text)] text-[var(--gc-bg)] border-[var(--gc-text)]'
                          : 'bg-[var(--gc-surface)] border-[var(--gc-border)] text-[var(--gc-text-2)]'
                      }`}
                    >
                      Appeal (-10s)
                    </button>
                    {selectedIncidentSec !== null && (
                      <div className="flex items-center gap-1 ml-auto shrink-0">
                        <button
                          type="button"
                          onClick={() => setClipOffsetSec((v) => v - 5)}
                          className="min-h-[30px] px-2.5 rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)] text-[11px] font-bold text-[var(--gc-text)] cursor-pointer"
                        >
                          -5s
                        </button>
                        <button
                          type="button"
                          onClick={() => setClipOffsetSec((v) => v + 5)}
                          className="min-h-[30px] px-2.5 rounded-lg bg-[var(--gc-surface)] border border-[var(--gc-border)] text-[11px] font-bold text-[var(--gc-text)] cursor-pointer"
                        >
                          +5s
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={120}
                  placeholder="Optional note (e.g. Direct hit at bowler end)"
                  className="min-h-[40px] rounded-xl bg-[var(--gc-glass-field)] border border-[var(--gc-border)] px-3 text-sm text-[var(--gc-text)] placeholder-[var(--gc-text-3)] outline-none focus:border-[var(--gc-ochre)]"
                />

                <button
                  type="button"
                  onClick={triggerDrs}
                  disabled={reviewType !== 'boundary' && reviewsLeft[selectedSlot] <= 0}
                  className="w-full min-h-[46px] rounded-xl bg-[var(--gc-live)] hover:brightness-110 disabled:opacity-40 text-white font-bold text-sm cursor-pointer transition-all"
                >
                  Send to Third Umpire
                </button>
              </div>
            )}

            {isReviewing && active && (
              <div className="flex flex-col gap-3">
                <div className="rounded-xl border border-[var(--gc-ochre)]/40 bg-[var(--gc-ochre-tint)] p-3 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between flex-wrap gap-x-2 gap-y-0.5 text-xs font-bold text-[var(--gc-ochre-ink)]">
                    <span className="uppercase">{active.type.replace('_', ' ')}</span>
                    <span className="break-words min-w-0">{active.reviewingTeamName}</span>
                  </div>
                  {typeof active.clipStartSec === 'number' && typeof active.clipEndSec === 'number' && (
                    <p className="text-[11px] font-mono text-[var(--gc-text-2)] tabular-nums">
                      Clip playing: {fmtSec(active.clipStartSec)} → {fmtSec(active.clipEndSec)}
                    </p>
                  )}
                  <p className="text-xs text-[var(--gc-text-2)] tabular-nums">
                    Live fan poll: {outPct}% Out · {100 - outPct}% Not Out ({totalVotes} votes)
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => sendDecision('out')}
                    className="min-h-[48px] px-1.5 py-1.5 rounded-xl bg-[#d93829] hover:brightness-110 text-white font-bold text-xs sm:text-sm cursor-pointer"
                  >
                    OUT
                  </button>
                  <button
                    type="button"
                    onClick={() => sendDecision('not_out')}
                    className="min-h-[48px] px-1.5 py-1.5 rounded-xl bg-[#1a8a56] hover:brightness-110 text-white font-bold text-xs sm:text-sm cursor-pointer"
                  >
                    NOT OUT
                  </button>
                  <button
                    type="button"
                    onClick={() => sendDecision('umpires_call')}
                    className="min-h-[48px] px-1.5 py-1.5 rounded-xl bg-[#e8b62c] hover:brightness-110 text-[#111524] font-bold text-[11px] sm:text-xs cursor-pointer leading-tight"
                  >
                    Umpire&apos;s Call
                  </button>
                </div>

                <button
                  type="button"
                  onClick={closeReview}
                  className="w-full min-h-[38px] rounded-xl border border-[var(--gc-border)] text-xs font-semibold text-[var(--gc-text-3)] hover:text-[var(--gc-text)] cursor-pointer"
                >
                  Cancel review
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Floating DRS clip preview monitor for Admin/Scorer during active review */}
      {isReviewing && active && (
        <DrsFloatingPreview
          review={active}
          reviewsLeft={reviewsLeft}
          mode="scorer"
          hasRightRail={false}
          fallbackYtVideoId={ytVideoId}
          onDecision={sendDecision}
          onCancel={closeReview}
        />
      )}

      {/* Unified animated DRS Decision Card for Admin/Scorer right after decision locks */}
      {active?.phase === 'decided' && active.decision && active.id !== dismissedDecisionId && !open && (
        <div
          className="fixed inset-0 z-[195] flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
          onClick={() => setDismissedDecisionId(active.id)}
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-[360px]">
            <DrsDecisionCard
              review={active}
              audience="scorer"
              primaryLabel="Continue scoring"
              onPrimary={() => setDismissedDecisionId(active.id)}
            />
          </div>
        </div>
      )}
    </>
  );
}
