import crypto from 'crypto';
import os from 'os';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import sharp from 'sharp';
import rateLimit from 'express-rate-limit';
import { v2 as cloudinary } from 'cloudinary';
import { Router, Request, Response, NextFunction } from 'express';
import { supabase, isSupabaseConfigured } from '../services/supabase';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { getJwtSecret } from '../services/jwtSecret';
import { getRedis, isRedisConfigured, isRedisConnected } from '../notifications/redis';
import { getWatchdogSnapshot, getLastErrorSample } from '../services/watchdog';
import { isEmailConfigured } from '../services/email';
import { fetchSentryIssues, isSentryApiConfigured } from '../services/sentryProxy';
import { kickDevRoom } from '../services/socketHub';
import {
  APP_LABELS,
  getErrorGroups,
  getIssuesSnapshot,
  getStructuredLogs,
  getTelemetrySeries,
  getTrafficAnalytics,
  parseTimeRange,
  pushLog,
  recordChangeEvent,
  recordPageview,
  touchViewerSample,
} from '../services/telemetry';

interface SocketStatsProvider {
  getConnectedClients: () => number;
  getMatchViewerMap: () => Record<string, number>;
  getLiveMatchMeta?: () => Array<{ matchId: string; title?: string; viewers: number }>;
}

let socketStatsProvider: SocketStatsProvider = {
  getConnectedClients: () => 0,
  getMatchViewerMap: () => ({}),
  getLiveMatchMeta: () => [],
};

export function setDevSocketStatsProvider(provider: SocketStatsProvider) {
  socketStatsProvider = provider;
}

const DEV_JWT_ISSUER = 'gullycast-dev';
const DEV_JWT_AUDIENCE = 'gullycast-dev-console';
const DEV_TOKEN_TTL_SEC = 2 * 60 * 60; // 2 hours
const MAX_PASSCODE_FAILS = 5;
const LOCKOUT_TTL_SEC = 15 * 60;
const ACTIVE_SESSION_KEY = 'gc:dev:active_session_jti';
const UPI_ID_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z]{2,32}$/;

// Dedicated layered rate limiters (zero extra load, strict brute-force & scrape protection)
const devStatusLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many status checks. Please wait a minute.' },
});

const devUnlockLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 6,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many unlock attempts. Please wait 15 minutes.' },
});

const devReadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit hit. Auto-refresh slowed to protect the server.' },
});

const devWriteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many settings updates. Please wait a few minutes.' },
});

const qrUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (allowed.includes(file.mimetype)) return cb(null, true);
    cb(new Error('Only PNG, JPG, or WebP images are allowed (max 2MB).'));
  },
});

// Tiny 20s in-memory cache for DB-backed read views so repeated refreshes put ~0% load on Supabase
const viewCache = new Map<string, { ts: number; data: any }>();
const VIEW_CACHE_TTL_MS = 20_000;

function getCached(key: string): any | null {
  const hit = viewCache.get(key);
  if (!hit || Date.now() - hit.ts > VIEW_CACHE_TTL_MS) return null;
  return hit.data;
}

function setCached(key: string, data: any) {
  viewCache.set(key, { ts: Date.now(), data });
  if (viewCache.size > 20) {
    const oldest = viewCache.keys().next().value;
    if (oldest) viewCache.delete(oldest);
  }
}

function applyDevSecurityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
}

function getConfiguredDeveloperEmail(): string {
  return String(process.env.DEVELOPER_EMAIL || '').trim().toLowerCase();
}

function getConfiguredPasscode(): string {
  return String(process.env.DEVELOPER_PASSCODE || '').trim();
}

function timingSafeStringMatch(input: string, expected: string): boolean {
  const hA = crypto.createHash('sha256').update(input, 'utf8').digest();
  const hB = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(hA, hB);
}

function getDevSigningSecret(): string {
  const base = String(process.env.JWT_SECRET || '').trim();
  const pass = getConfiguredPasscode();
  return crypto.createHash('sha256').update(`${base}:dev-console:${pass}`).digest('hex');
}

function getUaHash(req: Request): string {
  return crypto
    .createHash('sha256')
    .update(String(req.headers['user-agent'] || 'unknown').slice(0, 128))
    .digest('hex')
    .slice(0, 16);
}

function getLockoutKey(req: AuthRequest): string {
  const ip = String(req.ip || req.socket.remoteAddress || 'unknown').replace(/[^a-zA-Z0-9.:_-]/g, '');
  const email = String(req.user?.email || 'anon').toLowerCase().replace(/[^a-z0-9@._-]/g, '');
  const digest = crypto.createHash('sha256').update(`${ip}|${email}`).digest('hex').slice(0, 24);
  return `gc:dev:lock:${digest}`;
}

function isCloudinaryReady(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim(),
  );
}

