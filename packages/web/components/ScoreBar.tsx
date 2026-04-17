'use client';
import { useLiveScore } from '@/hooks/useLiveScore';

const BALL_COLORS: Record<string, string> = {
  '0': 'bg-zinc-700 text-zinc-300',
  '1': 'bg-zinc-600 text-white',
  '2': 'bg-zinc-600 text-white',
  '3': 'bg-zinc-600 text-white',
  '4': 'bg-blue-500 text-white',
  '6': 'bg-green-500 text-white',
  'W': 'bg-red-500 text-white',
  'WD': 'bg-yellow-500 text-black',
  'NB': 'bg-orange-500 text-white',
};

interface Props { matchId: string; }

export default function ScoreBar({ matchId }: Props) {
  const score = useLiveScore(matchId);
  if (!score) return null;

  const oversLeft = score.totalOvers - score.overs;
  const runsNeeded = score.target ? score.target - score.runs : null;
  const chaseWon = score.inning === 2 && score.target !== null && score.runs >= score.target;

  return (
    <div className="w-full bg-[#0d1117] border-t border-white/8 select-none overflow-hidden">

      {/* Main Score Row */}
      <div className="flex items-center px-3 sm:px-4 py-2.5 gap-2 sm:gap-3 flex-wrap">

        {/* Batting Team + Score */}
        <div className="flex items-center gap-3 flex-shrink-0">
          <div className="flex flex-col">
            <span className="text-white font-bold text-base sm:text-lg leading-none tabular-nums">
              <span className="hidden xs:inline">{score.battingTeam} </span>
              <span className="text-zinc-400 font-normal text-sm sm:text-base">
                {score.runs}/{score.wickets}
              </span>
            </span>
            <span className="text-zinc-500 text-[10px] sm:text-xs">
              ({score.overs}/{score.totalOvers} ov) · {score.matchType}
            </span>
          </div>
        </div>

        <div className="w-px h-8 bg-white/10 flex-shrink-0" />

        {/* Target / Need */}
        {score.target && runsNeeded !== null && !chaseWon && runsNeeded > 0 && (
          <>
            <div className="flex flex-col flex-shrink-0">
              <span className="text-yellow-400 font-semibold text-sm leading-none">
                Need {runsNeeded} off {Math.round(oversLeft * 6)} balls
              </span>
              <span className="text-zinc-500 text-xs">Target: {score.target}</span>
            </div>
            <div className="w-px h-8 bg-white/10 flex-shrink-0" />
          </>
        )}
        {chaseWon && (
          <>
            <div className="flex flex-col flex-shrink-0">
              <span className="text-green-400 font-bold text-sm leading-none">
                🏆 {score.battingTeam} won!
              </span>
              <span className="text-zinc-500 text-xs">by {10 - score.wickets} wickets</span>
            </div>
            <div className="w-px h-8 bg-white/10 flex-shrink-0" />
          </>
        )}

        {/* Batsmen */}
        <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
          <div className="flex flex-col">
            <span className="text-white text-xs sm:text-sm font-semibold leading-none">
              🏏 {score.batter1Name}
              <span className="text-green-400 ml-1">{score.batter1Runs}*</span>
              <span className="text-zinc-500 text-[10px] sm:text-xs ml-1">({score.batter1Balls})</span>
            </span>
            <span className="text-zinc-600 text-[10px] sm:text-xs">
              {score.batter1Fours}×4 · {score.batter1Sixes}×6
            </span>
          </div>
          <div className="flex flex-col hidden xs:flex">
            <span className="text-zinc-300 text-xs sm:text-sm leading-none">
              {score.batter2Name}
              <span className="text-zinc-400 ml-1">{score.batter2Runs}</span>
              <span className="text-zinc-500 text-[10px] sm:text-xs ml-1">({score.batter2Balls})</span>
            </span>
            <span className="text-zinc-600 text-[10px] sm:text-xs">
              {score.batter2Fours}×4 · {score.batter2Sixes}×6
            </span>
          </div>
        </div>

        <div className="w-px h-8 bg-white/10 flex-shrink-0 hidden md:block" />

        {/* Bowler */}
        <div className="flex-col hidden md:flex flex-shrink-0">
          <span className="text-zinc-300 text-sm leading-none">
            🎯 {score.bowlerName}
          </span>
          <span className="text-zinc-500 text-xs">
            {score.bowlerOvers} ov · {score.bowlerRuns} runs · {score.bowlerWickets}W
          </span>
        </div>

        <div className="w-px h-8 bg-white/10 flex-shrink-0 hidden lg:block" />

        {/* Last 6 balls */}
        {score.lastBalls.length > 0 && (
          <div className="flex items-center gap-1.5 flex-shrink-0 hidden lg:flex">
            <span className="text-zinc-600 text-xs mr-1">Last:</span>
            {score.lastBalls.slice(-6).map((ball, i) => (
              <span
                key={i}
                className={`w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center ${BALL_COLORS[ball] || 'bg-zinc-700 text-white'}`}
              >
                {ball}
              </span>
            ))}
          </div>
        )}

        {/* CRR / RRR */}
        <div className="ml-auto flex items-center gap-2 sm:gap-3 flex-shrink-0">
          <div className="flex flex-col items-end">
            <span className="text-zinc-400 text-[10px] sm:text-xs">CRR</span>
            <span className="text-white font-bold text-xs sm:text-sm tabular-nums">{score.crr.toFixed(2)}</span>
          </div>
          {score.rrr > 0 && (
            <div className="flex flex-col items-end">
              <span className="text-zinc-400 text-[10px] sm:text-xs">RRR</span>
              <span className={`font-bold text-xs sm:text-sm tabular-nums ${score.rrr > 12 ? 'text-red-400' : score.rrr > 9 ? 'text-yellow-400' : 'text-green-400'}`}>
                {score.rrr.toFixed(2)}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Stats Row */}
      <div className="flex items-center gap-3 sm:gap-4 px-3 sm:px-4 py-1.5 border-t border-white/5 bg-white/2 flex-wrap">
        <span className="text-zinc-600 text-xs">
          Partnership: <span className="text-zinc-400">{score.partnership} ({score.partnershipBalls})</span>
        </span>
        <span className="text-zinc-600 text-xs">
          Last 5 ov: <span className="text-zinc-400">{score.last5OversRuns} runs</span>
        </span>
        {score.lastWicket && (
          <span className="text-zinc-600 text-xs">
            Last wkt: <span className="text-red-400">{score.lastWicket}</span>
          </span>
        )}
        {score.tossInfo && (
          <span className="text-zinc-600 text-xs ml-auto">{score.tossInfo}</span>
        )}
      </div>
    </div>
  );
}
