import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';

const router = Router();

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

// GET /api/admin/reports/stats
router.get('/stats', authMiddleware, adminOnly, async (_req, res) => {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const [matchesRes, usersRes, newUsersRes] = await Promise.all([
    supabase.from('matches').select('id, status'),
    supabase.from('users').select('id'),
    supabase.from('users').select('id').gte('created_at', weekAgo),
  ]);
  const matchRows = matchesRes.data || [];
  res.json({
    total_matches: matchRows.length,
    live_matches: matchRows.filter((m: any) => m.status === 'live').length,
    total_viewers: 0,
    ad_views: 0,
    ad_taps: 0,
    new_users: (newUsersRes.data || []).length,
  });
});

// GET /api/admin/reports/recent
router.get('/recent', authMiddleware, adminOnly, async (_req, res) => {
  const [matchesRes, highlightsRes] = await Promise.all([
    supabase.from('matches').select('id, title, status, created_at').order('created_at', { ascending: false }).limit(10),
    supabase.from('highlights').select('match_id'),
  ]);
  const clipCount: Record<string, number> = {};
  for (const h of highlightsRes.data || []) clipCount[h.match_id] = (clipCount[h.match_id] || 0) + 1;
  res.json((matchesRes.data || []).map((m: any) => ({
    id: m.id,
    title: m.title,
    viewers: 0,
    peak_minute: 0,
    ad_views: 0,
    ad_taps: 0,
    clips: clipCount[m.id] || 0,
    status: m.status,
    created_at: m.created_at,
  })));
});

export default router;
