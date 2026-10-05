'use client';
import type { MatchScore } from '@/hooks/useLiveScore';

const BALL_STYLE: Record<string, string> = {
  '0': 'bg-zinc-800 text-zinc-400',
  '1': 'bg-zinc-700/80 text-white',
  '2': 'bg-zinc-700/80 text-white',
  '3': 'bg-zinc-700/80 text-white',
  '4': 'bg-blue-500 text-white',
  '6': 'bg-green-500 text-white',
  'W': 'bg-red-500 text-white',
  'WD': 'bg-yellow-500 text-black',
  'NB': 'bg-orange-500 text-white',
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
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.07]"
        style={{ background: 'linear-gradient(135deg, #221d18 0%, #1a1613 60%, #241e19 100%)' }}>

        {/* Top accent */}
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-green-500/50 to-transparent" />

        <div className="p-4 sm:p-5 flex flex-col gap-4">

          {/* Teams + Score */}
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black text-green-400 bg-green-500/10 border border-green-500/20 px-2 py-0.5 rounded-full tracking-widest">BATTING</span>
                <span className="text-white font-bold text-base">{score.battingTeam}</span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-white font-black text-4xl sm:text-5xl tabular-nums leading-none">
                  {score.runs}<span className="text-zinc-500 font-bold text-2xl sm:text-3xl">/{score.wickets}</span>
                </span>
              </div>
              <span className="text-zinc-500 text-xs">({score.overs}/{score.totalOvers} ov) · {score.matchType}</span>
              {score.target && (
                <span className="text-yellow-400 text-sm font-semibold">
                  Target: {score.target} · Need {Math.max(0, score.target - score.runs)} off {Math.max(0, Math.floor((score.totalOvers - score.overs) * 6))} balls
                </span>
              )}
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <span className="text-zinc-600 text-xs">vs</span>
              <span className="text-zinc-200 font-bold text-base">{score.bowlingTeam}</span>
              <span className="text-[10px] text-zinc-600 bg-white/[0.03] border border-white/[0.05] px-2 py-0.5 rounded-full">
                Inning {score.inning}
              </span>
              <div className="flex items-center gap-2 mt-1">
                <div className="flex flex-col items-end">
                  <span className="text-zinc-600 text-[9px] uppercase tracking-wider">CRR</span>
                  <span className="text-green-400 text-sm font-black tabular-nums">{score.crr.toFixed(2)}</span>
                </div>
                {score.rrr > 0 && (
                  <div className="flex flex-col items-end">
                    <span className="text-zinc-600 text-[9px] uppercase tracking-wider">RRR</span>
                    <span className={`text-sm font-black tabular-nums ${score.rrr > 12 ? 'text-red-400' : score.rrr > 9 ? 'text-yellow-400' : 'text-orange-400'}`}>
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
              <span className="text-zinc-600 text-[10px] uppercase tracking-widest">This Over</span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {score.lastBalls.slice(-6).map((b, i) => (
                  <span key={i} className={`w-8 h-8 rounded-full text-xs font-black flex items-center justify-center ${BALL_STYLE[b] || 'bg-zinc-700 text-white'}`}>
                    {b}
                  </span>
                ))}
              </div>
            </div>
          )}

          {score.tossInfo && (
            <p className="text-zinc-600 text-xs border-t border-white/[0.05] pt-3">{score.tossInfo}</p>
          )}
        </div>
      </div>

      {/* ── Batters ── */}
      <div className="flex flex-col gap-2">
        <span className="text-zinc-600 text-[10px] uppercase tracking-widest px-1">At The Crease</span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            { name: score.batter1Name, runs: score.batter1Runs, balls: score.batter1Balls, fours: score.batter1Fours, sixes: score.batter1Sixes, strike: true },
            { name: score.batter2Name, runs: score.batter2Runs, balls: score.batter2Balls, fours: score.batter2Fours, sixes: score.batter2Sixes, strike: false },
          ].filter(b => b.name).map((b) => (
            <div key={b.name} className="flex items-center justify-between gap-3 bg-white/[0.03] border border-white/[0.06] rounded-xl px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${b.strike ? 'bg-green-400' : 'bg-zinc-700'}`} />
                <span className="text-white font-semibold text-sm truncate">{b.name}</span>
                {b.strike && <span className="text-[9px] text-green-400 font-bold bg-green-500/10 px-1.5 py-0.5 rounded-full">*</span>}
              </div>
              <div className="flex items-center gap-3 flex-shrink-0">
                <div className="flex flex-col items-end">
                  <span className="text-white font-black text-lg leading-none tabular-nums">{b.runs}</span>
                  <span className="text-zinc-600 text-[10px]">({b.balls}b)</span>
                </div>
                <div className="flex flex-col items-end text-[10px] text-zinc-600">
                  <span>{b.fours} <span className="text-blue-400">4s</span></span>
                  <span>{b.sixes} <span className="text-green-400">6s</span></span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Bowler ── */}
      {score.bowlerName && (
        <div className="flex items-center justify-between bg-white/[0.03] border border-white/[0.06] rounded-xl px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-zinc-600 text-[10px] uppercase tracking-wider">Bowling</span>
            <span className="text-white font-semibold text-sm">{score.bowlerName}</span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-zinc-500 tabular-nums">{score.bowlerOvers} ov</span>
            <span className="text-zinc-500 tabular-nums">{score.bowlerRuns} runs</span>
            <span className="text-red-400 font-black tabular-nums">{score.bowlerWickets}W</span>
          </div>
        </div>
      )}

      {/* ── Highlights count badges ── */}
      <div className="grid grid-cols-3 gap-2.5">
        {[
          { count: foursCount, label: 'FOURS', color: 'text-blue-400', bg: 'bg-blue-500/10', border: 'border-blue-500/20' },
          { count: sixesCount, label: 'SIXES', color: 'text-green-400', bg: 'bg-green-500/10', border: 'border-green-500/20' },
          { count: wicketsCount, label: 'WICKETS', color: 'text-red-400', bg: 'bg-red-500/10', border: 'border-red-500/20' },
        ].map(({ count, label, color, bg, border }) => (
          <div key={label} className={`${bg} border ${border} rounded-2xl py-3 flex flex-col items-center gap-1`}>
            <span className={`${color} font-black text-3xl tabular-nums leading-none`}>{count}</span>
            <span className={`${color} text-[10px] font-bold tracking-widest opacity-70`}>{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
