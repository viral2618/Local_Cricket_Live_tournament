import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { invalidateHighlightsCache } from './highlights';

const router = Router();

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

// GET /api/admin/highlights
router.get('/', authMiddleware, adminOnly, async (_req, res) => {
  const [{ data, error }, matchesRes] = await Promise.all([
    supabase.from('highlights').select('*').order('created_at', { ascending: false }),
    supabase.from('matches').select('id, title'),
  ]);
  if (error) return res.status(500).json({ error: error.message });
  const titleById: Record<string, string> = {};
  for (const m of matchesRes.data || []) titleById[m.id] = m.title;
  res.json((data || []).map((h: any) => ({
    id: h.id,
    match_id: h.match_id,
    match_title: titleById[h.match_id] || null,
    type: h.type,
    label: h.label,
    ytVideoId: h.yt_video_id || '',
    ytSeconds: h.yt_seconds ?? 0,
    batter: h.batter || '',
    pinned: !!h.pinned,
    created_at: h.created_at,
  })));
});

// PATCH /api/admin/highlights/:id
router.patch('/:id', authMiddleware, adminOnly, async (req, res) => {
  if (typeof req.body.pinned !== 'boolean') return res.status(400).json({ error: 'pinned (boolean) required' });
  const { data, error } = await supabase.from('highlights').update({ pinned: req.body.pinned }).eq('id', req.params.id).select().single();
  if (error) return res.status(400).json({ error: error.message });
  invalidateHighlightsCache(data?.match_id);
  res.json(data);
});

// DELETE /api/admin/highlights/:id
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  const { data } = await supabase.from('highlights').select('match_id').eq('id', req.params.id).single();
  const { error } = await supabase.from('highlights').delete().eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  invalidateHighlightsCache(data?.match_id);
  res.json({ success: true });
});

export default router;
