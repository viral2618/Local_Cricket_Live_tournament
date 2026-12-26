import crypto from 'crypto';
import { Router } from 'express';
import multer from 'multer';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { getRedis } from '../notifications/redis';
import { getOrSetCached, invalidateCache } from '../services/routeCache';
import { emitToAdmin } from '../services/socketHub';
import { sendEmail, isEmailConfigured } from '../services/email';
import {
  discardTempImage,
  isTempImagePublicId,
  moveImageToTemp,
  promoteTempImage,
  stageImageToTemp,
} from '../services/cloudinaryImageTemp';

const router = Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RZP_QR_ID_RE = /^qr_[a-zA-Z0-9]+$/;
const RZP_PAYMENT_ID_RE = /^pay_[a-zA-Z0-9]+$/;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const QR_TTL_SECONDS = 24 * 60 * 60;
const QR_LOCK_TTL_SECONDS = 15;
const WEBHOOK_EVENT_DEDUPE_TTL_SECONDS = 24 * 60 * 60;
const inFlightQrLocks = new Set<string>();
const inFlightWebhookEvents = new Set<string>();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_TYPES.has(file.mimetype)) cb(null, true);
    else cb(new Error('Only JPEG, PNG, WebP, or GIF images are allowed'));
  },
});
const ADS_CACHE_KEY = 'ads:public';
const invalidateAdsCache = () => { invalidateCache(ADS_CACHE_KEY); };

interface CachedQrMeta {
  ad_id: string;
  qr_id: string;
  qr_image_url: string;
  amount_inr: number;
  close_by: number;
  idempotency_key?: string;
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

function qrLockKey(adId: string) {
  return `gc:ad:qr:lock:${adId}`;
}

function buildAdIdempotencyKey(adId: string, amountPaise: number): string {
  return crypto
    .createHash('sha256')
    .update(`gullycast:ad-qr:${adId}:${amountPaise}`)
    .digest('hex')
    .slice(0, 32);
}

function extractStoredQrId(note: unknown): string {
  const match = String(note || '').match(/rzp_qr:(qr_[a-zA-Z0-9]+)/);
  return match ? match[1] : '';
}

async function acquireQrLock(adId: string): Promise<string | null> {
  const token = crypto.randomBytes(12).toString('hex');
  if (inFlightQrLocks.has(adId)) return null;
  try {
    const ok = await getRedis().set(qrLockKey(adId), token, 'EX', QR_LOCK_TTL_SECONDS, 'NX');
    if (ok !== 'OK') return null;
    inFlightQrLocks.add(adId);
    return token;
  } catch {
    // Fallback to in-process lock if Redis is momentarily unavailable
    inFlightQrLocks.add(adId);
    return `mem:${token}`;
  }
}

async function releaseQrLock(adId: string, token: string): Promise<void> {
  inFlightQrLocks.delete(adId);
  if (token.startsWith('mem:')) return;
  try {
    const client = getRedis();
    const cur = await client.get(qrLockKey(adId));
    if (cur === token) await client.del(qrLockKey(adId));
  } catch { /* TTL cleans up */ }
}

async function claimWebhookEvent(eventId: string): Promise<boolean> {
  const clean = String(eventId || '').trim().replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 120);
  if (!clean) return true;
  if (inFlightWebhookEvents.has(clean)) return false;
  try {
    const ok = await getRedis().set(`gc:rzp:evt:${clean}`, '1', 'EX', WEBHOOK_EVENT_DEDUPE_TTL_SECONDS, 'NX');
    if (ok !== 'OK') return false;
    return true;
  } catch {
    inFlightWebhookEvents.add(clean);
    setTimeout(() => inFlightWebhookEvents.delete(clean), 60_000).unref?.();
    return true;
  }
}

