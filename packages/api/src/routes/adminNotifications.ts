import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { getTokensForMatch, streamAllTokens, removeStaleTokens } from '../notifications/redis';
import { sendPushToTokens, sendPushInPages } from '../notifications/fcm';
import { isDuplicateNotification } from '../services/matchTelemetry';
import { isUuid } from '../utils/validation';

const router = Router();

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

// GET /api/admin/notifications — normalizes sent_at & sent_count so UI never shows "Invalid Date"
router.get('/', authMiddleware, adminOnly, async (_req, res) => {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) return res.status(500).json({ error: error.message });
  res.json(
    (data || []).map((n: any) => ({
      ...n,
      sent_at: n.sent_at || n.created_at || new Date().toISOString(),
      sent_count: typeof n.sent_count === 'number' ? n.sent_count : 0,
    }))
  );
});

// POST /api/admin/notifications — deduplicated real push dispatch + DB log
router.post('/', authMiddleware, adminOnly, async (req, res) => {
  const { title, body, type, audience, match_id } = req.body;
  if (!title || !String(title).trim() || !body || !String(body).trim()) {
    return res.status(400).json({ error: 'title and body required' });
  }
  const cleanTitle = String(title).trim().slice(0, 120);
  const cleanBody = String(body).trim().slice(0, 300);
  const cleanType = String(type || 'custom').slice(0, 40);
  const cleanAudience = String(audience || 'all').slice(0, 40);
  const cleanMatchId = match_id || null;

  // Deduplicate identical notifications within a 2-minute window
  const dedupKey = `admin_notif:${cleanMatchId || 'global'}:${cleanType}:${cleanTitle.toLowerCase()}`;
  if (isDuplicateNotification(dedupKey, 120_000)) {
    return res.status(429).json({ error: 'Same notification was just sent — please wait 2 minutes before resending.' });
  }

  // Real push dispatch (best-effort so notification history always logs even if FCM is unconfigured)
  let sentCount = 0;
  const fcmUrl = cleanMatchId ? `/match/${cleanMatchId}/watch` : '/home';
  const fcmData = { type: cleanType, matchId: cleanMatchId || '', url: fcmUrl };
  try {
    if (cleanMatchId && cleanAudience === 'match') {
      const tokens = await getTokensForMatch(cleanMatchId);
      sentCount = tokens.length;
      if (tokens.length > 0) {
        const stale = await sendPushToTokens(tokens, cleanTitle, cleanBody, fcmData);
        if (stale.length > 0) removeStaleTokens(stale).catch(() => {});
      }
    } else {
      // Count & stream all registered tokens
      const tokenPages: string[][] = [];
      for await (const page of streamAllTokens()) {
        if (page.length > 0) {
          sentCount += page.length;
          tokenPages.push(page);
        }
      }
      if (tokenPages.length > 0) {
        const stale = await sendPushInPages(
          (async function* () {
            for (const p of tokenPages) yield p;
          })(),
          cleanTitle,
          cleanBody,
          fcmData
        );
        if (stale.length > 0) removeStaleTokens(stale).catch(() => {});
      }
    }
  } catch (e: any) {
    console.warn('[AdminNotifications] Push dispatch warning:', e?.message || e);
  }

  const nowIso = new Date().toISOString();
  const baseRow: Record<string, unknown> = {
    title: cleanTitle,
    body: cleanBody,
    type: cleanType,
    audience: cleanAudience,
    match_id: cleanMatchId,
  };
  const extendedRow = { ...baseRow, sent_at: nowIso, sent_count: sentCount };

  let result = await supabase.from('notifications').insert(extendedRow).select().single();
  if (result.error && /column .* does not exist/i.test(result.error.message || '')) {
    result = await supabase.from('notifications').insert(baseRow).select().single();
  }
  if (result.error) return res.status(400).json({ error: result.error.message });
  res.status(201).json({
    ...result.data,
    sent_at: result.data.sent_at || nowIso,
    sent_count: typeof result.data.sent_count === 'number' ? result.data.sent_count : sentCount,
  });
});

// PATCH /api/admin/notifications/:id
router.patch('/:id', authMiddleware, adminOnly, async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid notification ID' });
  const updates: Record<string, unknown> = {};
  if (typeof req.body.title === 'string' && req.body.title.trim()) updates.title = req.body.title.trim().slice(0, 120);
  if (typeof req.body.body === 'string' && req.body.body.trim()) updates.body = req.body.body.trim().slice(0, 300);
  if (typeof req.body.type === 'string' && req.body.type.trim()) updates.type = req.body.type.trim().slice(0, 40);
  if (typeof req.body.audience === 'string' && req.body.audience.trim()) updates.audience = req.body.audience.trim().slice(0, 40);
  if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'Nothing to update' });
  const { data, error } = await supabase.from('notifications').update(updates).eq('id', req.params.id).select().maybeSingle();
  if (error) return res.status(400).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Notification not found' });
  res.json(data);
});

// DELETE /api/admin/notifications/:id
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid notification ID' });
  const { error } = await supabase.from('notifications').delete().eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  res.json({ success: true });
});

export default router;
