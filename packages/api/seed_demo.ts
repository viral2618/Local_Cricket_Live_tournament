import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Load env from cwd, root .env, or packages/api/.env without failing if absent
const envCandidates = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), 'packages/api/.env'),
  path.resolve(__dirname, '.env'),
  path.resolve(__dirname, '../../.env'),
];
for (const envPath of envCandidates) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, override: false });
  }
}

// Deterministic IDs so re-seeding is idempotent and --clean removes ONLY demo records
export const DEMO_MATCH_LIVE_ID = 'd0000000-0000-4000-8000-000000000001';
export const DEMO_MATCH_DONE_ID = 'd0000000-0000-4000-8000-000000000002';
export const DEMO_MATCH_IDS = [DEMO_MATCH_LIVE_ID, DEMO_MATCH_DONE_ID];

export const DEMO_TOURNAMENT_ID = 'd0000000-0000-4000-8000-000000000010';
export const DEMO_TEAM_IDS = [
  'd0000000-0000-4000-8000-000000000021',
  'd0000000-0000-4000-8000-000000000022',
  'd0000000-0000-4000-8000-000000000023',
  'd0000000-0000-4000-8000-000000000024',
];
export const DEMO_TURF_IDS = [
  'd0000000-0000-4000-8000-000000000101',
  'd0000000-0000-4000-8000-000000000102',
];

function demoUuid(groupHex: string, seq: number): string {
  const tail = seq.toString(16).padStart(12, '0');
  return `d0000000-0000-4000-${groupHex.padStart(4, '0')}-${tail}`;
}

const DEMO_HLS_MAIN = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
const DEMO_HLS_ALT = 'https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_16x9/bipbop_16x9_variant.m3u8';
const DEMO_YT_VOD_ID = 'aqz-KE-bpKQ';

interface BatterCardRow {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  retired?: boolean;
  dismissalText?: string;
}

interface BowlerCardRow {
  name: string;
  legalBalls: number;
  runs: number;
  wickets: number;
}

interface BallEventSpec {
  code: '0' | '1' | '2' | '3' | '4' | '6' | 'W' | 'WD' | 'NB' | 'NB+4' | 'RO' | 'RO+1';
  dismissalKind?: 'caught' | 'bowled' | 'lbw' | 'stumped' | 'run_out';
  fielder?: string;
  outNonStriker?: boolean;
  highlightLabel?: string;
  pinned?: boolean;
}

interface OverScript {
  bowler: string;
  balls: BallEventSpec[];
}

interface BuiltInnings {
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  overs: number;
  legalBalls: number;
  crr: number;
  extras: number;
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penalty: number;
  striker: BatterCardRow;
  nonStriker: BatterCardRow;
  currentBowler: BowlerCardRow;
  lastBalls: string[];
  partnership: number;
  partnershipBalls: number;
  lastWicket: string;
  dismissedBatters: string[];
  battingCard: Record<string, BatterCardRow>;
  bowlingCard: Record<string, BowlerCardRow>;
  ballHistory: Array<{
    inning: number;
    over_label: number;
    ball: string;
    bowler_name: string;
    batter1_name: string;
    batter1_runs: number;
    batter2_name: string;
    batter2_runs: number;
    client_event_id: string;
    created_at: string;
  }>;
  highlights: Array<{
    type: '4' | '6' | 'W';
    label: string;
    yt_video_id: string;
    yt_seconds: number;
    batter: string;
    pinned: boolean;
    created_at: string;
  }>;
}

function ballsToOvers(balls: number): number {
  return parseFloat((Math.floor(balls / 6) + (balls % 6) / 10).toFixed(1));
}

