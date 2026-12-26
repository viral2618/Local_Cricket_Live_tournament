import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { buildHighlightPackage, finalizeMatchHighlights, invalidateHighlightsCache } from './highlights';
import { emitToMatch } from '../services/socketHub';
import { cancelJobsForHighlight, listHighlightJobsForAdmin, retryFailedHighlightJob } from '../services/highlightJobQueue';
import { getCloudinaryUsageSnapshot, isCloudinaryVideoEnabled, listOrphanedCloudinaryAssets, safeDeleteCloudinaryVideo } from '../services/cloudinaryVideo';
import { getClipperMode } from '../services/videoClipper';
import { isSupabaseConfigured } from '../services/supabase';
import { getSocketServer } from '../services/socketHub';

const router = Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

// GET /api/admin/highlights/infrastructure — real video infra usage, jobs, revenue & reports summary
router.get('/infrastructure', authMiddleware, adminOnly, async (_req: any, res) => {
  const usage = await getCloudinaryUsageSnapshot();
  const base = {
    cloudinaryEnabled: isCloudinaryVideoEnabled(),
    clipperMode: getClipperMode(),
    usage,
    assets: { total: 0, ready: 0, fallback: 0, published: 0 },
    jobs: { pending: 0, processing: 0, ready: 0, failed: 0, fallback: 0, uploadFailures: 0 },
    monetization: { activeCreators: 0, paidSubscriptions: 0, revenueInr: 0, creditTxCount: 0 },
    moderation: { openReports: 0 },
  };

  if (!isSupabaseConfigured) {
    return res.json(base);
  }

  try {
    const [
      totalAssets,
      readyAssets,
      fallbackAssets,
      publishedAssets,
      pendingJobs,
      processingJobs,
      readyJobs,
      failedJobs,
      fallbackJobs,
      uploadFailLogs,
      activeSubs,
      paidSubs,
      openReports,
      txRows,
    ] = await Promise.all([
      supabase.from('video_assets').select('id', { count: 'exact', head: true }).is('deleted_at', null),
      supabase.from('video_assets').select('id', { count: 'exact', head: true }).eq('status', 'READY').is('deleted_at', null),
      supabase.from('video_assets').select('id', { count: 'exact', head: true }).eq('status', 'FALLBACK').is('deleted_at', null),
      supabase.from('video_assets').select('id', { count: 'exact', head: true }).eq('is_published', true).is('deleted_at', null),
      supabase.from('highlight_jobs').select('id', { count: 'exact', head: true }).eq('status', 'PENDING'),
      supabase.from('highlight_jobs').select('id', { count: 'exact', head: true }).in('status', ['PROCESSING', 'GENERATED', 'UPLOADING']),
      supabase.from('highlight_jobs').select('id', { count: 'exact', head: true }).eq('status', 'READY'),
      supabase.from('highlight_jobs').select('id', { count: 'exact', head: true }).eq('status', 'FAILED'),
      supabase.from('highlight_jobs').select('id', { count: 'exact', head: true }).eq('status', 'FALLBACK'),
      supabase.from('video_usage_logs').select('id', { count: 'exact', head: true }).eq('operation', 'upload_failed'),
      supabase.from('creator_subscriptions').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      supabase.from('creator_subscriptions').select('id', { count: 'exact', head: true }).eq('status', 'active').neq('plan_code', 'free'),
      supabase.from('content_reports').select('id', { count: 'exact', head: true }).eq('status', 'open'),
      supabase.from('credit_transactions').select('amount_inr, tx_type').eq('tx_type', 'purchase').limit(500),
    ]);

    const revenueInr = (txRows.data || []).reduce((sum: number, r: any) => sum + Math.max(0, Number(r?.amount_inr || 0)), 0);

    return res.json({
      ...base,
      assets: {
        total: totalAssets.count ?? 0,
        ready: readyAssets.count ?? 0,
        fallback: fallbackAssets.count ?? 0,
        published: publishedAssets.count ?? 0,
      },
      jobs: {
        pending: pendingJobs.count ?? 0,
        processing: processingJobs.count ?? 0,
        ready: readyJobs.count ?? 0,
        failed: failedJobs.count ?? 0,
        fallback: fallbackJobs.count ?? 0,
        uploadFailures: uploadFailLogs.count ?? 0,
      },
      monetization: {
        activeCreators: activeSubs.count ?? 0,
        paidSubscriptions: paidSubs.count ?? 0,
        revenueInr,
        creditTxCount: (txRows.data || []).length,
      },
      moderation: {
        openReports: openReports.count ?? 0,
      },
    });
  } catch {
    return res.json(base);
  }
});

