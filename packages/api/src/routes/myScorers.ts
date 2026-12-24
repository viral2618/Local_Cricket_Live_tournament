import { Router } from 'express';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';

const router = Router();

interface ScorerRow {
  id: string;
  name: string;
  email: string;
  role: 'scorer' | 'camera';
  match_id: string | null;
  is_active: boolean;
}

interface MatchRow {
  id: string;
  title: string;
  venue: string | null;
  match_date: string | null;
  status: string | null;
}

const SCORERS_ME_CACHE_TTL_MS = 60_000;
const SCORERS_ME_CACHE_MAX = 500;
const scorersMeCache = new Map<string, { data: any[]; expiresAt: number }>();
const scorersMeInFlight = new Map<string, Promise<any[]>>();

export function invalidateScorersMeCache(email?: string) {
  if (email) {
    scorersMeCache.delete(email.trim().toLowerCase());
    return;
  }
  scorersMeCache.clear();
}

async function fetchScorersForEmail(email: string): Promise<any[]> {
  // Escape LIKE wildcards so an odd address can't match every row.
  const pattern = email.replace(/[%_\\]/g, (c) => `\\${c}`);
  const { data, error } = await supabase
    .from('scorers')
    .select('id, name, email, role, match_id, is_active, created_at')
    .ilike('email', pattern)
    .eq('is_active', true)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);

  const rows = (data || []) as ScorerRow[];
  const matchIds = Array.from(new Set(rows.map((s) => s.match_id).filter(Boolean))) as string[];
  const matchById: Record<string, MatchRow> = {};
  if (matchIds.length) {
    const { data: matches } = await supabase
      .from('matches')
      .select('id, title, venue, match_date, status')
      .in('id', matchIds);
    for (const m of matches || []) matchById[m.id] = m as MatchRow;
  }

  return rows.map((s) => {
    const m = s.match_id ? matchById[s.match_id] : null;
    return {
      id: s.id,
      name: s.name,
      email: s.email,
      role: s.role,
      match_id: s.match_id,
      match_title: m?.title || null,
      match_venue: m?.venue || null,
      match_date: m?.match_date || null,
      match_status: m?.status || null,
    };
  });
}

// GET /api/scorers/me — the logged-in user's active assignments (60s cached + deduped)
router.get('/me', authMiddleware, async (req: any, res) => {
  const email = String(req.user?.email || '').trim().toLowerCase();
  if (!email) return res.status(401).json({ error: 'No email in session' });

  const now = Date.now();
  const hit = scorersMeCache.get(email);
  if (hit && hit.expiresAt > now) {
    return res.json(hit.data);
  }

  try {
    let pending = scorersMeInFlight.get(email);
    if (!pending) {
      pending = fetchScorersForEmail(email)
        .then((result) => {
          if (scorersMeCache.size >= SCORERS_ME_CACHE_MAX) {
            const oldest = scorersMeCache.keys().next().value;
            if (oldest) scorersMeCache.delete(oldest);
          }
          scorersMeCache.set(email, { data: result, expiresAt: Date.now() + SCORERS_ME_CACHE_TTL_MS });
          return result;
        })
        .finally(() => {
          scorersMeInFlight.delete(email);
        });
      scorersMeInFlight.set(email, pending);
    }
    const rows = await pending;
    return res.json(rows);
  } catch (err: any) {
    if (hit) return res.json(hit.data);
    return res.status(500).json({ error: err?.message || 'Failed to load scorer assignments' });
  }
});

export default router;
