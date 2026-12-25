import { Router } from 'express';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import sharp from 'sharp';
import { v2 as cloudinary } from 'cloudinary';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { enqueueNotification } from '../notifications/queue';
import { finalizeMatchHighlights, buildHighlightPackage } from './highlights';
import { emitToMatch, emitStreamsChanged } from '../services/socketHub';
import { getJwtSecret } from '../services/jwtSecret';
import { invalidateStreamsCache } from './stream';
import { invalidateHighlightsCache } from './highlights';
import { freezeMatchStreamClock, isYouTubeUrl, pickCanonicalStream, resumeMatchStreamClock } from '../services/streamEpoch';
import { logAdminAction } from '../services/auditLog';
import { getOrSetCached, invalidateCache, invalidateL1ByPrefix } from '../services/routeCache';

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

const MATCHES_LIST_CACHE_KEY = 'matches:list';
const matchRowCacheKey = (id: string) => `match:row:${id}`;

export function invalidateMatchesCache(matchId?: string) {
  if (matchId) {
    invalidateCache(MATCHES_LIST_CACHE_KEY, matchRowCacheKey(matchId));
  } else {
    invalidateCache(MATCHES_LIST_CACHE_KEY);
    invalidateL1ByPrefix('match:row:');
  }
}

let liveScoreProvider: ((matchId: string) => any | null) | null = null;
export function setLiveScoreProvider(fn: (matchId: string) => any | null) {
  liveScoreProvider = fn;
}

let syncInfoProvider: ((matchId: string) => Promise<{ synced_score: any | null; sync_state: any | null } | null>) | null = null;
export function setSyncInfoProvider(fn: (matchId: string) => Promise<{ synced_score: any | null; sync_state: any | null } | null>) {
  syncInfoProvider = fn;
}

let matchDeletedHandler: ((matchId: string) => void) | null = null;
export function setMatchDeletedHandler(fn: (matchId: string) => void) {
  matchDeletedHandler = fn;
}

