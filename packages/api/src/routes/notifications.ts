import { Router } from 'express';
import { saveToken, removeToken, getAllTokens, getTokensForMatch } from '../notifications/redis';
import { sendPushToTokens } from '../notifications/fcm';
import { authMiddleware } from '../middleware/auth';

const router = Router();

function withTimeout<T>(promise: Promise<T>, ms = 400): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

// POST /api/notifications/subscribe — auth required
router.post('/subscribe', authMiddleware, async (req, res) => {
  const { token, matchId } = req.body;
  if (!token || typeof token !== 'string' || token.trim() === '') {
    return res.status(400).json({ error: 'token required' });
  }
  const userId = (req as any).user?.id as string;
  const id = matchId || 'all';
  await withTimeout(saveToken(id, token, userId));
  console.log(`[Notifications] Token saved for key="${id}" user=${userId?.slice(0, 8)} token=${token.slice(0, 20)}...`);
  res.json({ success: true });
});

// POST /api/notifications/unsubscribe — auth required
router.post('/unsubscribe', authMiddleware, async (req, res) => {
  const { token, matchId } = req.body;
  if (!token || typeof token !== 'string') {
    return res.status(400).json({ error: 'token required' });
  }
  const userId = (req as any).user?.id as string;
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
