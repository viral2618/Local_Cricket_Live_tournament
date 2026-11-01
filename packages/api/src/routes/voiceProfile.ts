/**
 * /api/voice-profile — user ka apna 20-30s voice sample (upload/status/delete).
 * Profile page se record hota hai, private bucket me save, commentary 'clone'
 * voice isi sample se chalti hai (match owner ka sample).
 */
import { Router, Request, Response, raw } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { invalidateSample, SAMPLE_BUCKET } from '../services/voiceClone';

interface AuthedReq extends Request {
  user?: { id?: string; email?: string; role?: string; matchId?: string; cameraKey?: string };
}

const router = Router();

const SAMPLE_EXT: Record<string, string> = {
  wav: 'audio/wav',
  webm: 'audio/webm',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
};
let sampleBucketReady = false;

async function ensureSampleBucket(): Promise<void> {
  if (sampleBucketReady) return;
  try {
    // PRIVATE — voice samples sirf server padhta hai (TTS ke liye), public URL nahi
    const { error } = await supabase.storage.createBucket(SAMPLE_BUCKET, { public: false });
    if (!error || /duplicate|exist/i.test(error.message || '')) sampleBucketReady = true;
  } catch { /* auto-create best-effort — manual bucket bhi chalega */ }
}

function samplePath(userId: string, ext: string): string {
  return `voices/${userId}/sample.${ext}`;
}

// GET /api/voice-profile — sample hai ya nahi
router.get('/', authMiddleware, async (req: AuthedReq, res: Response) => {
  const uid = req.user?.id;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const { data, error } = await supabase.storage
      .from(SAMPLE_BUCKET)
      .list(`voices/${uid}`, { limit: 20, sortBy: { column: 'created_at', order: 'desc' } });
    if (error) return res.json({ hasSample: false });
    const f = (data || []).find((x) => x.name?.startsWith?.('sample.'));
    res.json({
      hasSample: !!f,
      size: f?.metadata?.size ?? 0,
      updatedAt: f?.updated_at || null,
    });
  } catch { res.json({ hasSample: false }); }
});

// POST /api/voice-profile?ext=wav — raw audio bytes (profile page se WAV aata hai)
router.post(
  '/',
  authMiddleware,
  raw({ type: ['audio/wav', 'audio/webm', 'audio/mpeg', 'audio/mp4', 'audio/ogg'], limit: '15mb' }),
  async (req: AuthedReq, res: Response) => {
    const uid = req.user?.id;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    const ext = String(req.query.ext || 'wav').toLowerCase();
    const contentType = SAMPLE_EXT[ext];
    if (!contentType) return res.status(400).json({ error: 'ext wav|webm|mp3|m4a|ogg chahiye' });
    const body = req.body as unknown as Buffer | undefined;
    if (!Buffer.isBuffer(body) || body.length < 2_000) {
      return res.status(400).json({ error: 'Recording empty ya bohot chhoti hai' });
    }
    if (body.length > 12 * 1024 * 1024) {
      return res.status(413).json({ error: 'Sample 12MB se bada — chhota record karo' });
    }
    await ensureSampleBucket();
    const p = samplePath(uid, ext);
    const { error: upErr } = await supabase.storage
      .from(SAMPLE_BUCKET)
      .upload(p, body, { contentType, upsert: true });
    if (upErr) return res.status(500).json({ error: `Upload fail: ${upErr.message}` });
    invalidateSample(uid);
    res.status(201).json({ ok: true, path: p });
  });

// DELETE /api/voice-profile — sample hatao
router.delete('/', authMiddleware, async (req: AuthedReq, res: Response) => {
  const uid = req.user?.id;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });
  try {
    await supabase.storage.from(SAMPLE_BUCKET).remove(
      Object.keys(SAMPLE_EXT).map((e) => samplePath(uid, e)),
    );
  } catch { /* best-effort */ }
  invalidateSample(uid);
  res.json({ ok: true });
});

export default router;
