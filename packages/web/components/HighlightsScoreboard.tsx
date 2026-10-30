'use client';
import type { MatchScore } from '@/hooks/useLiveScore';

const BALL_STYLE: Record<string, string> = {
  '0': 'gc-ball--0',
  '1': 'bg-[var(--gc-raised)] text-[var(--gc-text-2)]',
  '2': 'bg-[var(--gc-raised)] text-[var(--gc-text-2)]',
  '3': 'bg-[var(--gc-raised)] text-[var(--gc-text-2)]',
  '4': 'gc-ball--4',
  '6': 'gc-ball--6',
  'W': 'gc-ball--W',
  'WD': 'gc-ball--WD',
  'NB': 'bg-[var(--gc-rust)] text-[var(--gc-text)]',
};

interface Props {
  score: MatchScore;
  foursCount: number;
  sixesCount: number;
  wicketsCount: number;
}

export default function HighlightsScoreboard({ score, foursCount, sixesCount, wicketsCount }: Props) {
  return (
    <div className="flex flex-col gap-4">

      {/* ── Main scoreboard card ── */}
      <div className="relative overflow-hidden rounded-2xl border border-[var(--gc-border)]"
        style={{ background: 'linear-gradient(135deg, var(--gc-raised) 0%, var(--gc-sunken) 60%, var(--gc-surface) 100%)' }}>

        {/* Top accent */}
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[var(--gc-green)]/50 to-transparent" />

        <div className="p-4 sm:p-5 flex flex-col gap-4">

          {/* Teams + Score */}
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black text-[var(--gc-green-ink)] bg-[var(--gc-green-tint)] border border-[var(--gc-green)] px-2 py-0.5 rounded-full tracking-widest">BATTING</span>
                <span className="text-[var(--gc-text)] font-bold text-base">{score.battingTeam}</span>
              </div>
              <div className="flex items-baseline gap-2">
                <span
                  className="text-[var(--gc-text)] tabular-nums leading-none"
                  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700, fontSize: '44px', letterSpacing: '.01em' }}
                >
                  {score.runs}<span className="text-[var(--gc-text-3)] font-bold text-2xl sm:text-3xl">/{score.wickets}</span>
                </span>
              </div>
              <span className="text-[var(--gc-text-3)] text-xs">({score.overs}/{score.totalOvers} ov) · {score.matchType}</span>
              {score.target && (
                <span className="text-[var(--gc-ochre-ink)] text-sm font-semibold">
                  Target: {score.target} · Need {Math.max(0, score.target - score.runs)} off {Math.max(0, Math.floor((score.totalOvers - score.overs) * 6))} balls
                </span>
              )}
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <span className="text-[var(--gc-text-3)] text-xs">vs</span>
              <span className="text-[var(--gc-text-2)] font-bold text-base">{score.bowlingTeam}</span>
              <span className="text-[10px] text-[var(--gc-text-3)] bg-[var(--gc-glass-field)] border border-[var(--gc-glass-line)] px-2 py-0.5 rounded-full">
                Inning {score.inning}
              </span>
              <div className="flex items-center gap-2 mt-1">
                <div className="flex flex-col items-end">
                  <span className="text-[var(--gc-text-3)] text-[9px] uppercase tracking-wider">CRR</span>
                  <span className="text-[var(--gc-green-ink)] text-sm font-black tabular-nums">{score.crr.toFixed(2)}</span>
                </div>
                {score.rrr > 0 && (
                  <div className="flex flex-col items-end">
                    <span className="text-[var(--gc-text-3)] text-[9px] uppercase tracking-wider">RRR</span>
                    <span
                      className="text-sm font-black tabular-nums"
                      style={{ color: score.rrr > 12 ? 'var(--gc-live-ink)' : score.rrr > 9 ? 'var(--gc-ochre-ink)' : 'var(--gc-green-ink)' }}
                    >
                      {score.rrr.toFixed(2)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Last balls */}
          {score.lastBalls.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-widest">This Over</span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {score.lastBalls.slice(-6).map((b, i) => (
                  <span key={i} className={`w-8 h-8 rounded-full text-xs font-black flex items-center justify-center ${BALL_STYLE[b] || 'bg-[var(--gc-raised)] text-[var(--gc-text)]'}`}>
                    {b}
                  </span>
                ))}
              </div>
            </div>
          )}

          {score.tossInfo && (
            <p className="text-[var(--gc-text-3)] text-xs border-t border-[var(--gc-glass-line)] pt-3">{score.tossInfo}</p>
          )}
        </div>
      </div>

      {/* ── Batters ── */}
      <div className="flex flex-col gap-2">
        <span className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-widest px-1">At The Crease</span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            { name: score.batter1Name, runs: score.batter1Runs, balls: score.batter1Balls, fours: score.batter1Fours, sixes: score.batter1Sixes, strike: true },
            { name: score.batter2Name, runs: score.batter2Runs, balls: score.batter2Balls, fours: score.batter2Fours, sixes: score.batter2Sixes, strike: false },
          ].filter(b => b.name).map((b) => (
            <div key={b.name} className="flex items-center justify-between gap-3 bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-xl px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${b.strike ? 'bg-[var(--gc-green)]' : 'bg-[var(--gc-border-strong)]'}`} />
                <span className="text-[var(--gc-text)] font-semibold text-sm truncate">{b.name}</span>
                {b.strike && <span className="text-[9px] text-[var(--gc-green-ink)] font-bold bg-[var(--gc-green-tint)] px-1.5 py-0.5 rounded-full">*</span>}
              </div>
              <div className="flex items-center gap-3 flex-shrink-0">
                <div className="flex flex-col items-end">
                  <span
                    className="text-[var(--gc-text)] text-lg leading-none tabular-nums"
                    style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
                  >
                    {b.runs}
                  </span>
                  <span className="text-[var(--gc-text-3)] text-[10px]">({b.balls}b)</span>
                </div>
                <div className="flex flex-col items-end text-[10px] text-[var(--gc-text-3)]">
                  <span>{b.fours} <span className="text-[var(--gc-slate-ink)]">4s</span></span>
                  <span>{b.sixes} <span className="text-[var(--gc-plum-ink)]">6s</span></span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Bowler ── */}
      {score.bowlerName && (
        <div className="flex items-center justify-between bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-xl px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-wider">Bowling</span>
            <span className="text-[var(--gc-text)] font-semibold text-sm">{score.bowlerName}</span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-[var(--gc-text-3)] tabular-nums">{score.bowlerOvers} ov</span>
            <span className="text-[var(--gc-text-3)] tabular-nums">{score.bowlerRuns} runs</span>
            <span className="text-[var(--gc-maroon-ink)] font-black tabular-nums">{score.bowlerWickets}W</span>
          </div>
        </div>
      )}

      {/* ── Highlights count badges — poster tint map (home HighlightsGrid jaisa) ── */}
      <div className="grid grid-cols-3 gap-2.5">
        {[
          { count: foursCount, label: 'FOURS', ink: 'var(--gc-green-ink)', tint: 'var(--gc-green-tint)' },
          { count: sixesCount, label: 'SIXES', ink: 'var(--gc-ochre-ink)', tint: 'var(--gc-ochre-tint)' },
          { count: wicketsCount, label: 'WICKETS', ink: 'var(--gc-live-ink)', tint: 'var(--gc-live-tint)' },
        ].map(({ count, label, ink, tint }) => (
          <div key={label} className="rounded-2xl py-3 flex flex-col items-center gap-1 border" style={{ background: tint, borderColor: 'var(--gc-glass-line)' }}>
            <span
              className="text-3xl tabular-nums leading-none"
              style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700, color: ink }}
            >
              {count}
            </span>
            <span className="text-[10px] font-bold tracking-widest" style={{ color: ink, opacity: 0.7 }}>{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
