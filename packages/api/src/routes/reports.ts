import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { getRedis } from '../notifications/redis';

const router = Router();

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

async function loadAdTotalsForMatches(matchIds: string[]) {
  const byMatch = new Map<string, { views: number; taps: number }>();
  let totalViews = 0;
  let totalTaps = 0;
  try {
    const { data: ads } = await supabase
      .from('advertisements')
      .select('id, match_id')
      .limit(500);
    const adRows = (ads || []) as Array<{ id: string; match_id?: string | null }>;
    if (adRows.length === 0) return { totalViews, totalTaps, byMatch };
    const client = getRedis();
    const pipe = client.pipeline();
    for (const ad of adRows) {
      pipe.hgetall(`gc:ad:metrics:h:${ad.id}`);
      pipe.get(`gc:ad:metrics:${ad.id}`);
    }
    const results = await pipe.exec();
    const allowedMatchIds = new Set(matchIds);
    for (let i = 0; i < adRows.length; i++) {
      let views = 0;
      let taps = 0;
      const h = results?.[i * 2]?.[1] as Record<string, string> | null;
      if (h) {
        views += Number(h.impressions ?? h.views) || 0;
        taps += Number(h.clicks ?? h.taps) || 0;
      }
      const legacy = results?.[i * 2 + 1]?.[1] as string | null;
      if (legacy) {
        try {
          const parsed = JSON.parse(legacy);
          views += Number(parsed?.impressions ?? parsed?.views) || 0;
          taps += Number(parsed?.clicks ?? parsed?.taps) || 0;
        } catch {}
      }
      totalViews += views;
      totalTaps += taps;
      const mid = adRows[i].match_id;
      if (mid && (allowedMatchIds.size === 0 || allowedMatchIds.has(mid))) {
        const cur = byMatch.get(mid) || { views: 0, taps: 0 };
        cur.views += views;
        cur.taps += taps;
        byMatch.set(mid, cur);
      }
    }
  } catch {}
  return { totalViews, totalTaps, byMatch };
}

// GET /api/admin/reports/stats
router.get('/stats', authMiddleware, adminOnly, async (_req, res) => {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const [matchesRes, newUsersRes, adTotals] = await Promise.all([
    supabase.from('matches').select('id, status'),
    supabase.from('users').select('id', { count: 'exact', head: true }).gte('created_at', weekAgo),
    loadAdTotalsForMatches([]),
  ]);
  if (matchesRes.error) return res.status(500).json({ error: matchesRes.error.message });
  const matchRows = matchesRes.data || [];
  res.json({
    total_matches: matchRows.length,
    live_matches: matchRows.filter((m: any) => m.status === 'live').length,
    total_viewers: 0,
    ad_views: adTotals.totalViews,
    ad_taps: adTotals.totalTaps,
    new_users: Number(newUsersRes.count) || 0,
  });
});

// GET /api/admin/reports/recent
router.get('/recent', authMiddleware, adminOnly, async (_req, res) => {
  const matchesRes = await supabase
    .from('matches')
    .select('id, title, status, created_at')
    .order('created_at', { ascending: false })
    .limit(10);
  if (matchesRes.error) return res.status(500).json({ error: matchesRes.error.message });
  const recentMatches = (matchesRes.data || []) as any[];
  if (recentMatches.length === 0) return res.json([]);

  const recentIds = recentMatches.map((m) => m.id);
  const [highlightsRes, adTotals] = await Promise.all([
    supabase.from('highlights').select('match_id').in('match_id', recentIds),
    loadAdTotalsForMatches(recentIds),
  ]);
  const clipCount: Record<string, number> = {};
  for (const h of highlightsRes.data || []) clipCount[h.match_id] = (clipCount[h.match_id] || 0) + 1;
  res.json(recentMatches.map((m: any) => {
    const mAds = adTotals.byMatch.get(m.id);
    return {
      id: m.id,
      title: m.title,
      viewers: 0,
      peak_minute: 0,
      ad_views: mAds?.views || 0,
      ad_taps: mAds?.taps || 0,
      clips: clipCount[m.id] || 0,
      status: m.status,
      created_at: m.created_at,
    };
  }));
});

export default router;
