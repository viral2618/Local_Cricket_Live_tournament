import { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { v2 as cloudinary } from 'cloudinary';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

async function uploadQr(buffer: Buffer) {
  const webpBuffer = await sharp(buffer).resize({ width: 900, withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
  return new Promise<{ url: string }>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: 'cricket-live/settings', resource_type: 'image', format: 'webp', public_id: 'gullycast-upi-qr' },
      (err, result) => (err || !result ? reject(err) : resolve({ url: result.secure_url })),
    );
    stream.end(webpBuffer);
  });
}

let memorySplashTheme: 'dusk' | 'daylight' = 'dusk';

function normalizeSplashTheme(val: unknown): 'dusk' | 'daylight' | null {
  if (val === 'dusk' || val === 'daylight') return val;
  return null;
}

// GET /api/admin/settings/public — safe public read for PWA splash theme (no private fields)
router.get('/public', async (_req, res) => {
  try {
    const { data, error } = await supabase.from('settings').select('brand, splash_theme').eq('id', 'app').maybeSingle();
    if (!error && data) {
      const theme = normalizeSplashTheme((data as any).splash_theme) || memorySplashTheme;
      memorySplashTheme = theme;
      return res.json({ brand: (data as any).brand || 'Gullycast', splash_theme: theme });
    }
  } catch { /* fall back to memory if column not migrated yet */ }
  res.json({ brand: 'Gullycast', splash_theme: memorySplashTheme });
});

// GET /api/admin/settings
router.get('/', authMiddleware, adminOnly, async (_req, res) => {
  const { data, error } = await supabase.from('settings').select('*').eq('id', 'app').maybeSingle();
  if (error) return res.status(500).json({ error: error.message });
  const row = data || {
    id: 'app', brand: 'Gullycast', default_format: 'T20',
    upi_id: '', upi_qr_url: '', upi_payee_name: 'Gullycast',
    ad_price_inr: 199, gullycast_cut_percent: 50,
  };
  const resolvedTheme = normalizeSplashTheme((row as any).splash_theme) || memorySplashTheme;
  res.json({ ...row, splash_theme: resolvedTheme });
});

// PATCH /api/admin/settings — payment fields (UPI ID, QR, pricing) are developer-only
router.patch('/', authMiddleware, adminOnly, async (req, res) => {
  const forbiddenPaymentFields = ['upi_id', 'upi_payee_name', 'upi_qr_url', 'ad_price_inr', 'gullycast_cut_percent'];
  if (forbiddenPaymentFields.some((f) => req.body && Object.prototype.hasOwnProperty.call(req.body, f))) {
    return res.status(403).json({
      error: 'UPI ID, scanner image, and ad pricing can only be changed by the developer from the private console.',
    });
  }

  const updates: any = { id: 'app', updated_at: new Date().toISOString() };
  if (typeof req.body.brand === 'string') updates.brand = req.body.brand.trim().slice(0, 100);
  if (typeof req.body.default_format === 'string') updates.default_format = req.body.default_format.trim().slice(0, 40);

  const incomingSplash = normalizeSplashTheme(req.body.splash_theme);
  if (incomingSplash) {
    updates.splash_theme = incomingSplash;
    memorySplashTheme = incomingSplash;
  }

  let { data, error } = await supabase.from('settings').upsert(updates).select().single();
  if (error && incomingSplash && /splash_theme/i.test(error.message || '')) {
    const { splash_theme: _ignored, ...safeUpdates } = updates;
    const retry = await supabase.from('settings').upsert(safeUpdates).select().single();
    data = retry.data;
    error = retry.error;
  }
  if (error) return res.status(400).json({ error: error.message });
  res.json({ ...data, splash_theme: incomingSplash || normalizeSplashTheme((data as any)?.splash_theme) || memorySplashTheme });
});

// POST /api/admin/settings/upi-qr — locked to Developer Console only
router.post('/upi-qr', authMiddleware, adminOnly, async (_req, res) => {
  return res.status(403).json({
    error: 'Payment QR scanner image can only be uploaded by the developer from the private console.',
  });
});

export default router;
