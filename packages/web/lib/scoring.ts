/* ============================================================================
   GULLYCAST — Ball-by-ball scoring engine (pure, no React, no sockets)
   ScoreControl UI bhi yahi engine call karta hai, tests bhi — single source.
   ========================================================================= */

/* Ball codes:
   0/1/2/3/4/6  legal deliveries
   W            wicket
   WD           wide (+1 extra, no legal ball)
   NB           foot no ball — bowler overstep            (+1 extra, no legal ball)
   NB-L         line no ball — bowling line cross        (+1 extra, no legal ball)
   NB-H         direct no ball — waist se upar full toss (+1 extra, no legal ball)
   NB-N         net no ball — ball ne net/ceiling chhua  (+1 extra, no legal ball)
   FH-x         Box Cricket free hit ball 'x' (+1 bonus run, no wicket, no legal ball)

   Box Cricket rules implemented here:
   - har no ball (NB / NB-L / NB-H / NB-N) → agli ball free hit hoti hai
   - free hit pe +1 bonus run, wicket nahi hota, legal ball count nahi badhta
   - Wide Box Cricket mein legal nahi hai (net NB usko cover karta hai)        */

export interface MatchScore {
  battingTeam: string; bowlingTeam: string;
  runs: number; wickets: number; overs: number; totalOvers: number;
  matchType: string; inning: number; target: number | null;
  batter1Name: string; batter1Runs: number; batter1Balls: number; batter1Fours: number; batter1Sixes: number;
  batter2Name: string; batter2Runs: number; batter2Balls: number; batter2Fours: number; batter2Sixes: number;
  bowlerName: string; bowlerOvers: number; bowlerRuns: number; bowlerWickets: number;
  lastBalls: string[]; crr: number; rrr: number;
  partnership: number; partnershipBalls: number; last5OversRuns: number;
  lastWicket: string; tossInfo: string;
  seq: number;
  freeHit?: boolean;
  legalBalls?: number;
  matchOver?: boolean;
  isInningOver?: boolean;
  resultText?: string;
  result?: string;
  winner?: string;
  extras?: number;
  wides?: number;
  noBalls?: number;
  byes?: number;
  legByes?: number;
}

export const WICKET_CAP = 10;

/* Box Cricket no ball ke variants — UI buttons inhi se render hote hain */
export interface NoBallVariant { code: string; label: string; desc: string }
export const NO_BALL_VARIANTS: NoBallVariant[] = [
  { code: 'NB',   label: 'Foot NB',   desc: 'Bowler ka paon/line cross — free hit next' },
  { code: 'NB-L', label: 'Line NB',   desc: 'Ball bowling line se bahar — free hit next' },
  { code: 'NB-H', label: 'Direct NB', desc: 'Waist se upar direct full toss — free hit next' },
  { code: 'NB-N', label: 'Net NB',    desc: 'Ball ne net/ceiling chhua — free hit next' },
];

export const FREE_HIT_CODES = ['FH-0', 'FH-1', 'FH-2', 'FH-4', 'FH-6'] as const;

/* ── ball-code helpers ── */

/** Kabhi bhi no ball hai kya? (generic NB ya secure variant NB-L/NB-H/NB-N) */
export function isNoBallBall(ball: string): boolean {
  return ball === 'NB' || ball.startsWith('NB-');
}

/** Free hit ball hai kya? (FH-x) */
export function isFreeHitBall(ball: string): boolean {
  return ball.startsWith('FH-');
}

/** Free hit ball ke andar chhupa legal run (FH-6 → 6). Non-FH pe ball khud. */
export function releaseFreeHit(ball: string): string {
  return isFreeHitBall(ball) ? ball.replace(/^FH-/, '') : ball;
}

/** ball ka base run value (WD/NB pe 0 — extras apna +1 khud add karte hain) */
export function runsOfBall(ball: string): number {
  const vb = releaseFreeHit(ball);
  return ['1', '2', '3', '4', '6'].includes(vb) ? +vb : 0;
}

/** 8px chip ke liye chhota display label: FH-6 → '6✦', NB-L → 'NB•' */
export function ballChipText(ball: string): string {
  if (isFreeHitBall(ball)) return releaseFreeHit(ball) + '\u2726';
  if (isNoBallBall(ball) && ball !== 'NB') return 'NB\u2022';
  return ball;
}

/* ── overs <-> balls conversion (cricket scorecard notation) ── */

export function oversToBalls(overs: number): number {
  const whole = Math.floor(overs + 1e-9);
  const part = overs - whole;
  return whole * 6 + Math.round(part * 10);
}

export function ballsToOvers(balls: number): number {
  return parseFloat((Math.floor(balls / 6) + (balls % 6) / 10).toFixed(1));
}

