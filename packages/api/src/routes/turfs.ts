import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { getOrSetCached, invalidateCache } from '../services/routeCache';

const router = Router();
const TURFS_CACHE_KEY = 'turfs:list';

export function invalidateTurfsCache() {
  invalidateCache(TURFS_CACHE_KEY);
}

// GET /api/turfs — public (L1 60s + Redis L2 5m)
router.get('/', async (_req, res) => {
  try {
    const { value, source } = await getOrSetCached(
      TURFS_CACHE_KEY,
      async () => {
        const { data, error } = await supabase
          .from('turfs')
          .select('*')
          .eq('is_active', true)
          .order('name');
        if (error) throw new Error(error.message);
        return data || [];
      },
      { l1TtlSec: 60, l2TtlSec: 300 }
    );
    res.setHeader('X-Cache', source);
    res.json(value);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load turfs' });
  }
});

// POST /api/turfs — admin only
router.post('/', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { name, address, city, phone, price_per_hour, opening_time, closing_time, amenities, lat, lng, image_url } = req.body || {};
  const safeName = typeof name === 'string' ? name.trim().slice(0, 120) : '';
  const safeAddress = typeof address === 'string' ? address.trim().slice(0, 300) : '';
  const latNum = typeof lat === 'number' ? lat : Number(lat);
  const lngNum = typeof lng === 'number' ? lng : Number(lng);
  if (
    !safeName ||
    !safeAddress ||
    lat === undefined || lat === null || lat === '' ||
    lng === undefined || lng === null || lng === '' ||
    !Number.isFinite(latNum) || latNum < -90 || latNum > 90 ||
    !Number.isFinite(lngNum) || lngNum < -180 || lngNum > 180
  ) {
    return res.status(400).json({ error: 'name, address, valid lat (-90..90), valid lng (-180..180) required' });
  }

  let safePrice: number | null = null;
  if (price_per_hour !== undefined && price_per_hour !== null && price_per_hour !== '') {
    const parsedPrice = Number(price_per_hour);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0 || parsedPrice > 1000000) {
      return res.status(400).json({ error: 'price_per_hour must be a valid non-negative number' });
    }
    safePrice = parsedPrice;
  }

  let safeImageUrl: string | null = null;
  if (typeof image_url === 'string' && image_url.trim()) {
    const trimmedUrl = image_url.trim().slice(0, 500);
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      return res.status(400).json({ error: 'image_url must start with http:// or https://' });
    }
    safeImageUrl = trimmedUrl;
  }

  const safeAmenities = Array.isArray(amenities)
    ? amenities
        .filter((a: any) => typeof a === 'string' && a.trim())
        .map((a: string) => a.trim().slice(0, 60))
        .slice(0, 30)
    : [];

  const { data, error } = await supabase.from('turfs').insert({
    name: safeName,
    address: safeAddress,
    city: typeof city === 'string' && city.trim() ? city.trim().slice(0, 100) : null,
    phone: typeof phone === 'string' && phone.trim() ? phone.trim().slice(0, 30) : null,
    price_per_hour: safePrice,
    opening_time: typeof opening_time === 'string' && opening_time.trim() ? opening_time.trim().slice(0, 40) : null,
    closing_time: typeof closing_time === 'string' && closing_time.trim() ? closing_time.trim().slice(0, 40) : null,
    amenities: safeAmenities,
    lat: latNum,
    lng: lngNum,
    image_url: safeImageUrl,
  }).select().single();
  if (error) return res.status(400).json({ error: error.message });
  invalidateTurfsCache();
  res.status(201).json(data);
});

// DELETE /api/turfs/:id — admin only
router.delete('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { data: existing, error: fetchErr } = await supabase
    .from('turfs')
    .select('id')
    .eq('id', req.params.id)
    .maybeSingle();
  if (fetchErr) return res.status(400).json({ error: fetchErr.message });
  if (!existing) return res.status(404).json({ error: 'Turf not found' });
  const { error } = await supabase.from('turfs').delete().eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  invalidateTurfsCache();
  res.json({ success: true });
});

export default router;
