'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

const RAW_API_URL = (process.env.NEXT_PUBLIC_API_URL || '').trim();
const IS_PLACEHOLDER_API = /your-api\.up\.railway\.app|yourdomain\.com/i.test(RAW_API_URL);
const API_BASE = !IS_PLACEHOLDER_API && RAW_API_URL ? RAW_API_URL.replace(/\/+$/, '') : '';

function detectDevice(): 'mobile' | 'tablet' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth;
  if (w < 640) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

function detectReferrerBucket(): 'direct' | 'internal' | 'search' | 'social' | 'external' {
  if (typeof document === 'undefined' || !document.referrer) return 'direct';
  try {
    const refHost = new URL(document.referrer).hostname.toLowerCase();
    const curHost = window.location.hostname.toLowerCase();
    if (!refHost || refHost === curHost) return 'internal';
    if (/google|bing|duckduckgo|yahoo|brave/.test(refHost)) return 'search';
    if (/instagram|facebook|twitter|x\.com|t\.co|whatsapp|youtube|reddit|linkedin/.test(refHost)) return 'social';
    return 'external';
  } catch {
    return 'direct';
  }
}

export default function TelemetryTracker() {
  const pathname = usePathname();
  const lastPathRef = useRef<string>('');

  useEffect(() => {
    if (!pathname) return;
    if (pathname.startsWith('/dev') || pathname.startsWith('/api') || pathname.startsWith('/auth/')) return;
    if (lastPathRef.current === pathname) return;
    lastPathRef.current = pathname;

    const theme =
      typeof document !== 'undefined' && document.documentElement.dataset.theme === 'daylight'
        ? 'daylight'
        : 'dark';

    const payload = JSON.stringify({
      path: pathname,
      device: detectDevice(),
      theme,
      referrer: detectReferrerBucket(),
    });

    const url = `${API_BASE}/api/telemetry/pageview`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([payload], { type: 'application/json' });
        if (navigator.sendBeacon(url, blob)) return;
      }
      void fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    } catch {
      // ignore tracking errors
    }
  }, [pathname]);

  return null;
}
