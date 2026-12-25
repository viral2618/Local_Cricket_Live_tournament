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
  const { name, address, city, phone, price_per_hour, opening_time, closing_time, amenities, lat, lng, image_url } = req.body;
  const latNum = typeof lat === 'number' ? lat : Number(lat);
  const lngNum = typeof lng === 'number' ? lng : Number(lng);
  if (
    !name ||
    !address ||
    lat === undefined || lat === null || lat === '' ||
    lng === undefined || lng === null || lng === '' ||
    !Number.isFinite(latNum) || latNum < -90 || latNum > 90 ||
    !Number.isFinite(lngNum) || lngNum < -180 || lngNum > 180
  ) {
    return res.status(400).json({ error: 'name, address, valid lat (-90..90), valid lng (-180..180) required' });
  }
  const { data, error } = await supabase.from('turfs').insert({
    name, address, city, phone, price_per_hour, opening_time, closing_time,
    amenities: amenities || [], lat: latNum, lng: lngNum, image_url,
  }).select().single();
  if (error) return res.status(400).json({ error: error.message });
  invalidateTurfsCache();
  res.status(201).json(data);
});

// DELETE /api/turfs/:id — admin only
router.delete('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { error } = await supabase.from('turfs').delete().eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  invalidateTurfsCache();
  res.json({ success: true });
});

export default router;
