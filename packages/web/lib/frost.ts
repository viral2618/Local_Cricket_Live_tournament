export const FROST_KEY = 'gc-frost';

/** Read saved Winter Frost preference (defaults to enabled). */
export function readFrost(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return localStorage.getItem(FROST_KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Persist and immediately apply the Winter Frost preference site-wide via data-frost. */
export function applyFrost(enabled: boolean): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.frost = enabled ? 'on' : 'off';
  }
  try {
    localStorage.setItem(FROST_KEY, enabled ? 'on' : 'off');
    window.dispatchEvent(new CustomEvent('gc-frost-change', { detail: enabled }));
  } catch {
    /* private browsing / storage unavailable */
  }
}
