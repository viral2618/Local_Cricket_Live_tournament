import assert from 'node:assert/strict';
import {
  reduceScoringEvents,
  undoLastScoringEvent,
  checkCreaseReadiness,
  computeCrr,
  computeRrr,
  computeBallsRemaining,
  ballsToOvers,
  oversToBalls,
  computePlayerOfTheMatch,
  type ScoringEvent,
} from './scoring';

function runTests() {
  let passed = 0;
  function test(name: string, fn: () => void) {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  }

  console.log('Running Gullycast Event-Sourced Scoring Engine Unit Tests...');

  test('1. Integer legalBalls & exact CRR/RRR math (no 1.3 decimal bug)', () => {
    assert.equal(oversToBalls(1.3), 9);
    assert.equal(ballsToOvers(9), 1.3);
    assert.equal(computeCrr(18, 9), 12); // 18 runs in 1.5 overs = 12.00 (NOT 18 / 1.3 = 13.85!)
    assert.equal(computeBallsRemaining(5, 5), 25); // 5 overs = 30 balls, 5 bowled = 25 left (NOT (5-0.5)*6 = 27!)
    assert.equal(computeRrr(31, 6, 5, 5), 6); // need 25 off 25 balls = 6.00 RRR
  });

  test('2. Strict Crease Readiness Guard blocks scoring until striker, non-striker & bowler are set', () => {
    const { score: fresh } = reduceScoringEvents([
      { id: 'e0', type: 'match_init', teamHome: 'Andheri XI', teamAway: 'Bandra Boys', battingSide: 'home', totalOvers: 6, matchType: 'T20', maxWickets: 5 },
    ]);
    const g1 = checkCreaseReadiness(fresh);
    assert.equal(g1.ready, false);
    assert.ok(g1.missing.includes('Striker'));
    assert.ok(g1.missing.includes('Non-Striker'));
    assert.ok(g1.missing.includes('Bowler'));

    const { score: ready } = reduceScoringEvents([
      { id: 'e0', type: 'match_init', teamHome: 'Andheri XI', teamAway: 'Bandra Boys', battingSide: 'home', totalOvers: 6, matchType: 'T20', maxWickets: 5 },
      { id: 'e1', type: 'set_openers', striker: 'Rohit', nonStriker: 'Virat', bowler: 'Bumrah' },
    ]);
    assert.equal(checkCreaseReadiness(ready).ready, true);
  });

  test('3. 6th-ball wicket does NOT delete surviving non-striker and puts vacant slot cleanly on non-striker end', () => {
    const events: ScoringEvent[] = [
      { id: 'e0', type: 'match_init', teamHome: 'Home', teamAway: 'Away', battingSide: 'home', totalOvers: 5, matchType: 'T20', maxWickets: 10 },
      { id: 'e1', type: 'set_openers', striker: 'Rohit', nonStriker: 'Virat', bowler: 'Shami' },
      { id: 'b1', type: 'ball', code: '0' },
      { id: 'b2', type: 'ball', code: '0' },
      { id: 'b3', type: 'ball', code: '0' },
      { id: 'b4', type: 'ball', code: '0' },
      { id: 'b5', type: 'ball', code: '0' },
      { id: 'b6', type: 'ball', code: 'W' }, // Rohit out on ball 6!
    ];
    const { score } = reduceScoringEvents(events);
    assert.equal(score.legalBalls, 6);
    assert.equal(score.overs, 1);
    assert.equal(score.wickets, 1);
    // Over rotated ends: surviving Virat is now on strike, Rohit's empty slot rotated to nonStriker!
    assert.equal(score.batter1Name, 'Virat');
    assert.equal(score.batter2Name, '');
    assert.equal(score.pendingBatterSlot, 'nonStriker');
    assert.equal(score.pendingBowler, true);
    assert.deepEqual(score.dismissedBatters, ['Rohit']);

    // Incoming batter Surya fills pendingBatterSlot without touching Virat!
    const { score: afterBatter } = reduceScoringEvents([
      ...events,
      { id: 'sb1', type: 'select_batter', name: 'Surya' },
    ]);
    assert.equal(afterBatter.batter1Name, 'Virat');
    assert.equal(afterBatter.batter2Name, 'Surya');
    assert.equal(afterBatter.pendingBatterSlot, null);
    assert.equal(afterBatter.pendingBowler, true);
  });

  test('4. Undo across over boundary, wicket, and bowler change restores exact prior state', () => {
    const events: ScoringEvent[] = [
      { id: 'e0', type: 'match_init', teamHome: 'Home', teamAway: 'Away', battingSide: 'home', totalOvers: 5, matchType: 'T20', maxWickets: 10 },
      { id: 'e1', type: 'set_openers', striker: 'Rohit', nonStriker: 'Virat', bowler: 'Shami' },
      { id: 'b1', type: 'ball', code: '4' },
      { id: 'b2', type: 'ball', code: '0' },
      { id: 'b3', type: 'ball', code: '0' },
      { id: 'b4', type: 'ball', code: '0' },
      { id: 'b5', type: 'ball', code: '0' },
      { id: 'b6', type: 'ball', code: 'W' },
      { id: 'sb1', type: 'select_batter', name: 'Surya' },
      { id: 'bw1', type: 'select_bowler', name: 'Siraj' },
    ];
    // Undo bowler change
    const u1 = undoLastScoringEvent(events);
    assert.equal(u1.score.bowlerName, 'Shami');
    assert.equal(u1.score.pendingBowler, true);
    // Undo incoming batter
    const u2 = undoLastScoringEvent(u1.events);
    assert.equal(u2.score.batter2Name, '');
    assert.equal(u2.score.pendingBatterSlot, 'nonStriker');
    // Undo the 6th-ball wicket — Rohit returns to strike, overs revert to 0.5, wickets back to 0!
    const u3 = undoLastScoringEvent(u2.events);
    assert.equal(u3.score.batter1Name, 'Rohit');
    assert.equal(u3.score.batter2Name, 'Virat');
    assert.equal(u3.score.wickets, 0);
    assert.equal(u3.score.legalBalls, 5);
    assert.equal(u3.score.overs, 0.5);
    assert.equal(u3.score.pendingBatterSlot, null);
    assert.equal(u3.score.pendingBowler, false);
    assert.deepEqual(u3.score.dismissedBatters, []);
  });

  test('5. Run-out supports non-striker out + runs completed and does NOT credit bowler wicket', () => {
    const events: ScoringEvent[] = [
      { id: 'e0', type: 'match_init', teamHome: 'A', teamAway: 'B', battingSide: 'home', totalOvers: 5, matchType: 'T20', maxWickets: 10 },
      { id: 'e1', type: 'set_openers', striker: 'Rohit', nonStriker: 'Virat', bowler: 'Starc' },
      { id: 'b1', type: 'ball', code: 'RO', outSlot: 'nonStriker', runsCompleted: 1, dismissalKind: 'run_out' },
    ];
    const { score } = reduceScoringEvents(events);
    assert.equal(score.runs, 1);
    assert.equal(score.wickets, 1);
    assert.equal(score.bowlerWickets, 0); // Run-out not credited to bowler!
    assert.deepEqual(score.dismissedBatters, ['Virat']);
    // 1 run completed swaps ends: striker Rohit moved to nonStriker, vacant nonStriker slot moved to striker!
    assert.equal(score.batter2Name, 'Rohit');
    assert.equal(score.batter1Name, '');
    assert.equal(score.pendingBatterSlot, 'striker');
  });

  test('6. Free Hit blocks normal wicket but ALLOWS Run-Out', () => {
    const base: ScoringEvent[] = [
      { id: 'e0', type: 'match_init', teamHome: 'A', teamAway: 'B', battingSide: 'home', totalOvers: 5, matchType: 'T20', maxWickets: 10 },
      { id: 'e1', type: 'set_openers', striker: 'Rohit', nonStriker: 'Virat', bowler: 'Starc' },
      { id: 'b1', type: 'ball', code: 'NB+4' }, // 1 extra + 4 bat runs = 5 runs, next ball free hit
    ];
    const { score: afterNb } = reduceScoringEvents(base);
    assert.equal(afterNb.runs, 5);
    assert.equal(afterNb.legalBalls, 0);
    assert.equal(afterNb.freeHit, true);

    // Normal wicket on free hit is ignored!
    const { score: blockedW } = reduceScoringEvents([...base, { id: 'b2', type: 'ball', code: 'W' }]);
    assert.equal(blockedW.wickets, 0);
    assert.equal(blockedW.freeHit, true);

    // Run-out on free hit IS allowed!
    const { score: roOnFh } = reduceScoringEvents([
      ...base,
      { id: 'b3', type: 'ball', code: 'RO', outSlot: 'striker', runsCompleted: 0, dismissalKind: 'run_out' },
    ]);
    assert.equal(roOnFh.wickets, 1);
    assert.equal(roOnFh.freeHit, false);
    assert.deepEqual(roOnFh.dismissedBatters, ['Rohit']);
  });

  test('7. Quick Wide+runs and No-Ball+runs extras + Last Man Standing + Simultaneous All-out & Over-End', () => {
    const events: ScoringEvent[] = [
      { id: 'e0', type: 'match_init', teamHome: 'Turf Kings', teamAway: 'Night Owls', battingSide: 'away', totalOvers: 1, matchType: 'Box Cricket', maxWickets: 2, lastManBats: true },
      { id: 'e1', type: 'set_openers', striker: 'Ali', nonStriker: 'Dev', bowler: 'Raj' },
      { id: 'b1', type: 'ball', code: 'WD+2' }, // 3 runs total, 0 legal balls
      { id: 'b2', type: 'ball', code: 'W' }, // 1st wicket -> Ali out, wickets=1 === maxWickets-1 -> Last Man Standing! Dev bats solo!
    ];
    const { score: solo } = reduceScoringEvents(events);
    assert.equal(solo.battingSide, 'away');
    assert.equal(solo.battingTeam, 'Night Owls');
    assert.equal(solo.runs, 3);
    assert.equal(solo.wickets, 1);
    assert.equal(solo.batter1Name, 'Dev');
    assert.equal(solo.batter2Name, '');
    assert.equal(solo.pendingBatterSlot, null);
    assert.equal(checkCreaseReadiness(solo).ready, true); // Ready even solo because lastManBats=true!

    // Finish the over on ball 6 with another wicket -> innings ends cleanly & switches to inning 2 without phantom prompts!
    const { score: switched } = reduceScoringEvents([
      ...events,
      { id: 'b3', type: 'ball', code: '6' },
      { id: 'b4', type: 'ball', code: '4' },
      { id: 'b5', type: 'ball', code: '0' },
      { id: 'b6', type: 'ball', code: '0' },
      { id: 'b7', type: 'ball', code: 'W' }, // 6th legal ball AND all out!
    ]);
    assert.equal(switched.inning, 2);
    assert.equal(switched.battingSide, 'home');
    assert.equal(switched.battingTeam, 'Turf Kings');
    assert.equal(switched.target, 14);
    assert.equal(switched.pendingBatterSlot, null);
    assert.equal(switched.pendingBowler, false);
    assert.ok(switched.firstInningSummary);
    assert.equal(switched.firstInningSummary?.runs, 13);

    const potm = computePlayerOfTheMatch(switched);
    assert.ok(potm);
    assert.equal(potm?.name, 'Raj'); // 2 wickets = 50 pts > Dev's 10 runs!
  });

  console.log(`\nAll ${passed} scoring engine tests passed!`);
}

runTests();