// GET /api/matches — public, returns all matches (L1 5s + Redis L2 15s + stampede coalescing)
router.get('/', async (_req, res) => {
  try {
    const { value, source } = await getOrSetCached(
      MATCHES_LIST_CACHE_KEY,
      async () => {
        const { data, error } = await supabase
          .from('matches')
          .select('id, title, venue, status, match_date, streaming_enabled, created_by, reel_clips, team_logo_home, team_logo_away')
          .order('match_date', { ascending: false });
        if (error) throw new Error(error.message);
        return (data || []).map((m: any) => {
          const teams = m.title?.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
          return { ...m, team_home: teams?.[1]?.trim() || '', team_away: teams?.[2]?.trim() || '' };
        });
      },
      { l1TtlSec: 5, l2TtlSec: 15 }
    );
    res.setHeader('X-Cache', source);
    res.json(value);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load matches' });
  }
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

function verifyCaptainToken(token: unknown) {
  if (typeof token !== 'string' || !token.trim()) return null;
  try {
    const payload = jwt.verify(token.trim(), getJwtSecret(), {
      algorithms: ['HS256'],
      issuer: 'cricket-live',
      audience: 'gullycast-captain-invite',
    }) as { role?: string; matchId?: string; side?: 'home' | 'away'; teamName?: string };
    if (payload.role !== 'captain' || !payload.matchId || (payload.side !== 'home' && payload.side !== 'away')) {
      return null;
    }
    return payload as { role: 'captain'; matchId: string; side: 'home' | 'away'; teamName?: string };
  } catch {
    return null;
  }
}

// GET /api/matches/captain-invite/details?token=... — verify scoped captain invite and return match squad metadata
router.get('/captain-invite/details', async (req, res) => {
  const payload = verifyCaptainToken(req.query.token);
  if (!payload) return res.status(401).json({ error: 'Invite link expired or invalid' });

  const { data, error } = await supabase
    .from('matches')
    .select('id, title, venue, status, match_date, home_squad, away_squad')
    .eq('id', payload.matchId)
    .single();
  if (error || !data) return res.status(404).json({ error: 'Match not found' });

  const teams = data.title?.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  const teamHome = teams?.[1]?.trim() || 'Home XI';
  const teamAway = teams?.[2]?.trim() || 'Away XI';
  const squad = payload.side === 'home' ? (data.home_squad || []) : (data.away_squad || []);

  res.json({
    matchId: data.id,
    title: data.title,
    venue: data.venue || '',
    status: data.status,
    match_date: data.match_date,
    side: payload.side,
    teamName: payload.teamName || (payload.side === 'home' ? teamHome : teamAway),
    teamHome,
    teamAway,
    squad: Array.isArray(squad) ? squad : [],
  });
});

// POST /api/matches/captain-invite/squad — opposing captain submits their Playing XI (up to 15 names)
router.post('/captain-invite/squad', async (req, res) => {
  const payload = verifyCaptainToken(req.body?.token);
  if (!payload) return res.status(401).json({ error: 'Invite link expired or invalid' });

  const rawPlayers = Array.isArray(req.body?.players) ? req.body.players : [];
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const item of rawPlayers) {
    const name = String(item || '').trim().replace(/\s+/g, ' ').slice(0, 48);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(name);
    if (cleaned.length >= 15) break;
  }
  if (cleaned.length === 0) return res.status(400).json({ error: 'Add at least 1 player name' });

  const col = payload.side === 'home' ? 'home_squad' : 'away_squad';
  const { data, error } = await supabase
    .from('matches')
    .update({ [col]: cleaned })
    .eq('id', payload.matchId)
    .select('id, home_squad, away_squad')
    .single();
  if (error || !data) return res.status(400).json({ error: error?.message || 'Failed to save squad' });

  invalidateMatchesCache();
  emitToMatch(payload.matchId, 'squad:update', {
    matchId: payload.matchId,
    side: payload.side,
    players: cleaned,
    home_squad: data.home_squad || [],
    away_squad: data.away_squad || [],
  });
  res.json({ success: true, side: payload.side, players: cleaned });
});

// GET /api/matches/:id — base DB row cached (L1 5s + Redis L2 20s); live_score/sync_state always real-time
router.get('/:id', async (req, res) => {
  const matchId = req.params.id;
  let data: any = null;
  let cacheSource = 'MISS';
  try {
    const cached = await getOrSetCached(
      matchRowCacheKey(matchId),
      async () => {
        const { data: row, error } = await supabase
          .from('matches')
          .select('id, title, venue, status, match_date, streaming_enabled, created_by, reel_clips, team_logo_home, team_logo_away, home_squad, away_squad, live_score')
          .eq('id', matchId)
          .single();
        if (error || !row) return null;
        return row;
      },
      { l1TtlSec: 5, l2TtlSec: 20, shouldCache: (row) => Boolean(row) }
    );
    data = cached.value;
    cacheSource = cached.source;
  } catch {
    return res.status(404).json({ error: 'Match not found' });
  }
  if (!data) return res.status(404).json({ error: 'Match not found' });
  const teams = data?.title?.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  const ramScore = liveScoreProvider ? liveScoreProvider(matchId) : null;
  const dbScore = data?.live_score && typeof data.live_score === 'object' && Object.keys(data.live_score).length > 0
    ? data.live_score
    : null;
  const liveScore = ramScore || dbScore || null;
  let syncedScore: any | null = null;
  let syncState: any | null = null;
  if (syncInfoProvider) {
    try {
      const info = await syncInfoProvider(matchId);
      if (info) {
        syncedScore = info.synced_score ?? null;
        syncState = info.sync_state ?? null;
      }
    } catch {}
  }
  res.setHeader('X-Cache', cacheSource);
  res.json({
    ...data,
    live_score: liveScore,
    synced_score: syncedScore ?? liveScore,
    spoiler_delay_sec: Number(syncState?.spoilerDelaySec ?? 0),
    sync_state: syncState || { matchId, mode: 'live' },
    team_home: teams?.[1]?.trim() || '',
    team_away: teams?.[2]?.trim() || '',
  });
});

// PATCH /api/matches/:id/squad — save playing 11
router.patch('/:id/squad', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const cleanSquad = (raw: unknown): string[] => {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((p): p is string => typeof p === 'string')
      .map((p) => p.trim().slice(0, 48))
      .filter(Boolean)
      .slice(0, 20);
  };
  const { home_squad, away_squad } = req.body || {};
  const { error } = await supabase
    .from('matches')
    .update({ home_squad: cleanSquad(home_squad), away_squad: cleanSquad(away_squad) })
    .eq('id', req.params.id)
    .eq('created_by', (req as any).user.id);
  if (error) return res.status(400).json({ error: error.message });
  invalidateMatchesCache(req.params.id);
  res.json({ success: true });
});

