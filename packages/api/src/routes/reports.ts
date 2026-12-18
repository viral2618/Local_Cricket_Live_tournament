import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import {
  getGlobalViewerStats,
  getMatchPeakViewers,
  getMatchTotalViewers,
  getMatchViewerCount,
  getAdTelemetry,
} from '../services/matchTelemetry';

const router = Router();

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

// GET /api/admin/reports/stats
router.get('/stats', authMiddleware, adminOnly, async (_req, res) => {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const [matchesRes, usersRes, newUsersRes, adsRes, highlightsRes] = await Promise.all([
    supabase.from('matches').select('id, status'),
    supabase.from('users').select('id'),
    supabase.from('users').select('id').gte('created_at', weekAgo),
    supabase.from('advertisements').select('id, impressions, taps, amount_inr, payment_status'),
    supabase.from('highlights').select('id'),
  ]);
  if (matchesRes.error) return res.status(500).json({ error: matchesRes.error.message });
  const matchRows = matchesRes.data || [];
  const viewerStats = getGlobalViewerStats();
  const liveAdStats = getAdTelemetry();

  let dbAdViews = 0;
  let dbAdTaps = 0;
  let sponsorRevenue = 0;
  if (!adsRes.error && Array.isArray(adsRes.data)) {
    for (const ad of adsRes.data as any[]) {
      dbAdViews += Number(ad.impressions) || 0;
      dbAdTaps += Number(ad.taps) || 0;
      if (ad.payment_status === 'paid') sponsorRevenue += Number(ad.amount_inr) || 0;
    }
  }

  res.json({
    total_matches: matchRows.length,
    live_matches: matchRows.filter((m: any) => m.status === 'live').length,
    live_viewers: viewerStats.liveViewers,
    peak_viewers: viewerStats.totalPeak,
    total_viewers: viewerStats.totalSessions,
    ad_views: Math.max(dbAdViews, liveAdStats.views),
    ad_taps: Math.max(dbAdTaps, liveAdStats.taps),
    total_clips: (highlightsRes.data || []).length,
    total_users: (usersRes.data || []).length,
    new_users: (newUsersRes.data || []).length,
    sponsor_revenue_inr: sponsorRevenue,
  });
});

// GET /api/admin/reports/recent
router.get('/recent', authMiddleware, adminOnly, async (_req, res) => {
  const [matchesRes, highlightsRes, summariesRes] = await Promise.all([
    supabase.from('matches').select('id, title, status, created_at, match_date, venue').order('created_at', { ascending: false }).limit(15),
    supabase.from('highlights').select('match_id'),
    supabase.from('match_summaries').select('match_id, highlights'),
  ]);
  if (matchesRes.error) return res.status(500).json({ error: matchesRes.error.message });
  const clipCount: Record<string, number> = {};
  for (const h of highlightsRes.data || []) clipCount[h.match_id] = (clipCount[h.match_id] || 0) + 1;
  for (const s of summariesRes.data || []) {
    if (!clipCount[s.match_id] && Array.isArray(s.highlights)) {
      clipCount[s.match_id] = s.highlights.length;
    }
  }
  res.json(
    (matchesRes.data || []).map((m: any) => {
      const adT = getAdTelemetry(m.id);
      return {
        id: m.id,
        title: m.title,
        venue: m.venue || '',
        live_viewers: getMatchViewerCount(m.id),
        viewers: getMatchTotalViewers(m.id),
        peak_viewers: getMatchPeakViewers(m.id),
        peak_minute: getMatchPeakViewers(m.id),
        ad_views: adT.views,
        ad_taps: adT.taps,
        clips: clipCount[m.id] || 0,
        status: m.status,
        created_at: m.created_at || m.match_date,
      };
    })
  );
});

export default router;
