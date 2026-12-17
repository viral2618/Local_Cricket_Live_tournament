/* ============================================================================
   GULLYCAST — Event-Sourced Cricket Scoring Engine (pure, zero React/sockets)
   Single source of truth for ScoreControl, Watch Screen, Scorecard, and tests.
   state = reduceScoringEvents(ballEvents, config)
   ========================================================================= */

export type BattingSide = 'home' | 'away';
export type CreaseSlot = 'striker' | 'nonStriker';
export type CommentaryLang = 'en' | 'hi';

export interface BatterCardRow {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  retired?: boolean;
  dismissalText?: string;
}

export interface BowlerCardRow {
  name: string;
  legalBalls: number;
  overs: number;
  runs: number;
  wickets: number;
  wides: number;
  noBalls: number;
  maidens: number;
}

export type BatterScorecardRow = BatterCardRow;
export type BowlerScorecardRow = BowlerCardRow;

export interface InningSummary {
  inning: number;
  battingSide: BattingSide;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: number;
  crr: number;
  battingCard: Record<string, BatterCardRow>;
  bowlingCard: Record<string, BowlerCardRow>;
  extras: { total: number; wides: number; noBalls: number; byes: number; legByes: number };
}

export interface LastBallMeta {
  id: string;
  code: string;
  label: string;
  runs: number;
  isWicket: boolean;
  isBoundary: boolean;
  batter: string;
  bowler: string;
  overText: string;
  highlight?: '4' | '6' | 'W' | 'NB' | 'WD';
  commentaryEn: string;
  commentaryHi: string;
}

export interface OverSummary {
  overNumber: number;
  runs: number;
  wickets: number;
  bowler: string;
  balls: string[];
}

export interface MatchRulesConfig {
  teamHome: string;
  teamAway: string;
  homeTeamId?: string;
  awayTeamId?: string;
  battingSide: BattingSide;
  totalOvers: number;
  matchType: string;
  maxWickets: number;
  lastManBats: boolean;
  tossInfo: string;
}

export type ScoringEvent =
  | {
      id: string;
      type: 'match_init';
      teamHome: string;
      teamAway: string;
      homeTeamId?: string;
      awayTeamId?: string;
      battingSide: BattingSide;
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
      type: 'ball';
      code: string;
      runsCompleted?: number;
      outSlot?: CreaseSlot;
      dismissalKind?: 'bowled' | 'caught' | 'lbw' | 'stumped' | 'run_out' | 'hit_wicket' | 'wicket';
    }
  | {
      id: string;
      type: 'select_batter';
      name: string;
      slot?: CreaseSlot;
    }
  | {
      id: string;
      type: 'select_bowler';
      name: string;
    }
  | {
      id: string;
      type: 'retire_batter';
      slot: CreaseSlot;
      retiredOut?: boolean;
    }
  | {
      id: string;
      type: 'swap_strike';
    }
  | {
      id: string;
      type: 'update_rules';
      totalOvers?: number;
      matchType?: string;
      maxWickets?: number;
      lastManBats?: boolean;
      tossInfo?: string;
    };

export interface MatchScore {
  battingTeam: string;
  bowlingTeam: string;
  battingSide?: BattingSide;
  homeTeamId?: string;
  awayTeamId?: string;
  runs: number;
  wickets: number;
  overs: number;
  legalBalls?: number;
  totalOvers: number;
  matchType: string;
  inning: number;
  target: number | null;
  maxWickets?: number;
  lastManBats?: boolean;
  batter1Name: string;
  batter1Runs: number;
  batter1Balls: number;
  batter1Fours: number;
  batter1Sixes: number;
  batter2Name: string;
  batter2Runs: number;
  batter2Balls: number;
  batter2Fours: number;
  batter2Sixes: number;
  bowlerName: string;
  bowlerOvers: number;
  bowlerLegalBalls?: number;
  bowlerRuns: number;
  bowlerWickets: number;
  lastBalls: string[];
  crr: number;
  rrr: number;
  partnership: number;
  partnershipBalls: number;
  last5OversRuns: number;
  lastWicket: string;
  tossInfo: string;
  seq: number;
  freeHit?: boolean;
  pendingBatterSlot?: CreaseSlot | null;
  pendingBowler?: boolean;
  dismissedBatters?: string[];
  retiredBatters?: string[];
  battingCard?: Record<string, BatterCardRow>;
  bowlingCard?: Record<string, BowlerCardRow>;
  extras?: { total: number; wides: number; noBalls: number; byes: number; legByes: number };
  firstInningSummary?: InningSummary | null;
  matchOver?: boolean;
  resultText?: string;
  lastBallEvent?: LastBallMeta | null;
  overSummary?: OverSummary | null;
  ballEvents?: ScoringEvent[];
  clientEventId?: string;
}

export const WICKET_CAP = 10;

export interface NoBallVariant {
  code: string;
  label: string;
  desc: string;
}

export const NO_BALL_VARIANTS: NoBallVariant[] = [
  { code: 'NB', label: 'Foot NB', desc: 'Bowler overstep — next ball free hit' },
  { code: 'NB-L', label: 'Line NB', desc: 'Crossed bowling line — next ball free hit' },
  { code: 'NB-H', label: 'Direct NB', desc: 'Waist-high full toss — next ball free hit' },
  { code: 'NB-N', label: 'Net NB', desc: 'Touched net/ceiling — next ball free hit' },
];

export const QUICK_WIDE_CODES = ['WD', 'WD+1', 'WD+2', 'WD+4'] as const;
export const QUICK_NOBALL_CODES = ['NB', 'NB+1', 'NB+2', 'NB+4', 'NB+6'] as const;
export const FREE_HIT_CODES = ['FH-0', 'FH-1', 'FH-2', 'FH-4', 'FH-6'] as const;

/* ── Ball code parsing helpers ── */

export function isBoxCricketType(matchType: string): boolean {
  return matchType === 'Box Cricket';
}

export function isWideBall(ball: string): boolean {
  return ball === 'WD' || ball.startsWith('WD+');
}

export function isNoBallBall(ball: string): boolean {
  return ball === 'NB' || ball.startsWith('NB-') || ball.startsWith('NB+');
}

export function isByeBall(ball: string): boolean {
  return ball === 'B' || ball.startsWith('B+');
}

export function isLegByeBall(ball: string): boolean {
  return ball === 'Lb' || ball.startsWith('Lb+');
}

export function isFreeHitBall(ball: string): boolean {
  return ball.startsWith('FH-');
}

export function isRunOutBall(ball: string): boolean {
  return ball === 'RO' || ball.startsWith('RO+');
}

export function releaseFreeHit(ball: string): string {
  return isFreeHitBall(ball) ? ball.replace(/^FH-/, '') : ball;
}

/** Extra runs attached to WD+2, NB+4, B+2, Lb+4, RO+1 */
export function parseAdditionalRuns(ball: string): number {
  const m = ball.match(/\+(\d+)$/);
  return m ? Math.max(0, parseInt(m[1], 10)) : 0;
}

