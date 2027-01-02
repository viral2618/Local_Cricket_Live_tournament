export const REPLAY_UNLOCK_MS = 3 * 60 * 60 * 1000;

export interface ReplayUnlockState {
  locked: boolean;
  unlockAtMs: number | null;
  remainingMs: number;
  hours: number;
  minutes: number;
  seconds: number;
  label: string;
  shortLabel: string;
}

const UNLOCKED_DEFAULT: ReplayUnlockState = {
  locked: false,
  unlockAtMs: null,
  remainingMs: 0,
  hours: 0,
  minutes: 0,
  seconds: 0,
  label: '',
  shortLabel: '',
};

function parseTimestampMs(raw?: string | number | null): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

/**
 * Computes whether a completed match should still show the "Stream Ended" screen
 * or automatically unlock the full public replay (3 hours after the stream ended).
 */
export function getReplayUnlockState(
  endedAt?: string | number | null,
  fallbackAt?: string | number | null,
  nowMs: number = Date.now()
): ReplayUnlockState {
  const endedMs = parseTimestampMs(endedAt) ?? parseTimestampMs(fallbackAt);
  if (endedMs === null) return UNLOCKED_DEFAULT;

  const unlockAtMs = endedMs + REPLAY_UNLOCK_MS;
  const remainingMs = Math.max(0, unlockAtMs - nowMs);
  if (remainingMs <= 0) {
    return {
      ...UNLOCKED_DEFAULT,
      unlockAtMs,
    };
  }

  const totalSec = Math.ceil(remainingMs / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const label = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  const shortLabel =
    hours > 0 ? `${hours}h ${minutes}m` : minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;

  return {
    locked: true,
    unlockAtMs,
    remainingMs,
    hours,
    minutes,
    seconds,
    label,
    shortLabel,
  };
}
