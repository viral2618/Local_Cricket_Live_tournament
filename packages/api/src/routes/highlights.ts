import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';

const router = Router();

// GET /api/highlights/:matchId
router.get('/:matchId', async (req, res) => {
  const { data, error } = await supabase
    .from('highlights')
    .select('id, type, label, yt_video_id, yt_seconds, batter, created_at')
    .eq('match_id', req.params.matchId)
    .order('created_at', { ascending: true });
  if (error) return res.status(500).json({ error: error.message });
  // Map snake_case to camelCase for frontend
  res.json((data || []).map((h: any) => ({
    id: h.id,
    type: h.type,
    label: h.label,
    ytVideoId: h.yt_video_id,
    ytSeconds: h.yt_seconds,
    batter: h.batter,
    created_at: h.created_at,
  })));
});

// POST /api/highlights/:matchId — admin only
router.post('/:matchId', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { type, label, ytVideoId, ytSeconds, batter } = req.body;
  if (!type || !label) return res.status(400).json({ error: 'type and label required' });
  const { data, error } = await supabase
    .from('highlights')
    .insert({
      match_id: req.params.matchId,
      type,
      label,
      yt_video_id: ytVideoId || '',
      yt_seconds: ytSeconds || 0,
      batter: batter || '',
    })
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json({
    id: data.id,
    type: data.type,
    label: data.label,
    ytVideoId: data.yt_video_id,
    ytSeconds: data.yt_seconds,
    batter: data.batter,
    created_at: data.created_at,
  });
});

export default router;
