'use client';

import { useLiveScore } from '@/hooks/useLiveScore';
import { Icon } from './Icon';
import { BallChip } from './Ui';

/* The score strip that sits directly under the player. Three blocks:
   where the score stands, who is at the crease, and what the bowler has
   taken. Rates and the target line sit on the right. Nothing repeats. */

function Divider() {
  return <span className="w-px self-stretch bg-[var(--gc-border)] shrink-0" aria-hidden="true" />;
}

function Block({ label, children, className = '' }: {
  label: string; children: React.ReactNode; className?: string;
}) {
  return (
    <div className={`flex flex-col gap-0.5 min-w-0 ${className}`}>
      <span className="gc-label text-[10px] uppercase tracking-[.1em] text-[var(--gc-text-3)]">{label}</span>
      {children}
    </div>
  );
}

export default function ScoreBar({ matchId }: { matchId: string }) {
  const score = useLiveScore(matchId);
  if (!score) return null;

  const oversLeft = score.totalOvers - score.overs;
  const ballsLeft = Math.max(0, Math.round(oversLeft * 6));
  const target = score.target ?? null;
  const runsNeeded = target !== null ? target - score.runs : null;
  const chaseWon = score.inning === 2 && target !== null && score.runs >= target;
  const defendingWon = score.inning === 2 && target !== null
    && (score.wickets >= 10 || score.overs >= score.totalOvers) && score.runs < target;
  /* economy is derived, the socket does not send it */
  const economy = score.bowlerOvers > 0 ? score.bowlerRuns / score.bowlerOvers : 0;

  /* required rate is colour-coded, but the label always says what it is */
  const rrrTone = score.rrr > 12 ? 'var(--gc-live-ink)'
    : score.rrr > 9 ? 'var(--gc-ochre-ink)' : 'var(--gc-green-ink)';

  return (
    <div className="w-full bg-[var(--gc-surface)] border-y border-[var(--gc-border)] select-none">

      {/* ── row 1: the score, who is in, who is bowling ── */}
      <div className="flex items-stretch gap-3 sm:gap-4 px-3 sm:px-5 py-3 overflow-x-auto no-scrollbar">

        {/* score */}
        <div className="flex items-baseline gap-2 shrink-0">
          <span
            className="text-[30px] leading-none text-[var(--gc-text)]"
            style={{
              fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
              fontWeight: 700, fontVariantNumeric: 'tabular-nums', letterSpacing: '.01em',
            }}
          >
            {score.runs}/{score.wickets}
          </span>
          <div className="flex flex-col gap-0.5">
            <span className="text-[12px] text-[var(--gc-text-2)] truncate max-w-[140px]">{score.battingTeam}</span>
            <span className="text-[11px] text-[var(--gc-text-3)] tabular-nums">
              {score.overs} of {score.totalOvers} ov
            </span>
          </div>
        </div>

        <Divider />

        {/* target line, or the result */}
        {chaseWon ? (
          <Block label="Result" className="shrink-0">
            <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--gc-green-ink)]">
              <Icon name="trophy" size={15} />
              {score.battingTeam} won by {10 - score.wickets} wickets
            </span>
          </Block>
        ) : defendingWon ? (
          <Block label="Result" className="shrink-0">
            <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--gc-green-ink)]">
              <Icon name="trophy" size={15} />
              {score.bowlingTeam} won by {target - score.runs - 1} runs
            </span>
          </Block>
        ) : runsNeeded !== null && runsNeeded > 0 ? (
          <Block label={score.inning === 2 ? 'Chasing' : 'Target'} className="shrink-0">
            <span className="text-[14px] font-semibold text-[var(--gc-ochre-ink)]">
              Need {runsNeeded} off {ballsLeft}
            </span>
            <span className="text-[11px] text-[var(--gc-text-3)]">target {target}</span>
          </Block>
        ) : null}

        <Divider />

        {/* batters */}
        <Block label="At the crease" className="shrink-0">
          <div className="flex items-center gap-3">
            {[1, 2].map((n) => {
              const name = n === 1 ? score.batter1Name : score.batter2Name;
              if (!name) return null;
              const runs = n === 1 ? score.batter1Runs : score.batter2Runs;
              const balls = n === 1 ? score.batter1Balls : score.batter2Balls;
              const fours = n === 1 ? score.batter1Fours : score.batter2Fours;
              const sixes = n === 1 ? score.batter1Sixes : score.batter2Sixes;
              const onStrike = n === 1;
              return (
                <span key={n} className="inline-flex items-baseline gap-1.5">
                  <span className="text-[13.5px] font-semibold text-[var(--gc-text)]">
                    {name}
                    {onStrike && <span className="ml-1 inline-block w-[6px] h-[6px] rounded-full align-middle" style={{ background: 'var(--gc-ochre)' }} title="On strike" />}
                  </span>
                  <span className="text-[13px] text-[var(--gc-text)] tabular-nums">{runs}</span>
                  <span className="text-[11px] text-[var(--gc-text-3)] tabular-nums">({balls})</span>
                  <span className="text-[11px] text-[var(--gc-text-3)] tabular-nums whitespace-nowrap">
                    {fours}x4 {sixes}x6
                  </span>
                </span>
              );
            })}
          </div>
        </Block>

        <Divider />

        {/* bowler */}
        {score.bowlerName && (
          <Block label="Bowling" className="shrink-0">
            <div className="flex items-baseline gap-1.5">
              <span className="text-[13.5px] font-semibold text-[var(--gc-text)]">{score.bowlerName}</span>
              <span className="text-[13px] text-[var(--gc-text-2)] tabular-nums">{score.bowlerWickets}/{score.bowlerRuns}</span>
            </div>
            <span className="text-[11px] text-[var(--gc-text-3)] tabular-nums">
              {score.bowlerOvers} overs &middot; economy {economy.toFixed(2)}
            </span>
          </Block>
        )}
      </div>

      {/* ── row 2: this over, partnership, rates ── */}
      <div className="flex items-center gap-3 sm:gap-5 px-3 sm:px-5 py-2 border-t border-[var(--gc-border)] bg-[var(--gc-sunken)] overflow-x-auto no-scrollbar">

        {score.lastBalls.length > 0 && (
          <>
            <span className="gc-label text-[10px] uppercase tracking-[.1em] text-[var(--gc-text-3)] shrink-0">
              This over
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {score.lastBalls.slice(-6).map((b, i) => (
                <BallChip key={i} code={b} size="sm" />
              ))}
            </div>
            <Divider />
          </>
        )}

        <span className="shrink-0 text-[12px] text-[var(--gc-text-3)]">
          Partnership{' '}
          <span className="text-[var(--gc-text-2)] tabular-nums">{score.partnership} ({score.partnershipBalls})</span>
        </span>

        <span className="ml-auto flex items-center gap-4 shrink-0">
          <span className="inline-flex items-baseline gap-1.5">
            <span className="gc-label text-[10px] uppercase tracking-[.1em] text-[var(--gc-text-3)]">CRR</span>
            <span className="text-[14px] font-semibold text-[var(--gc-text)] tabular-nums">{score.crr.toFixed(2)}</span>
          </span>
          {score.rrr > 0 && (
            <span className="inline-flex items-baseline gap-1.5">
              <span className="gc-label text-[10px] uppercase tracking-[.1em] text-[var(--gc-text-3)]">RRR</span>
              <span className="text-[14px] font-semibold tabular-nums" style={{ color: rrrTone }}>
                {score.rrr.toFixed(2)}
              </span>
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
