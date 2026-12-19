import { Router } from 'express';
import { saveToken, removeToken, getTokensForMatch, getAllTokens, getTokensForUser, removeStaleTokens } from '../notifications/redis';
import { sendPushToTokens, isFirebaseReady } from '../notifications/fcm';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { supabase } from '../services/supabase';

const router = Router();

function withTimeout<T>(promise: Promise<T>, ms = 3000): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

// POST /api/notifications/subscribe — auth optional (userId stored if available)
router.post('/subscribe', async (req, res) => {
  const { token, matchId } = req.body;
  if (!token || typeof token !== 'string' || token.trim() === '') {
    return res.status(400).json({ error: 'token required' });
  }
  let userId: string | undefined;
  try {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const jwt = await import('jsonwebtoken');
      const decoded = jwt.default.verify(authHeader.slice(7), process.env.JWT_SECRET!) as any;
      userId = decoded?.id;
    }
  } catch {}

  const id = matchId || 'all';
  await withTimeout(saveToken(id, token.trim(), userId), 3000);
  console.log(`[Notifications] Token saved for key="${id}" user=${userId?.slice(0, 8) ?? 'anon'} token=${token.slice(0, 20)}...`);
  res.json({ success: true, linkedUser: Boolean(userId) });
});

// POST /api/notifications/unsubscribe — auth optional
router.post('/unsubscribe', async (req, res) => {
  const { token, matchId } = req.body;
  if (!token || typeof token !== 'string') {
    return res.status(400).json({ error: 'token required' });
  }
  let userId: string | undefined;
  try {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const jwt = await import('jsonwebtoken');
      const decoded = jwt.default.verify(authHeader.slice(7), process.env.JWT_SECRET!) as any;
      userId = decoded?.id;
    }
  } catch {}

  const id = matchId || 'all';
  await withTimeout(removeToken(id, token.trim(), userId), 3000);
  res.json({ success: true });
});

// GET /api/notifications/debug
router.get('/debug', authMiddleware, adminOnly, async (req, res) => {
  const matchId = req.query.matchId as string | undefined;
  const matchTokens = matchId ? await getTokensForMatch(matchId) : [];
  res.json({
    fcmReady: isFirebaseReady(),
    matchTokenCount: matchTokens.length,
  });
});

// GET /api/notifications/user-status?email=... — check if user has registered PWA/device tokens
router.get('/user-status', authMiddleware, adminOnly, async (req, res) => {
  const email = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Valid email is required' });
  }
  const { data: user } = await supabase.from('users').select('id, email').eq('email', email).single();
  if (!user) {
    return res.json({ found: false, email, deviceCount: 0, fcmReady: isFirebaseReady() });
  }
  const tokens = await getTokensForUser((user as { id: string }).id);
  res.json({
    found: true,
    email: (user as { email: string }).email,
    deviceCount: tokens.length,
    fcmReady: isFirebaseReady(),
  });
});

// POST /api/notifications/test — admin only, broadcast one test push to every saved device
router.post('/test', authMiddleware, adminOnly, async (req, res) => {
  if (!isFirebaseReady()) {
    return res.status(503).json({ error: 'Firebase Admin push is not initialized on this server (check FIREBASE_SERVICE_ACCOUNT_JSON).' });
  }
  const allTokens = await getAllTokens();
  if (allTokens.length === 0) {
    return res.status(400).json({ error: 'No tokens saved. User must enable push alerts on the site/PWA first.' });
  }
  const stale = await sendPushToTokens(allTokens, 'Test notification', 'GullyCast alerts are working. This is how they will land.', {
    type: 'match_started',
    matchId: '',
    url: '/',
  });
  await removeStaleTokens(stale);
  res.json({ success: true, sentTo: allTokens.length, rejected: stale.length });
});

