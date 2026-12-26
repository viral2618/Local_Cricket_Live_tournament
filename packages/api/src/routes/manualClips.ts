import crypto from 'crypto';
import path from 'path';
import { Router, Response } from 'express';
import { authMiddleware, type AuthRequest } from '../middleware/auth';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import {
  cleanupTempFileSafe,
  isCloudinaryVideoEnabled,
  safeDeleteCloudinaryVideo,
  uploadVideoClipToCloudinary,
} from '../services/cloudinaryVideo';
import {
  CLIPS_TEMP_ROOT,
  ALLOWED_CLIP_DURATIONS,
  checkWorkerResources,
  getClipperMode,
  getClipperTools,
  isSafeMediaSourceUrl,
  renderValidatedClipMp4,
  resolveYouTubeDirectUrl,
} from '../services/videoClipper';
import {
  deductCreditForJob,
  getCreatorEntitlements,
  refundCreditForJob,
} from '../services/monetization';
import { invalidateCache, invalidateCacheByPrefix } from '../services/routeCache';

const router = Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const manualHits = new Map<string, { count: number; resetAt: number }>();
function limitManualClip(req: AuthRequest, res: Response, max = 10, windowMs = 60_000): boolean {
  const key = req.user?.id || req.ip || 'anon';
  const now = Date.now();
  const cur = manualHits.get(key);
  if (!cur || now > cur.resetAt) {
    if (manualHits.size > 5000) manualHits.clear();
    manualHits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (cur.count >= max) {
    res.status(429).json({ error: 'Too many clip requests. Please wait a minute and retry.' });
    return false;
  }
  cur.count += 1;
  return true;
}

function extractYtId(url: string): string {
  const m = String(url || '').match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m?.[1] || '';
}

function invalidateReelsCaches() {
  invalidateCache('growth:reels:all');
  invalidateCacheByPrefix('growth:reels:');
}

async function canAccessMatchForClipping(user: NonNullable<AuthRequest['user']>, matchRow: any): Promise<boolean> {
  if (user.role === 'admin' && matchRow.created_by === user.id) return true;
  if (matchRow.status === 'completed') return true;
  if (!isSupabaseConfigured) return false;
  try {
    const { data: scorer } = await supabase
      .from('match_scorers')
      .select('id')
      .eq('match_id', matchRow.id)
      .eq('user_id', user.id)
      .maybeSingle();
    return Boolean(scorer?.id);
  } catch {
    return false;
  }
}

// GET /api/clips/sources/:matchId — authorized video sources for manual clip creation
router.get('/sources/:matchId', authMiddleware, async (req: AuthRequest, res: Response) => {
  const user = req.user;
  const matchId = String(req.params.matchId || '').trim();
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  if (!UUID_RE.test(matchId)) return res.status(400).json({ error: 'Invalid match ID.' });
  if (!isSupabaseConfigured) return res.status(503).json({ error: 'Database is not configured.' });

  const { data: matchRow } = await supabase
    .from('matches')
    .select('id, title, status, created_by')
    .eq('id', matchId)
    .maybeSingle();
  if (!matchRow) return res.status(404).json({ error: 'Match not found.' });
  if (!(await canAccessMatchForClipping(user, matchRow))) {
    return res.status(403).json({ error: 'You do not have access to clip this match.' });
  }

  const [{ data: streams }, { data: assets }, tools] = await Promise.all([
    supabase
      .from('streams')
      .select('id, camera_name, hls_url, is_active')
      .eq('match_id', matchId)
      .limit(10),
    supabase
      .from('video_assets')
      .select('id, secure_url, provider, duration_sec, aspect_ratio, yt_video_id, created_at')
      .eq('match_id', matchId)
      .eq('status', 'READY')
      .is('deleted_at', null)
      .limit(20),
    getClipperTools(),
  ]);

  const sources = (streams || []).map((s: any) => {
    const ytVideoId = extractYtId(s.hls_url);
    return {
      id: s.id,
      label: s.camera_name || 'Match Camera',
      type: ytVideoId ? 'youtube' : 'hls',
      ytVideoId: ytVideoId || null,
      url: ytVideoId ? `https://www.youtube.com/watch?v=${ytVideoId}` : (isSafeMediaSourceUrl(s.hls_url) ? s.hls_url : ''),
      downloadable: Boolean(ytVideoId ? (getClipperMode() !== 'off' && tools.ytDlp && tools.ffmpeg) : (getClipperMode() !== 'off' && tools.ffmpeg)),
      previewOnly: ytVideoId ? !(getClipperMode() !== 'off' && tools.ytDlp && tools.ffmpeg) : false,
    };
  });

  return res.json({
    match: { id: matchRow.id, title: matchRow.title, status: matchRow.status },
    allowedDurations: ALLOWED_CLIP_DURATIONS,
    serverClipperMode: getClipperMode(),
    cloudinaryEnabled: isCloudinaryVideoEnabled(),
    sources,
    existingAssets: assets || [],
  });
});

// GET /api/clips/mine — paginated list of authenticated user's manual clips
router.get('/mine', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!isSupabaseConfigured) return res.json({ clips: [], nextCursor: null });

  const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 20));
  const before = typeof req.query.before === 'string' ? req.query.before.trim() : undefined;

  let query = supabase
    .from('video_assets')
    .select('id, public_id, secure_url, provider, format, duration_sec, width, height, bytes, aspect_ratio, match_id, clip_id, status, is_published, is_manual, yt_video_id, start_sec, end_sec, failure_reason, metadata, created_at')
    .eq('owner_id', userId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (before && Number.isFinite(Date.parse(before))) {
    query = query.lt('created_at', before);
  }
  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });
  const rows = data || [];
  return res.json({
    clips: rows,
    nextCursor: rows.length === limit ? rows[rows.length - 1]?.created_at || null : null,
  });
});

