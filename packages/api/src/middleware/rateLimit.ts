import type { Request, Response, NextFunction } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyPrefix?: string;
  maxTrackedKeys?: number;
  message?: string;
}

const allStores: Map<string, Bucket>[] = [];

// Periodic cleanup across all stores every 2 minutes to prevent unbounded memory growth
setInterval(() => {
  const now = Date.now();
  for (const store of allStores) {
    for (const [key, bucket] of store.entries()) {
      if (now >= bucket.resetAt) store.delete(key);
    }
  }
}, 120_000).unref();

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  const first = Array.isArray(fwd) ? fwd[0] : (fwd || '');
  const candidate = first.split(',')[0].trim();
  return candidate || req.ip || req.socket?.remoteAddress || 'unknown';
}

export function createRateLimiter(opts: RateLimitOptions) {
  const store = new Map<string, Bucket>();
  allStores.push(store);
  const maxTracked = opts.maxTrackedKeys ?? 5000;

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = getClientIp(req);
    const key = opts.keyPrefix ? `${opts.keyPrefix}:${ip}` : ip;
    const now = Date.now();

    let bucket = store.get(key);
    if (!bucket || now >= bucket.resetAt) {
      if (store.size >= maxTracked) {
        const oldest = store.keys().next().value;
        if (oldest !== undefined) store.delete(oldest);
      }
      bucket = { count: 1, resetAt: now + opts.windowMs };
      store.set(key, bucket);
      return next();
    }

    bucket.count += 1;
    if (bucket.count > opts.max) {
      const retrySec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        error: opts.message || 'Too many requests, please wait a moment and try again.',
        retryAfterSec: retrySec,
      });
    }

    next();
  };
}
