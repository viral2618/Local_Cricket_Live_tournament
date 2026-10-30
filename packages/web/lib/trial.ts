/* 24-hour free pass, Hotstar-style: guests browse and watch free for a day,
   then the app asks them to sign in. Soft gate — browsing never blocks,
   only watching does once the pass is over.
   The start timestamp lives in BOTH localStorage and a cookie, and the
   oldest of the two wins, so clearing one storage does not reset the trial. */

const LS_KEY = 'gc_trial_start';
const CK_KEY = 'gc_trial';

export const TRIAL_MS = 24 * 60 * 60 * 1000;
export const TRIAL_NUDGE_MS = 2 * 60 * 60 * 1000; // show the countdown chip in the last 2h

let cachedStart: number | null = null;

function readCookie(name: string): number {
  if (typeof document === 'undefined') return NaN;
  const hit = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`));
  return hit ? Number(decodeURIComponent(hit.slice(name.length + 1))) : NaN;
}

function writeCookie(start: number) {
  document.cookie = `${CK_KEY}=${start}; max-age=31536000; path=/; samesite=lax`;
}

/* first visit timestamp, recovering the oldest record across both stores */
export function trialStart(): number {
  if (cachedStart != null) return cachedStart;

  const now = Date.now();
  let start = now;

  if (typeof window !== 'undefined') {
    const ls = Number(window.localStorage.getItem(LS_KEY));
    const ck = readCookie(CK_KEY);
    const seen = [ls, ck].filter((n) => Number.isFinite(n) && n > 0);
    if (seen.length) start = Math.min(...seen);

    window.localStorage.setItem(LS_KEY, String(start));
    writeCookie(start);
  }

  cachedStart = start;
  return start;
}

export function trialMsLeft(): number {
  return Math.max(0, trialStart() + TRIAL_MS - Date.now());
}

export function trialExpired(): boolean {
  return trialMsLeft() <= 0;
}

export function formatTrialLeft(ms: number): string {
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}