/** Base bat runs on a normal or FH delivery (0..6) */
export function runsOfBall(ball: string): number {
  const vb = releaseFreeHit(ball);
  if (['0', '1', '2', '3', '4', '5', '6'].includes(vb)) return parseInt(vb, 10);
  if (isNoBallBall(vb)) return parseAdditionalRuns(vb);
  if (isRunOutBall(vb)) return parseAdditionalRuns(vb);
  return 0;
}

/** Compact chip display label */
export function ballChipText(ball: string): string {
  if (isFreeHitBall(ball)) return releaseFreeHit(ball) + '\u2726';
  if (isRunOutBall(ball)) {
    const r = parseAdditionalRuns(ball);
    return r > 0 ? `RO+${r}` : 'RO';
  }
  if (ball.startsWith('WD+') || ball.startsWith('NB+') || ball.startsWith('B+') || ball.startsWith('Lb+')) {
    return ball;
  }
  if (isNoBallBall(ball) && ball !== 'NB') return 'NB\u2022';
  return ball;
}

/* ── Integer legal balls <-> cricket overs display notation ── */

export function oversToBalls(overs: number): number {
  if (!Number.isFinite(overs) || overs <= 0) return 0;
  const whole = Math.floor(overs + 1e-9);
  const part = Math.round((overs - whole) * 10);
  return whole * 6 + Math.min(5, Math.max(0, part));
}

export function ballsToOvers(balls: number): number {
  const safe = Math.max(0, Math.floor(balls));
  return parseFloat((Math.floor(safe / 6) + (safe % 6) / 10).toFixed(1));
}

