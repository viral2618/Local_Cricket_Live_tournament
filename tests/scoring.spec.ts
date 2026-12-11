import { test, expect } from "@playwright/test";
import { applyBall, ballsToOvers, oversToBalls, isNoBallBall, type MatchScore } from "../packages/web/lib/scoring";

function base(overrides: Partial<MatchScore> = {}): MatchScore {
  return {
    battingTeam: "A", bowlingTeam: "B", runs: 0, wickets: 0, overs: 0, totalOvers: 2,
    matchType: "T20", inning: 1, target: null,
    batter1Name: "Rohit", batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0,
    batter2Name: "Virat", batter2Runs: 0, batter2Balls: 0, batter2Fours: 0, batter2Sixes: 0,
    bowlerName: "Starc", bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0,
    lastBalls: [], crr: 0, rrr: 0, partnership: 0, partnershipBalls: 0, last5OversRuns: 0,
    lastWicket: "", tossInfo: "", seq: 0,
    ...overrides,
  };
}

test.describe("Scoring engine edge cases", () => {
  test("overs conversion", () => {
    expect(oversToBalls(1.3)).toBe(9);
    expect(ballsToOvers(7)).toBe(1.1);
    expect(ballsToOvers(6)).toBe(1);
  });

  test("dot ball counts legal delivery", () => {
    const r = applyBall(base(), "0", { box: false, freeHit: false });
    expect(r.updated.runs).toBe(0);
    expect(r.updated.overs).toBe(0.1);
    expect(r.updated.batter1Balls).toBe(1);
    expect(r.updated.partnershipBalls).toBe(1);
  });

  test("single rotates strike", () => {
    const r = applyBall(base(), "1", { box: false, freeHit: false });
    expect(r.updated.runs).toBe(1);
    expect(r.updated.batter1Name).toBe("Virat");
    expect(r.updated.batter2Runs).toBe(1);
  });

  test("boundary 4 and 6", () => {
    const four = applyBall(base(), "4", { box: false, freeHit: false });
    expect(four.updated.runs).toBe(4);
    expect(four.updated.batter1Fours).toBe(1);
    const six = applyBall(base(), "6", { box: false, freeHit: false });
    expect(six.updated.runs).toBe(6);
    expect(six.updated.batter1Sixes).toBe(1);
  });

  test("wide adds run but no legal ball/batter ball", () => {
    const r = applyBall(base(), "WD", { box: false, freeHit: false });
    expect(r.updated.runs).toBe(1);
    expect(r.updated.overs).toBe(0);
    expect(r.updated.batter1Balls).toBe(0);
    expect(r.updated.bowlerRuns).toBe(1);
  });

  test("no-ball adds run and sets free hit in box cricket", () => {
    const r = applyBall(base(), "NB", { box: true, freeHit: false });
    expect(r.updated.runs).toBe(1);
    expect(r.freeHitNext).toBe(true);
    expect(isNoBallBall("NB-L")).toBe(true);
  });

  test("wicket resets partnership and records dismissal", () => {
    const r = applyBall(base({ partnership: 20, partnershipBalls: 10 }), "W", { box: false, freeHit: false });
    expect(r.updated.wickets).toBe(1);
    expect(r.wicketFell).toBe(true);
    expect(r.updated.partnership).toBe(0);
    expect(r.updated.lastWicket).toContain("Rohit");
  });

  test("free hit prevents wicket but keeps run bonus (box)", () => {
    const noW = applyBall(base(), "W", { box: true, freeHit: true });
    expect(noW.updated.wickets).toBe(0);
    const six = applyBall(base(), "FH-6", { box: true, freeHit: true });
    expect(six.updated.runs).toBe(7);
    // 7 is odd in this model (6 + 1 box bonus) so strike rotates; credited batter moves to batter2.
    expect(six.updated.batter2Runs).toBe(7);
    expect(six.updated.batter1Runs).toBe(0);
  });

  test("over completes after 6 legal balls and swaps strike", () => {
    let s = base();
    let out: ReturnType<typeof applyBall> | null = null;
    for (const b of ["0", "0", "0", "0", "0", "0"]) out = applyBall(s, b, { box: false, freeHit: false }), s = out.updated;
    expect(s.overs).toBe(1);
    expect(out?.overComplete).toBe(true);
    expect(s.batter1Name).toBe("Virat"); // strike swapped at over end
    expect(s.bowlerOvers).toBe(0); // bowler reset for new over prompt flow
  });

  test("innings switches at over limit with target", () => {
    const s = base({ totalOvers: 1, runs: 10, overs: 0.5 });
    const r = applyBall(s, "1", { box: false, freeHit: false });
    expect(r.inningSwitched).toBe(true);
    expect(r.updated.inning).toBe(2);
    expect(r.updated.target).toBe(12);
    expect(r.updated.runs).toBe(0);
    expect(r.updated.batter1Name).toBe("");
  });

  test("chase ends match when target reached", () => {
    const s = base({ inning: 2, target: 5, runs: 4, overs: 0.1, batter1Runs: 4, batter1Balls: 1, totalOvers: 2 });
    const r = applyBall(s, "1", { box: false, freeHit: false });
    expect(r.matchOver).toBe(true);
    expect(r.updated.runs).toBe(5);
  });

  test("all out ends second innings", () => {
    const s = base({ inning: 2, target: 50, wickets: 9, runs: 20, overs: 1.0, totalOvers: 2 });
    const r = applyBall(s, "W", { box: false, freeHit: false });
    expect(r.matchOver).toBe(true);
    expect(r.updated.wickets).toBe(10);
  });
});
