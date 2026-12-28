export type PerfTier = 'high' | 'low';

interface NavigatorWithHints extends Navigator {
  deviceMemory?: number;
  connection?: {
    saveData?: boolean;
    effectiveType?: string;
  };
}

/**
 * Detects whether the current device/network falls into the low-end budget tier
 * (3-4 GB RAM devices, <= 2 CPU cores, <= 4-core Androids, Save-Data / 2G-3G, or reduced-motion).
 * Capable devices (iPhones, modern Androids, desktops on normal networks) always return false ('high').
 */
export function detectLowEndPerf(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const nav = navigator as NavigatorWithHints;
  if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4) return true;
  if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 2) return true;
  if (
    typeof nav.hardwareConcurrency === 'number' &&
    nav.hardwareConcurrency <= 4 &&
    /Android/i.test(nav.userAgent || '')
  ) {
    return true;
  }
  const conn = nav.connection;
  if (conn) {
    if (conn.saveData === true) return true;
    const et = String(conn.effectiveType || '').toLowerCase();
    if (et === 'slow-2g' || et === '2g' || et === '3g') return true;
  }
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
  return false;
}

/** Returns true strictly when running on a low-end / constrained device (never on capable phones/desktops). */
export function isLowEndPerf(): boolean {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.perf;
    if (attr === 'low') return true;
    if (attr === 'high') return false;
  }
  return detectLowEndPerf();
}

/** True when the browser signals Save-Data or slow cellular connectivity (slow-2g / 2g / 3g). */
export function isConstrainedNetwork(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as NavigatorWithHints).connection;
  if (!conn) return false;
  if (conn.saveData === true) return true;
  const et = String(conn.effectiveType || '').toLowerCase();
  return et === 'slow-2g' || et === '2g' || et === '3g';
}

/** Returns capableMs on normal/capable devices, and lowEndMs strictly on low-end devices. */
export function getAdaptivePollMs(capableMs: number, lowEndMs: number): number {
  return isLowEndPerf() ? lowEndMs : capableMs;
}