export function formatOversFromBalls(balls: number): string {
  const safe = Math.max(0, Math.floor(balls));
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

export function legalBallsToOvers(balls: number): string {
  return formatOversFromBalls(balls);
}

export function getLegalBalls(score: Pick<MatchScore, 'legalBalls' | 'overs'> | null | undefined): number {
  if (!score) return 0;
  if (typeof score.legalBalls === 'number' && Number.isFinite(score.legalBalls)) {
    return Math.max(0, Math.floor(score.legalBalls));
  }
  return oversToBalls(score.overs);
}

export function computeCrr(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return parseFloat(((runs * 6) / legalBalls).toFixed(2));
}

export function computeBallsRemaining(totalOvers: number, legalBalls: number): number {
  const maxBalls = Math.max(0, Math.round(totalOvers * 6));
  return Math.max(0, maxBalls - Math.max(0, Math.floor(legalBalls)));
}

export function computeRrr(target: number | null, runs: number, totalOvers: number, legalBalls: number): number {
  if (target === null) return 0;
  const need = target - runs;
  if (need <= 0) return 0;
  const ballsLeft = computeBallsRemaining(totalOvers, legalBalls);
  if (ballsLeft <= 0) return 0;
  return parseFloat(((need * 6) / ballsLeft).toFixed(2));
}

export function deriveMaxWickets(squadSize: number, fallback = WICKET_CAP): number {
  if (squadSize >= 2) return Math.min(WICKET_CAP, squadSize - 1);
  return fallback;
}

export function getMaxWickets(score: Pick<MatchScore, 'maxWickets' | 'lastManBats'> | null | undefined): number {
  const base = score?.maxWickets ?? WICKET_CAP;
  return score?.lastManBats ? base + 1 : base;
}

/* ── Auto Commentary Generator (English + Hinglish) ── */

export function generateBallCommentary(params: {
  code: string;
  batter: string;
  bowler: string;
  runs: number;
  isWicket: boolean;
  isRunOut: boolean;
  dismissedName: string;
  overText: string;
}): { en: string; hi: string } {
  const bat = params.batter || 'Batter';
  const bowl = params.bowler || 'Bowler';
  const outName = params.dismissedName || bat;
  const vb = releaseFreeHit(params.code);

  if (params.isWicket) {
    if (params.isRunOut) {
      return {
        en: `RUN OUT! ${outName} is short of the crease${params.runs > 0 ? ` after ${params.runs} run(s)` : ''}!`,
        hi: `RUN OUT! ${outName} crease se peeche reh gaye — bada wicket!`,
      };
    }
    return {
      en: `WICKET! ${bowl} gets ${outName}! Huge breakthrough in over ${params.overText}.`,
      hi: `OUT! ${bowl} ne ${outName} ko pavillion bhej diya!`,
    };
  }
  if (vb === '6' || params.code === 'NB+6') {
    return {
      en: `MASSIVE SIX! ${bat} launches ${bowl} clean over the ropes!`,
      hi: `ZABARDAST CHHAKKA! ${bat} ne ${bowl} ko boundary ke paar bheja!`,
    };
  }
  if (vb === '4' || params.code === 'NB+4') {
    return {
      en: `FOUR! Crisp boundary by ${bat} off ${bowl}!`,
      hi: `CHAUKA! ${bat} ka shandaar shot — seedha boundary ke paar!`,
    };
  }
  if (isWideBall(params.code)) {
    return {
      en: `Wide ball by ${bowl}${params.runs > 1 ? ` — ${params.runs} extras added.` : '.'}`,
      hi: `Wide ball ${bowl} ki taraf se — ${params.runs} extra run.`,
    };
  }
  if (isNoBallBall(params.code)) {
    return {
      en: `NO BALL by ${bowl}! Free hit coming up next.`,
      hi: `NO BALL! Agli gend FREE HIT hogi!`,
    };
  }
  if (isByeBall(params.code) || isLegByeBall(params.code)) {
    const kind = isByeBall(params.code) ? 'bye' : 'leg-bye';
    return {
      en: `${params.runs} ${kind} run${params.runs > 1 ? 's' : ''} sneaked by ${bat}.`,
      hi: `${params.runs} ${kind} run chura liye ${bat} ne.`,
    };
  }
  if (params.runs === 0) {
    return {
      en: `Dot ball — tight delivery from ${bowl} to ${bat}.`,
      hi: `Dot ball! ${bowl} ki badiya gend, koi run nahi.`,
    };
  }
  return {
    en: `${params.runs} run${params.runs > 1 ? 's' : ''} taken by ${bat} off ${bowl}.`,
    hi: `${bat} ne ${params.runs} run liye ${bowl} ki gend par.`,
  };
}

/* ── Crease Readiness Validation ── */

export interface CreaseReadiness {
  ready: boolean;
  missing: string[];
  reason: string;
}

export function checkCreaseReadiness(score: MatchScore | null): CreaseReadiness {
  if (!score) return { ready: false, missing: ['score'], reason: 'Loading live match state...' };
  if (score.matchOver) return { ready: false, missing: ['matchOver'], reason: 'Match is complete.' };
  if (score.pendingBatterSlot) {
    return {
      ready: false,
      missing: ['nextBatter'],
      reason: `Select incoming batter for ${score.pendingBatterSlot === 'striker' ? 'Striker' : 'Non-Striker'} slot before scoring.`,
    };
  }
  if (score.pendingBowler) {
    return { ready: false, missing: ['nextBowler'], reason: 'Over complete — select the next bowler before scoring.' };
  }
  const missing: string[] = [];
  if (!score.battingTeam?.trim()) missing.push('Batting Team');
  if (!score.bowlingTeam?.trim()) missing.push('Bowling Team');
  if (!score.batter1Name?.trim()) missing.push('Striker');
  const maxW = score.maxWickets ?? WICKET_CAP;
  const soloLastMan = !!score.lastManBats && score.wickets >= maxW - 1;
  if (!soloLastMan && !score.batter2Name?.trim()) missing.push('Non-Striker');
  if (!score.bowlerName?.trim()) missing.push('Bowler');

  if (missing.length > 0) {
    return {
      ready: false,
      missing,
      reason: `Select ${missing.join(', ')} to unlock ball scoring.`,
    };
  }
  return { ready: true, missing: [], reason: '' };
}

/* ── Event-Sourced Reducer ── */

export function createInitialMatchScore(config?: Partial<MatchRulesConfig>): MatchScore {
  const battingSide: BattingSide = config?.battingSide ?? 'home';
  const teamHome = config?.teamHome ?? '';
  const teamAway = config?.teamAway ?? '';
  const battingTeam = battingSide === 'home' ? teamHome : teamAway;
  const bowlingTeam = battingSide === 'home' ? teamAway : teamHome;
  return {
    battingTeam,
    bowlingTeam,
    battingSide,
    homeTeamId: config?.homeTeamId,
    awayTeamId: config?.awayTeamId,
    runs: 0,
    wickets: 0,
    overs: 0,
    legalBalls: 0,
    totalOvers: config?.totalOvers ?? 20,
    matchType: config?.matchType ?? 'T20',
    inning: 1,
    target: null,
    maxWickets: config?.maxWickets ?? WICKET_CAP,
    lastManBats: config?.lastManBats ?? false,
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
    bowlerLegalBalls: 0,
    bowlerRuns: 0,
    bowlerWickets: 0,
    lastBalls: [],
    crr: 0,
    rrr: 0,
    partnership: 0,
    partnershipBalls: 0,
    last5OversRuns: 0,
    lastWicket: '',
    tossInfo: config?.tossInfo ?? '',
    seq: 0,
    freeHit: false,
    pendingBatterSlot: null,
    pendingBowler: false,
    dismissedBatters: [],
    retiredBatters: [],
    battingCard: {},
    bowlingCard: {},
    extras: { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 },
    firstInningSummary: null,
    matchOver: false,
    resultText: '',
    lastBallEvent: null,
    overSummary: null,
    ballEvents: [],
  };
}

function ensureBatterCard(card: Record<string, BatterCardRow>, name: string): BatterCardRow {
  if (!card[name]) {
    card[name] = { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
  }
  return card[name];
}

function ensureBowlerCard(card: Record<string, BowlerCardRow>, name: string): BowlerCardRow {
  if (!card[name]) {
    card[name] = { name, legalBalls: 0, overs: 0, runs: 0, wickets: 0, wides: 0, noBalls: 0, maidens: 0 };
  }
  return card[name];
}

function swapCreaseBatters(state: MatchScore) {
  const tName = state.batter1Name;
  const tRuns = state.batter1Runs;
  const tBalls = state.batter1Balls;
  const tFours = state.batter1Fours;
  const tSixes = state.batter1Sixes;

  state.batter1Name = state.batter2Name;
  state.batter1Runs = state.batter2Runs;
  state.batter1Balls = state.batter2Balls;
  state.batter1Fours = state.batter2Fours;
  state.batter1Sixes = state.batter2Sixes;

  state.batter2Name = tName;
  state.batter2Runs = tRuns;
  state.batter2Balls = tBalls;
  state.batter2Fours = tFours;
  state.batter2Sixes = tSixes;
}

export function computeMatchResultText(score: MatchScore): string {
  if (!score.matchOver || score.target === null) return '';
  const maxW = score.maxWickets ?? WICKET_CAP;
  if (score.runs >= score.target) {
    const wkLeft = Math.max(1, maxW - score.wickets);
    return `${score.battingTeam} won by ${wkLeft} wicket${wkLeft === 1 ? '' : 's'}`;
  }
  if (score.runs === score.target - 1) {
    return 'Match Tied!';
  }
  const margin = score.target - 1 - score.runs;
  return `${score.bowlingTeam} won by ${margin} run${margin === 1 ? '' : 's'}`;
}

export interface ReducedMatchState {
  score: MatchScore;
  events: ScoringEvent[];
}

export function reduceScoringEvents(
  events: ScoringEvent[],
  initialConfig?: Partial<MatchRulesConfig>,
): ReducedMatchState {
  const cfg: MatchRulesConfig = {
    teamHome: initialConfig?.teamHome ?? '',
    teamAway: initialConfig?.teamAway ?? '',
    homeTeamId: initialConfig?.homeTeamId,
    awayTeamId: initialConfig?.awayTeamId,
    battingSide: initialConfig?.battingSide ?? 'home',
    totalOvers: initialConfig?.totalOvers ?? 20,
    matchType: initialConfig?.matchType ?? 'T20',
    maxWickets: initialConfig?.maxWickets ?? WICKET_CAP,
    lastManBats: initialConfig?.lastManBats ?? false,
    tossInfo: initialConfig?.tossInfo ?? '',
  };

  let state = createInitialMatchScore(cfg);
  let curOverRuns = 0;
  let curOverWickets = 0;
  let curOverBalls: string[] = [];
  let recentBallRuns: number[] = [];

  for (const ev of events) {
    if (ev.type === 'match_init') {
      cfg.teamHome = ev.teamHome;
      cfg.teamAway = ev.teamAway;
      cfg.homeTeamId = ev.homeTeamId;
      cfg.awayTeamId = ev.awayTeamId;
      cfg.battingSide = ev.battingSide;
      cfg.totalOvers = ev.totalOvers;
      cfg.matchType = ev.matchType;
      cfg.maxWickets = ev.maxWickets ?? cfg.maxWickets;
      cfg.lastManBats = ev.lastManBats ?? cfg.lastManBats;
      cfg.tossInfo = ev.tossInfo ?? cfg.tossInfo;

      state = createInitialMatchScore(cfg);
      state.seq += 1;
      curOverRuns = 0;
      curOverWickets = 0;
      curOverBalls = [];
      recentBallRuns = [];
      continue;
    }

    if (ev.type === 'update_rules') {
      if (typeof ev.totalOvers === 'number' && ev.totalOvers > 0) {
        cfg.totalOvers = ev.totalOvers;
        state.totalOvers = ev.totalOvers;
      }
      if (typeof ev.matchType === 'string' && ev.matchType.trim()) {
        cfg.matchType = ev.matchType;
        state.matchType = ev.matchType;
      }
      if (typeof ev.maxWickets === 'number' && ev.maxWickets >= 1) {
        cfg.maxWickets = Math.min(WICKET_CAP, Math.max(1, Math.floor(ev.maxWickets)));
        state.maxWickets = cfg.maxWickets;
      }
      if (typeof ev.lastManBats === 'boolean') {
        cfg.lastManBats = ev.lastManBats;
        state.lastManBats = ev.lastManBats;
      }
      if (typeof ev.tossInfo === 'string') {
        cfg.tossInfo = ev.tossInfo;
        state.tossInfo = ev.tossInfo;
      }
      state.rrr = computeRrr(state.target, state.runs, state.totalOvers, state.legalBalls ?? 0);
      state.seq += 1;
      continue;
    }

    if (ev.type === 'set_openers') {
      const battingCard = { ...(state.battingCard || {}) };
      const bowlingCard = { ...(state.bowlingCard || {}) };
      if (ev.striker) ensureBatterCard(battingCard, ev.striker);
      if (ev.nonStriker) ensureBatterCard(battingCard, ev.nonStriker);
      if (ev.bowler) ensureBowlerCard(bowlingCard, ev.bowler);

      const sRow = ev.striker ? battingCard[ev.striker] : null;
      const nsRow = ev.nonStriker ? battingCard[ev.nonStriker] : null;
      const bwRow = ev.bowler ? bowlingCard[ev.bowler] : null;

      state = {
        ...state,
        battingCard,
        bowlingCard,
        batter1Name: ev.striker,
        batter1Runs: sRow?.runs ?? 0,
        batter1Balls: sRow?.balls ?? 0,
        batter1Fours: sRow?.fours ?? 0,
        batter1Sixes: sRow?.sixes ?? 0,
        batter2Name: ev.nonStriker,
        batter2Runs: nsRow?.runs ?? 0,
        batter2Balls: nsRow?.balls ?? 0,
        batter2Fours: nsRow?.fours ?? 0,
        batter2Sixes: nsRow?.sixes ?? 0,
        bowlerName: ev.bowler,
        bowlerLegalBalls: bwRow?.legalBalls ?? 0,
        bowlerOvers: bwRow?.overs ?? 0,
        bowlerRuns: bwRow?.runs ?? 0,
        bowlerWickets: bwRow?.wickets ?? 0,
        pendingBatterSlot: null,
        pendingBowler: false,
        overSummary: null,
        seq: state.seq + 1,
      };
      continue;
    }

    if (ev.type === 'select_batter') {
      const targetSlot: CreaseSlot = ev.slot ?? state.pendingBatterSlot ?? 'striker';
      const battingCard = { ...(state.battingCard || {}) };
      const row = ensureBatterCard(battingCard, ev.name);
      // If a retired-hurt batter returns, unmark retired
      row.retired = false;
      row.out = false;
      const nextRetired = (state.retiredBatters || []).filter((n) => n !== ev.name);

      state = {
        ...state,
        battingCard,
        retiredBatters: nextRetired,
        ...(targetSlot === 'striker'
          ? {
              batter1Name: ev.name,
              batter1Runs: row.runs,
              batter1Balls: row.balls,
              batter1Fours: row.fours,
              batter1Sixes: row.sixes,
            }
          : {
              batter2Name: ev.name,
              batter2Runs: row.runs,
              batter2Balls: row.balls,
              batter2Fours: row.fours,
              batter2Sixes: row.sixes,
            }),
        pendingBatterSlot: null,
        seq: state.seq + 1,
      };
      continue;
    }

    if (ev.type === 'select_bowler') {
      const bowlingCard = { ...(state.bowlingCard || {}) };
      const bw = ensureBowlerCard(bowlingCard, ev.name);
      state = {
        ...state,
        bowlingCard,
        bowlerName: ev.name,
        bowlerLegalBalls: bw.legalBalls,
        bowlerOvers: bw.overs,
        bowlerRuns: bw.runs,
        bowlerWickets: bw.wickets,
        pendingBowler: false,
        overSummary: null,
        seq: state.seq + 1,
      };
      continue;
    }

    if (ev.type === 'retire_batter') {
      const slot = ev.slot;
      const name = slot === 'striker' ? state.batter1Name : state.batter2Name;
      if (!name) continue;
      const battingCard = { ...(state.battingCard || {}) };
      const row = ensureBatterCard(battingCard, name);
      row.retired = true;
      row.out = !!ev.retiredOut;
      row.dismissalText = ev.retiredOut ? 'retired out' : 'retired hurt';

      const maxW = state.maxWickets ?? WICKET_CAP;
      const nextWickets = ev.retiredOut ? Math.min(maxW, state.wickets + 1) : state.wickets;
      const nextDismissed = ev.retiredOut
        ? Array.from(new Set([...(state.dismissedBatters || []), name]))
        : (state.dismissedBatters || []);
      const nextRetired = Array.from(new Set([...(state.retiredBatters || []), name]));

      const soloLastMan = !!state.lastManBats && nextWickets >= maxW - 1;
      const allOut = nextWickets >= (state.lastManBats ? maxW + 1 : maxW);

      state = {
        ...state,
        battingCard,
        wickets: nextWickets,
        dismissedBatters: nextDismissed,
        retiredBatters: nextRetired,
        lastWicket: ev.retiredOut ? `${name} (ret. out) ${row.runs} (${row.balls}b)` : state.lastWicket,
        ...(slot === 'striker'
          ? { batter1Name: '', batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0 }
          : { batter2Name: '', batter2Runs: 0, batter2Balls: 0, batter2Fours: 0, batter2Sixes: 0 }),
        pendingBatterSlot: allOut || soloLastMan ? null : slot,
        seq: state.seq + 1,
      };

      // If retired out causes all-out, handle innings end
      if (allOut) {
        if (state.inning === 1) {
          const summary: InningSummary = {
            inning: 1,
            battingSide: state.battingSide ?? 'home',
            battingTeam: state.battingTeam,
            bowlingTeam: state.bowlingTeam,
            runs: state.runs,
            wickets: state.wickets,
            legalBalls: state.legalBalls ?? 0,
            overs: state.overs,
            crr: state.crr,
            battingCard: structuredClone(battingCard),
            bowlingCard: structuredClone(state.bowlingCard || {}),
            extras: structuredClone(state.extras || { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 }),
          };
          const nextSide: BattingSide = state.battingSide === 'home' ? 'away' : 'home';
          state = {
            ...createInitialMatchScore({ ...cfg, battingSide: nextSide }),
            inning: 2,
            target: summary.runs + 1,
            firstInningSummary: summary,
            seq: state.seq + 1,
          };
          curOverRuns = 0;
          curOverWickets = 0;
          curOverBalls = [];
          recentBallRuns = [];
        } else {
          state.matchOver = true;
          state.resultText = computeMatchResultText(state);
        }
      }
      continue;
    }

    if (ev.type === 'swap_strike') {
      const next = { ...state, seq: state.seq + 1 };
      swapCreaseBatters(next);
      state = next;
      continue;
    }

    if (ev.type === 'ball') {
      if (state.matchOver) continue;
      const box = isBoxCricketType(state.matchType);
      const activeFreeHit = !!state.freeHit;
      const rawCode = ev.code;
      const isFH = isFreeHitBall(rawCode);
      const actualBall = releaseFreeHit(rawCode);

      const isWide = isWideBall(actualBall);
      const isNoBall = isNoBallBall(actualBall);
      const isBye = isByeBall(actualBall);
      const isLegBye = isLegByeBall(actualBall);
      const isRunOut = isRunOutBall(actualBall) || ev.dismissalKind === 'run_out';
      const isExtra = isWide || isNoBall;

      // Free Hit enforcement: ONLY Run-Out is allowed on a free hit!
      if (activeFreeHit && actualBall === 'W' && !isRunOut) {
        continue;
      }

      const isWicket = (actualBall === 'W' && !activeFreeHit) || isRunOut;
      const outSlot: CreaseSlot = isRunOut ? (ev.outSlot ?? 'striker') : 'striker';

      // Runs calculation
      let batRuns = 0;
      let extraRuns = 0;

      if (isWide) {
        extraRuns = 1 + parseAdditionalRuns(actualBall);
      } else if (isNoBall) {
        extraRuns = 1;
        batRuns = parseAdditionalRuns(actualBall);
      } else if (isBye || isLegBye) {
        extraRuns = Math.max(1, parseAdditionalRuns(actualBall) || 1);
      } else if (isRunOut) {
        batRuns = typeof ev.runsCompleted === 'number' ? Math.max(0, ev.runsCompleted) : parseAdditionalRuns(actualBall);
      } else {
        const base = runsOfBall(rawCode);
        // Box Cricket free hit +1 bonus run on positive runs
        batRuns = box && (isFH || activeFreeHit) && base > 0 ? base + 1 : base;
      }

      const totalRunsThisBall = batRuns + extraRuns;
      const countsAsLegalBall = !isExtra && !(box && isFH);

      const prevLegalBalls = state.legalBalls ?? oversToBalls(state.overs);
      const nextLegalBalls = prevLegalBalls + (countsAsLegalBall ? 1 : 0);
      const nextOvers = ballsToOvers(nextLegalBalls);
      const overComplete = countsAsLegalBall && nextLegalBalls > 0 && nextLegalBalls % 6 === 0;

      // Update batting card & striker stats
      const battingCard = { ...(state.battingCard || {}) };
      const bowlingCard = { ...(state.bowlingCard || {}) };
      const extras = { ...(state.extras || { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 }) };
      if (isWide) extras.wides += extraRuns;
      if (isNoBall) extras.noBalls += extraRuns;
      if (isBye) extras.byes += extraRuns;
      if (isLegBye) extras.legByes += extraRuns;
      extras.total += extraRuns;

      const strikerBefore = state.batter1Name;
      const nonStrikerBefore = state.batter2Name;
      const bowlerBefore = state.bowlerName;

      const batterFacedBall = !isWide && !(box && isFH);
      let b1Runs = state.batter1Runs + batRuns;
      let b1Balls = state.batter1Balls + (batterFacedBall ? 1 : 0);
      let b1Fours = state.batter1Fours + (!isWide && !isBye && !isLegBye && (actualBall === '4' || actualBall === 'NB+4') ? 1 : 0);
      let b1Sixes = state.batter1Sixes + (!isWide && !isBye && !isLegBye && (actualBall === '6' || actualBall === 'NB+6') ? 1 : 0);

      if (strikerBefore) {
        const row = ensureBatterCard(battingCard, strikerBefore);
        row.runs = b1Runs;
        row.balls = b1Balls;
        row.fours = b1Fours;
        row.sixes = b1Sixes;
      }
      if (nonStrikerBefore) {
        ensureBatterCard(battingCard, nonStrikerBefore);
      }

      // Bowler stats (run-out does NOT credit bowler with a wicket; byes/leg-byes don't count against bowler runs)
      let bwLegalBalls = (state.bowlerLegalBalls ?? oversToBalls(state.bowlerOvers)) + (countsAsLegalBall ? 1 : 0);
      const bowlerRunsCharged = isBye || isLegBye ? 0 : totalRunsThisBall;
      const bowlerWicketCredit = isWicket && !isRunOut ? 1 : 0;
      let bwRuns = state.bowlerRuns + bowlerRunsCharged;
      let bwWickets = state.bowlerWickets + bowlerWicketCredit;

      if (bowlerBefore) {
        const bw = ensureBowlerCard(bowlingCard, bowlerBefore);
        bw.legalBalls = bwLegalBalls;
        bw.overs = ballsToOvers(bwLegalBalls);
        bw.runs = bwRuns;
        bw.wickets = bwWickets;
        if (isWide) bw.wides += 1;
        if (isNoBall) bw.noBalls += 1;
      }

      // Track current over summary
      curOverRuns += totalRunsThisBall;
      if (isWicket) curOverWickets += 1;
      curOverBalls.push(rawCode);
      recentBallRuns.push(totalRunsThisBall);
      if (recentBallRuns.length > 30) recentBallRuns.shift();

      if (overComplete && curOverRuns === 0 && bowlerBefore && bowlingCard[bowlerBefore]) {
        bowlingCard[bowlerBefore].maidens += 1;
      }

      const maxW = state.maxWickets ?? WICKET_CAP;
      const effectiveAllOutWickets = state.lastManBats ? maxW + 1 : maxW;
      const nextWickets = isWicket ? Math.min(effectiveAllOutWickets, state.wickets + 1) : state.wickets;

      const dismissedName = isWicket
        ? (outSlot === 'nonStriker' ? nonStrikerBefore : strikerBefore)
        : '';

      const nextDismissed = [...(state.dismissedBatters || [])];
      let nextLastWicket = state.lastWicket;

      if (isWicket && dismissedName) {
        if (!nextDismissed.includes(dismissedName)) nextDismissed.push(dismissedName);
        const outRow = ensureBatterCard(battingCard, dismissedName);
        outRow.out = true;
        outRow.dismissalText = isRunOut
          ? 'run out'
          : bowlerBefore
            ? `${ev.dismissalKind && ev.dismissalKind !== 'wicket' ? ev.dismissalKind : 'out'} b ${bowlerBefore}`
            : 'out';
        nextLastWicket = `${dismissedName} ${outRow.runs} (${outRow.balls}b)${isRunOut ? ' [RO]' : ''}`;
      }

      const nextRuns = state.runs + totalRunsThisBall;
      const nextCrr = computeCrr(nextRuns, nextLegalBalls);
      const nextRrr = computeRrr(state.target, nextRuns, state.totalOvers, nextLegalBalls);

      const overText = formatOversFromBalls(nextLegalBalls);
      const comm = generateBallCommentary({
        code: rawCode,
        batter: strikerBefore,
        bowler: bowlerBefore,
        runs: totalRunsThisBall,
        isWicket,
        isRunOut,
        dismissedName,
        overText,
      });

      const highlight: '4' | '6' | 'W' | 'NB' | 'WD' | undefined =
        isWicket ? 'W'
        : actualBall === '6' || actualBall === 'NB+6' ? '6'
        : actualBall === '4' || actualBall === 'NB+4' ? '4'
        : isNoBall ? 'NB'
        : isWide ? 'WD'
        : undefined;

      const nextState: MatchScore = {
        ...state,
        runs: nextRuns,
        wickets: nextWickets,
        legalBalls: nextLegalBalls,
        overs: nextOvers,
        lastBalls: [...state.lastBalls.slice(-5), rawCode],
        batter1Runs: b1Runs,
        batter1Balls: b1Balls,
        batter1Fours: b1Fours,
        batter1Sixes: b1Sixes,
        bowlerLegalBalls: bwLegalBalls,
        bowlerOvers: ballsToOvers(bwLegalBalls),
        bowlerRuns: bwRuns,
        bowlerWickets: bwWickets,
        partnership: isWicket ? 0 : state.partnership + totalRunsThisBall,
        partnershipBalls: isWicket ? 0 : state.partnershipBalls + (isWide ? 0 : 1),
        last5OversRuns: recentBallRuns.reduce((a, b) => a + b, 0),
        crr: nextCrr,
        rrr: nextRrr,
        lastWicket: nextLastWicket,
        dismissedBatters: nextDismissed,
        battingCard,
        bowlingCard,
        extras,
        freeHit: isNoBall ? true : (isWide ? activeFreeHit : false),
        overSummary: overComplete
          ? {
              overNumber: Math.floor(nextLegalBalls / 6),
              runs: curOverRuns,
              wickets: curOverWickets,
              bowler: bowlerBefore,
              balls: [...curOverBalls],
            }
          : null,
        lastBallEvent: {
          id: ev.id,
          code: rawCode,
          label: ballChipText(rawCode),
          runs: totalRunsThisBall,
          isWicket,
          isBoundary: actualBall === '4' || actualBall === '6' || actualBall === 'NB+4' || actualBall === 'NB+6',
          batter: strikerBefore,
          bowler: bowlerBefore,
          overText,
          highlight,
          commentaryEn: comm.en,
          commentaryHi: comm.hi,
        },
        seq: state.seq + 1,
      };

      // Clear dismissed batter slot BEFORE any strike rotation so we never confuse the dismissed batter with the survivor!
      let vacantSlot: CreaseSlot | null = null;
      if (isWicket) {
        vacantSlot = outSlot;
        if (outSlot === 'striker') {
          nextState.batter1Name = '';
          nextState.batter1Runs = 0;
          nextState.batter1Balls = 0;
          nextState.batter1Fours = 0;
          nextState.batter1Sixes = 0;
        } else {
          nextState.batter2Name = '';
          nextState.batter2Runs = 0;
          nextState.batter2Balls = 0;
          nextState.batter2Fours = 0;
          nextState.batter2Sixes = 0;
        }
      }

      // Mid-ball strike rotation (odd runs on normal ball, run-out runs completed, or odd extras like WD+1/B/Lb)
      const crossingRuns = isWide
        ? parseAdditionalRuns(actualBall)
        : isNoBall
          ? parseAdditionalRuns(actualBall)
          : isBye || isLegBye
            ? extraRuns
            : batRuns;

      const shouldSwapOnRuns = crossingRuns % 2 === 1 && !(!isRunOut && isWicket);
      if (shouldSwapOnRuns && !(nextState.lastManBats && !nextState.batter2Name)) {
        swapCreaseBatters(nextState);
        if (vacantSlot) vacantSlot = vacantSlot === 'striker' ? 'nonStriker' : 'striker';
      }

      // Check innings end BEFORE over-end rotation / next-batter / next-bowler prompts!
      const maxLegalBalls = Math.max(1, Math.round(nextState.totalOvers * 6));
      const chaseWon = nextState.inning === 2 && nextState.target !== null && nextState.runs >= nextState.target;
      const allOut = nextState.wickets >= effectiveAllOutWickets;
      const oversDone = nextLegalBalls >= maxLegalBalls;
      const isInningOver = chaseWon || allOut || oversDone;

      if (isInningOver) {
        if (nextState.inning === 1) {
          const summary: InningSummary = {
            inning: 1,
            battingSide: nextState.battingSide ?? 'home',
            battingTeam: nextState.battingTeam,
            bowlingTeam: nextState.bowlingTeam,
            runs: nextState.runs,
            wickets: nextState.wickets,
            legalBalls: nextLegalBalls,
            overs: nextOvers,
            crr: nextCrr,
            battingCard: structuredClone(battingCard),
            bowlingCard: structuredClone(bowlingCard),
            extras: structuredClone(extras),
          };
          const nextSide: BattingSide = nextState.battingSide === 'home' ? 'away' : 'home';
          state = {
            ...createInitialMatchScore({ ...cfg, battingSide: nextSide }),
            inning: 2,
            target: summary.runs + 1,
            firstInningSummary: summary,
            lastBallEvent: nextState.lastBallEvent,
            overSummary: nextState.overSummary,
            seq: nextState.seq,
          };
          curOverRuns = 0;
          curOverWickets = 0;
          curOverBalls = [];
          recentBallRuns = [];
        } else {
          nextState.matchOver = true;
          nextState.pendingBatterSlot = null;
          nextState.pendingBowler = false;
          nextState.resultText = computeMatchResultText(nextState);
          state = nextState;
        }
        continue;
      }

      // Over-end strike swap (ends flip for new over, tracking vacantSlot deterministically!)
      if (overComplete) {
        curOverRuns = 0;
        curOverWickets = 0;
        curOverBalls = [];

        const soloLastMan = !!nextState.lastManBats && nextState.wickets >= maxW - 1;
        if (!soloLastMan) {
          swapCreaseBatters(nextState);
          if (vacantSlot) vacantSlot = vacantSlot === 'striker' ? 'nonStriker' : 'striker';
        }
        nextState.pendingBowler = true;
      }

      // Last Man Standing check: if only 1 batter remains & lastManBats enabled, keep survivor on strike with no pending non-striker
      const soloLastManNow = !!nextState.lastManBats && nextState.wickets >= maxW - 1;
      if (soloLastManNow) {
        if (!nextState.batter1Name && nextState.batter2Name) {
          swapCreaseBatters(nextState);
        }
        vacantSlot = null;
      }

      nextState.pendingBatterSlot = vacantSlot;
      state = nextState;
    }
  }

  state.ballEvents = events;
  return { score: state, events };
}

export function undoLastScoringEvent(
  events: ScoringEvent[],
  initialConfig?: Partial<MatchRulesConfig>,
): { score: MatchScore; events: ScoringEvent[]; undoneEvent: ScoringEvent | null } {
  if (events.length === 0) {
    return { score: reduceScoringEvents([], initialConfig).score, events: [], undoneEvent: null };
  }
  const undoneEvent = events[events.length - 1];
  // Never pop match_init via ball undo
  if (undoneEvent.type === 'match_init') {
    return { score: reduceScoringEvents(events, initialConfig).score, events, undoneEvent: null };
  }
  const nextEvents = events.slice(0, -1);
  const { score } = reduceScoringEvents(nextEvents, initialConfig);
  return { score, events: nextEvents, undoneEvent };
}

/* ── Auto Player of the Match Calculation ── */

export interface PlayerImpact {
  name: string;
  team: string;
  runs: number;
  balls: number;
  wickets: number;
  runsConceded: number;
  oversBowled: string;
  points: number;
  summary: string;
}

export function computePlayerOfTheMatch(score: MatchScore | null): PlayerImpact | null {
  if (!score) return null;
  const stats = new Map<string, PlayerImpact>();

  const addBat = (team: string, card?: Record<string, BatterCardRow>) => {
    if (!card) return;
    for (const row of Object.values(card)) {
      if (!row.name) continue;
      const cur = stats.get(row.name) || {
        name: row.name, team, runs: 0, balls: 0, wickets: 0, runsConceded: 0, oversBowled: '0.0', points: 0, summary: '',
      };
      cur.runs += row.runs;
      cur.balls += row.balls;
      cur.points += row.runs + row.fours * 1 + row.sixes * 2 + (row.runs >= 30 ? 10 : 0) + (row.runs >= 50 ? 20 : 0);
      stats.set(row.name, cur);
    }
  };

  const addBowl = (team: string, card?: Record<string, BowlerCardRow>) => {
    if (!card) return;
    for (const row of Object.values(card)) {
      if (!row.name) continue;
      const cur = stats.get(row.name) || {
        name: row.name, team, runs: 0, balls: 0, wickets: 0, runsConceded: 0, oversBowled: '0.0', points: 0, summary: '',
      };
      cur.wickets += row.wickets;
      cur.runsConceded += row.runs;
      cur.oversBowled = formatOversFromBalls(row.legalBalls);
      const econ = row.legalBalls > 0 ? (row.runs * 6) / row.legalBalls : 10;
      const econBonus = row.legalBalls >= 6 && econ <= 6 ? 12 : row.legalBalls >= 6 && econ <= 8 ? 5 : 0;
      cur.points += row.wickets * 25 + row.maidens * 12 + econBonus;
      stats.set(row.name, cur);
    }
  };

  if (score.firstInningSummary) {
    addBat(score.firstInningSummary.battingTeam, score.firstInningSummary.battingCard);
    addBowl(score.firstInningSummary.bowlingTeam, score.firstInningSummary.bowlingCard);
  }
  addBat(score.battingTeam, score.battingCard);
  addBowl(score.bowlingTeam, score.bowlingCard);

  let best: PlayerImpact | null = null;
  for (const p of stats.values()) {
    const parts: string[] = [];
    if (p.balls > 0 || p.runs > 0) parts.push(`${p.runs} (${p.balls}b)`);
    if (p.oversBowled !== '0.0' || p.wickets > 0) parts.push(`${p.wickets}/${p.runsConceded} (${p.oversBowled})`);
    p.summary = parts.join(' & ') || `${p.points} pts`;
    if (!best || p.points > best.points) best = p;
  }
  return best && best.points > 0 ? best : null;
}

/* ── Backward-compatible single-ball wrapper (`applyBall`) ── */

export interface ApplyBallOpts {
  box: boolean;
  freeHit: boolean;
  runsCompleted?: number;
  outSlot?: CreaseSlot;
  dismissalKind?: 'bowled' | 'caught' | 'lbw' | 'stumped' | 'run_out' | 'hit_wicket' | 'wicket';
}

export interface BallOutcome {
  updated: MatchScore;
  wicketFell: boolean;
  dismissedName: string;
  overComplete: boolean;
  inningSwitched: boolean;
  matchOver: boolean;
  freeHitNext: boolean;
  highlight?: '4' | '6' | 'W' | 'NB' | 'WD';
}

export function applyBall(score: MatchScore, ball: string, opts: ApplyBallOpts): BallOutcome {
  const maxW = score.maxWickets ?? WICKET_CAP;
  const effectiveAllOut = score.lastManBats ? maxW + 1 : maxW;
  const curBalls = getLegalBalls(score);
  const maxBalls = Math.round(score.totalOvers * 6);
  const chaseAlreadyWon = score.inning === 2 && score.target !== null && score.runs >= score.target;
  if (score.matchOver || score.wickets >= effectiveAllOut || curBalls >= maxBalls || chaseAlreadyWon) {
    return {
      updated: score,
      wicketFell: false,
      dismissedName: '',
      overComplete: false,
      inningSwitched: false,
      matchOver: score.inning === 2,
      freeHitNext: false,
    };
  }

  // If score already has an event log, append directly & replay!
  if (Array.isArray(score.ballEvents) && score.ballEvents.length > 0) {
    const ev: ScoringEvent = {
      id: `b-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      type: 'ball',
      code: ball,
      runsCompleted: opts.runsCompleted,
      outSlot: opts.outSlot,
      dismissalKind: opts.dismissalKind,
    };
    const { score: next } = reduceScoringEvents([...score.ballEvents, ev], {
      teamHome: score.battingSide === 'away' ? score.bowlingTeam : score.battingTeam,
      teamAway: score.battingSide === 'away' ? score.battingTeam : score.bowlingTeam,
      battingSide: score.battingSide ?? 'home',
      totalOvers: score.totalOvers,
      matchType: opts.box ? 'Box Cricket' : score.matchType,
      maxWickets: maxW,
      lastManBats: !!score.lastManBats,
      tossInfo: score.tossInfo,
    });
    const inningSwitched = score.inning === 1 && next.inning === 2;
    const isWicket = !!next.lastBallEvent?.isWicket;
    const dismissedName = isWicket
      ? (opts.outSlot === 'nonStriker' ? score.batter2Name : score.batter1Name)
      : '';
    return {
      updated: next,
      wicketFell: isWicket,
      dismissedName,
      overComplete: !!next.overSummary,
      inningSwitched,
      matchOver: !!next.matchOver,
      freeHitNext: !!next.freeHit,
      highlight: next.lastBallEvent?.highlight,
    };
  }

  // Fallback for legacy stateless callers (reconstructs minimal synthetic event)
  const syntheticInit: ScoringEvent[] = [
    {
      id: 'init',
      type: 'match_init',
      teamHome: score.battingTeam || 'Home',
      teamAway: score.bowlingTeam || 'Away',
      battingSide: 'home',
      totalOvers: score.totalOvers,
      matchType: opts.box ? 'Box Cricket' : score.matchType,
      maxWickets: maxW,
      lastManBats: !!score.lastManBats,
      tossInfo: score.tossInfo,
    },
    {
      id: 'openers',
      type: 'set_openers',
      striker: score.batter1Name,
      nonStriker: score.batter2Name,
      bowler: score.bowlerName,
    },
  ];
  const baseReduced = reduceScoringEvents(syntheticInit).score;
  // Overlay current legacy state then run single ball transition
  const hydrated: MatchScore = {
    ...baseReduced,
    ...score,
    legalBalls: curBalls,
    freeHit: opts.freeHit,
    maxWickets: maxW,
  };

  // Run one-step pure transition using helper
  const isFH = isFreeHitBall(ball);
  const actualBall = releaseFreeHit(ball);
  const isWide = isWideBall(actualBall);
  const isNoBall = isNoBallBall(actualBall);
  const isBye = isByeBall(actualBall);
  const isLegBye = isLegByeBall(actualBall);
  const isRunOut = isRunOutBall(actualBall) || opts.dismissalKind === 'run_out';
  const isExtra = isWide || isNoBall;
  if (opts.freeHit && actualBall === 'W' && !isRunOut) {
    return {
      updated: hydrated,
      wicketFell: false,
      dismissedName: '',
      overComplete: false,
      inningSwitched: false,
      matchOver: false,
      freeHitNext: false,
    };
  }
  const isWicket = (actualBall === 'W' && !opts.freeHit) || isRunOut;
  const outSlot: CreaseSlot = isRunOut ? (opts.outSlot ?? 'striker') : 'striker';
  const batRuns = isWide ? 0 : isNoBall ? parseAdditionalRuns(actualBall) : isBye || isLegBye ? 0 : isRunOut ? (opts.runsCompleted ?? parseAdditionalRuns(actualBall)) : (opts.box && (isFH || opts.freeHit) && runsOfBall(ball) > 0 ? runsOfBall(ball) + 1 : runsOfBall(ball));
  const extraRuns = isWide ? 1 + parseAdditionalRuns(actualBall) : isNoBall ? 1 : isBye || isLegBye ? Math.max(1, parseAdditionalRuns(actualBall) || 1) : 0;
  const totalRuns = batRuns + extraRuns;
  const countsLegal = !isExtra && !(opts.box && isFH);
  const nextLegal = curBalls + (countsLegal ? 1 : 0);
  const overComplete = countsLegal && nextLegal % 6 === 0;
  const bwLegal = (score.bowlerLegalBalls ?? oversToBalls(score.bowlerOvers)) + (countsLegal ? 1 : 0);
  const nextRuns = score.runs + totalRuns;
  const nextWickets = isWicket ? Math.min(effectiveAllOut, score.wickets + 1) : score.wickets;
  const dismissedName = isWicket ? (outSlot === 'nonStriker' ? score.batter2Name : score.batter1Name) : '';
  const updated: MatchScore = {
    ...hydrated,
    runs: nextRuns,
    wickets: nextWickets,
    legalBalls: nextLegal,
    overs: ballsToOvers(nextLegal),
    lastBalls: [...score.lastBalls.slice(-5), ball],
    batter1Runs: score.batter1Runs + batRuns,
    batter1Balls: score.batter1Balls + (!isWide && !(opts.box && isFH) ? 1 : 0),
    batter1Fours: score.batter1Fours + (!isWide && !isBye && !isLegBye && (actualBall === '4' || actualBall === 'NB+4') ? 1 : 0),
    batter1Sixes: score.batter1Sixes + (!isWide && !isBye && !isLegBye && (actualBall === '6' || actualBall === 'NB+6') ? 1 : 0),
    bowlerLegalBalls: bwLegal,
    bowlerOvers: ballsToOvers(bwLegal),
    bowlerRuns: score.bowlerRuns + (isBye || isLegBye ? 0 : totalRuns),
    bowlerWickets: score.bowlerWickets + (isWicket && !isRunOut ? 1 : 0),
    partnership: isWicket ? 0 : score.partnership + totalRuns,
    partnershipBalls: isWicket ? 0 : score.partnershipBalls + (isWide ? 0 : 1),
    crr: computeCrr(nextRuns, nextLegal),
    rrr: computeRrr(score.target, nextRuns, score.totalOvers, nextLegal),
    lastWicket: isWicket && dismissedName ? `${dismissedName} ${outSlot === 'nonStriker' ? score.batter2Runs : score.batter1Runs} (${outSlot === 'nonStriker' ? score.batter2Balls : score.batter1Balls}b)` : score.lastWicket,
    freeHit: isNoBall ? true : (isWide ? opts.freeHit : false),
    seq: (score.seq ?? 0) + 1,
  };

  let vacantSlot: CreaseSlot | null = null;
  if (isWicket) {
    vacantSlot = outSlot;
    if (outSlot === 'striker') {
      updated.batter1Name = ''; updated.batter1Runs = 0; updated.batter1Balls = 0; updated.batter1Fours = 0; updated.batter1Sixes = 0;
    } else {
      updated.batter2Name = ''; updated.batter2Runs = 0; updated.batter2Balls = 0; updated.batter2Fours = 0; updated.batter2Sixes = 0;
    }
  }
  const crossing = isWide ? parseAdditionalRuns(actualBall) : isNoBall ? parseAdditionalRuns(actualBall) : isBye || isLegBye ? extraRuns : batRuns;
  if (crossing % 2 === 1 && !(!isRunOut && isWicket)) {
    swapCreaseBatters(updated);
    if (vacantSlot) vacantSlot = vacantSlot === 'striker' ? 'nonStriker' : 'striker';
  }
  const chaseWon = score.inning === 2 && updated.target !== null && updated.runs >= updated.target;
  const isInningOver = updated.wickets >= effectiveAllOut || nextLegal >= maxBalls || chaseWon;
  const inningSwitched = isInningOver && score.inning === 1;
  const matchOver = isInningOver && score.inning === 2;
  if (inningSwitched) {
    const t = updated.runs + 1;
    updated.inning = 2;
    updated.battingTeam = score.bowlingTeam;
    updated.bowlingTeam = score.battingTeam;
    updated.battingSide = score.battingSide === 'home' ? 'away' : 'home';
    updated.runs = 0; updated.wickets = 0; updated.overs = 0; updated.legalBalls = 0; updated.lastBalls = [];
    updated.target = t; updated.batter1Name = ''; updated.batter2Name = ''; updated.bowlerName = '';
    updated.pendingBatterSlot = null; updated.pendingBowler = false;
  } else if (matchOver) {
    updated.matchOver = true;
    updated.pendingBatterSlot = null;
    updated.pendingBowler = false;
    updated.resultText = computeMatchResultText(updated);
  } else {
    if (overComplete) {
      swapCreaseBatters(updated);
      if (vacantSlot) vacantSlot = vacantSlot === 'striker' ? 'nonStriker' : 'striker';
      updated.pendingBowler = true;
    }
    updated.pendingBatterSlot = vacantSlot;
  }
  const highlight: '4' | '6' | 'W' | 'NB' | 'WD' | undefined =
    isWicket ? 'W' : actualBall === '6' || actualBall === 'NB+6' ? '6' : actualBall === '4' || actualBall === 'NB+4' ? '4' : isNoBall ? 'NB' : isWide ? 'WD' : undefined;
  return { updated, wicketFell: isWicket, dismissedName, overComplete, inningSwitched, matchOver, freeHitNext: !!updated.freeHit, highlight };
}
