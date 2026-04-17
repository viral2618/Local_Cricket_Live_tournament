'use client';
import { useState, useEffect, useRef } from 'react';
import { useLiveScore, useScoreSocket, MatchScore } from '@/hooks/useLiveScore';

const BALLS: Record<string, string> = {
  '0': 'bg-zinc-700 text-zinc-300',
  '1': 'bg-zinc-600 text-white',
  '2': 'bg-zinc-600 text-white',
  '3': 'bg-zinc-600 text-white',
  '4': 'bg-blue-500 text-white',
  '6': 'bg-green-500 text-white',
  'W': 'bg-red-500 text-white',
  'WD': 'bg-yellow-500 text-black text-xs',
  'NB': 'bg-orange-500 text-white text-xs',
};

// Text input — local state, push only on blur
function TextInput({ label, value, onBlur, placeholder = '' }: { label: string; value: string; onBlur: (v: string) => void; placeholder?: string }) {
  const [local, setLocal] = useState(value);
  useEffect(() => { setLocal(value); }, [value]);
  return (
    <div className="flex flex-col gap-1">
      <label className="text-zinc-500 text-xs">{label}</label>
      <input
        value={local}
        onChange={(e) => setLocal(e.target.value)}
        onBlur={() => onBlur(local)}
        placeholder={placeholder}
        className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500/50 placeholder-zinc-600"
      />
    </div>
  );
}

// Number input — push immediately on change
function NumInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-zinc-500 text-xs">{label}</label>
      <input
        type="number"
        value={value ?? 0}
        onChange={(e) => onChange(+e.target.value)}
        className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white text-center outline-none focus:border-green-500/50"
      />
    </div>
  );
}

interface Props { matchId: string; matchTitle: string; }

