import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { invalidateMatchesCache } from './matches';
import { isUuid } from '../utils/validation';

const router = Router();

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

// GET /api/admin/tournaments — includes live match_count & linked matches summary
router.get('/', authMiddleware, adminOnly, async (_req, res) => {
  const [tournRes, matchesRes] = await Promise.all([
    supabase.from('tournaments').select('*').order('created_at', { ascending: false }),
    supabase.from('matches').select('id, title, status, tournament_id, live_score, match_date'),
  ]);
  if (tournRes.error) return res.status(500).json({ error: tournRes.error.message });
  const counts: Record<string, number> = {};
  const matchesByTourn: Record<string, any[]> = {};
  if (!matchesRes.error && Array.isArray(matchesRes.data)) {
    for (const m of matchesRes.data) {
      if (m.tournament_id) {
        counts[m.tournament_id] = (counts[m.tournament_id] || 0) + 1;
        if (!matchesByTourn[m.tournament_id]) matchesByTourn[m.tournament_id] = [];
        matchesByTourn[m.tournament_id].push(m);
      }
    }
  }
  res.json(
    (tournRes.data || []).map((t: any) => ({
      ...t,
      match_count: counts[t.id] || 0,
      matches: matchesByTourn[t.id] || [],
    }))
  );
});

// POST /api/admin/tournaments
router.post('/', authMiddleware, adminOnly, async (req, res) => {
  const { name, sponsor, status } = req.body;
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'name required' });
  const safeStatus = ['upcoming', 'live', 'completed'].includes(status) ? status : 'upcoming';
  const { data, error } = await supabase
    .from('tournaments')
    .insert({
      name: String(name).trim().slice(0, 120),
      sponsor: sponsor ? String(sponsor).trim().slice(0, 120) : null,
      status: safeStatus,
    })
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  res.status(201).json({ ...data, match_count: 0, matches: [] });
});

// PATCH /api/admin/tournaments/:id
router.patch('/:id', authMiddleware, adminOnly, async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid tournament ID' });
  const updates: Record<string, unknown> = {};
  if (typeof req.body.name === 'string' && req.body.name.trim()) {
    updates.name = req.body.name.trim().slice(0, 120);
  }
  if (req.body.sponsor !== undefined) {
    updates.sponsor = req.body.sponsor ? String(req.body.sponsor).trim().slice(0, 120) : null;
  }
  if (['upcoming', 'live', 'completed'].includes(req.body.status)) {
    updates.status = req.body.status;
  }
  if (!Object.keys(updates).length) return res.status(400).json({ error: 'Nothing to update' });
  const { data, error } = await supabase
    .from('tournaments')
    .update(updates)
    .eq('id', req.params.id)
    .select()
    .maybeSingle();
  if (error) return res.status(400).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Tournament not found' });
  res.json(data);
});

// DELETE /api/admin/tournaments/:id — guards linked matches unless ?detach=true
router.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid tournament ID' });
  const detach = req.query.detach === 'true';
  const linkedRes = await supabase
    .from('matches')
    .select('id')
    .eq('tournament_id', req.params.id);

  if (!linkedRes.error && Array.isArray(linkedRes.data) && linkedRes.data.length > 0) {
    if (!detach) {
      return res.status(409).json({
        error: `This tournament has ${linkedRes.data.length} linked match(es). Detach them first or confirm delete with detach.`,
        linked_matches: linkedRes.data.length,
      });
    }
    await supabase.from('matches').update({ tournament_id: null }).eq('tournament_id', req.params.id);
    invalidateMatchesCache();
  }

  const { error } = await supabase.from('tournaments').delete().eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  res.json({ success: true });
});

export default router;