function simulateInnings(opts: {
  matchTag: string;
  inningNumber: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  squad: string[];
  overs: OverScript[];
  startedAtMs: number;
  videoOffsetSec: number;
}): BuiltInnings {
  const { matchTag, inningNumber, battingTeam, bowlingTeam, squad, overs, startedAtMs, videoOffsetSec } = opts;

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let wides = 0;
  let noBalls = 0;
  let partnership = 0;
  let partnershipBalls = 0;
  let lastWicket = '';
  const dismissedBatters: string[] = [];
  const lastBalls: string[] = [];

  const battingCard: Record<string, BatterCardRow> = {};
  const bowlingCard: Record<string, BowlerCardRow> = {};

  const initBatter = (name: string): BatterCardRow => {
    if (!battingCard[name]) {
      battingCard[name] = { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
    }
    return battingCard[name];
  };

  let nextBatterIdx = 2;
  let strikerName = squad[0];
  let nonStrikerName = squad[1];
  initBatter(strikerName);
  initBatter(nonStrikerName);

  const ballHistory: BuiltInnings['ballHistory'] = [];
  const highlights: BuiltInnings['highlights'] = [];

  let ballOrder = 0;
  let overIdx = 0;
  let activeBowlerName = overs[0]?.bowler || '';

  for (const over of overs) {
    overIdx += 1;
    const bowlerName = over.bowler;
    activeBowlerName = bowlerName;
    if (!bowlingCard[bowlerName]) {
      bowlingCard[bowlerName] = { name: bowlerName, legalBalls: 0, runs: 0, wickets: 0 };
    }
    const bowler = bowlingCard[bowlerName];

    for (const ev of over.balls) {
      ballOrder += 1;
      const sRow = initBatter(strikerName);
      const nRow = initBatter(nonStrikerName);

      const code = ev.code;
      const isWide = code === 'WD';
      const isNoBall = code === 'NB' || code === 'NB+4';
      const isRunOut = code === 'RO' || code === 'RO+1';
      const isWicket = code === 'W' || isRunOut;
      const countsLegal = !isWide && !isNoBall;

      let batRuns = 0;
      let extraRuns = 0;
      if (code === '1' || code === 'RO+1') batRuns = 1;
      else if (code === '2') batRuns = 2;
      else if (code === '3') batRuns = 3;
      else if (code === '4') batRuns = 4;
      else if (code === '6') batRuns = 6;
      else if (code === 'WD' || code === 'NB') extraRuns = 1;
      else if (code === 'NB+4') {
        extraRuns = 1;
        batRuns = 4;
      }

      if (isWide) wides += extraRuns;
      if (isNoBall) noBalls += extraRuns;

      const totalBallRuns = batRuns + extraRuns;
      runs += totalBallRuns;
      bowler.runs += totalBallRuns;

      if (countsLegal) {
        legalBalls += 1;
        bowler.legalBalls += 1;
      }

      if (!isWide) {
        sRow.balls += 1;
      }
      if (batRuns > 0) {
        sRow.runs += batRuns;
        if (batRuns === 4) sRow.fours += 1;
        if (batRuns === 6) sRow.sixes += 1;
      }

      const createdIso = new Date(startedAtMs + ballOrder * 24_000).toISOString();
      const clipSec = Math.min(560, videoOffsetSec + ballOrder * 9);

      if (batRuns === 4 || batRuns === 6 || isWicket) {
        const hType: '4' | '6' | 'W' = isWicket ? 'W' : batRuns === 6 ? '6' : '4';
        const overDisplay = `${overIdx - 1}.${countsLegal ? ((legalBalls - 1) % 6) + 1 : legalBalls % 6}`;
        const defaultLabel =
          hType === '6'
            ? `${strikerName} launches a HUGE SIX (${overDisplay} ov)`
            : hType === '4'
              ? `${strikerName} crunches a boundary FOUR (${overDisplay} ov)`
              : `WICKET! ${ev.outNonStriker ? nonStrikerName : strikerName} departs (${overDisplay} ov)`;
        highlights.push({
          type: hType,
          label: ev.highlightLabel || defaultLabel,
          yt_video_id: DEMO_YT_VOD_ID,
          yt_seconds: clipSec,
          batter: ev.outNonStriker ? nonStrikerName : strikerName,
          pinned: Boolean(ev.pinned),
          created_at: createdIso,
        });
      }

      if (isWicket) {
        wickets += 1;
        const kind = ev.dismissalKind || (isRunOut ? 'run_out' : 'caught');
        if (kind !== 'run_out') bowler.wickets += 1;

        const outRow = ev.outNonStriker ? nRow : sRow;
        outRow.out = true;
        outRow.dismissalText =
          kind === 'bowled'
            ? `b ${bowlerName}`
            : kind === 'lbw'
              ? `lbw b ${bowlerName}`
              : kind === 'stumped'
                ? `st ${ev.fielder || 'wk'} b ${bowlerName}`
                : kind === 'run_out'
                  ? `run out (${ev.fielder || 'field'})`
                  : ev.fielder
                    ? `c ${ev.fielder} b ${bowlerName}`
                    : `c & b ${bowlerName}`;

        lastWicket = `${outRow.name} ${outRow.runs}(${outRow.balls}) ${outRow.dismissalText}`;
        dismissedBatters.push(outRow.name);
        partnership = 0;
        partnershipBalls = 0;

        if (nextBatterIdx < squad.length) {
          const incoming = squad[nextBatterIdx++];
          initBatter(incoming);
          if (ev.outNonStriker) nonStrikerName = incoming;
          else strikerName = incoming;
        }
      } else {
        partnership += totalBallRuns;
        if (!isWide) partnershipBalls += 1;
      }

      lastBalls.push(code);

      const postStriker = battingCard[strikerName];
      const postNonStriker = battingCard[nonStrikerName];
      ballHistory.push({
        inning: inningNumber,
        over_label: overIdx,
        ball: code,
        bowler_name: bowlerName,
        batter1_name: postStriker?.name || strikerName,
        batter1_runs: postStriker?.runs ?? 0,
        batter2_name: postNonStriker?.name || nonStrikerName,
        batter2_runs: postNonStriker?.runs ?? 0,
        client_event_id: `demo_${matchTag}_i${inningNumber}_b${ballOrder}`,
        created_at: createdIso,
      });

      if (!isWicket && batRuns % 2 === 1) {
        [strikerName, nonStrikerName] = [nonStrikerName, strikerName];
      }
    }

    const overLegalCount = over.balls.filter((b) => b.code !== 'WD' && b.code !== 'NB' && b.code !== 'NB+4').length;
    if (overLegalCount === 6) {
      [strikerName, nonStrikerName] = [nonStrikerName, strikerName];
    }
  }

  const oversDecimal = ballsToOvers(legalBalls);
  const crr = legalBalls > 0 ? parseFloat(((runs * 6) / legalBalls).toFixed(2)) : 0;

  return {
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    overs: oversDecimal,
    legalBalls,
    crr,
    extras: wides + noBalls,
    wides,
    noBalls,
    byes: 0,
    legByes: 0,
    penalty: 0,
    striker: { ...battingCard[strikerName] },
    nonStriker: { ...battingCard[nonStrikerName] },
    currentBowler: { ...bowlingCard[activeBowlerName] },
    lastBalls: lastBalls.slice(-6),
    partnership,
    partnershipBalls,
    lastWicket,
    dismissedBatters,
    battingCard,
    bowlingCard,
    ballHistory,
    highlights,
  };
}

function toLiveScoreJson(opts: {
  inning1: BuiltInnings;
  inning2: BuiltInnings;
  totalOvers: number;
  maxWickets: number;
  matchType: string;
  tossInfo: string;
  teamHome: string;
  teamAway: string;
  matchOver: boolean;
}) {
  const { inning1, inning2, totalOvers, maxWickets, matchType, tossInfo, teamHome, teamAway, matchOver } = opts;
  const target = inning1.runs + 1;
  const totalBalls = totalOvers * 6;
  const ballsRemaining = Math.max(0, totalBalls - inning2.legalBalls);
  const runsNeeded = Math.max(0, target - inning2.runs);
  const rrr = !matchOver && ballsRemaining > 0
    ? parseFloat(((runsNeeded / ballsRemaining) * 6).toFixed(2))
    : 0;

  let resultText: string | undefined;
  let winner: string | undefined;
  if (matchOver) {
    if (inning2.runs >= target) {
      const wLeft = Math.max(1, maxWickets - inning2.wickets);
      winner = inning2.battingTeam;
      resultText = `${inning2.battingTeam} won by ${wLeft} wicket${wLeft === 1 ? '' : 's'}`;
    } else if (inning2.runs === inning1.runs) {
      resultText = 'Match tied';
    } else {
      const margin = inning1.runs - inning2.runs;
      winner = inning1.battingTeam;
      resultText = `${inning1.battingTeam} won by ${margin} run${margin === 1 ? '' : 's'}`;
    }
  }

  let last5OversRuns = 0;
  for (const b of inning2.ballHistory.slice(-30)) {
    if (b.ball === '1' || b.ball === 'RO+1') last5OversRuns += 1;
    else if (b.ball === '2') last5OversRuns += 2;
    else if (b.ball === '3') last5OversRuns += 3;
    else if (b.ball === '4') last5OversRuns += 4;
    else if (b.ball === '6') last5OversRuns += 6;
    else if (b.ball === 'WD' || b.ball === 'NB') last5OversRuns += 1;
    else if (b.ball === 'NB+4') last5OversRuns += 5;
  }

  return {
    battingTeam: inning2.battingTeam,
    bowlingTeam: inning2.bowlingTeam,
    runs: inning2.runs,
    wickets: inning2.wickets,
    overs: inning2.overs,
    legalBalls: inning2.legalBalls,
    totalOvers,
    matchType,
    inning: 2,
    target,
    batter1Name: inning2.striker.name,
    batter1Runs: inning2.striker.runs,
    batter1Balls: inning2.striker.balls,
    batter1Fours: inning2.striker.fours,
    batter1Sixes: inning2.striker.sixes,
    batter2Name: inning2.nonStriker.name,
    batter2Runs: inning2.nonStriker.runs,
    batter2Balls: inning2.nonStriker.balls,
    batter2Fours: inning2.nonStriker.fours,
    batter2Sixes: inning2.nonStriker.sixes,
    bowlerName: inning2.currentBowler.name,
    bowlerOvers: ballsToOvers(inning2.currentBowler.legalBalls),
    bowlerRuns: inning2.currentBowler.runs,
    bowlerWickets: inning2.currentBowler.wickets,
    lastBalls: inning2.lastBalls,
    crr: inning2.crr,
    rrr,
    partnership: inning2.partnership,
    partnershipBalls: inning2.partnershipBalls,
    last5OversRuns,
    lastWicket: inning2.lastWicket,
    tossInfo,
    seq: inning1.ballHistory.length + inning2.ballHistory.length,
    freeHit: false,
    matchOver,
    isInningOver: matchOver,
    ...(resultText ? { resultText, result: resultText } : {}),
    ...(winner ? { winner } : {}),
    extras: inning2.extras,
    wides: inning2.wides,
    noBalls: inning2.noBalls,
    byes: 0,
    legByes: 0,
    penalty: 0,
    maxWickets,
    lastManBats: false,
    freeHitEnabled: true,
    battingSide: 'away' as const,
    dismissedBatters: inning2.dismissedBatters,
    retiredHurtBatters: [],
    battingCard: inning2.battingCard,
    bowlingCard: inning2.bowlingCard,
    firstInningSummary: {
      battingTeam: inning1.battingTeam,
      bowlingTeam: inning1.bowlingTeam,
      runs: inning1.runs,
      wickets: inning1.wickets,
      overs: inning1.overs,
      battingCard: inning1.battingCard,
      bowlingCard: inning1.bowlingCard,
    },
    teamHome,
    teamAway,
  };
}

function buildDemoPayload() {
  const nowMs = Date.now();
  const liveMatchStartMs = nowMs - 40 * 60 * 1000;
  const doneMatchStartMs = nowMs - 24 * 60 * 60 * 1000;

  // MATCH 1 (LIVE): Andheri Knights vs Bandra Strikers — 8-over Night Turf Cup
  const m1HomeSquad = [
    'Rohan Sawant',
    'Aarav Patil',
    'Siddharth Nair',
    'Omkar Kadam',
    'Vikram Shetty',
    'Tejas More',
    'Nikhil Jadhav',
    'Harshvardhan Rao',
  ];
  const m1AwaySquad = [
    "Kabir D'Souza",
    'Zaid Merchant',
    'Pranav Kulkarni',
    'Yash Gaikwad',
    'Devansh Shah',
    'Ritik Sharma',
    'Sanket Pawar',
    'Faizan Shaikh',
  ];

  const m1Inn1 = simulateInnings({
    matchTag: 'm1',
    inningNumber: 1,
    battingTeam: 'Andheri Knights',
    bowlingTeam: 'Bandra Strikers',
    squad: m1HomeSquad,
    startedAtMs: liveMatchStartMs,
    videoOffsetSec: 20,
    overs: [
      {
        bowler: 'Pranav Kulkarni',
        balls: [
          { code: '1' },
          { code: '4', highlightLabel: 'Aarav Patil whips it past square leg for FOUR!' },
          { code: '0' },
          { code: '2' },
          { code: 'WD' },
          { code: '1' },
          { code: '4', highlightLabel: 'Rohan Sawant punches through covers for 4' },
        ],
      },
      {
        bowler: 'Yash Gaikwad',
        balls: [
          { code: '6', highlightLabel: 'Aarav Patil deposits Yash over long-on for SIX!' },
          { code: '1' },
          { code: '0' },
          { code: 'W', dismissalKind: 'caught', fielder: "Kabir D'Souza", highlightLabel: 'BIG WICKET! Rohan Sawant caught at deep mid-wicket' },
          { code: '1' },
          { code: '2' },
        ],
      },
      {
        bowler: 'Faizan Shaikh',
        balls: [
          { code: '1' },
          { code: '4' },
          { code: '1' },
          { code: 'W', dismissalKind: 'bowled', highlightLabel: 'CLEAN BOWLED! Aarav Patil misses a sharp yorker' },
          { code: '0' },
          { code: '1' },
        ],
      },
      {
        bowler: 'Pranav Kulkarni',
        balls: [
          { code: '6', highlightLabel: 'Siddharth Nair clears the roof net — MAXIMUM!' },
          { code: '1' },
          { code: 'NB' },
          { code: '4' },
          { code: '1' },
          { code: '0' },
          { code: '2' },
        ],
      },
      {
        bowler: 'Ritik Sharma',
        balls: [
          { code: '1' },
          { code: 'W', dismissalKind: 'caught', fielder: 'Zaid Merchant' },
          { code: '1' },
          { code: '4' },
          { code: '2' },
          { code: '1' },
        ],
      },
      {
        bowler: 'Yash Gaikwad',
        balls: [
          { code: '2' },
          { code: '6', highlightLabel: 'Siddharth Nair lofts clean over extra cover!' },
          { code: '1' },
          { code: '1' },
          { code: '0' },
          { code: '4' },
        ],
      },
      {
        bowler: 'Faizan Shaikh',
        balls: [
          { code: '1' },
          { code: 'RO+1', dismissalKind: 'run_out', fielder: 'Sanket Pawar', outNonStriker: true },
          { code: '2' },
          { code: 'WD' },
          { code: '1' },
          { code: '1' },
          { code: '4' },
        ],
      },
      {
        bowler: 'Ritik Sharma',
        balls: [
          { code: '6', highlightLabel: 'Siddharth Nair finishes the 1st innings with a towering SIX!' },
          { code: '1' },
          { code: '2' },
          { code: '1' },
          { code: '0' },
          { code: '1' },
        ],
      },
    ],
  });

  const m1Inn2 = simulateInnings({
    matchTag: 'm1',
    inningNumber: 2,
    battingTeam: 'Bandra Strikers',
    bowlingTeam: 'Andheri Knights',
    squad: m1AwaySquad,
    startedAtMs: liveMatchStartMs + 19 * 60 * 1000,
    videoOffsetSec: 210,
    overs: [
      {
        bowler: 'Nikhil Jadhav',
        balls: [
          { code: '4', highlightLabel: "Kabir D'Souza opens with a crisp straight drive!" },
          { code: '1' },
          { code: '0' },
          { code: '4' },
          { code: '1' },
          { code: '2' },
        ],
      },
      {
        bowler: 'Harshvardhan Rao',
        balls: [
          { code: '6', highlightLabel: 'Zaid Merchant smokes it over deep square leg!' },
          { code: '1' },
          { code: 'WD' },
          { code: 'W', dismissalKind: 'bowled', highlightLabel: 'Harshvardhan strikes! Zaid Merchant castled!' },
          { code: '1' },
          { code: '0' },
          { code: '4' },
        ],
      },
      {
        bowler: 'Tejas More',
        balls: [
          { code: '1' },
          { code: '2' },
          { code: '6', highlightLabel: "Kabir D'Souza sends it into the Andheri floodlights!" },
          { code: '1' },
          { code: '0' },
          { code: '1' },
        ],
      },
      {
        bowler: 'Nikhil Jadhav',
        balls: [
          { code: '4' },
          { code: 'W', dismissalKind: 'caught', fielder: 'Omkar Kadam' },
          { code: '1' },
          { code: 'NB' },
          { code: '4' },
          { code: '0' },
          { code: '2' },
        ],
      },
      {
        bowler: 'Vikram Shetty',
        balls: [
          { code: '1' },
          { code: '1' },
          { code: '6', highlightLabel: 'Devansh Shah slog-sweeps into the back net!' },
          { code: '0' },
          { code: '2' },
          { code: 'W', dismissalKind: 'caught', fielder: 'Rohan Sawant' },
        ],
      },
      {
        bowler: 'Tejas More',
        balls: [
          { code: '1' },
          { code: '4' },
          { code: '1' },
          { code: '2' },
          { code: '1' },
          { code: '0' },
        ],
      },
      {
        bowler: 'Harshvardhan Rao',
        balls: [
          { code: '1' },
          { code: '4', highlightLabel: 'Devansh Shah finds the gap behind point!' },
          { code: '0' },
          { code: '6', highlightLabel: "Kabir D'Souza LAUNCHES IT! Chase down to the wire!" },
        ],
      },
    ],
  });

  const liveMatchScore = toLiveScoreJson({
    inning1: m1Inn1,
    inning2: m1Inn2,
    totalOvers: 8,
    maxWickets: 7,
    matchType: 'Box Cricket',
    tossInfo: 'Andheri Knights won the toss and elected to bat',
    teamHome: 'Andheri Knights',
    teamAway: 'Bandra Strikers',
    matchOver: false,
  });

  // MATCH 2 (COMPLETED): Thane Titans vs Powai Panthers — Floodlight Final
  const m2HomeSquad = [
    'Sagar Joshi',
    'Mayank Tiwari',
    'Chinmay Rane',
    'Varun Chavan',
    'Kunal Bhatt',
    'Aniket Kulkarni',
    'Shubham Salvi',
    'Yuvraj Mane',
  ];
  const m2AwaySquad = [
    'Raghav Verma',
    'Arjun Malhotra',
    'Mihir Deshpande',
    'Tushar Gawde',
    'Nitesh Solanki',
    'Aditya Kamble',
    'Parth Naik',
    'Rohan Gupta',
  ];

  const m2Inn1 = simulateInnings({
    matchTag: 'm2',
    inningNumber: 1,
    battingTeam: 'Thane Titans',
    bowlingTeam: 'Powai Panthers',
    squad: m2HomeSquad,
    startedAtMs: doneMatchStartMs,
    videoOffsetSec: 25,
    overs: [
      {
        bowler: 'Aditya Kamble',
        balls: [
          { code: '4', highlightLabel: 'Sagar Joshi cracks the opening ball to the fence!', pinned: true },
          { code: '1' },
          { code: '0' },
          { code: '6', highlightLabel: 'Mayank Tiwari tonks a flat six over mid-wicket!', pinned: true },
          { code: '1' },
          { code: '2' },
        ],
      },
      {
        bowler: 'Parth Naik',
        balls: [
          { code: '1' },
          { code: '4' },
          { code: 'W', dismissalKind: 'bowled', highlightLabel: 'Parth Naik uproots middle stump! Sagar Joshi gone!', pinned: true },
          { code: '1' },
          { code: '2' },
          { code: '0' },
        ],
      },
      {
        bowler: 'Rohan Gupta',
        balls: [
          { code: '6', highlightLabel: 'Chinmay Rane goes huge over long-off!' },
          { code: '1' },
          { code: '4' },
          { code: '1' },
          { code: 'WD' },
          { code: '0' },
          { code: '2' },
        ],
      },
      {
        bowler: 'Tushar Gawde',
        balls: [
          { code: '1' },
          { code: '6' },
          { code: 'W', dismissalKind: 'caught', fielder: 'Raghav Verma' },
          { code: '1' },
          { code: '4' },
          { code: '1' },
        ],
      },
      {
        bowler: 'Aditya Kamble',
        balls: [
          { code: '2' },
          { code: '1' },
          { code: 'W', dismissalKind: 'caught', fielder: 'Arjun Malhotra' },
          { code: '4' },
          { code: '0' },
          { code: '1' },
        ],
      },
      {
        bowler: 'Parth Naik',
        balls: [
          { code: '6', highlightLabel: 'Varun Chavan clears the Hiranandani floodlight net!' },
          { code: '1' },
          { code: 'NB' },
          { code: '4' },
          { code: '2' },
          { code: 'W', dismissalKind: 'stumped', fielder: 'Nitesh Solanki' },
          { code: '1' },
        ],
      },
      {
        bowler: 'Rohan Gupta',
        balls: [
          { code: '1' },
          { code: '4' },
          { code: '6' },
          { code: '1' },
          { code: '0' },
          { code: '2' },
        ],
      },
      {
        bowler: 'Tushar Gawde',
        balls: [
          { code: '4' },
          { code: '6', highlightLabel: 'Aniket Kulkarni finishes the innings in style!' },
          { code: 'W', dismissalKind: 'caught', fielder: 'Mihir Deshpande' },
          { code: '1' },
          { code: '2' },
          { code: '1' },
        ],
      },
    ],
  });

  const m2Inn2 = simulateInnings({
    matchTag: 'm2',
    inningNumber: 2,
    battingTeam: 'Powai Panthers',
    bowlingTeam: 'Thane Titans',
    squad: m2AwaySquad,
    startedAtMs: doneMatchStartMs + 22 * 60 * 1000,
    videoOffsetSec: 270,
    overs: [
      {
        bowler: 'Shubham Salvi',
        balls: [
          { code: '1' },
          { code: '4' },
          { code: '0' },
          { code: '6', highlightLabel: 'Raghav Verma launches Salvi over cow corner!' },
          { code: '1' },
          { code: '2' },
        ],
      },
      {
        bowler: 'Yuvraj Mane',
        balls: [
          { code: '4' },
          { code: '1' },
          { code: 'W', dismissalKind: 'caught', fielder: 'Sagar Joshi', highlightLabel: 'Yuvraj Mane gets the big breakthrough!' },
          { code: '2' },
          { code: '1' },
          { code: '4' },
        ],
      },
      {
        bowler: 'Aniket Kulkarni',
        balls: [
          { code: '1' },
          { code: '6' },
          { code: '1' },
          { code: '4' },
          { code: '0' },
          { code: '2' },
        ],
      },
      {
        bowler: 'Shubham Salvi',
        balls: [
          { code: 'WD' },
          { code: 'W', dismissalKind: 'bowled' },
          { code: '1' },
          { code: '4' },
          { code: '2' },
          { code: '1' },
          { code: '1' },
        ],
      },
      {
        bowler: 'Kunal Bhatt',
        balls: [
          { code: '6', highlightLabel: 'Mihir Deshpande hits a monstrous SIX!', pinned: true },
          { code: '1' },
          { code: '2' },
          { code: '0' },
          { code: 'W', dismissalKind: 'caught', fielder: 'Chinmay Rane' },
          { code: '1' },
        ],
      },
      {
        bowler: 'Yuvraj Mane',
        balls: [
          { code: '4' },
          { code: '2' },
          { code: '1' },
          { code: 'W', dismissalKind: 'caught', fielder: 'Varun Chavan' },
          { code: '1' },
          { code: '4' },
        ],
      },
      {
        bowler: 'Kunal Bhatt',
        balls: [
          { code: '2' },
          { code: '6' },
          { code: '1' },
          { code: '1' },
          { code: 'NB' },
          { code: '2' },
          { code: '0' },
        ],
      },
      {
        bowler: 'Yuvraj Mane',
        balls: [
          { code: '4' },
          { code: '1' },
          { code: '2' },
          { code: 'W', dismissalKind: 'run_out', fielder: 'Mayank Tiwari', highlightLabel: 'THRILLER! Direct hit run-out in the final over!' },
          { code: '1' },
          { code: '2' },
        ],
      },
    ],
  });

  const doneMatchScore = toLiveScoreJson({
    inning1: m2Inn1,
    inning2: m2Inn2,
    totalOvers: 8,
    maxWickets: 7,
    matchType: 'Box Cricket',
    tossInfo: 'Thane Titans won the toss and elected to bat',
    teamHome: 'Thane Titans',
    teamAway: 'Powai Panthers',
    matchOver: true,
  });

  const m1HighlightsRaw = [...m1Inn1.highlights, ...m1Inn2.highlights].slice(-12);
  const m2HighlightsRaw = [...m2Inn1.highlights, ...m2Inn2.highlights].slice(-12);

  const buildHighlightsRows = (
    matchId: string,
    items: BuiltInnings['highlights'],
    groupHex: string,
  ) =>
    items.map((h, i) => ({
      id: demoUuid(groupHex, i + 1),
      match_id: matchId,
      type: h.type,
      label: h.label,
      yt_video_id: h.yt_video_id,
      yt_seconds: h.yt_seconds,
      batter: h.batter,
      pinned: h.pinned,
      created_at: h.created_at,
    }));

  const m1Highlights = buildHighlightsRows(DEMO_MATCH_LIVE_ID, m1HighlightsRaw, '4101');
  const m2Highlights = buildHighlightsRows(DEMO_MATCH_DONE_ID, m2HighlightsRaw, '4102');

  const m2ReelClips = m2Highlights
    .filter((h) => h.pinned || h.type === '6' || h.type === 'W')
    .slice(0, 6)
    .map((h) => ({
      id: h.id,
      ytVideoId: h.yt_video_id,
      ytSeconds: h.yt_seconds,
      startSec: Math.max(0, h.yt_seconds - 5),
      endSec: h.yt_seconds + 5,
      durationSec: 10,
      type: h.type,
      label: h.label,
      batter: h.batter,
      created_at: h.created_at,
    }));

  const matches = [
    {
      id: DEMO_MATCH_LIVE_ID,
      title: 'Andheri Knights vs Bandra Strikers - Night Turf Cup',
      venue: 'Trickshot Turf Arena, Andheri West, Mumbai',
      status: 'live',
      match_date: new Date(liveMatchStartMs).toISOString(),
      streaming_enabled: true,
      total_overs: 8,
      match_type: 'Box Cricket',
      max_wickets: 7,
      last_man_bats: false,
      home_squad: m1HomeSquad,
      away_squad: m1AwaySquad,
      tournament_id: DEMO_TOURNAMENT_ID,
      live_score: liveMatchScore,
      reel_clips: [],
    },
    {
      id: DEMO_MATCH_DONE_ID,
      title: 'Thane Titans vs Powai Panthers - Floodlight Final',
      venue: 'Verve Box Cricket Turf, Hiranandani, Thane',
      status: 'completed',
      match_date: new Date(doneMatchStartMs).toISOString(),
      streaming_enabled: false,
      total_overs: 8,
      match_type: 'Box Cricket',
      max_wickets: 7,
      last_man_bats: false,
      home_squad: m2HomeSquad,
      away_squad: m2AwaySquad,
      tournament_id: DEMO_TOURNAMENT_ID,
      live_score: doneMatchScore,
      reel_clips: m2ReelClips,
    },
  ];

  const streams = [
    {
      id: demoUuid('4201', 1),
      match_id: DEMO_MATCH_LIVE_ID,
      camera_name: 'Main Pitch Cam',
      rtmp_key: 'demo_andheri_main',
      stream_key: 'demo_andheri_main',
      hls_url: DEMO_HLS_MAIN,
      is_active: true,
    },
    {
      id: demoUuid('4201', 2),
      match_id: DEMO_MATCH_LIVE_ID,
      camera_name: 'Bowler End Cam',
      rtmp_key: 'demo_andheri_bowler',
      stream_key: 'demo_andheri_bowler',
      hls_url: DEMO_HLS_ALT,
      is_active: true,
    },
    {
      id: demoUuid('4202', 1),
      match_id: DEMO_MATCH_DONE_ID,
      camera_name: 'Main Pitch Cam',
      rtmp_key: 'demo_thane_main',
      stream_key: 'demo_thane_main',
      hls_url: DEMO_HLS_MAIN,
      is_active: false,
    },
  ];

  const ballHistory = [
    ...m1Inn1.ballHistory.map((b, i) => ({ id: demoUuid('4301', i + 1), match_id: DEMO_MATCH_LIVE_ID, ...b })),
    ...m1Inn2.ballHistory.map((b, i) => ({ id: demoUuid('4302', i + 1), match_id: DEMO_MATCH_LIVE_ID, ...b })),
    ...m2Inn1.ballHistory.map((b, i) => ({ id: demoUuid('4303', i + 1), match_id: DEMO_MATCH_DONE_ID, ...b })),
    ...m2Inn2.ballHistory.map((b, i) => ({ id: demoUuid('4304', i + 1), match_id: DEMO_MATCH_DONE_ID, ...b })),
  ];

  const chatMessages = [
    { id: demoUuid('4401', 1), match_id: DEMO_MATCH_LIVE_ID, username: 'Rohan_Andheri', message: '87 defended under lights is gonna be tight! Come on Knights!', created_at: new Date(nowMs - 14 * 60_000).toISOString() },
    { id: demoUuid('4401', 2), match_id: DEMO_MATCH_LIVE_ID, username: 'BandraBoys99', message: 'Kabir on fire tonight! 6 over long-on was clean!!', created_at: new Date(nowMs - 9 * 60_000).toISOString() },
    { id: demoUuid('4401', 3), match_id: DEMO_MATCH_LIVE_ID, username: 'TurfScout_Mum', message: 'Chasing under Andheri floodlights — proper turf thriller!', created_at: new Date(nowMs - 4 * 60_000).toISOString() },
    { id: demoUuid('4401', 4), match_id: DEMO_MATCH_LIVE_ID, username: 'Sameer_K', message: 'Devansh & Kabir finishing this chase right here 🔥', created_at: new Date(nowMs - 90_000).toISOString() },
    { id: demoUuid('4402', 1), match_id: DEMO_MATCH_DONE_ID, username: 'ThaneArmy', message: 'What a final at Hiranandani! Yuvraj Mane ice cold in the last over!', created_at: new Date(doneMatchStartMs + 42 * 60_000).toISOString() },
    { id: demoUuid('4402', 2), match_id: DEMO_MATCH_DONE_ID, username: 'PowaiPeeps', message: 'So close! That last-over run out changed everything, gg Titans 👏', created_at: new Date(doneMatchStartMs + 45 * 60_000).toISOString() },
  ];

  const matchSummaries = [
    {
      id: demoUuid('4501', 1),
      match_id: DEMO_MATCH_DONE_ID,
      match_title: 'Thane Titans vs Powai Panthers - Floodlight Final',
      score: doneMatchScore,
      highlights: m2ReelClips,
      created_at: new Date(doneMatchStartMs + 48 * 60_000).toISOString(),
    },
  ];

  const tournament = {
    id: DEMO_TOURNAMENT_ID,
    name: 'Mumbai Night Turf Cup 2026',
    sponsor: 'Trickshot Box Arena',
    status: 'live',
  };

  const teams = [
    { id: DEMO_TEAM_IDS[0], name: 'Andheri Knights', short_name: 'ANK', captain: 'Rohan Sawant', squad: m1HomeSquad },
    { id: DEMO_TEAM_IDS[1], name: 'Bandra Strikers', short_name: 'BDS', captain: "Kabir D'Souza", squad: m1AwaySquad },
    { id: DEMO_TEAM_IDS[2], name: 'Thane Titans', short_name: 'THT', captain: 'Sagar Joshi', squad: m2HomeSquad },
    { id: DEMO_TEAM_IDS[3], name: 'Powai Panthers', short_name: 'PWP', captain: 'Raghav Verma', squad: m2AwaySquad },
  ];

  const turfs = [
    {
      id: DEMO_TURF_IDS[0],
      name: 'Trickshot Turf Arena',
      address: 'Off Link Road, Andheri West, Mumbai',
      city: 'Mumbai',
      phone: '9820112233',
      price_per_hour: 1200,
      opening_time: '06:00',
      closing_time: '23:30',
      amenities: ['Floodlights', 'Dugout', 'Drinking Water', 'Live Stream Rig'],
      lat: 19.1364,
      lng: 72.8296,
      is_active: true,
    },
    {
      id: DEMO_TURF_IDS[1],
      name: 'Verve Box Cricket Turf',
      address: 'Hiranandani Estate, Ghodbunder Road, Thane',
      city: 'Thane',
      phone: '9820445566',
      price_per_hour: 1000,
      opening_time: '06:00',
      closing_time: '23:00',
      amenities: ['Floodlights', 'Parking', 'Canteen', 'Scoreboard TV'],
      lat: 19.2547,
      lng: 72.9822,
      is_active: true,
    },
  ];

  return {
    matches,
    streams,
    highlights: [...m1Highlights, ...m2Highlights],
    ballHistory,
    chatMessages,
    matchSummaries,
    tournament,
    teams,
    turfs,
    meta: {
      m1Inn1,
      m1Inn2,
      m2Inn1,
      m2Inn2,
      liveMatchScore,
      doneMatchScore,
    },
  };
}

function validateInningsIntegrity(label: string, inn: BuiltInnings) {
  const batSum = Object.values(inn.battingCard).reduce((acc, b) => acc + b.runs, 0);
  const outCount = Object.values(inn.battingCard).filter((b) => b.out).length;
  const bowlBalls = Object.values(inn.bowlingCard).reduce((acc, b) => acc + b.legalBalls, 0);
  const bowlRuns = Object.values(inn.bowlingCard).reduce((acc, b) => acc + b.runs, 0);

  if (batSum + inn.extras !== inn.runs) {
    throw new Error(`[${label}] Batter runs (${batSum}) + extras (${inn.extras}) !== total (${inn.runs})`);
  }
  if (outCount !== inn.wickets) {
    throw new Error(`[${label}] Out batters (${outCount}) !== wickets (${inn.wickets})`);
  }
  if (bowlBalls !== inn.legalBalls) {
    throw new Error(`[${label}] Bowler legalBalls (${bowlBalls}) !== innings legalBalls (${inn.legalBalls})`);
  }
  if (bowlRuns !== inn.runs) {
    throw new Error(`[${label}] Bowler runs (${bowlRuns}) !== innings runs (${inn.runs})`);
  }
  if (inn.ballHistory.length === 0) {
    throw new Error(`[${label}] ballHistory cannot be empty`);
  }
}

function extractMissingColumn(errMsg: string): string | null {
  const m1 = errMsg.match(/Could not find the '([^']+)' column/i);
  if (m1) return m1[1];
  const m2 = errMsg.match(/column "([^"]+)" of relation "[^"]+" does not exist/i);
  if (m2) return m2[1];
  return null;
}

