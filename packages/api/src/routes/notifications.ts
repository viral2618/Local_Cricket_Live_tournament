import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { saveToken, removeToken, getTokensForMatch, getAllTokens, getTokensForUser, removeStaleTokens } from '../notifications/redis';
import { sendPushToTokensDetailed, isFirebaseReady, getFirebaseInitError } from '../notifications/fcm';
import { authMiddleware, adminOnly, AuthRequest } from '../middleware/auth';
import { supabase } from '../services/supabase';
import { getJwtSecret } from '../services/jwtSecret';

const router = Router();

function withTimeout<T>(promise: Promise<T>, ms = 4000): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

function verifyOptionalUserId(authHeader?: string): string | undefined {
  if (!authHeader?.startsWith('Bearer ')) return undefined;
  try {
    const decoded = jwt.verify(authHeader.slice(7).trim(), getJwtSecret(), {
      algorithms: ['HS256'],
      issuer: 'cricket-live',
      audience: 'cricket-live-client',
    }) as { id?: string };
    return typeof decoded?.id === 'string' ? decoded.id : undefined;
  } catch {
    return undefined;
  }
}

/* Simple in-memory sliding-window rate limiter for user-to-user test pushes */
const rateBuckets = new Map<string, number[]>();
const MAX_RATE_BUCKETS = 2000;
function pruneRateBuckets(now: number, maxWindowMs = 15 * 60 * 1000) {
  const cutoff = now - maxWindowMs;
  for (const [k, arr] of rateBuckets) {
    const fresh = arr.filter((ts) => ts > cutoff);
    if (fresh.length === 0) rateBuckets.delete(k);
    else rateBuckets.set(k, fresh);
  }
  if (rateBuckets.size > MAX_RATE_BUCKETS) rateBuckets.clear();
}
function checkRateLimit(bucketKey: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  if (rateBuckets.size > MAX_RATE_BUCKETS / 2) pruneRateBuckets(now);
  const cutoff = now - windowMs;
  const recent = (rateBuckets.get(bucketKey) || []).filter((ts) => ts > cutoff);
  if (recent.length >= maxRequests) {
    rateBuckets.set(bucketKey, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(bucketKey, recent);
  return true;
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return email.length >= 5 && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function safeMatchPath(matchId: string): string {
  if (!matchId || !/^[a-zA-Z0-9_-]{1,64}$/.test(matchId)) return '/alerts';
  return `/match/${matchId}/watch`;
}

// POST /api/notifications/subscribe — auth optional (userId stored if available)
router.post('/subscribe', async (req, res) => {
  const { token, matchId } = req.body || {};
  if (!token || typeof token !== 'string' || token.trim() === '' || token.length > 4096) {
    return res.status(400).json({ error: 'token required' });
  }
  const userId = verifyOptionalUserId(req.headers.authorization);
  const id = typeof matchId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(matchId) ? matchId : 'all';

  const saved = await withTimeout(saveToken(id, token.trim(), userId), 4000);
  console.log(
    `[Notifications] Token saved key="${id}" user=${userId?.slice(0, 8) ?? 'anon'} savedToDb=${saved?.savedToDb ?? false}${saved?.dbError ? ` err="${saved.dbError}"` : ''}`
  );
  res.json({
    success: true,
    linkedUser: Boolean(userId),
    savedToDb: Boolean(saved?.savedToDb),
    ...(saved?.dbError ? { dbError: saved.dbError } : {}),
  });
});

// POST /api/notifications/unsubscribe — auth optional
router.post('/unsubscribe', async (req, res) => {
  const { token, matchId } = req.body || {};
  if (!token || typeof token !== 'string' || token.length > 4096) {
    return res.status(400).json({ error: 'token required' });
  }
  const userId = verifyOptionalUserId(req.headers.authorization);
  const id = typeof matchId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(matchId) ? matchId : 'all';

  await withTimeout(removeToken(id, token.trim(), userId), 4000);
  res.json({ success: true });
});

// GET /api/notifications/debug
router.get('/debug', authMiddleware, adminOnly, async (req, res) => {
  const matchId = typeof req.query.matchId === 'string' ? req.query.matchId : undefined;
  const matchTokens = matchId ? await getTokensForMatch(matchId) : [];
  const allTokens = await getAllTokens();
  res.json({
    fcmReady: isFirebaseReady(),
    fcmError: getFirebaseInitError(),
    totalTokens: allTokens.length,
    matchTokenCount: matchTokens.length,
  });
});

// GET /api/notifications/user-status?email=... — admin check for user's registered devices
router.get('/user-status', authMiddleware, adminOnly, async (req, res) => {
  const email = sanitizeText(req.query.email, 254).toLowerCase();
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Valid email is required' });
  }
  const { data: user } = await supabase.from('users').select('id, email').eq('email', email).single();
  if (!user) {
    return res.json({ found: false, email, deviceCount: 0, fcmReady: isFirebaseReady(), fcmError: getFirebaseInitError() });
  }
  const tokens = await getTokensForUser((user as { id: string }).id);
  res.json({
    found: true,
    email: (user as { email: string }).email,
    deviceCount: tokens.length,
    fcmReady: isFirebaseReady(),
    fcmError: getFirebaseInitError(),
  });
});

// GET /api/notifications/check-device?email=... — authenticated user check (own or target email)
router.get('/check-device', authMiddleware, async (req: AuthRequest, res) => {
  const senderId = req.user?.id || 'anon';
  if (!checkRateLimit(`check:${senderId}`, 30, 10 * 60 * 1000)) {
    return res.status(429).json({ error: 'Too many device checks. Please wait a minute.' });
  }
  const requestedEmail = sanitizeText(req.query.email, 254).toLowerCase();
  const ownEmail = (req.user?.email || '').toLowerCase();
  const isAdmin = req.user?.role === 'admin';
  if (requestedEmail && requestedEmail !== ownEmail && !isAdmin) {
    return res.status(403).json({ error: 'You can only check push device status for your own email.' });
  }
  const email = requestedEmail || ownEmail;
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Valid email is required' });
  }
  const { data: user } = await supabase.from('users').select('id').eq('email', email).single();
  if (!user) {
    return res.json({ ready: false, deviceCount: 0, fcmReady: isFirebaseReady(), fcmError: getFirebaseInitError() });
  }
  const tokens = await getTokensForUser((user as { id: string }).id);
  res.json({
    ready: tokens.length > 0 && isFirebaseReady(),
    deviceCount: tokens.length,
    fcmReady: isFirebaseReady(),
    fcmError: getFirebaseInitError(),
  });
});

// POST /api/notifications/test — admin only, broadcast one test push to every saved device
router.post('/test', authMiddleware, adminOnly, async (req, res) => {
  if (!isFirebaseReady()) {
    return res.status(503).json({ error: getFirebaseInitError() || 'Firebase Admin push is not initialized on this server.' });
  }
  const allTokens = await getAllTokens();
  if (allTokens.length === 0) {
    return res.status(400).json({ error: 'No tokens saved. User must enable push alerts on the site/PWA first.' });
  }
  const delivery = await sendPushToTokensDetailed(
    allTokens,
    'Test notification',
    'GullyCast alerts are working. This is how they will land.',
    {
      type: 'match_started',
      matchId: '',
      url: '/',
      eventId: `gc-broadcast-${Date.now()}`,
      notificationId: `gc-broadcast-${Date.now()}`,
      tag: `gc-broadcast-${Date.now()}`,
    }
  );
  await removeStaleTokens(delivery.stale);
  if (delivery.delivered === 0) {
    return res.status(422).json({
      error: `FCM rejected all ${allTokens.length} device(s): ${delivery.errors[0] || 'Unknown FCM error'}`,
      fcmErrors: delivery.errors,
    });
  }
  res.json({
    success: true,
    sentTo: delivery.delivered,
    failed: delivery.failed,
    rejected: delivery.stale.length,
    fcmErrors: delivery.errors,
  });
});

/*───────────────────────────────────────────────────────────────────────────
  Real FCM Push Test Helpers (All 8 Notification Types)
  Used by both Admin (/test-user, /test-user-all) and authenticated
  User-to-User testers (/send-test, /send-test-all).
───────────────────────────────────────────────────────────────────────────*/
const ALL_EVENT_TYPES = [
  'upcoming_reminder',
  'match_started',
  'four',
  'six',
  'wicket',
  'special_moment',
  'match_ended',
  'custom',
] as const;

type EventType = (typeof ALL_EVENT_TYPES)[number];
const EVENT_TYPES = new Set<string>(ALL_EVENT_TYPES);

type TestCtx = { matchId: string; matchTitle: string; batter?: string; minutesLeft?: number };

function buildTestMessage(
  type: EventType,
  ctx: TestCtx,
  customTitle: string,
  customBody: string
): { title: string; body: string; extraData?: Record<string, string> } {
  if (customTitle || customBody) {
    return { title: customTitle || 'GullyCast', body: customBody };
  }
  const batter = ctx.batter?.trim() || 'Rohit';
  const match = ctx.matchTitle || 'Wide Warriors vs Rising Stars';
  switch (type) {
    case 'upcoming_reminder': {
      const mins = ctx.minutesLeft || 10;
      return {
        title: match,
        body: `Starts in ${mins} min. Toss coming up — tap to open.`,
        extraData: { startsAt: String(Date.now() + 8000) },
      };
    }
    case 'match_started':
      return {
        title: match,
        body: 'Toss done. Match is LIVE now — tap to watch ball-by-ball.',
      };
    case 'four':
      return {
        title: `Four! ${batter} finds the gap`,
        body: `${match} — 41/0 after 4.2 overs.`,
      };
    case 'six':
      return {
        title: `Six! ${batter} into the crowd`,
        body: `${match} — 47/0 after 4.3 overs.`,
      };
    case 'wicket':
      return {
        title: `Wicket! ${batter} is out`,
        body: `${batter} c Imran b Chetan. ${match} — 133/6 after 16.2 overs.`,
      };
    case 'special_moment':
      return {
        title: `Hat-trick! ${batter} on fire`,
        body: `Special moment in ${match} — 3 wickets in 3 balls!`,
      };
    case 'match_ended':
      return {
        title: match,
        body: 'Mahakal Warriors 92/3 beat Sector 9 Boys 88/7. Mahakal won by 4 runs.',
      };
    case 'custom':
    default:
      return {
        title: 'Floodlight Final Tonight',
        body: `${match} — Gates open at 8:00 PM. Watch live in HD.`,
      };
  }
}

async function resolveMatchTitle(matchId: string): Promise<string> {
  if (!matchId || !/^[a-zA-Z0-9_-]{1,64}$/.test(matchId)) {
    return 'Wide Warriors vs Rising Stars';
  }
  const { data: m } = await supabase.from('matches').select('title').eq('id', matchId).single();
  const t = m as { title?: string } | null;
  return t?.title || 'Wide Warriors vs Rising Stars';
}

async function handleSingleTestPush(req: AuthRequest, res: any, opts: { requireRateLimit: boolean }) {
  if (!isFirebaseReady()) {
    return res.status(503).json({ error: getFirebaseInitError() || 'Firebase Admin push is not initialized on this server.' });
  }
  if (opts.requireRateLimit && req.user?.role !== 'admin') {
    const senderId = req.user?.id || 'anon';
    if (!checkRateLimit(`single:${senderId}`, 20, 10 * 60 * 1000)) {
      return res.status(429).json({ error: 'Test push limit reached (20 per 10 minutes). Try again shortly.' });
    }
  }

  const raw = req.body || {};
  const email = sanitizeText(raw.email, 254).toLowerCase() || (req.user?.email || '').toLowerCase();
  const type = typeof raw.type === 'string' ? raw.type : 'match_started';
  const matchId = sanitizeText(raw.matchId, 64);
  const customTitle = sanitizeText(raw.title, 80);
  const customBody = sanitizeText(raw.body, 180);
  const batter = sanitizeText(raw.batter, 40) || undefined;
  const minutesLeft = Number.isFinite(Number(raw.minutesLeft))
    ? Math.min(Math.max(Math.round(Number(raw.minutesLeft)), 1), 60)
    : undefined;
  const delayBeforeSendMs = Math.min(Math.max(Number(raw.delayBeforeSendMs) || 0, 0), 10000);
  const forceSystemBanner = raw.forceSystemBanner === true || raw.forceSystemBanner === '1';

  const ownEmail = (req.user?.email || '').toLowerCase();
  if (req.user?.role !== 'admin' && email !== ownEmail) {
    return res.status(403).json({ error: 'You can only send test notifications to your own account.' });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'A valid recipient email is required' });
  }
  if (!EVENT_TYPES.has(type)) {
    return res.status(400).json({ error: `type must be one of: ${[...EVENT_TYPES].join(', ')}` });
  }

  const { data: user } = await supabase.from('users').select('id, email').eq('email', email).single();
  if (!user) {
    return res.status(404).json({ error: 'No registered account found for that email.' });
  }

  const targetUser = user as { id: string; email: string };
  if (opts.requireRateLimit && req.user?.role !== 'admin' && targetUser.id !== req.user?.id) {
    if (!checkRateLimit(`target:${targetUser.id}`, 25, 10 * 60 * 1000)) {
      return res.status(429).json({ error: 'This recipient has received too many test pushes recently. Try again shortly.' });
    }
  }

  const tokens = await getTokensForUser(targetUser.id);
  if (tokens.length === 0) {
    return res.status(400).json({ error: 'Recipient has no active push device yet. Open Alerts in their PWA while signed in and tap "Enable Push".' });
  }

  const matchTitle = await resolveMatchTitle(matchId);
  const msg = buildTestMessage(type as EventType, { matchId, matchTitle, batter, minutesLeft }, customTitle, customBody);

  if (delayBeforeSendMs > 0) {
    await new Promise((r) => setTimeout(r, delayBeforeSendMs));
  }

  const eventId = `gc-${type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const fcmData: Record<string, string> = {
    type,
    matchId,
    url: type === 'match_ended' && matchId ? `/match/${matchId}/score` : safeMatchPath(matchId),
    eventId,
    notificationId: eventId,
    tag: eventId,
    ...(forceSystemBanner ? { forceSystemBanner: '1' } : {}),
    ...(msg.extraData || {}),
  };

  const delivery = await sendPushToTokensDetailed(tokens, msg.title, msg.body, fcmData);
  await removeStaleTokens(delivery.stale);

  if (delivery.delivered === 0) {
    return res.status(422).json({
      error: `FCM could not deliver to ${targetUser.email} (${delivery.failed}/${tokens.length} failed): ${delivery.errors[0] || 'Device token expired — ask recipient to tap "Re-sync device" on Alerts.'}`,
      email: targetUser.email,
      type,
      sentTo: 0,
      failed: delivery.failed,
      totalDevices: tokens.length,
      rejected: delivery.stale.length,
      fcmErrors: delivery.errors,
    });
  }

  return res.json({
    success: true,
    email: targetUser.email,
    type,
    sentTo: delivery.delivered,
    failed: delivery.failed,
    totalDevices: tokens.length,
    rejected: delivery.stale.length,
    fcmErrors: delivery.errors,
    title: msg.title,
    body: msg.body,
  });
}

async function handleAllEightTestPush(req: AuthRequest, res: any, opts: { requireRateLimit: boolean }) {
  if (!isFirebaseReady()) {
    return res.status(503).json({ error: getFirebaseInitError() || 'Firebase Admin push is not initialized on this server.' });
  }
  if (opts.requireRateLimit && req.user?.role !== 'admin') {
    const senderId = req.user?.id || 'anon';
    if (!checkRateLimit(`all8:${senderId}`, 4, 10 * 60 * 1000)) {
      return res.status(429).json({ error: 'All-8 batch test limit reached (4 runs per 10 minutes). Try again shortly.' });
    }
  }

  const raw = req.body || {};
  const email = sanitizeText(raw.email, 254).toLowerCase() || (req.user?.email || '').toLowerCase();
  const matchId = sanitizeText(raw.matchId, 64);
  const batter = sanitizeText(raw.batter, 40) || 'Rohit';
  const delayMs = Math.min(Math.max(Number(raw.delayMs) || 0, 0), 5000);
  const delayBeforeSendMs = Math.min(Math.max(Number(raw.delayBeforeSendMs) || 0, 0), 10000);
  const forceSystemBanner = raw.forceSystemBanner === true || raw.forceSystemBanner === '1';

  const ownEmail = (req.user?.email || '').toLowerCase();
  if (req.user?.role !== 'admin' && email !== ownEmail) {
    return res.status(403).json({ error: 'You can only send batch test notifications to your own account.' });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'A valid recipient email is required' });
  }

  const { data: user } = await supabase.from('users').select('id, email').eq('email', email).single();
  if (!user) {
    return res.status(404).json({ error: 'No registered account found for that email.' });
  }

  const targetUser = user as { id: string; email: string };
  if (opts.requireRateLimit && req.user?.role !== 'admin' && targetUser.id !== req.user?.id) {
    if (!checkRateLimit(`target-all:${targetUser.id}`, 5, 10 * 60 * 1000)) {
      return res.status(429).json({ error: 'This recipient has received too many batch tests recently. Try again shortly.' });
    }
  }

  const tokens = await getTokensForUser(targetUser.id);
  if (tokens.length === 0) {
    return res.status(400).json({ error: 'Recipient has no active push device yet. Open Alerts in their PWA while signed in and tap "Enable Push".' });
  }

  const matchTitle = await resolveMatchTitle(matchId);

  if (delayBeforeSendMs > 0) {
    await new Promise((r) => setTimeout(r, delayBeforeSendMs));
  }

  const ctx: TestCtx = { matchId, matchTitle, batter, minutesLeft: 10 };
  const activeTokens = new Set(tokens);
  const allStale = new Set<string>();
  const allErrors: string[] = [];
  const results: { type: EventType; title: string; body: string; delivered: number; rejected: number; error?: string }[] = [];

  for (let i = 0; i < ALL_EVENT_TYPES.length; i++) {
    const t = ALL_EVENT_TYPES[i];
    if (i > 0 && delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
    const targetTokens = Array.from(activeTokens);
    const msg = buildTestMessage(t, ctx, '', '');
    if (targetTokens.length === 0) {
      results.push({ type: t, title: msg.title, body: msg.body, delivered: 0, rejected: 0, error: 'All tokens expired' });
      continue;
    }
    const eventId = `gc-all-${t}-${Date.now()}-${i}`;
    const fcmData: Record<string, string> = {
      type: t,
      matchId,
      url: t === 'match_ended' && matchId ? `/match/${matchId}/score` : safeMatchPath(matchId),
      eventId,
      notificationId: eventId,
      tag: eventId,
      ...(forceSystemBanner ? { forceSystemBanner: '1' } : {}),
      ...(msg.extraData || {}),
    };
    const delivery = await sendPushToTokensDetailed(targetTokens, msg.title, msg.body, fcmData);
    delivery.stale.forEach((s) => {
      allStale.add(s);
      activeTokens.delete(s);
    });
    for (const err of delivery.errors) {
      if (!allErrors.includes(err) && allErrors.length < 5) allErrors.push(err);
    }
    results.push({
      type: t,
      title: msg.title,
      body: msg.body,
      delivered: delivery.delivered,
      rejected: delivery.failed,
      ...(delivery.errors[0] ? { error: delivery.errors[0] } : {}),
    });
  }

  if (allStale.size > 0) {
    await removeStaleTokens(Array.from(allStale));
  }

  const totalDelivered = results.reduce((sum, r) => sum + r.delivered, 0);
  if (totalDelivered === 0) {
    return res.status(422).json({
      error: `FCM could not deliver any of the 8 pushes to ${targetUser.email}: ${allErrors[0] || 'Ask recipient to tap "Re-sync device" on Alerts.'}`,
      email: targetUser.email,
      totalDevices: tokens.length,
      rejectedTokens: allStale.size,
      fcmErrors: allErrors,
      results,
    });
  }

  return res.json({
    success: true,
    email: targetUser.email,
    totalDevices: tokens.length,
    rejectedTokens: allStale.size,
    fcmErrors: allErrors,
    results,
  });
}

// Admin endpoints (no user rate limit)
router.post('/test-user', authMiddleware, adminOnly, (req, res) =>
  handleSingleTestPush(req as AuthRequest, res, { requireRateLimit: false })
);

router.post('/test-user-all', authMiddleware, adminOnly, (req, res) =>
  handleAllEightTestPush(req as AuthRequest, res, { requireRateLimit: false })
);

// Authenticated User-to-User test push endpoints (rate-limited, any signed-in account can test sending to another user's PWA email or their own)
router.post('/send-test', authMiddleware, (req, res) =>
  handleSingleTestPush(req as AuthRequest, res, { requireRateLimit: true })
);

router.post('/send-test-all', authMiddleware, (req, res) =>
  handleAllEightTestPush(req as AuthRequest, res, { requireRateLimit: true })
);

export default router;