// GET /api/admin/highlights/jobs — paginated durable processing jobs
router.get('/jobs', authMiddleware, adminOnly, async (req: any, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status.toUpperCase().trim() : undefined;
  const matchId = typeof req.query.matchId === 'string' ? req.query.matchId.trim() : undefined;
  const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 40));
  const jobs = await listHighlightJobsForAdmin({ status, matchId, limit });
  return res.json({ jobs });
});

// POST /api/admin/highlights/jobs/:jobId/retry — retry a failed or fallback job
router.post('/jobs/:jobId/retry', authMiddleware, adminOnly, async (req: any, res) => {
  const jobId = String(req.params.jobId || '').trim();
  if (!UUID_RE.test(jobId)) return res.status(400).json({ error: 'Invalid job ID.' });
  const result = await retryFailedHighlightJob(jobId, getSocketServer() ?? undefined);
  if (!result.ok) return res.status(400).json({ error: result.error || 'Could not retry job.' });
  return res.json({ ok: true });
});

// GET /api/admin/highlights/orphans — list Cloudinary videos missing DB references
router.get('/orphans', authMiddleware, adminOnly, async (req: any, res) => {
  const maxResults = Math.max(1, Math.min(200, Number(req.query.limit) || 100));
  const scan = await listOrphanedCloudinaryAssets(maxResults);
  if (!scan.ok) return res.status(503).json({ ok: false, orphans: [], error: scan.error });
  return res.json(scan);
});

// GET /api/admin/highlights/reports — open & recent reported reels/comments
router.get('/reports', authMiddleware, adminOnly, async (_req: any, res) => {
  if (!isSupabaseConfigured) return res.json({ reports: [] });
  const { data, error } = await supabase
    .from('content_reports')
    .select('id, target_type, target_id, reporter_id, reason, status, created_at, reviewed_at')
    .order('created_at', { ascending: false })
    .limit(60);
  if (error) return res.json({ reports: [] });
  return res.json({ reports: data || [] });
});

