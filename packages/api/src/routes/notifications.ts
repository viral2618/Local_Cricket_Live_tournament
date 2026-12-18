import { Router } from 'express';
import { saveToken, removeToken, getTokensForMatch, getAllTokens, getTokensForUser, removeStaleTokens } from '../notifications/redis';
import { sendPushToTokens } from '../notifications/fcm';
import { authMiddleware, adminOnly } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import { supabase } from '../services/supabase';
import { getJwtSecret } from '../services/jwtSecret';
import { isUuid } from '../utils/validation';

const router = Router();
const notifLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 30,
  keyPrefix: 'notif_sub',
  message: 'Too many notification subscription requests.',
});

function withTimeout<T>(promise: Promise<T>, ms = 400): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

// POST /api/notifications/subscribe — auth optional (userId stored if available)
router.post('/subscribe', notifLimiter, async (req, res) => {
  const { token, matchId } = req.body;
  if (!token || typeof token !== 'string' || token.trim() === '' || token.length > 512) {
    return res.status(400).json({ error: 'valid token required' });
  }
  // Try to get userId from JWT if present — not required
  let userId: string | undefined;
  try {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const jwt = await import('jsonwebtoken');
      const decoded = jwt.default.verify(authHeader.slice(7), getJwtSecret()) as any;
      userId = decoded?.id;
    }
  } catch {}

  const id = matchId || 'all';
  await withTimeout(saveToken(id, token, userId));
  console.log(`[Notifications] Token saved for key="${id}" user=${userId?.slice(0, 8) ?? 'anon'} token=${token.slice(0, 20)}...`);
  res.json({ success: true });
});

// POST /api/notifications/unsubscribe — auth optional
router.post('/unsubscribe', notifLimiter, async (req, res) => {
  const { token, matchId } = req.body;
  if (!token || typeof token !== 'string' || token.length > 512) {
    return res.status(400).json({ error: 'valid token required' });
  }
  let userId: string | undefined;
  try {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const jwt = await import('jsonwebtoken');
      const decoded = jwt.default.verify(authHeader.slice(7), getJwtSecret()) as any;
      userId = decoded?.id;
    }
  } catch {}

  const id = matchId || 'all';
  await withTimeout(removeToken(id, token, userId));
  res.json({ success: true });
});

// GET /api/notifications/debug
router.get('/debug', authMiddleware, adminOnly, async (req, res) => {
  const matchId = req.query.matchId as string | undefined;
  const matchTokens = matchId ? await getTokensForMatch(matchId) : [];
  res.json({
    matchTokenCount: matchTokens.length,
  });
});

// POST /api/notifications/test — admin only, broadcast one test push to every saved device
router.post('/test', authMiddleware, adminOnly, async (req, res) => {
  const allTokens = await getAllTokens();
  if (allTokens.length === 0) {
    return res.status(400).json({ error: 'No tokens saved. User must click the bell icon first.' });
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
  POST /api/notifications/test-user — admin only.

  Send one test notification to a specific user, looked up by email, so the
  whole system (FCM → web island / phone notifications) can be checked for
  a single person without spooking everyone else.

  body: {
    email: string            // required — who gets it
    type?: EventType         // match_started | match_ended | wicket | six | four | upcoming_reminder (default match_started)
    matchId?: string         // optional — makes the push deep-link to that match
    batter?: string          // wicket/six/four — whose name goes in the title
    minutesLeft?: number     // upcoming_reminder — how soon the match starts
    title?: string           // optional override, e.g. "Match starts soon"
    body?: string            // optional override
  }
───────────────────────────────────────────────────────────────────────────*/
const EVENT_TYPES = new Set(['match_started', 'match_ended', 'wicket', 'six', 'four', 'upcoming_reminder']);

type TestCtx = { matchId: string; matchTitle: string; batter?: string; minutesLeft?: number };

function buildTestMessage(type: string, ctx: TestCtx, customTitle: string, customBody: string): { title: string; body: string } {
  if (customTitle || customBody) {
    return { title: customTitle || 'GullyCast', body: customBody };
  }
  const batter = ctx.batter?.trim();
  switch (type) {
    case 'match_ended':       return { title: 'Match ended', body: ctx.matchTitle };
    case 'wicket':            return { title: `Wicket! ${batter || 'Batter'} is out`, body: ctx.matchTitle };
    case 'six':               return { title: `Six! ${batter || 'Batter'}`, body: ctx.matchTitle };
    case 'four':              return { title: `Four! ${batter || 'Batter'}`, body: ctx.matchTitle };
    case 'upcoming_reminder': return { title: `Your match starts in ${ctx.minutesLeft || 10} minutes`, body: ctx.matchTitle };
    case 'match_started':
    default:                  return { title: 'Match started', body: ctx.matchTitle };
  }
}

router.post('/test-user', authMiddleware, adminOnly, async (req, res) => {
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

  const { data: user, error: userErr } = await supabase.from('users').select('id, email').eq('email', email).maybeSingle();
  if (userErr) {
    return res.status(500).json({ error: userErr.message });
  }
  if (!user) {
    return res.status(404).json({ error: `No user with this email: ${email}` });
  }

  const tokens = await getTokensForUser((user as { id: string }).id);
  if (tokens.length === 0) {
    return res.status(400).json({ error: 'This user has no saved devices yet. They must tap the bell icon on the site or open the app once.' });
  }

  let matchTitle = 'A GullyCast match';
  if (matchId && isUuid(matchId)) {
    const { data: m } = await supabase.from('matches').select('title').eq('id', matchId).maybeSingle();
    const t = m as { title?: string } | null;
    if (t?.title) matchTitle = t.title;
  }

  const ctx: TestCtx = {
    matchId,
    matchTitle,
    batter: typeof raw.batter === 'string' ? raw.batter : undefined,
    minutesLeft: typeof raw.minutesLeft === 'number' ? raw.minutesLeft : undefined,
  };
  const msg = buildTestMessage(type, ctx, customTitle, customBody);
  const fcmData = { type, matchId, url: matchId ? `/match/${matchId}` : '/' };

  const stale = await sendPushToTokens(tokens, msg.title, msg.body, fcmData);
  await removeStaleTokens(stale);

  res.json({
    success: true,
    email: (user as { email: string }).email,
    sentTo: tokens.length,
    rejected: stale.length,
    title: msg.title,
    body: msg.body,
  });
});

export default router;
