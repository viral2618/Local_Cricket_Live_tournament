import { describe, expect, it } from 'vitest';
import { clampWindowToDuration, isLikelyLiveDvrCeiling } from '@/lib/highlightClip';
import { applyDelivery, getBowlerCardStats, getLegalBalls, type MatchScore } from '@/lib/scoring';

function baseMatchScore(overrides: Partial<MatchScore> = {}): MatchScore {
  return {
    battingTeam: 'Alpha XI',
    bowlingTeam: 'Beta XI',
    runs: 0,
    wickets: 0,
    overs: 0,
    totalOvers: 2,
    matchType: 'Tennis Ball',
    inning: 1,
    target: null,
    batter1Name: 'Aarav',
    batter1Runs: 0,
    batter1Balls: 0,
    batter1Fours: 0,
    batter1Sixes: 0,
    batter2Name: 'Vihaan',
    batter2Runs: 0,
    batter2Balls: 0,
    batter2Fours: 0,
    batter2Sixes: 0,
    bowlerName: 'Rohan',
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
    tossInfo: 'Alpha XI won toss',
    seq: 1,
    freeHit: false,
    legalBalls: 0,
    maxWickets: 10,
    freeHitEnabled: true,
    ...overrides,
  };
}

describe('isLikelyLiveDvrCeiling', () => {
  it('flags 1-hour YouTube Live DVR ceiling on a 1-minute live stream', () => {
    expect(isLikelyLiveDvrCeiling(3600, 60, 60)).toBe(true);
    expect(isLikelyLiveDvrCeiling(3600, 3594, 60)).toBe(true);
    expect(isLikelyLiveDvrCeiling(3605, 55, null)).toBe(true);
  });

  it('flags 2h, 4h, and 12h DVR caps when stream age is much smaller', () => {
    expect(isLikelyLiveDvrCeiling(7200, 120, 120)).toBe(true);
    expect(isLikelyLiveDvrCeiling(14400, 300, 300)).toBe(true);
    expect(isLikelyLiveDvrCeiling(43200, 90, 90)).toBe(true);
  });

  it('does not flag normal short VODs or genuine ~58-minute live streams', () => {
    expect(isLikelyLiveDvrCeiling(120, 60, 60)).toBe(false);
    expect(isLikelyLiveDvrCeiling(1500, 1480, 1480)).toBe(false);
    expect(isLikelyLiveDvrCeiling(3600, 3480, 3480)).toBe(false);
    expect(isLikelyLiveDvrCeiling(3600, 3594, null)).toBe(false);
  });
});

describe('clampWindowToDuration', () => {
  it('clamps poisoned 1:00:00 highlight window back inside a 120s VOD', () => {
    const res = clampWindowToDuration(3595, 3605, 120);
    expect(res.clamped).toBe(true);
    expect(res.startSec).toBeGreaterThanOrEqual(0);
    expect(res.endSec).toBeLessThanOrEqual(120);
    expect(res.endSec).toBeGreaterThan(res.startSec);
  });

  it('keeps valid in-range highlight windows untouched', () => {
    const res = clampWindowToDuration(42, 52, 120);
    expect(res.clamped).toBe(false);
    expect(res.startSec).toBe(42);
    expect(res.endSec).toBe(52);
  });
});

describe('scoring state transitions across bowler change, batter change, and new innings', () => {
  it('records first ball cleanly right after over completion and bowler change', () => {
    let s = baseMatchScore();
    for (let i = 0; i < 6; i++) {
      const out = applyDelivery(s, { delivery: 'legal', batRuns: 1, box: false, freeHitEnabled: true, freeHit: false });
      s = out.updated;
      if (i === 5) {
        expect(out.overComplete).toBe(true);
        expect(s.overs).toBe(1);
        expect(getLegalBalls(s)).toBe(6);
      }
    }

    // Simulate setActiveBowler
    const nextStats = getBowlerCardStats(s, 'Kabir');
    s = {
      ...s,
      bowlerName: 'Kabir',
      bowlerOvers: nextStats.overs,
      bowlerRuns: nextStats.runs,
      bowlerWickets: nextStats.wickets,
      pendingBowler: false,
    };

    const ball7 = applyDelivery(s, { delivery: 'legal', batRuns: 4, box: false, freeHitEnabled: true, freeHit: false });
    expect(getLegalBalls(ball7.updated)).toBe(7);
    expect(ball7.updated.overs).toBe(1.1);
    expect(ball7.updated.runs).toBe(10);
    expect(ball7.updated.lastBalls.slice(-1)[0]).toBe('4');
  });

  it('records first ball cleanly after wicket and new batter entry', () => {
    let s = baseMatchScore();
    const wOut = applyDelivery(s, {
      delivery: 'legal',
      batRuns: 0,
      box: false,
      freeHitEnabled: true,
      freeHit: false,
      dismissal: { kind: 'bowled', outSlot: 'striker' },
    });
    expect(wOut.wicketFell).toBe(true);
    s = {
      ...wOut.updated,
      batter1Name: 'Dev',
      batter1Runs: 0,
      batter1Balls: 0,
      batter1Fours: 0,
      batter1Sixes: 0,
      pendingBatterSlot: null,
    };

    const nextBall = applyDelivery(s, { delivery: 'legal', batRuns: 6, box: false, freeHitEnabled: true, freeHit: false });
    expect(getLegalBalls(nextBall.updated)).toBe(2);
    expect(nextBall.updated.overs).toBe(0.2);
    expect(nextBall.updated.wickets).toBe(1);
    expect(nextBall.updated.runs).toBe(6);
    expect(nextBall.updated.batter1Name).toBe('Dev');
    expect(nextBall.updated.batter1Runs).toBe(6);
  });

  it('records first ball cleanly after innings switch and 2nd-innings opener selection', () => {
    let s = baseMatchScore({ totalOvers: 1 });
    for (let i = 0; i < 6; i++) {
      const out = applyDelivery(s, { delivery: 'legal', batRuns: 2, box: false, freeHitEnabled: true, freeHit: false });
      s = out.updated;
      if (i === 5) {
        expect(out.inningSwitched).toBe(true);
        expect(s.inning).toBe(2);
        expect(s.target).toBe(13);
      }
    }

    // Simulate 2nd-innings openers + bowler selection
    s = {
      ...s,
      batter1Name: 'Yash',
      batter1Runs: 0,
      batter1Balls: 0,
      batter1Fours: 0,
      batter1Sixes: 0,
      batter2Name: 'Arjun',
      batter2Runs: 0,
      batter2Balls: 0,
      batter2Fours: 0,
      batter2Sixes: 0,
      bowlerName: 'Kunal',
      bowlerOvers: 0,
      bowlerRuns: 0,
      bowlerWickets: 0,
    };

    const firstChaseBall = applyDelivery(s, { delivery: 'legal', batRuns: 1, box: false, freeHitEnabled: true, freeHit: false });
    expect(firstChaseBall.updated.inning).toBe(2);
    expect(getLegalBalls(firstChaseBall.updated)).toBe(1);
    expect(firstChaseBall.updated.overs).toBe(0.1);
    expect(firstChaseBall.updated.runs).toBe(1);
    expect(firstChaseBall.updated.lastBalls).toEqual(['1']);
  });
});