async function uploadQrImageBuffer(buffer: Buffer): Promise<{ url: string; storage: 'cloudinary' | 'inline' }> {
  // Re-encode strictly via sharp to strip metadata & block polyglot/SVG payloads
  const webpBuffer = await sharp(buffer)
    .rotate()
    .resize({ width: 720, height: 720, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();

  if (isCloudinaryReady()) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
    const uploaded = await new Promise<{ url: string }>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: 'cricket-live/settings',
          resource_type: 'image',
          format: 'webp',
          public_id: 'gullycast-upi-qr',
          overwrite: true,
        },
        (err, result) => (err || !result ? reject(err || new Error('Upload failed')) : resolve({ url: result.secure_url })),
      );
      stream.end(webpBuffer);
    });
    return { url: uploaded.url, storage: 'cloudinary' };
  }

  if (webpBuffer.length > 350 * 1024) {
    throw new Error('QR image is too large after compression. Please upload a cleaner cropped QR image.');
  }
  return { url: `data:image/webp;base64,${webpBuffer.toString('base64')}`, storage: 'inline' };
}

function writeAudit(actor: string, action: string, target: string, detail: string) {
  if (!isSupabaseConfigured) return;
  void supabase
    .from('audit_logs')
    .insert({ actor, action, target, detail })
    .then(({ error }) => {
      if (error) console.warn('[DevConsole] audit insert failed:', error.message);
    });
}

// Single-session tracker (memory + Redis mirror so only ONE dev session works at any instant)
let memActiveJti = '';

async function setActiveSessionJti(jti: string) {
  memActiveJti = jti;
  await getRedis().set(ACTIVE_SESSION_KEY, jti, 'EX', DEV_TOKEN_TTL_SEC).catch(() => {});
}

async function getActiveSessionJti(): Promise<string> {
  const fromRedis = await getRedis().get(ACTIVE_SESSION_KEY).catch(() => null);
  return fromRedis || memActiveJti;
}

async function clearActiveSessionJti() {
  memActiveJti = '';
  await getRedis().del(ACTIVE_SESSION_KEY).catch(() => {});
}

function requireDeveloperIdentity(req: AuthRequest, res: Response, next: NextFunction) {
  const configuredEmail = getConfiguredDeveloperEmail();
  if (!configuredEmail) {
    return res.status(503).json({
      error: 'Developer console email gate is not configured on the server.',
      code: 'DEV_EMAIL_UNCONFIGURED',
    });
  }
  const userEmail = String(req.user?.email || '').trim().toLowerCase();
  if (!userEmail || !timingSafeStringMatch(userEmail, configuredEmail)) {
    return res.status(403).json({ error: 'Access denied.' });
  }
  next();
}

async function requireDevSession(req: AuthRequest, res: Response, next: NextFunction) {
  const configuredPass = getConfiguredPasscode();
  if (!configuredPass) {
    return res.status(503).json({
      error: 'Developer passcode is not configured on the server.',
      code: 'DEV_PASSCODE_UNCONFIGURED',
    });
  }
  const rawToken = String(req.headers['x-dev-token'] || '').trim();
  if (!rawToken) {
    return res.status(401).json({ error: 'Developer passcode unlock required.', code: 'DEV_UNLOCK_REQUIRED' });
  }
  try {
    const payload = jwt.verify(rawToken, getDevSigningSecret(), {
      algorithms: ['HS256'],
      issuer: DEV_JWT_ISSUER,
      audience: DEV_JWT_AUDIENCE,
    }) as { purpose?: string; sub?: string; email?: string; jti?: string; ua?: string };

    if (
      payload.purpose !== 'dev_console' ||
      payload.sub !== req.user?.id ||
      String(payload.email || '').toLowerCase() !== String(req.user?.email || '').toLowerCase() ||
      !payload.jti
    ) {
      return res.status(401).json({ error: 'Developer session invalid.', code: 'DEV_UNLOCK_REQUIRED' });
    }

    // Enforce single active developer session — any previous device/tab is immediately revoked
    const activeJti = await getActiveSessionJti();
    if (!activeJti || activeJti !== payload.jti) {
      return res.status(401).json({
        error: 'Session replaced or locked (only 1 active developer session allowed).',
        code: 'DEV_SESSION_REPLACED',
      });
    }

    // Lightweight User-Agent binding check
    if (payload.ua && payload.ua !== getUaHash(req)) {
      return res.status(401).json({ error: 'Device signature changed. Please unlock again.', code: 'DEV_UNLOCK_REQUIRED' });
    }

    next();
  } catch {
    return res.status(401).json({ error: 'Developer session expired. Please unlock again.', code: 'DEV_UNLOCK_REQUIRED' });
  }
}

export async function isValidDevSessionRequest(req: AuthRequest): Promise<boolean> {
  const configuredEmail = getConfiguredDeveloperEmail();
  const configuredPass = getConfiguredPasscode();
  if (!configuredEmail || !configuredPass) return false;
  const userEmail = String(req.user?.email || '').trim().toLowerCase();
  if (!userEmail || !timingSafeStringMatch(userEmail, configuredEmail)) return false;
  const rawToken = String(req.headers['x-dev-token'] || '').trim();
  if (!rawToken) return false;
  try {
    const payload = jwt.verify(rawToken, getDevSigningSecret(), {
      algorithms: ['HS256'],
      issuer: DEV_JWT_ISSUER,
      audience: DEV_JWT_AUDIENCE,
    }) as { purpose?: string; sub?: string; email?: string; jti?: string; ua?: string };

    if (
      payload.purpose !== 'dev_console' ||
      payload.sub !== req.user?.id ||
      String(payload.email || '').toLowerCase() !== userEmail ||
      !payload.jti
    ) {
      return false;
    }

    const activeJti = await getActiveSessionJti();
    if (!activeJti || activeJti !== payload.jti) return false;
    if (payload.ua && payload.ua !== getUaHash(req)) return false;
    return true;
  } catch {
    return false;
  }
}

