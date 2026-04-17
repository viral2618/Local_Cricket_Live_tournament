import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';

const router = Router();

// GET /api/matches — public, returns all matches
router.get('/', async (_req, res) => {
  const { data, error } = await supabase
    .from('matches')
    .select('id, title, venue, status, match_date, team_home, team_away, streaming_enabled, created_by, reel_clips')
    .order('match_date', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// GET /api/matches/mine — admin only, returns only their own matches
router.get('/mine', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { data, error } = await supabase
    .from('matches')
    .select('id, title, venue, status, match_date, team_home, team_away, streaming_enabled, created_by, reel_clips')
    .eq('created_by', (req as any).user.id)
    .order('match_date', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// GET /api/matches/:id
router.get('/:id', async (req, res) => {
  const { data, error } = await supabase
    .from('matches')
    .select('id, title, venue, status, match_date, team_home, team_away, streaming_enabled, reel_clips')
    .eq('id', req.params.id)
    .single();
  if (error) return res.status(404).json({ error: 'Match not found' });
  res.json(data);
});

// POST /api/matches — admin only
router.post('/', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { title, venue, match_date, status } = req.body;
  if (!title) return res.status(400).json({ error: 'title required' });
  const { data, error } = await supabase
    .from('matches')
    .insert({ title, venue, match_date, status: status || 'live', created_by: (req as any).user.id })
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json(data);
});

// PATCH /api/matches/:id — admin only, own matches only
router.patch('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { status, title, venue, streaming_enabled } = req.body;
  const updates: Record<string, unknown> = {};
  if (status !== undefined) updates.status = status;
  if (title !== undefined) updates.title = title;
  if (venue !== undefined) updates.venue = venue;
  if (streaming_enabled !== undefined) updates.streaming_enabled = streaming_enabled;
  if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'Nothing to update' });
  const { data, error } = await supabase
    .from('matches')
    .update(updates)
    .eq('id', req.params.id)
    .eq('created_by', (req as any).user.id)
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  res.json(data);
});

// DELETE /api/matches/:id — admin only, own matches only
router.delete('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { error } = await supabase
    .from('matches')
    .delete()
    .eq('id', req.params.id)
    .eq('created_by', (req as any).user.id);
  if (error) return res.status(400).json({ error: error.message });
  res.json({ success: true });
});

export default router;
