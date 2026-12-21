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

// PATCH /api/admin/settings
router.patch('/', authMiddleware, adminOnly, async (req, res) => {
  const updates: any = { id: 'app', updated_at: new Date().toISOString() };
  if (typeof req.body.brand === 'string') updates.brand = req.body.brand.trim().slice(0, 100);
  if (typeof req.body.default_format === 'string') updates.default_format = req.body.default_format.trim().slice(0, 40);
  if (typeof req.body.upi_id === 'string') updates.upi_id = req.body.upi_id.trim().slice(0, 120);
  if (typeof req.body.upi_payee_name === 'string') updates.upi_payee_name = req.body.upi_payee_name.trim().slice(0, 80) || 'Gullycast';
  if (req.body.ad_price_inr !== undefined) updates.ad_price_inr = Math.max(49, Math.min(9999, Math.round(Number(req.body.ad_price_inr) || 199)));
  if (req.body.gullycast_cut_percent !== undefined) updates.gullycast_cut_percent = Math.max(0, Math.min(100, Math.round(Number(req.body.gullycast_cut_percent) || 50)));

  const incomingSplash = normalizeSplashTheme(req.body.splash_theme);
  if (incomingSplash) {
    updates.splash_theme = incomingSplash;
    memorySplashTheme = incomingSplash;
  }

  let { data, error } = await supabase.from('settings').upsert(updates).select().single();
  // If the Supabase table does not have the splash_theme column yet, retry without it
  // and keep memorySplashTheme synced so the toggle still works immediately.
  if (error && incomingSplash && /splash_theme/i.test(error.message || '')) {
    const { splash_theme: _ignored, ...safeUpdates } = updates;
    const retry = await supabase.from('settings').upsert(safeUpdates).select().single();
    data = retry.data;
    error = retry.error;
  }
  if (error) return res.status(400).json({ error: error.message });
  res.json({ ...data, splash_theme: incomingSplash || normalizeSplashTheme((data as any)?.splash_theme) || memorySplashTheme });
});

// POST /api/admin/settings/upi-qr
router.post('/upi-qr', authMiddleware, adminOnly, upload.single('qr'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'QR image required' });
  try {
    const uploaded = await uploadQr(req.file.buffer);
    const { data, error } = await supabase.from('settings').upsert({
      id: 'app', upi_qr_url: uploaded.url, updated_at: new Date().toISOString(),
    }).select().single();
    if (error) return res.status(400).json({ error: error.message });
    res.json(data);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
