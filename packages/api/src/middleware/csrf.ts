import { Request, Response, NextFunction } from 'express';

const ALLOWED_ORIGINS = [
  process.env.WEB_URL,
  'http://localhost:3000',
  'http://localhost:3001',
].filter(Boolean) as string[];

function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  if (process.env.NODE_ENV === 'production' && origin.endsWith('.vercel.app')) return true;
  if (origin.startsWith('exp://') || origin.startsWith('exps://')) return true;
  return false;
}

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];

/**
 * CSRF protection using the "custom request header" mitigation (OWASP).
 * Browsers cannot set custom headers cross-origin without a preflight,
 * so any request with a Bearer token, an allowed origin, or
 * X-Requested-With is considered safe.
 */
export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  if (SAFE_METHODS.includes(req.method)) return next();

  const origin = req.headers['origin'];
  const xRequested = req.headers['x-requested-with'];

  if (req.headers['authorization']?.startsWith('Bearer ')) return next();
  if (origin && isOriginAllowed(origin)) return next();
  if (xRequested === 'XMLHttpRequest') return next();

  return res.status(403).json({ error: 'CSRF check failed' });
}
