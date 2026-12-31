import { Router, Request, Response, NextFunction } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { enrichHighlight, deoverlapHighlightWindows, summarizeHighlights, EnrichedHighlight } from '../utils/highlightClip';
import { getMatchHighlightJob } from '../services/highlightJobQueue';
import { getOrSetCached, invalidateCache, invalidateCacheByPrefix } from '../services/routeCache';
import { emitToMatch } from '../services/socketHub';
import { pickCanonicalStream } from '../services/streamEpoch';

interface AuthedReq extends Request {
  user?: { id?: string; email?: string; role?: string; matchId?: string; cameraKey?: string };
}

const router = Router();
const highlightCacheKey = (matchId: string) => `highlights:${matchId}`;

export function invalidateHighlightsCache(matchId?: string) {
  if (matchId) {
    invalidateCache(
      highlightCacheKey(matchId),
      `match:row:${matchId}`,
      'matches:list',
      'growth:reels:all'
    );
  } else {
    invalidateCacheByPrefix('highlights:');
    invalidateCacheByPrefix('match:row:');
    invalidateCache('matches:list', 'growth:reels:all');
  }
  invalidateCacheByPrefix('growth:reels:');
  invalidateCacheByPrefix('growth:player-clips:');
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

function deduplicateAndOrderHighlights(list: EnrichedHighlight[]): EnrichedHighlight[] {
  const seen = new Set<string>();
  const unique: EnrichedHighlight[] = [];
  for (const h of list) {
    const key = h.ytVideoId
      ? `${h.ytVideoId}:${h.ytSeconds}:${h.type}:${h.label}`
      : `id:${h.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(h);
  }
  unique.sort((a, b) => {
    const ta = Date.parse(a.created_at || '') || 0;
    const tb = Date.parse(b.created_at || '') || 0;
    if (ta !== tb) return ta - tb;
    return a.ytSeconds - b.ytSeconds;
  });
  return deoverlapHighlightWindows(unique);
}

export async function loadMatchHighlightsWithFallback(matchId: string): Promise<EnrichedHighlight[]> {
  const { data } = await supabase
    .from('highlights')
    .select('id, type, label, yt_video_id, yt_seconds, batter, created_at')
    .eq('match_id', matchId)
    .order('created_at', { ascending: true });

  if (data && data.length > 0) {
    let mapped = deduplicateAndOrderHighlights(data.map((h: any, i: number) => mapRawHighlight(h, i)));
    if (mapped.some((h) => !h.ytVideoId)) {
      const fallbackYtId = await findMatchYtVideoId(matchId);
      if (fallbackYtId) {
        mapped = mapped.map((h) => (h.ytVideoId ? h : { ...h, ytVideoId: fallbackYtId }));
      }
    }
    return mapped;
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
    return deduplicateAndOrderHighlights(picked);
  }
  if (reelList.length > 0) return deduplicateAndOrderHighlights(reelList);
  if (summaryList.length > 0) return deduplicateAndOrderHighlights(summaryList);

  return [];
}

async function findMatchYtVideoId(matchId: string): Promise<string> {
  try {
    const { data } = await supabase
      .from('streams')
      .select('hls_url, camera_name, rtmp_key, is_active')
      .eq('match_id', matchId)
      .order('is_active', { ascending: false })
      .limit(10);
    if (!Array.isArray(data) || data.length === 0) return '';
    const { stream: canonical } = pickCanonicalStream(data);
    const ordered = canonical ? [canonical, ...data.filter((s) => s !== canonical)] : data;
    for (const s of ordered) {
      const url = String((s as any)?.hls_url || '');
      const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
      if (m) return m[1];
    }
  } catch {}
  return '';
}

export async function finalizeMatchHighlights(
  matchId: string,
  opts?: { clearIfEmpty?: boolean }
): Promise<EnrichedHighlight[]> {
  try {
    let enriched = deduplicateAndOrderHighlights(await loadMatchHighlightsWithFallback(matchId));
    if (enriched.some((h) => !h.ytVideoId)) {
      const fallbackYtId = await findMatchYtVideoId(matchId);
      if (fallbackYtId) {
        enriched = enriched.map((h) => (h.ytVideoId ? h : { ...h, ytVideoId: fallbackYtId }));
      }
    }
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

    if (reelClips.length > 0 || opts?.clearIfEmpty) {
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
      const { value, source } = await getOrSetCached(
        highlightCacheKey(matchId),
        async () => {
          const pkg = await buildHighlightPackage(matchId);
          return pkg.ready ? pkg.highlights : null;
        },
        { l1TtlSec: 30, l2TtlSec: 300, shouldCache: (rows) => Array.isArray(rows) }
      );
      res.setHeader('X-Cache', source);
      return res.json(value ?? []);
    }

    const rows = await loadMatchHighlightsWithFallback(matchId);
    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load highlights' });
  }
});

// POST /api/highlights/:matchId — admin only (must own match)
router.post('/:matchId', authMiddleware, async (req: AuthedReq, res: Response, next: NextFunction) => {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const matchId = String(req.params.matchId || '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(matchId)) {
    return res.status(400).json({ error: 'Invalid matchId' });
  }
  const { data: matchRow } = await supabase.from('matches').select('created_by').eq('id', matchId).single();
  if (!matchRow) return res.status(404).json({ error: 'Match not found' });
  if (matchRow.created_by !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
  const { type, label, ytVideoId, ytSeconds, batter } = req.body || {};
  if (!type || !label) return res.status(400).json({ error: 'type and label required' });
  let resolvedYtId = typeof ytVideoId === 'string' ? ytVideoId.trim().slice(0, 24) : '';
  if (!resolvedYtId) {
    resolvedYtId = await findMatchYtVideoId(matchId);
  }
  const { data, error } = await supabase
    .from('highlights')
    .insert({
      match_id: matchId,
      type: String(type).toUpperCase().slice(0, 12),
      label: String(label).slice(0, 120),
      yt_video_id: resolvedYtId,
      yt_seconds: Number.isFinite(Number(ytSeconds)) ? Math.max(0, Math.round(Number(ytSeconds))) : 0,
      batter: typeof batter === 'string' ? batter.trim().slice(0, 60) : '',
    })
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  await finalizeMatchHighlights(matchId);
  const pkg = await buildHighlightPackage(matchId);
  emitToMatch(matchId, 'highlight:package', pkg);
  emitToMatch(matchId, 'highlight:list', pkg.ready ? pkg.highlights : []);
  const enriched = pkg.highlights.find((h) => h.id === data.id) || enrichHighlight({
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
