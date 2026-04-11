import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';

const router = Router();

// GET /api/matches
router.get('/', async (_req, res) => {
  const { data, error } = await supabase
    .from('matches')
    .select('id, title, venue, status, match_date, team_home, team_away')
    .order('match_date', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// GET /api/matches/:id
router.get('/:id', async (req, res) => {
  const { data, error } = await supabase
    .from('matches')
    .select('id, title, venue, status, match_date, team_home, team_away')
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
    .insert({ title, venue, match_date, status: status || 'live' })
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json(data);
});

export default router;
