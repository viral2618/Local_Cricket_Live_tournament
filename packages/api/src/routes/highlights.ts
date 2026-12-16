import { Router, Request, Response, NextFunction, raw } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';

interface AuthedReq extends Request {
  user?: { id?: string; email?: string; role?: string; matchId?: string; cameraKey?: string };
}

const router = Router();
const highlightsCache = new Map<string, { data: any[]; ts: number }>();
const HIGHLIGHTS_CACHE_TTL_MS = 10_000;

export function invalidateHighlightsCache(matchId?: string) {
  if (matchId) highlightsCache.delete(matchId);
  else highlightsCache.clear();
}

// ── WebRTC highlight clip upload ──
// Publisher phone records 12s of its local stream when an event fires and
// uploads the raw milliseconds blob here; the clip's public URL lands on
// the highlight row (clip_url) so feeds can play the moment without YouTube.
const CLIP_BUCKET = 'highlight-clips';
const CLIP_EXTS: Record<string, string> = { webm: 'video/webm', mp4: 'video/mp4', ogg: 'video/ogg' };
let clipBucketReady = false;

async function ensureClipBucket(): Promise<void> {
  if (clipBucketReady) return;
  try {
    const { error } = await supabase.storage.createBucket(CLIP_BUCKET, { public: true });
    // 'Duplicate' error = bucket already exists — fine, first call only
    if (!error || /duplicate|exist/i.test(error.message || '')) clipBucketReady = true;
  } catch { /* auto-create best-effort — manual bucket still works */ }
}

async function ownsMatch(matchId: string, userId?: string): Promise<boolean> {
  if (!userId) return false;
  const { data } = await supabase.from('matches').select('created_by').eq('id', matchId).single();
  return !!data && (data as any).created_by === userId;
}

// GET /api/highlights/:matchId
router.get('/:matchId', async (req, res) => {
  const { matchId } = req.params;
  const cached = highlightsCache.get(matchId);
  if (cached && Date.now() - cached.ts < HIGHLIGHTS_CACHE_TTL_MS) {
    return res.json(cached.data);
  }
  const { data, error } = await supabase
    .from('highlights')
    .select('id, type, label, yt_video_id, yt_seconds, batter, created_at')
    .eq('match_id', matchId)
    .order('created_at', { ascending: true });
  if (error) return res.status(500).json({ error: error.message });
  // Map snake_case to camelCase for frontend
  const rows = (data || []).map((h: any) => ({
    id: h.id,
    type: h.type,
    label: h.label,
    ytVideoId: h.yt_video_id,
    ytSeconds: h.yt_seconds,
    batter: h.batter,
    created_at: h.created_at,
  }));
  highlightsCache.set(matchId, { data: rows, ts: Date.now() });
  res.json(rows);
});

// POST /api/highlights/:matchId — admin only
router.post('/:matchId', authMiddleware, async (req: AuthedReq, res: Response, next: NextFunction) => {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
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
