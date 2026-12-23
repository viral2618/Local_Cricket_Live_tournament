import { Router, Request, Response, NextFunction } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { enrichHighlight, deoverlapHighlightWindows, summarizeHighlights, EnrichedHighlight } from '../utils/highlightClip';
import { getMatchHighlightJob } from '../services/highlightJobQueue';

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

function latestTs(list: EnrichedHighlight[]): number {
  let max = 0;
  for (const h of list) {
    const t = Date.parse(h.created_at || '');
    if (Number.isFinite(t) && t > max) max = t;
  }
  return max;
}

export async function loadMatchHighlightsWithFallback(matchId: string): Promise<EnrichedHighlight[]> {
  const { data } = await supabase
    .from('highlights')
    .select('id, type, label, yt_video_id, yt_seconds, batter, created_at')
    .eq('match_id', matchId)
    .order('created_at', { ascending: true });

  if (data && data.length > 0) {
    return deoverlapHighlightWindows(data.map((h: any, i: number) => mapRawHighlight(h, i)));
  }

  // Load both archived sources so we always return the FRESHEST match recording (never stale old streams!)
  const [{ data: summaries }, { data: matchRow }] = await Promise.all([
    supabase
      .from('match_summaries')
      .select('highlights, created_at')
      .eq('match_id', matchId)
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('matches')
      .select('reel_clips, match_date, created_at')
      .eq('id', matchId)
      .single(),
  ]);

  let summaryList: EnrichedHighlight[] = [];
  if (summaries && summaries.length > 0) {
    const best = summaries.find((s: any) => Array.isArray(s.highlights) && s.highlights.length > 0);
    if (best && Array.isArray(best.highlights)) {
      summaryList = best.highlights.map((h: any, i: number) =>
        mapRawHighlight({ ...h, created_at: h.created_at || best.created_at }, i)
      );
    }
  }

  let reelList: EnrichedHighlight[] = [];
  if (matchRow && Array.isArray((matchRow as any).reel_clips) && (matchRow as any).reel_clips.length > 0) {
    const fallbackTs = (matchRow as any).match_date || (matchRow as any).created_at || new Date().toISOString();
    reelList = (matchRow as any).reel_clips.map((c: any, i: number) =>
      mapRawHighlight({ ...c, created_at: c.created_at || fallbackTs }, i)
    );
  }

  if (reelList.length > 0 && summaryList.length > 0) {
    const picked = latestTs(reelList) >= latestTs(summaryList) ? reelList : summaryList;
    return deoverlapHighlightWindows(picked);
  }
  if (reelList.length > 0) return deoverlapHighlightWindows(reelList);
  if (summaryList.length > 0) return deoverlapHighlightWindows(summaryList);

  return [];
}

export async function finalizeMatchHighlights(matchId: string): Promise<EnrichedHighlight[]> {
  try {
    const enriched = deoverlapHighlightWindows(await loadMatchHighlightsWithFallback(matchId));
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
    .select('status, live_score')
    .eq('id', matchId)
    .single();

  const matchStatus: string = (matchRow as any)?.status || 'upcoming';
  const liveScore = (matchRow as any)?.live_score || null;
  const scoreEnded = Boolean(liveScore?.matchOver === true);
  const ready = matchStatus === 'completed' || scoreEnded;
  const allRows = await loadMatchHighlightsWithFallback(matchId);
  const counts = summarizeHighlights(allRows);

  return {
    matchId,
    matchStatus: scoreEnded && matchStatus === 'live' ? 'completed' : matchStatus,
    ready,
    totalCaptured: allRows.length,
    counts,
    highlights: ready ? allRows : [],
  };
}

// GET /api/highlights/:matchId/jobs — post-match 5–10s clip background job status
router.get('/:matchId/jobs', async (req, res) => {
  try {
    const { matchId } = req.params;
    const job = await getMatchHighlightJob(matchId);
    if (job) {
      return res.json(job);
    }
    const pkg = await buildHighlightPackage(matchId);
    const clips = pkg.ready
      ? pkg.highlights.map((h) => ({
          id: h.id,
          type: h.type,
          label: h.label,
          batter: h.batter,
          ytVideoId: h.ytVideoId,
          ytSeconds: h.ytSeconds,
          startSec: h.startSec,
          endSec: h.endSec,
          durationSec: h.durationSec,
          created_at: h.created_at,
          status: 'window_ready' as const,
          clipUrl: h.ytVideoId
            ? `https://www.youtube.com/embed/${h.ytVideoId}?start=${h.startSec}&end=${h.endSec}&autoplay=1&rel=0&modestbranding=1`
            : '',
          watchUrl: h.ytVideoId
            ? `https://www.youtube.com/watch?v=${h.ytVideoId}&t=${h.startSec}s`
            : '',
        }))
      : [];
    return res.json({
      matchId,
      status: pkg.ready ? 'ready_windowed' : 'queued',
      mode: 'window',
      total: pkg.ready ? clips.length : pkg.totalCaptured,
      processed: pkg.ready ? clips.length : 0,
      clips,
      updatedAt: new Date().toISOString(),
      reason: pkg.ready ? 'hydrated_from_match' : 'match_in_progress',
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load highlight job status' });
  }
});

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
      if (highlightsCache.size >= 200) {
        const oldestKey = highlightsCache.keys().next().value;
        if (oldestKey) highlightsCache.delete(oldestKey);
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
  const enriched = enrichHighlight({
    id: data.id,
    type: data.type,
    label: data.label,
    ytVideoId: data.yt_video_id,
    ytSeconds: data.yt_seconds,
    batter: data.batter,
    created_at: data.created_at,
  });
  res.status(201).json(enriched);
});

export default router;