function isMissingTableError(errMsg: string): boolean {
  return /relation "[^"]+" does not exist|Could not find the table/i.test(errMsg);
}

async function safeUpsertRows(
  supabase: SupabaseClient,
  table: string,
  rows: Record<string, any>[],
  opts: { optional?: boolean } = {},
): Promise<{ count: number; skipped?: boolean }> {
  if (rows.length === 0) return { count: 0 };
  let working = rows.map((r) => ({ ...r }));

  for (let attempt = 0; attempt < 8; attempt++) {
    const { error } = await supabase.from(table).upsert(working, { onConflict: 'id' });
    if (!error) return { count: working.length };

    const msg = error.message || '';
    if (opts.optional && isMissingTableError(msg)) {
      return { count: 0, skipped: true };
    }
    if (/matches_match_type_check/i.test(msg)) {
      working = working.map((row) => ('match_type' in row ? { ...row, match_type: 'T20' } : row));
      continue;
    }
    const missingCol = extractMissingColumn(msg);
    if (missingCol) {
      working = working.map((row) => {
        const copy = { ...row };
        delete copy[missingCol];
        return copy;
      });
      continue;
    }
    throw new Error(`[${table}] upsert failed: ${msg}`);
  }
  throw new Error(`[${table}] upsert exceeded column-fallback retries`);
}

