import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { logAdminAction } from '../services/auditLog';

const router = Router();

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

// GET /api/admin/tournaments
router.get('/', authMiddleware, adminOnly, async (_req, res) => {
  const [{ data, error }, matchesRes] = await Promise.all([
    supabase.from('tournaments').select('*').order('created_at', { ascending: false }),
    supabase.from('matches').select('tournament_id'),
  ]);
  if (error) return res.status(500).json({ error: error.message });
  const counts: Record<string, number> = {};
  if (!matchesRes.error) {
    for (const m of matchesRes.data || []) {
      const tid = (m as any).tournament_id;
      if (tid) counts[tid] = (counts[tid] || 0) + 1;
    }
  }
  res.json((data || []).map((t: any) => ({ ...t, match_count: counts[t.id] || 0 })));
});

// POST /api/admin/tournaments
router.post('/', authMiddleware, adminOnly, async (req, res) => {
  const { name, sponsor, status } = req.body || {};
  if (!name || typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'name required' });
  const safeStatus = ['upcoming', 'live', 'completed'].includes(status) ? status : 'upcoming';
  const safeSponsor = typeof sponsor === 'string' && sponsor.trim() ? sponsor.trim().slice(0, 120) : null;
  const { data, error } = await supabase.from('tournaments').insert({
    name: name.trim().slice(0, 120), sponsor: safeSponsor, status: safeStatus,
  }).select().single();
  if (error) return res.status(400).json({ error: error.message });
  logAdminAction({
    actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
    action: 'tournament.create',
    target: `tournament:${data.id}`,
    detail: `${data.name} (${data.status})`,
  });
  res.status(201).json({ ...data, match_count: 0 });
});

// PATCH /api/admin/tournaments/:id
router.patch('/:id', authMiddleware, adminOnly, async (req, res) => {
  const updates: Record<string, unknown> = {};
  if (typeof req.body?.name === 'string' && req.body.name.trim()) {
    updates.name = req.body.name.trim().slice(0, 120);
  }
  if (req.body?.sponsor === null) {
    updates.sponsor = null;
  } else if (typeof req.body?.sponsor === 'string') {
    updates.sponsor = req.body.sponsor.trim().slice(0, 120) || null;
  }
  if (typeof req.body?.status === 'string' && ['upcoming', 'live', 'completed'].includes(req.body.status)) {
    updates.status = req.body.status;
  }
  if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'Nothing valid to update' });
  const { data, error } = await supabase.from('tournaments').update(updates).eq('id', req.params.id).select().single();
  if (error) return res.status(400).json({ error: error.message });
  logAdminAction({
    actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
    action: 'tournament.update',
    target: `tournament:${req.params.id}`,
    detail: Object.keys(updates).join(', '),
  });
  res.json(data);
});

// DELETE /api/admin/tournaments/:id
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  const { error } = await supabase.from('tournaments').delete().eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  logAdminAction({
    actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
    action: 'tournament.delete',
    target: `tournament:${req.params.id}`,
  });
  res.json({ success: true });
});

export default router;