// ── Public anonymous pageview beacon router (zero PII, zero DB load) ──
export const telemetryBeaconRouter = Router();

telemetryBeaconRouter.post('/pageview', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const recorded = recordPageview({
    path: body.path,
    device: body.device,
    theme: body.theme,
    referrer: body.referrer,
  });
  return res.status(recorded ? 204 : 200).end();
});

// ── Double-gated, single-session Developer Console router ──
export const devConsoleRouter = Router();
devConsoleRouter.use(applyDevSecurityHeaders);

// Lightweight boolean check for showing the /dev shortcut strictly to the developer account
devConsoleRouter.get('/access', devStatusLimiter, authMiddleware, (req: AuthRequest, res: Response) => {
  const configuredEmail = getConfiguredDeveloperEmail();
  const userEmail = String(req.user?.email || '').trim().toLowerCase();
  const isDeveloper = Boolean(
    configuredEmail && userEmail && timingSafeStringMatch(userEmail, configuredEmail),
  );
  return res.json({ isDeveloper });
});

// Gate 1 status check
devConsoleRouter.get('/status', devStatusLimiter, authMiddleware, async (req: AuthRequest, res: Response) => {
  const configuredEmail = getConfiguredDeveloperEmail();
  const configuredPass = getConfiguredPasscode();
  const userEmail = String(req.user?.email || '').trim().toLowerCase();
  const isDeveloperEmail = Boolean(
    configuredEmail && userEmail && timingSafeStringMatch(userEmail, configuredEmail),
  );

  if (!configuredEmail || !configuredPass) {
    return res.json({
      configured: false,
      emailConfigured: Boolean(configuredEmail),
      passcodeConfigured: Boolean(configuredPass),
      isDeveloperEmail,
      unlocked: false,
    });
  }

  if (!isDeveloperEmail) {
    return res.status(403).json({
      configured: true,
      emailConfigured: true,
      passcodeConfigured: true,
      isDeveloperEmail: false,
      unlocked: false,
      error: 'Access denied.',
    });
  }

  let unlocked = false;
  const rawToken = String(req.headers['x-dev-token'] || '').trim();
  if (rawToken) {
    try {
      const payload = jwt.verify(rawToken, getDevSigningSecret(), {
        algorithms: ['HS256'],
        issuer: DEV_JWT_ISSUER,
        audience: DEV_JWT_AUDIENCE,
      }) as { purpose?: string; sub?: string; email?: string; jti?: string; ua?: string };
      const activeJti = await getActiveSessionJti();
      unlocked =
        payload.purpose === 'dev_console' &&
        payload.sub === req.user?.id &&
        String(payload.email || '').toLowerCase() === userEmail &&
        Boolean(payload.jti && activeJti && payload.jti === activeJti) &&
        (!payload.ua || payload.ua === getUaHash(req));
    } catch {
      unlocked = false;
    }
  }

  return res.json({
    configured: true,
    emailConfigured: true,
    passcodeConfigured: true,
    isDeveloperEmail: true,
    unlocked,
  });
});

