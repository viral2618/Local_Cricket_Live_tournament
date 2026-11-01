import { Router, Request, Response, NextFunction, raw } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';

interface AuthedReq extends Request {
  user?: { id?: string; email?: string; role?: string; matchId?: string; cameraKey?: string };
}

const router = Router();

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
  const { data, error } = await supabase
    .from('highlights')
    .select('id, type, label, yt_video_id, yt_seconds, batter, clip_url, created_at')
    .eq('match_id', req.params.matchId)
    .order('created_at', { ascending: true });
  if (error) return res.status(500).json({ error: error.message });
  // Map snake_case to camelCase for frontend
  res.json((data || []).map((h: any) => ({
    id: h.id,
    type: h.type,
    label: h.label,
    ytVideoId: h.yt_video_id,
    ytSeconds: h.yt_seconds,
    batter: h.batter,
    clipUrl: h.clip_url || '',
    created_at: h.created_at,
  })));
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
  res.status(201).json({
    id: data.id,
    type: data.type,
    label: data.label,
    ytVideoId: data.yt_video_id,
    ytSeconds: data.yt_seconds,
    batter: data.batter,
    clipUrl: (data as any).clip_url || '',
    created_at: data.created_at,
  });
});

// POST /api/highlights/:matchId/:highlightId/clip?ext=webm — admin (match owner)
// ya is match ka co-streamer (publisher phone) only. Body: raw video bytes.
router.post('/:matchId/:highlightId/clip',
  authMiddleware,
  raw({ type: ['video/webm', 'video/mp4', 'video/ogg'], limit: '40mb' }),
  async (req: AuthedReq, res) => {
    const matchId = req.params.matchId;
    const highlightId = req.params.highlightId;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(matchId) || !uuidRegex.test(highlightId)) {
      return res.status(400).json({ error: 'Invalid ids' });
    }
    // Authz: match owner admin ya wahi match ka co-streamer
    const u = req.user;
    const adminOk = u?.role === 'admin' && await ownsMatch(matchId, u?.id);
    const cosOk = u?.role === 'co-streamer' && u?.matchId === matchId;
    if (!adminOk && !cosOk) return res.status(403).json({ error: 'Forbidden' });

    const ext = String(req.query.ext || 'webm').toLowerCase();
    const contentType = CLIP_EXTS[ext];
    if (!contentType) return res.status(400).json({ error: 'ext webm|mp4|ogg chahiye' });

    const body = req.body as unknown;
    if (!Buffer.isBuffer(body) || (body as Buffer).length < 1_000) {
      return res.status(400).json({ error: 'Clip bytes missing/chhote' });
    }
    if ((body as Buffer).length > 38 * 1024 * 1024) {
      return res.status(413).json({ error: 'Clip 38MB se bada — chhota rakho' });
    }

    // Row must belong to this match — cross-match clip attach kabhi nahi
    const { data: row, error: rowErr } = await supabase
      .from('highlights')
      .select('id')
      .eq('id', highlightId)
      .eq('match_id', matchId)
      .single();
    if (rowErr || !row) return res.status(404).json({ error: 'Highlight nahi mila' });

    await ensureClipBucket();
    const path = `${matchId}/${highlightId}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from(CLIP_BUCKET)
      .upload(path, body as Buffer, { contentType, upsert: true });
    if (upErr) return res.status(500).json({ error: `Storage upload fail: ${upErr.message}` });

    const pub = supabase.storage.from(CLIP_BUCKET).getPublicUrl(path);
    const clipUrl = (pub?.data as any)?.publicUrl || '';
    const { error: upRowErr } = await supabase
      .from('highlights')
      .update({ clip_url: clipUrl })
      .eq('id', highlightId)
      .eq('match_id', matchId);
    if (upRowErr) return res.status(500).json({ error: upRowErr.message });

    res.status(201).json({ clipUrl, path });
  });

export default router;
