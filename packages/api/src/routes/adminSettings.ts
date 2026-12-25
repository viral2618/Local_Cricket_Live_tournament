import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { logAdminAction } from '../services/auditLog';
import { getOrSetCached, invalidateCache } from '../services/routeCache';

const router = Router();
const PUBLIC_SETTINGS_CACHE_KEY = 'settings:public';

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

let memorySplashTheme: 'dusk' | 'daylight' = 'dusk';

export function invalidatePublicSettingsCache() {
  invalidateCache(PUBLIC_SETTINGS_CACHE_KEY);
}

function normalizeSplashTheme(val: unknown): 'dusk' | 'daylight' | null {
  if (val === 'dusk' || val === 'daylight') return val;
  return null;
}

// GET /api/admin/settings/public — safe public read for PWA splash theme (L1 60s + Redis L2 5m)
router.get('/public', async (_req, res) => {
  const { value, source } = await getOrSetCached(
    PUBLIC_SETTINGS_CACHE_KEY,
    async () => {
      try {
        const { data, error } = await supabase.from('settings').select('brand, splash_theme').eq('id', 'app').maybeSingle();
        if (!error && data) {
          const theme = normalizeSplashTheme((data as any).splash_theme) || memorySplashTheme;
          memorySplashTheme = theme;
          return { brand: (data as any).brand || 'Gullycast', splash_theme: theme };
        }
      } catch { /* fall back to memory if column not migrated yet */ }
      return { brand: 'Gullycast', splash_theme: memorySplashTheme };
    },
    { l1TtlSec: 60, l2TtlSec: 300 }
  );
  res.setHeader('X-Cache', source);
  res.json(value);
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
  invalidatePublicSettingsCache();
  logAdminAction({
    actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
    action: 'settings.update',
    target: 'settings:app',
    detail: Object.keys(updates).filter((k) => k !== 'id' && k !== 'updated_at').join(', '),
  });
  res.json({ ...data, splash_theme: incomingSplash || normalizeSplashTheme((data as any)?.splash_theme) || memorySplashTheme });
});

// POST /api/admin/settings/upi-qr — locked to Developer Console only
router.post('/upi-qr', authMiddleware, adminOnly, async (_req, res) => {
  return res.status(403).json({
    error: 'Payment QR scanner image can only be uploaded by the developer from the private console.',
  });
});

export default router;
