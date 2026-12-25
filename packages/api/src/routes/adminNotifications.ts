import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';

const router = Router();

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

// GET /api/admin/notifications
router.get('/', authMiddleware, adminOnly, async (req, res) => {
  const { data, error } = await supabase.from('notifications').select('*').order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

// POST /api/admin/notifications
router.post('/', authMiddleware, adminOnly, async (req, res) => {
  const { title, body, type, audience, match_id } = req.body || {};
  if (!title || !body || typeof title !== 'string' || typeof body !== 'string') {
    return res.status(400).json({ error: 'title and body required' });
  }
  const safeTitle = title.trim().slice(0, 120);
  const safeBody = body.trim().slice(0, 500);
  if (!safeTitle || !safeBody) return res.status(400).json({ error: 'title and body required' });
  const safeType = typeof type === 'string' && type.trim() ? type.trim().slice(0, 40) : 'custom';
  const safeAudience = typeof audience === 'string' && audience.trim() ? audience.trim().slice(0, 40) : 'all';
  const safeMatchId = typeof match_id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(match_id.trim())
    ? match_id.trim()
    : null;
  const { data, error } = await supabase.from('notifications').insert({
    title: safeTitle, body: safeBody, type: safeType, audience: safeAudience, match_id: safeMatchId,
  }).select().single();
  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json(data);
});

// PATCH /api/admin/notifications/:id
router.patch('/:id', authMiddleware, adminOnly, async (req, res) => {
  const updates: Record<string, unknown> = {};
  if (typeof req.body?.title === 'string' && req.body.title.trim()) {
    updates.title = req.body.title.trim().slice(0, 120);
  }
  if (typeof req.body?.body === 'string' && req.body.body.trim()) {
    updates.body = req.body.body.trim().slice(0, 500);
  }
  if (typeof req.body?.type === 'string' && req.body.type.trim()) {
    updates.type = req.body.type.trim().slice(0, 40);
  }
  if (typeof req.body?.audience === 'string' && req.body.audience.trim()) {
    updates.audience = req.body.audience.trim().slice(0, 40);
  }
  if (req.body?.match_id === null) {
    updates.match_id = null;
  } else if (typeof req.body?.match_id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.body.match_id.trim())) {
    updates.match_id = req.body.match_id.trim();
  }
  if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'Nothing valid to update' });
  const { data, error } = await supabase.from('notifications').update(updates).eq('id', req.params.id).select().single();
  if (error) return res.status(400).json({ error: error.message });
  res.json(data);
});

// DELETE /api/admin/notifications/:id
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  const { error } = await supabase.from('notifications').delete().eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  res.json({ success: true });
});

export default router;