// POST /api/matches/:id/captain-invite — admin issues 48h scoped JWT link for home/away captain
router.post('/:id/captain-invite', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const side = req.body?.side === 'home' ? 'home' : 'away';
  const { data, error } = await supabase
    .from('matches')
    .select('id, title, created_by')
    .eq('id', req.params.id)
    .eq('created_by', (req as any).user.id)
    .single();
  if (error || !data) return res.status(404).json({ error: 'Match not found' });

  const teams = data.title?.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  const teamHome = teams?.[1]?.trim() || 'Home XI';
  const teamAway = teams?.[2]?.trim() || 'Away XI';
  const teamName = side === 'home' ? teamHome : teamAway;

  const token = jwt.sign(
    { role: 'captain', matchId: data.id, side, teamName },
    getJwtSecret(),
    {
      algorithm: 'HS256',
      expiresIn: '48h',
      issuer: 'cricket-live',
      audience: 'gullycast-captain-invite',
    }
  );
  res.json({
    token,
    side,
    teamName,
    matchTitle: data.title,
    invitePath: `/match/${data.id}/captain?token=${encodeURIComponent(token)}`,
  });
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
  logAdminAction({
    actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
    action: 'match.create',
    target: `match:${data.id}`,
    detail: `${String(title).slice(0, 120)} (${status || 'upcoming'})`,
  });
  res.status(201).json(responseData);
});

