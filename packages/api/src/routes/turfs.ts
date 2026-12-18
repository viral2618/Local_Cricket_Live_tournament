import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';

const router = Router();
let turfsCache: { data: any[]; ts: number } | null = null;
const TURFS_CACHE_TTL_MS = 60_000;

export function invalidateTurfsCache() {
  turfsCache = null;
}

// GET /api/turfs — public (cached 60s)
router.get('/', async (_req, res) => {
  if (turfsCache && Date.now() - turfsCache.ts < TURFS_CACHE_TTL_MS) {
    return res.json(turfsCache.data);
  }
  const { data, error } = await supabase
    .from('turfs')
    .select('*')
    .eq('is_active', true)
    .order('name');
  if (error) return res.status(500).json({ error: error.message });
  const rows = data || [];
  turfsCache = { data: rows, ts: Date.now() };
  res.json(rows);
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