/** Total legal deliveries bowled from a MatchScore (prefers legalBalls if present) or over notation (e.g. 2.3 → 15). */
export function getLegalBalls(scoreOrOvers: Pick<MatchScore, 'overs' | 'legalBalls'> | number): number {
  if (typeof scoreOrOvers === 'number') return oversToBalls(scoreOrOvers);
  if (typeof scoreOrOvers.legalBalls === 'number' && Number.isFinite(scoreOrOvers.legalBalls)) {
    return scoreOrOvers.legalBalls;
  }
  return oversToBalls(scoreOrOvers.overs);
}

/** Legal deliveries remaining in an innings given totalOvers and legalBalls bowled. */
export function computeBallsRemaining(totalOvers: number, legalBalls: number): number {
  return Math.max(0, oversToBalls(totalOvers) - legalBalls);
}

/** Required run rate (runs per over) for the chasing side. */
export function computeRrr(
  target: number | null | undefined,
  runs: number,
  totalOvers: number,
  legalBalls: number,
): number {
  if (target == null) return 0;
  const ballsLeft = computeBallsRemaining(totalOvers, legalBalls);
  if (ballsLeft <= 0) return 0;
  return parseFloat(((Math.max(0, target - runs) / ballsLeft) * 6).toFixed(2));
}

/* ── the one pure function that scores a ball ── */

export interface ApplyBallOpts {
  /** Box Cricket mode? free hit + no-ball variants sirf yahan lage */
  box: boolean;
  /** abhi free hit active hai kya? (pichli ball NB thi) — Box Cricket state */
  freeHit: boolean;
}

export interface BallOutcome {
  updated: MatchScore;
  /** wicket giri (batter prompt chahiye, new dismissal name on record) */
  wicketFell: boolean;
  /** auto-populated dismissal string ('' jab koi naam nahi tha) */
  dismissedName: string;
  /** which slot holds the dismissed batter after any over-end rotation */
  dismissedSlot: 'batter1' | 'batter2' | null;
  /** over khatam (6 legal balls) — bowler change prompt chahiye */
  overComplete: boolean;
  /** pehli innings khatam — openers/bowler re-select honge */
  inningSwitched: boolean;
  /** doosri innings khatam (chase poora / all out / overs) */
  matchOver: boolean;
  /** agli ball free hit hogi — sirf Box Cricket */
  freeHitNext: boolean;
  /** highlight-worthy ball ('4' | '6' | 'W' | 'NB' (koi variant) | 'WD' ya undefined) */
  highlight?: '4' | '6' | 'W' | 'NB' | 'WD';
}

