import { Router, Request, Response, NextFunction } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { isUuid } from '../utils/validation';

interface AuthedReq extends Request {
  user?: { id?: string; email?: string; role?: string; matchId?: string; cameraKey?: string };
}

const router = Router();
const highlightsCache = new Map<string, { data: any[]; ts: number }>();
const HIGHLIGHTS_CACHE_TTL_MS = 10_000;

export function invalidateHighlightsCache(matchId?: string) {
  if (matchId) highlightsCache.delete(matchId);
  highlightsCache.delete('__pinned__');
  if (!matchId) highlightsCache.clear();
}

async function canScoreMatchHttp(matchId: string, user?: AuthedReq['user']): Promise<boolean> {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const email = String(user.email || '').trim().toLowerCase();
  if (!email) return false;
  const { data } = await supabase
    .from('scorers')
    .select('id')
    .eq('match_id', matchId)
    .eq('is_active', true)
    .ilike('email', email)
    .limit(1);
  return Array.isArray(data) && data.length > 0;
}

// GET /api/highlights/pinned — public pinned highlights for Home rail (falls back to recent clips if none pinned)
router.get('/pinned', async (_req, res) => {
  const cached = highlightsCache.get('__pinned__');
  if (cached && Date.now() - cached.ts < HIGHLIGHTS_CACHE_TTL_MS) {
    return res.json(cached.data);
  }
  const [hlRes, matchesRes] = await Promise.all([
    supabase.from('highlights').select('*').order('created_at', { ascending: false }).limit(40),
    supabase.from('matches').select('id, title, venue'),
  ]);
  if ((hlRes as any)._networkFallback) {
    return res.status(503).json({ error: 'Database temporarily unavailable' });
  }
  if (hlRes.error) return res.status(500).json({ error: hlRes.error.message });
  if (matchesRes.error) {
    console.warn('[Highlights] match metadata lookup warning:', matchesRes.error.message);
  }
  const matchMap: Record<string, { title: string; venue?: string }> = {};
  for (const m of matchesRes.data || []) matchMap[m.id] = { title: m.title, venue: m.venue };

  const all = (hlRes.data || []).map((h: any) => ({
    id: h.id,
    match_id: h.match_id,
    match_title: matchMap[h.match_id]?.title || 'Live Match',
    venue: matchMap[h.match_id]?.venue || '',
    type: h.type,
    label: h.label,
    ytVideoId: h.yt_video_id || '',
    ytSeconds: h.yt_seconds ?? 0,
    batter: h.batter || '',
    pinned: !!h.pinned,
    created_at: h.created_at,
  }));

  const pinned = all.filter((h) => h.pinned);
  const result = (pinned.length > 0 ? pinned : all).slice(0, 12);
  highlightsCache.set('__pinned__', { data: result, ts: Date.now() });
  res.json(result);
});

// GET /api/highlights/:matchId — falls back to archived match_summaries & reel_clips for completed matches
router.get('/:matchId', async (req, res) => {
  const { matchId } = req.params;
  if (!isUuid(matchId)) return res.status(400).json({ error: 'Invalid match ID' });
  const cached = highlightsCache.get(matchId);
  if (cached && Date.now() - cached.ts < HIGHLIGHTS_CACHE_TTL_MS) {
    return res.json(cached.data);
  }
  const hlQuery = await supabase
    .from('highlights')
    .select('id, type, label, yt_video_id, yt_seconds, batter, created_at')
    .eq('match_id', matchId)
    .order('created_at', { ascending: true });
  if ((hlQuery as any)._networkFallback) {
    return res.status(503).json({ error: 'Database temporarily unavailable' });
  }
  const { data, error } = hlQuery;
  if (error) return res.status(500).json({ error: error.message });

  let rows = (data || []).map((h: any) => ({
    id: h.id,
    type: h.type,
    label: h.label,
    ytVideoId: h.yt_video_id,
    ytSeconds: h.yt_seconds,
    batter: h.batter,
    created_at: h.created_at,
  }));

  // Archived fallback: when match was completed/reset, highlights moved to match_summaries
  if (rows.length === 0) {
    const { data: summaries } = await supabase
      .from('match_summaries')
      .select('highlights, created_at')
      .eq('match_id', matchId)
      .order('created_at', { ascending: false })
      .limit(1);
    const archived = summaries?.[0]?.highlights;
    if (Array.isArray(archived) && archived.length > 0) {
      rows = archived.map((h: any, idx: number) => ({
        id: h.id || `arch-${idx}`,
        type: h.type || '6',
        label: h.label || 'Highlight',
        ytVideoId: h.ytVideoId || h.yt_video_id || '',
        ytSeconds: h.ytSeconds ?? h.yt_seconds ?? 0,
        batter: h.batter || '',
        created_at: h.created_at || summaries?.[0]?.created_at || new Date().toISOString(),
        archived: true,
      }));
    } else {
      const { data: matchRow } = await supabase
        .from('matches')
        .select('reel_clips')
        .eq('id', matchId)
        .maybeSingle();
      if (Array.isArray(matchRow?.reel_clips) && matchRow.reel_clips.length > 0) {
        rows = matchRow.reel_clips.map((c: any, idx: number) => ({
          id: `reel-${idx}`,
          type: c.type || '6',
          label: c.label || 'Highlight',
          ytVideoId: c.ytVideoId || '',
          ytSeconds: c.ytSeconds ?? 0,
          batter: c.batter || '',
          created_at: new Date().toISOString(),
          archived: true,
        }));
      }
    }
  }

  highlightsCache.set(matchId, { data: rows, ts: Date.now() });
  res.json(rows);
});

// POST /api/highlights/:matchId — admin or assigned scorer
router.post('/:matchId', authMiddleware, async (req: AuthedReq, res: Response, _next: NextFunction) => {
  if (!isUuid(req.params.matchId)) return res.status(400).json({ error: 'Invalid match ID' });
  const allowed = await canScoreMatchHttp(req.params.matchId, req.user);
  if (!allowed) return res.status(403).json({ error: 'Forbidden' });
  const { type, label, ytVideoId, ytSeconds, batter } = req.body;
  if (!type || !label) return res.status(400).json({ error: 'type and label required' });
  const { data, error } = await supabase
    .from('highlights')
    .insert({
      match_id: req.params.matchId,
      type,
      label,
      yt_video_id: ytVideoId || '',
      yt_seconds: Math.max(0, Math.round(Number(ytSeconds) || 0)),
      batter: batter || '',
    })
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  invalidateHighlightsCache(req.params.matchId);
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
