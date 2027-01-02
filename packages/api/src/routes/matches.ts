import crypto from 'crypto';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import { supabase } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { enqueueNotification } from '../notifications/queue';
import { getRedis } from '../notifications/redis';
import { finalizeMatchHighlights, buildHighlightPackage } from './highlights';
import { emitToMatch, emitStreamsChanged, getSocketServer } from '../services/socketHub';
import { getJwtSecret } from '../services/jwtSecret';
import { invalidateStreamsCache } from './stream';
import { invalidateHighlightsCache } from './highlights';
import { isYouTubeUrl, pickCanonicalStream, resumeMatchStreamClock } from '../services/streamEpoch';
import { logAdminAction } from '../services/auditLog';
import { getOrSetCached, invalidateCache, invalidateCacheByPrefix } from '../services/routeCache';
import {
  extractYtVideoId,
  getMatchStreamLifecycle,
  markStreamLive,
  terminateMatchStreams,
} from '../services/streamLifecycle';
import { enqueueMatchHighlightJob } from '../services/highlightJobQueue';
import {
  discardTempImage,
  extractCloudinaryPublicIdFromUrl,
  isTempImagePublicId,
  moveImageToTemp,
  promoteTempImage,
  stageImageToTemp,
} from '../services/cloudinaryImageTemp';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

const router = Router();

const MATCHES_LIST_CACHE_KEY = 'matches:list';
const matchRowCacheKey = (id: string) => `match:row:${id}`;
const MATCH_REPLAY_UNLOCK_MS = 3 * 60 * 60 * 1000;

export function invalidateMatchesCache(matchId?: string) {
  if (matchId) {
    invalidateCache(MATCHES_LIST_CACHE_KEY, matchRowCacheKey(matchId));
  } else {
    invalidateCache(MATCHES_LIST_CACHE_KEY);
    invalidateCacheByPrefix('match:row:');
  }
}

async function loadTeamsLogoMap(): Promise<{ byId: Map<string, string>; byName: Map<string, string> }> {
  const byId = new Map<string, string>();
  const byName = new Map<string, string>();
  try {
    const { data, error } = await supabase
      .from('teams')
      .select('id, name, logo_url')
      .limit(100);
    if (!error && Array.isArray(data)) {
      for (const t of data as any[]) {
        const logo = typeof t?.logo_url === 'string' && t.logo_url.trim() ? t.logo_url.trim() : '';
        if (!logo) continue;
        if (t?.id) byId.set(String(t.id), logo);
        const key = String(t?.name || '').trim().replace(/\s+/g, ' ').toLowerCase();
        if (key && !byName.has(key)) byName.set(key, logo);
      }
    }
  } catch {}
  return { byId, byName };
}

