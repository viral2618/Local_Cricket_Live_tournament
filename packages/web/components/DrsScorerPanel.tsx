'use client';

import { useEffect, useState } from 'react';
import { acquireMatchSocket, releaseMatchSocket } from '@/hooks/useLiveScore';
import type { DrsDecision, DrsReviewType, DrsStatePublic } from '@/components/DrsOverlay';

interface Props {
  matchId: string;
  teamHome: string;
  teamAway: string;
  battingTeam?: string;
}

const REVIEW_TYPES: { id: DrsReviewType; label: string }[] = [
  { id: 'run_out', label: 'Run Out' },
  { id: 'stumping', label: 'Stumping' },
  { id: 'caught', label: 'Caught' },
  { id: 'lbw', label: 'LBW' },
  { id: 'boundary', label: 'Boundary' },
];

export default function DrsScorerPanel({ matchId, teamHome, teamAway, battingTeam }: Props) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<DrsStatePublic | null>(null);
  const [reviewType, setReviewType] = useState<DrsReviewType>('run_out');
  const [side, setSide] = useState<'batting' | 'bowling'>('bowling');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) return;
    const s = acquireMatchSocket(matchId);

    const onState = (next: DrsStatePublic) => {
      if (next?.matchId === matchId) setState(next);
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

  function triggerDrs() {
    setError('');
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
      },
      (res: any) => {
        if (res && !res.ok) setError(res.error || 'Could not start DRS review');
        else setNote('');
      }
    );
    releaseMatchSocket(matchId);
  }

  function sendDecision(decision: DrsDecision) {
    setError('');
    const s = acquireMatchSocket(matchId);
    s.emit('drs:decision', { matchId, decision }, (res: any) => {
      if (res && !res.ok) setError(res.error || 'Could not lock decision');
    });
    releaseMatchSocket(matchId);
  }

  function closeReview() {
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
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-[17px] font-bold text-[var(--gc-text)]">Third Umpire / DRS</h3>
                <p className="text-xs text-[var(--gc-text-3)] tabular-nums">
                  {homeName}: {reviewsLeft.home} left · {awayName}: {reviewsLeft.away} left
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-9 h-9 rounded-xl bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] flex items-center justify-center cursor-pointer"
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

            {!isReviewing && (!active || active.phase === 'decided') && (
              <div className="flex flex-col gap-3">
                {active?.phase === 'decided' && (
                  <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] px-3 py-2.5 flex items-center justify-between gap-2">
                    <div className="text-xs">
                      <span className="font-bold text-[var(--gc-text)] uppercase">{active.decision?.replace('_', ' ')}</span>
                      <span className="text-[var(--gc-text-3)]"> · {active.outcome === 'retained' ? 'Retained' : 'Lost'} · Record ball in pad</span>
                    </div>
                    <button
                      type="button"
                      onClick={closeReview}
                      className="text-[11px] font-semibold text-[var(--gc-text-3)] hover:text-[var(--gc-text)] cursor-pointer"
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
                      className={`min-h-[42px] rounded-xl border text-xs font-bold px-2 cursor-pointer transition-colors ${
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
                      className={`min-h-[42px] rounded-xl border text-xs font-bold px-2 cursor-pointer transition-colors ${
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
                  <div className="flex items-center justify-between text-xs font-bold text-[var(--gc-ochre-ink)]">
                    <span className="uppercase">{active.type.replace('_', ' ')}</span>
                    <span>{active.reviewingTeamName}</span>
                  </div>
                  <p className="text-xs text-[var(--gc-text-2)] tabular-nums">
                    Live fan poll: {outPct}% Out · {100 - outPct}% Not Out ({totalVotes} votes)
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => sendDecision('out')}
                    className="min-h-[48px] rounded-xl bg-[#d93829] hover:brightness-110 text-white font-bold text-sm cursor-pointer"
                  >
                    OUT
                  </button>
                  <button
                    type="button"
                    onClick={() => sendDecision('not_out')}
                    className="min-h-[48px] rounded-xl bg-[#1a8a56] hover:brightness-110 text-white font-bold text-sm cursor-pointer"
                  >
                    NOT OUT
                  </button>
                  <button
                    type="button"
                    onClick={() => sendDecision('umpires_call')}
                    className="min-h-[48px] rounded-xl bg-[#c9951e] hover:brightness-110 text-[#121626] font-bold text-xs px-1 cursor-pointer leading-tight"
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
    </>
  );
}