// Gate 2 unlock — single active session, constant-time compare, brute-force lockout + IP limiter
devConsoleRouter.post('/unlock', devUnlockLimiter, authMiddleware, requireDeveloperIdentity, async (req: AuthRequest, res: Response) => {
  const configuredPass = getConfiguredPasscode();
  if (!configuredPass) {
    return res.status(503).json({
      error: 'DEVELOPER_PASSCODE is not configured on the server.',
      code: 'DEV_PASSCODE_UNCONFIGURED',
    });
  }

  const redis = getRedis();
  const lockKey = getLockoutKey(req);
  const rawLock = await redis.get(lockKey).catch(() => null);
  let failCount = 0;
  let lockedUntil = 0;
  if (rawLock) {
    try {
      const parsed = JSON.parse(rawLock);
      failCount = Number(parsed?.fails || 0);
      lockedUntil = Number(parsed?.lockedUntil || 0);
    } catch {}
  }

  if (lockedUntil > Date.now()) {
    const retrySec = Math.max(1, Math.ceil((lockedUntil - Date.now()) / 1000));
    return res.status(429).json({
      error: `Too many wrong passcodes. Locked for ${Math.ceil(retrySec / 60)} min.`,
      retryAfterSec: retrySec,
    });
  }

  const submitted = String(req.body?.passcode ?? '');
  if (!submitted || !timingSafeStringMatch(submitted, configuredPass)) {
    const nextFails = failCount + 1;
    const isLocked = nextFails >= MAX_PASSCODE_FAILS;
    const nextState = {
      fails: isLocked ? 0 : nextFails,
      lockedUntil: isLocked ? Date.now() + LOCKOUT_TTL_SEC * 1000 : 0,
    };
    await redis.set(lockKey, JSON.stringify(nextState), 'EX', LOCKOUT_TTL_SEC).catch(() => {});
    pushLog({
      level: 'warn',
      source: 'system',
      route: '/api/dev/unlock',
      status: isLocked ? 429 : 401,
      message: isLocked
        ? 'Developer console locked after 5 failed passcode attempts'
        : `Developer passcode rejected (${nextFails}/${MAX_PASSCODE_FAILS})`,
    });
    return res.status(isLocked ? 429 : 401).json({
      error: isLocked
        ? 'Too many wrong passcodes. Locked for 15 minutes.'
        : `Invalid passcode. ${MAX_PASSCODE_FAILS - nextFails} attempt(s) left.`,
      attemptsLeft: isLocked ? 0 : MAX_PASSCODE_FAILS - nextFails,
    });
  }

  await redis.del(lockKey).catch(() => {});
  const jti = crypto.randomBytes(16).toString('hex');
  await setActiveSessionJti(jti);
  // Immediately kick any previous live socket session so single-session lock is instant
  kickDevRoom('Session replaced by a new developer unlock.');

  const expiresAt = Date.now() + DEV_TOKEN_TTL_SEC * 1000;
  const devToken = jwt.sign(
    {
      purpose: 'dev_console',
      sub: req.user!.id,
      email: req.user!.email.toLowerCase(),
      jti,
      ua: getUaHash(req),
    },
    getDevSigningSecret(),
    {
      algorithm: 'HS256',
      issuer: DEV_JWT_ISSUER,
      audience: DEV_JWT_AUDIENCE,
      expiresIn: DEV_TOKEN_TTL_SEC,
    },
  );

  pushLog({
    level: 'info',
    source: 'system',
    route: '/api/dev/unlock',
    status: 200,
    message: 'Developer session unlocked (single-session lock active)',
  });

  return res.json({ ok: true, devToken, expiresAt, singleSession: true });
});

