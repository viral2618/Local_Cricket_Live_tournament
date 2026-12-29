import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { authMiddleware, type AuthRequest } from '../middleware/auth';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import { getJwtSecret } from '../services/jwtSecret';
import { getOrSetCached } from '../services/routeCache';

const router = Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const socialHits = new Map<string, { count: number; resetAt: number }>();
function limitSocial(key: string, res: Response, max = 30, windowMs = 60_000): boolean {
  const now = Date.now();
  const cur = socialHits.get(key);
  if (!cur || now > cur.resetAt) {
    if (socialHits.size > 5000) socialHits.clear();
    socialHits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (cur.count >= max) {
    res.status(429).json({ error: 'Too many requests. Please slow down.' });
    return false;
  }
  cur.count += 1;
  return true;
}

function getOptionalUserId(req: Request): string | null {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, getJwtSecret(), {
      algorithms: ['HS256'],
      issuer: 'cricket-live',
      audience: 'cricket-live-client',
    }) as { id?: string };
    return decoded?.id ? String(decoded.id) : null;
  } catch {
    return null;
  }
}

function isSafeHttps(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

function currentHourBucket(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}T${String(d.getUTCHours()).padStart(2, '0')}`;
}

function sanitizeReelId(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s || s.length > 120 || !/^[a-zA-Z0-9_.:-]+$/.test(s)) return '';
  return s;
}

// GET /api/reels/feed — cursor-paginated feed supporting Cloudinary MP4 + YouTube fallback (L1 + Redis cached base page)
router.get('/feed', async (req: Request, res: Response) => {
  const limit = Math.max(1, Math.min(40, Number(req.query.limit) || 15));
  const before = typeof req.query.before === 'string' ? req.query.before.trim() : undefined;
  const safeBefore = before && Number.isFinite(Date.parse(before)) ? before : undefined;
  const viewerUserId = getOptionalUserId(req);

  res.setHeader(
    'Cache-Control',
    viewerUserId ? 'private, max-age=15' : 'public, max-age=30, stale-while-revalidate=120'
  );

  if (!isSupabaseConfigured) {
    return res.json({ reels: [], nextCursor: null, provider: 'fallback' });
  }

  try {
    const cacheKey = `reels:social:feed:${limit}:${safeBefore || 'top'}`;
    const { value: base, source } = await getOrSetCached(
      cacheKey,
      async () => {
        let query = supabase
          .from('video_assets')
          .select('id, secure_url, provider, format, duration_sec, width, height, aspect_ratio, match_id, highlight_id, clip_id, owner_id, yt_video_id, start_sec, end_sec, metadata, created_at')
          .eq('is_published', true)
          .in('status', ['READY', 'FALLBACK'])
          .is('deleted_at', null)
          .order('created_at', { ascending: false })
          .limit(limit);

        if (safeBefore) {
          query = query.lt('created_at', safeBefore);
        }

        const { data, error } = await query;
        if (error) {
          return { assets: [] as any[], dbUnavailable: true };
        }
        return { assets: Array.isArray(data) ? data : [], dbUnavailable: false };
      },
      {
        l1TtlSec: 60,
        l2TtlSec: 300,
        shouldCache: (v) => !v?.dbUnavailable && Array.isArray(v?.assets) && v.assets.length > 0,
      }
    );
    res.setHeader('X-Cache', source);

    if (base.dbUnavailable) {
      return res.json({ reels: [], nextCursor: null, dbUnavailable: true });
    }

    const assets = base.assets;
    const reelIds = assets.map((a: any) => String(a.id));

    let likedSet = new Set<string>();
    let bookmarkedSet = new Set<string>();
    if (viewerUserId && reelIds.length > 0) {
      const [likesRes, bookmarksRes] = await Promise.all([
        supabase.from('reel_likes').select('reel_id').eq('user_id', viewerUserId).in('reel_id', reelIds),
        supabase.from('reel_bookmarks').select('reel_id').eq('user_id', viewerUserId).in('reel_id', reelIds),
      ]);
      likedSet = new Set((likesRes.data || []).map((r: any) => String(r.reel_id)));
      bookmarkedSet = new Set((bookmarksRes.data || []).map((r: any) => String(r.reel_id)));
    }

    const reels = assets.map((a: any) => {
      const meta = a?.metadata && typeof a.metadata === 'object' ? a.metadata : {};
      const ytVideoId = YT_ID_RE.test(String(a?.yt_video_id || '')) ? String(a.yt_video_id) : '';
      const isCloudinary = a?.provider === 'cloudinary' && isSafeHttps(a?.secure_url);
      return {
        id: String(a.id),
        clipId: String(a.clip_id || a.id),
        matchId: a.match_id ? String(a.match_id) : '',
        ownerId: a.owner_id ? String(a.owner_id) : null,
        provider: isCloudinary ? 'cloudinary' : 'youtube_embed',
        clipUrl: isCloudinary ? a.secure_url : '',
        ytVideoId,
        startSec: Number(a.start_sec || 0),
        endSec: Number(a.end_sec || 0),
        durationSec: Math.max(1, Math.round(Number(a.duration_sec || 10))),
        aspectRatio: String(a.aspect_ratio || '16:9'),
        type: String(meta.type || '4').toUpperCase(),
        label: String(meta.title || meta.label || 'Highlight'),
        batter: String(meta.batter || ''),
        createdAt: String(a.created_at || ''),
        likedByMe: likedSet.has(String(a.id)),
        bookmarkedByMe: bookmarkedSet.has(String(a.id)),
      };
    });

    const nextCursor = assets.length === limit ? assets[assets.length - 1]?.created_at || null : null;
    return res.json({ reels, nextCursor });
  } catch (err: any) {
    return res.status(500).json({ error: String(err?.message || 'Failed to load reels feed').slice(0, 160) });
  }
});

// GET /api/reels/:reelId/engagement — quick counts + viewer flags for any reel ID (Cloudinary or legacy YT reel)
router.get('/:reelId/engagement', async (req: Request, res: Response) => {
  const reelId = sanitizeReelId(req.params.reelId);
  if (!reelId) return res.status(400).json({ error: 'Invalid reelId.' });
  if (!isSupabaseConfigured) {
    return res.json({ likesCount: 0, commentsCount: 0, viewsCount: 0, liked: false, bookmarked: false });
  }
  const userId = getOptionalUserId(req);
  try {
    const [likesCountRes, commentsCountRes, viewsCountRes, myLikeRes, myBookmarkRes] = await Promise.all([
      supabase.from('reel_likes').select('reel_id', { count: 'exact', head: true }).eq('reel_id', reelId),
      supabase.from('reel_comments').select('id', { count: 'exact', head: true }).eq('reel_id', reelId).eq('status', 'visible'),
      supabase.from('reel_views').select('id', { count: 'exact', head: true }).eq('reel_id', reelId),
      userId ? supabase.from('reel_likes').select('reel_id').eq('reel_id', reelId).eq('user_id', userId).maybeSingle() : Promise.resolve({ data: null }),
      userId ? supabase.from('reel_bookmarks').select('reel_id').eq('reel_id', reelId).eq('user_id', userId).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    return res.json({
      likesCount: likesCountRes.count ?? 0,
      commentsCount: commentsCountRes.count ?? 0,
      viewsCount: viewsCountRes.count ?? 0,
      liked: Boolean((myLikeRes as any)?.data),
      bookmarked: Boolean((myBookmarkRes as any)?.data),
    });
  } catch {
    return res.json({ likesCount: 0, commentsCount: 0, viewsCount: 0, liked: false, bookmarked: false });
  }
});

// POST /api/reels/:reelId/like — toggle like (authenticated)
router.post('/:reelId/like', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  const reelId = sanitizeReelId(req.params.reelId);
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!reelId) return res.status(400).json({ error: 'Invalid reelId.' });
  if (!limitSocial(`like:${userId}`, res, 40)) return;
  if (!isSupabaseConfigured) return res.status(503).json({ error: 'Database unavailable.' });

  const { data: existing } = await supabase
    .from('reel_likes')
    .select('reel_id')
    .eq('reel_id', reelId)
    .eq('user_id', userId)
    .maybeSingle();

  let liked = false;
  if (existing) {
    await supabase.from('reel_likes').delete().eq('reel_id', reelId).eq('user_id', userId);
    liked = false;
  } else {
    await supabase.from('reel_likes').insert({ reel_id: reelId, user_id: userId });
    liked = true;
  }
  const { count } = await supabase.from('reel_likes').select('reel_id', { count: 'exact', head: true }).eq('reel_id', reelId);
  return res.json({ ok: true, liked, likesCount: count ?? 0 });
});

// POST /api/reels/:reelId/bookmark — toggle bookmark (authenticated)
router.post('/:reelId/bookmark', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  const reelId = sanitizeReelId(req.params.reelId);
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!reelId) return res.status(400).json({ error: 'Invalid reelId.' });
  if (!limitSocial(`bm:${userId}`, res, 40)) return;
  if (!isSupabaseConfigured) return res.status(503).json({ error: 'Database unavailable.' });

  const { data: existing } = await supabase
    .from('reel_bookmarks')
    .select('reel_id')
    .eq('reel_id', reelId)
    .eq('user_id', userId)
    .maybeSingle();

  let bookmarked = false;
  if (existing) {
    await supabase.from('reel_bookmarks').delete().eq('reel_id', reelId).eq('user_id', userId);
    bookmarked = false;
  } else {
    await supabase.from('reel_bookmarks').insert({ reel_id: reelId, user_id: userId });
    bookmarked = true;
  }
  return res.json({ ok: true, bookmarked });
});

// GET /api/reels/:reelId/comments — cursor-paginated visible comments
router.get('/:reelId/comments', async (req: Request, res: Response) => {
  const reelId = sanitizeReelId(req.params.reelId);
  if (!reelId) return res.status(400).json({ error: 'Invalid reelId.' });
  if (!isSupabaseConfigured) return res.json({ comments: [], nextCursor: null });

  const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 20));
  const before = typeof req.query.before === 'string' ? req.query.before.trim() : undefined;

  let query = supabase
    .from('reel_comments')
    .select('id, reel_id, user_id, body, created_at')
    .eq('reel_id', reelId)
    .eq('status', 'visible')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (before && Number.isFinite(Date.parse(before))) {
    query = query.lt('created_at', before);
  }
  const { data, error } = await query;
  if (error) return res.json({ comments: [], nextCursor: null });
  const rows = data || [];
  return res.json({
    comments: rows,
    nextCursor: rows.length === limit ? rows[rows.length - 1]?.created_at || null : null,
  });
});

// POST /api/reels/:reelId/comments — create comment (authenticated)
router.post('/:reelId/comments', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  const reelId = sanitizeReelId(req.params.reelId);
  const body = String(req.body?.body || '').trim();
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!reelId) return res.status(400).json({ error: 'Invalid reelId.' });
  if (body.length < 1 || body.length > 500) {
    return res.status(400).json({ error: 'Comment must be between 1 and 500 characters.' });
  }
  if (!limitSocial(`cmt:${userId}`, res, 15)) return;
  if (!isSupabaseConfigured) return res.status(503).json({ error: 'Database unavailable.' });

  const { data, error } = await supabase
    .from('reel_comments')
    .insert({ reel_id: reelId, user_id: userId, body, status: 'visible' })
    .select('id, reel_id, user_id, body, created_at')
    .single();
  if (error) return res.status(500).json({ error: error.message });
  return res.status(201).json({ ok: true, comment: data });
});

// DELETE /api/reels/comments/:commentId — owner or admin soft-delete
router.delete('/comments/:commentId', authMiddleware, async (req: AuthRequest, res: Response) => {
  const user = req.user;
  const commentId = String(req.params.commentId || '').trim();
  if (!user?.id) return res.status(401).json({ error: 'Unauthorized' });
  if (!UUID_RE.test(commentId)) return res.status(400).json({ error: 'Invalid comment ID.' });
  if (!isSupabaseConfigured) return res.status(503).json({ error: 'Database unavailable.' });

  const { data: existing } = await supabase
    .from('reel_comments')
    .select('id, user_id')
    .eq('id', commentId)
    .maybeSingle();
  if (!existing) return res.status(404).json({ error: 'Comment not found.' });
  if (existing.user_id !== user.id && user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }
  await supabase.from('reel_comments').update({ status: 'deleted' }).eq('id', commentId);
  return res.json({ ok: true });
});

// POST /api/reels/:reelId/view — duplicate-safe hourly view counter
router.post('/:reelId/view', async (req: Request, res: Response) => {
  const reelId = sanitizeReelId(req.params.reelId);
  if (!reelId) return res.status(400).json({ error: 'Invalid reelId.' });
  const ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || 'anon';
  if (!limitSocial(`view:${ip}`, res, 60)) return;
  if (!isSupabaseConfigured) return res.json({ ok: true, counted: false });

  const userId = getOptionalUserId(req);
  const viewerKey = userId
    ? `u:${userId}`
    : `g:${crypto.createHash('sha256').update(`${ip}|${String(req.headers['user-agent'] || '').slice(0, 80)}`).digest('hex').slice(0, 24)}`;
  const windowBucket = currentHourBucket();

  try {
    const { error } = await supabase.from('reel_views').insert({
      reel_id: reelId,
      viewer_key: viewerKey,
      window_bucket: windowBucket,
    });
    if (error && error.code === '23505') {
      return res.json({ ok: true, counted: false });
    }
    return res.json({ ok: true, counted: !error });
  } catch {
    return res.json({ ok: true, counted: false });
  }
});

// POST /api/reels/creators/:creatorId/follow — toggle follow (authenticated, no self-follow)
router.post('/creators/:creatorId/follow', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  const creatorId = String(req.params.creatorId || '').trim();
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!UUID_RE.test(creatorId)) return res.status(400).json({ error: 'Invalid creatorId.' });
  if (userId === creatorId) return res.status(400).json({ error: 'You cannot follow yourself.' });
  if (!limitSocial(`follow:${userId}`, res, 30)) return;
  if (!isSupabaseConfigured) return res.status(503).json({ error: 'Database unavailable.' });

  const { data: existing } = await supabase
    .from('creator_follows')
    .select('follower_id')
    .eq('follower_id', userId)
    .eq('creator_id', creatorId)
    .maybeSingle();

  let following = false;
  if (existing) {
    await supabase.from('creator_follows').delete().eq('follower_id', userId).eq('creator_id', creatorId);
    following = false;
  } else {
    await supabase.from('creator_follows').insert({ follower_id: userId, creator_id: creatorId });
    following = true;
  }
  const { count } = await supabase.from('creator_follows').select('follower_id', { count: 'exact', head: true }).eq('creator_id', creatorId);
  return res.json({ ok: true, following, followersCount: count ?? 0 });
});

// POST /api/reels/report — file moderation report for a reel or comment
router.post('/report', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!limitSocial(`report:${userId}`, res, 10)) return;

  const targetType = req.body?.targetType === 'comment' ? 'comment' : 'reel';
  const targetId = sanitizeReelId(req.body?.targetId);
  const reason = String(req.body?.reason || '').trim().slice(0, 300);
  if (!targetId) return res.status(400).json({ error: 'Valid targetId is required.' });
  if (reason.length < 3) return res.status(400).json({ error: 'Please provide a brief reason (at least 3 characters).' });
  if (!isSupabaseConfigured) return res.status(503).json({ error: 'Database unavailable.' });

  const { data, error } = await supabase
    .from('content_reports')
    .insert({ target_type: targetType, target_id: targetId, reporter_id: userId, reason, status: 'open' })
    .select('id, status, created_at')
    .single();
  if (error) return res.status(500).json({ error: error.message });
  return res.status(201).json({ ok: true, report: data });
});

export default router;