async function releaseWebhookEvent(eventId: string): Promise<void> {
  const clean = String(eventId || '').trim().replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 120);
  if (!clean) return;
  inFlightWebhookEvents.delete(clean);
  try {
    await getRedis().del(`gc:rzp:evt:${clean}`);
  } catch { /* ignore */ }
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
  currency,
}: {
  adId: string;
  paymentRef: string;
  qrId?: string;
  amountPaise?: number;
  currency?: string;
}): Promise<{ ok: boolean; alreadyPaid?: boolean; error?: string; ownerId?: string }> {
  if (!UUID_RE.test(adId)) return { ok: false, error: 'Invalid ad ID' };
  if (currency && String(currency).toUpperCase() !== 'INR') {
    return { ok: false, error: 'Unsupported payment currency' };
  }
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
  if (!Number.isFinite(amountPaise) || (amountPaise as number) < expectedPaise || expectedPaise <= 0) {
    return { ok: false, error: 'Paid amount is missing or less than the required ad fee' };
  }

  // If the ad has a recorded Razorpay QR ID, verify it matches when webhook sends one
  const storedQrId = extractStoredQrId(existing.payment_note);
  if (storedQrId && qrId && storedQrId !== qrId) {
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

const DEV_TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;
const UTR_RE = /^[A-Za-z0-9][A-Za-z0-9-]{7,39}$/;
const DEV_APPROVAL_TTL_SECONDS = 72 * 60 * 60;
const UTR_SUBMIT_COOLDOWN_SECONDS = 60;

interface DevApprovalTokenRecord {
  adId: string;
  ownerId: string;
  action: 'approve' | 'reject';
  utr: string;
  note: string;
  amountInr: number;
  gShare: number;
  sShare: number;
  groupKey: string;
  peerHash: string;
  createdAt: string;
  expiresAt: string;
}

function getDeveloperApprovalConfig() {
  const email = String(process.env.DEVELOPER_EMAIL || process.env.ALERT_EMAIL || '').trim();
  const sender = String(process.env.EMAIL_FROM || '').trim();
  const emailReady = isEmailConfigured() && Boolean(sender);
  const configured = Boolean(email && emailReady);
  return { email, emailReady, configured };
}

function isDeveloperUser(req: any): boolean {
  const { email } = getDeveloperApprovalConfig();
  if (!email) return false;
  return String(req.user?.email || '').trim().toLowerCase() === email.toLowerCase();
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveApiBaseUrl(req: any): string {
  const configured = String(process.env.API_URL || '').trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\/[a-zA-Z0-9.:-]+$/.test(configured)) {
    return configured;
  }
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const safeProto = proto === 'http' ? 'http' : 'https';
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
  if (/^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(host)) {
    return `${safeProto}://${host}`;
  }
  return '';
}

function setApprovalPageHeaders(res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; img-src https:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
  );
  res.type('html');
}

function renderApprovalHtmlPage({
  title,
  heading,
  badge,
  badgeTone,
  message,
  details = [],
  bannerUrl,
  formToken,
  formLabel,
  formTone,
}: {
  title: string;
  heading: string;
  badge: string;
  badgeTone: 'ok' | 'warn' | 'err' | 'neutral';
  message: string;
  details?: { label: string; value: string }[];
  bannerUrl?: string;
  formToken?: string;
  formLabel?: string;
  formTone?: 'approve' | 'reject';
}) {
  const toneColor =
    badgeTone === 'ok'
      ? '#22c55e'
      : badgeTone === 'err'
        ? '#ef4444'
        : badgeTone === 'warn'
          ? '#f3c53a'
          : '#94a3b8';
  const safeBanner = isSafeHttpsUrl(bannerUrl) ? escapeHtml(bannerUrl) : '';
  const rows = details
    .map(
      (d) =>
        `<div class="row"><span class="lbl">${escapeHtml(d.label)}</span><span class="val">${escapeHtml(d.value)}</span></div>`
    )
    .join('');
  const btnBg = formTone === 'approve' ? '#22c55e' : '#ef4444';
  const btnFg = formTone === 'approve' ? '#041a0d' : '#ffffff';
  const formHtml =
    formToken && formLabel
      ? `<form method="POST" action="/api/advertisements/dev-approval" class="act">
           <input type="hidden" name="token" value="${escapeHtml(formToken)}" />
           <button type="submit" style="background:${btnBg};color:${btnFg};">${escapeHtml(formLabel)}</button>
         </form>`
      : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(title)} — Gullycast</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;background:#151b34;color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
  .card{width:100%;max-width:460px;background:#232c52;border:1px solid rgba(255,255,255,.12);border-radius:20px;padding:24px;box-shadow:0 24px 60px rgba(0,0,0,.45)}
  .badge{display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:${toneColor};border:1px solid ${toneColor}55;background:${toneColor}1a}
  h1{margin:12px 0 8px;font-size:22px;line-height:1.2}
  p{margin:0 0 16px;font-size:14px;line-height:1.5;color:#cbd5e1}
  .banner{width:100%;max-height:200px;object-fit:cover;border-radius:12px;border:1px solid rgba(255,255,255,.12);margin-bottom:14px;display:block}
  .rows{border-top:1px solid rgba(255,255,255,.1);margin:14px 0}
  .row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid rgba(255,255,255,.08);font-size:13px}
  .lbl{color:#94a3b8}
  .val{color:#f8fafc;font-weight:600;text-align:right;word-break:break-word}
  .act{margin-top:16px}
  button{width:100%;min-height:46px;border:0;border-radius:12px;font-size:15px;font-weight:700;cursor:pointer}
  .foot{margin-top:14px;font-size:11.5px;color:#94a3b8;text-align:center}
</style>
</head>
<body>
  <main class="card">
    <span class="badge">${escapeHtml(badge)}</span>
    <h1>${escapeHtml(heading)}</h1>
    <p>${escapeHtml(message)}</p>
    ${safeBanner ? `<img src="${safeBanner}" alt="Ad banner preview" class="banner" />` : ''}
    ${rows ? `<div class="rows">${rows}</div>` : ''}
    ${formHtml}
    <div class="foot">Gullycast Developer Security Check · Single-use encrypted link</div>
  </main>
</body>
</html>`;
}

async function revokeDevApprovalGroup(adId: string): Promise<void> {
  try {
    const client = getRedis();
    const raw = await client.get(`gc:ad:devgrp:${adId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.approveHash) await client.del(`gc:ad:devtok:${parsed.approveHash}`);
      if (parsed?.rejectHash) await client.del(`gc:ad:devtok:${parsed.rejectHash}`);
      await client.del(`gc:ad:devgrp:${adId}`);
    }
  } catch { /* Redis best-effort */ }
}

async function getAdSettings() {
  const { data } = await supabase.from('settings').select('ad_price_inr,gullycast_cut_percent,upi_id,upi_qr_url,upi_payee_name').eq('id', 'app').maybeSingle();
  const price = Math.max(49, Math.min(9999, Number(data?.ad_price_inr) || 199));
  const rawCut = data?.gullycast_cut_percent;
  const parsedCut =
    rawCut !== null && rawCut !== undefined && rawCut !== '' && Number.isFinite(Number(rawCut))
      ? Number(rawCut)
      : 50;
  const cut = Math.max(0, Math.min(100, parsedCut));
  const rzp = getRazorpayConfig();
  const dev = getDeveloperApprovalConfig();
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
    dev_approval_configured: dev.configured,
    developer_approval_required: true,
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
    const result = await stageImageToTemp(req.file.buffer, 'advertisements', {
      width: 1200,
      withoutEnlargement: true,
      quality: 80,
    });
    res.json({ temp_public_id: result.public_id, temp_url: result.url });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Best-effort cleanup when an admin removes or replaces an unsaved staged banner
router.post('/discard-temp', authMiddleware, async (req, res) => {
  if (!adminOnly(req, res)) return;
  const tempId = req.body?.temp_public_id;
  if (!isTempImagePublicId(tempId, 'advertisements')) {
    return res.status(400).json({ error: 'Invalid temporary image reference' });
  }
  const result = await discardTempImage(tempId, 'advertisements');
  res.json(result);
});

router.get('/payment-config', authMiddleware, async (_req, res) => {
  try { res.json(await getAdSettings()); }
  catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Razorpay server-to-server webhook (authenticated via HMAC-SHA256 over raw body + event deduplication)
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

  const eventId = String(req.headers['x-razorpay-event-id'] || '').trim();
  if (eventId && !(await claimWebhookEvent(eventId))) {
    return res.status(200).json({ ok: true, duplicate: true });
  }

  const event = String(req.body?.event || '');
  try {
    if (event === 'qr_code.credited') {
      const qr = req.body?.payload?.qr_code?.entity;
      const payment = req.body?.payload?.payment?.entity;
      if (payment?.status && payment.status !== 'captured' && payment.status !== 'authorized') {
        return res.status(200).json({ ok: true, ignored: `payment_status_${payment.status}` });
      }
      const adId = String(qr?.notes?.ad_id || payment?.notes?.ad_id || '').trim();
      const qrId = qr?.id && RZP_QR_ID_RE.test(String(qr.id)) ? String(qr.id) : undefined;
      const paymentId = payment?.id && RZP_PAYMENT_ID_RE.test(String(payment.id)) ? String(payment.id) : (qrId || '');
      const amountPaise = Number(payment?.amount ?? qr?.payments_amount_received);
      const currency = String(payment?.currency || 'INR');
      if (!UUID_RE.test(adId)) {
        return res.status(200).json({ ok: true, ignored: 'no_ad_id' });
      }
      const result = await markAdPaidFromRazorpay({ adId, paymentRef: paymentId, qrId, amountPaise, currency });
      if (!result.ok) return res.status(400).json({ error: result.error || 'Could not verify QR credit' });
      return res.json({ ok: true, event, already_paid: Boolean(result.alreadyPaid) });
    }

    if (event === 'payment.captured') {
      const payment = req.body?.payload?.payment?.entity;
      if (payment?.status && payment.status !== 'captured') {
        return res.status(200).json({ ok: true, ignored: `payment_status_${payment.status}` });
      }
      const adId = String(payment?.notes?.ad_id || '').trim();
      const paymentId = payment?.id && RZP_PAYMENT_ID_RE.test(String(payment.id)) ? String(payment.id) : '';
      const qrId = payment?.notes?.qr_id && RZP_QR_ID_RE.test(String(payment.notes.qr_id))
        ? String(payment.notes.qr_id)
        : undefined;
      const amountPaise = Number(payment?.amount);
      const currency = String(payment?.currency || 'INR');
      if (!UUID_RE.test(adId)) {
        return res.status(200).json({ ok: true, ignored: 'no_ad_id' });
      }
      const result = await markAdPaidFromRazorpay({ adId, paymentRef: paymentId, qrId, amountPaise, currency });
      if (!result.ok) return res.status(400).json({ error: result.error || 'Could not verify captured payment' });
      return res.json({ ok: true, event, already_paid: Boolean(result.alreadyPaid) });
    }

    return res.status(200).json({ ok: true, ignored: event || 'unknown_event' });
  } catch (e: any) {
    if (eventId) await releaseWebhookEvent(eventId);
    console.error('Razorpay webhook error:', String(e?.message || e).replace(/[\r\n]/g, ''));
    return res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// Create a single-use fixed-amount Razorpay UPI QR for a specific ad (idempotent & double-click safe)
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

  const lockToken = await acquireQrLock(adId);
  if (!lockToken) {
    // Another request for this exact ad is already talking to Razorpay; return cached QR if ready
    const cachedWhileLocked = await readCachedQr(adId);
    if (cachedWhileLocked) {
      return res.json({ ...cachedWhileLocked, payment_status: 'pending', reused: true });
    }
    return res.status(409).json({
      error: 'A payment QR is already being generated for this ad. Please wait a moment.',
    });
  }

  try {
    const ownerId = (req as any).user.id;
    const { data: ad, error: readErr } = await supabase
      .from('advertisements')
      .select('id, title, sponsor_name, amount_inr, payment_status, payment_note, payment_utr')
      .eq('id', adId)
      .eq('created_by', ownerId)
      .maybeSingle();
    if (readErr || !ad) return res.status(404).json({ error: 'Ad not found' });
    if (ad.payment_status === 'paid') {
      return res.status(409).json({
        error: 'This ad is already paid and verified. Duplicate payment is blocked.',
        payment_status: 'paid',
        payment_utr: ad.payment_utr || '',
      });
    }

    const settings = await getAdSettings();
    const amountInr = Math.max(1, Number(ad.amount_inr) || settings.ad_price_inr);
    const amountPaise = Math.round(amountInr * 100);
    const nowSec = Math.floor(Date.now() / 1000);
    const closeBy = nowSec + QR_TTL_SECONDS;
    const idempotencyKey = buildAdIdempotencyKey(adId, amountPaise);

    // 1. Reuse active cached QR (prevents duplicate QRs across double-clicks & multiple tabs)
    const cached = await readCachedQr(adId);
    if (cached && cached.amount_inr === amountInr && cached.close_by > nowSec + 300) {
      return res.json({ ...cached, payment_status: ad.payment_status, reused: true });
    }

    // 2. If Redis missed (e.g. restart), check DB-stored QR ID with Razorpay before creating a new one
    const existingQrId = extractStoredQrId(ad.payment_note);
    if (existingQrId) {
      try {
        const remote = await razorpayFetch<any>(`/payments/qr_codes/${encodeURIComponent(existingQrId)}`);
        const receivedPaise = Number(remote?.payments_amount_received || 0);
        const countReceived = Number(remote?.payments_count_received || 0);
        const isSettled =
          (countReceived > 0 && receivedPaise >= amountPaise) ||
          (remote?.status === 'closed' && remote?.close_reason === 'paid' && receivedPaise >= amountPaise);
        if (isSettled) {
          let paymentRef = existingQrId;
          try {
            const pays = await razorpayFetch<any>(`/payments/qr_codes/${encodeURIComponent(existingQrId)}/payments`);
            const first = Array.isArray(pays?.items)
              ? pays.items.find((p: any) => p?.status === 'captured' || p?.status === 'authorized')
              : null;
            if (first?.id && RZP_PAYMENT_ID_RE.test(String(first.id))) paymentRef = String(first.id);
          } catch { /* fallback to qrId */ }
          const settle = await markAdPaidFromRazorpay({
            adId,
            paymentRef,
            qrId: existingQrId,
            amountPaise: receivedPaise,
            currency: 'INR',
          });
          if (settle.ok) {
            return res.status(409).json({
              error: 'Payment was already received for this ad. It is now active.',
              payment_status: 'paid',
              payment_utr: paymentRef,
            });
          }
        }
        const remoteCloseBy = Number(remote?.close_by) || 0;
        const remoteAmountInr = Math.round(Number(remote?.payment_amount || amountPaise) / 100);
        if (
          remote?.status === 'active' &&
          remoteAmountInr === amountInr &&
          remoteCloseBy > nowSec + 300 &&
          isSafeHttpsUrl(remote?.image_url)
        ) {
          const restored: CachedQrMeta = {
            ad_id: adId,
            qr_id: existingQrId,
            qr_image_url: String(remote.image_url),
            amount_inr: remoteAmountInr,
            close_by: remoteCloseBy,
            idempotency_key: idempotencyKey,
          };
          await saveCachedQr(restored, remoteCloseBy - nowSec);
          return res.json({ ...restored, payment_status: 'pending', reused: true });
        }
      } catch {
        // If remote lookup fails transiently, only proceed if no active QR exists
      }
    }

    const rawLabel = String(ad.sponsor_name || ad.title || 'Sponsor Ad');
    const safeLabel = rawLabel.replace(/[^a-zA-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48) || 'Sponsor Ad';
    const qrPayload = await razorpayFetch<any>('/payments/qr_codes', {
      method: 'POST',
      headers: {
        'X-Razorpay-Idempotency': idempotencyKey,
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({
        type: 'upi_qr',
        name: `Gullycast ${safeLabel}`.slice(0, 60),
        usage: 'single_use',
        fixed_amount: true,
        payment_amount: amountPaise,
        description: `Gullycast Ad ${adId.slice(0, 8)}`,
        close_by: closeBy,
        notes: {
          ad_id: adId,
          admin_id: String(ownerId),
          idempotency_key: idempotencyKey,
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
      idempotency_key: idempotencyKey,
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
      .eq('created_by', ownerId)
      .neq('payment_status', 'paid');

    return res.json({ ...meta, payment_status: 'pending' });
  } catch (e: any) {
    const rzpMsg = String(e?.message || 'Could not generate Razorpay QR code').replace(/[\r\n]/g, ' ');
    console.error('Razorpay create-qr failed:', e?.status || 'ERR', rzpMsg);
    if (e?.status >= 500 || /trouble completing your request/i.test(rzpMsg)) {
      return res.status(502).json({
        error: `${rzpMsg} — Please verify that Razorpay QR Codes (UPI QR) is enabled for your account/mode in Razorpay Dashboard.`,
      });
    }
    return res.status(e?.status === 400 || e?.status === 401 ? 502 : 500).json({
      error: rzpMsg,
    });
  } finally {
    await releaseQrLock(adId, lockToken);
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
    const qrId = meta?.qr_id || extractStoredQrId(ad.payment_note);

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
          (remote?.status === 'closed' && remote?.close_reason === 'paid' && receivedPaise >= expectedPaise);

        if (isSettled) {
          let paymentRef = qrId;
          try {
            const pays = await razorpayFetch<any>(`/payments/qr_codes/${encodeURIComponent(qrId)}/payments`);
            const first = Array.isArray(pays?.items)
              ? pays.items.find((p: any) => p?.status === 'captured' || p?.status === 'authorized')
              : null;
            if (first?.id && RZP_PAYMENT_ID_RE.test(String(first.id))) paymentRef = String(first.id);
          } catch { /* fallback to qrId */ }

          const settle = await markAdPaidFromRazorpay({
            adId,
            paymentRef,
            qrId,
            amountPaise: receivedPaise,
            currency: 'INR',
          });
          if (settle.ok) {
            return res.json({
              ad_id: adId,
              qr_id: qrId,
              payment_status: 'paid',
              payment_utr: paymentRef,
            });
          }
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
  if (!isTempImagePublicId(tempId, 'advertisements')) {
    return res.status(400).json({ error: 'Invalid uploaded image reference' });
  }
  const safeLink = sanitizeAdLinkUrl(link_url);
  if (!safeLink.ok) return res.status(400).json({ error: safeLink.error });
  try {
    const settings = await getAdSettings();
    const moveResult = await promoteTempImage(tempId, 'advertisements');
    const { data, error } = await supabase.from('advertisements').insert({
      title: String(title).slice(0, 120),
      image_url: moveResult.url,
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
      // Return promoted image to temp/ so DB error never orphans a permanent asset
      void moveImageToTemp(moveResult.public_id, 'advertisements');
      return res.status(400).json({ error: error.message });
    }
    res.status(201).json(normalizeAd(data));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/', async (_req, res) => {
  try {
    const { value, source } = await getOrSetCached(
      ADS_CACHE_KEY,
      async () => {
        const { data, error } = await supabase
          .from('advertisements')
          .select('id, title, image_url, link_url, display_order, sponsor_name, match_id, tournament_id, amount_inr, gullycast_share_inr, sponsor_share_inr, payment_status')
          .eq('is_active', true)
          .order('display_order', { ascending: true });
        if (error) throw new Error(error.message);
        // Only paid ads are shown to users
        return (data || []).filter((a: any) => a.payment_status === 'paid').map(normalizeAd);
      },
      { l1TtlSec: 15, l2TtlSec: 60 }
    );
    res.setHeader('X-Cache', source);
    res.json(value);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load advertisements' });
  }
});

router.post('/:id/track', async (req, res) => {
  const adId = String(req.params.id || '').trim();
  const event = req.body?.event === 'click' ? 'click' : req.body?.event === 'impression' ? 'impression' : null;
  if (!UUID_RE.test(adId) || !event) return res.status(400).json({ error: 'Invalid tracking event' });
  const key = `gc:ad:metrics:${adId}`;
  const hashKey = `gc:ad:metrics:h:${adId}`;
  const field = event === 'impression' ? 'impressions' : 'clicks';
  const TTL = 60 * 60 * 24 * 180;
  try {
    const client = getRedis();
    const pipe = client.pipeline();
    pipe.hincrby(hashKey, field, 1);
    pipe.expire(hashKey, TTL);
    pipe.hgetall(hashKey);
    const results = await pipe.exec();
    const hData = (results?.[2]?.[1] as Record<string, string>) || {};
    let impressions = Number(hData.impressions) || 0;
    let clicks = Number(hData.clicks) || 0;
    // Also add any legacy JSON counter value without overwriting it
    try {
      const legacy = await client.get(key);
      if (legacy) {
        const parsed = JSON.parse(legacy);
        impressions += Number(parsed?.impressions ?? parsed?.views) || 0;
        clicks += Number(parsed?.clicks ?? parsed?.taps) || 0;
      }
    } catch {}
    return res.json({ ok: true, impressions, clicks });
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
  const adList = (data || []) as any[];
  const metricsMap = new Map<string, { impressions: number; clicks: number }>();
  if (adList.length > 0) {
    try {
      const client = getRedis();
      const pipe = client.pipeline();
      for (const row of adList) {
        pipe.hgetall(`gc:ad:metrics:h:${row.id}`);
        pipe.get(`gc:ad:metrics:${row.id}`);
      }
      const results = await pipe.exec();
      for (let i = 0; i < adList.length; i++) {
        let impressions = 0;
        let clicks = 0;
        const h = results?.[i * 2]?.[1] as Record<string, string> | null;
        if (h) {
          impressions += Number(h.impressions) || 0;
          clicks += Number(h.clicks) || 0;
        }
        const legacy = results?.[i * 2 + 1]?.[1] as string | null;
        if (legacy) {
          try {
            const parsed = JSON.parse(legacy);
            impressions += Number(parsed?.impressions ?? parsed?.views) || 0;
            clicks += Number(parsed?.clicks ?? parsed?.taps) || 0;
          } catch {}
        }
        metricsMap.set(adList[i].id, { impressions, clicks });
      }
    } catch {}
  }
  const rows = adList.map((row: any) => {
    const m = metricsMap.get(row.id) || { impressions: 0, clicks: 0 };
    const ctr = m.impressions > 0 ? Number(((m.clicks / m.impressions) * 100).toFixed(1)) : 0;
    return { ...normalizeAd(row), impressions: m.impressions, clicks: m.clicks, ctr };
  });
  res.json(rows);
});

// ── Developer-only secure email approval endpoints (two-step GET -> POST) ──
// GET never mutates state so email link scanners/prefetchers cannot trigger approve/reject.
router.get('/dev-approval', async (req, res) => {
  setApprovalPageHeaders(res);
  const rawToken = String(req.query?.token || '').trim();
  if (!DEV_TOKEN_RE.test(rawToken)) {
    return res.status(400).send(
      renderApprovalHtmlPage({
        title: 'Invalid Link',
        heading: 'Invalid approval link',
        badge: 'Invalid',
        badgeTone: 'err',
        message: 'This verification link is malformed or incomplete.',
      })
    );
  }

  try {
    const tokenHash = hashToken(rawToken);
    const rawRecord = await getRedis().get(`gc:ad:devtok:${tokenHash}`);
    if (!rawRecord) {
      return res.status(410).send(
        renderApprovalHtmlPage({
          title: 'Link Expired',
          heading: 'Link expired or already used',
          badge: 'Expired',
          badgeTone: 'neutral',
          message: 'This single-use developer approval link has expired, been superseded by a newer UTR, or already been processed.',
        })
      );
    }

    const record = JSON.parse(rawRecord) as DevApprovalTokenRecord;
    const { data: ad } = await supabase
      .from('advertisements')
      .select('id, title, sponsor_name, image_url, amount_inr, payment_status, payment_utr')
      .eq('id', record.adId)
      .maybeSingle();
    if (!ad) {
      return res.status(404).send(
        renderApprovalHtmlPage({
          title: 'Ad Not Found',
          heading: 'Advertisement not found',
          badge: 'Missing',
          badgeTone: 'err',
          message: 'This ad campaign may have been deleted by its creator.',
        })
      );
    }
    if (ad.payment_status === 'paid') {
      return res.status(200).send(
        renderApprovalHtmlPage({
          title: 'Already Approved',
          heading: 'Already approved & live',
          badge: 'Paid',
          badgeTone: 'ok',
          message: 'This ad payment was already verified and activated.',
          bannerUrl: ad.image_url,
          details: [
            { label: 'Ad Title', value: String(ad.title || '') },
            { label: 'Sponsor', value: String(ad.sponsor_name || '—') },
            { label: 'UTR / Ref', value: String(ad.payment_utr || record.utr) },
          ],
        })
      );
    }
    if (String(ad.payment_utr || '').toLowerCase() !== record.utr.toLowerCase()) {
      return res.status(409).send(
        renderApprovalHtmlPage({
          title: 'UTR Changed',
          heading: 'Outdated approval link',
          badge: 'Mismatch',
          badgeTone: 'warn',
          message: 'A newer UTR was submitted for this ad. Please use the latest approval email.',
        })
      );
    }

    const isApprove = record.action === 'approve';
    return res.status(200).send(
      renderApprovalHtmlPage({
        title: isApprove ? 'Confirm Approval' : 'Confirm Rejection',
        heading: isApprove ? 'Approve ad payment & go live?' : 'Reject this payment UTR?',
        badge: isApprove ? 'Approve Request' : 'Reject Request',
        badgeTone: isApprove ? 'ok' : 'err',
        message: isApprove
          ? 'Verify in your bank/UPI app that this exact amount and UTR arrived before clicking confirm.'
          : 'Rejecting keeps this ad blocked and asks the admin to resubmit a valid UTR.',
        bannerUrl: ad.image_url,
        details: [
          { label: 'Ad Title', value: String(ad.title || '') },
          { label: 'Sponsor', value: String(ad.sponsor_name || '—') },
          { label: 'Amount', value: `₹${record.amountInr}` },
          { label: 'Platform Share', value: `₹${record.gShare}` },
          { label: 'UTR / Ref', value: record.utr },
          ...(record.note ? [{ label: 'Admin Note', value: record.note }] : []),
          { label: 'Submitted At', value: new Date(record.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) },
        ],
        formToken: rawToken,
        formLabel: isApprove ? `Confirm Approve (₹${record.amountInr}) & Activate Ad` : 'Confirm Reject Payment',
        formTone: record.action,
      })
    );
  } catch {
    return res.status(500).send(
      renderApprovalHtmlPage({
        title: 'Server Error',
        heading: 'Could not load approval details',
        badge: 'Error',
        badgeTone: 'err',
        message: 'Please retry in a few seconds.',
      })
    );
  }
});

router.post('/dev-approval', async (req, res) => {
  const wantsJson = String(req.headers.accept || '').includes('application/json') && !String(req.headers.accept || '').includes('text/html');
  const sendOutcome = (status: number, ok: boolean, heading: string, badge: string, badgeTone: 'ok' | 'warn' | 'err' | 'neutral', message: string, details: { label: string; value: string }[] = [], bannerUrl?: string) => {
    if (wantsJson) return res.status(status).json({ ok, message });
    setApprovalPageHeaders(res);
    return res.status(status).send(
      renderApprovalHtmlPage({ title: heading, heading, badge, badgeTone, message, details, bannerUrl })
    );
  };

  const rawToken = String(req.body?.token || '').trim();
  if (!DEV_TOKEN_RE.test(rawToken)) {
    return sendOutcome(400, false, 'Invalid link', 'Invalid', 'err', 'Missing or invalid approval token.');
  }

  let lockKey = '';
  try {
    const client = getRedis();
    const tokenHash = hashToken(rawToken);
    const rawRecord = await client.get(`gc:ad:devtok:${tokenHash}`);
    if (!rawRecord) {
      return sendOutcome(410, false, 'Link expired or already used', 'Expired', 'neutral', 'This approval link can only be used once and is no longer valid.');
    }

    const record = JSON.parse(rawRecord) as DevApprovalTokenRecord;
    lockKey = `gc:ad:devlock:${record.groupKey}`;
    const locked = await client.set(lockKey, '1', 'EX', 15, 'NX');
    if (locked !== 'OK') {
      return sendOutcome(409, false, 'Already processing', 'Busy', 'warn', 'This decision is already being applied. Please wait a moment.');
    }

    const { data: ad, error: readErr } = await supabase
      .from('advertisements')
      .select('id, created_by, title, sponsor_name, image_url, amount_inr, payment_status, payment_utr')
      .eq('id', record.adId)
      .maybeSingle();
    if (readErr || !ad) {
      await client.del(`gc:ad:devtok:${tokenHash}`);
      if (record.peerHash) await client.del(`gc:ad:devtok:${record.peerHash}`);
      return sendOutcome(404, false, 'Ad not found', 'Missing', 'err', 'This advertisement no longer exists.');
    }

    if (ad.payment_status === 'paid') {
      await client.del(`gc:ad:devtok:${tokenHash}`);
      if (record.peerHash) await client.del(`gc:ad:devtok:${record.peerHash}`);
      return sendOutcome(200, true, 'Already approved', 'Paid', 'ok', 'This ad was already verified and activated earlier.', [
        { label: 'Ad Title', value: String(ad.title || '') },
        { label: 'UTR / Ref', value: String(ad.payment_utr || record.utr) },
      ], ad.image_url);
    }

    const expectedAmount = Number(ad.amount_inr) || record.amountInr;
    if (String(ad.payment_utr || '').toLowerCase() !== record.utr.toLowerCase() || expectedAmount !== record.amountInr) {
      await client.del(`gc:ad:devtok:${tokenHash}`);
      if (record.peerHash) await client.del(`gc:ad:devtok:${record.peerHash}`);
      return sendOutcome(409, false, 'Submission changed', 'Mismatch', 'warn', 'The UTR or fee changed after this email was sent. Please use the latest email.');
    }

    const isApprove = record.action === 'approve';
    const updates = isApprove
      ? {
          payment_status: 'paid',
          is_active: true,
          gullycast_share_inr: record.gShare,
          sponsor_share_inr: record.sShare,
          paid_at: new Date().toISOString(),
        }
      : {
          payment_status: 'rejected',
          is_active: false,
          paid_at: null,
        };

    const { data: updatedRows, error: updateErr } = await supabase
      .from('advertisements')
      .update(updates)
      .eq('id', record.adId)
      .neq('payment_status', 'paid')
      .select('id');
    if (updateErr) {
      return sendOutcome(500, false, 'Update failed', 'Error', 'err', 'Could not update ad payment status. Please retry.');
    }

    // Consume BOTH approve & reject tokens immediately (strict single-use)
    await client.del(`gc:ad:devtok:${tokenHash}`);
    if (record.peerHash) await client.del(`gc:ad:devtok:${record.peerHash}`);
    await client.del(`gc:ad:devgrp:${record.adId}`);
    if (isApprove) await clearCachedQr(record.adId);
    invalidateAdsCache();

    if (updatedRows && updatedRows.length > 0 && ad.created_by) {
      emitToAdmin(
        String(ad.created_by),
        isApprove ? 'ad:payment-verified' : 'ad:payment-rejected',
        { adId: record.adId, utr: record.utr, approvedBy: 'developer' }
      );
    }

    return sendOutcome(
      200,
      true,
      isApprove ? 'Payment approved — Ad is now LIVE' : 'Payment rejected',
      isApprove ? 'Approved' : 'Rejected',
      isApprove ? 'ok' : 'err',
      isApprove
        ? 'The ad has been marked PAID & turned ON automatically. The admin dashboard has been notified in real time.'
        : 'The ad payment was marked rejected and kept OFF. The admin can submit a corrected UTR.',
      [
        { label: 'Ad Title', value: String(ad.title || '') },
        { label: 'Sponsor', value: String(ad.sponsor_name || '—') },
        { label: 'Amount', value: `₹${record.amountInr}` },
        { label: 'UTR / Ref', value: record.utr },
      ],
      ad.image_url
    );
  } catch (e: any) {
    console.error('Developer approval error:', String(e?.message || e).replace(/[\r\n]/g, ''));
    return sendOutcome(500, false, 'Verification error', 'Error', 'err', 'Could not process approval right now. Please retry.');
  } finally {
    if (lockKey) {
      try { await getRedis().del(lockKey); } catch { /* ignore */ }
    }
  }
});

// Admin submits direct UPI UTR -> securely emails DEVELOPER_EMAIL with single-use approve/reject links
router.post('/:id/payment-submitted', authMiddleware, async (req, res) => {
  if (!adminOnly(req, res)) return;
  const adId = String(req.params.id || '').trim();
  if (!UUID_RE.test(adId)) return res.status(400).json({ error: 'Invalid ad ID' });

  const utr = String(req.body?.payment_utr || req.body?.utr || '').trim();
  const note = String(req.body?.payment_note || req.body?.note || '').trim().slice(0, 200);
  if (!UTR_RE.test(utr)) {
    return res.status(400).json({ error: 'Enter a valid 8–40 character UPI UTR / transaction reference (letters, numbers, hyphen only).' });
  }

  const dev = getDeveloperApprovalConfig();
  if (!dev.configured) {
    return res.status(503).json({
      error: 'Developer approval email is not configured on the server (requires DEVELOPER_EMAIL, BREVO_API_KEY, and EMAIL_FROM).',
    });
  }

  const ownerId = String((req as any).user.id);
  const adminEmail = String((req as any).user.email || 'unknown-admin').trim();

  // Per-ad cooldown to prevent spamming the developer's inbox
  const cooldownKey = `gc:ad:utrcd:${adId}`;
  try {
    const allowed = await getRedis().set(cooldownKey, '1', 'EX', UTR_SUBMIT_COOLDOWN_SECONDS, 'NX');
    if (allowed !== 'OK') {
      return res.status(429).json({
        error: 'Please wait 60 seconds before re-submitting a UTR for this ad.',
      });
    }
  } catch { /* proceed if Redis down */ }

  try {
    const { data: existing, error: readErr } = await supabase
      .from('advertisements')
      .select('id, title, sponsor_name, image_url, amount_inr, payment_status')
      .eq('id', adId)
      .eq('created_by', ownerId)
      .maybeSingle();
    if (readErr || !existing) {
      try { await getRedis().del(cooldownKey); } catch {}
      return res.status(404).json({ error: 'Ad not found' });
    }
    if (existing.payment_status === 'paid') {
      try { await getRedis().del(cooldownKey); } catch {}
      return res.status(409).json({ error: 'This ad is already paid and verified' });
    }

    // Block reusing the same UTR across two different ads (parameterized exact case-insensitive check; no wildcards in UTR_RE)
    const { data: dupRows } = await supabase
      .from('advertisements')
      .select('id')
      .ilike('payment_utr', utr)
      .neq('id', adId)
      .in('payment_status', ['pending', 'paid'])
      .limit(1);
    if (dupRows && dupRows.length > 0) {
      try { await getRedis().del(cooldownKey); } catch {}
      return res.status(409).json({
        error: 'This UTR / transaction reference has already been submitted for another ad.',
      });
    }

    const settings = await getAdSettings();
    const amountInr = Math.max(1, Number(existing.amount_inr) || settings.ad_price_inr);
    const gShare = Math.round(amountInr * settings.gullycast_cut_percent / 100);
    const sShare = Math.max(0, amountInr - gShare);

    const apiBase = resolveApiBaseUrl(req);
    if (!apiBase) {
      try { await getRedis().del(cooldownKey); } catch {}
      return res.status(500).json({ error: 'Server API_URL is not configured for approval links.' });
    }

    // Invalidate any previously issued approval links for this ad
    await revokeDevApprovalGroup(adId);

    // Mint two independent 256-bit single-use tokens (only SHA-256 hashes stored in Redis)
    const approveRaw = crypto.randomBytes(32).toString('base64url');
    const rejectRaw = crypto.randomBytes(32).toString('base64url');
    const approveHash = hashToken(approveRaw);
    const rejectHash = hashToken(rejectRaw);
    const groupKey = crypto.randomBytes(12).toString('hex');
    const createdAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + DEV_APPROVAL_TTL_SECONDS * 1000).toISOString();

    const baseRecord = { adId, ownerId, utr, note, amountInr, gShare, sShare, groupKey, createdAt, expiresAt };
    const client = getRedis();
    await client.set(
      `gc:ad:devtok:${approveHash}`,
      JSON.stringify({ ...baseRecord, action: 'approve', peerHash: rejectHash } satisfies DevApprovalTokenRecord),
      'EX',
      DEV_APPROVAL_TTL_SECONDS
    );
    await client.set(
      `gc:ad:devtok:${rejectHash}`,
      JSON.stringify({ ...baseRecord, action: 'reject', peerHash: approveHash } satisfies DevApprovalTokenRecord),
      'EX',
      DEV_APPROVAL_TTL_SECONDS
    );
    await client.set(
      `gc:ad:devgrp:${adId}`,
      JSON.stringify({ approveHash, rejectHash }),
      'EX',
      DEV_APPROVAL_TTL_SECONDS
    );

    const { data: updated, error: updateErr } = await supabase
      .from('advertisements')
      .update({ payment_status: 'pending', payment_utr: utr, payment_note: note })
      .eq('id', adId)
      .eq('created_by', ownerId)
      .neq('payment_status', 'paid')
      .select()
      .single();
    if (updateErr) {
      await revokeDevApprovalGroup(adId);
      try { await client.del(cooldownKey); } catch {}
      return res.status(400).json({ error: updateErr.message });
    }

    const approveUrl = `${apiBase}/api/advertisements/dev-approval?token=${encodeURIComponent(approveRaw)}`;
    const rejectUrl = `${apiBase}/api/advertisements/dev-approval?token=${encodeURIComponent(rejectRaw)}`;
    const safeImg = isSafeHttpsUrl(existing.image_url) ? escapeHtml(existing.image_url) : '';
    const html = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#151b34;color:#f1f5f9;border-radius:16px">
        <div style="font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#f3c53a">Gullycast · Developer Ad Approval</div>
        <h2 style="margin:8px 0 6px;font-size:20px;color:#ffffff">New UPI Payment Submitted (₹${amountInr})</h2>
        <p style="margin:0 0 16px;font-size:13px;color:#cbd5e1">Check your UPI/bank statement for this exact UTR and amount before approving.</p>
        ${safeImg ? `<img src="${safeImg}" alt="Ad banner" style="width:100%;max-height:200px;object-fit:cover;border-radius:12px;margin-bottom:16px;border:1px solid #334155" />` : ''}
        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px">
          <tr><td style="padding:7px 0;color:#94a3b8;border-bottom:1px solid #232c52">Ad Title</td><td style="padding:7px 0;color:#fff;font-weight:600;text-align:right;border-bottom:1px solid #232c52">${escapeHtml(existing.title)}</td></tr>
          <tr><td style="padding:7px 0;color:#94a3b8;border-bottom:1px solid #232c52">Sponsor</td><td style="padding:7px 0;color:#fff;font-weight:600;text-align:right;border-bottom:1px solid #232c52">${escapeHtml(existing.sponsor_name || '—')}</td></tr>
          <tr><td style="padding:7px 0;color:#94a3b8;border-bottom:1px solid #232c52">Admin Email</td><td style="padding:7px 0;color:#fff;font-weight:600;text-align:right;border-bottom:1px solid #232c52">${escapeHtml(adminEmail)}</td></tr>
          <tr><td style="padding:7px 0;color:#94a3b8;border-bottom:1px solid #232c52">Amount</td><td style="padding:7px 0;color:#f3c53a;font-weight:700;text-align:right;border-bottom:1px solid #232c52">₹${amountInr} (Share ₹${gShare})</td></tr>
          <tr><td style="padding:7px 0;color:#94a3b8;border-bottom:1px solid #232c52">UTR / Reference</td><td style="padding:7px 0;color:#22c55e;font-weight:700;font-family:monospace;text-align:right;border-bottom:1px solid #232c52">${escapeHtml(utr)}</td></tr>
          ${note ? `<tr><td style="padding:7px 0;color:#94a3b8">Admin Note</td><td style="padding:7px 0;color:#e2e8f0;text-align:right">${escapeHtml(note)}</td></tr>` : ''}
        </table>
        <div style="display:flex;gap:10px">
          <a href="${approveUrl}" style="display:inline-block;padding:12px 18px;border-radius:10px;background:#22c55e;color:#041a0d;font-weight:700;font-size:13px;text-decoration:none;margin-right:10px">Review &amp; Approve</a>
          <a href="${rejectUrl}" style="display:inline-block;padding:12px 18px;border-radius:10px;background:#ef4444;color:#ffffff;font-weight:700;font-size:13px;text-decoration:none">Review &amp; Reject</a>
        </div>
        <p style="margin:16px 0 0;font-size:11px;color:#94a3b8">Each link is single-use, expires in 72 hours, and asks for final confirmation before changing anything. Never forward this email.</p>
      </div>
    `;

    const mailResult = await sendEmail({
      to: dev.email,
      subject: `[Gullycast Approval] ₹${amountInr} UPI UTR ${utr} — ${String(existing.title || 'Ad').slice(0, 50)}`,
      html,
      text: `Gullycast Ad Payment Approval\nTitle: ${existing.title}\nSponsor: ${existing.sponsor_name || '-'}\nAdmin: ${adminEmail}\nAmount: INR ${amountInr}\nUTR: ${utr}\nNote: ${note || '-'}\n\nReview & Approve: ${approveUrl}\nReview & Reject: ${rejectUrl}\n\nSingle-use links expire in 72h. Never forward.`,
    });

    if (!mailResult.ok) {
      await revokeDevApprovalGroup(adId);
      try { await client.del(cooldownKey); } catch {}
      console.error('Developer approval email failed:', String(mailResult.error || 'unknown').replace(/[\r\n]/g, ''));
      return res.status(502).json({
        error: 'Could not send approval email to developer. Please verify BREVO_API_KEY and EMAIL_FROM on the server.',
      });
    }

    return res.json({
      ...normalizeAd(updated),
      email_sent: true,
      message: 'Submitted! Waiting for developer email approval.',
    });
  } catch (e: any) {
    try { await getRedis().del(cooldownKey); } catch {}
    console.error('payment-submitted error:', String(e?.message || e).replace(/[\r\n]/g, ''));
    return res.status(500).json({ error: 'Could not submit payment for approval.' });
  }
});

// Admins CANNOT self-approve ads; only the platform developer email (or signed email link) can verify.
router.post('/:id/verify-payment', authMiddleware, async (req, res) => {
  if (!adminOnly(req, res)) return;
  if (!isDeveloperUser(req)) {
    return res.status(403).json({
      error: 'Only the platform developer can approve or reject ad payments via the secure approval email.',
    });
  }
  const adId = String(req.params.id || '').trim();
  if (!UUID_RE.test(adId)) return res.status(400).json({ error: 'Invalid ad ID' });
  const action = String(req.body?.action || 'approve');
  if (!['approve', 'reject'].includes(action)) return res.status(400).json({ error: 'Invalid action' });
  const { data: existing, error: readErr } = await supabase
    .from('advertisements')
    .select('id, created_by, amount_inr, payment_status')
    .eq('id', adId)
    .single();
  if (readErr || !existing) return res.status(404).json({ error: 'Ad not found' });
  if (existing.payment_status === 'paid' && action === 'reject') {
    return res.status(409).json({ error: 'Cannot reject an already paid ad' });
  }
  const settings = await getAdSettings();
  const amount = Number(existing.amount_inr) || settings.ad_price_inr;
  const gShare = Math.round(amount * settings.gullycast_cut_percent / 100);
  const updates: any = {
    payment_status: action === 'approve' ? 'paid' : 'rejected',
    is_active: action === 'approve',
    gullycast_share_inr: gShare,
    sponsor_share_inr: Math.max(0, amount - gShare),
    paid_at: action === 'approve' ? new Date().toISOString() : null,
    verified_by: (req as any).user.id,
  };
  const { data, error } = await supabase
    .from('advertisements')
    .update(updates)
    .eq('id', adId)
    .select().single();
  if (error) return res.status(400).json({ error: error.message });
  await revokeDevApprovalGroup(adId);
  if (action === 'approve') await clearCachedQr(adId);
  invalidateAdsCache();
  if (existing.created_by) {
    emitToAdmin(String(existing.created_by), action === 'approve' ? 'ad:payment-verified' : 'ad:payment-rejected', { adId });
  }
  res.json(normalizeAd(data));
});

router.patch('/:id', authMiddleware, async (req, res) => {
  if (!adminOnly(req, res)) return;
  const adId = String(req.params.id || '').trim();
  if (!UUID_RE.test(adId)) return res.status(400).json({ error: 'Invalid ad ID' });
  const { title, link_url, is_active, display_order, sponsor_name, match_id, tournament_id, temp_public_id } = req.body;
  let oldPublicId: string | null = null;
  if (is_active === true || temp_public_id) {
    const { data: existing, error: readErr } = await supabase
      .from('advertisements')
      .select('payment_status, cloudinary_public_id')
      .eq('id', adId)
      .eq('created_by', (req as any).user.id)
      .maybeSingle();
    if (readErr || !existing) return res.status(404).json({ error: 'Ad not found' });
    if (is_active === true && existing.payment_status !== 'paid') {
      return res.status(400).json({ error: 'Payment approval required before activating ad' });
    }
    oldPublicId = existing.cloudinary_public_id || null;
  }
  const updates: Record<string, unknown> = {};
  let promotedPublicId: string | null = null;
  if (temp_public_id) {
    if (!isTempImagePublicId(String(temp_public_id).trim(), 'advertisements')) {
      return res.status(400).json({ error: 'Invalid temporary image reference' });
    }
    try {
      const moved = await promoteTempImage(String(temp_public_id).trim(), 'advertisements');
      updates.image_url = moved.url;
      updates.cloudinary_public_id = moved.public_id;
      promotedPublicId = moved.public_id;
    } catch (e: any) {
      return res.status(500).json({ error: e?.message || 'Failed to finalize banner image' });
    }
  }
  if (title !== undefined) updates.title = String(title).slice(0, 120);
  if (link_url !== undefined) {
    const safeLink = sanitizeAdLinkUrl(link_url);
    if (!safeLink.ok) {
      if (promotedPublicId) void moveImageToTemp(promotedPublicId, 'advertisements');
      return res.status(400).json({ error: safeLink.error });
    }
    updates.link_url = safeLink.value;
  }
  if (is_active !== undefined) updates.is_active = !!is_active;
  if (display_order !== undefined) updates.display_order = Number(display_order) || 0;
  if (sponsor_name !== undefined) updates.sponsor_name = String(sponsor_name).slice(0, 120);
  if (match_id !== undefined) updates.match_id = match_id || null;
  if (tournament_id !== undefined) updates.tournament_id = tournament_id || null;
  if (!Object.keys(updates).length) return res.status(400).json({ error: 'Nothing to update' });
  const { data, error } = await supabase.from('advertisements').update(updates).eq('id', adId).eq('created_by', (req as any).user.id).select().single();
  if (error) {
    if (promotedPublicId) void moveImageToTemp(promotedPublicId, 'advertisements');
    return res.status(400).json({ error: error.message });
  }
  // Move replaced banner image to temp/ for 24h safety window before cleanup
  if (promotedPublicId && oldPublicId && oldPublicId !== promotedPublicId) {
    void moveImageToTemp(oldPublicId, 'advertisements');
  }
  invalidateAdsCache();
  res.json(normalizeAd(data));
});

router.delete('/:id', authMiddleware, async (req, res) => {
  if (!adminOnly(req, res)) return;
  const adId = String(req.params.id || '').trim();
  if (!UUID_RE.test(adId)) return res.status(400).json({ error: 'Invalid ad ID' });
  const { data } = await supabase.from('advertisements').select('cloudinary_public_id').eq('id', adId).eq('created_by', (req as any).user.id).single();
  const { error } = await supabase.from('advertisements').delete().eq('id', adId).eq('created_by', (req as any).user.id);
  if (error) return res.status(400).json({ error: error.message });
  // Move deleted ad banner to temp/ so 24h cron permanently removes it after grace period
  if (data?.cloudinary_public_id) {
    void moveImageToTemp(data.cloudinary_public_id, 'advertisements');
  }
  await clearCachedQr(adId);
  invalidateAdsCache();
  res.json({ success: true });
});

export default router;
