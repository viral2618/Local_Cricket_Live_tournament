import type { Request } from 'express';

const FALLBACK_WEB_URL = 'http://localhost:3000';

function trim(url: string): string {
  return url.replace(/\/+$/, '');
}

// WEB_URL is the canonical site for anything outside a browser (mobile app,
// cron, scripts). EXTRA_ORIGINS can whitelist more web domains for previews.
function linkOrigins(): string[] {
  return [
    process.env.WEB_URL,
    ...(process.env.EXTRA_ORIGINS ? process.env.EXTRA_ORIGINS.split(',') : []),
  ]
    .filter(Boolean)
    .map((url) => trim(url as string));
}

// Links in emails must open the site the person actually signed up on.
// When a browser posts signup from an allowed domain we use that origin;
// anything else (mobile app, curl) falls back to WEB_URL. localhost is only
// used when WEB_URL itself is localhost, so a deployed API never emails
// localhost links.
export function webBaseUrl(req?: Request): string {
  const origin = req?.get('origin');
  if (origin) {
    const clean = trim(origin);
    if (linkOrigins().includes(clean)) return clean;
  }
  return trim(process.env.WEB_URL || FALLBACK_WEB_URL);
}
