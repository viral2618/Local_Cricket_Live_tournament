'use client';
import { useState, useEffect, useRef } from 'react';
import { useLiveScore, useScoreSocket, MatchScore } from '@/hooks/useLiveScore';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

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

// Box Cricket — NB ke baad free hit, free hit pe runs +1 bonus
const BOX_BALLS: Record<string, string> = {
  '0': 'bg-zinc-700 text-zinc-300',
  '1': 'bg-zinc-600 text-white',
  '2': 'bg-zinc-600 text-white',
  '3': 'bg-zinc-600 text-white',
  '4': 'bg-blue-500 text-white',
  '6': 'bg-green-500 text-white',
  'W': 'bg-red-500 text-white',
  'NB': 'bg-orange-500 text-white text-xs',
  // Free hit balls — shown after NB
  'FH-0': 'bg-purple-700 text-white text-xs',
  'FH-1': 'bg-purple-600 text-white text-xs',
  'FH-2': 'bg-purple-600 text-white text-xs',
  'FH-4': 'bg-purple-500 text-white text-xs',
  'FH-6': 'bg-purple-400 text-white text-xs',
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

interface Props { matchId: string; matchTitle: string; teamHome?: string; teamAway?: string; }

export default function ScoreControl({ matchId, matchTitle, teamHome, teamAway }: Props) {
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
  const [freeHit, setFreeHit] = useState(false);
  // Optimistic local name state for dropdowns
  const [localBatter1, setLocalBatter1] = useState('');
  const [localBatter2, setLocalBatter2] = useState('');
  const [localBowler, setLocalBowler] = useState('');
  useEffect(() => { if (score?.batter1Name) setLocalBatter1(score.batter1Name); }, [score?.batter1Name]);
  useEffect(() => { if (score?.batter2Name) setLocalBatter2(score.batter2Name); }, [score?.batter2Name]);
  useEffect(() => { if (score?.bowlerName) setLocalBowler(score.bowlerName); }, [score?.bowlerName]);
  // Track dismissed batters — array so it persists correctly across renders
  const [dismissedBatters, setDismissedBatters] = useState<string[]>([]);

  // ── Opener + Bowler selection before 1st ball of each inning ──
  const [openerStep, setOpenerStep] = useState<'select' | 'playing'>('select');
  const [opener1, setOpener1] = useState('');
  const [opener2, setOpener2] = useState('');
  const [openingBowler, setOpeningBowler] = useState('');
  const [inning2OpenerStep, setInning2OpenerStep] = useState<'select' | 'playing'>('playing');
  const [inning2Opener1, setInning2Opener1] = useState('');
  const [inning2Opener2, setInning2Opener2] = useState('');
  const [inning2Bowler, setInning2Bowler] = useState('');

  // ── NEW: Setup wizard state ──
  // step: 'toss' | 'playing11' | 'playing' — shown only when score is fresh
  const [setupStep, setSetupStep] = useState<'toss' | 'playing11' | 'playing'>('toss');
  const [tossWinner, setTossWinner] = useState('');
  const [tossBatFirst, setTossBatFirst] = useState('');
  // playing 11 — 11 slots each
  const [p11Home, setP11Home] = useState<string[]>(Array(11).fill(''));
  const [p11Away, setP11Away] = useState<string[]>(Array(11).fill(''));
  // parsed lists
  const [homeSquad, setHomeSquad] = useState<string[]>([]);
  const [awaySquad, setAwaySquad] = useState<string[]>([]);
  // track which team is batting in inning 1
  const [battingTeamInning1, setBattingTeamInning1] = useState('');
  // true when squads were already saved to DB for this match — skip playing11 step
  const [squadsAlreadySaved, setSquadsAlreadySaved] = useState(false);

  const { token } = useAuthStore();

  // Load squads from DB on mount — bypass cache
  // If squads already exist in DB, skip playing11 step entirely
  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000'}/api/matches/${matchId}`)
      .then(r => r.json())
      .then((m: any) => {
        if (m.home_squad?.length) {
          setHomeSquad(m.home_squad);
          setP11Home(m.home_squad.concat(Array(Math.max(0, 11 - m.home_squad.length)).fill('')));
        }
        if (m.away_squad?.length) {
          setAwaySquad(m.away_squad);
          setP11Away(m.away_squad.concat(Array(Math.max(0, 11 - m.away_squad.length)).fill('')));
        }
        // Squads already saved — skip playing11 step on next fresh match start
        if (m.home_squad?.length || m.away_squad?.length) {
          setSquadsAlreadySaved(true);
          setSetupStep('playing');
        }
      }).catch(() => {});
  }, [matchId]);

  const isBoxCricket = score?.matchType === 'Box Cricket';

  // Is this a fresh match (no balls bowled yet)?
  const isFresh = !!score && score.runs === 0 && score.wickets === 0 && score.overs === 0 && score.inning === 1 && !score.battingTeam;

  // battingSquad = home squad if batting team matches teamHome, else away squad
  // Use score.battingTeam directly — no dependency on battingTeamInning1
  const battingSquad = score?.battingTeam === teamHome ? homeSquad
    : score?.battingTeam === teamAway ? awaySquad
    : homeSquad.length ? homeSquad : awaySquad;
  const bowlingSquad = score?.battingTeam === teamHome ? awaySquad
    : score?.battingTeam === teamAway ? homeSquad
    : awaySquad.length ? awaySquad : homeSquad;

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
    if (!matchId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(matchId)) {
      console.error('ScoreControl push — invalid matchId:', matchId);
      return;
    }
    socketRef.current?.emit('score:update', { matchId, score: updated });
  }

  function field(key: keyof MatchScore, value: any) {
    if (!score) return;
    push({ ...score, [key]: value });
  }

  function addBall(ball: string) {
    if (!score || matchOver) return;

    // Box Cricket: free hit pe W nahi hota, aur runs +1 bonus
    const isFreeHitBall = ball.startsWith('FH-');
    const actualBall = isFreeHitBall ? ball.replace('FH-', '') : ball;

    const isWide = actualBall === 'WD';
    const isNoBall = actualBall === 'NB';
    const isExtra = isWide || isNoBall;
    const isWicket = actualBall === 'W' && !freeHit; // free hit pe wicket nahi
    const baseRuns = ['1','2','3','4','6'].includes(actualBall) ? +actualBall : 0;
    // Box Cricket free hit bonus: +1 run
    const runs = (isFreeHitBall || freeHit) && baseRuns > 0 ? baseRuns + 1 : baseRuns;

    // Ball counts — WD, NB and Free Hit don't count as legal deliveries
    const prevLegalBalls = Math.floor(score.overs) * 6 + Math.round((score.overs % 1) * 10);
    const newLegalBalls = prevLegalBalls + (isExtra || isFreeHitBall ? 0 : 1);
    const newOvers = parseFloat((Math.floor(newLegalBalls / 6) + (newLegalBalls % 6) / 10).toFixed(1));
    const overComplete = !isExtra && !isFreeHitBall && newLegalBalls % 6 === 0;

    // Bowler balls — WD, NB and Free Hit don't count against bowler
    const prevBowlerBalls = Math.floor(score.bowlerOvers) * 6 + Math.round((score.bowlerOvers % 1) * 10);
    const newBowlerBalls = prevBowlerBalls + (isExtra || isFreeHitBall ? 0 : 1);
    const newBowlerOvers = parseFloat((Math.floor(newBowlerBalls / 6) + (newBowlerBalls % 6) / 10).toFixed(1));

    const newLastBalls = [...score.lastBalls.slice(-5), ball];

    // Batter stats — WD: batter gets no ball, no runs. NB: batter gets ball credit but it's a free hit
    const b1Runs = score.batter1Runs + runs;
    const b1Balls = (isWide || isNoBall) ? score.batter1Balls : score.batter1Balls + 1; // WD & NB = no ball faced
    const b1Fours = (actualBall === '4') ? score.batter1Fours + 1 : score.batter1Fours;
    const b1Sixes = (actualBall === '6') ? score.batter1Sixes + 1 : score.batter1Sixes;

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

    // Auto-populate lastWicket when wicket falls — capture name BEFORE any strike swap
    if (isWicket && score.batter1Name) {
      updated.lastWicket = `${score.batter1Name} ${score.batter1Runs} (${score.batter1Balls}b)`;
      const dismissedName = score.batter1Name;
      setDismissedBatters(prev => prev.includes(dismissedName) ? prev : [...prev, dismissedName]);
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
      setDismissedBatters([]);
      // Show 2nd inning opener selection instead of bowlerPrompt
      setInning2OpenerStep('select');
      setInning2Opener1(''); setInning2Opener2(''); setInning2Bowler('');
      setBatterPrompt(false);
    } else if (isMatchOver) {
      setMatchOver(true);
    } else if (overComplete) {
      // Only prompt bowler if inning is NOT over
      setBowlerPrompt(true);
    }

    push(updated);

    // Box Cricket: NB ke baad next ball free hit
    if (isBoxCricket) {
      setFreeHit(isNoBall);
    }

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

  // ── 1st Inning opener + bowler selection ──
  const showOpenerSelect =
    setupStep === 'playing' &&
    score.inning === 1 &&
    openerStep === 'select' &&
    !score.batter1Name &&
    !!score.battingTeam;

  if (showOpenerSelect) {
    const batSquad = score.battingTeam === teamHome ? homeSquad : score.battingTeam === teamAway ? awaySquad : [];
    const bowlSquad = score.battingTeam === teamHome ? awaySquad : score.battingTeam === teamAway ? homeSquad : [];
    const canStart = opener1 && opener2 && opener1 !== opener2 && openingBowler;
    return (
      <div className="flex flex-col gap-4">
        <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-white font-bold text-base">🏏 Openers &amp; Bowler Select Karo</span>
            <span className="text-zinc-500 text-xs">{score.battingTeam} batting — pehle 2 batters aur opening bowler choose karo</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-green-400 text-xs font-semibold">Opener 1 (On Strike)</label>
            {batSquad.length > 0 ? (
              <select value={opener1} onChange={e => setOpener1(e.target.value)}
                className="bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-green-500/50">
                <option value="">-- Select --</option>
                {batSquad.filter(p => p !== opener2).map((p, i) => <option key={i} value={p}>{p}</option>)}
              </select>
            ) : (
              <input value={opener1} onChange={e => setOpener1(e.target.value)} placeholder="Opener 1 naam..."
                className="bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-green-500/50 placeholder-zinc-600" />
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-zinc-400 text-xs font-semibold">Opener 2 (Non-striker)</label>
            {batSquad.length > 0 ? (
              <select value={opener2} onChange={e => setOpener2(e.target.value)}
                className="bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-green-500/50">
                <option value="">-- Select --</option>
                {batSquad.filter(p => p !== opener1).map((p, i) => <option key={i} value={p}>{p}</option>)}
              </select>
            ) : (
              <input value={opener2} onChange={e => setOpener2(e.target.value)} placeholder="Opener 2 naam..."
                className="bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-green-500/50 placeholder-zinc-600" />
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-red-400 text-xs font-semibold">Opening Bowler</label>
            {bowlSquad.length > 0 ? (
              <select value={openingBowler} onChange={e => setOpeningBowler(e.target.value)}
                className="bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-red-500/50">
                <option value="">-- Select --</option>
                {bowlSquad.map((p, i) => <option key={i} value={p}>{p}</option>)}
              </select>
            ) : (
              <input value={openingBowler} onChange={e => setOpeningBowler(e.target.value)} placeholder="Bowler naam..."
                className="bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-red-500/50 placeholder-zinc-600" />
            )}
          </div>
          <button disabled={!canStart}
            onClick={() => {
              push({ ...score, batter1Name: opener1, batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0, batter2Name: opener2, batter2Runs: 0, batter2Balls: 0, batter2Fours: 0, batter2Sixes: 0, bowlerName: openingBowler, bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0 });
              setOpenerStep('playing');
            }}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-green-500 to-emerald-500 disabled:opacity-40 text-white font-bold text-sm shadow-lg shadow-green-500/20 transition-all hover:from-green-400 hover:to-emerald-400">
            🏏 Match Shuru Karo!
          </button>
        </div>
      </div>
    );
  }

  // ── 2nd Inning opener + bowler selection ──
  const showInning2Select =
    score.inning === 2 &&
    inning2OpenerStep === 'select' &&
    !score.batter1Name &&
    !!score.battingTeam;

  if (showInning2Select) {
    const batSquad2 = score.battingTeam === teamHome ? homeSquad : score.battingTeam === teamAway ? awaySquad : [];
    const bowlSquad2 = score.battingTeam === teamHome ? awaySquad : score.battingTeam === teamAway ? homeSquad : [];
    const canStart2 = inning2Opener1 && inning2Opener2 && inning2Opener1 !== inning2Opener2 && inning2Bowler;
    return (
      <div className="flex flex-col gap-4">
        <div className="bg-blue-500/10 border border-blue-500/30 rounded-2xl px-4 py-3 flex items-center gap-2">
          <span className="text-blue-400 font-bold text-sm">2nd Inning!</span>
          <span className="text-zinc-400 text-xs">{score.battingTeam} ko target hai {score.target} runs</span>
        </div>
        <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-white font-bold text-base">🏏 2nd Inning Openers &amp; Bowler</span>
            <span className="text-zinc-500 text-xs">{score.battingTeam} batting — openers aur bowler select karo</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-green-400 text-xs font-semibold">Opener 1 (On Strike)</label>
            {batSquad2.length > 0 ? (
              <select value={inning2Opener1} onChange={e => setInning2Opener1(e.target.value)}
                className="bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-green-500/50">
                <option value="">-- Select --</option>
                {batSquad2.filter(p => p !== inning2Opener2).map((p, i) => <option key={i} value={p}>{p}</option>)}
              </select>
            ) : (
              <input value={inning2Opener1} onChange={e => setInning2Opener1(e.target.value)} placeholder="Opener 1 naam..."
                className="bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-green-500/50 placeholder-zinc-600" />
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-zinc-400 text-xs font-semibold">Opener 2 (Non-striker)</label>
            {batSquad2.length > 0 ? (
              <select value={inning2Opener2} onChange={e => setInning2Opener2(e.target.value)}
                className="bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-green-500/50">
                <option value="">-- Select --</option>
                {batSquad2.filter(p => p !== inning2Opener1).map((p, i) => <option key={i} value={p}>{p}</option>)}
              </select>
            ) : (
              <input value={inning2Opener2} onChange={e => setInning2Opener2(e.target.value)} placeholder="Opener 2 naam..."
                className="bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-green-500/50 placeholder-zinc-600" />
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-red-400 text-xs font-semibold">Opening Bowler</label>
            {bowlSquad2.length > 0 ? (
              <select value={inning2Bowler} onChange={e => setInning2Bowler(e.target.value)}
                className="bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-red-500/50">
                <option value="">-- Select --</option>
                {bowlSquad2.map((p, i) => <option key={i} value={p}>{p}</option>)}
              </select>
            ) : (
              <input value={inning2Bowler} onChange={e => setInning2Bowler(e.target.value)} placeholder="Bowler naam..."
                className="bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-red-500/50 placeholder-zinc-600" />
            )}
          </div>
          <button disabled={!canStart2}
            onClick={() => {
              push({ ...score, batter1Name: inning2Opener1, batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0, batter2Name: inning2Opener2, batter2Runs: 0, batter2Balls: 0, batter2Fours: 0, batter2Sixes: 0, bowlerName: inning2Bowler, bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0 });
              setInning2OpenerStep('playing');
            }}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-blue-500 to-indigo-500 disabled:opacity-40 text-white font-bold text-sm shadow-lg shadow-blue-500/20 transition-all hover:from-blue-400 hover:to-indigo-400">
            🏏 2nd Inning Shuru Karo!
          </button>
        </div>
      </div>
    );
  }

  // ── SETUP WIZARD — show only on fresh match ──
  if (isFresh && setupStep !== 'playing') {
    const t1 = teamHome || 'Team A';
    const t2 = teamAway || 'Team B';

    // Step 1: Toss
    if (setupStep === 'toss') return (
      <div className="flex flex-col gap-4">
        <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-white font-bold text-base">Toss — Kaun jeeta?</span>
            <span className="text-zinc-500 text-xs">Pehle toss winner select karo</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {[t1, t2].map(t => (
              <button key={t} onClick={() => setTossWinner(t)}
                className={`py-4 rounded-2xl font-bold text-sm border transition-all ${
                  tossWinner === t
                    ? 'bg-yellow-500/20 border-yellow-500/40 text-yellow-300'
                    : 'bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-white'
                }`}>
                {t}
              </button>
            ))}
          </div>
          {tossWinner && (
            <>
              <div className="flex flex-col gap-1">
                <span className="text-zinc-400 text-sm">{tossWinner} ne choose kiya:</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {['Batting', 'Bowling'].map(choice => (
                  <button key={choice} onClick={() => setTossBatFirst(choice === 'Batting' ? tossWinner : (tossWinner === t1 ? t2 : t1))}
                    className={`py-4 rounded-2xl font-bold text-sm border transition-all ${
                      tossBatFirst === (choice === 'Batting' ? tossWinner : (tossWinner === t1 ? t2 : t1))
                        ? 'bg-green-500/20 border-green-500/40 text-green-300'
                        : 'bg-white/[0.03] border-white/[0.07] text-zinc-400 hover:text-white'
                    }`}>
                    {choice} First
                  </button>
                ))}
              </div>
            </>
          )}
          {tossBatFirst && (
            <button
              onClick={() => {
                // If squads already saved in DB, skip playing11 step
                if (squadsAlreadySaved) {
                  const bowlFirst = tossBatFirst === t1 ? t2 : t1;
                  push({ ...score, battingTeam: tossBatFirst, bowlingTeam: bowlFirst, tossInfo: `${tossWinner} won toss, chose to ${tossBatFirst === tossWinner ? 'bat' : 'bowl'} first` });
                  setBattingTeamInning1(tossBatFirst);
                  setSetupStep('playing');
                } else {
                  setSetupStep('playing11');
                }
              }}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-green-500 to-emerald-500 text-white font-bold text-sm shadow-lg shadow-green-500/20 transition-all hover:from-green-400 hover:to-emerald-400">
              {squadsAlreadySaved ? '🏏 Match Shuru Karo!' : 'Next → Playing 11'}
            </button>
          )}
        </div>
        {/* Skip option */}
        <button onClick={() => {
          setSetupStep('playing');
          if (tossBatFirst) {
            const bowlFirst = tossBatFirst === t1 ? t2 : t1;
            push({ ...score, battingTeam: tossBatFirst, bowlingTeam: bowlFirst, tossInfo: `${tossWinner} won toss, chose to ${tossBatFirst === tossWinner ? 'bat' : 'bowl'} first` });
            setBattingTeamInning1(tossBatFirst);
          }
        }} className="text-zinc-600 text-xs text-center hover:text-zinc-400 transition-colors">
          Skip setup → Manual mode
        </button>
      </div>
    );

    // Step 2: Playing 11
    if (setupStep === 'playing11') {
      const batFirst = tossBatFirst || t1;
      const bowlFirst = batFirst === t1 ? t2 : t1;
      return (
        <div className="flex flex-col gap-4">
          <div className="bg-white/[0.03] border border-white/[0.07] rounded-2xl p-5 flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-white font-bold text-base">Playing 11 Enter Karo</span>
              <span className="text-zinc-500 text-xs">Dono teams ke 11-11 players ke naam likho</span>
            </div>
            <div className="overflow-x-auto rounded-xl border border-white/[0.06]">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-white/[0.06] bg-white/[0.02]">
                    <th className="text-zinc-600 font-semibold text-left px-3 py-2 w-8">#</th>
                    <th className="text-green-400 font-semibold text-left px-3 py-2">{batFirst} (Bat First)</th>
                    <th className="text-blue-400 font-semibold text-left px-3 py-2">{bowlFirst} (Bowl First)</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: 11 }).map((_, i) => (
                    <tr key={i} className={`border-b border-white/[0.03] ${i % 2 !== 0 ? 'bg-white/[0.01]' : ''}`}>
                      <td className="text-zinc-700 px-3 py-1.5 tabular-nums">{i + 1}</td>
                      <td className="px-2 py-1">
                        <input
                          className="w-full bg-transparent border border-white/[0.06] focus:border-green-500/40 rounded-lg px-2 py-1 text-white placeholder-zinc-700 outline-none transition-all text-xs"
                          placeholder="Player name"
                          value={p11Home[i]}
                          onChange={e => setP11Home(prev => prev.map((v, j) => j === i ? e.target.value : v))}
                        />
                      </td>
                      <td className="px-2 py-1">
                        <input
                          className="w-full bg-transparent border border-white/[0.06] focus:border-blue-500/40 rounded-lg px-2 py-1 text-white placeholder-zinc-700 outline-none transition-all text-xs"
                          placeholder="Player name"
                          value={p11Away[i]}
                          onChange={e => setP11Away(prev => prev.map((v, j) => j === i ? e.target.value : v))}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              onClick={() => {
                const squad1 = p11Home.filter(Boolean);
                const squad2 = p11Away.filter(Boolean);
                setHomeSquad(squad1);
                setAwaySquad(squad2);
                setBattingTeamInning1(batFirst);
                setSquadsAlreadySaved(true);
                // Save squads to DB
                apiFetch(`/api/matches/${matchId}/squad`, {
                  method: 'PATCH',
                  body: JSON.stringify({ home_squad: squad1, away_squad: squad2 }),
                }, token ?? undefined).catch(() => {});
                // Push initial score with teams + toss info
                push({
                  ...score,
                  battingTeam: batFirst,
                  bowlingTeam: bowlFirst,
                  tossInfo: `${tossWinner} won toss, chose to ${tossBatFirst === tossWinner ? 'bat' : 'bowl'} first`,
                });
                setSetupStep('playing');
              }}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-green-500 to-emerald-500 text-white font-bold text-sm shadow-lg shadow-green-500/20 transition-all hover:from-green-400 hover:to-emerald-400">
              🏏 Match Shuru Karo!
            </button>
          </div>
          <button onClick={() => {
            setBattingTeamInning1(batFirst);
            push({ ...score, battingTeam: batFirst, bowlingTeam: bowlFirst, tossInfo: `${tossWinner} won toss, chose to ${tossBatFirst === tossWinner ? 'bat' : 'bowl'} first` });
            setSetupStep('playing');
          }} className="text-zinc-600 text-xs text-center hover:text-zinc-400 transition-colors">
            Skip Playing 11 → Start without list
          </button>
        </div>
      );
    }
  }

  return (
    <div className="flex flex-col gap-4">

      {/* New Batter Modal — striker out hone pe */}
      {batterPrompt && score && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-5 flex flex-col gap-4 w-full max-w-sm shadow-2xl">
            <div className="flex flex-col gap-1">
              <span className="text-white font-bold text-base">🏏 Wicket!</span>
              <span className="text-zinc-400 text-sm">Naya batsman kaun aayega?</span>
            </div>
            {/* Show squad list if available */}
            {battingSquad.length > 0 ? (
              <div className="flex flex-col gap-2 max-h-48 overflow-y-auto">
                {battingSquad
                  .filter(p => !dismissedBatters.includes(p) && p !== score.batter2Name)
                  .map((player, i) => (
                    <button key={`batter-${i}-${player}`}
                      onClick={() => {
                        push({ ...score, batter1Name: player, batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0 });
                        setBatterPrompt(false);
                      }}
                      className="text-left px-4 py-2.5 rounded-xl bg-white/[0.04] hover:bg-green-500/15 border border-white/[0.07] hover:border-green-500/30 text-white text-sm font-medium transition-all">
                      {player}
                    </button>
                  ))}
              </div>
            ) : (
              <input
                autoFocus
                value={newBatterName}
                onChange={e => setNewBatterName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && newBatterName.trim()) {
                    push({ ...score, batter1Name: newBatterName.trim(), batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0 });
                    setNewBatterName(''); setBatterPrompt(false);
                  }
                }}
                placeholder="Naye batsman ka naam..."
                className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-red-500/50 placeholder-zinc-600"
              />
            )}
            {battingSquad.length === 0 && (
              <button
                onClick={() => {
                  if (!newBatterName.trim()) return;
                  push({ ...score, batter1Name: newBatterName.trim(), batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0 });
                  setNewBatterName(''); setBatterPrompt(false);
                }}
                disabled={!newBatterName.trim()}
                className="bg-red-500 hover:bg-red-400 disabled:opacity-40 text-white font-semibold py-2.5 rounded-xl text-sm transition-colors">
                Confirm
              </button>
            )}
            <button onClick={() => setBatterPrompt(false)} className="text-zinc-600 text-xs text-center hover:text-zinc-400">Cancel</button>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-5 flex flex-col gap-4 w-full max-w-sm shadow-2xl">
            <div className="flex flex-col gap-1">
              <span className="text-white font-bold text-base">Over Complete!</span>
              <span className="text-zinc-400 text-sm">Naya bowler kaun hai?</span>
            </div>
            {/* Show bowling squad if available */}
            {bowlingSquad.length > 0 ? (
              <div className="flex flex-col gap-2 max-h-48 overflow-y-auto">
                {bowlingSquad
                  .filter(p => p !== score.bowlerName)
                  .map((player, i) => (
                    <button key={`bowler-${i}-${player}`}
                      onClick={() => {
                        push({ ...score, bowlerName: player, bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0 });
                        setBowlerPrompt(false);
                      }}
                      className="text-left px-4 py-2.5 rounded-xl bg-white/[0.04] hover:bg-blue-500/15 border border-white/[0.07] hover:border-blue-500/30 text-white text-sm font-medium transition-all">
                      {player}
                    </button>
                  ))}
              </div>
            ) : (
              <input
                autoFocus
                value={newBowlerName}
                onChange={e => setNewBowlerName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && newBowlerName.trim()) {
                    push({ ...score, bowlerName: newBowlerName.trim(), bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0 });
                    setNewBowlerName(''); setBowlerPrompt(false);
                  }
                }}
                placeholder="Bowler ka naam..."
                className="bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-2.5 text-white text-sm outline-none focus:border-green-500/50 placeholder-zinc-600"
              />
            )}
            <div className="flex gap-2">
              {bowlingSquad.length === 0 && (
                <button
                  onClick={() => {
                    if (!newBowlerName.trim()) return;
                    push({ ...score, bowlerName: newBowlerName.trim(), bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0 });
                    setNewBowlerName(''); setBowlerPrompt(false);
                  }}
                  disabled={!newBowlerName.trim()}
                  className="flex-1 bg-green-500 hover:bg-green-400 disabled:opacity-40 text-white font-semibold py-2.5 rounded-xl text-sm transition-colors">
                  Confirm
                </button>
              )}
              <button onClick={() => setBowlerPrompt(false)}
                className="flex-1 px-4 py-2.5 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white text-sm transition-colors">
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
            <span key={i} className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center ${
              (isBoxCricket ? BOX_BALLS : BALLS)[b] || 'bg-zinc-700 text-white'
            }`}>
              {b.startsWith('FH-') ? b.replace('FH-','')+'✦' : b}
            </span>
          ))}
        </div>
      </div>

      {/* Ball Buttons */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <p className="text-zinc-400 text-xs uppercase tracking-widest">Ball Result</p>
          {isBoxCricket && freeHit && (
            <span className="text-xs bg-purple-500/20 border border-purple-500/40 text-purple-300 px-2 py-0.5 rounded-full font-bold animate-pulse">
              ⚡ FREE HIT — runs +1 bonus, no wicket
            </span>
          )}
          {isBoxCricket && !freeHit && (
            <span className="text-xs text-orange-400/60">Box Cricket Mode</span>
          )}
        </div>

        {/* Normal balls */}
        {!isBoxCricket && (
          <div className="grid grid-cols-5 sm:grid-cols-9 gap-2">
            {Object.entries(BALLS).map(([ball, cls]) => (
              <button key={ball} onClick={() => addBall(ball)}
                disabled={matchOver}
                className={`h-12 rounded-xl font-bold text-base transition-all active:scale-95 hover:brightness-125 disabled:opacity-30 disabled:cursor-not-allowed ${cls}`}>
                {ball}
              </button>
            ))}
          </div>
        )}

        {/* Box Cricket balls */}
        {isBoxCricket && !freeHit && (
          <div className="grid grid-cols-5 sm:grid-cols-8 gap-2">
            {Object.entries(BOX_BALLS).filter(([b]) => !b.startsWith('FH-')).map(([ball, cls]) => (
              <button key={ball} onClick={() => addBall(ball)}
                disabled={matchOver}
                className={`h-12 rounded-xl font-bold text-base transition-all active:scale-95 hover:brightness-125 disabled:opacity-30 disabled:cursor-not-allowed ${cls}`}>
                {ball}
              </button>
            ))}
          </div>
        )}

        {/* Box Cricket FREE HIT balls */}
        {isBoxCricket && freeHit && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-5 gap-2">
              {(['FH-0','FH-1','FH-2','FH-4','FH-6'] as const).map((ball) => (
                <button key={ball} onClick={() => addBall(ball)}
                  disabled={matchOver}
                  className={`h-12 rounded-xl font-bold text-sm transition-all active:scale-95 hover:brightness-125 disabled:opacity-30 disabled:cursor-not-allowed ${BOX_BALLS[ball]}`}>
                  {ball.replace('FH-', '')}+1
                </button>
              ))}
            </div>
            <p className="text-zinc-600 text-xs text-center">Free hit pe 6 dabao = 7 runs, 1 dabao = 2 runs</p>
          </div>
        )}
      </div>

      {/* All Fields */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex flex-col gap-4">

        {/* Match Info */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Batting Team — dropdown if teams known */}
          <div className="flex flex-col gap-1">
            <label className="text-zinc-500 text-xs">Batting Team</label>
            {teamHome && teamAway ? (
              <select
                value={score.battingTeam}
                onChange={e => field('battingTeam', e.target.value)}
                className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500/50"
              >
                <option value="">-- Select --</option>
                <option value={teamHome}>{teamHome}</option>
                <option value={teamAway}>{teamAway}</option>
              </select>
            ) : (
              <TextInput label="" value={score.battingTeam} onBlur={v => field('battingTeam', v)} />
            )}
          </div>
          {/* Bowling Team — dropdown if teams known */}
          <div className="flex flex-col gap-1">
            <label className="text-zinc-500 text-xs">Bowling Team</label>
            {teamHome && teamAway ? (
              <select
                value={score.bowlingTeam}
                onChange={e => field('bowlingTeam', e.target.value)}
                className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500/50"
              >
                <option value="">-- Select --</option>
                <option value={teamHome}>{teamHome}</option>
                <option value={teamAway}>{teamAway}</option>
              </select>
            ) : (
              <TextInput label="" value={score.bowlingTeam} onBlur={v => field('bowlingTeam', v)} />
            )}
          </div>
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
              <option>T20</option><option>ODI</option><option>Test</option><option>Box Cricket</option>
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
          {battingSquad.length > 0 ? (
            <div className="flex flex-col gap-1">
              <label className="text-zinc-500 text-xs">Name</label>
              <select value={localBatter1} onChange={e => { setLocalBatter1(e.target.value); field('batter1Name', e.target.value); }}
                className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500/50">
                <option value="">-- Select Batter --</option>
                {battingSquad.filter(p => !dismissedBatters.includes(p) || p === score.batter1Name).map((p, i) => <option key={`b1-${p}-${i}`} value={p}>{p}</option>)}
              </select>
            </div>
          ) : (
            <TextInput label="Name" value={score.batter1Name} onBlur={(v) => field('batter1Name', v)} />
          )}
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
          {battingSquad.length > 0 ? (
            <div className="flex flex-col gap-1">
              <label className="text-zinc-500 text-xs">Name</label>
              <select value={localBatter2} onChange={e => { setLocalBatter2(e.target.value); field('batter2Name', e.target.value); }}
                className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-green-500/50">
                <option value="">-- Select Batter --</option>
                {battingSquad.filter(p => !dismissedBatters.includes(p) || p === score.batter2Name).map((p, i) => <option key={`b2-${p}-${i}`} value={p}>{p}</option>)}
              </select>
            </div>
          ) : (
            <TextInput label="Name" value={score.batter2Name} onBlur={(v) => field('batter2Name', v)} />
          )}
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
          {bowlingSquad.length > 0 ? (
            <div className="flex flex-col gap-1">
              <label className="text-zinc-500 text-xs">Name</label>
              <select value={localBowler} onChange={e => { setLocalBowler(e.target.value); field('bowlerName', e.target.value); }}
                className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-red-500/50">
                <option value="">-- Select Bowler --</option>
                {bowlingSquad.map((p, i) => <option key={`bowl-${p}-${i}`} value={p}>{p}</option>)}
              </select>
            </div>
          ) : (
            <TextInput label="Name" value={score.bowlerName} onBlur={(v) => field('bowlerName', v)} />
          )}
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
