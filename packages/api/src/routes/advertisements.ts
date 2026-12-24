import crypto from 'crypto';
import { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { v2 as cloudinary } from 'cloudinary';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { getRedis } from '../notifications/redis';
import { emitToAdmin } from '../services/socketHub';

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const router = Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RZP_QR_ID_RE = /^qr_[a-zA-Z0-9]+$/;
const RZP_PAYMENT_ID_RE = /^pay_[a-zA-Z0-9]+$/;
const TEMP_PUBLIC_ID_RE = /^cricket-live\/advertisements\/temp\/[a-zA-Z0-9_-]+$/;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const QR_TTL_SECONDS = 24 * 60 * 60;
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

interface CachedQrMeta {
  ad_id: string;
  qr_id: string;
  qr_image_url: string;
  amount_inr: number;
  close_by: number;
}

function getRazorpayConfig() {
  const keyId = String(process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = String(process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  const apiReady = Boolean(keyId && keySecret);
  const configured = Boolean(apiReady && webhookSecret);
  return { keyId, keySecret, webhookSecret, apiReady, configured };
}

function isSafeHttpsUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function verifyRazorpaySignature(rawBody: Buffer, signatureHeader: string, secret: string): boolean {
  if (!rawBody?.length || !signatureHeader || !secret) return false;
  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const provided = Buffer.from(signatureHeader.trim(), 'utf8');
  const expected = Buffer.from(expectedHex, 'utf8');
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}

function qrCacheKey(adId: string) {
  return `gc:ad:qr:${adId}`;
}

async function readCachedQr(adId: string): Promise<CachedQrMeta | null> {
  try {
    const raw = await getRedis().get(qrCacheKey(adId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.qr_id || !RZP_QR_ID_RE.test(String(parsed.qr_id))) return null;
    return parsed as CachedQrMeta;
  } catch {
    return null;
  }
}

async function saveCachedQr(meta: CachedQrMeta, ttlSec = QR_TTL_SECONDS): Promise<void> {
  try {
    await getRedis().set(qrCacheKey(meta.ad_id), JSON.stringify(meta), 'EX', Math.max(60, ttlSec));
  } catch { /* Redis optional */ }
}

async function clearCachedQr(adId: string): Promise<void> {
  try {
    await getRedis().del(qrCacheKey(adId));
  } catch { /* Redis optional */ }
}

async function razorpayFetch<T = any>(pathname: string, init: RequestInit = {}): Promise<T> {
  const { keyId, keySecret } = getRazorpayConfig();
  if (!keyId || !keySecret) {
    throw new Error('Razorpay API credentials are not configured on the server');
  }
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const res = await fetch(`https://api.razorpay.com/v1${pathname}`, {
    ...init,
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(10_000),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.error?.description || json?.error?.reason || `Razorpay request failed (${res.status})`;
    const err: any = new Error(String(msg));
    err.status = res.status;
    throw err;
  }
  return json as T;
}

async function markAdPaidFromRazorpay({
  adId,
  paymentRef,
  qrId,
  amountPaise,
}: {
  adId: string;
  paymentRef: string;
  qrId?: string;
  amountPaise?: number;
}): Promise<{ ok: boolean; alreadyPaid?: boolean; error?: string; ownerId?: string }> {
  if (!UUID_RE.test(adId)) return { ok: false, error: 'Invalid ad ID' };
  const { data: existing, error: readErr } = await supabase
    .from('advertisements')
    .select('id, created_by, amount_inr, payment_status, payment_note')
    .eq('id', adId)
    .maybeSingle();
  if (readErr || !existing) return { ok: false, error: 'Ad not found' };
  if (existing.payment_status === 'paid') {
    return { ok: true, alreadyPaid: true, ownerId: String(existing.created_by || '') };
  }

  const settings = await getAdSettings();
  const expectedAmountInr = Number(existing.amount_inr) || settings.ad_price_inr;
  const expectedPaise = Math.round(expectedAmountInr * 100);
  if (typeof amountPaise === 'number' && amountPaise < expectedPaise) {
    return { ok: false, error: 'Paid amount is less than the required ad fee' };
  }

  // If the ad has a recorded Razorpay QR ID, verify it matches when webhook sends one
  const storedNote = String(existing.payment_note || '');
  const storedQrMatch = storedNote.match(/rzp_qr:(qr_[a-zA-Z0-9]+)/);
  if (storedQrMatch && qrId && storedQrMatch[1] !== qrId) {
    return { ok: false, error: 'QR reference mismatch' };
  }

  const gShare = Math.round(expectedAmountInr * settings.gullycast_cut_percent / 100);
  const safeRef = String(paymentRef || qrId || '').trim().slice(0, 80);
  const { data: updatedRows, error: updateErr } = await supabase
    .from('advertisements')
    .update({
      payment_status: 'paid',
      is_active: true,
      payment_utr: safeRef,
      paid_at: new Date().toISOString(),
      gullycast_share_inr: gShare,
      sponsor_share_inr: Math.max(0, expectedAmountInr - gShare),
    })
    .eq('id', adId)
    .neq('payment_status', 'paid')
    .select('id');
  if (updateErr) return { ok: false, error: updateErr.message };
  if (!updatedRows || updatedRows.length === 0) {
    return { ok: true, alreadyPaid: true, ownerId: String(existing.created_by || '') };
  }

  await clearCachedQr(adId);
  invalidateAdsCache();
  const ownerId = String(existing.created_by || '');
  if (ownerId) {
    emitToAdmin(ownerId, 'ad:payment-verified', { adId, paymentId: safeRef, qrId: qrId || null });
  }
  return { ok: true, ownerId };
}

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
  const rzp = getRazorpayConfig();
  return {
    ad_price_inr: price,
    gullycast_cut_percent: cut,
    gullycast_share_inr: Math.round(price * cut / 100),
    sponsor_share_inr: Math.max(0, price - Math.round(price * cut / 100)),
    upi_id: String(data?.upi_id || ''),
    upi_qr_url: String(data?.upi_qr_url || ''),
    upi_payee_name: String(data?.upi_payee_name || 'Gullycast'),
    auto_qr_configured: rzp.configured,
    auto_qr_api_ready: rzp.apiReady,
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

// Razorpay server-to-server webhook (authenticated via HMAC-SHA256 over raw body)
router.post('/webhook/razorpay', async (req: any, res) => {
  const { webhookSecret } = getRazorpayConfig();
  if (!webhookSecret) {
    return res.status(503).json({ error: 'RAZORPAY_WEBHOOK_SECRET is not configured' });
  }
  const signature = String(req.headers['x-razorpay-signature'] || '');
  const rawBody: Buffer | undefined = req.rawBody;
  if (!rawBody || !verifyRazorpaySignature(rawBody, signature, webhookSecret)) {
    return res.status(401).json({ error: 'Invalid Razorpay webhook signature' });
  }

  const event = String(req.body?.event || '');
  try {
    if (event === 'qr_code.credited') {
      const qr = req.body?.payload?.qr_code?.entity;
      const payment = req.body?.payload?.payment?.entity;
      const adId = String(qr?.notes?.ad_id || payment?.notes?.ad_id || '').trim();
      const qrId = qr?.id && RZP_QR_ID_RE.test(String(qr.id)) ? String(qr.id) : undefined;
      const paymentId = payment?.id && RZP_PAYMENT_ID_RE.test(String(payment.id)) ? String(payment.id) : (qrId || '');
      const amountPaise = Number(payment?.amount ?? qr?.payments_amount_received ?? 0);
      if (!UUID_RE.test(adId)) {
        return res.status(200).json({ ok: true, ignored: 'no_ad_id' });
      }
      const result = await markAdPaidFromRazorpay({ adId, paymentRef: paymentId, qrId, amountPaise });
      if (!result.ok) return res.status(400).json({ error: result.error || 'Could not verify QR credit' });
      return res.json({ ok: true, event, already_paid: Boolean(result.alreadyPaid) });
    }

    if (event === 'payment.captured') {
      const payment = req.body?.payload?.payment?.entity;
      const adId = String(payment?.notes?.ad_id || '').trim();
      const paymentId = payment?.id && RZP_PAYMENT_ID_RE.test(String(payment.id)) ? String(payment.id) : '';
      const qrId = payment?.notes?.qr_id && RZP_QR_ID_RE.test(String(payment.notes.qr_id))
        ? String(payment.notes.qr_id)
        : undefined;
      const amountPaise = Number(payment?.amount ?? 0);
      if (!UUID_RE.test(adId)) {
        return res.status(200).json({ ok: true, ignored: 'no_ad_id' });
      }
      const result = await markAdPaidFromRazorpay({ adId, paymentRef: paymentId, qrId, amountPaise });
      if (!result.ok) return res.status(400).json({ error: result.error || 'Could not verify captured payment' });
      return res.json({ ok: true, event, already_paid: Boolean(result.alreadyPaid) });
    }

    return res.status(200).json({ ok: true, ignored: event || 'unknown_event' });
  } catch (e: any) {
    console.error('Razorpay webhook error:', String(e?.message || e).replace(/[\r\n]/g, ''));
    return res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// Create a single-use fixed-amount Razorpay UPI QR for a specific ad
router.post('/:id/create-qr', authMiddleware, async (req, res) => {
  if (!adminOnly(req, res)) return;
  const adId = String(req.params.id || '').trim();
  if (!UUID_RE.test(adId)) return res.status(400).json({ error: 'Invalid ad ID' });

  const rzp = getRazorpayConfig();
  if (!rzp.apiReady) {
    return res.status(503).json({
      error: 'RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set on the backend server first.',
    });
  }

  try {
    const ownerId = (req as any).user.id;
    const { data: ad, error: readErr } = await supabase
      .from('advertisements')
      .select('id, title, sponsor_name, amount_inr, payment_status')
      .eq('id', adId)
      .eq('created_by', ownerId)
      .maybeSingle();
    if (readErr || !ad) return res.status(404).json({ error: 'Ad not found' });
    if (ad.payment_status === 'paid') {
      return res.status(400).json({ error: 'This ad is already paid and verified' });
    }

    const settings = await getAdSettings();
    const amountInr = Math.max(1, Number(ad.amount_inr) || settings.ad_price_inr);
    const amountPaise = Math.round(amountInr * 100);
    const nowSec = Math.floor(Date.now() / 1000);
    const closeBy = nowSec + QR_TTL_SECONDS;

    // Return cached active QR if still valid for > 5 minutes (prevents duplicate QRs on double-click)
    const cached = await readCachedQr(adId);
    if (cached && cached.amount_inr === amountInr && cached.close_by > nowSec + 300) {
      return res.json({ ...cached, payment_status: ad.payment_status });
    }

    const label = String(ad.sponsor_name || ad.title || 'Sponsor Ad').trim().slice(0, 60);
    const qrPayload = await razorpayFetch<any>('/payments/qr_codes', {
      method: 'POST',
      body: JSON.stringify({
        type: 'upi_qr',
        name: `Gullycast - ${label}`,
        usage: 'single_use',
        fixed_amount: true,
        payment_amount: amountPaise,
        description: `Gullycast Ad #${adId.slice(0, 8)}`,
        close_by: closeBy,
        notes: {
          ad_id: adId,
          admin_id: String(ownerId),
          source: 'gullycast',
        },
      }),
    });

    const qrId = String(qrPayload?.id || '').trim();
    const qrImageUrl = String(qrPayload?.image_url || '').trim();
    if (!RZP_QR_ID_RE.test(qrId) || !isSafeHttpsUrl(qrImageUrl)) {
      return res.status(502).json({ error: 'Razorpay returned an invalid QR response' });
    }

    const meta: CachedQrMeta = {
      ad_id: adId,
      qr_id: qrId,
      qr_image_url: qrImageUrl,
      amount_inr: amountInr,
      close_by: Number(qrPayload?.close_by) || closeBy,
    };
    const ttl = Math.max(60, meta.close_by - nowSec);
    await saveCachedQr(meta, ttl);

    await supabase
      .from('advertisements')
      .update({
        payment_status: 'pending',
        payment_note: `rzp_qr:${qrId}`,
      })
      .eq('id', adId)
      .eq('created_by', ownerId);

    return res.json({ ...meta, payment_status: 'pending' });
  } catch (e: any) {
    return res.status(e?.status === 400 || e?.status === 401 ? 502 : 500).json({
      error: e?.message || 'Could not generate Razorpay QR code',
    });
  }
});

// Check & reconcile QR payment status (hydrates active QR + catches delayed webhooks)
router.get('/:id/qr-status', authMiddleware, async (req, res) => {
  if (!adminOnly(req, res)) return;
  const adId = String(req.params.id || '').trim();
  if (!UUID_RE.test(adId)) return res.status(400).json({ error: 'Invalid ad ID' });

  try {
    const ownerId = (req as any).user.id;
    const { data: ad, error: readErr } = await supabase
      .from('advertisements')
      .select('id, amount_inr, payment_status, payment_note, payment_utr')
      .eq('id', adId)
      .eq('created_by', ownerId)
      .maybeSingle();
    if (readErr || !ad) return res.status(404).json({ error: 'Ad not found' });

    if (ad.payment_status === 'paid') {
      return res.json({
        ad_id: adId,
        payment_status: 'paid',
        payment_utr: ad.payment_utr || '',
      });
    }

    let meta = await readCachedQr(adId);
    const noteMatch = String(ad.payment_note || '').match(/rzp_qr:(qr_[a-zA-Z0-9]+)/);
    const qrId = meta?.qr_id || noteMatch?.[1] || '';

    const rzp = getRazorpayConfig();
    if (qrId && rzp.apiReady) {
      try {
        const remote = await razorpayFetch<any>(`/payments/qr_codes/${encodeURIComponent(qrId)}`);
        const settings = await getAdSettings();
        const expectedPaise = Math.round((Number(ad.amount_inr) || settings.ad_price_inr) * 100);
        const receivedPaise = Number(remote?.payments_amount_received || 0);
        const countReceived = Number(remote?.payments_count_received || 0);
        const isSettled =
          (countReceived > 0 && expectedPaise > 0 && receivedPaise >= expectedPaise) ||
          (remote?.status === 'closed' && remote?.close_reason === 'paid');

        if (isSettled) {
          let paymentRef = qrId;
          try {
            const pays = await razorpayFetch<any>(`/payments/qr_codes/${encodeURIComponent(qrId)}/payments`);
            const first = Array.isArray(pays?.items) ? pays.items.find((p: any) => p?.status === 'captured' || p?.status === 'authorized') : null;
            if (first?.id && RZP_PAYMENT_ID_RE.test(String(first.id))) paymentRef = String(first.id);
          } catch { /* fallback to qrId */ }

          await markAdPaidFromRazorpay({ adId, paymentRef, qrId, amountPaise: receivedPaise || expectedPaise });
          return res.json({
            ad_id: adId,
            qr_id: qrId,
            payment_status: 'paid',
            payment_utr: paymentRef,
          });
        }

        if (!meta && isSafeHttpsUrl(remote?.image_url)) {
          meta = {
            ad_id: adId,
            qr_id: qrId,
            qr_image_url: String(remote.image_url),
            amount_inr: Math.round((Number(remote.payment_amount) || expectedPaise) / 100),
            close_by: Number(remote.close_by) || 0,
          };
          const ttl = Math.max(60, meta.close_by - Math.floor(Date.now() / 1000));
          await saveCachedQr(meta, ttl);
        }
      } catch {
        // Keep returning cached QR state if Razorpay status poll fails transiently
      }
    }

    if (meta) {
      return res.json({ ...meta, payment_status: ad.payment_status });
    }
    return res.json({ ad_id: adId, payment_status: ad.payment_status });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'Could not check QR status' });
  }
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
