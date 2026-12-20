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

export interface BatterScorecardRow {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  retired?: boolean;
  dismissalText?: string;
}

export interface BowlerScorecardRow {
  name: string;
  legalBalls: number;
  runs: number;
  wickets: number;
}

export interface InningSummary {
  battingTeam: string;
  bowlingTeam?: string;
  runs: number;
  wickets: number;
  overs: number;
  battingCard?: Record<string, BatterScorecardRow> | BatterScorecardRow[];
  bowlingCard?: Record<string, BowlerScorecardRow> | BowlerScorecardRow[];
}

export interface PlayerOfTheMatch {
  name: string;
  summary: string;
  points?: number;
}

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
  penalty?: number;
  battingCard?: Record<string, BatterScorecardRow> | BatterScorecardRow[];
  bowlingCard?: Record<string, BowlerScorecardRow> | BowlerScorecardRow[];
  firstInningSummary?: InningSummary | null;
  battingSide?: 'home' | 'away';
  maxWickets?: number;
  lastManBats?: boolean;
  freeHitEnabled?: boolean;
  pendingBatterSlot?: 'striker' | 'nonStriker' | null;
  pendingBowler?: boolean;
  dismissedBatters?: string[];
  retiredHurtBatters?: string[];
  teamHome?: string;
  teamAway?: string;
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

/** 8px chip ke liye chhota display label: FH-6 → '6✦', NB-L → 'NB•', WD+2 → 'WD+2', RO+1 → 'RO+1' */
export function ballChipText(ball: string): string {
  if (!ball) return '';
  if (ball === 'FH-RO') return 'RO✦';
  if (isFreeHitBall(ball)) return releaseFreeHit(ball) + '\u2726';
  if (ball === 'NB-L' || ball === 'NB-H' || ball === 'NB-N') return 'NB\u2022';
  // On bye/leg-bye run-out with 0 runs completed, keep chip short
  if (ball === 'B+RO' || ball === 'LB+RO') return ball;
  if (ball === 'PEN5') return 'P+5';
  return ball;
}

export type DismissalKind =
  | 'caught'
  | 'bowled'
  | 'lbw'
  | 'run_out'
  | 'stumped'
  | 'hit_wicket'
  | 'c_and_b'
  | 'obstructing'
  | 'hit_twice'
  | 'timed_out'
  | 'retired_out'
  | 'retired_hurt';

export interface DismissalMeta {
  kind: DismissalKind;
  label: string;
  shortLabel: string;
  bowlerCredit: boolean;
  needsFielder: boolean;
  fielderLabel?: string;
  countsAsWicket: boolean;
  allowedOnFreeHit: boolean;
  allowedOnNoBall: boolean;
  allowedOnWide: boolean;
  countsAsLegalBall: boolean;
  allowsBatterChoice: boolean;
  allowsRunsCompleted: boolean;
  desc: string;
}

export const DISMISSAL_OPTIONS: DismissalMeta[] = [
  {
    kind: 'caught',
    label: 'Caught',
    shortLabel: 'c',
    bowlerCredit: true,
    needsFielder: true,
    fielderLabel: 'Catcher',
    countsAsWicket: true,
    allowedOnFreeHit: false,
    allowedOnNoBall: false,
    allowedOnWide: false,
    countsAsLegalBall: true,
    allowsBatterChoice: false,
    allowsRunsCompleted: false,
    desc: 'Bowler gets wicket. Optional fielder name and crossing check.',
  },
  {
    kind: 'bowled',
    label: 'Bowled',
    shortLabel: 'b',
    bowlerCredit: true,
    needsFielder: false,
    countsAsWicket: true,
    allowedOnFreeHit: false,
    allowedOnNoBall: false,
    allowedOnWide: false,
    countsAsLegalBall: true,
    allowsBatterChoice: false,
    allowsRunsCompleted: false,
    desc: 'Classic clean bowled. Bowler credited.',
  },
  {
    kind: 'lbw',
    label: 'LBW',
    shortLabel: 'lbw',
    bowlerCredit: true,
    needsFielder: false,
    countsAsWicket: true,
    allowedOnFreeHit: false,
    allowedOnNoBall: false,
    allowedOnWide: false,
    countsAsLegalBall: true,
    allowsBatterChoice: false,
    allowsRunsCompleted: false,
    desc: 'Leg before wicket. Bowler credited.',
  },
  {
    kind: 'run_out',
    label: 'Run Out',
    shortLabel: 'RO',
    bowlerCredit: false,
    needsFielder: true,
    fielderLabel: 'Fielder',
    countsAsWicket: true,
    allowedOnFreeHit: true,
    allowedOnNoBall: true,
    allowedOnWide: true,
    countsAsLegalBall: true,
    allowsBatterChoice: true,
    allowsRunsCompleted: true,
    desc: 'Always live — even on Free Hit, Wide, No-Ball, Bye or Leg Bye. No bowler wicket.',
  },
  {
    kind: 'stumped',
    label: 'Stumped',
    shortLabel: 'st',
    bowlerCredit: true,
    needsFielder: true,
    fielderLabel: 'Keeper',
    countsAsWicket: true,
    allowedOnFreeHit: false,
    allowedOnNoBall: false,
    allowedOnWide: true,
    countsAsLegalBall: true,
    allowsBatterChoice: false,
    allowsRunsCompleted: false,
    desc: 'Allowed on legal balls and Wides. Bowler credited.',
  },
  {
    kind: 'hit_wicket',
    label: 'Hit Wicket',
    shortLabel: 'hw',
    bowlerCredit: true,
    needsFielder: false,
    countsAsWicket: true,
    allowedOnFreeHit: false,
    allowedOnNoBall: false,
    allowedOnWide: true,
    countsAsLegalBall: true,
    allowsBatterChoice: false,
    allowsRunsCompleted: false,
    desc: 'Allowed on legal balls and Wides. Bowler credited.',
  },
  {
    kind: 'c_and_b',
    label: 'Caught & Bowled',
    shortLabel: 'c&b',
    bowlerCredit: true,
    needsFielder: false,
    countsAsWicket: true,
    allowedOnFreeHit: false,
    allowedOnNoBall: false,
    allowedOnWide: false,
    countsAsLegalBall: true,
    allowsBatterChoice: false,
    allowsRunsCompleted: false,
    desc: 'Bowler took the return catch. Bowler credited.',
  },
  {
    kind: 'obstructing',
    label: 'Obstructing Field',
    shortLabel: 'obs',
    bowlerCredit: false,
    needsFielder: false,
    countsAsWicket: true,
    allowedOnFreeHit: true,
    allowedOnNoBall: true,
    allowedOnWide: true,
    countsAsLegalBall: true,
    allowsBatterChoice: true,
    allowsRunsCompleted: false,
    desc: 'Valid on any delivery including Free Hit / No-Ball. No bowler wicket.',
  },
  {
    kind: 'hit_twice',
    label: 'Hit Ball Twice',
    shortLabel: 'h2',
    bowlerCredit: false,
    needsFielder: false,
    countsAsWicket: true,
    allowedOnFreeHit: true,
    allowedOnNoBall: true,
    allowedOnWide: false,
    countsAsLegalBall: true,
    allowsBatterChoice: false,
    allowsRunsCompleted: false,
    desc: 'Valid even on No-Ball / Free Hit. No bowler wicket.',
  },
  {
    kind: 'timed_out',
    label: 'Timed Out',
    shortLabel: 'to',
    bowlerCredit: false,
    needsFielder: false,
    countsAsWicket: true,
    allowedOnFreeHit: false,
    allowedOnNoBall: false,
    allowedOnWide: false,
    countsAsLegalBall: false,
    allowsBatterChoice: true,
    allowsRunsCompleted: false,
    desc: 'Counts as a wicket without bowling a legal ball. No bowler wicket.',
  },
  {
    kind: 'retired_out',
    label: 'Retired Out',
    shortLabel: 'retO',
    bowlerCredit: false,
    needsFielder: false,
    countsAsWicket: true,
    allowedOnFreeHit: false,
    allowedOnNoBall: false,
    allowedOnWide: false,
    countsAsLegalBall: false,
    allowsBatterChoice: true,
    allowsRunsCompleted: false,
    desc: 'Batter leaves voluntarily and counts as a wicket. No legal ball.',
  },
  {
    kind: 'retired_hurt',
    label: 'Retired Hurt',
    shortLabel: 'RH',
    bowlerCredit: false,
    needsFielder: false,
    countsAsWicket: false,
    allowedOnFreeHit: false,
    allowedOnNoBall: false,
    allowedOnWide: false,
    countsAsLegalBall: false,
    allowsBatterChoice: true,
    allowsRunsCompleted: false,
    desc: 'No wicket, no legal ball. Batter can return to bat later with stats intact.',
  },
];

