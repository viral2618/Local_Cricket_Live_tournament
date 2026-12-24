import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';

const router = Router();
let turfsCache: { data: any[]; ts: number } | null = null;
let turfsInFlight: Promise<any[]> | null = null;
const TURFS_CACHE_TTL_MS = 60_000;
const TURFS_STALE_MAX_MS = 5 * 60_000;

export function invalidateTurfsCache() {
  turfsCache = null;
}

async function fetchActiveTurfs(): Promise<any[]> {
  if (!turfsInFlight) {
    turfsInFlight = (async () => {
      const { data, error } = await supabase
        .from('turfs')
        .select('*')
        .eq('is_active', true)
        .order('name');
      if (error) throw new Error(error.message);
      const rows = data || [];
      turfsCache = { data: rows, ts: Date.now() };
      return rows;
    })().finally(() => {
      turfsInFlight = null;
    });
  }
  return turfsInFlight;
}

// GET /api/turfs — public (60s fresh, 5m stale-while-revalidate)
router.get('/', async (_req, res) => {
  const now = Date.now();
  if (turfsCache) {
    const age = now - turfsCache.ts;
    if (age < TURFS_CACHE_TTL_MS) {
      return res.json(turfsCache.data);
    }
    if (age < TURFS_STALE_MAX_MS) {
      void fetchActiveTurfs().catch(() => {});
      return res.json(turfsCache.data);
    }
  }
  try {
    const rows = await fetchActiveTurfs();
    return res.json(rows);
  } catch (err: any) {
    if (turfsCache) return res.json(turfsCache.data);
    return res.status(500).json({ error: err?.message || 'Failed to load turfs' });
  }
});

// POST /api/turfs — admin only
router.post('/', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { name, address, city, phone, price_per_hour, opening_time, closing_time, amenities, lat, lng, image_url } = req.body;
  if (!name || !address || !lat || !lng) return res.status(400).json({ error: 'name, address, lat, lng required' });
  const { data, error } = await supabase.from('turfs').insert({
    name, address, city, phone, price_per_hour, opening_time, closing_time,
    amenities: amenities || [], lat, lng, image_url,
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
