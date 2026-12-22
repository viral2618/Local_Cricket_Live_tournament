'use client';

import { useEffect } from 'react';
import { addUiBreadcrumb, initSentry, isSentryEnabled } from '@/lib/sentry';

/**
 * Initializes Sentry on the client when NEXT_PUBLIC_SENTRY_DSN is set and
 * records readable UI click breadcrumbs (button labels, links, tabs) for instant debugging.
 */
export default function SentryBootstrap() {
  useEffect(() => {
    if (!isSentryEnabled()) return;
    initSentry();

    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const el = target?.closest('button, a, [role="button"], [role="tab"]') as HTMLElement | null;
      if (!el) return;
      const label = (
        el.getAttribute('aria-label') ||
        el.getAttribute('data-tour') ||
        el.textContent ||
        ''
      )
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 80);
      const href = el.getAttribute('href') || undefined;
      if (!label && !href) return;
      addUiBreadcrumb(`${el.tagName.toLowerCase()}: ${label || href}`, {
        path: window.location.pathname,
        ...(href ? { href } : {}),
      });
    };

    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  return null;
}