/*───────────────────────────────────────────────────────────────────────────
  POST /api/notifications/test-user & POST /api/notifications/test-user-all

  Send real production FCM push notifications (single type OR all 8 types)
  to a specific user by email so their installed PWA / phone receives the
  exact real alerts end-to-end.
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

router.post('/test-user', authMiddleware, adminOnly, async (req, res) => {
  if (!isFirebaseReady()) {
    return res.status(503).json({ error: 'Firebase Admin push is not initialized on this server (check FIREBASE_SERVICE_ACCOUNT_JSON).' });
  }
  const raw = req.body || {};
  const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
  const type = typeof raw.type === 'string' ? raw.type : 'match_started';
  const matchId = typeof raw.matchId === 'string' ? raw.matchId.trim() : '';
  const customTitle = typeof raw.title === 'string' ? raw.title.trim() : '';
  const customBody = typeof raw.body === 'string' ? raw.body.trim() : '';
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'A valid email is required' });
  }
  if (!EVENT_TYPES.has(type)) {
    return res.status(400).json({ error: `type must be one of: ${[...EVENT_TYPES].join(', ')}` });
  }

  const { data: user } = await supabase.from('users').select('id, email').eq('email', email).single();
  if (!user) {
    return res.status(404).json({ error: `No user with this email: ${email}` });
  }

  const tokens = await getTokensForUser((user as { id: string }).id);
  if (tokens.length === 0) {
    return res.status(400).json({ error: 'This user has no saved devices yet. Open Alerts in their PWA and tap "Enable Push Alerts" once.' });
  }

  let matchTitle = 'Wide Warriors vs Rising Stars';
  if (matchId) {
    const { data: m } = await supabase.from('matches').select('title').eq('id', matchId).single();
    const t = m as { title?: string } | null;
    if (t?.title) matchTitle = t.title;
  }

  const ctx: TestCtx = {
    matchId,
    matchTitle,
    batter: typeof raw.batter === 'string' ? raw.batter : undefined,
    minutesLeft: typeof raw.minutesLeft === 'number' ? raw.minutesLeft : undefined,
  };
  const msg = buildTestMessage(type as EventType, ctx, customTitle, customBody);
  const fcmData: Record<string, string> = {
    type,
    matchId,
    url: matchId ? `/match/${matchId}/watch` : '/home',
    tag: `gc-${type}-${Date.now()}`,
    ...(msg.extraData || {}),
  };

  const stale = await sendPushToTokens(tokens, msg.title, msg.body, fcmData);
  await removeStaleTokens(stale);

  res.json({
    success: true,
    email: (user as { email: string }).email,
    type,
    sentTo: tokens.length - stale.length,
    totalDevices: tokens.length,
    rejected: stale.length,
    title: msg.title,
    body: msg.body,
  });
});

// POST /api/notifications/test-user-all — send ALL 8 real notification types to one user's PWA
router.post('/test-user-all', authMiddleware, adminOnly, async (req, res) => {
  if (!isFirebaseReady()) {
    return res.status(503).json({ error: 'Firebase Admin push is not initialized on this server (check FIREBASE_SERVICE_ACCOUNT_JSON).' });
  }
  const raw = req.body || {};
  const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
  const matchId = typeof raw.matchId === 'string' ? raw.matchId.trim() : '';
  const batter = typeof raw.batter === 'string' && raw.batter.trim() ? raw.batter.trim() : 'Rohit';
  const delayMs = Math.min(Math.max(Number(raw.delayMs) || 0, 0), 5000);

  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'A valid email is required' });
  }

  const { data: user } = await supabase.from('users').select('id, email').eq('email', email).single();
  if (!user) {
    return res.status(404).json({ error: `No user with this email: ${email}` });
  }

  const tokens = await getTokensForUser((user as { id: string }).id);
  if (tokens.length === 0) {
    return res.status(400).json({ error: 'This user has no saved devices yet. Open Alerts in their PWA and tap "Enable Push Alerts" once.' });
  }

  let matchTitle = 'Wide Warriors vs Rising Stars';
  if (matchId) {
    const { data: m } = await supabase.from('matches').select('title').eq('id', matchId).single();
    const t = m as { title?: string } | null;
    if (t?.title) matchTitle = t.title;
  }

  const ctx: TestCtx = { matchId, matchTitle, batter, minutesLeft: 10 };
  const activeTokens = new Set(tokens);
  const allStale = new Set<string>();
  const results: { type: EventType; title: string; body: string; delivered: number; rejected: number }[] = [];

  for (let i = 0; i < ALL_EVENT_TYPES.length; i++) {
    const t = ALL_EVENT_TYPES[i];
    if (i > 0 && delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
    const targetTokens = Array.from(activeTokens);
    const msg = buildTestMessage(t, ctx, '', '');
    if (targetTokens.length === 0) {
      results.push({ type: t, title: msg.title, body: msg.body, delivered: 0, rejected: 0 });
      continue;
    }
    const fcmData: Record<string, string> = {
      type: t,
      matchId,
      url: matchId ? `/match/${matchId}/watch` : '/home',
      tag: `gc-all-${t}-${Date.now()}`,
      ...(msg.extraData || {}),
    };
    const stale = await sendPushToTokens(targetTokens, msg.title, msg.body, fcmData);
    stale.forEach((s) => {
      allStale.add(s);
      activeTokens.delete(s);
    });
    results.push({
      type: t,
      title: msg.title,
      body: msg.body,
      delivered: targetTokens.length - stale.length,
      rejected: stale.length,
    });
  }

  if (allStale.size > 0) {
    await removeStaleTokens(Array.from(allStale));
  }

  res.json({
    success: true,
    email: (user as { email: string }).email,
    totalDevices: tokens.length,
    rejectedTokens: allStale.size,
    results,
  });
});

export default router;