export function applyBall(score: MatchScore, ball: string, opts: ApplyBallOpts): BallOutcome {
  const { box, freeHit } = opts;

  const chaseAlreadyWon = score.inning === 2 && score.target !== null && score.runs >= score.target;
  const inningsAlreadyOver = score.wickets >= WICKET_CAP || score.overs >= score.totalOvers || chaseAlreadyWon;
  if (inningsAlreadyOver) {
    return {
      updated: {
        ...score,
        matchOver: score.inning === 2,
        isInningOver: true,
      },
      wicketFell: false,
      dismissedName: '',
      dismissedSlot: null,
      overComplete: false,
      inningSwitched: false,
      matchOver: score.inning === 2,
      freeHitNext: false,
    };
  }

  const isFH = isFreeHitBall(ball);
  const actualBall = releaseFreeHit(ball);

  const isWide = actualBall === 'WD';
  const isNoBall = isNoBallBall(actualBall);
  const isBye = actualBall === 'B';
  const isLegBye = actualBall === 'Lb';
  const isExtra = isWide || isNoBall;
  const isWicket = actualBall === 'W' && !freeHit;      // free hit pe wicket nahi
  const baseRuns = runsOfBall(ball);
  // Box Cricket free hit bonus: +1 run
  const runs = (isFH || freeHit) && baseRuns > 0 ? baseRuns + 1 : baseRuns;

  // Ball counts — WD, NB aur free hit ball legal delivery nahi
  const prevLegalBalls = oversToBalls(score.overs);
  const newLegalBalls = prevLegalBalls + (isExtra || isFH ? 0 : 1);
  const newOvers = ballsToOvers(newLegalBalls);
  const overComplete = !isExtra && !isFH && newLegalBalls % 6 === 0;

  // Bowler balls — WD, NB, FH bowler ke balls count nahi badhte
  const prevBowlerBalls = oversToBalls(score.bowlerOvers);
  const newBowlerBalls = prevBowlerBalls + (isExtra || isFH ? 0 : 1);
  const newBowlerOvers = ballsToOvers(newBowlerBalls);

  const newLastBalls = [...score.lastBalls.slice(-5), ball];

  // Batter stats — WD/NB/B/Lb pe batter ko run/credit nahi milta
  const batterGetsRun = !isWide && !isNoBall && !isBye && !isLegBye;
  const b1Runs = score.batter1Runs + (batterGetsRun ? runs : 0);
  const b1Balls = (isWide || isNoBall) ? score.batter1Balls : score.batter1Balls + 1;
  const b1Fours = (batterGetsRun && actualBall === '4') ? score.batter1Fours + 1 : score.batter1Fours;
  const b1Sixes = (batterGetsRun && actualBall === '6') ? score.batter1Sixes + 1 : score.batter1Sixes;

  // Strike rotates on odd batter runs; bye/leg bye swap strike (reference scorer logic)
  const strikeRotate = !isWide && !isWicket && (runs % 2 !== 0 || isBye || isLegBye);

  // Is ball pe total: batter ka run + extra (wide/no ball/bye/leg bye = +1)
  const totalRunsThisBall = runs + (isExtra || isBye || isLegBye ? 1 : 0);

  let updated: MatchScore = {
    ...score,
    runs: score.runs + totalRunsThisBall,
    wickets: isWicket ? Math.min(score.wickets + 1, WICKET_CAP) : score.wickets,
    overs: newOvers,
    lastBalls: newLastBalls,
    batter1Runs: b1Runs,
    batter1Balls: b1Balls,
    batter1Fours: b1Fours,
    batter1Sixes: b1Sixes,
    // Partnership wicket pe reset, extras pe sirf batter run print
    partnership: isWicket ? 0 : score.partnership + runs,
    partnershipBalls: isWicket ? 0 : (isWide ? score.partnershipBalls : score.partnershipBalls + 1),
    bowlerOvers: newBowlerOvers,
    bowlerRuns: score.bowlerRuns + totalRunsThisBall,
    bowlerWickets: isWicket ? score.bowlerWickets + 1 : score.bowlerWickets,
  };

  // Wicket pe lastWicket auto bharna — strike swap se PEHLE ka naam capture
  let dismissedName = '';
  if (isWicket && score.batter1Name) {
    dismissedName = score.batter1Name;
    updated.lastWicket = `${score.batter1Name} ${score.batter1Runs} (${score.batter1Balls}b)`;
  }

  // Highlight-worthy raw ball code — 4/6/W + har no ball variant + wide
  const highlight: '4' | '6' | 'W' | 'NB' | 'WD' | undefined =
    (ball === '4' || ball === '6' || ball === 'W') ? (ball as '4' | '6' | 'W')
    : isNoBall ? 'NB'
    : isWide ? 'WD'
    : undefined;

  // Odd run pe strike swap
  if (strikeRotate) {
    updated = {
      ...updated,
      batter1Name: score.batter2Name, batter1Runs: score.batter2Runs,
      batter1Balls: score.batter2Balls, batter1Fours: score.batter2Fours, batter1Sixes: score.batter2Sixes,
      batter2Name: score.batter1Name, batter2Runs: b1Runs,
      batter2Balls: b1Balls, batter2Fours: b1Fours, batter2Sixes: b1Sixes,
    };
  }

  // Over khatam — non-striker strike leta hai, bowler change prompt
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
  if (updated.target !== null && updated.overs < updated.totalOvers) {
    updated.rrr = computeRrr(updated.target, updated.runs, updated.totalOvers, getLegalBalls(updated));
  }

  // Win condition in 2nd innings — target cross
  const chaseWon = score.inning === 2 && updated.target !== null && updated.runs >= updated.target;
  const isInningOver = updated.wickets >= WICKET_CAP || updated.overs >= updated.totalOvers || chaseWon;
  const isInning2 = score.inning === 2;
  const matchOver = isInningOver && isInning2;
  const inningSwitched = isInningOver && score.inning === 1;

  const freeHitNext = box ? isNoBall : false;

  if (inningSwitched) {
    const firstInningRuns = updated.runs;
    updated = {
      ...updated,
      inning: 2,
      battingTeam: score.bowlingTeam,
      bowlingTeam: score.battingTeam,
      runs: 0, wickets: 0, overs: 0,
      legalBalls: 0,
      freeHit: false,
      matchOver: false,
      isInningOver: false,
      lastBalls: [],
      target: firstInningRuns + 1,
      batter1Name: '', batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0,
      batter2Name: '', batter2Runs: 0, batter2Balls: 0, batter2Fours: 0, batter2Sixes: 0,
      bowlerName: '', bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0,
      partnership: 0, partnershipBalls: 0,
      crr: 0, rrr: 0, lastWicket: '',
    };
  } else {
    updated = {
      ...updated,
      legalBalls: newLegalBalls,
      freeHit: freeHitNext,
      matchOver,
      isInningOver,
    };
  }

  const dismissedSlot: 'batter1' | 'batter2' | null =
    isWicket ? (overComplete ? 'batter2' : 'batter1') : null;

  return {
    updated,
    wicketFell: isWicket,
    dismissedName,
    dismissedSlot,
    overComplete,
    inningSwitched,
    matchOver,
    freeHitNext,
    highlight,
  };
}

/** matchType string se box flag */
export function isBoxCricketType(matchType: string): boolean {
  return matchType === 'Box Cricket';
}
