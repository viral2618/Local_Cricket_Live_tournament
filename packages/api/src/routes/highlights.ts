import { Router, Request, Response, NextFunction, raw } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { enrichHighlight, summarizeHighlights, EnrichedHighlight } from '../utils/highlightClip';

interface AuthedReq extends Request {
  user?: { id?: string; email?: string; role?: string; matchId?: string; cameraKey?: string };
}

const router = Router();

const highlightsCache = new Map<string, { data: EnrichedHighlight[]; ts: number }>();
const HIGHLIGHTS_CACHE_TTL_MS = 10_000;

export function invalidateHighlightsCache(matchId?: string) {
  if (matchId) highlightsCache.delete(matchId);
  else highlightsCache.clear();
}

function mapRawHighlight(h: any, idx: number): EnrichedHighlight {
  return enrichHighlight({
    id: h.id || `clip-${idx}-${h.yt_seconds ?? h.ytSeconds ?? 0}`,
    type: h.type || '4',
    label: h.label || 'Highlight',
    ytVideoId: h.yt_video_id ?? h.ytVideoId ?? '',
    ytSeconds: Number(h.yt_seconds ?? h.ytSeconds ?? 0) || 0,
    batter: h.batter || '',
    created_at: h.created_at || new Date().toISOString(),
    startSec: typeof h.startSec === 'number' ? h.startSec : undefined,
    endSec: typeof h.endSec === 'number' ? h.endSec : undefined,
    durationSec: typeof h.durationSec === 'number' ? h.durationSec : undefined,
  });
}

export async function loadMatchHighlightsWithFallback(matchId: string): Promise<EnrichedHighlight[]> {
  const { data } = await supabase
    .from('highlights')
    .select('id, type, label, yt_video_id, yt_seconds, batter, created_at')
    .eq('match_id', matchId)
    .order('created_at', { ascending: true });

  if (data && data.length > 0) {
    return data.map((h: any, i: number) => mapRawHighlight(h, i));
  }

  // Fallback 1: archived summary snapshot (survives score:reset cleanup)
  const { data: summaries } = await supabase
    .from('match_summaries')
    .select('highlights, created_at')
    .eq('match_id', matchId)
    .order('created_at', { ascending: false })
    .limit(5);

  if (summaries && summaries.length > 0) {
    const best = summaries.find((s: any) => Array.isArray(s.highlights) && s.highlights.length > 0);
    if (best && Array.isArray(best.highlights)) {
      return best.highlights.map((h: any, i: number) =>
        mapRawHighlight({ ...h, created_at: h.created_at || best.created_at }, i)
      );
    }
  }

  // Fallback 2: matches.reel_clips
  const { data: matchRow } = await supabase
    .from('matches')
    .select('reel_clips, match_date, created_at')
    .eq('id', matchId)
    .single();

  if (matchRow && Array.isArray((matchRow as any).reel_clips) && (matchRow as any).reel_clips.length > 0) {
    const fallbackTs = (matchRow as any).match_date || (matchRow as any).created_at || new Date().toISOString();
    return (matchRow as any).reel_clips.map((c: any, i: number) =>
      mapRawHighlight({ ...c, created_at: c.created_at || fallbackTs }, i)
    );
  }

  return [];
}

export async function finalizeMatchHighlights(matchId: string): Promise<EnrichedHighlight[]> {
  try {
    const enriched = await loadMatchHighlightsWithFallback(matchId);
    const reelClips = enriched
      .filter((h) => h.ytVideoId)
      .map((h) => ({
        id: h.id,
        ytVideoId: h.ytVideoId,
        ytSeconds: h.ytSeconds,
        startSec: h.startSec,
        endSec: h.endSec,
        durationSec: h.durationSec,
        type: h.type,
        label: h.label,
        batter: h.batter,
        created_at: h.created_at,
      }));

    if (reelClips.length > 0) {
      await supabase.from('matches').update({ reel_clips: reelClips }).eq('id', matchId);
    }
    invalidateHighlightsCache(matchId);
    return enriched;
  } catch (err) {
    console.error('[Highlights] finalizeMatchHighlights error:', err);
    return [];
  }
}

export async function buildHighlightPackage(matchId: string) {
  const { data: matchRow } = await supabase
    .from('matches')
    .select('status')
    .eq('id', matchId)
    .single();

  const matchStatus: string = (matchRow as any)?.status || 'upcoming';
  const ready = matchStatus === 'completed';
  const allRows = await loadMatchHighlightsWithFallback(matchId);
  const counts = summarizeHighlights(allRows);

  return {
    matchId,
    matchStatus,
    ready,
    totalCaptured: allRows.length,
    counts,
    highlights: ready ? allRows : [],
  };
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

// GET /api/highlights/:matchId/package — gated post-match metadata + clipped moments
router.get('/:matchId/package', async (req, res) => {
  try {
    const { matchId } = req.params;
    const pkg = await buildHighlightPackage(matchId);
    res.json(pkg);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load highlights package' });
  }
});

// GET /api/highlights/:matchId — returns enriched array for completed matches (or ?includeLive=1)
router.get('/:matchId', async (req, res) => {
  try {
    const { matchId } = req.params;
    const includeLive = req.query.includeLive === '1';

    if (!includeLive) {
      const cached = highlightsCache.get(matchId);
      if (cached && Date.now() - cached.ts < HIGHLIGHTS_CACHE_TTL_MS) {
        return res.json(cached.data);
      }
      const pkg = await buildHighlightPackage(matchId);
      if (!pkg.ready) {
        return res.json([]);
      }
      highlightsCache.set(matchId, { data: pkg.highlights, ts: Date.now() });
      return res.json(pkg.highlights);
    }

    const rows = await loadMatchHighlightsWithFallback(matchId);
    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load highlights' });
  }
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
