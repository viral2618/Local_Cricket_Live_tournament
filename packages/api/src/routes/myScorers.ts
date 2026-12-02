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

// GET /api/scorers/me — the logged-in user's active assignments
router.get('/me', authMiddleware, async (req: any, res) => {
  const email = String(req.user?.email || '').toLowerCase();
  if (!email) return res.status(401).json({ error: 'No email in session' });

  // Escape LIKE wildcards so an odd address can't match every row.
  const pattern = email.replace(/[%_\\]/g, (c) => `\\${c}`);
  const { data, error } = await supabase
    .from('scorers')
    .select('id, name, email, role, match_id, is_active, created_at')
    .ilike('email', pattern)
    .eq('is_active', true)
    .order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });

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

  res.json(rows.map((s) => {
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
  }));
});

export default router;
