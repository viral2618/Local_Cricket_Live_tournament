export type HighlightEventType = '4' | '6' | 'W' | 'NB' | 'WD';

export interface RawHighlight {
  id: string;
  type: HighlightEventType | string;
  label: string;
  ytVideoId: string;
  ytSeconds: number;
  batter: string;
  created_at?: string;
  startSec?: number;
  endSec?: number;
  durationSec?: number;
}

export interface EnrichedHighlight extends Omit<RawHighlight, 'type' | 'created_at'> {
  type: HighlightEventType;
  created_at: string;
  startSec: number;
  endSec: number;
  durationSec: number;
}

function normalizeHighlightType(raw: string): HighlightEventType {
  const up = String(raw || '').toUpperCase();
  if (up === '6' || up === '4' || up === 'W' || up === 'NB' || up === 'WD') return up;
  return '4';
}

/**
 * Scorers tap the event button AFTER the ball lands / clears the boundary.
 * Pre-roll captures the run-up + shot; post-roll captures the crowd/celebration.
 */
export function getClipWindowConfig(type: string): { pre: number; post: number } {
  switch (String(type || '').toUpperCase()) {
    case '6':
      return { pre: 7, post: 7 }; // 14s total
    case '4':
      return { pre: 6, post: 6 }; // 12s total
    case 'W':
      return { pre: 7, post: 9 }; // 16s total
    case 'NB':
    case 'WD':
      return { pre: 5, post: 5 }; // 10s total
    default:
      return { pre: 6, post: 6 }; // 12s total
  }
}

export function computeClipWindow(
  ytSeconds: number,
  type: string,
  explicitStart?: number,
  explicitEnd?: number
): { startSec: number; endSec: number; durationSec: number } {
  if (
    typeof explicitStart === 'number' &&
    typeof explicitEnd === 'number' &&
    Number.isFinite(explicitStart) &&
    Number.isFinite(explicitEnd) &&
    explicitEnd > explicitStart
  ) {
    const startSec = Math.max(0, Math.floor(explicitStart));
    const endSec = Math.min(startSec + 60, Math.ceil(explicitEnd));
    return { startSec, endSec, durationSec: Math.max(1, endSec - startSec) };
  }

  const safeYt = Math.max(0, Math.floor(Number(ytSeconds) || 0));
  const { pre, post } = getClipWindowConfig(type);
  const startSec = Math.max(0, safeYt - pre);
  const durationSec = Math.max(4, Math.min(60, pre + post));
  const endSec = startSec + durationSec;
  return { startSec, endSec, durationSec };
}

export function enrichHighlight(h: RawHighlight): EnrichedHighlight {
  const win = computeClipWindow(h.ytSeconds, h.type, h.startSec, h.endSec);
  return {
    ...h,
    type: normalizeHighlightType(h.type),
    ytVideoId: (h.ytVideoId || '').trim(),
    ytSeconds: Math.max(0, Math.floor(Number(h.ytSeconds) || 0)),
    created_at: h.created_at || new Date().toISOString(),
    startSec: win.startSec,
    endSec: win.endSec,
    durationSec: win.durationSec,
  };
}

export function deoverlapHighlightWindows(list: EnrichedHighlight[]): EnrichedHighlight[] {
  if (list.length <= 1) return list;
  const sorted = list
    .map((h, origIdx) => ({ h: { ...h }, origIdx }))
    .sort((a, b) => a.h.startSec - b.h.startSec || a.h.ytSeconds - b.h.ytSeconds || a.origIdx - b.origIdx);

  for (let i = 0; i < sorted.length - 1; i++) {
    const cur = sorted[i].h;
    const nxt = sorted[i + 1].h;
    if (!cur.ytVideoId || !nxt.ytVideoId || cur.ytVideoId !== nxt.ytVideoId) continue;
    if (cur.endSec > nxt.startSec) {
      // Split at the midpoint between the two moment timestamps so neither clip bleeds into the other
      const mid = Math.round((cur.ytSeconds + nxt.ytSeconds) / 2);
      const minEnd = cur.startSec + 4;
      const clampedMid = Math.max(minEnd, Math.min(nxt.endSec - 4, mid));
      if (clampedMid >= minEnd && nxt.endSec - clampedMid >= 4) {
        cur.endSec = clampedMid;
        cur.durationSec = Math.max(1, cur.endSec - cur.startSec);
        nxt.startSec = clampedMid;
        nxt.durationSec = Math.max(1, nxt.endSec - nxt.startSec);
      }
    }
  }

  return sorted.sort((a, b) => a.origIdx - b.origIdx).map((x) => x.h);
}

export function summarizeHighlights(list: EnrichedHighlight[]) {
  let sixes = 0;
  let fours = 0;
  let wickets = 0;
  let extras = 0;
  let totalDurationSec = 0;
  let playableClips = 0;

  for (const h of list) {
    if (h.type === '6') sixes++;
    else if (h.type === '4') fours++;
    else if (h.type === 'W') wickets++;
    else extras++;
    if (h.ytVideoId) {
      playableClips++;
      totalDurationSec += h.durationSec;
    }
  }

  return { sixes, fours, wickets, extras, playableClips, totalDurationSec };
}
