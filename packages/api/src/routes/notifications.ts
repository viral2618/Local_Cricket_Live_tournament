import { Router } from 'express';
import { saveToken, removeToken, getAllTokens, getTokensForMatch } from '../notifications/redis';
import { sendPushToTokens } from '../notifications/fcm';

const router = Router();

function withTimeout<T>(promise: Promise<T>, ms = 400): Promise<T | null> {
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
  // Try to get userId from JWT if present — not required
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
  await withTimeout(saveToken(id, token, userId));
  console.log(`[Notifications] Token saved for key="${id}" user=${userId?.slice(0, 8) ?? 'anon'} token=${token.slice(0, 20)}...`);
  res.json({ success: true });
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
  await withTimeout(removeToken(id, token, userId));
  res.json({ success: true });
});

// GET /api/notifications/debug
router.get('/debug', async (req, res) => {
  const matchId = req.query.matchId as string | undefined;
  const allTokens = await getAllTokens();
  const matchTokens = matchId ? await getTokensForMatch(matchId) : [];
  res.json({
    allTokenCount: allTokens.length,
    matchTokenCount: matchTokens.length,
    allTokens: allTokens.map((t) => t.slice(0, 20) + '...'),
  });
});

// POST /api/notifications/test
router.post('/test', async (req, res) => {
  const allTokens = await getAllTokens();
  if (allTokens.length === 0) {
    return res.status(400).json({ error: 'No tokens saved. User must click the bell icon first.' });
  }
  await sendPushToTokens(allTokens, '🏏 Test Notification', 'GullyCast notifications are working!', {
    type: 'match_started',
    matchId: '',
    url: '/',
  });
  res.json({ success: true, sentTo: allTokens.length });
});

export default router;