// PATCH /api/matches/:id — admin only, own matches only
router.patch('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { status, title, venue, match_date, streaming_enabled, team_logo_home_temp, team_logo_away_temp, team_home, team_away } = req.body;
const VALID_MATCH_STATUSES = new Set(['upcoming', 'live', 'completed', 'abandoned', 'cancelled']);
const TEMP_LOGO_ID_RE = /^cricket-live\/team-logos\/temp\/[A-Za-z0-9_-]{1,120}$/;

  const updates: Record<string, unknown> = {};
  if (status !== undefined) {
    if (typeof status !== 'string' || !VALID_MATCH_STATUSES.has(status)) {
      return res.status(400).json({ error: 'Invalid match status' });
    }
    updates.status = status;
  }
  if (title !== undefined) updates.title = String(title).trim().slice(0, 140);
  if (venue !== undefined) updates.venue = venue === null ? null : String(venue).trim().slice(0, 160);
  if (streaming_enabled !== undefined) updates.streaming_enabled = Boolean(streaming_enabled);
  if (match_date !== undefined) {
    if (match_date === null || match_date === '') {
      updates.match_date = null;
    } else {
      const parsedDate = new Date(match_date);
      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({ error: 'Invalid match_date' });
      }
      updates.match_date = parsedDate.toISOString();
    }
  }
  // team_home/team_away are UUID FK columns — skip string values, use team_logo fields instead

  // Migrate temp logos to main folder (strict prefix allowlist prevents arbitrary Cloudinary rename)
  if (team_logo_home_temp) {
    if (typeof team_logo_home_temp !== 'string' || !TEMP_LOGO_ID_RE.test(team_logo_home_temp)) {
      return res.status(400).json({ error: 'Invalid temporary home logo identifier' });
    }
    try {
      const fileName = team_logo_home_temp.split('/').pop()!;
      const moved = await cloudinary.uploader.rename(team_logo_home_temp, `cricket-live/team-logos/${fileName}`, { overwrite: true });
      updates.team_logo_home = moved.secure_url;
      updates.team_logo_home_public_id = moved.public_id;
    } catch (e: any) { return res.status(500).json({ error: e.message }); }
  }
  if (team_logo_away_temp) {
    if (typeof team_logo_away_temp !== 'string' || !TEMP_LOGO_ID_RE.test(team_logo_away_temp)) {
      return res.status(400).json({ error: 'Invalid temporary away logo identifier' });
    }
    try {
      const fileName = team_logo_away_temp.split('/').pop()!;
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
    invalidateMatchesCache(req.params.id);
    const readyPkg = await buildHighlightPackage(req.params.id);
    emitToMatch(req.params.id, 'highlight:package', readyPkg);
    emitToMatch(req.params.id, 'highlight:list', readyPkg.highlights);
    emitToMatch(req.params.id, 'highlights:ready', { matchId: req.params.id, total: readyPkg.highlights.length });
    enqueueNotification({ type: 'match_ended', matchId: req.params.id, matchTitle: data.title });
  } else {
    invalidateMatchesCache(req.params.id);
    if (status === 'live') enqueueNotification({ type: 'match_started', matchId: req.params.id, matchTitle: data.title });
  }
  emitToMatch(req.params.id, 'match:update', {
    matchId: req.params.id,
    status: data.status,
    streaming_enabled: data.streaming_enabled,
    title: data.title,
    venue: data.venue,
    match_date: data.match_date,
  });
  if (streaming_enabled !== undefined) {
    emitStreamsChanged(req.params.id, 'updated');
    const now = Date.now();
    if (streaming_enabled === false) {
      const { data: activeRows } = await supabase
        .from('streams')
        .select('id, camera_name, rtmp_key, hls_url, is_active, health_state')
        .eq('match_id', req.params.id)
        .eq('is_active', true);
      const { stream } = pickCanonicalStream(activeRows || []);
      const frozen = await freezeMatchStreamClock(req.params.id, stream?.hls_url ? String(stream.hls_url) : undefined);
      emitToMatch(req.params.id, 'stream:epoch', {
        epochMs: null,
        serverNowMs: now,
        url: frozen.url,
        delaySec: frozen.delaySec,
        paused: true,
        frozenSec: frozen.frozenSec,
        epochSeconds: Math.floor(frozen.frozenSec),
      });
      emitToMatch(req.params.id, 'sync:state', {
        matchId: req.params.id,
        mode: isYouTubeUrl(frozen.url) ? 'yt' : 'hls',
        serverNowMs: now,
        epochMs: null,
        delaySec: frozen.delaySec,
        targetVideoSec: frozen.frozenSec,
        paused: true,
        frozenSec: frozen.frozenSec,
      });
    } else if (streaming_enabled === true) {
      const { data: activeRows } = await supabase
        .from('streams')
        .select('id, camera_name, rtmp_key, hls_url, is_active, health_state')
        .eq('match_id', req.params.id)
        .eq('is_active', true);
      const { stream } = pickCanonicalStream(activeRows || []);
      const url = stream?.hls_url ? String(stream.hls_url) : '';
      const resumed = await resumeMatchStreamClock(req.params.id, url);
      emitToMatch(req.params.id, 'stream:epoch', {
        epochMs: resumed.epochMs,
        serverNowMs: now,
        url,
        delaySec: resumed.delaySec,
        paused: false,
        frozenSec: resumed.resumedFromSec,
        epochSeconds: Math.floor(resumed.resumedFromSec),
      });
      emitToMatch(req.params.id, 'sync:state', {
        matchId: req.params.id,
        mode: url && isYouTubeUrl(url) ? 'yt' : 'hls',
        serverNowMs: now,
        epochMs: resumed.epochMs,
        delaySec: resumed.delaySec,
        targetVideoSec: resumed.resumedFromSec,
        paused: false,
        frozenSec: resumed.resumedFromSec,
      });
      emitToMatch(req.params.id, 'stream:feed:online', { matchId: req.params.id, url, resumedFromSec: resumed.resumedFromSec });
    }
  }
  logAdminAction({
    actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
    action: 'match.update',
    target: `match:${req.params.id}`,
    detail: Object.keys(updates).join(', '),
  });
  res.json(data);
});

