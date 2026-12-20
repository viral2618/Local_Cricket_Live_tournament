export const FROST_KEY = 'gc-frost';

function isLowEndDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2) return true;
  if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 2) return true;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
  return false;
}

/** Read saved Winter Frost preference (auto-disables on low-end devices unless explicitly enabled). */
export function readFrost(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const saved = localStorage.getItem(FROST_KEY);
    if (saved === 'off') return false;
    if (saved === 'on') return true;
    return !isLowEndDevice();
  } catch {
    return !isLowEndDevice();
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
