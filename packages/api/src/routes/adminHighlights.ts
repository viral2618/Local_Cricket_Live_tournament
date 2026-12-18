import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { invalidateHighlightsCache } from './highlights';
import { isUuid } from '../utils/validation';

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

// PATCH /api/admin/highlights/:id — supports pin toggle, timestamp trimming, relabeling, and video ID backfill
router.patch('/:id', authMiddleware, adminOnly, async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid highlight ID' });
  const updates: Record<string, unknown> = {};
  if (typeof req.body.pinned === 'boolean') updates.pinned = req.body.pinned;
  if (req.body.yt_seconds !== undefined || req.body.ytSeconds !== undefined) {
    const rawSec = req.body.yt_seconds ?? req.body.ytSeconds;
    const sec = Math.max(0, Math.round(Number(rawSec)));
    if (Number.isFinite(sec)) updates.yt_seconds = sec;
  }
  if (typeof req.body.label === 'string' && req.body.label.trim()) {
    updates.label = req.body.label.trim().slice(0, 120);
  }
  if (typeof req.body.yt_video_id === 'string' || typeof req.body.ytVideoId === 'string') {
    updates.yt_video_id = String(req.body.yt_video_id ?? req.body.ytVideoId).trim().slice(0, 24);
  }
  if (typeof req.body.batter === 'string') {
    updates.batter = req.body.batter.trim().slice(0, 60);
  }
  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'Nothing to update' });
  }
  const { data, error } = await supabase
    .from('highlights')
    .update(updates)
    .eq('id', req.params.id)
    .select()
    .maybeSingle();
  if (error) return res.status(400).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Highlight not found' });
  invalidateHighlightsCache(data.match_id);
  res.json({
    id: data.id,
    match_id: data.match_id,
    type: data.type,
    label: data.label,
    ytVideoId: data.yt_video_id || '',
    ytSeconds: data.yt_seconds ?? 0,
    batter: data.batter || '',
    pinned: !!data.pinned,
    created_at: data.created_at,
  });
});

// DELETE /api/admin/highlights/:id
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid highlight ID' });
  const { data } = await supabase.from('highlights').select('match_id').eq('id', req.params.id).maybeSingle();
  const { error } = await supabase.from('highlights').delete().eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  invalidateHighlightsCache(data?.match_id);
  res.json({ success: true });
});

export default router;