async function safeDeleteByIds(
  supabase: SupabaseClient,
  table: string,
  column: string,
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.from(table).delete().in(column, ids);
  if (error && !isMissingTableError(error.message || '')) {
    throw new Error(`[${table}] delete failed: ${error.message}`);
  }
}

async function cleanDemo(supabase: SupabaseClient) {
  console.log('Cleaning Gullycast demo data...');

  await safeDeleteByIds(supabase, 'chat_messages', 'match_id', DEMO_MATCH_IDS);
  await safeDeleteByIds(supabase, 'ball_history', 'match_id', DEMO_MATCH_IDS);
  await safeDeleteByIds(supabase, 'highlights', 'match_id', DEMO_MATCH_IDS);
  await safeDeleteByIds(supabase, 'match_summaries', 'match_id', DEMO_MATCH_IDS);
  await safeDeleteByIds(supabase, 'streams', 'match_id', DEMO_MATCH_IDS);
  await safeDeleteByIds(supabase, 'moderation_reports', 'match_id', DEMO_MATCH_IDS);

  await safeDeleteByIds(supabase, 'matches', 'id', DEMO_MATCH_IDS);
  await safeDeleteByIds(supabase, 'teams', 'id', DEMO_TEAM_IDS);
  await safeDeleteByIds(supabase, 'tournaments', 'id', [DEMO_TOURNAMENT_ID]);
  await safeDeleteByIds(supabase, 'turfs', 'id', DEMO_TURF_IDS);

  console.log('Demo cleanup complete: only deterministic demo records were removed.');
}

