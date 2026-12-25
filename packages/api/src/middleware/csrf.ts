import { Request, Response, NextFunction } from 'express';

const ALLOWED_ORIGINS = [
  process.env.WEB_URL,
  process.env.APP_URL,
  'http://localhost:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3000',
  ...(process.env.EXTRA_ORIGINS ? process.env.EXTRA_ORIGINS.split(',').map((s) => s.trim()) : []),
]
  .filter(Boolean)
  .map((s) => (s as string).trim().replace(/\/+$/, ''));

function isSameHostOrigin(origin: string, req: Request): boolean {
  try {
    const o = new URL(origin);
    const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase();
    const hostHeader = String(req.headers['host'] || '').trim().toLowerCase();
    const expectedHost = forwardedHost || hostHeader;
    if (!expectedHost) return false;
    return o.host.toLowerCase() === expectedHost;
  } catch {
    return false;
  }
}

function isOriginAllowed(origin: string | undefined, req: Request): boolean {
  if (!origin) return true;
  const clean = origin.trim().replace(/\/+$/, '');
  if (ALLOWED_ORIGINS.includes(clean)) return true;
  if (clean.startsWith('exp://') || clean.startsWith('exps://')) return true;
  if (isSameHostOrigin(clean, req)) return true;
  return false;
}

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/**
 * CSRF protection using exact-origin allowlisting + Bearer token exemption.
 * Rejects untrusted cross-origin state-changing requests cleanly with 403.
 */
export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  if (SAFE_METHODS.includes(req.method)) return next();

  const origin = req.headers['origin'];

  if (req.headers['authorization']?.startsWith('Bearer ')) return next();
  if (origin && isOriginAllowed(origin, req)) return next();
  if (!origin && req.headers['x-requested-with'] === 'XMLHttpRequest') return next();

  return res.status(403).json({ error: 'CSRF check failed' });
}
