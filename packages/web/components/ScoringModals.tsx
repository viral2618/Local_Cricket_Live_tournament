'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  DISMISSAL_OPTIONS,
  NO_BALL_VARIANTS,
  applyDelivery,
  getDismissalMeta,
  legalBallsToOvers,
  type BatterScorecardRow,
  type BowlerScorecardRow,
  type DeliveryInput,
  type DismissalKind,
  type MatchScore,
} from '@/lib/scoring';

const REGULAR_NB_VARIANTS = [
  { code: 'NB', label: 'Foot NB', desc: 'Overstepping the crease' },
  { code: 'NB-H', label: 'Height NB', desc: 'Waist-high full toss' },
  { code: 'NB-L', label: 'Bouncer / Line', desc: 'Above shoulder / line fault' },
];

export type ExtrasModalKind = 'wide' | 'noball' | 'bye' | 'legbye' | 'penalty';

interface WicketModalProps {
  open: boolean;
  onClose: () => void;
  score: MatchScore;
  bowlingSquad: string[];
  boxCricket: boolean;
  freeHit: boolean;
  freeHitEnabled: boolean;
  initialKind?: DismissalKind;
  initialDelivery?: 'legal' | 'wide' | 'noball' | 'bye' | 'legbye';
  initialNoBallCode?: string;
  onConfirm: (input: DeliveryInput) => void;
}

