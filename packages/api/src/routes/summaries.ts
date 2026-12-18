import { Router } from 'express';
import { supabase } from '../services/supabase';

const router = Router();

// GET /api/summaries/:matchId — returns all summaries for a match, ordered oldest→newest
router.get('/:matchId', async (req, res) => {
  const { data, error } = await supabase
    .from('match_summaries')
    .select('match_id, match_title, score, highlights, created_at')
    .eq('match_id', req.params.matchId)
    .order('created_at', { ascending: true });
  if (error) return res.status(500).json({ error: error.message });
  const list = (data || []).map((r: any) => ({
    matchId: r.match_id,
    matchTitle: r.match_title,
    score: r.score,
    highlights: r.highlights,
    createdAt: r.created_at,
  }));
  res.json(list);
});

export default router;