export async function verifyDevSocketAccess(input: {
  authToken?: string;
  devToken?: string;
  userAgent?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const configuredEmail = getConfiguredDeveloperEmail();
  const configuredPass = getConfiguredPasscode();
  if (!configuredEmail || !configuredPass) {
    return { ok: false, error: 'Developer console is not configured.' };
  }
  const authToken = String(input.authToken || '').trim();
  const devToken = String(input.devToken || '').trim();
  if (!authToken || !devToken) {
    return { ok: false, error: 'Authentication required.' };
  }
  try {
    const authPayload = jwt.verify(authToken, getJwtSecret(), {
      algorithms: ['HS256'],
      issuer: 'cricket-live',
      audience: 'cricket-live-client',
    }) as { id?: string; email?: string };
    const authEmail = String(authPayload?.email || '').trim().toLowerCase();
    if (!authPayload?.id || !authEmail || !timingSafeStringMatch(authEmail, configuredEmail)) {
      return { ok: false, error: 'Access denied.' };
    }

    const devPayload = jwt.verify(devToken, getDevSigningSecret(), {
      algorithms: ['HS256'],
      issuer: DEV_JWT_ISSUER,
      audience: DEV_JWT_AUDIENCE,
    }) as { purpose?: string; sub?: string; email?: string; jti?: string; ua?: string };

    if (
      devPayload.purpose !== 'dev_console' ||
      devPayload.sub !== authPayload.id ||
      String(devPayload.email || '').toLowerCase() !== authEmail ||
      !devPayload.jti
    ) {
      return { ok: false, error: 'Developer session invalid.' };
    }

    const activeJti = await getActiveSessionJti();
    if (!activeJti || activeJti !== devPayload.jti) {
      return { ok: false, error: 'Session replaced or locked.' };
    }

    if (devPayload.ua) {
      const uaHash = crypto
        .createHash('sha256')
        .update(String(input.userAgent || 'unknown').slice(0, 128))
        .digest('hex')
        .slice(0, 16);
      if (devPayload.ua !== uaHash) {
        return { ok: false, error: 'Device signature changed.' };
      }
    }

    return { ok: true };
  } catch {
    return { ok: false, error: 'Developer session expired.' };
  }
}

export function buildDevLiveIssuesPayload() {
  const connectedClients = socketStatsProvider.getConnectedClients();
  touchViewerSample(connectedClients);
  const watchdog = getWatchdogSnapshot(connectedClients);
  const liveMatchIdsWithViewers = socketStatsProvider.getLiveMatchMeta
    ? socketStatsProvider.getLiveMatchMeta()
    : [];

  const snapshot = getIssuesSnapshot({
    ramPct: watchdog.memory.usedPct,
    swapPct: watchdog.memory.swapPct,
    connectedClients,
    liveMatchIdsWithViewers,
  });

  const cpus = Math.max(1, os.cpus()?.length || 1);
  const load1m = Math.round((os.loadavg()[0] || 0) * 100) / 100;
  const cpuPctApprox = Math.min(100, Math.round((load1m / cpus) * 100));
  const rssMb = Math.round(process.memoryUsage().rss / 1024 / 1024);

  return {
    ...snapshot,
    topHealth: {
      ramPct: watchdog.memory.usedPct,
      ramUsedMb: watchdog.memory.usedMb,
      ramTotalMb: watchdog.memory.totalMb,
      ramAvailableMb: watchdog.memory.availableMb,
      swapPct: watchdog.memory.swapPct,
      swapUsedMb: watchdog.memory.swapUsedMb,
      swapTotalMb: watchdog.memory.swapTotalMb,
      rssMb,
      load1m,
      cpuCount: cpus,
      cpuPctApprox,
      connectedClients,
      peakClients: watchdog.peakClients,
      uptimeSec: watchdog.uptimeSec,
      recent5xxCount: Math.max(watchdog.recent5xxCount, snapshot.health5m.s5xx),
    },
    services: {
      dbConfigured: isSupabaseConfigured,
      redisConnected: isRedisConnected(),
      redisConfigured: isRedisConfigured(),
      emailConfigured: isEmailConfigured(),
      sentryDsnConfigured: Boolean((process.env.SENTRY_DSN || '').trim()),
      sentryWebDsnConfigured: Boolean((process.env.NEXT_PUBLIC_SENTRY_DSN || '').trim()),
      sentryApiConfigured: isSentryApiConfigured(),
    },
  };
}

// Require Gate 1 + Gate 2 + single active session on every route below
devConsoleRouter.use(authMiddleware, requireDeveloperIdentity, requireDevSession);

// POST /api/dev/lock — explicitly revoke active session on server
devConsoleRouter.post('/lock', async (_req: AuthRequest, res: Response) => {
  await clearActiveSessionJti();
  kickDevRoom('Developer console locked.');
  return res.json({ ok: true });
});

// GET /api/dev/issues — PRIMARY ultra-light home endpoint (ZERO DB queries!)
devConsoleRouter.get('/issues', devReadLimiter, (_req: Request, res: Response) => {
  return res.json(buildDevLiveIssuesPayload());
});

// GET /api/dev/overview?range=1h (lazy-loaded only when user opens Charts tab)
devConsoleRouter.get('/overview', devReadLimiter, async (req: Request, res: Response) => {
  try {
    const range = parseTimeRange(req.query.range, '1h');
    const cacheKey = `overview:${range}`;
    const cached = getCached(cacheKey);
    if (cached) return res.json(cached);

    const connectedClients = socketStatsProvider.getConnectedClients();
    touchViewerSample(connectedClients);
    const viewerMap = socketStatsProvider.getMatchViewerMap();
    const watchdog = getWatchdogSnapshot(connectedClients);
    const series = getTelemetrySeries(range);
    const traffic = getTrafficAnalytics(range);
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    const [usersRes, new24hRes, new7dRes, matchesRes, sentry] = await Promise.all([
      isSupabaseConfigured
        ? supabase.from('users').select('id', { count: 'exact', head: true })
        : Promise.resolve({ count: 0 }),
      isSupabaseConfigured
        ? supabase.from('users').select('id', { count: 'exact', head: true }).gte('created_at', dayAgo)
        : Promise.resolve({ count: 0 }),
      isSupabaseConfigured
        ? supabase.from('users').select('id', { count: 'exact', head: true }).gte('created_at', weekAgo)
        : Promise.resolve({ count: 0 }),
      isSupabaseConfigured
        ? supabase.from('matches').select('id, status')
        : Promise.resolve({ data: [] as any[] }),
      fetchSentryIssues(),
    ]);

    const matchRows = (matchesRes as any)?.data || [];
    const activeMatchViewers = Object.values(viewerMap).reduce((sum, v) => sum + (Number(v) || 0), 0);

    const payload = {
      range,
      labels: APP_LABELS,
      generatedAt: new Date().toISOString(),
      watchdog: {
        ...watchdog,
        activeMatchViewers,
        lastErrorSample: getLastErrorSample(),
      },
      services: {
        dbConfigured: isSupabaseConfigured,
        redisConfigured: isRedisConfigured(),
        redisConnected: isRedisConnected(),
        emailConfigured: isEmailConfigured(),
        sentryDsnConfigured: Boolean((process.env.SENTRY_DSN || '').trim()),
        sentryApiConfigured: isSentryApiConfigured(),
        devApprovalConfigured: Boolean(getConfiguredDeveloperEmail() && isEmailConfigured()),
      },
      kpis: {
        totalUsers: Number((usersRes as any)?.count || 0),
        newUsers24h: Number((new24hRes as any)?.count || 0),
        newUsers7d: Number((new7dRes as any)?.count || 0),
        connectedClients,
        peakClients: watchdog.peakClients,
        liveMatches: matchRows.filter((m: any) => m.status === 'live').length,
        upcomingMatches: matchRows.filter((m: any) => m.status === 'upcoming').length,
        totalMatches: matchRows.length,
        totalPageviews: traffic.totalPageviews,
        windowPageviews: series.totals.pageviews,
        sentryUnresolvedCount: sentry.status === 'ok' ? sentry.issues.length : null,
        ...series.totals,
      },
      series: series.points,
      endpoints: series.endpoints,
      topPages: traffic.topPages.slice(0, 8),
      devices: traffic.devices,
      themes: traffic.themes,
      referrers: traffic.referrers,
      sentryStatus: {
        configured: sentry.configured,
        dsnConfigured: sentry.dsnConfigured,
        status: sentry.status,
        unresolvedCount: sentry.issues.length,
        error: sentry.error,
      },
    };
    setCached(cacheKey, payload);
    return res.json(payload);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load telemetry overview' });
  }
});

// GET /api/dev/traffic?range=24h
devConsoleRouter.get('/traffic', devReadLimiter, async (req: Request, res: Response) => {
  try {
    const range = parseTimeRange(req.query.range, '24h');
    const cacheKey = `traffic:${range}`;
    const cached = getCached(cacheKey);
    if (cached) return res.json(cached);

    const traffic = getTrafficAnalytics(range);
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    let dailySignups: Array<{ label: string; count: number }> = [];
    let roles: Array<{ name: string; count: number }> = [];

    if (isSupabaseConfigured) {
      const [recentUsersRes, adminCountRes, viewerCountRes, totalUsersRes] = await Promise.all([
        supabase.from('users').select('created_at').gte('created_at', weekAgo).order('created_at', { ascending: true }).limit(2000),
        supabase.from('users').select('id', { count: 'exact', head: true }).eq('role', 'admin'),
        supabase.from('users').select('id', { count: 'exact', head: true }).eq('role', 'viewer'),
        supabase.from('users').select('id', { count: 'exact', head: true }),
      ]);
      const dayBuckets = new Map<string, number>();
      for (let i = 6; i >= 0; i--) {
        dayBuckets.set(new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10), 0);
      }
      for (const row of (recentUsersRes.data || []) as any[]) {
        const key = String(row.created_at || '').slice(0, 10);
        if (dayBuckets.has(key)) dayBuckets.set(key, (dayBuckets.get(key) || 0) + 1);
      }
      dailySignups = Array.from(dayBuckets.entries()).map(([iso, count]) => ({
        label: new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        count,
      }));
      const adminCnt = Number(adminCountRes.count) || 0;
      const viewerCnt = Number(viewerCountRes.count) || 0;
      const totalCnt = Number(totalUsersRes.count) || 0;
      const otherCnt = Math.max(0, totalCnt - adminCnt - viewerCnt);
      roles = [
        ...(viewerCnt > 0 ? [{ name: 'viewer', count: viewerCnt }] : []),
        ...(adminCnt > 0 ? [{ name: 'admin', count: adminCnt }] : []),
        ...(otherCnt > 0 ? [{ name: 'user', count: otherCnt }] : []),
      ];
    }

    const payload = { ...traffic, dailySignups, roles };
    setCached(cacheKey, payload);
    return res.json(payload);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load traffic analytics' });
  }
});

