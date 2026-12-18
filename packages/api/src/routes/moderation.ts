import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { isUuid } from '../utils/validation';

const router = Router();

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

// GET /api/admin/moderation/reports
router.get('/reports', authMiddleware, adminOnly, async (_req, res) => {
  const { data, error } = await supabase.from('moderation_reports').select('*').order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

// PATCH /api/admin/moderation/reports/:id
router.patch('/reports/:id', authMiddleware, adminOnly, async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid report ID' });
  const status = req.body.status;
  if (!['open', 'resolved', 'dismissed'].includes(status)) return res.status(400).json({ error: 'status must be open, resolved or dismissed' });
  const { data, error } = await supabase.from('moderation_reports').update({ status }).eq('id', req.params.id).select().maybeSingle();
  if (error) return res.status(400).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Report not found' });
  res.json(data);
});

// POST /api/admin/moderation/users/:id/ban
router.post('/users/:id/ban', authMiddleware, adminOnly, async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid user ID' });
  const { data, error } = await supabase.from('users').update({ is_banned: true }).eq('id', req.params.id).select('id').maybeSingle();
  if (error) return res.status(400).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'User not found' });
  res.json({ success: true, user_id: data.id });
});

export default router;