async function runSeed() {
  const args = new Set(process.argv.slice(2));
  const isClean = args.has('--clean') || args.has('--reset');
  const isDryRun = args.has('--dry-run');

  const payload = buildDemoPayload();
  validateInningsIntegrity('Match1-Inn1', payload.meta.m1Inn1);
  validateInningsIntegrity('Match1-Inn2', payload.meta.m1Inn2);
  validateInningsIntegrity('Match2-Inn1', payload.meta.m2Inn1);
  validateInningsIntegrity('Match2-Inn2', payload.meta.m2Inn2);

  if (isDryRun) {
    console.log('DRY RUN — Demo payload validated successfully (no DB writes):');
    console.log(
      `  1) LIVE: ${payload.matches[0].title}\n` +
      `     Venue: ${payload.matches[0].venue}\n` +
      `     1st Inn: ${payload.meta.m1Inn1.battingTeam} ${payload.meta.m1Inn1.runs}/${payload.meta.m1Inn1.wickets} (${payload.meta.m1Inn1.overs} ov)\n` +
      `     2nd Inn: ${payload.meta.m1Inn2.battingTeam} ${payload.meta.m1Inn2.runs}/${payload.meta.m1Inn2.wickets} (${payload.meta.m1Inn2.overs} ov) · Target ${payload.meta.liveMatchScore.target} · CRR ${payload.meta.m1Inn2.crr} · RRR ${payload.meta.liveMatchScore.rrr}`,
    );
    console.log(
      `  2) COMPLETED: ${payload.matches[1].title}\n` +
      `     Venue: ${payload.matches[1].venue}\n` +
      `     1st Inn: ${payload.meta.m2Inn1.battingTeam} ${payload.meta.m2Inn1.runs}/${payload.meta.m2Inn1.wickets} (${payload.meta.m2Inn1.overs} ov)\n` +
      `     2nd Inn: ${payload.meta.m2Inn2.battingTeam} ${payload.meta.m2Inn2.runs}/${payload.meta.m2Inn2.wickets} (${payload.meta.m2Inn2.overs} ov)\n` +
      `     Result: ${payload.meta.doneMatchScore.resultText}`,
    );
    console.log(
      `  Counts: streams=${payload.streams.length}, ball_history=${payload.ballHistory.length}, highlights=${payload.highlights.length}, chat=${payload.chatMessages.length}, summaries=${payload.matchSummaries.length}, turfs=${payload.turfs.length}`,
    );
    return;
  }

  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY?.trim();
  if (!supabaseUrl || !supabaseServiceKey) {
    console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_KEY in environment / .env.');
    console.error('Set them in packages/api/.env or root .env, or pass --dry-run to validate locally.');
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  if (isClean) {
    await cleanDemo(supabase);
    return;
  }

  console.log('Seeding realistic local turf cricket demo data...\n');

  await cleanDemo(supabase);

  const tournRes = await safeUpsertRows(supabase, 'tournaments', [payload.tournament], { optional: true });
  if (!tournRes.skipped) console.log(`Tournament: ${payload.tournament.name}`);

  const teamsRes = await safeUpsertRows(supabase, 'teams', payload.teams, { optional: true });
  if (!teamsRes.skipped) console.log(`Teams: ${teamsRes.count} local turf squads`);

  const turfsRes = await safeUpsertRows(supabase, 'turfs', payload.turfs, { optional: true });
  if (!turfsRes.skipped) console.log(`Turfs: ${turfsRes.count} Mumbai/Thane box turfs`);

  await safeUpsertRows(supabase, 'matches', payload.matches);
  console.log(`Live Match:      ${payload.matches[0].title} (${DEMO_MATCH_LIVE_ID})`);
  console.log(`Completed Match: ${payload.matches[1].title} (${DEMO_MATCH_DONE_ID})`);

  const streamRes = await safeUpsertRows(supabase, 'streams', payload.streams);
  console.log(`Streams:         ${streamRes.count} camera feeds`);

  const ballRes = await safeUpsertRows(supabase, 'ball_history', payload.ballHistory, { optional: true });
  console.log(`Ball History:    ${ballRes.count} deliveries across both matches`);

  const hlRes = await safeUpsertRows(supabase, 'highlights', payload.highlights, { optional: true });
  console.log(`Highlights:      ${hlRes.count} boundary/wicket clips`);

  const sumRes = await safeUpsertRows(supabase, 'match_summaries', payload.matchSummaries, { optional: true });
  console.log(`Summaries:       ${sumRes.count} post-match summary`);

  const chatRes = await safeUpsertRows(supabase, 'chat_messages', payload.chatMessages, { optional: true });
  console.log(`Fan Chat:        ${chatRes.count} chat messages`);

  console.log('\nDemo seed complete!');
  console.log('Note: If the API server is already running, restart/reload it once so RAM live_score cache picks up the newly seeded match immediately.');
  console.log('To remove demo data later: npm run seed:demo:clean');
}

runSeed().catch((err) => {
  console.error('Demo seed error:', err?.message || err);
  process.exit(1);
});
