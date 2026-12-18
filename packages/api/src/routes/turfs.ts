import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { isUuid } from '../utils/validation';

const router = Router();
let turfsCache: { data: any[]; ts: number } | null = null;
let inflightTurfsFetch: Promise<any[]> | null = null;
const TURFS_CACHE_TTL_MS = 60_000;

export function invalidateTurfsCache() {
  turfsCache = null;
}

// GET /api/turfs — public (cached 60s, single-flight coalesced)
router.get('/', async (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
  if (turfsCache && Date.now() - turfsCache.ts < TURFS_CACHE_TTL_MS) {
    return res.json(turfsCache.data);
  }
  try {
    if (!inflightTurfsFetch) {
      inflightTurfsFetch = (async () => {
        const result = await supabase
          .from('turfs')
          .select('*')
          .eq('is_active', true)
          .order('name');
        if ((result as any)._networkFallback) {
          throw Object.assign(new Error('Database temporarily unavailable'), { statusCode: 503 });
        }
        const { data, error } = result;
        if (error) throw Object.assign(new Error(error.message), { statusCode: 500 });
        const rows = data || [];
        turfsCache = { data: rows, ts: Date.now() };
        return rows;
      })().finally(() => {
        inflightTurfsFetch = null;
      });
    }
    res.json(await inflightTurfsFetch);
  } catch (err: any) {
    if (turfsCache) return res.json(turfsCache.data);
    const status = err?.statusCode || 500;
    res.status(status).json({ error: status === 503 ? 'Database temporarily unavailable' : 'Failed to load turfs' });
  }
});

// POST /api/turfs — admin only (lat/lng are optional so organizers aren't blocked)
router.post('/', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { name, address, city, phone, price_per_hour, opening_time, closing_time, amenities, lat, lng, image_url } = req.body;
  if (!name || !String(name).trim() || !address || !String(address).trim()) {
    return res.status(400).json({ error: 'Turf name and address are required' });
  }
  const parsedLat = lat !== undefined && lat !== null && lat !== '' && Number.isFinite(Number(lat)) ? Number(lat) : null;
  const parsedLng = lng !== undefined && lng !== null && lng !== '' && Number.isFinite(Number(lng)) ? Number(lng) : null;

  const safeImageUrl =
    typeof image_url === 'string' && /^https?:\/\//i.test(image_url.trim())
      ? image_url.trim().slice(0, 500)
      : null;

  const basePayload = {
    name: String(name).trim().slice(0, 120),
    address: String(address).trim().slice(0, 240),
    city: city ? String(city).trim().slice(0, 80) : null,
    phone: phone ? String(phone).trim().slice(0, 40) : null,
    price_per_hour: price_per_hour ? Number(price_per_hour) : null,
    opening_time: opening_time || null,
    closing_time: closing_time || null,
    amenities: Array.isArray(amenities) ? amenities : [],
    lat: parsedLat,
    lng: parsedLng,
    image_url: safeImageUrl,
  };

  let result = await supabase.from('turfs').insert(basePayload).select().single();
  // Graceful fallback if DB still has NOT NULL constraint on lat/lng
  if (result.error && /null value in column "(lat|lng)"/i.test(result.error.message || '')) {
    result = await supabase.from('turfs').insert({ ...basePayload, lat: parsedLat ?? 0, lng: parsedLng ?? 0 }).select().single();
  }
  if (result.error) return res.status(400).json({ error: result.error.message });
  invalidateTurfsCache();
  res.status(201).json(result.data);
});

// PATCH /api/turfs/:id — admin only
router.patch('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid turf ID' });
  const updates: Record<string, unknown> = {};
  for (const field of ['name', 'address', 'city', 'phone', 'opening_time', 'closing_time']) {
    if (req.body[field] !== undefined) updates[field] = String(req.body[field] ?? '').slice(0, 240);
  }
  if (req.body.image_url !== undefined) {
    updates.image_url =
      typeof req.body.image_url === 'string' && /^https?:\/\//i.test(req.body.image_url.trim())
        ? req.body.image_url.trim().slice(0, 500)
        : null;
  }
  if (req.body.price_per_hour !== undefined) updates.price_per_hour = req.body.price_per_hour ? Number(req.body.price_per_hour) : null;
  if (Array.isArray(req.body.amenities)) updates.amenities = req.body.amenities;
  if (req.body.lat !== undefined) updates.lat = req.body.lat === '' || req.body.lat === null ? null : Number(req.body.lat);
  if (req.body.lng !== undefined) updates.lng = req.body.lng === '' || req.body.lng === null ? null : Number(req.body.lng);
  if (!Object.keys(updates).length) return res.status(400).json({ error: 'Nothing to update' });
  const { data, error } = await supabase.from('turfs').update(updates).eq('id', req.params.id).select().maybeSingle();
  if (error) return res.status(400).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Turf not found' });
  invalidateTurfsCache();
  res.json(data);
});

// DELETE /api/turfs/:id — admin only
router.delete('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid turf ID' });
  const { error } = await supabase.from('turfs').delete().eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  invalidateTurfsCache();
  res.json({ success: true });
});

export default router;
