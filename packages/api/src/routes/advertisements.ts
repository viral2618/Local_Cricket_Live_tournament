import { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { v2 as cloudinary } from 'cloudinary';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { getRedis } from '../notifications/redis';

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const router = Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TEMP_PUBLIC_ID_RE = /^cricket-live\/advertisements\/temp\/[a-zA-Z0-9_-]+$/;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_TYPES.has(file.mimetype)) cb(null, true);
    else cb(new Error('Only JPEG, PNG, WebP, or GIF images are allowed'));
  },
});
let publicAdsCache: { data: any[]; ts: number } | null = null;
const ADS_CACHE_TTL_MS = 15_000;
const invalidateAdsCache = () => { publicAdsCache = null; };

function sanitizeAdLinkUrl(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  const s = String(raw).trim();
  if (!s) return { ok: true, value: null };
  if (s.length > 500) return { ok: false, error: 'Link URL must be 500 characters or fewer' };
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Link URL must start with http:// or https://' };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return { ok: false, error: 'Link URL must be a valid http:// or https:// address' };
  }
}

function adminOnly(req: any, res: any) {
  if (req.user?.role !== 'admin') { res.status(403).json({ error: 'Forbidden' }); return false; }
  return true;
}

async function uploadToCloudinary(buffer: Buffer, folder: string, publicId?: string) {
  const webpBuffer = await sharp(buffer)
    .resize({ width: 1200, withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();

  return new Promise<{ url: string; public_id: string }>((resolve, reject) => {
    const opts: Record<string, unknown> = { folder, resource_type: 'image', format: 'webp' };
    if (publicId) opts.public_id = publicId;
    const stream = cloudinary.uploader.upload_stream(opts, (err, result) => {
      if (err || !result) return reject(err);
      resolve({ url: result.secure_url, public_id: result.public_id });
    });
    stream.end(webpBuffer);
  });
}

async function getAdSettings() {
  const { data } = await supabase.from('settings').select('ad_price_inr,gullycast_cut_percent,upi_id,upi_qr_url,upi_payee_name').eq('id', 'app').maybeSingle();
  const price = Math.max(49, Math.min(9999, Number(data?.ad_price_inr) || 199));
  const cut = Math.max(0, Math.min(100, Number(data?.gullycast_cut_percent) || 50));
  return {
    ad_price_inr: price,
    gullycast_cut_percent: cut,
    gullycast_share_inr: Math.round(price * cut / 100),
    sponsor_share_inr: Math.max(0, price - Math.round(price * cut / 100)),
    upi_id: String(data?.upi_id || ''),
    upi_qr_url: String(data?.upi_qr_url || ''),
    upi_payee_name: String(data?.upi_payee_name || 'Gullycast'),
  };
}

function normalizeAd(row: any) {
  if (!row) return row;
  const amount = Number(row.amount_inr) || 0;
  const cut = amount ? Math.round(((Number(row.gullycast_share_inr) || 0) / amount) * 100) : 0;
  return { ...row, gullycast_cut_percent: cut };
}

router.post('/upload-temp', authMiddleware, upload.single('image'), async (req, res) => {
  if (!adminOnly(req, res)) return;
  if (!req.file) return res.status(400).json({ error: 'Image required' });
  try {
    const result = await uploadToCloudinary(req.file.buffer, 'cricket-live/advertisements/temp');
    res.json({ temp_public_id: result.public_id, temp_url: result.url });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/payment-config', authMiddleware, async (_req, res) => {
  try { res.json(await getAdSettings()); }
  catch (e: any) { res.status(500).json({ error: e.message }); }
});

router.post('/', authMiddleware, async (req, res) => {
  if (!adminOnly(req, res)) return;
  const { temp_public_id, title, link_url, display_order, sponsor_name, match_id, tournament_id } = req.body;
  if (!temp_public_id || !title) return res.status(400).json({ error: 'temp_public_id and title required' });
  const tempId = String(temp_public_id).trim();
  if (!TEMP_PUBLIC_ID_RE.test(tempId)) {
    return res.status(400).json({ error: 'Invalid uploaded image reference' });
  }
  const safeLink = sanitizeAdLinkUrl(link_url);
  if (!safeLink.ok) return res.status(400).json({ error: safeLink.error });
  try {
    const settings = await getAdSettings();
    const fileName = tempId.split('/').pop();
    const moveResult = await cloudinary.uploader.rename(tempId, `cricket-live/advertisements/${fileName}`, { overwrite: true });
    const { data, error } = await supabase.from('advertisements').insert({
      title: String(title).slice(0, 120),
      image_url: moveResult.secure_url,
      cloudinary_public_id: moveResult.public_id,
      link_url: safeLink.value,
      display_order: display_order ?? 0,
      created_by: (req as any).user.id,
      sponsor_name: sponsor_name ? String(sponsor_name).slice(0, 120) : '',
      match_id: match_id || null,
      tournament_id: tournament_id || null,
      amount_inr: settings.ad_price_inr,
      gullycast_share_inr: settings.gullycast_share_inr,
      sponsor_share_inr: settings.sponsor_share_inr,
      payment_status: 'unpaid',
      payment_utr: '',
      payment_note: '',
    }).select().single();
    if (error) {
      await cloudinary.uploader.destroy(moveResult.public_id).catch(() => {});
      return res.status(400).json({ error: error.message });
    }
    res.status(201).json(normalizeAd(data));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/', async (_req, res) => {
  if (publicAdsCache && Date.now() - publicAdsCache.ts < ADS_CACHE_TTL_MS) {
    return res.json(publicAdsCache.data);
  }
  const { data, error } = await supabase
    .from('advertisements')
    .select('id, title, image_url, link_url, display_order, sponsor_name, match_id, tournament_id, amount_inr, gullycast_share_inr, sponsor_share_inr, payment_status')
    .eq('is_active', true)
    .order('display_order', { ascending: true });
  if (error) return res.status(500).json({ error: error.message });
  // Only paid ads are shown to users
  const rows = (data || []).filter((a: any) => a.payment_status === 'paid').map(normalizeAd);
  publicAdsCache = { data: rows, ts: Date.now() };
  res.json(rows);
});

router.post('/:id/track', async (req, res) => {
  const adId = String(req.params.id || '').trim();
  const event = req.body?.event === 'click' ? 'click' : req.body?.event === 'impression' ? 'impression' : null;
  if (!UUID_RE.test(adId) || !event) return res.status(400).json({ error: 'Invalid tracking event' });
  const key = `gc:ad:metrics:${adId}`;
  try {
    const client = getRedis();
    const raw = await client.get(key);
    const cur = raw ? JSON.parse(raw) : { impressions: 0, clicks: 0 };
    if (event === 'impression') cur.impressions = (Number(cur.impressions) || 0) + 1;
    else cur.clicks = (Number(cur.clicks) || 0) + 1;
    await client.set(key, JSON.stringify(cur), 'EX', 60 * 60 * 24 * 180);
    return res.json({ ok: true, ...cur });
  } catch {
    return res.json({ ok: true });
  }
});

router.get('/all', authMiddleware, async (req, res) => {
  if (!adminOnly(req, res)) return;
  const { data, error } = await supabase
    .from('advertisements')
    .select('*')
    .eq('created_by', (req as any).user.id)
    .order('display_order', { ascending: true });
  if (error) return res.status(500).json({ error: error.message });
  const client = getRedis();
  const rows = await Promise.all(
    (data || []).map(async (row: any) => {
      let impressions = 0;
      let clicks = 0;
      try {
        const raw = await client.get(`gc:ad:metrics:${row.id}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          impressions = Number(parsed.impressions) || 0;
          clicks = Number(parsed.clicks) || 0;
        }
      } catch {}
      const ctr = impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(1)) : 0;
      return { ...normalizeAd(row), impressions, clicks, ctr };
    })
  );
  res.json(rows);
});

router.post('/:id/payment-submitted', authMiddleware, async (req, res) => {
  if (!adminOnly(req, res)) return;
  const utr = String(req.body?.payment_utr || req.body?.utr || '').trim().slice(0, 80);
  const note = String(req.body?.payment_note || req.body?.note || '').trim().slice(0, 200);
  if (!utr) return res.status(400).json({ error: 'Payment UTR/reference required' });
  const { data, error } = await supabase
    .from('advertisements')
    .update({ payment_status: 'pending', payment_utr: utr, payment_note: note })
    .eq('id', req.params.id)
    .eq('created_by', (req as any).user.id)
    .select().single();
  if (error) return res.status(400).json({ error: error.message });
  res.json(normalizeAd(data));
});

router.post('/:id/verify-payment', authMiddleware, async (req, res) => {
  if (!adminOnly(req, res)) return;
  const action = String(req.body?.action || 'approve');
  if (!['approve', 'reject'].includes(action)) return res.status(400).json({ error: 'Invalid action' });
  const { data: existing, error: readErr } = await supabase
    .from('advertisements')
    .select('id, amount_inr')
    .eq('id', req.params.id)
    .eq('created_by', (req as any).user.id)
    .single();
  if (readErr || !existing) return res.status(404).json({ error: 'Ad not found' });
  const settings = await getAdSettings();
  const amount = Number(existing.amount_inr) || settings.ad_price_inr;
  const gShare = Math.round(amount * settings.gullycast_cut_percent / 100);
  const updates: any = {
    payment_status: action === 'approve' ? 'paid' : 'rejected',
    gullycast_share_inr: gShare,
    sponsor_share_inr: Math.max(0, amount - gShare),
    paid_at: action === 'approve' ? new Date().toISOString() : null,
    verified_by: (req as any).user.id,
  };
  const { data, error } = await supabase
    .from('advertisements')
    .update(updates)
    .eq('id', req.params.id)
    .eq('created_by', (req as any).user.id)
    .select().single();
  if (error) return res.status(400).json({ error: error.message });
  invalidateAdsCache();
  res.json(normalizeAd(data));
});

router.patch('/:id', authMiddleware, async (req, res) => {
  if (!adminOnly(req, res)) return;
  const { title, link_url, is_active, display_order, sponsor_name, match_id, tournament_id } = req.body;
  if (is_active === true) {
    const { data: existing, error: readErr } = await supabase.from('advertisements').select('payment_status').eq('id', req.params.id).eq('created_by', (req as any).user.id).maybeSingle();
    if (readErr || !existing) return res.status(404).json({ error: 'Ad not found' });
    if (existing.payment_status !== 'paid') return res.status(400).json({ error: 'Payment approval required before activating ad' });
  }
  const updates: Record<string, unknown> = {};
  if (title !== undefined) updates.title = String(title).slice(0, 120);
  if (link_url !== undefined) {
    const safeLink = sanitizeAdLinkUrl(link_url);
    if (!safeLink.ok) return res.status(400).json({ error: safeLink.error });
    updates.link_url = safeLink.value;
  }
  if (is_active !== undefined) updates.is_active = !!is_active;
  if (display_order !== undefined) updates.display_order = Number(display_order) || 0;
  if (sponsor_name !== undefined) updates.sponsor_name = String(sponsor_name).slice(0, 120);
  if (match_id !== undefined) updates.match_id = match_id || null;
  if (tournament_id !== undefined) updates.tournament_id = tournament_id || null;
  if (!Object.keys(updates).length) return res.status(400).json({ error: 'Nothing to update' });
  const { data, error } = await supabase.from('advertisements').update(updates).eq('id', req.params.id).eq('created_by', (req as any).user.id).select().single();
  if (error) return res.status(400).json({ error: error.message });
  invalidateAdsCache();
  res.json(normalizeAd(data));
});

router.delete('/:id', authMiddleware, async (req, res) => {
  if (!adminOnly(req, res)) return;
  const { data } = await supabase.from('advertisements').select('cloudinary_public_id').eq('id', req.params.id).eq('created_by', (req as any).user.id).single();
  if (data?.cloudinary_public_id) await cloudinary.uploader.destroy(data.cloudinary_public_id).catch(() => {});
  const { error } = await supabase.from('advertisements').delete().eq('id', req.params.id).eq('created_by', (req as any).user.id);
  if (error) return res.status(400).json({ error: error.message });
  invalidateAdsCache();
  res.json({ success: true });
});

export default router;