export function WicketModal({
  open,
  onClose,
  score,
  bowlingSquad,
  boxCricket,
  freeHit,
  freeHitEnabled,
  initialKind = 'caught',
  initialDelivery = 'legal',
  initialNoBallCode = 'NB',
  onConfirm,
}: WicketModalProps) {
  const [kind, setKind] = useState<DismissalKind>(initialKind);
  const [outSlot, setOutSlot] = useState<'striker' | 'nonStriker'>('striker');
  const [delivery, setDelivery] = useState<'legal' | 'wide' | 'noball' | 'bye' | 'legbye'>(initialDelivery);
  const [noBallCode, setNoBallCode] = useState(initialNoBallCode);
  const [runsCompleted, setRunsCompleted] = useState(0);
  const [noBallRunSource, setNoBallRunSource] = useState<'bat' | 'bye' | 'legbye'>('bat');
  const [fielderName, setFielderName] = useState('');
  const [crossedBeforeCatch, setCrossedBeforeCatch] = useState(false);
  const [endOverride, setEndOverride] = useState<'auto' | 'striker' | 'nonStriker'>('auto');

  useEffect(() => {
    if (!open) return;
    const safeKind = freeHit && !getDismissalMeta(initialKind).allowedOnFreeHit ? 'run_out' : initialKind;
    setKind(safeKind);
    setOutSlot('striker');
    setDelivery(initialDelivery);
    setNoBallCode(initialNoBallCode || 'NB');
    setRunsCompleted(0);
    setNoBallRunSource('bat');
    setFielderName('');
    setCrossedBeforeCatch(false);
    setEndOverride('auto');
  }, [open, initialKind, initialDelivery, initialNoBallCode, freeHit]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const meta = getDismissalMeta(kind);
  const effectiveOutSlot: 'striker' | 'nonStriker' = meta.allowsBatterChoice ? outSlot : 'striker';

  // Ensure delivery stays valid for chosen dismissal type
  const validDelivery: 'legal' | 'wide' | 'noball' | 'bye' | 'legbye' = useMemo(() => {
    if (delivery === 'wide' && !meta.allowedOnWide) return 'legal';
    if (delivery === 'noball' && !meta.allowedOnNoBall) return 'legal';
    if ((delivery === 'bye' || delivery === 'legbye') && kind !== 'run_out' && kind !== 'obstructing') return 'legal';
    return delivery;
  }, [delivery, meta, kind]);

  const deliveryInput: DeliveryInput = useMemo(() => {
    const isWide = validDelivery === 'wide';
    const isNoBall = validDelivery === 'noball';
    const isBye = validDelivery === 'bye';
    const isLegBye = validDelivery === 'legbye';
    const r = meta.allowsRunsCompleted ? runsCompleted : 0;
    return {
      delivery: validDelivery,
      noBallCode: isNoBall ? noBallCode : undefined,
      batRuns: !isWide && !isBye && !isLegBye && (!isNoBall || noBallRunSource === 'bat') ? r : 0,
      extraRuns: isWide || isBye || isLegBye || (isNoBall && noBallRunSource !== 'bat') ? r : 0,
      noBallRunSource: isNoBall ? noBallRunSource : 'bat',
      dismissal: {
        kind,
        outSlot: effectiveOutSlot,
        fielderName: fielderName.trim() || undefined,
        crossedBeforeCatch: kind === 'caught' ? crossedBeforeCatch : undefined,
        newBatterSlotOverride: endOverride === 'auto' ? null : endOverride,
      },
      box: boxCricket,
      freeHitEnabled,
      freeHit,
    };
  }, [validDelivery, noBallCode, noBallRunSource, meta, runsCompleted, kind, effectiveOutSlot, fielderName, crossedBeforeCatch, endOverride, boxCricket, freeHitEnabled, freeHit]);

  const preview = useMemo(() => applyDelivery(score, deliveryInput), [score, deliveryInput]);

  if (!open) return null;

  const isInvalidOnFreeHit = freeHit && !meta.allowedOnFreeHit;
  const dismissedPreviewName = effectiveOutSlot === 'nonStriker'
    ? (score.batter2Name || 'Non-striker')
    : (score.batter1Name || 'Striker');
  const nbVariants = boxCricket ? NO_BALL_VARIANTS : REGULAR_NB_VARIANTS;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={kind === 'retired_hurt' ? 'Retire Batter' : 'Record Wicket'}
        className="w-full sm:max-w-xl max-h-[92dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] text-[var(--gc-text)] shadow-2xl flex flex-col"
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--gc-border)] bg-[var(--gc-surface)]">
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-[var(--gc-live-ink)]">
              {freeHit ? 'Free Hit active · Only Run Out / Obstruction / Hit Twice valid' : kind === 'retired_hurt' ? 'Batter leaving crease' : 'Record dismissal'}
            </p>
            <h2 className="text-[18px] font-bold tracking-[-0.01em] text-[var(--gc-text)] truncate">
              {meta.label} · {score.battingTeam || 'Batting'} {score.runs}/{score.wickets}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] flex items-center justify-center shrink-0"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        <div className="p-5 flex flex-col gap-5">
          {/* 1. Dismissal Type Grid */}
          <div className="flex flex-col gap-2">
            <span className="text-[12px] font-semibold text-[var(--gc-text-2)]">How out</span>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {DISMISSAL_OPTIONS.map((opt) => {
                const blockedByFH = freeHit && !opt.allowedOnFreeHit;
                const active = kind === opt.kind;
                return (
                  <button
                    key={opt.kind}
                    type="button"
                    disabled={blockedByFH}
                    onClick={() => setKind(opt.kind)}
                    className={`min-h-[42px] px-2.5 py-2 rounded-xl text-[12.5px] font-semibold border transition-colors text-center leading-tight disabled:opacity-30 disabled:cursor-not-allowed ${
                      active
                        ? opt.kind === 'retired_hurt'
                          ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]'
                          : 'bg-[var(--gc-live)] border-[var(--gc-live)] text-white'
                        : 'bg-[var(--gc-raised)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:border-[var(--gc-border-strong)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[12px] text-[var(--gc-text-3)]">{meta.desc}</p>
          </div>

          {/* 2. Who is out (for Run Out, Obstructing, Timed Out, Retired) */}
          {meta.allowsBatterChoice && (
            <div className="flex flex-col gap-2">
              <span className="text-[12px] font-semibold text-[var(--gc-text-2)]">Which batter</span>
              <div className="grid grid-cols-2 gap-2">
                {(['striker', 'nonStriker'] as const).map((slot) => {
                  const name = slot === 'striker' ? (score.batter1Name || 'Striker') : (score.batter2Name || 'Non-striker');
                  const runs = slot === 'striker' ? score.batter1Runs : score.batter2Runs;
                  const balls = slot === 'striker' ? score.batter1Balls : score.batter2Balls;
                  const active = outSlot === slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      disabled={slot === 'nonStriker' && !score.batter2Name && Boolean(score.lastManBats)}
                      onClick={() => setOutSlot(slot)}
                      className={`min-h-[52px] px-3 py-2 rounded-xl border text-left transition-colors disabled:opacity-30 ${
                        active
                          ? 'bg-[var(--gc-live-tint)] border-[var(--gc-live)] text-[var(--gc-text)]'
                          : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                      }`}
                    >
                      <div className="text-[11px] font-medium text-[var(--gc-text-3)]">
                        {slot === 'striker' ? 'Striker *' : 'Non-striker'}
                      </div>
                      <div className="text-[13.5px] font-semibold truncate">
                        {name} <span className="text-[12px] font-normal tabular-nums text-[var(--gc-text-3)]">{runs}({balls})</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Delivery Context (when applicable: Run Out / Stumped / Hit Wicket / Obstructing) */}
          {(meta.allowedOnWide || meta.allowedOnNoBall || kind === 'run_out') && (
            <div className="flex flex-col gap-2">
              <span className="text-[12px] font-semibold text-[var(--gc-text-2)]">Delivery type</span>
              <div className="flex flex-wrap gap-1.5">
                {([
                  { id: 'legal', label: 'Normal Ball', allowed: true },
                  { id: 'wide', label: 'Wide (WD)', allowed: meta.allowedOnWide },
                  { id: 'noball', label: 'No Ball (NB)', allowed: meta.allowedOnNoBall },
                  { id: 'bye', label: 'Bye (B)', allowed: kind === 'run_out' || kind === 'obstructing' },
                  { id: 'legbye', label: 'Leg Bye (LB)', allowed: kind === 'run_out' || kind === 'obstructing' },
                ] as const).filter((d) => d.allowed).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDelivery(d.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-[12.5px] font-semibold border transition-colors ${
                      validDelivery === d.id
                        ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]'
                        : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>

              {validDelivery === 'noball' && (
                <div className="flex flex-col gap-2 pt-1">
                  <div className="flex flex-wrap gap-1.5">
                    {nbVariants.map((v) => (
                      <button
                        key={v.code}
                        type="button"
                        onClick={() => setNoBallCode(v.code)}
                        className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[12px] font-medium border transition-colors ${
                          noBallCode === v.code
                            ? 'bg-[var(--gc-rust)] border-[var(--gc-rust)] text-white'
                            : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)]'
                        }`}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 text-[12px]">
                    <span className="text-[var(--gc-text-3)]">Completed runs are:</span>
                    {(['bat', 'bye', 'legbye'] as const).map((src) => (
                      <button
                        key={src}
                        type="button"
                        onClick={() => setNoBallRunSource(src)}
                        className={`px-2.5 py-1 rounded-md border font-medium transition-colors ${
                          noBallRunSource === src
                            ? 'bg-[var(--gc-raised)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]'
                            : 'border-[var(--gc-border)] text-[var(--gc-text-3)]'
                        }`}
                      >
                        {src === 'bat' ? 'Off bat' : src === 'bye' ? 'Byes' : 'Leg byes'}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 4. Runs completed (for Run Out) */}
          {meta.allowsRunsCompleted && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[var(--gc-text-2)]">Runs completed before wicket</span>
                <span className="text-[11.5px] text-[var(--gc-text-3)] tabular-nums">
                  {validDelivery === 'wide' ? `+1 WD + ${runsCompleted}` : validDelivery === 'noball' ? `+1 NB + ${runsCompleted}` : `${runsCompleted} run${runsCompleted === 1 ? '' : 's'}`}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {[0, 1, 2, 3, 4].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRunsCompleted(r)}
                    className={`min-h-[44px] rounded-xl text-[15px] font-bold tabular-nums border transition-colors ${
                      runsCompleted === r
                        ? 'bg-[var(--gc-green-tint)] border-[var(--gc-green)] text-[var(--gc-green-ink)]'
                        : 'bg-[var(--gc-raised)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 5. Caught crossing toggle */}
          {kind === 'caught' && (
            <label className="flex items-center gap-3 p-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={crossedBeforeCatch}
                onChange={(e) => setCrossedBeforeCatch(e.target.checked)}
                className="w-4 h-4 accent-[var(--gc-ochre)]"
              />
              <div className="text-[12.5px]">
                <span className="font-semibold text-[var(--gc-text)]">Batters crossed before catch</span>
                <p className="text-[var(--gc-text-3)] text-[11.5px]">If checked, the surviving batter moves to the striker end (new batter at non-striker).</p>
              </div>
            </label>
          )}

          {/* 6. Fielder / Catcher / Keeper */}
          {meta.needsFielder && (
            <div className="flex flex-col gap-2">
              <label className="text-[12px] font-semibold text-[var(--gc-text-2)]">
                {meta.fielderLabel || 'Fielder'} <span className="font-normal text-[var(--gc-text-3)]">(optional)</span>
              </label>
              {bowlingSquad.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {bowlingSquad.slice(0, 11).map((p, i) => (
                    <button
                      key={`f-${i}-${p}`}
                      type="button"
                      onClick={() => setFielderName(fielderName === p ? '' : p)}
                      className={`px-2.5 py-1 rounded-lg text-[12px] border transition-colors ${
                        fielderName === p
                          ? 'bg-[var(--gc-slate-tint)] border-[var(--gc-slate)] text-[var(--gc-text)] font-semibold'
                          : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}
              <input
                value={fielderName}
                onChange={(e) => setFielderName(e.target.value)}
                placeholder={`Type ${(meta.fielderLabel || 'fielder').toLowerCase()} name`}
                className="w-full min-h-[42px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3.5 text-sm text-[var(--gc-text)] placeholder-[var(--gc-text-3)] outline-none focus:border-[var(--gc-ochre)]"
              />
            </div>
          )}

          {/* 7. Incoming batter end override */}
          {!preview.inningSwitched && !preview.matchOver && (
            <div className="flex flex-col gap-2">
              <span className="text-[12px] font-semibold text-[var(--gc-text-2)]">New batter end</span>
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  { id: 'auto', label: `Auto (${preview.pendingBatterSlot === 'nonStriker' ? 'Non-striker' : preview.pendingBatterSlot === 'striker' ? 'Striker' : 'Solo'})` },
                  { id: 'striker', label: 'On Strike' },
                  { id: 'nonStriker', label: 'Non-striker' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setEndOverride(opt.id)}
                    className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-[12px] font-medium border transition-colors whitespace-nowrap truncate ${
                      endOverride === opt.id
                        ? 'bg-[var(--gc-raised)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]'
                        : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Live Impact Preview */}
          <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] px-4 py-3 flex flex-col gap-1.5 text-[12.5px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--gc-text)]">Result preview</span>
              <span className="font-mono text-[12px] tabular-nums text-[var(--gc-ochre-ink)]">
                {preview.ballCode} · {preview.updated.runs}/{preview.updated.wickets} ({preview.updated.overs} ov)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[var(--gc-text-2)]">
              <span>Out: <strong className="text-[var(--gc-text)]">{dismissedPreviewName}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Runs added: <strong className="text-[var(--gc-text)] tabular-nums">+{preview.totalRunsThisBall}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Legal ball: <strong className="text-[var(--gc-text)]">{preview.countsAsLegalBall ? 'Yes' : 'No'}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Bowler wicket: <strong className="text-[var(--gc-text)]">{preview.bowlerGetsWicket ? 'Yes' : 'No'}</strong></span>
              {preview.overComplete && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[var(--gc-ochre-ink)] font-semibold">Over completes</span>
                </>
              )}
              {preview.freeHitNext && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[var(--gc-plum-ink)] font-semibold">Free Hit stays</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 z-10 flex items-center gap-2.5 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[var(--gc-border)] bg-[var(--gc-surface)]">
          <button
            type="button"
            disabled={isInvalidOnFreeHit}
            onClick={() => onConfirm(deliveryInput)}
            className="flex-1 min-h-[46px] rounded-xl bg-[var(--gc-live)] hover:brightness-110 disabled:opacity-40 text-white font-bold text-[14px] transition-all"
          >
            {kind === 'retired_hurt' ? 'Confirm Retired Hurt' : `Confirm ${meta.label}`}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] px-5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] text-[14px] font-medium transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

interface ExtrasModalProps {
  kind: ExtrasModalKind | null;
  onClose: () => void;
  boxCricket: boolean;
  freeHit: boolean;
  freeHitEnabled: boolean;
  onConfirm: (input: DeliveryInput) => void;
  onSwitchToWicket: (kind: DismissalKind, delivery: 'wide' | 'noball' | 'bye' | 'legbye', nbCode?: string) => void;
}

export function ExtrasModal({
  kind,
  onClose,
  boxCricket,
  freeHit,
  freeHitEnabled,
  onConfirm,
  onSwitchToWicket,
}: ExtrasModalProps) {
  const [nbCode, setNbCode] = useState('NB');
  const [nbSource, setNbSource] = useState<'bat' | 'bye' | 'legbye'>('bat');
  const [penaltyAmt, setPenaltyAmt] = useState(5);

  useEffect(() => {
    if (!kind) return;
    setNbCode('NB');
    setNbSource('bat');
    setPenaltyAmt(5);
  }, [kind]);

  useEffect(() => {
    if (!kind) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [kind, onClose]);

  if (!kind) return null;

  const title =
    kind === 'wide' ? 'Wide ball (WD)'
    : kind === 'noball' ? 'No ball (NB)'
    : kind === 'bye' ? 'Byes (B)'
    : kind === 'legbye' ? 'Leg byes (LB)'
    : 'Penalty runs';

  const nbVariants = boxCricket ? NO_BALL_VARIANTS : REGULAR_NB_VARIANTS;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full sm:max-w-md max-h-[90dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] text-[var(--gc-text)] shadow-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-bold text-[var(--gc-text)]">{title}</h2>
            <p className="text-[12px] text-[var(--gc-text-3)] mt-0.5">
              {kind === 'wide' && '0 legal balls, 0 balls faced. Odd extra runs rotate strike.'}
              {kind === 'noball' && `0 legal balls. ${freeHitEnabled || boxCricket ? 'Next ball is a Free Hit.' : 'Pick runs off bat or byes.'}`}
              {kind === 'bye' && 'Legal ball. Runs go to team extras, not batter or bowler.'}
              {kind === 'legbye' && 'Legal ball. Runs go to team extras, not batter or bowler.'}
              {kind === 'penalty' && 'No legal ball, no batter/bowler charge. Added straight to team total.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] flex items-center justify-center shrink-0"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        {kind === 'wide' && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-5 gap-2">
              {[0, 1, 2, 3, 4].map((extra) => (
                <button
                  key={extra}
                  type="button"
                  onClick={() => onConfirm({ delivery: 'wide', extraRuns: extra, box: boxCricket, freeHitEnabled, freeHit })}
                  className="min-h-[58px] rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] hover:border-[var(--gc-ochre)] hover:bg-[var(--gc-ochre-tint)] flex flex-col items-center justify-center transition-colors"
                >
                  <span className="text-[15px] font-bold tabular-nums text-[var(--gc-text)]">
                    {extra === 0 ? 'WD' : `WD+${extra}`}
                  </span>
                  <span className="text-[11px] tabular-nums text-[var(--gc-text-3)]">{1 + extra}r</span>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[var(--gc-border)]">
              <button
                type="button"
                disabled={freeHit}
                onClick={() => onSwitchToWicket('stumped', 'wide')}
                className="min-h-[42px] rounded-xl border border-[var(--gc-live)]/50 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-[13px] font-semibold disabled:opacity-30"
              >
                Wide + Stumped
              </button>
              <button
                type="button"
                onClick={() => onSwitchToWicket('run_out', 'wide')}
                className="min-h-[42px] rounded-xl border border-[var(--gc-live)]/50 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-[13px] font-semibold"
              >
                Wide + Run Out
              </button>
            </div>
          </div>
        )}

        {kind === 'noball' && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-1.5">
              {nbVariants.map((v) => (
                <button
                  key={v.code}
                  type="button"
                  onClick={() => setNbCode(v.code)}
                  title={v.desc}
                  className={`min-h-[38px] px-3 rounded-lg text-[12.5px] font-semibold border transition-colors ${
                    nbCode === v.code
                      ? 'bg-[var(--gc-rust)] border-[var(--gc-rust)] text-white'
                      : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)]'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {([
                { id: 'bat', label: 'Off Bat' },
                { id: 'bye', label: 'Byes' },
                { id: 'legbye', label: 'Leg Byes' },
              ] as const).map((src) => (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => setNbSource(src.id)}
                  className={`min-h-[36px] rounded-lg text-[12px] font-semibold border transition-colors ${
                    nbSource === src.id
                      ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]'
                      : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-3)]'
                  }`}
                >
                  {src.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-6 gap-1.5">
              {(nbSource === 'bat' ? [0, 1, 2, 3, 4, 6] : [0, 1, 2, 3, 4]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() =>
                    onConfirm({
                      delivery: 'noball',
                      noBallCode: nbCode,
                      noBallRunSource: nbSource,
                      batRuns: nbSource === 'bat' ? r : 0,
                      extraRuns: nbSource === 'bat' ? 0 : r,
                      box: boxCricket,
                      freeHitEnabled,
                      freeHit,
                    })
                  }
                  className="min-h-[54px] rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] hover:border-[var(--gc-rust)] flex flex-col items-center justify-center transition-colors"
                >
                  <span className="text-[14px] font-bold tabular-nums text-[var(--gc-text)]">
                    {r === 0 ? 'NB' : `+${r}`}
                  </span>
                  <span className="text-[10.5px] tabular-nums text-[var(--gc-text-3)]">{1 + r}r</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onSwitchToWicket('run_out', 'noball', nbCode)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--gc-live)]/50 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-[13px] font-semibold"
            >
              No Ball + Run Out
            </button>
          </div>
        )}

        {(kind === 'bye' || kind === 'legbye') && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-4 gap-2">
              {[1, 2, 3, 4].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onConfirm({ delivery: kind, extraRuns: r, box: boxCricket, freeHitEnabled, freeHit })}
                  className="min-h-[58px] rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] hover:border-[var(--gc-slate)] flex flex-col items-center justify-center transition-colors"
                >
                  <span className="text-[18px] font-bold tabular-nums text-[var(--gc-text)]">{r}</span>
                  <span className="text-[11px] text-[var(--gc-text-3)]">{kind === 'bye' ? 'Bye' : 'Leg bye'}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onSwitchToWicket('run_out', kind)}
              className="min-h-[42px] w-full rounded-xl border border-[var(--gc-live)]/50 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-[13px] font-semibold"
            >
              {kind === 'bye' ? 'Bye + Run Out' : 'Leg Bye + Run Out'}
            </button>
          </div>
        )}

        {kind === 'penalty' && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-4 gap-2">
              {[1, 2, 5, 10].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setPenaltyAmt(r)}
                  className={`min-h-[48px] rounded-xl text-[15px] font-bold tabular-nums border transition-colors ${
                    penaltyAmt === r
                      ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]'
                      : 'bg-[var(--gc-raised)] border-[var(--gc-border)] text-[var(--gc-text-2)]'
                  }`}
                >
                  +{r}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onConfirm({ delivery: 'penalty', extraRuns: penaltyAmt, box: boxCricket, freeHitEnabled, freeHit })}
              className="min-h-[46px] w-full rounded-xl bg-[var(--gc-brand)] text-[var(--gc-brand-on)] font-bold text-[14px]"
            >
              Add +{penaltyAmt} Penalty Runs
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function MiniScorecard({ score }: { score: MatchScore }) {
  const [tab, setTab] = useState<'bat' | 'bowl'>('bat');

  const batRows: BatterScorecardRow[] = useMemo(() => {
    const raw = score.battingCard;
    const list = Array.isArray(raw) ? raw : raw ? Object.values(raw) : [];
    const seen = new Set(list.map((r) => r.name));
    const merged = [...list];
    if (score.batter1Name && !seen.has(score.batter1Name)) {
      merged.push({ name: score.batter1Name, runs: score.batter1Runs, balls: score.batter1Balls, fours: score.batter1Fours, sixes: score.batter1Sixes, out: false });
    }
    if (score.batter2Name && !seen.has(score.batter2Name)) {
      merged.push({ name: score.batter2Name, runs: score.batter2Runs, balls: score.batter2Balls, fours: score.batter2Fours, sixes: score.batter2Sixes, out: false });
    }
    return merged.filter((r) => r?.name);
  }, [score.battingCard, score.batter1Name, score.batter1Runs, score.batter1Balls, score.batter1Fours, score.batter1Sixes, score.batter2Name, score.batter2Runs, score.batter2Balls, score.batter2Fours, score.batter2Sixes]);

  const bowlRows: BowlerScorecardRow[] = useMemo(() => {
    const raw = score.bowlingCard;
    const list = Array.isArray(raw) ? raw : raw ? Object.values(raw) : [];
    return list.filter((r) => r?.name);
  }, [score.bowlingCard]);

  const totalExtras = score.extras ?? 0;

  return (
    <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-[var(--gc-text)]">Innings scorecard</span>
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--gc-sunken)] border border-[var(--gc-border)]">
          <button
            type="button"
            onClick={() => setTab('bat')}
            className={`px-2.5 py-1 text-[12px] font-semibold rounded-md transition-colors ${tab === 'bat' ? 'bg-[var(--gc-raised)] text-[var(--gc-text)]' : 'text-[var(--gc-text-3)] hover:text-[var(--gc-text)]'}`}
          >
            Batting
          </button>
          <button
            type="button"
            onClick={() => setTab('bowl')}
            className={`px-2.5 py-1 text-[12px] font-semibold rounded-md transition-colors ${tab === 'bowl' ? 'bg-[var(--gc-raised)] text-[var(--gc-text)]' : 'text-[var(--gc-text-3)] hover:text-[var(--gc-text)]'}`}
          >
            Bowling
          </button>
        </div>
      </div>

      {tab === 'bat' ? (
        batRows.length === 0 ? (
          <p className="text-[12.5px] text-[var(--gc-text-3)] py-3">Batters will appear as soon as the first ball is bowled.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px] tabular-nums">
              <thead>
                <tr className="text-[11px] text-[var(--gc-text-3)] border-b border-[var(--gc-border)]">
                  <th className="text-left font-medium pb-2 pr-2">Batter</th>
                  <th className="text-right font-medium pb-2 px-1.5">R</th>
                  <th className="text-right font-medium pb-2 px-1.5">B</th>
                  <th className="text-right font-medium pb-2 px-1.5">4s</th>
                  <th className="text-right font-medium pb-2 pl-1.5">6s</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--gc-border)]/60">
                {batRows.map((row) => {
                  const onStrike = row.name === score.batter1Name && !row.out;
                  const atCrease = onStrike || (row.name === score.batter2Name && !row.out);
                  return (
                    <tr key={row.name}>
                      <td className="py-2 pr-2 min-w-0">
                        <div className={`font-medium truncate max-w-[160px] ${atCrease ? 'text-[var(--gc-text)]' : 'text-[var(--gc-text-2)]'}`}>
                          {row.name}{onStrike ? ' *' : ''}
                        </div>
                        <div className="text-[11px] text-[var(--gc-text-3)] truncate max-w-[170px]">
                          {row.out ? (row.dismissalText || 'out') : row.retired ? 'retired hurt' : atCrease ? 'not out' : ''}
                        </div>
                      </td>
                      <td className="py-2 px-1.5 text-right font-semibold text-[var(--gc-text)]">{row.runs}</td>
                      <td className="py-2 px-1.5 text-right text-[var(--gc-text-3)]">{row.balls}</td>
                      <td className="py-2 px-1.5 text-right text-[var(--gc-text-3)]">{row.fours}</td>
                      <td className="py-2 pl-1.5 text-right text-[var(--gc-text-3)]">{row.sixes}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : bowlRows.length === 0 ? (
        <p className="text-[12.5px] text-[var(--gc-text-3)] py-3">Bowlers will appear after the first ball is bowled.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[12.5px] tabular-nums">
            <thead>
              <tr className="text-[11px] text-[var(--gc-text-3)] border-b border-[var(--gc-border)]">
                <th className="text-left font-medium pb-2 pr-2">Bowler</th>
                <th className="text-right font-medium pb-2 px-1.5">O</th>
                <th className="text-right font-medium pb-2 px-1.5">R</th>
                <th className="text-right font-medium pb-2 px-1.5">W</th>
                <th className="text-right font-medium pb-2 pl-1.5">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--gc-border)]/60">
              {bowlRows.map((row) => {
                const econ = row.legalBalls > 0 ? ((row.runs * 6) / row.legalBalls).toFixed(1) : '0.0';
                return (
                  <tr key={row.name}>
                    <td className={`py-2 pr-2 font-medium truncate max-w-[140px] ${row.name === score.bowlerName ? 'text-[var(--gc-text)]' : 'text-[var(--gc-text-2)]'}`}>
                      {row.name}
                    </td>
                    <td className="py-2 px-1.5 text-right text-[var(--gc-text-2)]">{legalBallsToOvers(row.legalBalls)}</td>
                    <td className="py-2 px-1.5 text-right text-[var(--gc-text-2)]">{row.runs}</td>
                    <td className="py-2 px-1.5 text-right font-semibold text-[var(--gc-live-ink)]">{row.wickets}</td>
                    <td className="py-2 pl-1.5 text-right text-[var(--gc-text-3)]">{econ}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="pt-2 border-t border-[var(--gc-border)] flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-[var(--gc-text-3)] tabular-nums">
        <span className="text-[var(--gc-text-2)] font-medium">Extras {totalExtras}</span>
        <span aria-hidden="true">·</span>
        <span>WD {score.wides ?? 0}</span>
        <span aria-hidden="true">·</span>
        <span>NB {score.noBalls ?? 0}</span>
        <span aria-hidden="true">·</span>
        <span>B {score.byes ?? 0}</span>
        <span aria-hidden="true">·</span>
        <span>LB {score.legByes ?? 0}</span>
        {(score.penalty ?? 0) > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span>PEN {score.penalty}</span>
          </>
        )}
      </div>
    </div>
  );
}