// POST /api/clips/manual — create a manual highlight clip (draft or published)
router.post('/manual', authMiddleware, async (req: AuthRequest, res: Response) => {
  const user = req.user;
  if (!user?.id) return res.status(401).json({ error: 'Unauthorized' });
  if (!limitManualClip(req, res, 10)) return;
  if (!isSupabaseConfigured) return res.status(503).json({ error: 'Database is not configured.' });

  const matchId = String(req.body?.matchId || '').trim();
  const ytVideoIdRaw = String(req.body?.ytVideoId || '').trim();
  const sourceUrlRaw = String(req.body?.sourceUrl || '').trim();
  const startSec = Number(req.body?.startSec);
  const endSec = Number(req.body?.endSec);
  const aspectRatio = req.body?.aspectRatio === '9:16' ? '9:16' : '16:9';
  const title = String(req.body?.title || 'Manual Highlight').trim().slice(0, 120);
  const publish = Boolean(req.body?.publish);

  if (!UUID_RE.test(matchId)) return res.status(400).json({ error: 'Valid matchId is required.' });
  if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || startSec < 0 || endSec <= startSec) {
    return res.status(400).json({ error: 'Invalid startSec / endSec timestamps.' });
  }

  const clipDuration = Math.round(endSec - startSec);
  if (clipDuration < 3 || clipDuration > 60) {
    return res.status(400).json({ error: 'Clip duration must be between 3 and 60 seconds.' });
  }

  const ytVideoId = YT_ID_RE.test(ytVideoIdRaw) ? ytVideoIdRaw : extractYtId(sourceUrlRaw);
  const isYtSource = Boolean(ytVideoId);
  if (!isYtSource && !isSafeMediaSourceUrl(sourceUrlRaw)) {
    return res.status(400).json({ error: 'A valid authorized YouTube video ID or safe HTTPS source URL is required.' });
  }

  // Verify match access
  const { data: matchRow } = await supabase
    .from('matches')
    .select('id, title, status, created_by')
    .eq('id', matchId)
    .maybeSingle();
  if (!matchRow) return res.status(404).json({ error: 'Match not found.' });
  if (!(await canAccessMatchForClipping(user, matchRow))) {
    return res.status(403).json({ error: 'Not authorized to create clips from this match.' });
  }

  // Enforce server-side plan entitlements & credit balance
  const entitlements = await getCreatorEntitlements(user.id);
  if (!entitlements.dbReady) {
    return res.status(503).json({ error: 'Creator credit database tables are not migrated yet.' });
  }
  if (clipDuration > entitlements.plan.max_clip_duration_sec) {
    return res.status(403).json({
      error: `Your ${entitlements.plan.display_name} plan supports clips up to ${entitlements.plan.max_clip_duration_sec}s.`,
      code: 'duration_exceeds_plan',
    });
  }
  if (entitlements.creditBalance < 1) {
    return res.status(402).json({
      error: 'Insufficient highlight credits. Upgrade your plan or wait for monthly reset.',
      code: 'insufficient_credits',
      creditBalance: entitlements.creditBalance,
    });
  }

  const clipId = `manual_${crypto.randomBytes(6).toString('hex')}`;
  const jobKey = `manual:${user.id}:${matchId}:${clipId}:v1`;
  const fallbackEmbed = isYtSource
    ? `https://www.youtube.com/embed/${ytVideoId}?start=${Math.floor(startSec)}&end=${Math.ceil(endSec)}&autoplay=1&rel=0&modestbranding=1`
    : '';

  const modeEnv = getClipperMode();
  const tools = await getClipperTools();
  const canRenderMp4 =
    modeEnv !== 'off' &&
    tools.ffmpeg &&
    (!isYtSource || tools.ytDlp) &&
    checkWorkerResources(CLIPS_TEMP_ROOT).ok &&
    isCloudinaryVideoEnabled();

  // Create durable job row
  const { data: jobRow, error: jobErr } = await supabase
    .from('highlight_jobs')
    .insert({
      job_key: jobKey,
      match_id: matchId,
      clip_id: clipId,
      requested_by: user.id,
      processing_version: 1,
      status: canRenderMp4 ? 'PENDING' : 'FALLBACK',
      progress_pct: canRenderMp4 ? 0 : 100,
      source_type: isYtSource ? 'youtube' : 'hls',
      source_url: isYtSource ? `https://www.youtube.com/watch?v=${ytVideoId}` : sourceUrlRaw,
      yt_video_id: ytVideoId,
      start_sec: startSec,
      end_sec: endSec,
      target_duration_sec: clipDuration,
      aspect_ratio: aspectRatio,
      output_mode: canRenderMp4 ? modeEnv : 'window',
      is_manual: true,
      is_draft: !publish,
      fallback_url: fallbackEmbed,
      error_code: canRenderMp4 ? '' : 'server_clipper_unavailable',
      error_message: canRenderMp4 ? '' : 'Saved as YouTube timestamped preview window (no server MP4 rendered).',
    })
    .select('id')
    .single();

  if (jobErr || !jobRow?.id) {
    return res.status(500).json({ error: jobErr?.message || 'Could not queue manual clip job.' });
  }

  // If server MP4 rendering isn't available, save a clean YouTube embed asset WITHOUT charging a credit!
  if (!canRenderMp4) {
    const { data: fbAsset } = await supabase
      .from('video_assets')
      .insert({
        public_id: `yt_fallback_${clipId}`,
        secure_url: fallbackEmbed,
        provider: 'youtube_embed',
        resource_type: 'video',
        format: 'embed',
        duration_sec: clipDuration,
        aspect_ratio: aspectRatio,
        match_id: matchId,
        clip_id: clipId,
        owner_id: user.id,
        processing_version: 1,
        status: 'FALLBACK',
        is_published: publish,
        is_manual: true,
        yt_video_id: ytVideoId,
        start_sec: startSec,
        end_sec: endSec,
        metadata: { title, downloadable: false, previewOnly: true },
      })
      .select('*')
      .single();

    if (publish) invalidateReelsCaches();

    return res.status(201).json({
      ok: true,
      mode: 'youtube_preview_only',
      downloadable: false,
      creditCharged: false,
      jobId: jobRow.id,
      asset: fbAsset,
      message: 'Server MP4 clipping is currently unavailable. Saved as a timestamped YouTube embed preview with zero credits charged.',
    });
  }

  // Atomically deduct 1 credit keyed by jobId so double-charges are impossible
  const deduction = await deductCreditForJob({
    userId: user.id,
    amount: 1,
    idempotencyKey: `job:${jobRow.id}`,
    jobId: jobRow.id,
    reason: `Manual clip: ${title}`,
  });

  if (!deduction.ok) {
    await supabase.from('highlight_jobs').update({ status: 'CANCELLED', error_code: deduction.errorCode }).eq('id', jobRow.id);
    return res.status(402).json({
      error: 'Insufficient highlight credits.',
      code: deduction.errorCode || 'insufficient_credits',
      creditBalance: deduction.balanceAfter,
    });
  }

  await supabase.from('highlight_jobs').update({ credit_deducted: true }).eq('id', jobRow.id);

  // Run async background processing without blocking the HTTP response
  setImmediate(() => {
    void (async () => {
      const outPath = path.join(CLIPS_TEMP_ROOT, 'manual', `${clipId}_v1.mp4`);
      try {
        await supabase.from('highlight_jobs').update({ status: 'PROCESSING', progress_pct: 20, started_at: new Date().toISOString() }).eq('id', jobRow.id);

        const resolvedSource = isYtSource
          ? await resolveYouTubeDirectUrl(ytVideoId)
          : sourceUrlRaw;

        const render = await renderValidatedClipMp4({
          sourceUrl: resolvedSource,
          outputPath: outPath,
          allowedBaseDir: CLIPS_TEMP_ROOT,
          startSec,
          endSec,
          aspectRatio,
          mode: modeEnv === 'copy' && aspectRatio !== '9:16' ? 'copy' : 'transcode',
          timeoutMs: 60_000,
        });

        if (!render.ok) {
          throw new Error(`${render.errorCode || 'ffmpeg_failed'}: ${render.error || 'render failed'}`);
        }

        await supabase.from('highlight_jobs').update({ status: 'UPLOADING', progress_pct: 75 }).eq('id', jobRow.id);

        const upload = await uploadVideoClipToCloudinary({
          filePath: outPath,
          allowedBaseDir: CLIPS_TEMP_ROOT,
          matchId,
          clipId,
          ownerId: user.id,
          processingVersion: 1,
          aspectRatio,
          ytVideoId,
          startSec,
          endSec,
          isManual: true,
          isPublished: publish,
          metadata: { title, manual: true },
        });

        cleanupTempFileSafe(outPath, CLIPS_TEMP_ROOT);

        if (!upload.ok || !upload.asset?.secure_url) {
          throw new Error(`${upload.errorCode || 'upload_failed'}: ${upload.error || 'Cloudinary upload failed'}`);
        }

        await supabase
          .from('highlight_jobs')
          .update({
            status: 'READY',
            progress_pct: 100,
            asset_id: upload.asset.id,
            clip_url: upload.asset.secure_url,
            completed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', jobRow.id);

        if (publish) invalidateReelsCaches();
      } catch (err: any) {
        cleanupTempFileSafe(outPath, CLIPS_TEMP_ROOT);
        // Automatic idempotent refund on failure so creators never lose credits for a failed job
        const refund = await refundCreditForJob({
          userId: user.id,
          amount: 1,
          idempotencyKey: `refund:${jobRow.id}`,
          jobId: jobRow.id,
          reason: 'Manual clip failed — automatic credit refund',
        });
        await supabase
          .from('highlight_jobs')
          .update({
            status: fallbackEmbed ? 'FALLBACK' : 'FAILED',
            progress_pct: 100,
            credit_refunded: refund.ok,
            error_code: 'manual_clip_failed',
            error_message: String(err?.message || err).slice(0, 280),
            completed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', jobRow.id);
      }
    })();
  });

  return res.status(202).json({
    ok: true,
    mode: 'mp4_queued',
    downloadable: true,
    creditCharged: true,
    balanceAfter: deduction.balanceAfter,
    jobId: jobRow.id,
    clipId,
  });
});

// PATCH /api/clips/:assetId/publish — toggle draft <-> published (owner or admin only)
router.patch('/:assetId/publish', authMiddleware, async (req: AuthRequest, res: Response) => {
  const user = req.user;
  const assetId = String(req.params.assetId || '').trim();
  if (!user?.id) return res.status(401).json({ error: 'Unauthorized' });
  if (!UUID_RE.test(assetId)) return res.status(400).json({ error: 'Invalid asset ID.' });
  if (typeof req.body?.publish !== 'boolean') return res.status(400).json({ error: 'publish (boolean) is required.' });
  if (!isSupabaseConfigured) return res.status(503).json({ error: 'Database is not configured.' });

  const { data: existing } = await supabase
    .from('video_assets')
    .select('id, owner_id, status')
    .eq('id', assetId)
    .is('deleted_at', null)
    .maybeSingle();
  if (!existing) return res.status(404).json({ error: 'Clip not found.' });
  if (existing.owner_id !== user.id && user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }
  if (req.body.publish && existing.status !== 'READY' && existing.status !== 'FALLBACK') {
    return res.status(400).json({ error: 'Only verified or fallback-ready clips can be published.' });
  }

  const { data, error } = await supabase
    .from('video_assets')
    .update({ is_published: req.body.publish, updated_at: new Date().toISOString() })
    .eq('id', assetId)
    .select('*')
    .single();
  if (error) return res.status(500).json({ error: error.message });
  invalidateReelsCaches();
  return res.json({ ok: true, asset: data });
});

// DELETE /api/clips/:assetId — ownership-checked safe deletion
router.delete('/:assetId', authMiddleware, async (req: AuthRequest, res: Response) => {
  const user = req.user;
  const assetId = String(req.params.assetId || '').trim();
  if (!user?.id) return res.status(401).json({ error: 'Unauthorized' });
  if (!UUID_RE.test(assetId)) return res.status(400).json({ error: 'Invalid asset ID.' });
  if (!isSupabaseConfigured) return res.status(503).json({ error: 'Database is not configured.' });

  const { data: existing } = await supabase
    .from('video_assets')
    .select('id, owner_id, public_id, provider')
    .eq('id', assetId)
    .is('deleted_at', null)
    .maybeSingle();
  if (!existing) return res.status(404).json({ error: 'Clip not found.' });
  if (existing.owner_id !== user.id && user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }

  if (existing.provider === 'cloudinary' && existing.public_id) {
    const delRes = await safeDeleteCloudinaryVideo(existing.public_id, {
      excludeAssetId: assetId,
      userId: user.id,
    });
    if (!delRes.ok) {
      return res.status(502).json({ error: delRes.error || 'Could not delete video asset from storage.' });
    }
  }

  await supabase
    .from('video_assets')
    .update({ status: 'DELETED', is_published: false, deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', assetId);
  invalidateReelsCaches();
  return res.json({ ok: true });
});

export default router;