export default function ScoreControl({ matchId, matchTitle }: Props) {
  const score = useLiveScore(matchId);
  const socketRef = useScoreSocket(matchId);
  const [summaryReady, setSummaryReady] = useState(false);
  const [bowlerPrompt, setBowlerPrompt] = useState(false);
  const [newBowlerName, setNewBowlerName] = useState('');
  const [batterPrompt, setBatterPrompt] = useState(false);
  const [newBatterName, setNewBatterName] = useState('');
  const [matchOver, setMatchOver] = useState(false);
  const [ytVideoId, setYtVideoId] = useState('');
  const streamStartRef = useRef<number | null>(null);
  const [streamStartSet, setStreamStartSet] = useState(false);
  const [endMatchPrompt, setEndMatchPrompt] = useState(false);
  const [endMatchTitle, setEndMatchTitle] = useState('');

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;
    const handler = () => setSummaryReady(true);
    socket.on('highlight:summary', handler);
    return () => { socket.off('highlight:summary', handler); };
  }, [socketRef.current]);

  // Sync matchOver from socket score on mount/reconnect
  useEffect(() => {
    if (!score) return;
    // Reset matchOver when score is reset (inning 1, fresh state)
    if (score.inning === 1 && score.runs === 0 && score.wickets === 0 && score.overs === 0) {
      setMatchOver(false);
      return;
    }
    if (score.inning === 2 && (score.wickets >= 10 || score.overs >= score.totalOvers)) {
      setMatchOver(true);
    } else {
      // inning 2 is active but not over yet — make sure matchOver is false
      setMatchOver(false);
    }
  }, [score?.inning, score?.wickets, score?.overs, score?.totalOvers]);

  function emitHighlight(type: '4' | '6' | 'W', batter: string) {
    const ytSeconds = streamStartRef.current !== null ? Math.floor((Date.now() - streamStartRef.current) / 1000) : 0;
    const label = type === 'W' ? `Wicket! ${batter}` : type === '6' ? `SIX by ${batter}` : `FOUR by ${batter}`;
    socketRef.current?.emit('highlight:add', {
      matchId,
      highlight: {
        id: `${Date.now()}`,
        type,
        label,
        ytVideoId: ytVideoId.trim() || '',
        ytSeconds,
        batter,
        created_at: new Date().toISOString(),
      },
    });
  }

  function push(updated: MatchScore) {
    socketRef.current?.emit('score:update', { matchId, score: updated });
  }

  function field(key: keyof MatchScore, value: any) {
    if (!score) return;
    push({ ...score, [key]: value });
  }

  function addBall(ball: string) {
    if (!score || matchOver) return;
    const isWide = ball === 'WD';
    const isNoBall = ball === 'NB';
    const isExtra = isWide || isNoBall;
    const isWicket = ball === 'W';
    const runs = ['1','2','3','4','6'].includes(ball) ? +ball : 0;

    // Ball counts — WD and NB don't count as legal deliveries
    const prevLegalBalls = Math.floor(score.overs) * 6 + Math.round((score.overs % 1) * 10);
    const newLegalBalls = prevLegalBalls + (isExtra ? 0 : 1);
    const newOvers = parseFloat((Math.floor(newLegalBalls / 6) + (newLegalBalls % 6) / 10).toFixed(1));
    const overComplete = !isExtra && newLegalBalls % 6 === 0;

    // Bowler balls — WD counts against bowler (1 extra run), NB also counts
    const prevBowlerBalls = Math.floor(score.bowlerOvers) * 6 + Math.round((score.bowlerOvers % 1) * 10);
    const newBowlerBalls = prevBowlerBalls + (isExtra ? 0 : 1);
    const newBowlerOvers = parseFloat((Math.floor(newBowlerBalls / 6) + (newBowlerBalls % 6) / 10).toFixed(1));

    const newLastBalls = [...score.lastBalls.slice(-5), ball];

    // Batter stats — WD: batter gets no ball, no runs. NB: batter gets ball credit but it's a free hit
    const b1Runs = score.batter1Runs + runs;
    const b1Balls = isWide ? score.batter1Balls : score.batter1Balls + 1; // WD = no ball faced; NB = ball faced
    const b1Fours = ball === '4' ? score.batter1Fours + 1 : score.batter1Fours;
    const b1Sixes = ball === '6' ? score.batter1Sixes + 1 : score.batter1Sixes;

    // Strike rotates on odd runs (not on extras with 0 batter runs, not on wicket)
    const strikeRotate = !isWide && !isWicket && runs % 2 !== 0;

    // Total runs this ball: batter runs + extras
    const totalRunsThisBall = runs + (isExtra ? 1 : 0);

    let updated: MatchScore = {
      ...score,
      runs: score.runs + totalRunsThisBall,
      wickets: isWicket ? Math.min(score.wickets + 1, 10) : score.wickets,
      overs: newOvers,
      lastBalls: newLastBalls,
      batter1Runs: b1Runs,
      batter1Balls: b1Balls,
      batter1Fours: b1Fours,
      batter1Sixes: b1Sixes,
      // Partnership resets on wicket, else accumulates batter runs only
      partnership: isWicket ? 0 : score.partnership + runs,
      partnershipBalls: isWicket ? 0 : (isWide ? score.partnershipBalls : score.partnershipBalls + 1),
      bowlerOvers: newBowlerOvers,
      bowlerRuns: score.bowlerRuns + totalRunsThisBall,
      bowlerWickets: isWicket ? score.bowlerWickets + 1 : score.bowlerWickets,
    };

    // Auto-populate lastWicket when wicket falls
    if (isWicket && score.batter1Name) {
      updated.lastWicket = `${score.batter1Name} ${score.batter1Runs} (${score.batter1Balls}b)`;
    }

    // Strike swap on odd runs
    if (strikeRotate) {
      updated = {
        ...updated,
        batter1Name: score.batter2Name, batter1Runs: score.batter2Runs,
        batter1Balls: score.batter2Balls, batter1Fours: score.batter2Fours, batter1Sixes: score.batter2Sixes,
        batter2Name: score.batter1Name, batter2Runs: b1Runs,
        batter2Balls: b1Balls, batter2Fours: b1Fours, batter2Sixes: b1Sixes,
      };
    }

    // Over complete — non-striker comes on strike + prompt bowler change
    if (overComplete) {
      const s1Name = strikeRotate ? updated.batter1Name : score.batter2Name;
      const s1Runs = strikeRotate ? updated.batter1Runs : score.batter2Runs;
      const s1Balls = strikeRotate ? updated.batter1Balls : score.batter2Balls;
      const s1Fours = strikeRotate ? updated.batter1Fours : score.batter2Fours;
      const s1Sixes = strikeRotate ? updated.batter1Sixes : score.batter2Sixes;
      const s2Name = strikeRotate ? updated.batter2Name : score.batter1Name;
      const s2Runs = strikeRotate ? updated.batter2Runs : b1Runs;
      const s2Balls = strikeRotate ? updated.batter2Balls : b1Balls;
      const s2Fours = strikeRotate ? updated.batter2Fours : b1Fours;
      const s2Sixes = strikeRotate ? updated.batter2Sixes : b1Sixes;
      updated = {
        ...updated,
        batter1Name: s1Name, batter1Runs: s1Runs, batter1Balls: s1Balls, batter1Fours: s1Fours, batter1Sixes: s1Sixes,
        batter2Name: s2Name, batter2Runs: s2Runs, batter2Balls: s2Balls, batter2Fours: s2Fours, batter2Sixes: s2Sixes,
        bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0,
      };
    }

    if (updated.overs > 0) updated.crr = parseFloat((updated.runs / updated.overs).toFixed(2));
    if (updated.target && updated.overs < updated.totalOvers) {
      const ballsLeft = (updated.totalOvers - updated.overs) * 6;
      updated.rrr = ballsLeft > 0 ? parseFloat(((updated.target - updated.runs) / ballsLeft * 6).toFixed(2)) : 0;
    }

    // Win condition in 2nd inning — batting team crosses target
    const chaseWon = score.inning === 2 && updated.target !== null && updated.runs >= updated.target;
    const isInningOver = updated.wickets >= 10 || updated.overs >= updated.totalOvers || chaseWon;
    const isMatchOver = isInningOver && score.inning === 2;

    if (isInningOver && score.inning === 1) {
      const firstInningRuns = updated.runs;
      updated = {
        ...updated,
        inning: 2,
        battingTeam: score.bowlingTeam,
        bowlingTeam: score.battingTeam,
        runs: 0, wickets: 0, overs: 0,
        lastBalls: [],
        target: firstInningRuns + 1,
        batter1Name: '', batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0,
        batter2Name: '', batter2Runs: 0, batter2Balls: 0, batter2Fours: 0, batter2Sixes: 0,
        bowlerName: '', bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0,
        partnership: 0, partnershipBalls: 0,
        crr: 0, rrr: 0, lastWicket: '',
      };
      setBowlerPrompt(true);
      setBatterPrompt(false);
    } else if (isMatchOver) {
      setMatchOver(true);
    } else if (overComplete) {
      // Only prompt bowler if inning is NOT over
      setBowlerPrompt(true);
    }

    push(updated);

    // Batter prompt only if wicket fell and match/inning is not over
    if (isWicket && !isMatchOver && !(isInningOver && score.inning === 1)) {
      setBatterPrompt(true);
    }

    // Emit highlight for 4, 6, W
    if (ball === '4' || ball === '6' || ball === 'W') {
      emitHighlight(ball as '4' | '6' | 'W', score.batter1Name || 'Batter');
    }
  }

  if (!score) return (
    <div className="flex justify-center py-10">
      <div className="w-6 h-6 border-2 border-white/10 border-t-green-500 rounded-full animate-spin" />
    </div>
  );

  return (
    <div className="flex flex-col gap-4">

      {/* New Batter Modal — striker out hone pe */}
      {batterPrompt && score && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
          <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-6 flex flex-col gap-4 w-80 shadow-2xl">
            <div className="flex flex-col gap-1">
          <span className="text-white font-bold text-base">Wicket!</span>
              <span className="text-zinc-400 text-sm">Naya batsman kaun aayega?</span>
            </div>
            <input
              autoFocus
              value={newBatterName}
              onChange={(e) => setNewBatterName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newBatterName.trim()) {
                  push({ ...score, batter1Name: newBatterName.trim(), batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0 });
                  setNewBatterName('');
                  setBatterPrompt(false);
                }
              }}
              placeholder="Naye batsman ka naam..."
              className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-red-500/50 placeholder-zinc-600"
            />
            <button
              onClick={() => {
                if (!newBatterName.trim()) return;
                push({ ...score, batter1Name: newBatterName.trim(), batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0 });
                setNewBatterName('');
                setBatterPrompt(false);
              }}
              disabled={!newBatterName.trim()}
              className="flex-1 bg-red-500 hover:bg-red-400 disabled:opacity-40 text-white font-semibold py-2.5 rounded-xl text-sm transition-colors"
            >
              Confirm
            </button>
          </div>
        </div>
      )}

      {/* 2nd Inning Start Banner */}
      {score.inning === 2 && score.runs === 0 && score.wickets === 0 && score.overs === 0 && (
        <div className="bg-blue-500/10 border border-blue-500/30 rounded-2xl px-4 py-3 flex items-center gap-2">
          <span className="text-blue-400 font-bold text-sm">2nd Inning Start!</span>
          <span className="text-zinc-400 text-xs">{score.battingTeam} ko target hai {score.target} runs</span>
        </div>
      )}

      {/* Match Over Banner */}
      {matchOver && (
        <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-2xl px-4 py-3 flex items-center gap-2">
          <span className="text-yellow-400 font-bold text-sm">Match Over!</span>
          <span className="text-zinc-400 text-xs">
            {score.target && score.runs >= score.target
              ? `${score.battingTeam} won by ${10 - score.wickets} wickets`
              : score.wickets >= 10
              ? `${score.bowlingTeam} won by ${(score.target ?? 0) - score.runs - 1} runs (All out)`
              : `${score.bowlingTeam} won by ${(score.target ?? 0) - score.runs - 1} runs (${score.totalOvers} overs)`
            }
          </span>
        </div>
      )}

      {/* Bowler Change Modal — over complete hone pe */}
      {bowlerPrompt && score && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
          <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-6 flex flex-col gap-4 w-80 shadow-2xl">
            <div className="flex flex-col gap-1">
          <span className="text-white font-bold text-base">Over Complete!</span>
              <span className="text-zinc-400 text-sm">Naya bowler kaun hai?</span>
            </div>
            <input
              autoFocus
              value={newBowlerName}
              onChange={(e) => setNewBowlerName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newBowlerName.trim()) {
                  push({ ...score, bowlerName: newBowlerName.trim(), bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0 });
                  setNewBowlerName('');
                  setBowlerPrompt(false);
                }
              }}
              placeholder="Bowler ka naam..."
              className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-green-500/50 placeholder-zinc-600"
            />
            <div className="flex gap-2">
              <button
                onClick={() => {
                  if (!newBowlerName.trim()) return;
                  push({ ...score, bowlerName: newBowlerName.trim(), bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0 });
                  setNewBowlerName('');
                  setBowlerPrompt(false);
                }}
                disabled={!newBowlerName.trim()}
                className="flex-1 bg-green-500 hover:bg-green-400 disabled:opacity-40 text-white font-semibold py-2.5 rounded-xl text-sm transition-colors"
              >
                Confirm
              </button>
              <button
                onClick={() => setBowlerPrompt(false)}
                className="px-4 py-2.5 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white text-sm transition-colors"
              >
                Skip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* End Match Modal */}
      {endMatchPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-6 flex flex-col gap-4 w-full max-w-sm shadow-2xl">
            <div className="flex flex-col gap-1">
              <span className="text-white font-bold text-base">End Match & Save Highlights</span>
              <span className="text-zinc-400 text-sm">Yeh match ka score aur saare highlights save ho jayenge. Phir score reset ho jaega naye match ke liye.</span>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-zinc-500 text-xs">Match ka naam (summary mein dikhega)</label>
              <input
                autoFocus
                value={endMatchTitle}
                onChange={(e) => setEndMatchTitle(e.target.value)}
                placeholder={matchTitle}
                className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-orange-500/50 placeholder-zinc-600"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setSummaryReady(false);
                  socketRef.current?.emit('score:reset', { matchId, matchTitle: endMatchTitle.trim() || matchTitle });
                  setEndMatchPrompt(false);
                  setEndMatchTitle('');
                  setStreamStartSet(false);
                  streamStartRef.current = null;
                }}
                className="flex-1 bg-orange-500 hover:bg-orange-400 text-white font-semibold py-2.5 rounded-xl text-sm transition-colors flex items-center justify-center gap-2"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v14a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
                Save & Start New Match
              </button>
              <button
                onClick={() => { setEndMatchPrompt(false); setEndMatchTitle(''); }}
                className="px-4 py-2.5 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white text-sm transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-white font-semibold">{matchTitle}</p>
          <p className="text-zinc-500 text-xs">Koi bhi change karo — instantly live ho jaega</p>
        </div>
        <div className="flex items-center gap-2">
          {summaryReady && (
            <a
              href={`/match/${matchId}/summary`}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-green-400 border border-green-500/20 px-3 py-1.5 rounded-lg hover:bg-green-500/10 transition-colors flex items-center gap-1"
            >
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              Summary
            </a>
          )}
          <button
            onClick={() => setEndMatchPrompt(true)}
            className="text-xs text-orange-400 border border-orange-500/20 px-3 py-1.5 rounded-lg hover:bg-orange-500/10 transition-colors flex items-center gap-1.5"
          >
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>
            End Match
          </button>
        </div>
      </div>

      {/* YT Highlights Config */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex flex-col gap-3">
        <p className="text-zinc-400 text-xs uppercase tracking-widest">YT Highlights Tracker</p>
        <div className="flex flex-col gap-2">
          <input
            value={ytVideoId}
            onChange={(e) => setYtVideoId(e.target.value)}
            placeholder="YouTube Video ID (e.g. dQw4w9WgXcQ)"
            className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500/50 placeholder-zinc-600 font-mono"
          />
          <button
            onClick={() => { streamStartRef.current = Date.now(); setStreamStartSet(true); }}
            className={`text-xs font-semibold px-4 py-2 rounded-lg transition-colors ${
              streamStartSet
                ? 'bg-green-500/20 border border-green-500/40 text-green-400'
                : 'bg-blue-500 hover:bg-blue-400 text-white'
            }`}
          >
            {streamStartSet ? '✓ Stream Start Time Set' : 'Mark Stream Start Time'}
          </button>
          {streamStartSet && <p className="text-zinc-500 text-xs">Ab 4/6/W press karne pe auto highlight save hoga</p>}
        </div>
      </div>

      {/* Live Preview */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:justify-between">
        <div>
          <span className="text-white font-bold text-xl sm:text-2xl">{score.battingTeam} {score.runs}/{score.wickets}</span>
          <span className="text-zinc-500 text-sm ml-2">({score.overs}/{score.totalOvers} ov)</span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {score.lastBalls.slice(-6).map((b, i) => (
            <span key={i} className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center ${BALLS[b] || 'bg-zinc-700 text-white'}`}>{b}</span>
          ))}
        </div>
      </div>

      {/* Ball Buttons */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex flex-col gap-2">
        <p className="text-zinc-400 text-xs uppercase tracking-widest">Ball Result</p>
        <div className="grid grid-cols-5 sm:grid-cols-9 gap-2">
          {Object.entries(BALLS).map(([ball, cls]) => (
            <button key={ball} onClick={() => addBall(ball)}
              disabled={matchOver}
              className={`h-12 rounded-xl font-bold text-base transition-all active:scale-95 hover:brightness-125 disabled:opacity-30 disabled:cursor-not-allowed ${cls}`}>
              {ball}
            </button>
          ))}
        </div>
      </div>

      {/* All Fields */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex flex-col gap-4">

        {/* Match Info */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <TextInput label="Batting Team" value={score.battingTeam} onBlur={(v) => field('battingTeam', v)} />
          <TextInput label="Bowling Team" value={score.bowlingTeam} onBlur={(v) => field('bowlingTeam', v)} />
          <NumInput label="Runs" value={score.runs} onChange={(v) => field('runs', v)} />
          <NumInput label="Wickets" value={score.wickets} onChange={(v) => field('wickets', v)} />
          <NumInput label="Overs" value={score.overs} onChange={(v) => field('overs', v)} />
          <div className="flex flex-col gap-1">
            <label className="text-zinc-500 text-xs">Total Overs</label>
            <div className="flex gap-1.5 flex-wrap">
              {[5, 10, 15, 20, 25, 50].map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => field('totalOvers', o)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    score.totalOvers === o
                      ? 'bg-green-500 border-green-500 text-white'
                      : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:border-green-500/50 hover:text-white'
                  }`}
                >
                  {o}
                </button>
              ))}
              <input
                type="number"
                min={1}
                value={score.totalOvers}
                onChange={(e) => { const v = +e.target.value; if (v > 0) field('totalOvers', v); }}
                className="w-16 bg-zinc-800 border border-zinc-700 rounded-lg px-2 py-1.5 text-xs text-white text-center outline-none focus:border-green-500/50"
                title="Custom overs"
              />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-zinc-500 text-xs">Match Type</label>
            <select value={score.matchType} onChange={(e) => field('matchType', e.target.value)}
              className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500/50">
              <option>T20</option><option>ODI</option><option>Test</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-zinc-500 text-xs">Inning</label>
            <select value={score.inning} onChange={(e) => field('inning', +e.target.value)}
              className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500/50">
              <option value={1}>1st</option><option value={2}>2nd</option>
            </select>
          </div>
          <NumInput label="Target (2nd inning)" value={score.target || 0} onChange={(v) => field('target', v || null)} />
          <TextInput label="Toss Info" value={score.tossInfo} onBlur={(v) => field('tossInfo', v)} placeholder="India won toss..." />
        </div>

        <div className="h-px bg-zinc-800" />

        {/* Batter 1 */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-green-400 text-xs font-medium">Batter 1 (On Strike)</span>
            <button onClick={() => push({
              ...score,
              batter1Name: score.batter2Name, batter1Runs: score.batter2Runs, batter1Balls: score.batter2Balls, batter1Fours: score.batter2Fours, batter1Sixes: score.batter2Sixes,
              batter2Name: score.batter1Name, batter2Runs: score.batter1Runs, batter2Balls: score.batter1Balls, batter2Fours: score.batter1Fours, batter2Sixes: score.batter1Sixes,
            })} className="text-xs text-blue-400 border border-blue-500/20 px-2 py-1 rounded-lg hover:bg-blue-500/10 transition-colors">
              ⇄ Strike Swap
            </button>
          </div>
          <TextInput label="Name" value={score.batter1Name} onBlur={(v) => field('batter1Name', v)} />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <NumInput label="Runs" value={score.batter1Runs} onChange={(v) => field('batter1Runs', v)} />
            <NumInput label="Balls" value={score.batter1Balls} onChange={(v) => field('batter1Balls', v)} />
            <NumInput label="4s" value={score.batter1Fours} onChange={(v) => field('batter1Fours', v)} />
            <NumInput label="6s" value={score.batter1Sixes} onChange={(v) => field('batter1Sixes', v)} />
          </div>
        </div>

        <div className="h-px bg-zinc-800" />

        {/* Batter 2 */}
        <div className="flex flex-col gap-2">
          <span className="text-zinc-400 text-xs font-medium">Batter 2 (Non-striker)</span>
          <TextInput label="Name" value={score.batter2Name} onBlur={(v) => field('batter2Name', v)} />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <NumInput label="Runs" value={score.batter2Runs} onChange={(v) => field('batter2Runs', v)} />
            <NumInput label="Balls" value={score.batter2Balls} onChange={(v) => field('batter2Balls', v)} />
            <NumInput label="4s" value={score.batter2Fours} onChange={(v) => field('batter2Fours', v)} />
            <NumInput label="6s" value={score.batter2Sixes} onChange={(v) => field('batter2Sixes', v)} />
          </div>
        </div>

        <div className="h-px bg-zinc-800" />

        {/* Bowler */}
        <div className="flex flex-col gap-2">
          <span className="text-red-400 text-xs font-medium">Bowler</span>
          <TextInput label="Name" value={score.bowlerName} onBlur={(v) => field('bowlerName', v)} />
          <div className="grid grid-cols-3 gap-2">
            <NumInput label="Overs" value={score.bowlerOvers} onChange={(v) => field('bowlerOvers', v)} />
            <NumInput label="Runs" value={score.bowlerRuns} onChange={(v) => field('bowlerRuns', v)} />
            <NumInput label="Wickets" value={score.bowlerWickets} onChange={(v) => field('bowlerWickets', v)} />
          </div>
        </div>

        <div className="h-px bg-zinc-800" />

        <TextInput label="Last Wicket" value={score.lastWicket} onBlur={(v) => field('lastWicket', v)} placeholder="e.g. Rohit 67 b Bumrah" />
      </div>
    </div>
  );
}