// GET /api/dev/errors?range=1h
devConsoleRouter.get('/errors', devReadLimiter, async (req: Request, res: Response) => {
  try {
    const range = parseTimeRange(req.query.range, '1h');
    const series = getTelemetrySeries(range);
    const groups = getErrorGroups(range);
    const sentry = await fetchSentryIssues();
    return res.json({
      range,
      labels: APP_LABELS,
      generatedAt: new Date().toISOString(),
      lastErrorSample: getLastErrorSample(),
      timeline: series.points.map((p) => ({ label: p.label, s4xx: p.s4xx, s5xx: p.s5xx, errorRate: p.errorRate })),
      totals: { s4xx: series.totals.s4xx, s5xx: series.totals.s5xx, errorRatePct: series.totals.errorRatePct },
      groups,
      sentry,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load error telemetry' });
  }
});

// GET /api/dev/logs
devConsoleRouter.get('/logs', devReadLimiter, (req: Request, res: Response) => {
  return res.json(
    getStructuredLogs({
      level: typeof req.query.level === 'string' ? req.query.level : undefined,
      statusFamily: typeof req.query.status === 'string' ? req.query.status : undefined,
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      limit: Number(req.query.limit) || 150,
    }),
  );
});

// GET /api/dev/operations
devConsoleRouter.get('/operations', devReadLimiter, async (_req: Request, res: Response) => {
  try {
    const cached = getCached('operations');
    if (cached) return res.json(cached);

    const viewerMap = socketStatsProvider.getMatchViewerMap();
    const [matchesRes, highlightsRes, adsRes] = await Promise.all([
      isSupabaseConfigured
        ? supabase.from('matches').select('id, title, venue, status, match_date, streaming_enabled, created_at').order('created_at', { ascending: false }).limit(40)
        : Promise.resolve({ data: [] as any[] }),
      isSupabaseConfigured
        ? supabase.from('highlights').select('match_id').limit(3000)
        : Promise.resolve({ data: [] as any[] }),
      isSupabaseConfigured
        ? supabase.from('advertisements').select('id, title, sponsor_name, is_active, payment_status, amount_inr, paid_at, created_at').order('created_at', { ascending: false }).limit(50)
        : Promise.resolve({ data: [] as any[] }),
    ]);

    const clipCounts: Record<string, number> = {};
    for (const h of ((highlightsRes as any).data || []) as any[]) {
      if (h.match_id) clipCounts[h.match_id] = (clipCounts[h.match_id] || 0) + 1;
    }

    const matches = (((matchesRes as any).data || []) as any[]).map((m) => ({
      id: m.id,
      title: m.title,
      venue: m.venue,
      status: m.status,
      streamingEnabled: Boolean(m.streaming_enabled),
      matchDate: m.match_date,
      liveViewers: viewerMap[m.id] || 0,
      highlights: clipCounts[m.id] || 0,
    }));

    const adRows = ((adsRes as any).data || []) as any[];
    let totalViews = 0;
    let totalTaps = 0;
    const adMetrics = new Map<string, { views: number; taps: number }>();
    if (adRows.length > 0) {
      try {
        const redis = getRedis();
        const pipe = redis.pipeline();
        for (const ad of adRows) {
          pipe.hgetall(`gc:ad:metrics:h:${ad.id}`);
          pipe.get(`gc:ad:metrics:${ad.id}`);
        }
        const results = await pipe.exec();
        for (let i = 0; i < adRows.length; i++) {
          let views = 0;
          let taps = 0;
          const h = results?.[i * 2]?.[1] as Record<string, string> | null;
          if (h) {
            views += Number(h.impressions ?? h.views) || 0;
            taps += Number(h.clicks ?? h.taps) || 0;
          }
          const legacy = results?.[i * 2 + 1]?.[1] as string | null;
          if (legacy) {
            try {
              const parsed = JSON.parse(legacy);
              views += Number(parsed?.impressions ?? parsed?.views) || 0;
              taps += Number(parsed?.clicks ?? parsed?.taps) || 0;
            } catch {}
          }
          adMetrics.set(adRows[i].id, { views, taps });
        }
      } catch {}
    }
    const adsWithMetrics = adRows.map((ad) => {
      const m = adMetrics.get(ad.id) || { views: 0, taps: 0 };
      totalViews += m.views;
      totalTaps += m.taps;
      return {
        id: ad.id,
        title: ad.title,
        sponsorName: ad.sponsor_name || '',
        isActive: Boolean(ad.is_active),
        paymentStatus: ad.payment_status || 'unpaid',
        amountInr: Number(ad.amount_inr || 0) || 0,
        paidAt: ad.paid_at || null,
        views: m.views,
        taps: m.taps,
      };
    });

    const payload = {
      generatedAt: new Date().toISOString(),
      summary: {
        totalMatches: matches.length,
        liveMatches: matches.filter((m) => m.status === 'live').length,
        upcomingMatches: matches.filter((m) => m.status === 'upcoming').length,
        totalHighlights: Object.values(clipCounts).reduce((a, b) => a + b, 0),
        totalAdViews: totalViews,
        totalAdTaps: totalTaps,
        adStatusCounts: {
          paid: adsWithMetrics.filter((a) => a.paymentStatus === 'paid').length,
          pending: adsWithMetrics.filter((a) => a.paymentStatus === 'pending').length,
          rejected: adsWithMetrics.filter((a) => a.paymentStatus === 'rejected').length,
          unpaid: adsWithMetrics.filter((a) => !['paid', 'pending', 'rejected'].includes(a.paymentStatus)).length,
        },
        totalVerifiedRevenueInr: adsWithMetrics
          .filter((a) => a.paymentStatus === 'paid')
          .reduce((sum, a) => sum + a.amountInr, 0),
      },
      matches,
      ads: adsWithMetrics,
    };
    setCached('operations', payload);
    return res.json(payload);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load operations snapshot' });
  }
});

// GET /api/dev/audit
devConsoleRouter.get('/audit', devReadLimiter, async (req: Request, res: Response) => {
  try {
    if (!isSupabaseConfigured) return res.json({ entries: [] });
    const limit = Math.max(10, Math.min(200, Number(req.query.limit) || 150));
    const q = String(req.query.q || '').trim().toLowerCase();
    const { data, error } = await supabase
      .from('audit_logs')
      .select('id, actor, action, target, detail, created_at')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) return res.status(500).json({ error: error.message });
    const rows = (data || []) as any[];
    const filtered = q ? rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q)) : rows;
    return res.json({ entries: filtered });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load audit logs' });
  }
});

