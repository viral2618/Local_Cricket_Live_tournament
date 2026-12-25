import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { logAdminAction } from '../services/auditLog';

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
  const status = req.body.status;
  if (!['open', 'resolved', 'dismissed'].includes(status)) return res.status(400).json({ error: 'status must be open, resolved or dismissed' });
  const { data, error } = await supabase.from('moderation_reports').update({ status }).eq('id', req.params.id).select().single();
  if (error) return res.status(400).json({ error: error.message });
  logAdminAction({
    actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
    action: 'moderation.report_status',
    target: `report:${req.params.id}`,
    detail: `status=${status}`,
  });
  res.json(data);
});

// POST /api/admin/moderation/users/:id/ban
router.post('/users/:id/ban', authMiddleware, adminOnly, async (req, res) => {
  const { data, error } = await supabase.from('users').update({ is_banned: true }).eq('id', req.params.id).select('id').single();
  if (error) return res.status(400).json({ error: error.message });
  logAdminAction({
    actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
    action: 'moderation.user_ban',
    target: `user:${data.id}`,
  });
  res.json({ success: true, user_id: data.id });
});

export default router;
