import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { buildHighlightPackage, finalizeMatchHighlights, invalidateHighlightsCache } from './highlights';
import { emitToMatch } from '../services/socketHub';

const router = Router();

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

// GET /api/admin/highlights
router.get('/', authMiddleware, adminOnly, async (req: any, res) => {
  const { data: myMatches, error: mErr } = await supabase
    .from('matches')
    .select('id, title')
    .eq('created_by', req.user.id);
  if (mErr) return res.status(500).json({ error: mErr.message });
  const matchIds = (myMatches || []).map((m: any) => m.id).filter(Boolean);
  if (matchIds.length === 0) return res.json([]);
  const { data, error } = await supabase
    .from('highlights')
    .select('*')
    .in('match_id', matchIds)
    .order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  const titleById: Record<string, string> = {};
  for (const m of myMatches || []) titleById[m.id] = m.title;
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
router.patch('/:id', authMiddleware, adminOnly, async (req: any, res) => {
  if (typeof req.body?.pinned !== 'boolean') return res.status(400).json({ error: 'pinned (boolean) required' });
  const { data: existing } = await supabase.from('highlights').select('match_id').eq('id', req.params.id).single();
  if (!existing?.match_id) return res.status(404).json({ error: 'Highlight not found' });
  const { data: matchRow } = await supabase.from('matches').select('created_by').eq('id', existing.match_id).single();
  if (!matchRow || matchRow.created_by !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
  const { data, error } = await supabase.from('highlights').update({ pinned: req.body.pinned }).eq('id', req.params.id).select().single();
  if (error) return res.status(400).json({ error: error.message });
  invalidateHighlightsCache(data?.match_id);
  res.json(data);
});

// DELETE /api/admin/highlights/:id
router.delete('/:id', authMiddleware, adminOnly, async (req: any, res) => {
  const { data: existing } = await supabase.from('highlights').select('match_id').eq('id', req.params.id).single();
  if (!existing?.match_id) return res.status(404).json({ error: 'Highlight not found' });
  const { data: matchRow } = await supabase.from('matches').select('created_by, status').eq('id', existing.match_id).single();
  if (!matchRow || matchRow.created_by !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
  const { error } = await supabase.from('highlights').delete().eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  if (matchRow.status === 'completed') {
    await finalizeMatchHighlights(existing.match_id, { clearIfEmpty: true });
  } else {
    invalidateHighlightsCache(existing.match_id);
  }
  const pkg = await buildHighlightPackage(existing.match_id);
  emitToMatch(existing.match_id, 'highlight:package', pkg);
  emitToMatch(existing.match_id, 'highlight:list', pkg.ready ? pkg.highlights : []);
  res.json({ success: true });
});

export default router;