// PATCH /api/admin/highlights/reports/:id — review/dismiss/remove reported content
router.patch('/reports/:id', authMiddleware, adminOnly, async (req: any, res) => {
  const reportId = String(req.params.id || '').trim();
  const status = String(req.body?.status || '').trim();
  if (!UUID_RE.test(reportId)) return res.status(400).json({ error: 'Invalid report ID.' });
  if (!['reviewed', 'removed', 'dismissed'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status.' });
  }
  if (!isSupabaseConfigured) return res.status(503).json({ error: 'Database unavailable.' });

  const { data: report, error } = await supabase
    .from('content_reports')
    .update({ status, reviewed_by: req.user.id, reviewed_at: new Date().toISOString() })
    .eq('id', reportId)
    .select('*')
    .single();
  if (error || !report) return res.status(404).json({ error: 'Report not found.' });

  if (status === 'removed') {
    if (report.target_type === 'comment' && UUID_RE.test(String(report.target_id))) {
      await supabase.from('reel_comments').update({ status: 'hidden' }).eq('id', report.target_id);
    } else if (report.target_type === 'reel' && UUID_RE.test(String(report.target_id))) {
      const { data: asset } = await supabase.from('video_assets').select('id, public_id, provider').eq('id', report.target_id).maybeSingle();
      if (asset) {
        await supabase.from('video_assets').update({ is_published: false, updated_at: new Date().toISOString() }).eq('id', asset.id);
        if (req.body?.deleteAsset && asset.provider === 'cloudinary' && asset.public_id) {
          await safeDeleteCloudinaryVideo(asset.public_id, { excludeAssetId: asset.id, userId: req.user.id });
        }
      }
    }
  }

  return res.json({ ok: true, report });
});

// GET & PATCH /api/admin/highlights/plans — configure creator packages
router.get('/plans', authMiddleware, adminOnly, async (_req: any, res) => {
  if (!isSupabaseConfigured) return res.json({ plans: [] });
  const { data, error } = await supabase.from('creator_plan_configs').select('*').order('price_inr', { ascending: true });
  if (error) return res.json({ plans: [] });
  return res.json({ plans: data || [] });
});

router.patch('/plans/:planCode', authMiddleware, adminOnly, async (req: any, res) => {
  const planCode = String(req.params.planCode || '').trim().toLowerCase();
  if (!['free', 'starter', 'plus'].includes(planCode)) {
    return res.status(400).json({ error: 'Invalid planCode.' });
  }
  const updates: Record<string, any> = { updated_at: new Date().toISOString() };
  if (Number.isFinite(Number(req.body?.price_inr)) && Number(req.body.price_inr) >= 0) {
    updates.price_inr = Math.floor(Number(req.body.price_inr));
  }
  if (Number.isFinite(Number(req.body?.monthly_credits)) && Number(req.body.monthly_credits) >= 0) {
    updates.monthly_credits = Math.floor(Number(req.body.monthly_credits));
  }
  if (Number.isFinite(Number(req.body?.max_clip_duration_sec))) {
    updates.max_clip_duration_sec = Math.max(5, Math.min(60, Math.floor(Number(req.body.max_clip_duration_sec))));
  }
  if (typeof req.body?.is_active === 'boolean') updates.is_active = req.body.is_active;

  const { data, error } = await supabase.from('creator_plan_configs').update(updates).eq('plan_code', planCode).select('*').single();
  if (error) return res.status(400).json({ error: error.message });
  return res.json({ ok: true, plan: data });
});

// GET /api/admin/highlights
router.get('/', authMiddleware, adminOnly, async (req: any, res) => {
  const { data: myMatches, error: mErr } = await supabase
    .from('matches')
    .select('id, title')
    .eq('created_by', req.user.id);
  if (mErr) return res.status(500).json({ error: mErr.message });
  const matchIds = (myMatches || []).map((m: any) => m.id).filter(Boolean);
  if (matchIds.length === 0) return res.json([]);
  const { data, error } = await supabase
    .from('highlights')
    .select('*')
    .in('match_id', matchIds)
    .order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  const titleById: Record<string, string> = {};
  for (const m of myMatches || []) titleById[m.id] = m.title;
  res.json((data || []).map((h: any) => ({
    id: h.id,
    match_id: h.match_id,
    match_title: titleById[h.match_id] || null,
    type: h.type,
    label: h.label,
    ytVideoId: h.yt_video_id || '',
    ytSeconds: h.yt_seconds ?? 0,
    batter: h.batter || '',
    pinned: !!h.pinned,
    created_at: h.created_at,
  })));
});

// PATCH /api/admin/highlights/:id
router.patch('/:id', authMiddleware, adminOnly, async (req: any, res) => {
  if (typeof req.body?.pinned !== 'boolean') return res.status(400).json({ error: 'pinned (boolean) required' });
  const { data: existing } = await supabase.from('highlights').select('match_id').eq('id', req.params.id).single();
  if (!existing?.match_id) return res.status(404).json({ error: 'Highlight not found' });
  const { data: matchRow } = await supabase.from('matches').select('created_by').eq('id', existing.match_id).single();
  if (!matchRow || matchRow.created_by !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
  const { data, error } = await supabase.from('highlights').update({ pinned: req.body.pinned }).eq('id', req.params.id).select().single();
  if (error) return res.status(400).json({ error: error.message });
  invalidateHighlightsCache(data?.match_id);
  res.json(data);
});

// DELETE /api/admin/highlights/:id
router.delete('/:id', authMiddleware, adminOnly, async (req: any, res) => {
  const { data: existing } = await supabase.from('highlights').select('match_id').eq('id', req.params.id).single();
  if (!existing?.match_id) return res.status(404).json({ error: 'Highlight not found' });
  const { data: matchRow } = await supabase.from('matches').select('created_by, status').eq('id', existing.match_id).single();
  if (!matchRow || matchRow.created_by !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
  const { error } = await supabase.from('highlights').delete().eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  void cancelJobsForHighlight(req.params.id, existing.match_id);
  if (matchRow.status === 'completed') {
    await finalizeMatchHighlights(existing.match_id, { clearIfEmpty: true });
  } else {
    invalidateHighlightsCache(existing.match_id);
  }
  const pkg = await buildHighlightPackage(existing.match_id);
  emitToMatch(existing.match_id, 'highlight:package', pkg);
  emitToMatch(existing.match_id, 'highlight:list', pkg.ready ? pkg.highlights : []);
  res.json({ success: true });
});

export default router;
