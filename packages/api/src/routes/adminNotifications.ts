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
  const { title, body, type, audience, match_id } = req.body;
  if (!title || !body) return res.status(400).json({ error: 'title and body required' });
  const { data, error } = await supabase.from('notifications').insert({
    title, body, type: type || 'custom', audience: audience || 'all', match_id: match_id || null,
  }).select().single();
  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json(data);
});

// PATCH /api/admin/notifications/:id
router.patch('/:id', authMiddleware, adminOnly, async (req, res) => {
  const { data, error } = await supabase.from('notifications').update(req.body).eq('id', req.params.id).select().single();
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
