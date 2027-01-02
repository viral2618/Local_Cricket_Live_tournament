import { describe, expect, it } from 'vitest';
import { REPLAY_UNLOCK_MS, getReplayUnlockState } from '../../packages/web/lib/replayUnlock';

describe('getReplayUnlockState (matches)', () => {
  it('uses a 3-hour post-match hold window', () => {
    expect(REPLAY_UNLOCK_MS).toBe(3 * 60 * 60 * 1000);
  });

  it('keeps match replay locked during the 3-hour window with formatted countdown', () => {
    const endedAt = '2027-01-01T10:00:00.000Z';
    const nowMs = Date.parse('2027-01-01T10:18:48.000Z');
    const state = getReplayUnlockState(endedAt, null, nowMs);

    expect(state.locked).toBe(true);
    expect(state.hours).toBe(2);
    expect(state.minutes).toBe(41);
    expect(state.seconds).toBe(12);
    expect(state.label).toBe('02:41:12');
    expect(state.shortLabel).toBe('2h 41m');
  });

  it('supports numeric epoch timestamps from stream lifecycle sockets', () => {
    const endedMs = Date.parse('2027-01-01T10:00:00.000Z');
    const nowMs = Date.parse('2027-01-01T12:41:55.000Z');
    const state = getReplayUnlockState(endedMs, null, nowMs);

    expect(state.locked).toBe(true);
    expect(state.label).toBe('00:18:05');
    expect(state.shortLabel).toBe('18m 5s');
  });

  it('unlocks public full match replay at exactly 3 hours and after', () => {
    const endedAt = '2027-01-01T10:00:00.000Z';
    expect(getReplayUnlockState(endedAt, null, Date.parse('2027-01-01T13:00:00.000Z')).locked).toBe(false);
    expect(getReplayUnlockState(endedAt, null, Date.parse('2027-01-01T14:30:00.000Z')).locked).toBe(false);
  });

  it('unlocks gracefully if no valid timestamp is present', () => {
    expect(getReplayUnlockState(null, null, Date.now()).locked).toBe(false);
    expect(getReplayUnlockState('not-a-date', undefined, Date.now()).locked).toBe(false);
  });
});
