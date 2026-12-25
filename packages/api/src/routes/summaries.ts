import { Router } from 'express';
import { supabase } from '../services/supabase';
import { getOrSetCached } from '../services/routeCache';

const router = Router();

// GET /api/summaries/:matchId — returns all summaries for a match (L1 30s + Redis L2 5m)
router.get('/:matchId', async (req, res) => {
  const matchId = String(req.params.matchId || '').trim();
  try {
    const { value, source } = await getOrSetCached(
      `summaries:${matchId}`,
      async () => {
        const { data, error } = await supabase
          .from('match_summaries')
          .select('match_id, match_title, score, highlights, created_at')
          .eq('match_id', matchId)
          .order('created_at', { ascending: true });
        if (error) throw new Error(error.message);
        return (data || []).map((r: any) => ({
          matchId: r.match_id,
          matchTitle: r.match_title,
          score: r.score,
          highlights: r.highlights,
          createdAt: r.created_at,
        }));
      },
      { l1TtlSec: 30, l2TtlSec: 300 }
    );
    res.setHeader('X-Cache', source);
    res.json(value);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load summaries' });
  }
});

export default router;
