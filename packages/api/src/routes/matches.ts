import { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { v2 as cloudinary } from 'cloudinary';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { enqueueNotification } from '../notifications/queue';
import { finalizeMatchHighlights, buildHighlightPackage } from './highlights';
import { emitToMatch } from '../services/socketHub';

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
const MATCHES_CACHE_TTL_MS = 5000;

export function invalidateMatchesCache() {
  matchesListCache = null;
}

let liveScoreProvider: ((matchId: string) => any | null) | null = null;
export function setLiveScoreProvider(fn: (matchId: string) => any | null) {
  liveScoreProvider = fn;
}

// GET /api/matches — public, returns all matches (5s cached to avoid remote DB roundtrip bursts)
router.get('/', async (_req, res) => {
  if (matchesListCache && Date.now() - matchesListCache.ts < MATCHES_CACHE_TTL_MS) {
    return res.json(matchesListCache.data);
  }
  const { data, error } = await supabase
    .from('matches')
    .select('id, title, venue, status, match_date, streaming_enabled, created_by, reel_clips, team_logo_home, team_logo_away')
    .order('match_date', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  // Parse team names from title
  const enriched = (data || []).map((m: any) => {
    const teams = m.title?.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
    return { ...m, team_home: teams?.[1]?.trim() || '', team_away: teams?.[2]?.trim() || '' };
  });
  matchesListCache = { data: enriched, ts: Date.now() };
  res.json(enriched);
});

// GET /api/matches/mine — admin only, returns only their own matches
router.get('/mine', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { data, error } = await supabase
    .from('matches')
    .select('id, title, venue, status, match_date, streaming_enabled, created_by, reel_clips, team_logo_home, team_logo_away')
    .eq('created_by', (req as any).user.id)
    .order('match_date', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  const enriched = (data || []).map((m: any) => {
    const teams = m.title?.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
    return { ...m, team_home: teams?.[1]?.trim() || '', team_away: teams?.[2]?.trim() || '' };
  });
  res.json(enriched);
});

// GET /api/matches/:id
router.get('/:id', async (req, res) => {
  const { data, error } = await supabase
    .from('matches')
    .select('id, title, venue, status, match_date, streaming_enabled, created_by, reel_clips, team_logo_home, team_logo_away, home_squad, away_squad, live_score')
    .eq('id', req.params.id)
    .single();
  if (error) return res.status(404).json({ error: 'Match not found' });
  const teams = data?.title?.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  const ramScore = liveScoreProvider ? liveScoreProvider(req.params.id) : null;
  const dbScore = data?.live_score && typeof data.live_score === 'object' && Object.keys(data.live_score).length > 0
    ? data.live_score
    : null;
  const liveScore = ramScore || dbScore || null;
  res.json({
    ...data,
    live_score: liveScore,
    team_home: teams?.[1]?.trim() || '',
    team_away: teams?.[2]?.trim() || '',
  });
});

// PATCH /api/matches/:id/squad — save playing 11
router.patch('/:id/squad', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { home_squad, away_squad } = req.body;
  const { error } = await supabase
    .from('matches')
    .update({ home_squad: home_squad || [], away_squad: away_squad || [] })
    .eq('id', req.params.id)
    .eq('created_by', (req as any).user.id);
  if (error) return res.status(400).json({ error: error.message });
  invalidateMatchesCache();
  res.json({ success: true });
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

// POST /api/matches — admin only
router.post('/', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { title, venue, match_date, status } = req.body;
  if (!title) return res.status(400).json({ error: 'title required' });
  const { data, error } = await supabase
    .from('matches')
    .insert({ title, venue: venue || null, match_date: match_date || null, status: status || 'upcoming', created_by: (req as any).user.id })
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  const teams = title.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  const responseData = {
    ...data,
    team_home: teams?.[1]?.trim() || '',
    team_away: teams?.[2]?.trim() || '',
  };
  // Only notify "match started" when the admin explicitly goes live at
  invalidateMatchesCache();
  if ((status || 'upcoming') === 'live') {
    enqueueNotification({ type: 'match_started', matchId: data.id, matchTitle: title });
  }
  res.status(201).json(responseData);
});

// PATCH /api/matches/:id — admin only, own matches only
router.patch('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { status, title, venue, streaming_enabled, team_logo_home_temp, team_logo_away_temp, team_home, team_away } = req.body;
  const updates: Record<string, unknown> = {};
  if (status !== undefined) updates.status = status;
  if (title !== undefined) updates.title = title;
  if (venue !== undefined) updates.venue = venue;
  if (streaming_enabled !== undefined) updates.streaming_enabled = streaming_enabled;
  // team_home/team_away are UUID FK columns — skip string values, use team_logo fields instead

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
  if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'Nothing to update' });
  const { data, error } = await supabase
    .from('matches')
    .update(updates)
    .eq('id', req.params.id)
    .eq('created_by', (req as any).user.id)
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  if (status === 'completed') {
    await finalizeMatchHighlights(req.params.id);
    invalidateMatchesCache();
    const readyPkg = await buildHighlightPackage(req.params.id);
    emitToMatch(req.params.id, 'highlight:package', readyPkg);
    emitToMatch(req.params.id, 'highlight:list', readyPkg.highlights);
    emitToMatch(req.params.id, 'highlights:ready', { matchId: req.params.id, total: readyPkg.highlights.length });
    enqueueNotification({ type: 'match_ended', matchId: req.params.id, matchTitle: data.title });
  } else {
    invalidateMatchesCache();
    if (status === 'live') enqueueNotification({ type: 'match_started', matchId: req.params.id, matchTitle: data.title });
  }
  res.json(data);
});

// DELETE /api/matches/:id — admin only, own matches only
router.delete('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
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
