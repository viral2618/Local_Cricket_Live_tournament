import { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { v2 as cloudinary } from 'cloudinary';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { enqueueNotification } from '../notifications/queue';
import { getMatchViewerCount } from '../services/matchTelemetry';
import { isUuid } from '../utils/validation';

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

async function uploadLogoToCloudinary(buffer: Buffer, folder: string) {
  const webpBuffer = await sharp(buffer)
    .resize({ width: 200, height: 200, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 85 })
    .toBuffer();
  return new Promise<{ url: string; public_id: string }>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, resource_type: 'image', format: 'webp' },
      (err, result) => {
        if (err || !result) return reject(err);
        resolve({ url: result.secure_url, public_id: result.public_id });
      }
    );
    stream.end(webpBuffer);
  });
}

const router = Router();

let matchesListCache: { data: any[]; ts: number } | null = null;
let inflightMatchesFetch: Promise<any[]> | null = null;
const MATCHES_CACHE_TTL_MS = 4000;

export function invalidateMatchesCache() {
  matchesListCache = null;
}

function enrichMatchRow(m: any) {
  const teams = m.title?.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  return {
    ...m,
    team_home: teams?.[1]?.trim() || '',
    team_away: teams?.[2]?.trim() || '',
    home_squad: Array.isArray(m.home_squad) ? m.home_squad : [],
    away_squad: Array.isArray(m.away_squad) ? m.away_squad : [],
    viewers: getMatchViewerCount(m.id),
  };
}

async function canEditMatchSquad(matchId: string, user: any): Promise<boolean> {
  if (!user || !isUuid(matchId)) return false;
  if (user.role === 'admin') {
    const { data } = await supabase.from('matches').select('created_by').eq('id', matchId).maybeSingle();
    if (data && data.created_by === user.id) return true;
  }
  const email = String(user.email || '').trim().toLowerCase();
  if (!email) return false;
  const { data } = await supabase
    .from('scorers')
    .select('id')
    .eq('match_id', matchId)
    .eq('is_active', true)
    .ilike('email', email)
    .limit(1);
  return Array.isArray(data) && data.length > 0;
}

// GET /api/matches — public, single-flight coalesced to absorb massive viewer spikes
router.get('/', async (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=3, stale-while-revalidate=15');
  if (matchesListCache && Date.now() - matchesListCache.ts < MATCHES_CACHE_TTL_MS) {
    return res.json(matchesListCache.data.map((m) => ({ ...m, viewers: getMatchViewerCount(m.id) })));
  }

  try {
    if (!inflightMatchesFetch) {
      inflightMatchesFetch = (async () => {
        const result = await supabase
          .from('matches')
          .select('*')
          .order('match_date', { ascending: false });
        if ((result as any)._networkFallback) {
          throw Object.assign(new Error('Database temporarily unavailable'), { statusCode: 503 });
        }
        const { data, error } = result;
        if (error) {
          throw Object.assign(new Error(error.message), { statusCode: 500 });
        }
        const enriched = (data || []).map(enrichMatchRow);
        matchesListCache = { data: enriched, ts: Date.now() };
        return enriched;
      })().finally(() => {
        inflightMatchesFetch = null;
      });
    }
    const rows = await inflightMatchesFetch;
    res.json(rows.map((m) => ({ ...m, viewers: getMatchViewerCount(m.id) })));
  } catch (err: any) {
    if (matchesListCache) {
      return res.json(matchesListCache.data.map((m) => ({ ...m, viewers: getMatchViewerCount(m.id) })));
    }
    const status = err?.statusCode || 500;
    res.status(status).json({ error: status === 503 ? 'Database temporarily unavailable' : 'Failed to load matches' });
  }
});

// GET /api/matches/mine — admin only, returns only their own matches
router.get('/mine', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { data, error } = await supabase
    .from('matches')
    .select('*')
    .eq('created_by', (req as any).user.id)
    .order('match_date', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json((data || []).map(enrichMatchRow));
});

// GET /api/matches/:id
router.get('/:id', async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(404).json({ error: 'Match not found' });
  const result = await supabase
    .from('matches')
    .select('*')
    .eq('id', req.params.id)
    .maybeSingle();
  if ((result as any)._networkFallback) {
    return res.status(503).json({ error: 'Database temporarily unavailable' });
  }
  const { data, error } = result;
  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Match not found' });
  res.json(enrichMatchRow(data));
});