// ── DEVELOPER-ONLY Payment Settings (UPI ID, QR Scanner Image, Pricing) — NOT ADMIN ──
devConsoleRouter.get('/payment-settings', devReadLimiter, async (_req: Request, res: Response) => {
  try {
    if (!isSupabaseConfigured) {
      return res.json({
        upi_id: '',
        upi_payee_name: 'Gullycast',
        upi_qr_url: '',
        ad_price_inr: 199,
        gullycast_cut_percent: 50,
        cloudinaryReady: isCloudinaryReady(),
        dbConfigured: false,
      });
    }
    const { data, error } = await supabase
      .from('settings')
      .select('upi_id, upi_payee_name, upi_qr_url, ad_price_inr, gullycast_cut_percent, updated_at')
      .eq('id', 'app')
      .maybeSingle();
    if (error) return res.status(500).json({ error: error.message });
    return res.json({
      upi_id: String(data?.upi_id || ''),
      upi_payee_name: String(data?.upi_payee_name || 'Gullycast'),
      upi_qr_url: String(data?.upi_qr_url || ''),
      ad_price_inr: Math.max(49, Math.min(9999, Number(data?.ad_price_inr) || 199)),
      gullycast_cut_percent: Number.isFinite(Number(data?.gullycast_cut_percent)) && data?.gullycast_cut_percent !== null && data?.gullycast_cut_percent !== undefined
        ? Math.max(0, Math.min(100, Number(data.gullycast_cut_percent)))
        : 50,
      updated_at: data?.updated_at || null,
      cloudinaryReady: isCloudinaryReady(),
      dbConfigured: true,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to load payment settings' });
  }
});

devConsoleRouter.patch('/payment-settings', devWriteLimiter, async (req: AuthRequest, res: Response) => {
  try {
    if (!isSupabaseConfigured) return res.status(503).json({ error: 'Database is not configured on the server.' });

    const upiId = String(req.body?.upi_id ?? '').trim();
    if (upiId && !UPI_ID_RE.test(upiId)) {
      return res.status(400).json({ error: 'Invalid UPI ID format (example: yourname@okicici or yourname@upi).' });
    }

    const payeeName = String(req.body?.upi_payee_name ?? 'Gullycast')
      .replace(/[<>"'`]/g, '')
      .trim()
      .slice(0, 60) || 'Gullycast';
    const adPrice = Math.max(49, Math.min(9999, Math.round(Number(req.body?.ad_price_inr) || 199)));
    const rawCut = Number(req.body?.gullycast_cut_percent);
    const cutPct = Number.isFinite(rawCut) && req.body?.gullycast_cut_percent !== '' && req.body?.gullycast_cut_percent !== null && req.body?.gullycast_cut_percent !== undefined
      ? Math.max(0, Math.min(100, Math.round(rawCut)))
      : 50;

    const updates: Record<string, any> = {
      id: 'app',
      upi_id: upiId,
      upi_payee_name: payeeName,
      ad_price_inr: adPrice,
      gullycast_cut_percent: cutPct,
      updated_at: new Date().toISOString(),
    };

    if (typeof req.body?.upi_qr_url === 'string') {
      const qrRaw = req.body.upi_qr_url.trim();
      if (qrRaw === '') {
        updates.upi_qr_url = '';
      } else if (/^https:\/\/[^\s]+$/i.test(qrRaw) || /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(qrRaw)) {
        updates.upi_qr_url = qrRaw;
      } else {
        return res.status(400).json({ error: 'Invalid QR image URL. Use an HTTPS link or upload an image file.' });
      }
    }

    const { data, error } = await supabase.from('settings').upsert(updates).select().single();
    if (error) return res.status(400).json({ error: error.message });

    viewCache.clear();
    recordChangeEvent({
      kind: 'config',
      title: 'Payment settings updated',
      detail: `Developer updated UPI/pricing (₹${adPrice}, cut ${cutPct}%)`,
    });
    writeAudit(req.user?.email || 'developer', 'dev.payment_settings.update', 'settings:app', `UPI ${upiId ? 'set' : 'cleared'}, price ₹${adPrice}, cut ${cutPct}%`);
    return res.json(data);
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Failed to save payment settings' });
  }
});

devConsoleRouter.post('/payment-settings/qr', devWriteLimiter, qrUpload.single('qr'), async (req: AuthRequest, res: Response) => {
  if (!isSupabaseConfigured) return res.status(503).json({ error: 'Database is not configured on the server.' });
  if (!req.file?.buffer) return res.status(400).json({ error: 'Please select a PNG, JPG, or WebP QR scanner image (max 2MB).' });
  try {
    const uploaded = await uploadQrImageBuffer(req.file.buffer);
    const { data, error } = await supabase
      .from('settings')
      .upsert({
        id: 'app',
        upi_qr_url: uploaded.url,
        updated_at: new Date().toISOString(),
      })
      .select()
      .single();
    if (error) return res.status(400).json({ error: error.message });

    viewCache.clear();
    recordChangeEvent({
      kind: 'config',
      title: 'UPI QR scanner replaced',
      detail: `Developer uploaded new QR image (${uploaded.storage})`,
    });
    writeAudit(req.user?.email || 'developer', 'dev.payment_qr.upload', 'settings:app', `Storage: ${uploaded.storage}`);
    return res.json({ ...data, storage: uploaded.storage });
  } catch (err: any) {
    return res.status(400).json({ error: err?.message || 'Failed to process QR image' });
  }
});
