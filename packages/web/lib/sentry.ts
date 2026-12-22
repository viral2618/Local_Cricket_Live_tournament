'use client';

import * as Sentry from '@sentry/browser';

let initialized = false;

export function isSentryEnabled(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN?.trim());
}

export function initSentry(): void {
  if (typeof window === 'undefined' || initialized) return;
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();
  if (!dsn) return;

  initialized = true;
  try {
    Sentry.init({
      dsn,
      environment: process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.NODE_ENV || 'production',
      tracesSampleRate: 0.1,
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 1.0,
      integrations: [
        Sentry.browserTracingIntegration(),
        Sentry.replayIntegration({
          maskAllText: false,
          blockAllMedia: true,
        }),
      ],
      beforeSend(event) {
        // Ignore noisy browser extension / WebSocket HMR errors in preview iframes
        const msg = event.exception?.values?.[0]?.value || '';
        if (/ResizeObserver loop|Non-Error promise rejection|ws.*hmr/i.test(msg)) {
          return null;
        }
        return event;
      },
    });
  } catch (err) {
    console.warn('[Sentry] init skipped:', err);
  }
}

export function captureWebError(error: unknown, context?: Record<string, unknown>): void {
  if (!isSentryEnabled()) return;
  try {
    if (!initialized) initSentry();
    Sentry.captureException(error, context ? { extra: context } : undefined);
  } catch {}
}

export function addUiBreadcrumb(message: string, data?: Record<string, unknown>): void {
  if (!isSentryEnabled() || !initialized) return;
  try {
    Sentry.addBreadcrumb({
      category: 'ui.click',
      level: 'info',
      message,
      data,
    });
  } catch {}
}
