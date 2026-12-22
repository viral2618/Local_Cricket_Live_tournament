import * as Sentry from '@sentry/node';

let initialized = false;

export function isApiSentryEnabled(): boolean {
  return Boolean(process.env.SENTRY_DSN?.trim());
}

export function initApiSentry(): void {
  if (initialized) return;
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn) return;

  initialized = true;
  try {
    Sentry.init({
      dsn,
      environment: process.env.NODE_ENV || 'production',
      tracesSampleRate: 0.1,
    });
    console.log('[Sentry] API error monitoring active');
  } catch (e: any) {
    console.warn('[Sentry] API init failed:', e?.message || e);
  }
}

export function captureApiError(
  error: unknown,
  context?: { method?: string; url?: string; extra?: Record<string, unknown> },
): void {
  if (!isApiSentryEnabled() || !initialized) return;
  try {
    Sentry.withScope((scope) => {
      if (context?.method) scope.setTag('http.method', context.method);
      if (context?.url) scope.setTag('http.url', context.url.slice(0, 120));
      if (context?.extra) scope.setExtras(context.extra);
      Sentry.captureException(error);
    });
  } catch {}
}