export function getDismissalMeta(kind: DismissalKind): DismissalMeta {
  return DISMISSAL_OPTIONS.find((d) => d.kind === kind) || DISMISSAL_OPTIONS[0];
}

export function getBowlerCardStats(score: MatchScore, bowlerName: string): { overs: number; runs: number; wickets: number; legalBalls: number } {
  const map = toCardMap(score.bowlingCard);
  const row = map[bowlerName.trim()];
  if (!row) return { overs: 0, runs: 0, wickets: 0, legalBalls: 0 };
  return {
    overs: ballsToOvers(row.legalBalls || 0),
    runs: row.runs || 0,
    wickets: row.wickets || 0,
    legalBalls: row.legalBalls || 0,
  };
}

export function getBatterCardStats(score: MatchScore, batterName: string): { runs: number; balls: number; fours: number; sixes: number; retired: boolean } {
  const map = toCardMap(score.battingCard);
  const row = map[batterName.trim()];
  if (!row) return { runs: 0, balls: 0, fours: 0, sixes: 0, retired: false };
  return {
    runs: row.runs || 0,
    balls: row.balls || 0,
    fours: row.fours || 0,
    sixes: row.sixes || 0,
    retired: Boolean(row.retired),
  };
}

export function formatDismissalText(
  kind: DismissalKind,
  bowlerName: string,
  fielderName?: string,
): string {
  const b = (bowlerName || '').trim();
  const f = (fielderName || '').trim();
  switch (kind) {
    case 'bowled': return b ? `b ${b}` : 'bowled';
    case 'lbw': return b ? `lbw b ${b}` : 'lbw';
    case 'caught':
      if (f && b) return `c ${f} b ${b}`;
      if (f) return `c ${f}`;
      return b ? `c b ${b}` : 'caught';
    case 'c_and_b': return b ? `c & b ${b}` : 'c & b';
    case 'stumped':
      if (f && b) return `st ${f} b ${b}`;
      if (f) return `st ${f}`;
      return b ? `st b ${b}` : 'stumped';
    case 'hit_wicket': return b ? `hit wkt b ${b}` : 'hit wkt';
    case 'run_out': return f ? `run out (${f})` : 'run out';
    case 'obstructing': return 'obs field';
    case 'hit_twice': return 'hit ball twice';
    case 'timed_out': return 'timed out';
    case 'retired_out': return 'retired out';
    case 'retired_hurt': return 'retired hurt';
  }
}

export interface DeliveryInput {
  /** Base delivery type */
  delivery: 'legal' | 'wide' | 'noball' | 'bye' | 'legbye' | 'penalty';
  /** Specific no-ball variant code when delivery === 'noball' (NB / NB-L / NB-H / NB-N) */
  noBallCode?: string;
  /** Runs off the bat (for legal, noball off-bat, or run-out completed runs off bat) */
  batRuns?: number;
  /** Additional runs on wide/bye/legbye/penalty/no-ball-byes (excluding the automatic +1 on WD/NB) */
  extraRuns?: number;
  /** For no-ball: whether additional runs are off-bat or byes/leg-byes */
  noBallRunSource?: 'bat' | 'bye' | 'legbye';
  /** Optional dismissal / retired-hurt event on this delivery */
  dismissal?: {
    kind: DismissalKind;
    outSlot: 'striker' | 'nonStriker';
    fielderName?: string;
    /** For caught dismissals where batters crossed before the catch */
    crossedBeforeCatch?: boolean;
    /** Manual override for which end the new batter takes after wicket/run-out */
    newBatterSlotOverride?: 'striker' | 'nonStriker' | null;
  };
  /** Box cricket mode (free hit +1 bonus run + NB triggers free hit) */
  box: boolean;
  /** Whether Free Hit is enabled in this match (auto-true in Box Cricket) */
  freeHitEnabled?: boolean;
  /** Whether the current ball IS a Free Hit */
  freeHit: boolean;
  /** Custom ball label override (rare) */
  codeOverride?: string;
}

export interface DeliveryOutcome extends BallOutcome {
  retiredHurt: boolean;
  ballCode: string;
  totalRunsThisBall: number;
  extraRunsThisBall: number;
  countsAsLegalBall: boolean;
  bowlerGetsWicket: boolean;
  /** After any crossing/over-end swaps, where the incoming batter should be placed */
  pendingBatterSlot: 'striker' | 'nonStriker' | null;
  /** True when the ball was a penalty or non-ball retirement/timed-out */
  noBallFaced: boolean;
  /** Summary text for scorer toast/preview */
  summary: string;
}