// Helper: delete or nullify optional child table references without failing if a table isn't provisioned
async function cleanChildRef(
  mode: 'delete' | 'nullify',
  table: string,
  matchId: string,
): Promise<void> {
  try {
    const query =
      mode === 'delete'
        ? supabase.from(table).delete().eq('match_id', matchId)
        : supabase.from(table).update({ match_id: null }).eq('match_id', matchId);
    const { error } = await query;
    if (error && !/does not exist|schema cache|Could not find/i.test(error.message || '')) {
      console.warn(`[matches:delete] cleanup warning on ${table}:`, error.message);
    }
  } catch (e: any) {
    console.warn(`[matches:delete] cleanup skipped for ${table}:`, e?.message || e);
  }
}

// DELETE /api/matches/:id — admin only, own matches only
router.delete('/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const matchId = String(req.params.id || '').trim();
  const userId = (req as any).user.id;

  // Verify ownership before removing any child rows
  const { data: existing, error: fetchErr } = await supabase
    .from('matches')
    .select('id, created_by')
    .eq('id', matchId)
    .maybeSingle();
  if (fetchErr) return res.status(400).json({ error: fetchErr.message });
  if (!existing) return res.status(404).json({ error: 'Match not found' });
  if (existing.created_by !== userId) return res.status(403).json({ error: 'Forbidden' });

  // Remove dependent rows in dependency order so Postgres FK constraints (e.g. chat_messages_match_id_fkey) never block deletion
  await cleanChildRef('delete', 'chat_messages', matchId);
  await cleanChildRef('delete', 'ball_history', matchId);
  await cleanChildRef('delete', 'highlights', matchId);
  await cleanChildRef('delete', 'summaries', matchId);
  await cleanChildRef('delete', 'match_summaries', matchId);
  await cleanChildRef('delete', 'streams', matchId);
  await cleanChildRef('delete', 'moderation_reports', matchId);
  // Preserve reusable records (push tokens, scorer accounts, paid ads, notification logs) by detaching match_id
  await cleanChildRef('nullify', 'fcm_tokens', matchId);
  await cleanChildRef('nullify', 'scorers', matchId);
  await cleanChildRef('nullify', 'advertisements', matchId);
  await cleanChildRef('nullify', 'notifications', matchId);
  await cleanChildRef('nullify', 'admin_notifications', matchId);

  const { error } = await supabase
    .from('matches')
    .delete()
    .eq('id', matchId)
    .eq('created_by', userId);
  if (error) return res.status(400).json({ error: error.message });

  invalidateMatchesCache(matchId);
  invalidateStreamsCache(matchId);
  invalidateHighlightsCache(matchId);
  try {
    matchDeletedHandler?.(matchId);
  } catch (e: any) {
    console.warn('[matches:delete] RAM cleanup warning:', e?.message || e);
  }
  emitToMatch(matchId, 'match:deleted', { matchId });
  logAdminAction({
    actor: String((req as any).user?.email || userId || 'admin'),
    action: 'match.delete',
    target: `match:${matchId}`,
  });
  res.json({ success: true });
});

export default router;
