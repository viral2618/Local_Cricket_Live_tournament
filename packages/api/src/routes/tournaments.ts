import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';

const router = Router();

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

// GET /api/admin/tournaments
router.get('/', authMiddleware, adminOnly, async (_req, res) => {
  const { data, error } = await supabase.from('tournaments').select('*').order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json((data || []).map((t: any) => ({ ...t, match_count: 0 })));
});

// POST /api/admin/tournaments
router.post('/', authMiddleware, adminOnly, async (req, res) => {
  const { name, sponsor, status } = req.body;
  if (!name) return res.status(400).json({ error: 'name required' });
  const safeStatus = ['upcoming', 'live', 'completed'].includes(status) ? status : 'upcoming';
  const { data, error } = await supabase.from('tournaments').insert({
    name: String(name).trim().slice(0, 120), sponsor: sponsor || null, status: safeStatus,
  }).select().single();
  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json({ ...data, match_count: 0 });
});

// PATCH /api/admin/tournaments/:id
router.patch('/:id', authMiddleware, adminOnly, async (req, res) => {
  const { data, error } = await supabase.from('tournaments').update(req.body).eq('id', req.params.id).select().single();
  if (error) return res.status(400).json({ error: error.message });
  res.json(data);
});

// DELETE /api/admin/tournaments/:id
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  const { error } = await supabase.from('tournaments').delete().eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  res.json({ success: true });
});

export default router;
