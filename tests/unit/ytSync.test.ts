import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearTimeline,
  getYtCurrentTime,
  hasTimeline,
  pushCommentaryEvent,
  pushTimelineEvent,
  resolveSyncedCommentaryAt,
  resolveSyncedScore,
  resolveSyncedScoreAt,
  setCommentaryTimeline,
  setTimeline,
  setYtCurrentTime,
  subscribeYtSync,
} from '@/lib/ytSync';

const MATCH_A = '11111111-1111-4111-8111-111111111111';

function makeScore(runs: number, seq: number, ball?: string) {
  return {
    battingTeam: 'Mumbai Strikers',
    bowlingTeam: 'Delhi Capitals',
    runs,
    wickets: ball === 'W' ? 1 : 0,
    overs: seq * 0.1,
    totalOvers: 20,
    inning: 1,
    target: null,
    lastBalls: ball ? [ball] : [],
    seq,
  };
}

describe('ytSync timeline engine', () => {
  afterEach(() => clearTimeline(MATCH_A));

  it('holds score strictly to each viewer video playhead without leaking future balls', () => {
    setTimeline(MATCH_A, [
      { ytSeconds: 0, scoredAt: 1000, score: makeScore(0, 0) },
      { ytSeconds: 20, scoredAt: 2000, score: makeScore(1, 1, '1') },
      { ytSeconds: 40, scoredAt: 3000, score: makeScore(5, 2, '4') },
      { ytSeconds: 60, scoredAt: 4000, score: makeScore(11, 3, '6') },
      { ytSeconds: 80, scoredAt: 5000, score: makeScore(11, 4, 'W') },
    ]);

    expect(hasTimeline(MATCH_A)).toBe(true);
    expect(resolveSyncedScoreAt(MATCH_A, 20)?.runs).toBe(1);
    expect(resolveSyncedScoreAt(MATCH_A, 70)?.runs).toBe(11);
    expect(resolveSyncedScoreAt(MATCH_A, 70)?.wickets).toBe(0);
    expect(resolveSyncedScoreAt(MATCH_A, 75)?.wickets).toBe(0);
    expect(resolveSyncedScoreAt(MATCH_A, 80)?.wickets).toBe(1);
  });

  it('rolls score backward cleanly on rewind and notifies subscribers with zero args', () => {
    setTimeline(MATCH_A, [
      { ytSeconds: 0, scoredAt: 1000, score: makeScore(0, 0) },
      { ytSeconds: 30, scoredAt: 2000, score: makeScore(6, 1, '6') },
      { ytSeconds: 60, scoredAt: 3000, score: makeScore(10, 2, '4') },
    ]);
    const cb = vi.fn();
    const unsub = subscribeYtSync(MATCH_A, cb);

    setYtCurrentTime(MATCH_A, 62);
    expect(getYtCurrentTime(MATCH_A)).toBe(62);
    expect(resolveSyncedScore(MATCH_A)?.runs).toBe(10);

    setYtCurrentTime(MATCH_A, 35);
    expect(resolveSyncedScore(MATCH_A)?.runs).toBe(6);

    setYtCurrentTime(MATCH_A, 5);
    expect(resolveSyncedScore(MATCH_A)?.runs).toBe(0);

    expect(cb).toHaveBeenCalledTimes(3);
    expect(cb.mock.calls[0]).toEqual([]);
    unsub();
  });

  it('handles out-of-order pushTimelineEvent arrivals cleanly', () => {
    pushTimelineEvent(MATCH_A, { ytSeconds: 50, scoredAt: 5000, score: makeScore(6, 2, '6') });
    pushTimelineEvent(MATCH_A, { ytSeconds: 15, scoredAt: 2000, score: makeScore(1, 1, '1') });
    expect(resolveSyncedScoreAt(MATCH_A, 20)?.runs).toBe(1);
    expect(resolveSyncedScoreAt(MATCH_A, 55)?.runs).toBe(6);
  });

  it('keeps score and clip-keyed commentary aligned across 4 viewer playheads and deduplicates events', () => {
    setTimeline(MATCH_A, [
      { ytSeconds: 0, scoredAt: 1000, score: makeScore(0, 0) },
      { ytSeconds: 3600, scoredAt: 2000, score: makeScore(1, 1, '1') },
      { ytSeconds: 3620, scoredAt: 3000, score: makeScore(5, 2, '4') },
      { ytSeconds: 3640, scoredAt: 4000, score: makeScore(11, 3, '6') },
      { ytSeconds: 3655, scoredAt: 5000, score: makeScore(11, 4, 'W') },
    ]);
    setCommentaryTimeline(MATCH_A, [
      { id: 'c1', seq: 1, ytSeconds: 3600, text: 'Single', audioUrl: `/commentary/${MATCH_A}/audio.mp3?clip=c1` },
      { id: 'c2', seq: 2, ytSeconds: 3620, text: 'Four!', audioUrl: `/commentary/${MATCH_A}/audio.mp3?clip=c2` },
      { id: 'c3', seq: 3, ytSeconds: 3640, text: 'Six!', audioUrl: `/commentary/${MATCH_A}/audio.mp3?clip=c3` },
    ]);
    pushCommentaryEvent(MATCH_A, { id: 'c4', seq: 4, ytSeconds: 3655, text: 'Wicket!', audioUrl: `/commentary/${MATCH_A}/audio.mp3?clip=c4` });
    // Duplicate push by id must be ignored
    pushCommentaryEvent(MATCH_A, { id: 'c4', seq: 4, ytSeconds: 3655, text: 'Wicket duplicate', audioUrl: `/commentary/${MATCH_A}/audio.mp3?clip=c4` });

    // Live (0s behind)
    expect(resolveSyncedScoreAt(MATCH_A, 3656)?.wickets).toBe(1);
    expect(resolveSyncedCommentaryAt(MATCH_A, 3656)?.id).toBe('c4');
    expect(resolveSyncedCommentaryAt(MATCH_A, 3656)?.text).toBe('Wicket!');

    // 10s behind live
    expect(resolveSyncedScoreAt(MATCH_A, 3646)?.runs).toBe(11);
    expect(resolveSyncedScoreAt(MATCH_A, 3646)?.wickets).toBe(0);
    expect(resolveSyncedCommentaryAt(MATCH_A, 3646)?.id).toBe('c3');

    // 25s behind live
    expect(resolveSyncedScoreAt(MATCH_A, 3631)?.runs).toBe(5);
    expect(resolveSyncedCommentaryAt(MATCH_A, 3631)?.id).toBe('c2');

    // 50s behind live
    expect(resolveSyncedScoreAt(MATCH_A, 3606)?.runs).toBe(1);
    expect(resolveSyncedCommentaryAt(MATCH_A, 3606)?.id).toBe('c1');
  });
});