// PATCH /api/matches/:id/squad — admin owner OR assigned active scorer
router.patch('/:id/squad', authMiddleware, async (req, res) => {
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid match ID' });
  const user = (req as any).user;
  const allowed = await canEditMatchSquad(req.params.id, user);
  if (!allowed) return res.status(403).json({ error: 'Forbidden: only the match organiser or an assigned scorer can update squads' });
  const cleanList = (arr: unknown): string[] =>
    Array.isArray(arr)
      ? arr.map((s) => String(s || '').trim().slice(0, 60)).filter(Boolean).slice(0, 30)
      : [];
  const home_squad = cleanList(req.body?.home_squad);
  const away_squad = cleanList(req.body?.away_squad);
  const { error } = await supabase
    .from('matches')
    .update({ home_squad, away_squad })
    .eq('id', req.params.id);
  if (error) return res.status(400).json({ error: error.message });
  invalidateMatchesCache();
  res.json({ success: true, home_squad, away_squad });
});

// POST /api/matches/upload-team-logo — upload to temp, returns temp_public_id + temp_url
router.post('/upload-team-logo', authMiddleware, upload.single('logo'), async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  if (!req.file) return res.status(400).json({ error: 'Logo image required' });
  try {
    const result = await uploadLogoToCloudinary(req.file.buffer, 'cricket-live/team-logos/temp');
    res.json({ temp_public_id: result.public_id, temp_url: result.url });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/matches — admin only; supports immutable team squad/logo snapshot + tournament & rules
router.post('/', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const {
    title, venue, match_date, status,
    home_squad, away_squad, team_logo_home, team_logo_away,
    tournament_id, total_overs, match_type, max_wickets, last_man_bats,
  } = req.body;
  if (!title || !String(title).trim()) return res.status(400).json({ error: 'title required' });

  const cleanSquad = (arr: unknown) =>
    Array.isArray(arr) ? arr.map((s) => String(s || '').trim().slice(0, 60)).filter(Boolean).slice(0, 30) : [];

  const basePayload: Record<string, unknown> = {
    title: String(title).trim().slice(0, 140),
    venue: venue ? String(venue).trim().slice(0, 140) : null,
    match_date: match_date || null,
    status: ['upcoming', 'live', 'completed'].includes(status) ? status : 'upcoming',
    created_by: (req as any).user.id,
  };
  if (Array.isArray(home_squad)) basePayload.home_squad = cleanSquad(home_squad);
  if (Array.isArray(away_squad)) basePayload.away_squad = cleanSquad(away_squad);
  if (typeof team_logo_home === 'string' && team_logo_home.startsWith('http')) basePayload.team_logo_home = team_logo_home;
  if (typeof team_logo_away === 'string' && team_logo_away.startsWith('http')) basePayload.team_logo_away = team_logo_away;

  const extendedPayload: Record<string, unknown> = { ...basePayload };
  if (tournament_id) extendedPayload.tournament_id = tournament_id;
  if (total_overs !== undefined) extendedPayload.total_overs = Math.max(1, Math.min(99, Number(total_overs) || 20));
  if (match_type) extendedPayload.match_type = String(match_type).slice(0, 30);
  if (max_wickets !== undefined && max_wickets !== null) extendedPayload.max_wickets = Math.max(1, Math.min(15, Number(max_wickets) || 10));
  if (typeof last_man_bats === 'boolean') extendedPayload.last_man_bats = last_man_bats;

  // Try extended insert first; gracefully fall back if optional columns haven't been migrated yet
  let result = await supabase.from('matches').insert(extendedPayload).select().single();
  if (result.error && /column .* does not exist/i.test(result.error.message || '')) {
    result = await supabase.from('matches').insert(basePayload).select().single();
  }
  const { data, error } = result;
  if (error) return res.status(400).json({ error: error.message });

  invalidateMatchesCache();
  if ((basePayload.status as string) === 'live') {
    enqueueNotification({ type: 'match_started', matchId: data.id, matchTitle: data.title });
  }
  res.status(201).json(enrichMatchRow(data));
});

// PATCH /api/matches/:id — admin only, own matches only
router.patch('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid match ID' });
  const {
    status, title, venue, match_date, streaming_enabled,
    team_logo_home_temp, team_logo_away_temp,
    team_logo_home, team_logo_away,
    home_squad, away_squad, tournament_id, total_overs, match_type, max_wickets, last_man_bats,
  } = req.body;
  const updates: Record<string, unknown> = {};
  if (status !== undefined) updates.status = status;
  if (title !== undefined) updates.title = String(title).trim().slice(0, 140);
  if (venue !== undefined) updates.venue = venue ? String(venue).trim().slice(0, 140) : null;
  if (match_date !== undefined) updates.match_date = match_date || null;
  if (streaming_enabled !== undefined) updates.streaming_enabled = !!streaming_enabled;
  if (typeof team_logo_home === 'string' && team_logo_home.startsWith('http')) updates.team_logo_home = team_logo_home;
  if (typeof team_logo_away === 'string' && team_logo_away.startsWith('http')) updates.team_logo_away = team_logo_away;
  if (Array.isArray(home_squad)) updates.home_squad = home_squad.map((s: any) => String(s || '').trim()).filter(Boolean).slice(0, 30);
  if (Array.isArray(away_squad)) updates.away_squad = away_squad.map((s: any) => String(s || '').trim()).filter(Boolean).slice(0, 30);

  const optionalUpdates: Record<string, unknown> = {};
  if (tournament_id !== undefined) optionalUpdates.tournament_id = tournament_id || null;
  if (total_overs !== undefined) optionalUpdates.total_overs = Math.max(1, Math.min(99, Number(total_overs) || 20));
  if (match_type !== undefined) optionalUpdates.match_type = String(match_type).slice(0, 30);
  if (max_wickets !== undefined) optionalUpdates.max_wickets = max_wickets === null ? null : Math.max(1, Math.min(15, Number(max_wickets) || 10));
  if (typeof last_man_bats === 'boolean') optionalUpdates.last_man_bats = last_man_bats;

  // Migrate temp logos to main folder
  if (team_logo_home_temp) {
    try {
      const fileName = team_logo_home_temp.split('/').pop();
      const moved = await cloudinary.uploader.rename(team_logo_home_temp, `cricket-live/team-logos/${fileName}`, { overwrite: true });
      updates.team_logo_home = moved.secure_url;
      updates.team_logo_home_public_id = moved.public_id;
    } catch (e: any) { return res.status(500).json({ error: e.message }); }
  }
  if (team_logo_away_temp) {
    try {
      const fileName = team_logo_away_temp.split('/').pop();
      const moved = await cloudinary.uploader.rename(team_logo_away_temp, `cricket-live/team-logos/${fileName}`, { overwrite: true });
      updates.team_logo_away = moved.secure_url;
      updates.team_logo_away_public_id = moved.public_id;
    } catch (e: any) { return res.status(500).json({ error: e.message }); }
  }

  const combinedUpdates = { ...updates, ...optionalUpdates };
  if (Object.keys(combinedUpdates).length === 0) return res.status(400).json({ error: 'Nothing to update' });

  let result = await supabase
    .from('matches')
    .update(combinedUpdates)
    .eq('id', req.params.id)
    .eq('created_by', (req as any).user.id)
    .select()
    .maybeSingle();
  if (result.error && /column .* does not exist/i.test(result.error.message || '') && Object.keys(updates).length > 0) {
    result = await supabase
      .from('matches')
      .update(updates)
      .eq('id', req.params.id)
      .eq('created_by', (req as any).user.id)
      .select()
      .maybeSingle();
  }
  const { data, error } = result;
  if (error) return res.status(400).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Match not found' });
  invalidateMatchesCache();
  if (status === 'live') enqueueNotification({ type: 'match_started', matchId: req.params.id, matchTitle: data.title });
  if (status === 'completed') enqueueNotification({ type: 'match_ended', matchId: req.params.id, matchTitle: data.title });
  res.json(enrichMatchRow(data));
});

// DELETE /api/matches/:id — admin only, own matches only
router.delete('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  if (!isUuid(req.params.id)) return res.status(400).json({ error: 'Invalid match ID' });
  const { error } = await supabase
    .from('matches')
    .delete()
    .eq('id', req.params.id)
    .eq('created_by', (req as any).user.id);
  if (error) return res.status(400).json({ error: error.message });
  invalidateMatchesCache();
  res.json({ success: true });
});

export default router;