function normTeamNameKey(raw: unknown): string {
  return String(raw || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function fillMatchTeamLogos<T extends Record<string, any>>(
  m: T,
  logos: { byId: Map<string, string>; byName: Map<string, string> }
): T {
  const parsed = String(m?.title || '').match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  const homeName = m?.team_home_name || parsed?.[1]?.trim() || m?.live_score?.teamHome || '';
  const awayName = m?.team_away_name || parsed?.[2]?.trim() || m?.live_score?.teamAway || '';
  const homeLogo =
    m?.team_logo_home ||
    (typeof m?.team_home === 'string' ? logos.byId.get(m.team_home) : undefined) ||
    logos.byName.get(normTeamNameKey(homeName)) ||
    null;
  const awayLogo =
    m?.team_logo_away ||
    (typeof m?.team_away === 'string' ? logos.byId.get(m.team_away) : undefined) ||
    logos.byName.get(normTeamNameKey(awayName)) ||
    null;
  if (homeLogo === m?.team_logo_home && awayLogo === m?.team_logo_away) return m;
  return { ...m, team_logo_home: homeLogo, team_logo_away: awayLogo };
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
        const [{ data, error }, logos] = await Promise.all([
          supabase
            .from('matches')
            .select('id, title, venue, status, match_date, streaming_enabled, created_by, reel_clips, team_home, team_away, team_logo_home, team_logo_away')
            .order('match_date', { ascending: false }),
          loadTeamsLogoMap(),
        ]);
        if (error) throw new Error(error.message);
        return (data || []).map((m: any) => {
          const withLogos = fillMatchTeamLogos(m, logos);
          const teams = m.title?.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
          return { ...withLogos, team_home: teams?.[1]?.trim() || '', team_away: teams?.[2]?.trim() || '' };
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
  const [{ data, error }, logos] = await Promise.all([
    supabase
      .from('matches')
      .select('id, title, venue, status, match_date, streaming_enabled, created_by, reel_clips, team_home, team_away, team_logo_home, team_logo_away')
      .eq('created_by', (req as any).user.id)
      .order('match_date', { ascending: false }),
    loadTeamsLogoMap(),
  ]);
  if (error) return res.status(500).json({ error: error.message });
  const enriched = (data || []).map((m: any) => {
    const withLogos = fillMatchTeamLogos(m, logos);
    const teams = m.title?.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
    return { ...withLogos, team_home: teams?.[1]?.trim() || '', team_away: teams?.[2]?.trim() || '' };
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

interface PreMatchRules {
  preset: 'box6' | 'box8' | 'tennis10' | 'custom';
  matchType: 'Box Cricket' | 'Tennis Ball' | 'Leather Ball';
  totalOvers: number;
  lastManBats: boolean;
  oneBounceOut: boolean;
  freeHitEnabled: boolean;
  maxWickets: number;
}

interface PreMatchToss {
  status: 'pending' | 'done';
  calledBy?: 'home' | 'away';
  call?: 'heads' | 'tails';
  result?: 'heads' | 'tails';
  winnerSide?: 'home' | 'away';
  winnerTeam?: string;
  decision?: 'bat' | 'bowl';
  battingFirstTeam?: string;
  bowlingFirstTeam?: string;
  flippedAt?: string;
}

interface PreMatchSetup {
  rules: PreMatchRules;
  toss: PreMatchToss;
  updatedAt: string;
  updatedBySide?: 'home' | 'away';
}

const PREMATCH_TTL_SEC = 7 * 24 * 60 * 60;
const preMatchMemory = new Map<string, PreMatchSetup>();
const preMatchKey = (matchId: string) => `gc:match:prematch:${matchId}`;

function defaultPreMatch(): PreMatchSetup {
  return {
    rules: {
      preset: 'box6',
      matchType: 'Box Cricket',
      totalOvers: 6,
      lastManBats: true,
      oneBounceOut: false,
      freeHitEnabled: true,
      maxWickets: 7,
    },
    toss: { status: 'pending' },
    updatedAt: new Date().toISOString(),
  };
}

async function readPreMatch(matchId: string): Promise<PreMatchSetup | null> {
  if (!matchId) return null;
  try {
    const raw = await getRedis().get(preMatchKey(matchId));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.rules && parsed.toss) {
        preMatchMemory.set(matchId, parsed);
        return parsed as PreMatchSetup;
      }
    }
  } catch {}
  return preMatchMemory.get(matchId) || null;
}

async function writePreMatch(matchId: string, setup: PreMatchSetup): Promise<void> {
  preMatchMemory.set(matchId, setup);
  try {
    await getRedis().set(preMatchKey(matchId), JSON.stringify(setup), 'EX', PREMATCH_TTL_SEC);
  } catch {}
}

function parseMatchTeams(title: string | null | undefined): { teamHome: string; teamAway: string } {
  const teams = String(title || '').match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  return {
    teamHome: teams?.[1]?.trim() || 'Home XI',
    teamAway: teams?.[2]?.trim() || 'Away XI',
  };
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

  const { teamHome, teamAway } = parseMatchTeams(data.title);
  const squad = payload.side === 'home' ? (data.home_squad || []) : (data.away_squad || []);
  const preMatch = await readPreMatch(data.id);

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
    preMatch: preMatch || defaultPreMatch(),
  });
});

// POST /api/matches/captain-invite/prematch — save rules preset and/or toss decision from captain link
router.post('/captain-invite/prematch', async (req, res) => {
  const payload = verifyCaptainToken(req.body?.token);
  if (!payload) return res.status(401).json({ error: 'Invite link expired or invalid' });

  const { data: matchRow, error } = await supabase
    .from('matches')
    .select('id, title, status')
    .eq('id', payload.matchId)
    .single();
  if (error || !matchRow) return res.status(404).json({ error: 'Match not found' });
  if (matchRow.status === 'completed') {
    return res.status(409).json({ error: 'Match is already completed' });
  }

  const { teamHome, teamAway } = parseMatchTeams(matchRow.title);
  const current = (await readPreMatch(matchRow.id)) || defaultPreMatch();

  const rawRules = req.body?.rules;
  let nextRules = current.rules;
  if (rawRules && typeof rawRules === 'object') {
    const allowedPresets = new Set(['box6', 'box8', 'tennis10', 'custom']);
    const allowedTypes = new Set(['Box Cricket', 'Tennis Ball', 'Leather Ball']);
    const preset = allowedPresets.has(String(rawRules.preset)) ? rawRules.preset : 'custom';
    const matchType = allowedTypes.has(String(rawRules.matchType)) ? rawRules.matchType : current.rules.matchType;
    const totalOvers = Math.max(1, Math.min(50, Math.round(Number(rawRules.totalOvers) || current.rules.totalOvers)));
    const maxWickets = Math.max(1, Math.min(10, Math.round(Number(rawRules.maxWickets) || current.rules.maxWickets)));
    const lastManBats = typeof rawRules.lastManBats === 'boolean' ? rawRules.lastManBats : current.rules.lastManBats;
    const oneBounceOut = typeof rawRules.oneBounceOut === 'boolean' ? rawRules.oneBounceOut : current.rules.oneBounceOut;
    const freeHitEnabled =
      matchType === 'Box Cricket'
        ? true
        : typeof rawRules.freeHitEnabled === 'boolean'
          ? rawRules.freeHitEnabled
          : current.rules.freeHitEnabled;
    nextRules = { preset, matchType, totalOvers, lastManBats, oneBounceOut, freeHitEnabled, maxWickets };
  }

  let nextToss = current.toss;
  const rawDecision = req.body?.decision;
  if ((rawDecision === 'bat' || rawDecision === 'bowl') && current.toss.status === 'done' && current.toss.winnerSide) {
    const winnerSide = current.toss.winnerSide;
    const battingFirstSide =
      rawDecision === 'bat' ? winnerSide : winnerSide === 'home' ? 'away' : 'home';
    nextToss = {
      ...current.toss,
      decision: rawDecision,
      battingFirstTeam: battingFirstSide === 'home' ? teamHome : teamAway,
      bowlingFirstTeam: battingFirstSide === 'home' ? teamAway : teamHome,
    };
  }

  const updated: PreMatchSetup = {
    rules: nextRules,
    toss: nextToss,
    updatedAt: new Date().toISOString(),
    updatedBySide: payload.side,
  };
  await writePreMatch(matchRow.id, updated);
  emitToMatch(matchRow.id, 'prematch:update', { matchId: matchRow.id, preMatch: updated });
  return res.json({ success: true, preMatch: updated });
});

// POST /api/matches/captain-invite/toss — server-authoritative fair digital coin flip
router.post('/captain-invite/toss', async (req, res) => {
  const payload = verifyCaptainToken(req.body?.token);
  if (!payload) return res.status(401).json({ error: 'Invite link expired or invalid' });

  const call = req.body?.call === 'tails' ? 'tails' : req.body?.call === 'heads' ? 'heads' : null;
  if (!call) return res.status(400).json({ error: 'Choose heads or tails first' });

  const { data: matchRow, error } = await supabase
    .from('matches')
    .select('id, title, status')
    .eq('id', payload.matchId)
    .single();
  if (error || !matchRow) return res.status(404).json({ error: 'Match not found' });
  if (matchRow.status === 'completed') {
    return res.status(409).json({ error: 'Match is already completed' });
  }

  const current = (await readPreMatch(matchRow.id)) || defaultPreMatch();
  if (current.toss.status === 'done') {
    return res.json({ success: true, alreadyDone: true, preMatch: current });
  }

  const { teamHome, teamAway } = parseMatchTeams(matchRow.title);
  const result: 'heads' | 'tails' = crypto.randomInt(0, 2) === 0 ? 'heads' : 'tails';
  const callerWon = result === call;
  const winnerSide: 'home' | 'away' = callerWon
    ? payload.side
    : payload.side === 'home'
      ? 'away'
      : 'home';
  const winnerTeam = winnerSide === 'home' ? teamHome : teamAway;

  const updated: PreMatchSetup = {
    ...current,
    toss: {
      status: 'done',
      calledBy: payload.side,
      call,
      result,
      winnerSide,
      winnerTeam,
      flippedAt: new Date().toISOString(),
    },
    updatedAt: new Date().toISOString(),
    updatedBySide: payload.side,
  };
  await writePreMatch(matchRow.id, updated);
  emitToMatch(matchRow.id, 'prematch:update', { matchId: matchRow.id, preMatch: updated });
  return res.json({ success: true, preMatch: updated });
});

// GET /api/matches/:id/prematch — read captain-submitted rules & digital toss for scorer sync
router.get('/:id/prematch', async (req, res) => {
  const preMatch = await readPreMatch(req.params.id);
  return res.json({ preMatch });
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
        const [{ data: row, error }, logos] = await Promise.all([
          supabase
            .from('matches')
            .select('id, title, venue, status, match_date, streaming_enabled, created_by, reel_clips, team_home, team_away, team_logo_home, team_logo_away, home_squad, away_squad, live_score')
            .eq('id', matchId)
            .single(),
          loadTeamsLogoMap(),
        ]);
        if (error || !row) return null;
        return fillMatchTeamLogos(row, logos);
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
  let streamEndedAt: string | null = null;
  let replayUnlockAt: string | null = null;
  let replayUnlocked = true;
  let replayVideoUrl: string | null = null;
  let replayYtVideoId: string | null = null;

  if (data.status === 'completed') {
    try {
      const lifecycle = await getMatchStreamLifecycle(matchId);
      const endedMs =
        typeof lifecycle?.endedAt === 'number' && Number.isFinite(lifecycle.endedAt)
          ? lifecycle.endedAt
          : null;
      if (endedMs !== null) {
        streamEndedAt = new Date(endedMs).toISOString();
        const unlockMs = endedMs + MATCH_REPLAY_UNLOCK_MS;
        replayUnlockAt = new Date(unlockMs).toISOString();
        replayUnlocked = Date.now() >= unlockMs;
      }
      if (lifecycle?.streamUrl) {
        replayVideoUrl = lifecycle.streamUrl;
      }
      if (lifecycle?.ytVideoId) {
        replayYtVideoId = lifecycle.ytVideoId;
      }
      if (!replayVideoUrl && !replayYtVideoId) {
        const { data: pastStreams } = await supabase
          .from('streams')
          .select('hls_url')
          .eq('match_id', matchId)
          .not('hls_url', 'is', null)
          .neq('hls_url', '')
          .neq('hls_url', 'webrtc')
          .order('created_at', { ascending: false })
          .limit(1);
        const lastUrl = String((pastStreams as any)?.[0]?.hls_url || '').trim();
        if (lastUrl) {
          replayVideoUrl = lastUrl;
          replayYtVideoId = extractYtVideoId(lastUrl) || null;
        }
      } else if (!replayYtVideoId && replayVideoUrl) {
        replayYtVideoId = extractYtVideoId(replayVideoUrl) || null;
      } else if (!replayVideoUrl && replayYtVideoId) {
        replayVideoUrl = `https://www.youtube.com/watch?v=${replayYtVideoId}`;
      }
    } catch {}
  }

  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Cache', cacheSource);
  res.json({
    ...data,
    live_score: liveScore,
    synced_score: syncedScore ?? liveScore,
    spoiler_delay_sec: Number(syncState?.spoilerDelaySec ?? 0),
    sync_state: syncState || { matchId, mode: 'live' },
    team_home: teams?.[1]?.trim() || '',
    team_away: teams?.[2]?.trim() || '',
    ...(data.status === 'completed'
      ? {
          stream_ended_at: streamEndedAt,
          replay_unlock_at: replayUnlockAt,
          replay_unlocked: replayUnlocked,
          replay_video_url: replayVideoUrl,
          replay_yt_video_id: replayYtVideoId,
        }
      : {}),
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
    const result = await stageImageToTemp(req.file.buffer, 'team-logos', {
      width: 200,
      height: 200,
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
      quality: 85,
    });
    res.json({ temp_public_id: result.public_id, temp_url: result.url });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/matches/discard-temp-logo — best-effort cleanup when user swaps/clears unsaved staged logo
router.post('/discard-temp-logo', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const tempId = req.body?.temp_public_id;
  if (!isTempImagePublicId(tempId, 'team-logos')) {
    return res.status(400).json({ error: 'Invalid temporary logo identifier' });
  }
  const result = await discardTempImage(tempId, 'team-logos');
  res.json(result);
});

// POST /api/matches — admin only
router.post('/', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { title, venue, match_date, status } = req.body;
  if (!title) return res.status(400).json({ error: 'title required' });
  const parsedTeams = title.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  const logos = await loadTeamsLogoMap();
  const autoHomeLogo = logos.byName.get(normTeamNameKey(parsedTeams?.[1])) || null;
  const autoAwayLogo = logos.byName.get(normTeamNameKey(parsedTeams?.[2])) || null;
  const { data, error } = await supabase
    .from('matches')
    .insert({
      title,
      venue: venue || null,
      match_date: match_date || null,
      status: status || 'upcoming',
      created_by: (req as any).user.id,
      ...(autoHomeLogo ? { team_logo_home: autoHomeLogo } : {}),
      ...(autoAwayLogo ? { team_logo_away: autoAwayLogo } : {}),
    })
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  const responseData = {
    ...data,
    team_logo_home: data.team_logo_home || autoHomeLogo,
    team_logo_away: data.team_logo_away || autoAwayLogo,
    team_home: parsedTeams?.[1]?.trim() || '',
    team_away: parsedTeams?.[2]?.trim() || '',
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

  // Fetch existing logo public IDs before overwriting so replaced logos move to temp/ (24h grace + auto-clean)
  let prevHomeLogoId: string | null = null;
  let prevAwayLogoId: string | null = null;
  const promotedLogoIds: string[] = [];
  if (team_logo_home_temp || team_logo_away_temp) {
    const { data: existingMatch } = await supabase
      .from('matches')
      .select('team_logo_home, team_logo_home_public_id, team_logo_away, team_logo_away_public_id')
      .eq('id', req.params.id)
      .eq('created_by', (req as any).user.id)
      .maybeSingle();
    if (existingMatch) {
      prevHomeLogoId =
        existingMatch.team_logo_home_public_id ||
        extractCloudinaryPublicIdFromUrl(existingMatch.team_logo_home, 'team-logos');
      prevAwayLogoId =
        existingMatch.team_logo_away_public_id ||
        extractCloudinaryPublicIdFromUrl(existingMatch.team_logo_away, 'team-logos');
    }
  }

  // Migrate temp logos to main folder (strict prefix allowlist prevents arbitrary Cloudinary rename)
  if (team_logo_home_temp) {
    if (!isTempImagePublicId(team_logo_home_temp, 'team-logos')) {
      return res.status(400).json({ error: 'Invalid temporary home logo identifier' });
    }
    try {
      const moved = await promoteTempImage(team_logo_home_temp, 'team-logos');
      updates.team_logo_home = moved.url;
      updates.team_logo_home_public_id = moved.public_id;
      promotedLogoIds.push(moved.public_id);
    } catch (e: any) { return res.status(500).json({ error: e.message }); }
  }
  if (team_logo_away_temp) {
    if (!isTempImagePublicId(team_logo_away_temp, 'team-logos')) {
      return res.status(400).json({ error: 'Invalid temporary away logo identifier' });
    }
    try {
      const moved = await promoteTempImage(team_logo_away_temp, 'team-logos');
      updates.team_logo_away = moved.url;
      updates.team_logo_away_public_id = moved.public_id;
      promotedLogoIds.push(moved.public_id);
    } catch (e: any) {
      // Roll back newly promoted home logo to temp if away logo promotion fails
      for (const pid of promotedLogoIds) void moveImageToTemp(pid, 'team-logos');
      return res.status(500).json({ error: e.message });
    }
  }
  if (Object.keys(updates).length === 0) return res.status(400).json({ error: 'Nothing to update' });
  const { data, error } = await supabase
    .from('matches')
    .update(updates)
    .eq('id', req.params.id)
    .eq('created_by', (req as any).user.id)
    .select()
    .single();
  if (error) {
    for (const pid of promotedLogoIds) void moveImageToTemp(pid, 'team-logos');
    return res.status(400).json({ error: error.message });
  }
  if (team_logo_home_temp && prevHomeLogoId && prevHomeLogoId !== updates.team_logo_home_public_id) {
    void moveImageToTemp(prevHomeLogoId, 'team-logos');
  }
  if (team_logo_away_temp && prevAwayLogoId && prevAwayLogoId !== updates.team_logo_away_public_id) {
    void moveImageToTemp(prevAwayLogoId, 'team-logos');
  }
  if (status === 'completed') {
    await finalizeMatchHighlights(req.params.id);
    await terminateMatchStreams(req.params.id, {
      reason: 'match_completed',
      deactivateDbStreams: true,
      forceEndAll: true,
    });
    invalidateMatchesCache(req.params.id);
    invalidateHighlightsCache(req.params.id);
    const readyPkg = await buildHighlightPackage(req.params.id);
    emitToMatch(req.params.id, 'highlight:package', readyPkg);
    emitToMatch(req.params.id, 'highlight:list', readyPkg.highlights);
    emitToMatch(req.params.id, 'highlights:ready', { matchId: req.params.id, total: readyPkg.highlights.length });
    void enqueueMatchHighlightJob(req.params.id, getSocketServer() ?? undefined);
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
    const now = Date.now();
    if (streaming_enabled === false && status !== 'completed') {
      await terminateMatchStreams(req.params.id, {
        reason: 'stream_disabled',
        deactivateDbStreams: false,
        forceEndAll: true,
      });
    } else if (streaming_enabled === true && status !== 'completed') {
      emitStreamsChanged(req.params.id, 'updated');
      const { data: activeRows } = await supabase
        .from('streams')
        .select('id, camera_name, rtmp_key, hls_url, is_active, health_state')
        .eq('match_id', req.params.id)
        .eq('is_active', true);
      const { stream } = pickCanonicalStream(activeRows || []);
      const url = stream?.hls_url ? String(stream.hls_url) : '';
      if (url) {
        await markStreamLive(req.params.id, { streamId: stream?.id, streamUrl: url });
      }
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

  await terminateMatchStreams(matchId, {
    reason: 'stream_deleted',
    deactivateDbStreams: false,
    forceEndAll: true,
  });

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