/** Complete, ICC + Box/Gully cricket scoring engine for every delivery scenario. */
export function applyDelivery(score: MatchScore, input: DeliveryInput): DeliveryOutcome {
  const {
    delivery,
    noBallCode = 'NB',
    noBallRunSource = 'bat',
    dismissal,
    box,
    freeHit,
  } = input;
  const freeHitRuleOn = Boolean(box || input.freeHitEnabled || score.freeHitEnabled);
  const maxW = Math.max(1, Math.min(WICKET_CAP, score.maxWickets ?? WICKET_CAP));
  const lastManBats = Boolean(score.lastManBats);

  const chaseAlreadyWon = score.inning === 2 && score.target !== null && score.runs >= score.target;
  const inningsAlreadyOver = score.wickets >= maxW || getLegalBalls(score) >= oversToBalls(score.totalOvers) || chaseAlreadyWon;
  if (inningsAlreadyOver) {
    return {
      updated: { ...score, matchOver: score.inning === 2, isInningOver: true },
      wicketFell: false,
      retiredHurt: false,
      dismissedName: '',
      dismissedSlot: null,
      pendingBatterSlot: null,
      overComplete: false,
      inningSwitched: false,
      matchOver: score.inning === 2,
      freeHitNext: false,
      ballCode: '',
      totalRunsThisBall: 0,
      extraRunsThisBall: 0,
      countsAsLegalBall: false,
      bowlerGetsWicket: false,
      noBallFaced: false,
      summary: 'Innings already complete',
    };
  }

  const isWide = delivery === 'wide';
  const isNoBall = delivery === 'noball';
  const isBye = delivery === 'bye';
  const isLegBye = delivery === 'legbye';
  const isPenalty = delivery === 'penalty';

  const dismissalMeta = dismissal ? getDismissalMeta(dismissal.kind) : null;
  // Enforce free-hit / no-ball / wide legality for dismissals
  const dismissalValid =
    !!dismissal && !!dismissalMeta &&
    (!freeHit || dismissalMeta.allowedOnFreeHit) &&
    (!isNoBall || dismissalMeta.allowedOnNoBall) &&
    (!isWide || dismissalMeta.allowedOnWide) &&
    !isPenalty;

  const isRetiredHurt = Boolean(dismissalValid && dismissal?.kind === 'retired_hurt');
  const isWicket = Boolean(dismissalValid && dismissalMeta?.countsAsWicket);
  const bowlerGetsWicket = Boolean(isWicket && dismissalMeta?.bowlerCredit);
  const outSlot: 'striker' | 'nonStriker' | null =
    dismissalValid && dismissal ? dismissal.outSlot : null;

  const rawBatRuns = Math.max(0, Math.floor(input.batRuns ?? 0));
  const rawExtraRuns = Math.max(0, Math.floor(input.extraRuns ?? 0));

  // Runs breakdown
  let batRuns = 0;
  let widesAdd = 0;
  let noBallsAdd = 0;
  let byesAdd = 0;
  let legByesAdd = 0;
  let penaltyAdd = 0;
  let freeHitBonus = 0;

  if (isPenalty) {
    penaltyAdd = rawExtraRuns > 0 ? rawExtraRuns : 5;
  } else if (isWide) {
    widesAdd = 1 + rawExtraRuns;
  } else if (isNoBall) {
    noBallsAdd = 1;
    if (noBallRunSource === 'bye') byesAdd = rawExtraRuns;
    else if (noBallRunSource === 'legbye') legByesAdd = rawExtraRuns;
    else batRuns = rawBatRuns;
  } else if (isBye) {
    byesAdd = dismissal?.kind === 'run_out' ? rawExtraRuns : (rawExtraRuns > 0 ? rawExtraRuns : 1);
  } else if (isLegBye) {
    legByesAdd = dismissal?.kind === 'run_out' ? rawExtraRuns : (rawExtraRuns > 0 ? rawExtraRuns : 1);
  } else {
    batRuns = rawBatRuns;
    // Box cricket free-hit bonus: +1 when batter scores off the bat
    if (box && freeHit && batRuns > 0) freeHitBonus = 1;
  }

  const totalBatRuns = batRuns + freeHitBonus;
  const totalExtraRuns = widesAdd + noBallsAdd + byesAdd + legByesAdd + penaltyAdd;
  const totalRunsThisBall = totalBatRuns + totalExtraRuns;
  const bowlerRunsAdd = isPenalty || isBye || isLegBye
    ? 0
    : isNoBall
      ? noBallsAdd + batRuns // NB byes/leg-byes don't count against bowler
      : totalRunsThisBall;

  // Legal delivery & balls faced rules
  const dismissalBlocksLegal = Boolean(dismissalValid && dismissalMeta && !dismissalMeta.countsAsLegalBall);
  const countsAsLegalBall = !isWide && !isNoBall && !isPenalty && !dismissalBlocksLegal && !(box && freeHit);
  const batterFacesBall = !isWide && !isPenalty && !dismissalBlocksLegal;
  const nonLegalFreeHitBox = box && freeHit && !isWide && !isNoBall && !isPenalty && !dismissalBlocksLegal;

  // Build concise ball code for timeline chips & commentary
  let ballCode = input.codeOverride || '';
  if (!ballCode) {
    if (isPenalty) ballCode = `PEN${penaltyAdd}`;
    else if (isRetiredHurt) ballCode = 'RH';
    else if (dismissalValid && dismissal?.kind === 'retired_out') ballCode = 'RET';
    else if (dismissalValid && dismissal?.kind === 'timed_out') ballCode = 'TO';
    else if (dismissalValid && dismissal?.kind === 'run_out') {
      const rComp = isWide || isBye || isLegBye ? rawExtraRuns : rawBatRuns;
      if (isWide) ballCode = rComp > 0 ? `WD+RO` : 'WD+RO';
      else if (isNoBall) ballCode = 'NB+RO';
      else if (freeHit) ballCode = 'FH-RO';
      else if (isBye) ballCode = 'B+RO';
      else if (isLegBye) ballCode = 'LB+RO';
      else ballCode = rComp > 0 ? `RO+${rComp}` : 'RO';
    } else if (dismissalValid && dismissal?.kind === 'stumped' && isWide) {
      ballCode = 'WD+ST';
    } else if (dismissalValid && dismissal?.kind === 'hit_wicket' && isWide) {
      ballCode = 'WD+HW';
    } else if (isWicket) {
      ballCode = 'W';
    } else if (isWide) {
      ballCode = rawExtraRuns > 0 ? `WD+${rawExtraRuns}` : 'WD';
    } else if (isNoBall) {
      const extraTotal = noBallRunSource === 'bat' ? batRuns : rawExtraRuns;
      if (extraTotal > 0) ballCode = `NB+${extraTotal}`;
      else ballCode = noBallCode || 'NB';
    } else if (isBye) {
      ballCode = byesAdd > 1 ? `B+${byesAdd}` : 'B';
    } else if (isLegBye) {
      ballCode = legByesAdd > 1 ? `LB+${legByesAdd}` : 'Lb';
    } else if (box && freeHit) {
      ballCode = `FH-${batRuns}`;
    } else {
      ballCode = String(batRuns);
    }
  }

  const prevLegalBalls = getLegalBalls(score);
  const newLegalBalls = prevLegalBalls + (countsAsLegalBall ? 1 : 0);
  const newOvers = ballsToOvers(newLegalBalls);
  const overComplete = countsAsLegalBall && newLegalBalls > 0 && newLegalBalls % 6 === 0;

  const prevBowlerBalls = oversToBalls(score.bowlerOvers);
  const newBowlerBalls = prevBowlerBalls + (countsAsLegalBall ? 1 : 0);
  const newBowlerOvers = ballsToOvers(newBowlerBalls);

  // Batter stats (update striker before any swaps)
  const b1Runs = score.batter1Runs + totalBatRuns;
  const b1Balls = score.batter1Balls + (batterFacesBall ? 1 : 0);
  const isFour = !isWide && !isBye && !isLegBye && !isPenalty && batRuns === 4;
  const isSix = !isWide && !isBye && !isLegBye && !isPenalty && batRuns === 6;
  const b1Fours = score.batter1Fours + (isFour ? 1 : 0);
  const b1Sixes = score.batter1Sixes + (isSix ? 1 : 0);

  // Identify dismissed/retired player before any swaps
  const dismissedName =
    outSlot === 'nonStriker' ? score.batter2Name : outSlot === 'striker' ? score.batter1Name : '';
  const dismissedStatsRuns = outSlot === 'nonStriker' ? score.batter2Runs : b1Runs;
  const dismissedStatsBalls = outSlot === 'nonStriker' ? score.batter2Balls : b1Balls;

  // Determine runs that rotate strike (running between wickets)
  const runningRuns =
    isPenalty || dismissalBlocksLegal ? 0
    : isWide ? rawExtraRuns
    : isNoBall ? (noBallRunSource === 'bat' ? batRuns : rawExtraRuns)
    : isBye ? byesAdd
    : isLegBye ? legByesAdd
    : totalBatRuns; // note: in box FH-1 totalBatRuns = 2 (even)

  const strikeRotateForRuns =
    !isPenalty && !dismissalBlocksLegal &&
    (isWicket && dismissal?.kind === 'caught'
      ? Boolean(dismissal.crossedBeforeCatch)
      : isWicket && dismissal?.kind !== 'run_out' && dismissal?.kind !== 'obstructing'
        ? false
        : runningRuns % 2 !== 0);

  // Update battingCard & bowlingCard
  const batCard = toCardMap(score.battingCard);
  const dismissalText =
    dismissalValid && dismissal
      ? formatDismissalText(dismissal.kind, score.bowlerName, dismissal.fielderName)
      : undefined;

  if (score.batter1Name) {
    const prevRow = batCard[score.batter1Name];
    batCard[score.batter1Name] = {
      name: score.batter1Name,
      runs: b1Runs,
      balls: b1Balls,
      fours: b1Fours,
      sixes: b1Sixes,
      out: outSlot === 'striker' && isWicket ? true : Boolean(prevRow?.out && !isRetiredHurt),
      retired: outSlot === 'striker' && isRetiredHurt ? true : (prevRow?.retired && outSlot !== 'striker'),
      dismissalText:
        outSlot === 'striker' ? dismissalText : prevRow?.dismissalText,
    };
  }
  if (score.batter2Name) {
    const prevRow = batCard[score.batter2Name];
    batCard[score.batter2Name] = {
      name: score.batter2Name,
      runs: score.batter2Runs,
      balls: score.batter2Balls,
      fours: score.batter2Fours,
      sixes: score.batter2Sixes,
      out: outSlot === 'nonStriker' && isWicket ? true : Boolean(prevRow?.out),
      retired: outSlot === 'nonStriker' && isRetiredHurt ? true : prevRow?.retired,
      dismissalText:
        outSlot === 'nonStriker' ? dismissalText : prevRow?.dismissalText,
    };
  }

  const bowlCard = toCardMap(score.bowlingCard);
  if (score.bowlerName && !isPenalty && !dismissalBlocksLegal) {
    const prevBowl = bowlCard[score.bowlerName];
    bowlCard[score.bowlerName] = {
      name: score.bowlerName,
      legalBalls: (prevBowl?.legalBalls ?? 0) + (countsAsLegalBall ? 1 : 0),
      runs: (prevBowl?.runs ?? 0) + bowlerRunsAdd,
      wickets: (prevBowl?.wickets ?? 0) + (bowlerGetsWicket ? 1 : 0),
    };
  }

  // Update dismissedBatters & retiredHurtBatters lists
  const dismissedList = [...(score.dismissedBatters ?? [])];
  const retiredList = [...(score.retiredHurtBatters ?? [])];
  if (isWicket && dismissedName) {
    if (!dismissedList.includes(dismissedName)) dismissedList.push(dismissedName);
    const ri = retiredList.indexOf(dismissedName);
    if (ri >= 0) retiredList.splice(ri, 1);
  } else if (isRetiredHurt && dismissedName) {
    if (!retiredList.includes(dismissedName)) retiredList.push(dismissedName);
  }

  const newLastBalls = [...score.lastBalls.slice(-11), ballCode];

  let updated: MatchScore = {
    ...score,
    runs: score.runs + totalRunsThisBall,
    wickets: isWicket ? Math.min(score.wickets + 1, maxW) : score.wickets,
    overs: newOvers,
    legalBalls: newLegalBalls,
    lastBalls: newLastBalls,
    batter1Runs: b1Runs,
    batter1Balls: b1Balls,
    batter1Fours: b1Fours,
    batter1Sixes: b1Sixes,
    partnership: isWicket ? 0 : score.partnership + totalRunsThisBall,
    partnershipBalls: isWicket ? 0 : score.partnershipBalls + (countsAsLegalBall || nonLegalFreeHitBox ? 1 : 0),
    bowlerOvers: newBowlerOvers,
    bowlerRuns: score.bowlerRuns + bowlerRunsAdd,
    bowlerWickets: score.bowlerWickets + (bowlerGetsWicket ? 1 : 0),
    extras: (score.extras ?? 0) + totalExtraRuns,
    wides: (score.wides ?? 0) + widesAdd,
    noBalls: (score.noBalls ?? 0) + noBallsAdd,
    byes: (score.byes ?? 0) + byesAdd,
    legByes: (score.legByes ?? 0) + legByesAdd,
    penalty: (score.penalty ?? 0) + penaltyAdd,
    maxWickets: maxW,
    lastManBats,
    freeHitEnabled: freeHitRuleOn,
    dismissedBatters: dismissedList,
    retiredHurtBatters: retiredList,
    battingCard: batCard,
    bowlingCard: bowlCard,
  };

  if ((isWicket || isRetiredHurt) && dismissedName) {
    updated.lastWicket = `${dismissedName} ${dismissedStatsRuns}(${dismissedStatsBalls}) ${dismissalText || ''}`.trim();
  }

  // Track which slot is vacant before swaps (wicket/retired hurt)
  let pendingSlot: 'striker' | 'nonStriker' | null =
    isWicket || isRetiredHurt ? (outSlot ?? 'striker') : null;

  // On caught/run-out with crossing: move vacated slot accordingly
  const isSoloNoPartner = lastManBats && !updated.batter2Name && !isWicket && !isRetiredHurt;
  if (strikeRotateForRuns && !isSoloNoPartner) {
    updated = swapBatters(updated);
    if (pendingSlot === 'striker') pendingSlot = 'nonStriker';
    else if (pendingSlot === 'nonStriker') pendingSlot = 'striker';
  }

  if (overComplete) {
    if (!isSoloNoPartner) {
      updated = swapBatters(updated);
      if (pendingSlot === 'striker') pendingSlot = 'nonStriker';
      else if (pendingSlot === 'nonStriker') pendingSlot = 'striker';
    }
    updated.bowlerOvers = 0;
    updated.bowlerRuns = 0;
    updated.bowlerWickets = 0;
  }

  // Allow explicit manual override of which end the new batter takes
  if (pendingSlot && dismissal?.newBatterSlotOverride) {
    const desired = dismissal.newBatterSlotOverride;
    if (desired !== pendingSlot) {
      updated = swapBatters(updated);
      pendingSlot = desired;
    }
  }

  // Last Man Bats: lone surviving batter stays on strike with no empty-partner prompt
  const soloActive = lastManBats && updated.wickets === maxW - 1 && (isWicket || isRetiredHurt);
  if (soloActive && pendingSlot) {
    if (pendingSlot === 'striker') {
      // Striker just got out, bring non-striker onto strike and clear non-striker slot
      updated = swapBatters(updated);
    }
    updated.batter2Name = '';
    updated.batter2Runs = 0;
    updated.batter2Balls = 0;
    updated.batter2Fours = 0;
    updated.batter2Sixes = 0;
    pendingSlot = null;
  }

  // Free hit next ball: No-ball starts a free hit when rule is ON; Wide/NB/Penalty/non-ball dismissal keeps an active free hit alive;
  // playing a legal or Box Cricket FH delivery consumes the free hit.
  const freeHitNext =
    isNoBall ? freeHitRuleOn
    : freeHit ? (isWide || isPenalty || dismissalBlocksLegal)
    : false;

  // Recompute CRR & RRR accurately from legalBalls
  updated.crr = computeCrr(updated.runs, newLegalBalls);
  if (updated.target !== null && updated.target !== undefined) {
    updated.rrr = computeRrr(updated.target, updated.runs, updated.totalOvers, newLegalBalls);
  }

  // Inning & Match termination checks
  const chaseWon = score.inning === 2 && updated.target !== null && updated.runs >= updated.target;
  const allOut = updated.wickets >= maxW;
  const oversEnded = newLegalBalls >= oversToBalls(updated.totalOvers);
  const isInningOver = allOut || oversEnded || chaseWon;
  const matchOver = isInningOver && score.inning === 2;
  const inningSwitched = isInningOver && score.inning === 1;

  // Highlight signal
  const highlight: '4' | '6' | 'W' | 'NB' | 'WD' | undefined =
    isWicket ? 'W'
    : isSix ? '6'
    : isFour ? '4'
    : isNoBall ? 'NB'
    : isWide ? 'WD'
    : undefined;

  // Summary string
  const summaryParts: string[] = [];
  if (isPenalty) summaryParts.push(`+${penaltyAdd} Penalty runs`);
  else if (isRetiredHurt) summaryParts.push(`${dismissedName || 'Batter'} retired hurt`);
  else if (isWicket) summaryParts.push(`${dismissedName || 'Batter'} ${dismissalText || 'out'}${totalRunsThisBall > 0 ? ` (+${totalRunsThisBall})` : ''}`);
  else if (isWide) summaryParts.push(`Wide +${widesAdd}`);
  else if (isNoBall) summaryParts.push(`${noBallCode || 'No-ball'} (+${totalRunsThisBall})`);
  else if (isBye) summaryParts.push(`${byesAdd} Bye${byesAdd > 1 ? 's' : ''}`);
  else if (isLegBye) summaryParts.push(`${legByesAdd} Leg bye${legByesAdd > 1 ? 's' : ''}`);
  else summaryParts.push(`${totalBatRuns} run${totalBatRuns !== 1 ? 's' : ''}`);
  if (overComplete && !isInningOver) summaryParts.push('Over complete');
  if (freeHitNext && !isInningOver) summaryParts.push('Free Hit next');

  if (inningSwitched) {
    const firstInningRuns = updated.runs;
    const summary: InningSummary = {
      battingTeam: score.battingTeam,
      bowlingTeam: score.bowlingTeam,
      runs: updated.runs,
      wickets: updated.wickets,
      overs: updated.overs,
      battingCard: batCard,
      bowlingCard: bowlCard,
    };
    updated = {
      ...updated,
      inning: 2,
      battingTeam: score.bowlingTeam,
      bowlingTeam: score.battingTeam,
      runs: 0, wickets: 0, overs: 0, legalBalls: 0,
      freeHit: false, matchOver: false, isInningOver: false,
      lastBalls: [],
      target: firstInningRuns + 1,
      batter1Name: '', batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0,
      batter2Name: '', batter2Runs: 0, batter2Balls: 0, batter2Fours: 0, batter2Sixes: 0,
      bowlerName: '', bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0,
      partnership: 0, partnershipBalls: 0,
      crr: 0, rrr: 0, lastWicket: '',
      extras: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0,
      dismissedBatters: [], retiredHurtBatters: [],
      pendingBatterSlot: null, pendingBowler: false,
      battingCard: {}, bowlingCard: {},
      firstInningSummary: summary,
    };
  } else {
    let resultText = updated.resultText;
    if (matchOver && updated.target != null) {
      if (updated.runs >= updated.target) {
        const wLeft = Math.max(1, maxW - updated.wickets);
        resultText = `${updated.battingTeam || 'Chasing team'} won by ${wLeft} wicket${wLeft === 1 ? '' : 's'}`;
      } else if (updated.runs === updated.target - 1) {
        resultText = 'Match tied';
      } else {
        const rMargin = updated.target - 1 - updated.runs;
        resultText = `${updated.bowlingTeam || 'Defending team'} won by ${rMargin} run${rMargin === 1 ? '' : 's'}`;
      }
    }
    updated = {
      ...updated,
      freeHit: freeHitNext,
      matchOver,
      isInningOver,
      resultText,
      pendingBatterSlot: isInningOver ? null : pendingSlot,
      pendingBowler: isInningOver ? false : overComplete,
    };
  }

  const dismissedSlotCompat: 'batter1' | 'batter2' | null =
    pendingSlot === 'nonStriker' ? 'batter2' : pendingSlot === 'striker' ? 'batter1' : null;

  return {
    updated,
    wicketFell: isWicket,
    retiredHurt: isRetiredHurt,
    dismissedName,
    dismissedSlot: dismissedSlotCompat,
    pendingBatterSlot: isInningOver ? null : pendingSlot,
    overComplete,
    inningSwitched,
    matchOver,
    freeHitNext,
    highlight,
    ballCode,
    totalRunsThisBall,
    extraRunsThisBall: totalExtraRuns,
    countsAsLegalBall,
    bowlerGetsWicket,
    noBallFaced: !batterFacesBall,
    summary: summaryParts.join(' · '),
  };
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

/** Alias for ballsToOvers used by scorecard tables. */
export function legalBallsToOvers(legalBalls: number): number {
  return ballsToOvers(Math.max(0, Math.floor(legalBalls || 0)));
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

/** Current run rate (runs per over) using exact integer legalBalls (never decimal overs!). */
export function computeCrr(runs: number, legalBalls: number): number {
  if (!legalBalls || legalBalls <= 0) return 0;
  return parseFloat(((runs * 6) / legalBalls).toFixed(2));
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

function toCardMap<T extends { name: string }>(card?: Record<string, T> | T[] | null): Record<string, T> {
  if (!card) return {};
  if (Array.isArray(card)) {
    const out: Record<string, T> = {};
    for (const row of card) {
      if (row?.name) out[row.name] = { ...row };
    }
    return out;
  }
  const out: Record<string, T> = {};
  for (const [k, row] of Object.entries(card)) {
    if (row) out[k] = { ...row };
  }
  return out;
}

/** Pick Player of the Match across both innings' batting and bowling cards (with live crease fallback). */
export function computePlayerOfTheMatch(score: MatchScore | null | undefined): PlayerOfTheMatch | null {
  if (!score) return null;

  interface Candidate {
    name: string;
    points: number;
    runs: number;
    balls: number;
    wickets: number;
    conceded: number;
    hasBat: boolean;
    hasBowl: boolean;
  }

  const map = new Map<string, Candidate>();
  const get = (name: string): Candidate | null => {
    const key = name.trim();
    if (!key) return null;
    let c = map.get(key);
    if (!c) {
      c = { name: key, points: 0, runs: 0, balls: 0, wickets: 0, conceded: 0, hasBat: false, hasBowl: false };
      map.set(key, c);
    }
    return c;
  };

  const ingestBat = (card?: Record<string, BatterScorecardRow> | BatterScorecardRow[] | null) => {
    if (!card) return;
    const rows = Array.isArray(card) ? card : Object.values(card);
    for (const b of rows) {
      const c = get(b.name || '');
      if (!c) continue;
      c.hasBat = true;
      c.runs += b.runs || 0;
      c.balls += b.balls || 0;
      const srBonus = b.balls >= 10 && b.runs / b.balls >= 1.5 ? 10 : 0;
      c.points += (b.runs || 0) + (b.fours || 0) * 1 + (b.sixes || 0) * 2 + srBonus;
    }
  };

  const ingestBowl = (card?: Record<string, BowlerScorecardRow> | BowlerScorecardRow[] | null) => {
    if (!card) return;
    const rows = Array.isArray(card) ? card : Object.values(card);
    for (const bw of rows) {
      const c = get(bw.name || '');
      if (!c) continue;
      c.hasBowl = true;
      c.wickets += bw.wickets || 0;
      c.conceded += bw.runs || 0;
      const econBonus = bw.legalBalls >= 6 && (bw.runs * 6) / bw.legalBalls <= 6 ? 10 : 0;
      c.points += (bw.wickets || 0) * 25 + econBonus;
    }
  };

  ingestBat(score.firstInningSummary?.battingCard);
  ingestBowl(score.firstInningSummary?.bowlingCard);
  ingestBat(score.battingCard);
  ingestBowl(score.bowlingCard);

  // Fallback to live crease players when full cards haven't been seeded yet
  if (map.size === 0) {
    if (score.batter1Name) {
      const c = get(score.batter1Name)!;
      c.hasBat = true;
      c.runs = score.batter1Runs;
      c.balls = score.batter1Balls;
      c.points += score.batter1Runs + score.batter1Fours + score.batter1Sixes * 2;
    }
    if (score.batter2Name) {
      const c = get(score.batter2Name)!;
      c.hasBat = true;
      c.runs = score.batter2Runs;
      c.balls = score.batter2Balls;
      c.points += score.batter2Runs + score.batter2Fours + score.batter2Sixes * 2;
    }
    if (score.bowlerName) {
      const c = get(score.bowlerName)!;
      c.hasBowl = true;
      c.wickets = score.bowlerWickets;
      c.conceded = score.bowlerRuns;
      c.points += score.bowlerWickets * 25;
    }
  }

  let best: Candidate | null = null;
  for (const c of map.values()) {
    if (c.points <= 0 && c.runs === 0 && c.wickets === 0) continue;
    if (!best || c.points > best.points) best = c;
  }
  if (!best) return null;

  const parts: string[] = [];
  if (best.hasBat && (best.runs > 0 || best.balls > 0)) parts.push(`${best.runs}(${best.balls})`);
  if (best.hasBowl && best.wickets > 0) parts.push(`${best.wickets}/${best.conceded}`);
  return {
    name: best.name,
    summary: parts.join(' · ') || `${best.runs} runs`,
    points: best.points,
  };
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

  const cap = score.maxWickets ?? WICKET_CAP;
  const chaseAlreadyWon = score.inning === 2 && score.target !== null && score.runs >= score.target;
  const inningsAlreadyOver = score.wickets >= cap || score.overs >= score.totalOvers || chaseAlreadyWon;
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

  // Maintain full battingCard & bowlingCard maps for MatchScorecard
  const batCard = toCardMap(score.battingCard);
  if (score.batter1Name) {
    const prevRow = batCard[score.batter1Name];
    batCard[score.batter1Name] = {
      name: score.batter1Name,
      runs: b1Runs,
      balls: b1Balls,
      fours: b1Fours,
      sixes: b1Sixes,
      out: isWicket ? true : Boolean(prevRow?.out),
      retired: prevRow?.retired,
      dismissalText: isWicket
        ? (score.bowlerName ? `b ${score.bowlerName}` : 'out')
        : prevRow?.dismissalText,
    };
  }
  if (score.batter2Name && !batCard[score.batter2Name]) {
    batCard[score.batter2Name] = {
      name: score.batter2Name,
      runs: score.batter2Runs,
      balls: score.batter2Balls,
      fours: score.batter2Fours,
      sixes: score.batter2Sixes,
      out: false,
    };
  }

  const bowlCard = toCardMap(score.bowlingCard);
  if (score.bowlerName) {
    const prevBowl = bowlCard[score.bowlerName];
    bowlCard[score.bowlerName] = {
      name: score.bowlerName,
      legalBalls: (prevBowl?.legalBalls ?? 0) + (isExtra || isFH ? 0 : 1),
      runs: (prevBowl?.runs ?? 0) + totalRunsThisBall,
      wickets: (prevBowl?.wickets ?? 0) + (isWicket ? 1 : 0),
    };
  }

  const freeHitNext = box ? isNoBall : false;

  if (inningSwitched) {
    const firstInningRuns = updated.runs;
    const summary: InningSummary = {
      battingTeam: score.battingTeam,
      bowlingTeam: score.bowlingTeam,
      runs: updated.runs,
      wickets: updated.wickets,
      overs: updated.overs,
      battingCard: batCard,
      bowlingCard: bowlCard,
    };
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
      battingCard: {},
      bowlingCard: {},
      firstInningSummary: summary,
    };
  } else {
    let resultText = updated.resultText;
    if (matchOver && updated.target != null) {
      if (updated.runs >= updated.target) {
        const wLeft = Math.max(1, WICKET_CAP - updated.wickets);
        resultText = `${updated.battingTeam || 'Chasing team'} won by ${wLeft} wicket${wLeft === 1 ? '' : 's'}`;
      } else if (updated.runs === updated.target - 1) {
        resultText = 'Match tied';
      } else {
        const rMargin = updated.target - 1 - updated.runs;
        resultText = `${updated.bowlingTeam || 'Defending team'} won by ${rMargin} run${rMargin === 1 ? '' : 's'}`;
      }
    }
    updated = {
      ...updated,
      legalBalls: newLegalBalls,
      freeHit: freeHitNext,
      matchOver,
      isInningOver,
      resultText,
      battingCard: batCard,
      bowlingCard: bowlCard,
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

/* ── Event-sourced scoring reducer & readiness guard ── */

export type ScoringEvent =
  | {
      id: string;
      type: 'match_init';
      teamHome: string;
      teamAway: string;
      battingSide: 'home' | 'away';
      totalOvers: number;
      matchType: string;
      maxWickets?: number;
      lastManBats?: boolean;
      tossInfo?: string;
    }
  | {
      id: string;
      type: 'set_openers';
      striker: string;
      nonStriker: string;
      bowler: string;
    }
  | {
      id: string;
      type: 'select_batter';
      name: string;
      slot?: 'striker' | 'nonStriker';
    }
  | {
      id: string;
      type: 'select_bowler';
      name: string;
    }
  | {
      id: string;
      type: 'ball';
      code: string;
      outSlot?: 'striker' | 'nonStriker';
      runsCompleted?: number;
      dismissalKind?: string;
    };

export interface CreaseReadiness {
  ready: boolean;
  missing: string[];
}

/** Verifies striker, non-striker (unless last-man-bats solo), and bowler are set. */
export function checkCreaseReadiness(score: MatchScore): CreaseReadiness {
  const missing: string[] = [];
  const cap = score.maxWickets ?? WICKET_CAP;
  const soloAllowed = Boolean(score.lastManBats) && score.wickets >= cap - 1;

  if (!score.batter1Name?.trim()) missing.push('Striker');
  if (!soloAllowed && !score.batter2Name?.trim()) missing.push('Non-Striker');
  if (!score.bowlerName?.trim()) missing.push('Bowler');

  return { ready: missing.length === 0, missing };
}

function createEmptyScore(): MatchScore {
  return {
    battingTeam: '',
    bowlingTeam: '',
    teamHome: '',
    teamAway: '',
    battingSide: 'home',
    runs: 0,
    wickets: 0,
    overs: 0,
    legalBalls: 0,
    totalOvers: 6,
    maxWickets: WICKET_CAP,
    lastManBats: false,
    matchType: 'T20',
    inning: 1,
    target: null,
    batter1Name: '',
    batter1Runs: 0,
    batter1Balls: 0,
    batter1Fours: 0,
    batter1Sixes: 0,
    batter2Name: '',
    batter2Runs: 0,
    batter2Balls: 0,
    batter2Fours: 0,
    batter2Sixes: 0,
    bowlerName: '',
    bowlerOvers: 0,
    bowlerRuns: 0,
    bowlerWickets: 0,
    lastBalls: [],
    crr: 0,
    rrr: 0,
    partnership: 0,
    partnershipBalls: 0,
    last5OversRuns: 0,
    lastWicket: '',
    tossInfo: '',
    seq: 0,
    freeHit: false,
    matchOver: false,
    isInningOver: false,
    pendingBatterSlot: null,
    pendingBowler: false,
    dismissedBatters: [],
    extras: 0,
    wides: 0,
    noBalls: 0,
    byes: 0,
    legByes: 0,
    battingCard: {},
    bowlingCard: {},
    firstInningSummary: null,
  };
}

function parseBallCode(rawCode: string): {
  kind: 'legal' | 'wide' | 'noball' | 'wicket' | 'runout' | 'bye' | 'legbye';
  runs: number;
} {
  const code = rawCode.trim().toUpperCase();
  if (code === 'RO') return { kind: 'runout', runs: 0 };
  if (code === 'W') return { kind: 'wicket', runs: 0 };
  if (code.startsWith('WD')) {
    const extra = code.includes('+') ? parseInt(code.split('+')[1], 10) || 0 : 0;
    return { kind: 'wide', runs: extra };
  }
  if (code.startsWith('NB')) {
    const extra = code.includes('+') ? parseInt(code.split('+')[1], 10) || 0 : 0;
    return { kind: 'noball', runs: extra };
  }
  if (code.startsWith('LB')) {
    const extra = code.includes('+') ? parseInt(code.split('+')[1], 10) || 0 : 1;
    return { kind: 'legbye', runs: extra };
  }
  if (code === 'B' || code.startsWith('B+')) {
    const extra = code.includes('+') ? parseInt(code.split('+')[1], 10) || 0 : 1;
    return { kind: 'bye', runs: extra };
  }
  const n = parseInt(code, 10);
  return { kind: 'legal', runs: Number.isFinite(n) && n >= 0 ? n : 0 };
}

function swapBatters(s: MatchScore): MatchScore {
  return {
    ...s,
    batter1Name: s.batter2Name,
    batter1Runs: s.batter2Runs,
    batter1Balls: s.batter2Balls,
    batter1Fours: s.batter2Fours,
    batter1Sixes: s.batter2Sixes,
    batter2Name: s.batter1Name,
    batter2Runs: s.batter1Runs,
    batter2Balls: s.batter1Balls,
    batter2Fours: s.batter1Fours,
    batter2Sixes: s.batter1Sixes,
  };
}

export function reduceScoringEvents(events: ScoringEvent[]): { score: MatchScore; events: ScoringEvent[] } {
  let state = createEmptyScore();
  const applied: ScoringEvent[] = [];

  for (const ev of events) {
    if (ev.type === 'match_init') {
      const battingSide = ev.battingSide;
      state = {
        ...createEmptyScore(),
        teamHome: ev.teamHome,
        teamAway: ev.teamAway,
        battingSide,
        battingTeam: battingSide === 'home' ? ev.teamHome : ev.teamAway,
        bowlingTeam: battingSide === 'home' ? ev.teamAway : ev.teamHome,
        totalOvers: ev.totalOvers,
        maxWickets: ev.maxWickets ?? WICKET_CAP,
        lastManBats: Boolean(ev.lastManBats),
        matchType: ev.matchType,
        tossInfo: ev.tossInfo ?? '',
        seq: state.seq + 1,
      };
      applied.push(ev);
      continue;
    }

    if (ev.type === 'set_openers') {
      state = {
        ...state,
        batter1Name: ev.striker,
        batter1Runs: 0,
        batter1Balls: 0,
        batter1Fours: 0,
        batter1Sixes: 0,
        batter2Name: ev.nonStriker,
        batter2Runs: 0,
        batter2Balls: 0,
        batter2Fours: 0,
        batter2Sixes: 0,
        bowlerName: ev.bowler,
        bowlerOvers: 0,
        bowlerRuns: 0,
        bowlerWickets: 0,
        pendingBatterSlot: null,
        pendingBowler: false,
        seq: state.seq + 1,
      };
      applied.push(ev);
      continue;
    }

    if (ev.type === 'select_batter') {
      const slot = ev.slot ?? state.pendingBatterSlot ?? 'striker';
      if (slot === 'striker') {
        state = {
          ...state,
          batter1Name: ev.name,
          batter1Runs: 0,
          batter1Balls: 0,
          batter1Fours: 0,
          batter1Sixes: 0,
          pendingBatterSlot: null,
          seq: state.seq + 1,
        };
      } else {
        state = {
          ...state,
          batter2Name: ev.name,
          batter2Runs: 0,
          batter2Balls: 0,
          batter2Fours: 0,
          batter2Sixes: 0,
          pendingBatterSlot: null,
          seq: state.seq + 1,
        };
      }
      applied.push(ev);
      continue;
    }

    if (ev.type === 'select_bowler') {
      const bowlCard = toCardMap(state.bowlingCard);
      const existing = bowlCard[ev.name];
      state = {
        ...state,
        bowlerName: ev.name,
        bowlerOvers: existing ? ballsToOvers(existing.legalBalls) : 0,
        bowlerRuns: existing?.runs ?? 0,
        bowlerWickets: existing?.wickets ?? 0,
        pendingBowler: false,
        seq: state.seq + 1,
      };
      applied.push(ev);
      continue;
    }

    if (ev.type === 'ball') {
      if (state.matchOver) continue;

      const parsed = parseBallCode(ev.code);
      const isFreeHitActive = Boolean(state.freeHit);
      const cap = state.maxWickets ?? WICKET_CAP;
      const totalBallsInInning = oversToBalls(state.totalOvers);
      const prevLegal = getLegalBalls(state);

      const isRunOut = parsed.kind === 'runout' || ev.dismissalKind === 'run_out';
      const isWide = parsed.kind === 'wide';
      const isNoBall = parsed.kind === 'noball';
      const isBye = parsed.kind === 'bye';
      const isLegBye = parsed.kind === 'legbye';

      // Free Hit blocks normal wickets, but Run-Out is always allowed.
      const wicketCounted = isRunOut || (parsed.kind === 'wicket' && !isFreeHitActive);
      const isLegal = !isWide && !isNoBall;
      const batRuns =
        isRunOut ? (ev.runsCompleted ?? 0)
        : parsed.kind === 'legal' ? parsed.runs
        : isNoBall ? parsed.runs
        : 0;
      const extraRuns =
        isWide ? 1 + parsed.runs
        : isNoBall ? 1
        : isBye || isLegBye ? parsed.runs
        : 0;
      const totalRuns = batRuns + extraRuns;

      const ignoredFreeHitWicket = isFreeHitActive && parsed.kind === 'wicket' && !isRunOut;
      const nextLegal = prevLegal + (isLegal && !ignoredFreeHitWicket ? 1 : 0);
      const overComplete = isLegal && !ignoredFreeHitWicket && nextLegal > 0 && nextLegal % 6 === 0;
      const nextFreeHit = isNoBall ? true : ignoredFreeHitWicket ? true : isLegal ? false : isFreeHitActive;

      const batCard = toCardMap(state.battingCard);
      const bowlCard = toCardMap(state.bowlingCard);

      const outSlot: 'striker' | 'nonStriker' | null =
        wicketCounted ? (ev.outSlot ?? 'striker') : null;
      const dismissedName =
        outSlot === 'nonStriker' ? state.batter2Name : outSlot === 'striker' ? state.batter1Name : '';

      let b1Runs = state.batter1Runs + batRuns;
      let b1Balls = state.batter1Balls + (isWide ? 0 : 1);
      let b1Fours = state.batter1Fours + (parsed.kind === 'legal' && batRuns === 4 ? 1 : 0);
      let b1Sixes = state.batter1Sixes + (parsed.kind === 'legal' && batRuns === 6 ? 1 : 0);

      if (state.batter1Name) {
        const prev = batCard[state.batter1Name];
        batCard[state.batter1Name] = {
          name: state.batter1Name,
          runs: b1Runs,
          balls: b1Balls,
          fours: b1Fours,
          sixes: b1Sixes,
          out: outSlot === 'striker' ? true : Boolean(prev?.out),
          dismissalText:
            outSlot === 'striker'
              ? (isRunOut ? 'run out' : state.bowlerName ? `b ${state.bowlerName}` : 'out')
              : prev?.dismissalText,
        };
      }
      if (state.batter2Name) {
        const prev = batCard[state.batter2Name];
        batCard[state.batter2Name] = {
          name: state.batter2Name,
          runs: state.batter2Runs,
          balls: state.batter2Balls,
          fours: state.batter2Fours,
          sixes: state.batter2Sixes,
          out: outSlot === 'nonStriker' ? true : Boolean(prev?.out),
          dismissalText: outSlot === 'nonStriker' ? 'run out' : prev?.dismissalText,
        };
      }

      // Bowler wicket credit excludes run-outs
      const bowlerGetsWicket = wicketCounted && !isRunOut;
      if (state.bowlerName) {
        const prevBowl = bowlCard[state.bowlerName];
        bowlCard[state.bowlerName] = {
          name: state.bowlerName,
          legalBalls: (prevBowl?.legalBalls ?? 0) + (isLegal ? 1 : 0),
          runs: (prevBowl?.runs ?? 0) + (isBye || isLegBye ? 0 : totalRuns),
          wickets: (prevBowl?.wickets ?? 0) + (bowlerGetsWicket ? 1 : 0),
        };
      }

      const dismissedList = [...(state.dismissedBatters ?? [])];
      if (wicketCounted && dismissedName && !dismissedList.includes(dismissedName)) {
        dismissedList.push(dismissedName);
      }

      let nextState: MatchScore = {
        ...state,
        runs: state.runs + totalRuns,
        wickets: wicketCounted ? Math.min(state.wickets + 1, cap) : state.wickets,
        legalBalls: nextLegal,
        overs: ballsToOvers(nextLegal),
        batter1Runs: b1Runs,
        batter1Balls: b1Balls,
        batter1Fours: b1Fours,
        batter1Sixes: b1Sixes,
        bowlerOvers: ballsToOvers(
          oversToBalls(state.bowlerOvers) + (isLegal ? 1 : 0)
        ),
        bowlerRuns: state.bowlerRuns + (isBye || isLegBye ? 0 : totalRuns),
        bowlerWickets: state.bowlerWickets + (bowlerGetsWicket ? 1 : 0),
        extras: (state.extras ?? 0) + extraRuns,
        wides: (state.wides ?? 0) + (isWide ? extraRuns : 0),
        noBalls: (state.noBalls ?? 0) + (isNoBall ? 1 : 0),
        byes: (state.byes ?? 0) + (isBye ? extraRuns : 0),
        legByes: (state.legByes ?? 0) + (isLegBye ? extraRuns : 0),
        lastBalls: [...state.lastBalls.slice(-5), ev.code],
        partnership: wicketCounted ? 0 : state.partnership + totalRuns,
        partnershipBalls: wicketCounted ? 0 : state.partnershipBalls + (isLegal ? 1 : 0),
        freeHit: nextFreeHit,
        dismissedBatters: dismissedList,
        battingCard: batCard,
        bowlingCard: bowlCard,
        seq: state.seq + 1,
      };

      if (wicketCounted && dismissedName) {
        const dRuns = outSlot === 'nonStriker' ? state.batter2Runs : b1Runs;
        const dBalls = outSlot === 'nonStriker' ? state.batter2Balls : b1Balls;
        nextState.lastWicket = `${dismissedName} ${dRuns} (${dBalls}b)`;
        if (outSlot === 'striker') {
          nextState.batter1Name = '';
          nextState.batter1Runs = 0;
          nextState.batter1Balls = 0;
          nextState.batter1Fours = 0;
          nextState.batter1Sixes = 0;
        } else if (outSlot === 'nonStriker') {
          nextState.batter2Name = '';
          nextState.batter2Runs = 0;
          nextState.batter2Balls = 0;
          nextState.batter2Fours = 0;
          nextState.batter2Sixes = 0;
        }
      }

      // Track pending slot before end/over swaps
      let pendingSlot: 'striker' | 'nonStriker' | null =
        wicketCounted && outSlot ? outSlot : null;

      // Rotate strike on odd runs completed
      const runsForSwap = isRunOut
        ? (ev.runsCompleted ?? 0)
        : isBye || isLegBye
          ? parsed.runs
          : batRuns;
      if (runsForSwap % 2 !== 0) {
        nextState = swapBatters(nextState);
        if (pendingSlot === 'striker') pendingSlot = 'nonStriker';
        else if (pendingSlot === 'nonStriker') pendingSlot = 'striker';
      }

      // Over-end rotation
      if (overComplete) {
        nextState = swapBatters(nextState);
        if (pendingSlot === 'striker') pendingSlot = 'nonStriker';
        else if (pendingSlot === 'nonStriker') pendingSlot = 'striker';
        nextState.pendingBowler = true;
      }

      // Last Man Standing: solo batter always takes strike with no pending batter prompt
      const soloActive = Boolean(nextState.lastManBats) && nextState.wickets === cap - 1;
      if (soloActive && pendingSlot !== null) {
        if (!nextState.batter1Name && nextState.batter2Name) {
          nextState = swapBatters(nextState);
        }
        pendingSlot = null;
      }

      nextState.pendingBatterSlot = pendingSlot;
      nextState.crr = computeCrr(nextState.runs, nextLegal);
      if (nextState.target != null) {
        nextState.rrr = computeRrr(nextState.target, nextState.runs, nextState.totalOvers, nextLegal);
      }

      const chaseWon = nextState.inning === 2 && nextState.target != null && nextState.runs >= nextState.target;
      const inningEnded = nextState.wickets >= cap || nextLegal >= totalBallsInInning || chaseWon;

      if (inningEnded && nextState.inning === 1) {
        const nextSide: 'home' | 'away' = nextState.battingSide === 'home' ? 'away' : 'home';
        const summary: InningSummary = {
          battingTeam: nextState.battingTeam,
          bowlingTeam: nextState.bowlingTeam,
          runs: nextState.runs,
          wickets: nextState.wickets,
          overs: nextState.overs,
          battingCard: batCard,
          bowlingCard: bowlCard,
        };
        nextState = {
          ...nextState,
          inning: 2,
          battingSide: nextSide,
          battingTeam: nextSide === 'home' ? (nextState.teamHome ?? '') : (nextState.teamAway ?? ''),
          bowlingTeam: nextSide === 'home' ? (nextState.teamAway ?? '') : (nextState.teamHome ?? ''),
          target: nextState.runs + 1,
          runs: 0,
          wickets: 0,
          legalBalls: 0,
          overs: 0,
          batter1Name: '',
          batter1Runs: 0,
          batter1Balls: 0,
          batter1Fours: 0,
          batter1Sixes: 0,
          batter2Name: '',
          batter2Runs: 0,
          batter2Balls: 0,
          batter2Fours: 0,
          batter2Sixes: 0,
          bowlerName: '',
          bowlerOvers: 0,
          bowlerRuns: 0,
          bowlerWickets: 0,
          lastBalls: [],
          crr: 0,
          rrr: 0,
          partnership: 0,
          partnershipBalls: 0,
          lastWicket: '',
          freeHit: false,
          pendingBatterSlot: null,
          pendingBowler: false,
          dismissedBatters: [],
          isInningOver: false,
          matchOver: false,
          battingCard: {},
          bowlingCard: {},
          firstInningSummary: summary,
        };
      } else if (inningEnded && nextState.inning === 2) {
        nextState.isInningOver = true;
        nextState.matchOver = true;
        nextState.pendingBatterSlot = null;
        nextState.pendingBowler = false;
      }

      state = nextState;
      applied.push(ev);
    }
  }

  return { score: state, events: applied };
}

export function undoLastScoringEvent(events: ScoringEvent[]): { score: MatchScore; events: ScoringEvent[] } {
  if (events.length <= 1) return reduceScoringEvents(events);
  return reduceScoringEvents(events.slice(0, -1));
}
