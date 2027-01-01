import { Router } from 'express';
import multer from 'multer';
import { supabase, isSupabaseConfigured } from '../services/supabase';
import { getRedis } from '../notifications/redis';
import { getOrSetCached, invalidateCache, invalidateCacheByPrefix } from '../services/routeCache';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { isValidDevSessionRequest } from './devConsole';
import {
  extractYtVideoId,
  getMatchStreamLifecycleMap,
  isYtVideoMarkedEndedSync,
  type MatchStreamLifecycleState,
} from '../services/streamLifecycle';
import { pickCanonicalStream } from '../services/streamEpoch';
import {
  moveImageToTemp,
  promoteTempImage,
  stageImageToTemp,
} from '../services/cloudinaryImageTemp';

import { enrichHighlight } from '../utils/highlightClip';

async function canReviewGrowthRequests(req: AuthRequest): Promise<boolean> {
  if (req.user?.role === 'admin') return true;
  return isValidDevSessionRequest(req);
}

export const invalidateGrowthCache = () => {
  invalidateCache('growth:agg:all', 'growth:agg:week', 'growth:turf-kings', 'growth:reels:all', 'growth:teams-rivalry');
  invalidateCacheByPrefix('growth:reels:');
  invalidateCacheByPrefix('growth:h2h:');
  invalidateCacheByPrefix('growth:player-clips:');
};

const router = Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_SOURCES = new Set(['wa', 'qr', 'reel', 'captain', 'direct']);
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_TYPES.has(file.mimetype)) cb(null, true);
    else cb(new Error('Only JPG, PNG, WebP, GIF, or AVIF images are allowed'));
  },
});

const PHOTO_HASH_KEY = 'gc:player:photos';
const PHOTO_PUBID_HASH_KEY = 'gc:player:photo_ids';
const USER_PHOTO_PREFIX = 'gc:user:photo:';
const USER_PHOTO_PUBID_PREFIX = 'gc:user:photo_id:';

const memoryPlayerPhotos = new Map<string, string>();
const memoryUserPhotos = new Map<string, string>();

function isCloudinaryConfigured(): boolean {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  );
}

async function getJsonMap(key: string): Promise<Record<string, string>> {
  try {
    const raw = await getRedis().get(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed as Record<string, string>;
    }
  } catch {}
  return {};
}

async function getAllPlayerPhotos(): Promise<Map<string, string>> {
  const out = new Map<string, string>(memoryPlayerPhotos);
  const raw = await getJsonMap(PHOTO_HASH_KEY);
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string' && v.startsWith('http')) out.set(k, v);
  }
  return out;
}

async function getUserPhotoUrl(userId: string): Promise<string | null> {
  if (!userId) return null;
  try {
    const v = await getRedis().get(`${USER_PHOTO_PREFIX}${userId}`);
    if (v && v.startsWith('http')) return v;
  } catch {}
  return memoryUserPhotos.get(userId) || null;
}

const KNOWN_CITIES = [
  'Mumbai', 'Navi Mumbai', 'Thane', 'Pune', 'Surat', 'Ahmedabad', 'Vadodara',
  'Bengaluru', 'Bangalore', 'Hyderabad', 'Chennai', 'Delhi', 'Noida', 'Gurgaon',
  'Gurugram', 'Jaipur', 'Kolkata', 'Indore', 'Nagpur', 'Nashik', 'Rajkot',
  'Chandigarh', 'Lucknow', 'Kochi', 'Coimbatore', 'Bhopal', 'Visakhapatnam',
];

function extractCity(venue?: string | null): string {
  const raw = String(venue || '').trim();
  if (!raw) return 'Local Ground';
  const lower = raw.toLowerCase();
  for (const c of KNOWN_CITIES) {
    if (lower.includes(c.toLowerCase())) {
      return c === 'Bangalore' ? 'Bengaluru' : c === 'Gurgaon' ? 'Gurugram' : c;
    }
  }
  const parts = raw.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) return parts[parts.length - 1].slice(0, 32);
  return raw.slice(0, 32);
}

function normName(name: unknown): string {
  return String(name || '').trim().replace(/\s+/g, ' ').slice(0, 60);
}

function nameSlug(name: string): string {
  return normName(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export interface PlayerAgg {
  slug: string;
  name: string;
  city: string;
  matches: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  wickets: number;
  ballsBowled: number;
  runsConceded: number;
  bestScore: number;
  strikeRate: number;
  economy: number;
  impactScore: number;
  claimed: boolean;
  claimStatus: 'unclaimed' | 'pending' | 'verified';
  photoUrl?: string | null;
  teamName?: string | null;
  teamLogo?: string | null;
  isRosterOnly?: boolean;
  recentMatches: { matchId: string; title: string; venue: string; date: string; runs: number; sixes: number; wickets: number }[];
}

const leaderboardCache = new Map<string, { ts: number; data: { players: PlayerAgg[]; cities: string[] } }>();
const LEADERBOARD_TTL_MS = 30_000;

async function getClaimSets(): Promise<{ verified: Set<string>; pending: Set<string> }> {
  const verified = new Set<string>();
  const pending = new Set<string>();
  try {
    const client = getRedis();
    const [setV, setP, rawV, rawP] = await Promise.all([
      client.smembers('gc:claimed:names_set'),
      client.smembers('gc:claimed:pending_set'),
      client.get('gc:claimed:names_list'),
      client.get('gc:claimed:pending_list'),
    ]);
    if (Array.isArray(setV)) setV.forEach((s) => verified.add(String(s)));
    if (Array.isArray(setP)) setP.forEach((s) => pending.add(String(s)));
    if (rawV) {
      const parsed = JSON.parse(rawV);
      if (Array.isArray(parsed)) parsed.forEach((s) => verified.add(String(s)));
    }
    if (rawP) {
      const parsed = JSON.parse(rawP);
      if (Array.isArray(parsed)) parsed.forEach((s) => pending.add(String(s)));
    }
  } catch {}
  return { verified, pending };
}

function collectFromCard(card: any): any[] {
  if (!card) return [];
  if (Array.isArray(card)) return card;
  if (typeof card === 'object') return Object.values(card);
  return [];
}

function hasPlayerStats(score: any): boolean {
  if (!score || typeof score !== 'object') return false;
  return Boolean(
    collectFromCard(score.battingCard).length > 0 ||
    collectFromCard(score.bowlingCard).length > 0 ||
    collectFromCard(score.firstInningSummary?.battingCard).length > 0 ||
    collectFromCard(score.firstInningSummary?.bowlingCard).length > 0 ||
    String(score.batter1Name || '').trim() ||
    String(score.batter2Name || '').trim() ||
    String(score.bowlerName || '').trim()
  );
}

async function computeAggregates(period: 'week' | 'all' = 'all'): Promise<{ players: PlayerAgg[]; cities: string[] }> {
  if (!isSupabaseConfigured) {
    return { players: [], cities: [] };
  }

  let rows: any[] = [];
  try {
    const { data, error } = await supabase
      .from('matches')
      .select('id, title, venue, status, match_date, live_score')
      .order('match_date', { ascending: false })
      .limit(120);
    if (!error && Array.isArray(data)) rows = data;
  } catch {
    return { players: [], cities: [] };
  }

  // Recover player stats from match_summaries for any completed match whose
  // matches.live_score was previously wiped by the legacy score:reset flow.
  const missingScoreIds = rows
    .filter((m) => m?.id && m.status === 'completed' && !hasPlayerStats(m.live_score))
    .map((m) => String(m.id));
  const summaryScoreByMatch = new Map<string, any>();
  if (missingScoreIds.length > 0) {
    try {
      const { data: sumRows } = await supabase
        .from('match_summaries')
        .select('match_id, score, created_at')
        .in('match_id', missingScoreIds.slice(0, 60))
        .order('created_at', { ascending: false });
      for (const s of sumRows || []) {
        const mid = String((s as any)?.match_id || '');
        if (!mid || summaryScoreByMatch.has(mid)) continue;
        if (hasPlayerStats((s as any)?.score)) {
          summaryScoreByMatch.set(mid, (s as any).score);
        }
      }
    } catch {}
  }

  const now = Date.now();
  const weekCutoff = now - 7 * 24 * 60 * 60 * 1000;
  const [{ verified: claimedSet, pending: pendingSet }, photoMap] = await Promise.all([
    getClaimSets(),
    getAllPlayerPhotos(),
  ]);

  const map = new Map<string, PlayerAgg & { _matchSet: Set<string>; _cityCounts: Map<string, number> }>();
  const allCities = new Set<string>();

  const ensurePlayer = (rawName: string, city: string) => {
    const clean = normName(rawName);
    const slug = nameSlug(clean);
    if (!clean || !slug || clean.length < 2) return null;
    let entry = map.get(slug);
    if (!entry) {
      const claimStatus: 'unclaimed' | 'pending' | 'verified' = claimedSet.has(slug)
        ? 'verified'
        : pendingSet.has(slug)
          ? 'pending'
          : 'unclaimed';
      entry = {
        slug,
        name: clean,
        city,
        matches: 0,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        wickets: 0,
        ballsBowled: 0,
        runsConceded: 0,
        bestScore: 0,
        strikeRate: 0,
        economy: 0,
        impactScore: 0,
        claimed: claimStatus === 'verified',
        claimStatus,
        photoUrl: photoMap.get(slug) || null,
        recentMatches: [],
        _matchSet: new Set(),
        _cityCounts: new Map(),
      };
      map.set(slug, entry);
    }
    if (city) {
      entry._cityCounts.set(city, (entry._cityCounts.get(city) || 0) + 1);
      allCities.add(city);
    }
    return entry;
  };

  for (const m of rows) {
    const rawTs = m.match_date ? new Date(m.match_date).getTime() : 0;
    const ts = Number.isFinite(rawTs) ? rawTs : 0;
    if (period === 'week' && m.status !== 'live' && (ts === 0 || ts < weekCutoff)) continue;

    const rawScore = hasPlayerStats(m.live_score)
      ? m.live_score
      : (summaryScoreByMatch.get(String(m.id)) || m.live_score);
    const score = rawScore;
    if (!score || typeof score !== 'object') continue;

    const city = extractCity(m.venue);
    const perMatchStats = new Map<string, { runs: number; sixes: number; wickets: number }>();

    const recordBatter = (b: any) => {
      const name = normName(b?.name);
      if (!name) return;
      const entry = ensurePlayer(name, city);
      if (!entry) return;
      const r = Math.max(0, Number(b?.runs) || 0);
      const bl = Math.max(0, Number(b?.balls) || 0);
      const f = Math.max(0, Number(b?.fours) || 0);
      const s = Math.max(0, Number(b?.sixes) || 0);
      entry.runs += r;
      entry.balls += bl;
      entry.fours += f;
      entry.sixes += s;
      if (r > entry.bestScore) entry.bestScore = r;
      entry._matchSet.add(m.id);
      const cur = perMatchStats.get(entry.slug) || { runs: 0, sixes: 0, wickets: 0 };
      cur.runs += r;
      cur.sixes += s;
      perMatchStats.set(entry.slug, cur);
    };

    const recordBowler = (bw: any) => {
      const name = normName(bw?.name);
      if (!name) return;
      const entry = ensurePlayer(name, city);
      if (!entry) return;
      const w = Math.max(0, Number(bw?.wickets) || 0);
      const rc = Math.max(0, Number(bw?.runs) || 0);
      let bb = Math.max(0, Number(bw?.legalBalls) || 0);
      if (!bb && typeof bw?.overs === 'number') {
        const whole = Math.floor(bw.overs);
        bb = whole * 6 + Math.round((bw.overs - whole) * 10);
      }
      entry.wickets += w;
      entry.runsConceded += rc;
      entry.ballsBowled += bb;
      entry._matchSet.add(m.id);
      const cur = perMatchStats.get(entry.slug) || { runs: 0, sixes: 0, wickets: 0 };
      cur.wickets += w;
      perMatchStats.set(entry.slug, cur);
    };

    const firstBat = collectFromCard(score.firstInningSummary?.battingCard);
    const currBat = collectFromCard(score.battingCard);
    const firstBowl = collectFromCard(score.firstInningSummary?.bowlingCard);
    const currBowl = collectFromCard(score.bowlingCard);

    if (firstBat.length > 0 || currBat.length > 0) {
      firstBat.forEach(recordBatter);
      currBat.forEach(recordBatter);
    } else {
      if (score.batter1Name) {
        recordBatter({
          name: score.batter1Name,
          runs: score.batter1Runs,
          balls: score.batter1Balls,
          fours: score.batter1Fours,
          sixes: score.batter1Sixes,
        });
      }
      if (score.batter2Name) {
        recordBatter({
          name: score.batter2Name,
          runs: score.batter2Runs,
          balls: score.batter2Balls,
          fours: score.batter2Fours,
          sixes: score.batter2Sixes,
        });
      }
    }

    if (firstBowl.length > 0 || currBowl.length > 0) {
      firstBowl.forEach(recordBowler);
      currBowl.forEach(recordBowler);
    } else if (score.bowlerName) {
      recordBowler({
        name: score.bowlerName,
        wickets: score.bowlerWickets,
        runs: score.bowlerRuns,
        overs: score.bowlerOvers,
      });
    }

    for (const [slug, st] of perMatchStats) {
      const entry = map.get(slug);
      if (entry && entry.recentMatches.length < 8) {
        entry.recentMatches.push({
          matchId: m.id,
          title: m.title || 'Match',
          venue: m.venue || 'Local Ground',
          date: m.match_date || '',
          runs: st.runs,
          sixes: st.sixes,
          wickets: st.wickets,
        });
      }
    }
  }

  const playedPlayers: PlayerAgg[] = Array.from(map.values())
    .map((entry) => {
      let topCity = entry.city;
      let topCityN = 0;
      for (const [c, n] of entry._cityCounts) {
        if (n > topCityN) {
          topCityN = n;
          topCity = c;
        }
      }
      const sr = entry.balls > 0 ? Number(((entry.runs / entry.balls) * 100).toFixed(1)) : 0;
      const econ = entry.ballsBowled > 0 ? Number(((entry.runsConceded / entry.ballsBowled) * 6).toFixed(2)) : 0;
      const impactScore = Math.round(entry.runs + entry.sixes * 6 + entry.fours * 2 + entry.wickets * 22);
      return {
        slug: entry.slug,
        name: entry.name,
        city: topCity || 'Local Ground',
        matches: Math.max(1, entry._matchSet.size),
        runs: entry.runs,
        balls: entry.balls,
        fours: entry.fours,
        sixes: entry.sixes,
        wickets: entry.wickets,
        ballsBowled: entry.ballsBowled,
        runsConceded: entry.runsConceded,
        bestScore: entry.bestScore,
        strikeRate: sr,
        economy: econ,
        impactScore,
        claimed: entry.claimed,
        claimStatus: entry.claimStatus,
        photoUrl: entry.photoUrl || null,
        isRosterOnly: false,
        recentMatches: entry.recentMatches,
      };
    })
    .filter((p) => p.runs > 0 || p.wickets > 0 || p.balls > 0)
    .sort((a, b) => b.impactScore - a.impactScore || b.runs - a.runs || b.sixes - a.sixes);

  // For 'all' standings, also include registered players from public.teams.squad & public.players
  // so players can see, share, verify & upload photos on their cards BEFORE their first match.
  // Existing played rankings and 'week' period stay 100% untouched.
  const rosterPlayers: PlayerAgg[] = [];
  if (period === 'all') {
    const playedBySlug = new Map<string, PlayerAgg>();
    for (const p of playedPlayers) playedBySlug.set(p.slug, p);
    const rosterSeen = new Set<string>();

    const registerRosterPlayer = (rawName: unknown, teamName: string | null, teamLogo: string | null) => {
      const clean = normName(rawName);
      const slug = nameSlug(clean);
      if (!clean || !slug || clean.length < 2) return;

      const existingPlayed = playedBySlug.get(slug);
      if (existingPlayed) {
        if (teamName && !existingPlayed.teamName) {
          existingPlayed.teamName = teamName;
          existingPlayed.teamLogo = teamLogo;
        }
        return;
      }
      if (rosterSeen.has(slug)) return;
      rosterSeen.add(slug);

      const claimStatus: 'unclaimed' | 'pending' | 'verified' = claimedSet.has(slug)
        ? 'verified'
        : pendingSet.has(slug)
          ? 'pending'
          : 'unclaimed';

      rosterPlayers.push({
        slug,
        name: clean,
        city: 'Tournament Squad',
        matches: 0,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        wickets: 0,
        ballsBowled: 0,
        runsConceded: 0,
        bestScore: 0,
        strikeRate: 0,
        economy: 0,
        impactScore: 0,
        claimed: claimStatus === 'verified',
        claimStatus,
        photoUrl: photoMap.get(slug) || null,
        teamName,
        teamLogo,
        isRosterOnly: true,
        recentMatches: [],
      });
    };

    try {
      const [teamsRes, playersRes] = await Promise.all([
        supabase.from('teams').select('id, name, logo_url, squad').limit(60),
        supabase.from('players').select('name, team_id').limit(400),
      ]);
      const teamInfo = new Map<string, { name: string; logoUrl: string | null }>();
      for (const t of (teamsRes?.data || []) as any[]) {
        const tid = String(t?.id || '').trim();
        const tName = normName(t?.name || '') || null;
        const tLogo = typeof t?.logo_url === 'string' && t.logo_url.trim() ? t.logo_url.trim() : null;
        if (tid && tName) teamInfo.set(tid, { name: tName, logoUrl: tLogo });
        if (Array.isArray(t?.squad)) {
          for (const member of t.squad) {
            registerRosterPlayer(member, tName, tLogo);
          }
        }
      }
      for (const p of (playersRes?.data || []) as any[]) {
        const tid = String(p?.team_id || '').trim();
        const info = tid ? teamInfo.get(tid) : undefined;
        registerRosterPlayer(p?.name, info?.name || null, info?.logoUrl || null);
      }
    } catch {}

    rosterPlayers.sort((a, b) => {
      const tDiff = String(a.teamName || 'ZZZ').localeCompare(String(b.teamName || 'ZZZ'));
      if (tDiff !== 0) return tDiff;
      return a.name.localeCompare(b.name);
    });
  }

  return {
    players: [...playedPlayers, ...rosterPlayers],
    cities: Array.from(allCities).sort((a, b) => a.localeCompare(b)),
  };
}

// POST /api/growth/track — track lightweight viewer referral source (wa | qr | reel | captain | direct)
router.post('/track', async (req, res) => {
  const matchId = String(req.body?.matchId || '').trim();
  if (!UUID_RE.test(matchId)) return res.status(400).json({ error: 'Invalid matchId' });
  const rawSrc = String(req.body?.src || 'direct').trim().toLowerCase();
  const src = VALID_SOURCES.has(rawSrc) ? rawSrc : 'direct';

  const hashKey = `gc:growth:src:h:${matchId}`;
  const legacyKey = `gc:growth:src:${matchId}`;
  try {
    const client = getRedis();
    const pipe = client.pipeline();
    pipe.hincrby(hashKey, src, 1);
    pipe.hincrby(hashKey, 'total', 1);
    pipe.expire(hashKey, 60 * 60 * 24 * 60);
    const results = await pipe.exec();
    let total = Number(results?.[1]?.[1]) || 0;
    try {
      const legacy = await client.get(legacyKey);
      if (legacy) total += Number(JSON.parse(legacy)?.total) || 0;
    } catch {}
    return res.json({ ok: true, src, total });
  } catch {
    return res.json({ ok: true, src });
  }
});

// GET /api/growth/match-stats/:id — admin only attribution breakdown
router.get('/match-stats/:id', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const matchId = String(req.params.id || '').trim();
  if (!UUID_RE.test(matchId)) return res.status(400).json({ error: 'Invalid matchId' });
  const out = { wa: 0, qr: 0, reel: 0, captain: 0, direct: 0, total: 0 };
  try {
    const client = getRedis();
    const [h, legacy] = await Promise.all([
      client.hgetall(`gc:growth:src:h:${matchId}`),
      client.get(`gc:growth:src:${matchId}`),
    ]);
    for (const k of ['wa', 'qr', 'reel', 'captain', 'direct', 'total'] as const) {
      out[k] += Number(h?.[k]) || 0;
    }
    if (legacy) {
      const parsed = JSON.parse(legacy);
      for (const k of ['wa', 'qr', 'reel', 'captain', 'direct', 'total'] as const) {
        out[k] += Number(parsed?.[k]) || 0;
      }
    }
  } catch {}
  return res.json(out);
});

// GET /api/growth/leaderboard?city=&period=week|all&sort=impact|runs|sixes|wickets
router.get('/leaderboard', async (req, res) => {
  const period = req.query.period === 'week' ? 'week' : 'all';
  const city = String(req.query.city || '').trim();
  const sort = String(req.query.sort || 'impact');

  const { value: base, source } = await getOrSetCached(
    `growth:agg:${period}`,
    () => computeAggregates(period),
    { l1TtlSec: 30, l2TtlSec: 120, shouldCache: (v) => Array.isArray(v?.players) && v.players.length > 0 }
  );
  res.setHeader('X-Cache', source);

  let list = base.players;
  if (city && city.toLowerCase() !== 'all') {
    const lc = city.toLowerCase();
    list = list.filter((p) => p.city.toLowerCase() === lc);
  }

  // Keep played players ranked first regardless of sort; unplayed roster cards always stay underneath
  const sorted = list.slice().sort((a, b) => {
    const ar = a.isRosterOnly ? 1 : 0;
    const br = b.isRosterOnly ? 1 : 0;
    if (ar !== br) return ar - br;
    if (ar === 1) {
      const tDiff = String(a.teamName || 'ZZZ').localeCompare(String(b.teamName || 'ZZZ'));
      return tDiff !== 0 ? tDiff : a.name.localeCompare(b.name);
    }
    if (sort === 'runs') return b.runs - a.runs || b.impactScore - a.impactScore;
    if (sort === 'sixes') return b.sixes - a.sixes || b.runs - a.runs;
    if (sort === 'wickets') return b.wickets - a.wickets || (a.economy || Infinity) - (b.economy || Infinity);
    return b.impactScore - a.impactScore;
  });

  res.json({
    period,
    city: city || 'all',
    cities: base.cities,
    players: sorted.slice(0, 250),
  });
});

// GET /api/growth/player?name=...
router.get('/player', async (req, res) => {
  const qName = normName(req.query.name);
  if (!qName) return res.status(400).json({ error: 'name required' });
  const slug = nameSlug(qName);
  const { value: base, source } = await getOrSetCached(
    'growth:agg:all',
    () => computeAggregates('all'),
    { l1TtlSec: 30, l2TtlSec: 120, shouldCache: (v) => Array.isArray(v?.players) && v.players.length > 0 }
  );
  const found =
    base.players.find((p) => p.slug === slug) ||
    base.players.find((p) => p.name.toLowerCase().includes(qName.toLowerCase())) ||
    null;
  res.setHeader('X-Cache', source);
  res.json({ player: found });
});

async function isVerifiedCardOwner(
  client: ReturnType<typeof getRedis>,
  userId: string,
  slug: string
): Promise<boolean> {
  if (!userId || !slug) return false;
  const [ownerRaw, userClaimRaw] = await Promise.all([
    client.get(`gc:claimed:slug:${slug}`).catch(() => null),
    client.get(`gc:claimed:user:${userId}`).catch(() => null),
  ]);
  if (!ownerRaw) return false;
  try {
    const owner = JSON.parse(ownerRaw);
    if (String(owner?.userId || '') !== userId || owner?.status !== 'verified') {
      return false;
    }
    if (userClaimRaw) {
      const userClaim = JSON.parse(userClaimRaw);
      if (userClaim?.slug && String(userClaim.slug) !== slug) return false;
      if (userClaim?.status && userClaim.status !== 'verified') return false;
    }
    return true;
  } catch {
    return false;
  }
}

// GET /api/growth/my-claimed — signed-in user's claimed handle + stats + status + profile photo
router.get('/my-claimed', authMiddleware, async (req, res) => {
  const userId = String((req as any).user?.id || '');
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  const profilePhotoUrl = await getUserPhotoUrl(userId);
  try {
    const raw = await getRedis().get(`gc:claimed:user:${userId}`);
    if (!raw) return res.json({ claimedName: null, claimStatus: 'unclaimed', player: null, profilePhotoUrl });
    const parsed = JSON.parse(raw);
    const slug = parsed.slug || nameSlug(parsed.name || '');
    const status: 'verified' | 'pending' | 'unclaimed' =
      parsed?.status === 'verified' ? 'verified' : parsed?.status === 'pending' ? 'pending' : 'unclaimed';
    const base = await computeAggregates('all');
    const player = base.players.find((p) => p.slug === slug) || null;
    return res.json({
      claimedName: parsed.name || null,
      claimStatus: status,
      player,
      profilePhotoUrl: profilePhotoUrl || (status === 'verified' ? player?.photoUrl : null) || null,
    });
  } catch {
    return res.json({ claimedName: null, claimStatus: 'unclaimed', player: null, profilePhotoUrl });
  }
});

// POST /api/growth/player-photo — compress to lightweight WebP & save permanently to Cloudinary + Redis
router.post('/player-photo', authMiddleware, (req, res, next) => {
  photoUpload.single('photo')(req, res, (err: any) => {
    if (err) return res.status(400).json({ error: err.message || 'Invalid photo file' });
    next();
  });
}, async (req, res) => {
  const user = (req as any).user;
  const userId = String(user?.id || '');
  if (!userId) return res.status(401).json({ error: 'Sign in required to upload a player photo' });
  if (!req.file?.buffer) return res.status(400).json({ error: 'Photo file is required' });

  const rawTarget = normName(req.body?.slug || req.body?.playerName || '');
  const slug = nameSlug(rawTarget);
  if (!slug || slug.length < 2) return res.status(400).json({ error: 'Valid player name or slug is required' });

  try {
    const client = getRedis();
    // Strictly only the verified owner of this specific card can upload/change its photo
    if (!(await isVerifiedCardOwner(client, userId, slug))) {
      return res.status(403).json({
        error: 'Only the verified owner of this player card can upload or change its photo.',
      });
    }

    const [photoMap, pubIdMap] = await Promise.all([
      getJsonMap(PHOTO_HASH_KEY),
      getJsonMap(PHOTO_PUBID_HASH_KEY),
    ]);
    const prevPubId = pubIdMap[slug] || null;
    const targetLeaf = `player-${slug}-${Date.now()}`;
    const staged = await stageImageToTemp(req.file.buffer, 'players', {
      width: 640,
      height: 800,
      fit: 'inside',
      withoutEnlargement: true,
      quality: 80,
      rotate: true,
    });
    const promoted = await promoteTempImage(staged.public_id, 'players', targetLeaf);
    memoryPlayerPhotos.set(slug, promoted.url);
    photoMap[slug] = promoted.url;
    pubIdMap[slug] = promoted.public_id;
    const LONG_TTL = 60 * 60 * 24 * 365;
    await Promise.allSettled([
      client.set(PHOTO_HASH_KEY, JSON.stringify(photoMap), 'EX', LONG_TTL),
      client.set(PHOTO_PUBID_HASH_KEY, JSON.stringify(pubIdMap), 'EX', LONG_TTL),
    ]);
    // Move previous player photo to temp/ for 24h safety window before auto-cleanup
    if (prevPubId && prevPubId !== promoted.public_id) {
      void moveImageToTemp(prevPubId, 'players');
    }
    invalidateGrowthCache();

    return res.json({
      ok: true,
      slug,
      photoUrl: promoted.url,
      sizeKb: Math.max(1, Math.round(staged.bytes / 1024)),
      format: 'webp',
    });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'Failed to upload player photo' });
  }
});

// DELETE /api/growth/player-photo/:slug — remove persistent player photo from Cloudinary + Redis
router.delete('/player-photo/:slug', authMiddleware, async (req, res) => {
  const user = (req as any).user;
  const userId = String(user?.id || '');
  const slug = nameSlug(req.params.slug);
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!slug) return res.status(400).json({ error: 'Invalid player slug' });

  try {
    const client = getRedis();
    if (!(await isVerifiedCardOwner(client, userId, slug))) {
      return res.status(403).json({
        error: 'Only the verified owner of this player card can remove its photo.',
      });
    }

    const [photoMap, pubIdMap] = await Promise.all([
      getJsonMap(PHOTO_HASH_KEY),
      getJsonMap(PHOTO_PUBID_HASH_KEY),
    ]);
    const pubId = pubIdMap[slug] || null;
    if (pubId && isCloudinaryConfigured()) {
      void moveImageToTemp(pubId, 'players');
    }
    delete photoMap[slug];
    delete pubIdMap[slug];
    memoryPlayerPhotos.delete(slug);
    const LONG_TTL = 60 * 60 * 24 * 365;
    await Promise.allSettled([
      client.set(PHOTO_HASH_KEY, JSON.stringify(photoMap), 'EX', LONG_TTL),
      client.set(PHOTO_PUBID_HASH_KEY, JSON.stringify(pubIdMap), 'EX', LONG_TTL),
    ]);
    invalidateGrowthCache();
    return res.json({ ok: true, slug });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'Failed to remove player photo' });
  }
});

// POST /api/growth/my-photo — upload signed-in user's own profile avatar (512x512 WebP on Cloudinary)
router.post('/my-photo', authMiddleware, (req, res, next) => {
  photoUpload.single('photo')(req, res, (err: any) => {
    if (err) return res.status(400).json({ error: err.message || 'Invalid photo file' });
    next();
  });
}, async (req, res) => {
  const userId = String((req as any).user?.id || '');
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!req.file?.buffer) return res.status(400).json({ error: 'Photo file is required' });

  try {
    const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '');
    const client = getRedis();
    const prevPubId = await client.get(`${USER_PHOTO_PUBID_PREFIX}${userId}`).catch(() => null);
    const staged = await stageImageToTemp(req.file.buffer, 'profiles', {
      width: 512,
      height: 512,
      fit: 'cover',
      position: 'attention',
      withoutEnlargement: true,
      quality: 80,
      rotate: true,
    });
    const promoted = await promoteTempImage(staged.public_id, 'profiles', `user-${safeUserId}-${Date.now()}`);
    memoryUserPhotos.set(userId, promoted.url);
    await Promise.allSettled([
      client.set(`${USER_PHOTO_PREFIX}${userId}`, promoted.url),
      client.set(`${USER_PHOTO_PUBID_PREFIX}${userId}`, promoted.public_id),
    ]);
    // Move previous profile avatar to temp/ for 24h safety window before auto-cleanup
    if (prevPubId && prevPubId !== promoted.public_id) {
      void moveImageToTemp(prevPubId, 'profiles');
    }

    // Only mirror onto the public leaderboard card when the user holds a verified claim for that slug
    try {
      const claimRaw = await client.get(`gc:claimed:user:${userId}`);
      if (claimRaw) {
        const claim = JSON.parse(claimRaw);
        const slug = typeof claim?.slug === 'string' ? nameSlug(claim.slug) : '';
        if (slug && claim?.status === 'verified' && (await isVerifiedCardOwner(client, userId, slug))) {
          const photoMap = await getJsonMap(PHOTO_HASH_KEY);
          if (!photoMap[slug]) {
            photoMap[slug] = promoted.url;
            memoryPlayerPhotos.set(slug, promoted.url);
            await client.set(PHOTO_HASH_KEY, JSON.stringify(photoMap), 'EX', 60 * 60 * 24 * 365);
            invalidateGrowthCache();
          }
        }
      }
    } catch {}

    return res.json({
      ok: true,
      photoUrl: promoted.url,
      sizeKb: Math.max(1, Math.round(staged.bytes / 1024)),
      format: 'webp',
    });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'Failed to upload profile photo' });
  }
});

// POST /api/growth/claim-player — request or verify ownership of ONE player handle (prevents hijacking #1)
router.post('/claim-player', authMiddleware, async (req, res) => {
  const user = (req as any).user;
  const userId = String(user?.id || '');
  const userEmail = String(user?.email || '').trim();
  const isAdminUser = user?.role === 'admin';
  const playerName = normName(req.body?.playerName);
  const note = String(req.body?.note || '').trim().slice(0, 200);
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!playerName || playerName.length < 2) return res.status(400).json({ error: 'Enter a valid player name' });

  const slug = nameSlug(playerName);
  const TTL = 60 * 60 * 24 * 365;
  try {
    const client = getRedis();
    const userKey = `gc:claimed:user:${userId}`;
    const slugKey = `gc:claimed:slug:${slug}`;

    // 1. Atomic 1-owner lock per player slug and per user (prevents concurrent race conditions!)
    const claimStatus: 'verified' | 'pending' = isAdminUser ? 'verified' : 'pending';
    const record = {
      userId,
      email: userEmail,
      name: playerName,
      slug,
      status: claimStatus,
      note,
      requestedAt: new Date().toISOString(),
    };

    const existingUserRaw = await client.get(userKey);
    if (existingUserRaw) {
      const existingUser = JSON.parse(existingUserRaw);
      if (existingUser.slug && existingUser.slug !== slug) {
        return res.status(409).json({
          error: `Your account already holds "${existingUser.name}". Only one player card is allowed per account.`,
        });
      }
    }

    const existingOwnerRaw = await client.get(slugKey);
    if (existingOwnerRaw) {
      const existingOwner = JSON.parse(existingOwnerRaw);
      if (existingOwner.userId !== userId) {
        return res.status(409).json({
          error:
            existingOwner.status === 'verified'
              ? `"${playerName}" is already verified by another player account.`
              : `"${playerName}" already has a pending claim awaiting organiser approval.`,
        });
      }
      return res.json({
        success: true,
        claimedName: existingOwner.name || playerName,
        claimStatus: existingOwner.status || claimStatus,
        message:
          existingOwner.status === 'verified'
            ? 'You already own this verified player card.'
            : 'Your claim is pending organiser approval.',
      });
    }

    const userLocked = await client.set(userKey, JSON.stringify(record), 'EX', TTL, 'NX');
    if (!userLocked) {
      return res.status(409).json({
        error: 'Your account already holds or is claiming another player card.',
      });
    }

    const slugLocked = await client.set(slugKey, JSON.stringify(record), 'EX', TTL, 'NX');
    if (!slugLocked) {
      await client.del(userKey).catch(() => {});
      return res.status(409).json({
        error: `"${playerName}" was just claimed by another account.`,
      });
    }

    if (claimStatus === 'verified') {
      await client.sadd('gc:claimed:names_set', slug);
      await client.expire('gc:claimed:names_set', TTL);
    } else {
      await client.sadd('gc:claimed:pending_set', slug);
      await client.expire('gc:claimed:pending_set', TTL);
    }

    invalidateGrowthCache();
    const base = await computeAggregates('all');
    const player = base.players.find((p) => p.slug === slug) || null;
    return res.json({
      success: true,
      claimedName: playerName,
      claimStatus,
      message:
        claimStatus === 'verified'
          ? `Verified player card: ${playerName}`
          : `Claim request sent for "${playerName}". Waiting for organiser approval.`,
      player,
    });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'Failed to claim player' });
  }
});

// GET /api/growth/claim-requests — admin reviews pending claims before granting Verified badge
router.get('/claim-requests', authMiddleware, async (req, res) => {
  if (!(await canReviewGrowthRequests(req as AuthRequest))) return res.status(403).json({ error: 'Forbidden' });
  try {
    const client = getRedis();
    const [setSlugs, rawPending] = await Promise.all([
      client.smembers('gc:claimed:pending_set'),
      client.get('gc:claimed:pending_list'),
    ]);
    const merged = new Set<string>(setSlugs || []);
    if (rawPending) {
      try { for (const s of JSON.parse(rawPending)) merged.add(String(s)); } catch {}
    }
    const requests: any[] = [];
    for (const slug of merged) {
      const raw = await client.get(`gc:claimed:slug:${slug}`);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.status === 'pending') requests.push(parsed);
      } catch {}
    }
    requests.sort((a, b) => Date.parse(b.requestedAt || '') - Date.parse(a.requestedAt || ''));
    return res.json({ requests });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'Failed to load claim requests' });
  }
});

// POST /api/growth/claim-requests/:slug/review — admin approves or rejects a player handle claim
router.post('/claim-requests/:slug/review', authMiddleware, async (req, res) => {
  if (!(await canReviewGrowthRequests(req as AuthRequest))) return res.status(403).json({ error: 'Forbidden' });
  const slug = nameSlug(req.params.slug);
  const action = String(req.body?.action || '');
  if (!slug || !['approve', 'reject'].includes(action)) {
    return res.status(400).json({ error: 'Valid slug and action (approve|reject) required' });
  }
  const TTL = 60 * 60 * 24 * 365;
  try {
    const client = getRedis();
    const raw = await client.get(`gc:claimed:slug:${slug}`);
    if (!raw) return res.status(404).json({ error: 'Claim request not found' });
    const record = JSON.parse(raw);

    if (record.status === 'verified' && action === 'reject') {
      return res.status(409).json({ error: 'This player claim is already approved and verified.' });
    }

    await client.srem('gc:claimed:pending_set', slug);
    const rawPending = await client.get('gc:claimed:pending_list');
    if (rawPending) {
      try {
        const pSet = new Set<string>(JSON.parse(rawPending));
        pSet.delete(slug);
        await client.set('gc:claimed:pending_list', JSON.stringify(Array.from(pSet)), 'EX', TTL);
      } catch {}
    }

    if (action === 'approve') {
      const updated = {
        ...record,
        status: 'verified',
        reviewedAt: record.reviewedAt || new Date().toISOString(),
      };
      await client.set(`gc:claimed:slug:${slug}`, JSON.stringify(updated), 'EX', TTL);
      if (record.userId) {
        await client.set(`gc:claimed:user:${record.userId}`, JSON.stringify(updated), 'EX', TTL);
      }
      await client.sadd('gc:claimed:names_set', slug);
      await client.expire('gc:claimed:names_set', TTL);

      const userAvatar = await getUserPhotoUrl(String(record.userId || ''));
      if (userAvatar) {
        const photoMap = await getJsonMap(PHOTO_HASH_KEY);
        if (!photoMap[slug]) {
          photoMap[slug] = userAvatar;
          memoryPlayerPhotos.set(slug, userAvatar);
          await client.set(PHOTO_HASH_KEY, JSON.stringify(photoMap), 'EX', TTL);
        }
      }
    } else {
      await client.del(`gc:claimed:slug:${slug}`);
      if (record.userId) {
        const userClaimRaw = await client.get(`gc:claimed:user:${record.userId}`);
        if (userClaimRaw) {
          try {
            const userClaim = JSON.parse(userClaimRaw);
            if (!userClaim?.slug || userClaim.slug === slug) {
              await client.del(`gc:claimed:user:${record.userId}`);
            }
          } catch {
            await client.del(`gc:claimed:user:${record.userId}`);
          }
        }
      }
      await client.srem('gc:claimed:names_set', slug);
      const rawList = await client.get('gc:claimed:names_list');
      if (rawList) {
        try {
          const set = new Set<string>(JSON.parse(rawList));
          set.delete(slug);
          await client.set('gc:claimed:names_list', JSON.stringify(Array.from(set)), 'EX', TTL);
        } catch {}
      }
    }

    invalidateGrowthCache();
    return res.json({ success: true, slug, action });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'Failed to review claim' });
  }
});

// ── Premium Collectible Card Unlocks (₹10 Podium/Spotlight, ₹20 One Of A Kind, ₹50 Notorious) ──
const CARD_UNLOCK_PRICES: Record<string, number> = {
  podium: 10,
  potm: 10,
  oneofkind: 20,
  notorious: 50,
};
const CARD_UNLOCK_PENDING_SET = 'gc:card_unlock:pending_set';
const CARD_UTR_RE = /^[A-Za-z0-9_-]{6,40}$/;

function unlockKey(userId: string, slug: string, style: string) {
  return `gc:card_unlock:user:${userId}:${slug}:${style}`;
}

async function readAppQrConfig() {
  try {
    const { data } = await supabase
      .from('settings')
      .select('upi_id, upi_qr_url, upi_payee_name')
      .eq('id', 'app')
      .maybeSingle();
    return {
      upi_id: String((data as any)?.upi_id || ''),
      upi_qr_url: String((data as any)?.upi_qr_url || ''),
      upi_payee_name: String((data as any)?.upi_payee_name || 'Gullycast'),
    };
  } catch {
    return { upi_id: '', upi_qr_url: '', upi_payee_name: 'Gullycast' };
  }
}

// GET /api/growth/card-payment-config — returns existing Admin/Developer UPI QR & fixed server prices
router.get('/card-payment-config', async (_req, res) => {
  const cfg = await readAppQrConfig();
  res.json({
    ...cfg,
    prices: CARD_UNLOCK_PRICES,
  });
});

// GET /api/growth/card-unlocks?slug=... — signed-in user's unlock & pending state for a player card
router.get('/card-unlocks', authMiddleware, async (req, res) => {
  const userId = String((req as any).user?.id || '');
  const slug = nameSlug(String(req.query.slug || ''));
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!slug) return res.json({ unlockedStyles: [], pendingStyles: [], rejectedStyles: {} });

  try {
    const client = getRedis();
    const styles = Object.keys(CARD_UNLOCK_PRICES);
    const unlockedStyles: string[] = [];
    const pendingStyles: string[] = [];
    const rejectedStyles: Record<string, string> = {};

    await Promise.all(
      styles.map(async (style) => {
        const raw = await client.get(unlockKey(userId, slug, style));
        if (!raw) return;
        try {
          const parsed = JSON.parse(raw);
          if (parsed?.status === 'unlocked') unlockedStyles.push(style);
          else if (parsed?.status === 'pending') pendingStyles.push(style);
          else if (parsed?.status === 'rejected') {
            rejectedStyles[style] = String(parsed?.reason || 'Payment rejected. Please submit a valid UTR.');
          }
        } catch {}
      })
    );

    return res.json({ unlockedStyles, pendingStyles, rejectedStyles });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'Could not load card unlock status' });
  }
});

// POST /api/growth/card-unlocks/submit — submit UPI UTR after scanning Admin QR
router.post('/card-unlocks/submit', authMiddleware, async (req, res) => {
  const user = (req as any).user;
  const userId = String(user?.id || '');
  const userEmail = String(user?.email || '').trim();
  if (!userId) return res.status(401).json({ error: 'Sign in required' });

  const cardStyle = String(req.body?.cardStyle || '').trim();
  const amountInr = CARD_UNLOCK_PRICES[cardStyle];
  if (!amountInr) {
    return res.status(400).json({ error: 'Invalid premium card style' });
  }

  const playerName = normName(req.body?.playerName || req.body?.slug || '');
  const slug = nameSlug(String(req.body?.slug || playerName));
  if (!slug || slug.length < 2) {
    return res.status(400).json({ error: 'Valid player name or slug is required' });
  }

  const utr = String(req.body?.utr || '').trim();
  if (!CARD_UTR_RE.test(utr)) {
    return res.status(400).json({ error: 'Enter a valid 6–40 character UPI UTR / reference number.' });
  }

  const TTL = 60 * 60 * 24 * 365;
  const utrKey = `gc:card_unlock:utr:${utr.toUpperCase()}`;
  const reqId = `${userId}:${slug}:${cardStyle}`;

  try {
    const client = getRedis();
    const existingRaw = await client.get(unlockKey(userId, slug, cardStyle));
    if (existingRaw) {
      try {
        const existing = JSON.parse(existingRaw);
        if (existing?.status === 'unlocked') {
          return res.json({ ok: true, status: 'unlocked', amountInr, message: 'Card is already unlocked for download.' });
        }
      } catch {}
    }

    const utrClaimed = await client.set(utrKey, reqId, 'EX', TTL, 'NX');
    if (!utrClaimed) {
      const prevOwner = await client.get(utrKey);
      if (prevOwner !== reqId) {
        return res.status(409).json({ error: 'This UTR reference has already been submitted for another unlock.' });
      }
    }

    const record = {
      id: reqId,
      userId,
      email: userEmail,
      playerName: playerName || slug,
      slug,
      cardStyle,
      amountInr,
      utr,
      status: 'pending',
      requestedAt: new Date().toISOString(),
    };

    await client.set(unlockKey(userId, slug, cardStyle), JSON.stringify(record), 'EX', TTL);
    await client.sadd(CARD_UNLOCK_PENDING_SET, reqId);
    await client.expire(CARD_UNLOCK_PENDING_SET, TTL);

    return res.json({
      ok: true,
      status: 'pending',
      amountInr,
      message: `₹${amountInr} payment submitted (UTR: ${utr}). Admin will verify & unlock shortly.`,
    });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'Could not submit card unlock request' });
  }
});

function parseCardUnlockReqId(rawId: unknown): { userId: string; slug: string; cardStyle: string } | null {
  const id = String(rawId || '').trim();
  const lastColon = id.lastIndexOf(':');
  if (lastColon <= 0) return null;
  const cardStyle = id.slice(lastColon + 1).trim();
  const beforeLast = id.slice(0, lastColon);
  const prevColon = beforeLast.lastIndexOf(':');
  if (prevColon <= 0) return null;
  const userId = beforeLast.slice(0, prevColon).trim();
  const slug = beforeLast.slice(prevColon + 1).trim();
  if (!userId || !slug || !cardStyle) return null;
  return { userId, slug, cardStyle };
}

// GET /api/growth/card-unlock-requests — Admin reviews pending ₹20 / ₹50 card unlock payments
router.get('/card-unlock-requests', authMiddleware, async (req, res) => {
  if (!(await canReviewGrowthRequests(req as AuthRequest))) return res.status(403).json({ error: 'Forbidden' });
  try {
    const client = getRedis();
    const ids = await client.smembers(CARD_UNLOCK_PENDING_SET);
    const requests: any[] = [];
    for (const id of ids || []) {
      const parsedId = parseCardUnlockReqId(id);
      if (!parsedId) continue;
      const { userId, slug, cardStyle } = parsedId;
      const raw = await client.get(unlockKey(userId, slug, cardStyle));
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.status === 'pending') requests.push(parsed);
      } catch {}
    }
    requests.sort((a, b) => Date.parse(b.requestedAt || '') - Date.parse(a.requestedAt || ''));
    return res.json({ requests });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'Could not load unlock requests' });
  }
});

// POST /api/growth/card-unlock-requests/review — Admin approves or rejects a card unlock payment
router.post('/card-unlock-requests/review', authMiddleware, async (req, res) => {
  if (!(await canReviewGrowthRequests(req as AuthRequest))) return res.status(403).json({ error: 'Forbidden' });
  const id = String(req.body?.id || '').trim();
  const action = String(req.body?.action || '').trim();
  const parsedId = parseCardUnlockReqId(id);
  if (!parsedId || !['approve', 'reject'].includes(action)) {
    return res.status(400).json({ error: 'Valid id and action (approve|reject) required' });
  }

  const { userId, slug, cardStyle } = parsedId;
  const TTL = 60 * 60 * 24 * 365;
  try {
    const client = getRedis();
    const key = unlockKey(userId, slug, cardStyle);
    const raw = await client.get(key);
    if (!raw) return res.status(404).json({ error: 'Unlock request not found' });
    const record = JSON.parse(raw);

    if (record.status === 'unlocked' && action === 'reject') {
      return res.status(409).json({ error: 'This card unlock is already approved and cannot be rejected.' });
    }

    if (action === 'approve') {
      const updated = {
        ...record,
        status: 'unlocked',
        reviewedAt: record.reviewedAt || new Date().toISOString(),
        reviewedBy: record.reviewedBy || String((req as any).user?.email || 'admin'),
      };
      await client.set(key, JSON.stringify(updated), 'EX', TTL);
      await client.srem(CARD_UNLOCK_PENDING_SET, id);
    } else {
      const updated = {
        ...record,
        status: 'rejected',
        reason: 'Payment could not be verified. Check QR amount & submit the right UTR.',
        reviewedAt: new Date().toISOString(),
      };
      await client.set(key, JSON.stringify(updated), 'EX', TTL);
      await client.srem(CARD_UNLOCK_PENDING_SET, id);
      if (record.utr) {
        await client.del(`gc:card_unlock:utr:${String(record.utr).toUpperCase()}`).catch(() => {});
      }
    }

    return res.json({ ok: true, id, action });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'Could not review card unlock' });
  }
});

// ── City-Wide Highlights Reels Feed (zero ffmpeg / zero RAM spikes) ──
interface ReelItem {
  id: string;
  matchId: string;
  matchTitle: string;
  venue: string;
  city: string;
  matchDate: string;
  type: string;
  label: string;
  batter: string;
  ytVideoId: string;
  ytSeconds: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  createdAt: string;
  streamStatus: 'LIVE' | 'PAUSED' | 'ENDED';
  isLiveStream: boolean;
  streamingEnabled: boolean;
  isRecorded: boolean;
  streamEndedAt: number | null;
  streamVersion: number;
  provider?: 'cloudinary' | 'youtube_embed';
  clipUrl?: string;
}

const YT_ID_SIMPLE_RE = /^[A-Za-z0-9_-]{11}$/;

async function computeReelsFeed(): Promise<{
  reels: ReelItem[];
  cities: string[];
  generatedAt: number;
  endedMatchIds: string[];
  endedYtVideoIds: string[];
}> {
  const generatedAt = Date.now();
  if (!isSupabaseConfigured) {
    return { reels: [], cities: [], generatedAt, endedMatchIds: [], endedYtVideoIds: [] };
  }
  const reels: ReelItem[] = [];
  const citySet = new Set<string>();
  const endedMatchIds = new Set<string>();
  const endedYtVideoIds = new Set<string>();

  try {
    const { data: matches } = await supabase
      .from('matches')
      .select('id, title, venue, status, match_date, reel_clips, created_at, streaming_enabled')
      .eq('status', 'completed')
      .order('match_date', { ascending: false })
      .limit(60);

    const rows = Array.isArray(matches) ? matches : [];
    const matchIds = rows.map((m: any) => String(m.id || '')).filter(Boolean);

    // Inspect authoritative streams & Redis/RAM lifecycle state in parallel so ended/disabled streams never look active
    const [activeStreamsRes, lifecycleMap] = await Promise.all([
      matchIds.length > 0
        ? supabase
            .from('streams')
            .select('match_id, hls_url, is_active, health_state')
            .in('match_id', matchIds)
            .eq('is_active', true)
        : Promise.resolve({ data: [] as any[] }),
      matchIds.length > 0
        ? getMatchStreamLifecycleMap(matchIds)
        : Promise.resolve(new Map<string, MatchStreamLifecycleState>()),
    ]);

    const activeStreamsByMatch = new Map<string, Array<{ hlsUrl: string; ytId: string }>>();
    for (const s of (activeStreamsRes as any)?.data || []) {
      const mid = String(s?.match_id || '');
      if (!mid) continue;
      const health = String(s?.health_state || 'ok').toLowerCase();
      if (health === 'offline' || health === 'dead') continue;
      const hlsUrl = String(s?.hls_url || '').trim();
      if (!hlsUrl) continue;
      const list = activeStreamsByMatch.get(mid) || [];
      list.push({ hlsUrl, ytId: extractYtVideoId(hlsUrl) });
      activeStreamsByMatch.set(mid, list);
    }

    const resolveReelStreamState = (matchRow: any, ytId: string) => {
      const mid = String(matchRow?.id || '');
      const lifecycle = lifecycleMap.get(mid);
      const isCompleted = String(matchRow?.status || '') === 'completed';
      const streamingEnabled = matchRow?.streaming_enabled !== false;
      const activeList = activeStreamsByMatch.get(mid) || [];
      const hasMatchingActiveStream = activeList.some((s) => !s.ytId || s.ytId === ytId);
      const ytEndedExplicitly = isYtVideoMarkedEndedSync(ytId) || Boolean(lifecycle?.ytVideoIds?.includes(ytId) && lifecycle.status === 'ENDED');
      const lifecycleEnded = lifecycle?.status === 'ENDED';
      const isLiveStream = Boolean(
        !isCompleted &&
        streamingEnabled &&
        hasMatchingActiveStream &&
        lifecycle?.status === 'LIVE' &&
        !ytEndedExplicitly
      );
      const streamStatus: 'LIVE' | 'PAUSED' | 'ENDED' = isLiveStream
        ? 'LIVE'
        : lifecycle?.status === 'PAUSED' && !isCompleted && streamingEnabled
          ? 'PAUSED'
          : 'ENDED';

      if (streamStatus === 'ENDED' || isCompleted || !streamingEnabled || lifecycleEnded) {
        if (mid) endedMatchIds.add(mid);
        if (ytId) endedYtVideoIds.add(ytId);
      }

      return {
        streamStatus,
        isLiveStream,
        streamingEnabled: !isCompleted && streamingEnabled && !lifecycleEnded,
        isRecorded: isCompleted,
        streamEndedAt: lifecycle?.endedAt ?? (isCompleted ? (Date.parse(String(matchRow?.match_date || matchRow?.created_at || '')) || null) : null),
        streamVersion: lifecycle?.version ?? 0,
      };
    };

    const needFallbackIds: string[] = [];

    for (const m of rows) {
      const city = extractCity(m.venue);
      const rawClips = Array.isArray((m as any).reel_clips) ? (m as any).reel_clips : [];
      let addedForMatch = 0;
      for (let i = 0; i < rawClips.length; i++) {
        const c = rawClips[i];
        const ytId = String(c?.ytVideoId ?? c?.yt_video_id ?? '').trim();
        const rawClipUrl = String(c?.clipUrl ?? c?.clip_url ?? '').trim();
        const isCloudinaryMp4 = c?.provider === 'cloudinary' && rawClipUrl.startsWith('https://');
        if (!YT_ID_SIMPLE_RE.test(ytId) && !isCloudinaryMp4) continue;
        const ytSeconds = Math.max(0, Math.round(Number(c?.ytSeconds ?? c?.yt_seconds ?? 0) || 0));
        const startSec = typeof c?.startSec === 'number' && Number.isFinite(c.startSec) ? Math.max(0, Math.floor(c.startSec)) : Math.max(0, ytSeconds - 6);
        const endSec = typeof c?.endSec === 'number' && Number.isFinite(c.endSec) && c.endSec > startSec ? Math.ceil(c.endSec) : startSec + 10;
        const durationSec = Math.max(3, Math.min(20, endSec - startSec));
        const streamMeta = resolveReelStreamState(m, ytId);
        citySet.add(city);
        reels.push({
          id: String(c?.id || `${m.id}-r-${i}`),
          matchId: String(m.id),
          matchTitle: String(m.title || 'Turf Match'),
          venue: String(m.venue || 'Local Ground'),
          city,
          matchDate: String(m.match_date || m.created_at || ''),
          type: String(c?.type || '4').toUpperCase(),
          label: String(c?.label || 'Highlight'),
          batter: String(c?.batter || ''),
          ytVideoId: ytId,
          ytSeconds,
          startSec,
          endSec: startSec + durationSec,
          durationSec,
          createdAt: String(c?.created_at || m.match_date || m.created_at || ''),
          ...(isCloudinaryMp4 ? { provider: 'cloudinary' as const, clipUrl: rawClipUrl } : {}),
          ...streamMeta,
        });
        addedForMatch++;
      }
      if (addedForMatch === 0 && m.id) needFallbackIds.push(String(m.id));
    }

    if (needFallbackIds.length > 0) {
      const targetIds = needFallbackIds.slice(0, 30);
      const matchMap = new Map(rows.map((m) => [String(m.id), m]));
      const [{ data: hlRows }, { data: allStreams }] = await Promise.all([
        supabase
          .from('highlights')
          .select('id, match_id, type, label, batter, yt_video_id, yt_seconds, created_at')
          .in('match_id', targetIds)
          .order('created_at', { ascending: false })
          .limit(80),
        supabase
          .from('streams')
          .select('match_id, hls_url, camera_name, rtmp_key, is_active')
          .in('match_id', targetIds)
          .order('is_active', { ascending: false }),
      ]);
      const streamYtByMatch = new Map<string, string>();
      const groupedStreams = new Map<string, any[]>();
      for (const s of allStreams || []) {
        const mid = String((s as any)?.match_id || '');
        if (!mid) continue;
        const arr = groupedStreams.get(mid) || [];
        arr.push(s);
        groupedStreams.set(mid, arr);
      }
      for (const [mid, arr] of groupedStreams.entries()) {
        const { stream: canonical } = pickCanonicalStream(arr);
        const ordered = canonical ? [canonical, ...arr.filter((s) => s !== canonical)] : arr;
        for (const s of ordered) {
          const vid = extractYtVideoId(String((s as any)?.hls_url || ''));
          if (YT_ID_SIMPLE_RE.test(vid)) {
            streamYtByMatch.set(mid, vid);
            break;
          }
        }
      }
      for (const h of hlRows || []) {
        const mid = String((h as any).match_id);
        let ytId = String((h as any)?.yt_video_id || '').trim();
        if (!YT_ID_SIMPLE_RE.test(ytId)) {
          ytId = streamYtByMatch.get(mid) || '';
        }
        if (!YT_ID_SIMPLE_RE.test(ytId)) continue;
        const m = matchMap.get(mid);
        const city = extractCity(m?.venue);
        const ytSeconds = Math.max(0, Math.round(Number((h as any)?.yt_seconds || 0)));
        const startSec = Math.max(0, ytSeconds - 6);
        const durationSec = 10;
        const streamMeta = resolveReelStreamState(m, ytId);
        citySet.add(city);
        reels.push({
          id: String((h as any).id),
          matchId: String((h as any).match_id),
          matchTitle: String(m?.title || 'Turf Match'),
          venue: String(m?.venue || 'Local Ground'),
          city,
          matchDate: String(m?.match_date || (h as any).created_at || ''),
          type: String((h as any).type || '4').toUpperCase(),
          label: String((h as any).label || 'Highlight'),
          batter: String((h as any).batter || ''),
          ytVideoId: ytId,
          ytSeconds,
          startSec,
          endSec: startSec + durationSec,
          durationSec,
          createdAt: String((h as any).created_at || ''),
          ...streamMeta,
        });
      }
    }
  } catch {}

  const priority = (t: string) => (t === '6' ? 3 : t === 'W' ? 2 : t === '4' ? 1 : 0);
  reels.sort((a, b) => {
    const dt = (Date.parse(b.createdAt || b.matchDate) || 0) - (Date.parse(a.createdAt || a.matchDate) || 0);
    if (Math.abs(dt) > 1000 * 60 * 60 * 24) return dt;
    return priority(b.type) - priority(a.type);
  });

  return {
    reels: reels.slice(0, 80),
    cities: Array.from(citySet).sort(),
    generatedAt,
    endedMatchIds: Array.from(endedMatchIds),
    endedYtVideoIds: Array.from(endedYtVideoIds),
  };
}

const REELS_L1_TTL_SEC = 120;
const REELS_L2_TTL_SEC = 600;
let lastReelsRefreshAt = 0;
let reelsWarmInFlight = false;

function scheduleReelsBackgroundRefresh(): void {
  if (reelsWarmInFlight) return;
  const now = Date.now();
  if (now - lastReelsRefreshAt < 60_000) return;
  reelsWarmInFlight = true;
  lastReelsRefreshAt = now;
  void computeReelsFeed()
    .then(async (fresh) => {
      if (!Array.isArray(fresh?.reels) || fresh.reels.length === 0) return;
      invalidateCache('growth:reels:all');
      await getOrSetCached('growth:reels:all', async () => fresh, {
        l1TtlSec: REELS_L1_TTL_SEC,
        l2TtlSec: REELS_L2_TTL_SEC,
        shouldCache: (v) => Array.isArray(v?.reels) && v.reels.length > 0,
      });
    })
    .catch(() => {})
    .finally(() => {
      reelsWarmInFlight = false;
    });
}

// Warm the reels feed in L1 + Redis shortly after boot so the first viewer gets an instant hit
if (typeof setTimeout === 'function' && isSupabaseConfigured) {
  const warmTimer = setTimeout(() => {
    void getOrSetCached('growth:reels:all', computeReelsFeed, {
      l1TtlSec: REELS_L1_TTL_SEC,
      l2TtlSec: REELS_L2_TTL_SEC,
      shouldCache: (v) => Array.isArray(v?.reels) && v.reels.length > 0,
    }).catch(() => {});
  }, 2500);
  if (typeof (warmTimer as any).unref === 'function') (warmTimer as any).unref();
}

// GET /api/growth/reels?city=&type=6|4|W&limit=40
router.get('/reels', async (req, res) => {
  // Real-time stream lifecycle changes arrive over Socket.IO, so L1 + Redis + SWR HTTP caching keeps reels instant
  res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=300');
  const city = String(req.query.city || '').trim();
  const type = String(req.query.type || '').trim().toUpperCase();
  const limit = Math.max(1, Math.min(80, Number(req.query.limit) || 40));

  const { value: base, source } = await getOrSetCached(
    'growth:reels:all',
    computeReelsFeed,
    {
      l1TtlSec: REELS_L1_TTL_SEC,
      l2TtlSec: REELS_L2_TTL_SEC,
      shouldCache: (v) => Array.isArray(v?.reels) && v.reels.length > 0,
    }
  );
  res.setHeader('X-Cache', source);

  // Trigger non-blocking SWR refresh when the cached snapshot is older than 90s
  if (base?.generatedAt && Date.now() - base.generatedAt > 90_000) {
    scheduleReelsBackgroundRefresh();
  }

  let list = base.reels;
  if (city && city.toLowerCase() !== 'all') {
    const lc = city.toLowerCase();
    list = list.filter((r) => r.city.toLowerCase() === lc);
  }
  if (type && type !== 'ALL') {
    list = list.filter((r) => r.type === type);
  }

  return res.json({
    city: city || 'all',
    type: type || 'ALL',
    cities: base.cities,
    generatedAt: base.generatedAt,
    endedMatchIds: base.endedMatchIds,
    endedYtVideoIds: base.endedYtVideoIds,
    reels: list.slice(0, limit),
  });
});

// ── "King of This Turf" Crown & Team vs Team (Badla) Head-to-Head ──
function normTeamKey(name: unknown): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function normVenueKey(name: unknown): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

interface TeamMeta {
  id: string;
  name: string;
  short_name: string;
  logo_url: string | null;
}

async function loadTeamsLookup(): Promise<{
  list: TeamMeta[];
  byId: Map<string, TeamMeta>;
  byKey: Map<string, TeamMeta>;
}> {
  const list: TeamMeta[] = [];
  const byId = new Map<string, TeamMeta>();
  const byKey = new Map<string, TeamMeta>();
  if (!isSupabaseConfigured) return { list, byId, byKey };
  try {
    const { data, error } = await supabase
      .from('teams')
      .select('id, name, short_name, logo_url')
      .order('created_at', { ascending: true });
    if (!error && Array.isArray(data)) {
      for (const row of data as any[]) {
        const id = String(row?.id || '').trim();
        const name = normName(row?.name);
        if (!id || !name) continue;
        const meta: TeamMeta = {
          id,
          name,
          short_name: String(row?.short_name || '').trim(),
          logo_url: typeof row?.logo_url === 'string' && row.logo_url.trim() ? row.logo_url.trim() : null,
        };
        list.push(meta);
        byId.set(id, meta);
        const key = normTeamKey(name);
        if (key && !byKey.has(key)) byKey.set(key, meta);
      }
    }
  } catch {}
  return { list, byId, byKey };
}

function matchTeams(m: any, teamsById?: Map<string, TeamMeta>): [string, string] {
  const fkHome = typeof m?.team_home === 'string' && teamsById ? teamsById.get(m.team_home)?.name || '' : '';
  const fkAway = typeof m?.team_away === 'string' && teamsById ? teamsById.get(m.team_away)?.name || '' : '';
  if (fkHome && fkAway) return [fkHome, fkAway];

  const lsHome = normName(m?.live_score?.teamHome);
  const lsAway = normName(m?.live_score?.teamAway);
  if (lsHome && lsAway && !UUID_RE.test(lsHome) && !UUID_RE.test(lsAway)) {
    return [fkHome || lsHome, fkAway || lsAway];
  }
  const parsed = String(m?.title || '').match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  if (parsed) return [fkHome || normName(parsed[1]), fkAway || normName(parsed[2])];
  const parts = String(m?.title || '').split(/\s+vs\.?\s+/i);
  return [fkHome || normName(parts[0]), fkAway || normName(parts[1])];
}

function resolveMatchWinner(m: any, scoreOverride?: any, teamsById?: Map<string, TeamMeta>): string | null {
  const s = scoreOverride || m?.live_score;
  const [teamA, teamB] = matchTeams(m, teamsById);
  if (!s || typeof s !== 'object') return null;

  const explicit = normName(s.winner);
  if (explicit) return explicit;

  const resText = String(s.resultText || s.result || '').toLowerCase();
  if (resText && !/tie|drawn|no result/.test(resText)) {
    const aL = teamA.toLowerCase();
    const bL = teamB.toLowerCase();
    if (aL && resText.includes(aL) && resText.includes('won')) return teamA;
    if (bL && resText.includes(bL) && resText.includes('won')) return teamB;
  }

  const inning2Runs = Number(s.runs);
  const target = Number(s.target);
  const batting = normName(s.battingTeam);
  const bowling = normName(s.bowlingTeam);
  if (s.inning === 2 && Number.isFinite(target) && target > 0 && Number.isFinite(inning2Runs)) {
    if (inning2Runs >= target && batting) return batting;
    if (s.matchOver && inning2Runs < target - 1 && bowling) return bowling;
  }
  return null;
}

export interface TurfKingEntry {
  venue: string;
  venueKey: string;
  city: string;
  kingTeam: string;
  wins: number;
  matchesPlayed: number;
  lastWinDate: string;
  lastOpponent: string;
}

async function computeCompletedMatchesWithScores() {
  if (!isSupabaseConfigured) return { rows: [] as any[], summaryScoreByMatch: new Map<string, any>() };
  let rows: any[] = [];
  try {
    const { data, error } = await supabase
      .from('matches')
      .select('id, title, venue, status, match_date, live_score, team_home, team_away')
      .eq('status', 'completed')
      .order('match_date', { ascending: false })
      .limit(150);
    if (!error && Array.isArray(data)) rows = data;
  } catch {
    return { rows: [], summaryScoreByMatch: new Map() };
  }

  const missingIds = rows
    .filter((m) => m?.id && !m?.live_score?.winner && !m?.live_score?.resultText && !m?.live_score?.target)
    .map((m) => String(m.id));
  const summaryScoreByMatch = new Map<string, any>();
  if (missingIds.length > 0) {
    try {
      const { data: sumRows } = await supabase
        .from('match_summaries')
        .select('match_id, score, created_at')
        .in('match_id', missingIds.slice(0, 60))
        .order('created_at', { ascending: false });
      for (const s of sumRows || []) {
        const mid = String((s as any)?.match_id || '');
        if (!mid || summaryScoreByMatch.has(mid)) continue;
        if ((s as any)?.score && typeof (s as any).score === 'object') {
          summaryScoreByMatch.set(mid, (s as any).score);
        }
      }
    } catch {}
  }

  return { rows, summaryScoreByMatch };
}

async function computeTurfKings(): Promise<{ kings: TurfKingEntry[] }> {
  const [{ rows, summaryScoreByMatch }, teamsLookup] = await Promise.all([
    computeCompletedMatchesWithScores(),
    loadTeamsLookup(),
  ]);
  const byVenue = new Map<
    string,
    {
      venue: string;
      city: string;
      matchesPlayed: number;
      wins: Map<string, { team: string; count: number; lastDate: string; lastOpponent: string }>;
    }
  >();

  for (const m of rows) {
    const venue = String(m.venue || '').trim();
    const vKey = normVenueKey(venue);
    if (!vKey) continue;
    let bucket = byVenue.get(vKey);
    if (!bucket) {
      bucket = { venue, city: extractCity(venue), matchesPlayed: 0, wins: new Map() };
      byVenue.set(vKey, bucket);
    }
    bucket.matchesPlayed++;

    const winner = resolveMatchWinner(m, summaryScoreByMatch.get(String(m.id)), teamsLookup.byId);
    if (!winner) continue;
    const wKey = normTeamKey(winner);
    const [teamA, teamB] = matchTeams(m, teamsLookup.byId);
    const opp = normTeamKey(teamA) === wKey ? teamB : teamA;
    const cur = bucket.wins.get(wKey) || { team: teamsLookup.byKey.get(wKey)?.name || winner, count: 0, lastDate: '', lastOpponent: '' };
    cur.count++;
    const mDate = String(m.match_date || '');
    if (!cur.lastDate || Date.parse(mDate) > Date.parse(cur.lastDate)) {
      cur.lastDate = mDate;
      cur.lastOpponent = opp;
    }
    bucket.wins.set(wKey, cur);
  }

  const kings: TurfKingEntry[] = [];
  for (const [venueKey, b] of byVenue.entries()) {
    const sorted = Array.from(b.wins.values()).sort(
      (a, c) => c.count - a.count || (Date.parse(c.lastDate) || 0) - (Date.parse(a.lastDate) || 0)
    );
    if (!sorted.length) continue;
    const top = sorted[0];
    kings.push({
      venue: b.venue,
      venueKey,
      city: b.city,
      kingTeam: top.team,
      wins: top.count,
      matchesPlayed: b.matchesPlayed,
      lastWinDate: top.lastDate,
      lastOpponent: top.lastOpponent,
    });
  }

  kings.sort((a, b) => b.wins - a.wins || b.matchesPlayed - a.matchesPlayed);
  return { kings };
}

// GET /api/growth/turf-kings — defending King team for each turf / venue
router.get('/turf-kings', async (_req, res) => {
  const { value, source } = await getOrSetCached(
    'growth:turf-kings',
    computeTurfKings,
    { l1TtlSec: 30, l2TtlSec: 120, shouldCache: (v) => Array.isArray(v?.kings) && v.kings.length > 0 }
  );
  res.setHeader('X-Cache', source);
  return res.json(value);
});

// GET /api/growth/h2h?teamA=&teamB= — Team vs Team (Badla) head-to-head record
router.get('/h2h', async (req, res) => {
  const teamA = normName(req.query.teamA);
  const teamB = normName(req.query.teamB);
  const keyA = normTeamKey(teamA);
  const keyB = normTeamKey(teamB);
  if (!keyA || !keyB || keyA === keyB) {
    return res.json({ teamA, teamB, teamAWins: 0, teamBWins: 0, ties: 0, total: 0, recent: [] });
  }

  const pairKey = [keyA, keyB].sort().join('__');
  const { value, source } = await getOrSetCached(
    `growth:h2h:${pairKey}`,
    async () => {
      const [{ rows, summaryScoreByMatch }, teamsLookup] = await Promise.all([
        computeCompletedMatchesWithScores(),
        loadTeamsLookup(),
      ]);
      let winsFirst = 0;
      let winsSecond = 0;
      let ties = 0;
      const [firstKey, secondKey] = [keyA, keyB].sort();
      const recent: { matchId: string; title: string; venue: string; date: string; winner: string; resultText: string }[] = [];

      for (const m of rows) {
        const [home, away] = matchTeams(m, teamsLookup.byId);
        const hK = normTeamKey(home);
        const aK = normTeamKey(away);
        const isPair = (hK === firstKey && aK === secondKey) || (hK === secondKey && aK === firstKey);
        if (!isPair) continue;

        const scoreObj = summaryScoreByMatch.get(String(m.id)) || m.live_score;
        const winner = resolveMatchWinner(m, scoreObj, teamsLookup.byId);
        const wK = winner ? normTeamKey(winner) : '';
        if (wK === firstKey) winsFirst++;
        else if (wK === secondKey) winsSecond++;
        else ties++;

        if (recent.length < 5) {
          recent.push({
            matchId: String(m.id),
            title: String(m.title || `${home} vs ${away}`),
            venue: String(m.venue || ''),
            date: String(m.match_date || ''),
            winner: winner || 'Tie',
            resultText: String(scoreObj?.resultText || scoreObj?.result || ''),
          });
        }
      }
      return { firstKey, winsFirst, winsSecond, ties, total: winsFirst + winsSecond + ties, recent };
    },
    { l1TtlSec: 30, l2TtlSec: 120 }
  );

  const teamAWins = value.firstKey === keyA ? value.winsFirst : value.winsSecond;
  const teamBWins = value.firstKey === keyA ? value.winsSecond : value.winsFirst;
  res.setHeader('X-Cache', source);
  return res.json({
    teamA,
    teamB,
    teamAWins,
    teamBWins,
    ties: value.ties,
    total: value.total,
    lastMatch: value.recent[0] || null,
    recent: value.recent,
  });
});

interface TeamStandingRow {
  team: string;
  teamKey: string;
  shortName?: string;
  logoUrl?: string | null;
  city: string;
  played: number;
  wins: number;
  losses: number;
  ties: number;
  points: number;
  winRate: number;
  streak: number;
  form: ('W' | 'L' | 'T')[];
  lastMatchDate: string;
  lastVenue: string;
}

interface RivalryPairRow {
  pairKey: string;
  teamA: string;
  teamB: string;
  city: string;
  teamAWins: number;
  teamBWins: number;
  ties: number;
  total: number;
  streakTeam: string;
  streakCount: number;
  lastMatchId: string;
  lastTitle: string;
  lastVenue: string;
  lastDate: string;
  lastWinner: string;
  lastResultText: string;
  recent: { matchId: string; title: string; venue: string; date: string; winner: string; resultText: string }[];
}

async function computeTeamStandingsAndRivalries(): Promise<{
  standings: TeamStandingRow[];
  rivalries: RivalryPairRow[];
  cities: string[];
}> {
  const [{ rows, summaryScoreByMatch }, teamsLookup] = await Promise.all([
    computeCompletedMatchesWithScores(),
    loadTeamsLookup(),
  ]);
  // Rows arrive newest-first; sort ascending for accurate streak/form calculation
  const chrono = rows.slice().sort((a, b) => (Date.parse(String(a.match_date || '')) || 0) - (Date.parse(String(b.match_date || '')) || 0));

  const teamsMap = new Map<
    string,
    {
      team: string;
      cityCounts: Map<string, number>;
      played: number;
      wins: number;
      losses: number;
      ties: number;
      results: ('W' | 'L' | 'T')[];
      lastMatchDate: string;
      lastVenue: string;
    }
  >();

  const pairsMap = new Map<
    string,
    {
      teamA: string;
      teamB: string;
      keyA: string;
      keyB: string;
      cityCounts: Map<string, number>;
      teamAWins: number;
      teamBWins: number;
      ties: number;
      winnersChrono: string[];
      recent: { matchId: string; title: string; venue: string; date: string; winner: string; resultText: string }[];
    }
  >();

  const citiesSet = new Set<string>();

  const ensureTeam = (key: string, label: string) => {
    let t = teamsMap.get(key);
    if (!t) {
      t = {
        team: teamsLookup.byKey.get(key)?.name || label,
        cityCounts: new Map(),
        played: 0,
        wins: 0,
        losses: 0,
        ties: 0,
        results: [],
        lastMatchDate: '',
        lastVenue: '',
      };
      teamsMap.set(key, t);
    }
    return t;
  };

  for (const m of chrono) {
    const [homeRaw, awayRaw] = matchTeams(m, teamsLookup.byId);
    const home = String(homeRaw || '').trim();
    const away = String(awayRaw || '').trim();
    const hKey = normTeamKey(home);
    const aKey = normTeamKey(away);
    if (!hKey || !aKey || hKey === aKey) continue;

    const venue = String(m.venue || '').trim();
    const city = extractCity(venue) || 'Local Ground';
    citiesSet.add(city);
    const matchDate = String(m.match_date || '');
    const scoreObj = summaryScoreByMatch.get(String(m.id)) || m.live_score;
    const winner = resolveMatchWinner(m, scoreObj, teamsLookup.byId);
    const wKey = winner ? normTeamKey(winner) : '';

    const homeRec = ensureTeam(hKey, home);
    const awayRec = ensureTeam(aKey, away);
    homeRec.played++;
    awayRec.played++;
    homeRec.cityCounts.set(city, (homeRec.cityCounts.get(city) || 0) + 1);
    awayRec.cityCounts.set(city, (awayRec.cityCounts.get(city) || 0) + 1);
    homeRec.lastMatchDate = matchDate;
    homeRec.lastVenue = venue;
    awayRec.lastMatchDate = matchDate;
    awayRec.lastVenue = venue;

    if (wKey === hKey) {
      homeRec.wins++;
      homeRec.results.push('W');
      awayRec.losses++;
      awayRec.results.push('L');
    } else if (wKey === aKey) {
      awayRec.wins++;
      awayRec.results.push('W');
      homeRec.losses++;
      homeRec.results.push('L');
    } else {
      homeRec.ties++;
      homeRec.results.push('T');
      awayRec.ties++;
      awayRec.results.push('T');
    }

    const [firstKey, secondKey] = [hKey, aKey].sort();
    const pairKey = `${firstKey}__${secondKey}`;
    let pair = pairsMap.get(pairKey);
    if (!pair) {
      const teamA = hKey === firstKey ? home : away;
      const teamB = hKey === firstKey ? away : home;
      pair = {
        teamA,
        teamB,
        keyA: firstKey,
        keyB: secondKey,
        cityCounts: new Map(),
        teamAWins: 0,
        teamBWins: 0,
        ties: 0,
        winnersChrono: [],
        recent: [],
      };
      pairsMap.set(pairKey, pair);
    }
    pair.cityCounts.set(city, (pair.cityCounts.get(city) || 0) + 1);
    if (wKey === pair.keyA) {
      pair.teamAWins++;
      pair.winnersChrono.push(pair.teamA);
    } else if (wKey === pair.keyB) {
      pair.teamBWins++;
      pair.winnersChrono.push(pair.teamB);
    } else {
      pair.ties++;
      pair.winnersChrono.push('Tie');
    }
    pair.recent.unshift({
      matchId: String(m.id),
      title: String(m.title || `${home} vs ${away}`),
      venue,
      date: matchDate,
      winner: winner || 'Tie',
      resultText: String(scoreObj?.resultText || scoreObj?.result || ''),
    });
    if (pair.recent.length > 5) pair.recent.pop();
  }

  const topCity = (counts: Map<string, number>): string => {
    let best = 'Local Ground';
    let bestN = -1;
    for (const [c, n] of counts.entries()) {
      if (n > bestN) {
        best = c;
        bestN = n;
      }
    }
    return best;
  };

  const standings: TeamStandingRow[] = [];
  for (const [teamKey, t] of teamsMap.entries()) {
    let streak = 0;
    const lastRes = t.results[t.results.length - 1];
    if (lastRes === 'W' || lastRes === 'L') {
      let count = 0;
      for (let i = t.results.length - 1; i >= 0; i--) {
        if (t.results[i] === lastRes) count++;
        else break;
      }
      streak = lastRes === 'W' ? count : -count;
    }
    const meta = teamsLookup.byKey.get(teamKey);
    standings.push({
      team: meta?.name || t.team,
      teamKey,
      shortName: meta?.short_name || undefined,
      logoUrl: meta?.logo_url || null,
      city: topCity(t.cityCounts),
      played: t.played,
      wins: t.wins,
      losses: t.losses,
      ties: t.ties,
      points: t.wins * 2 + t.ties,
      winRate: t.played > 0 ? Math.round((t.wins / t.played) * 100) : 0,
      streak,
      form: t.results.slice(-5),
      lastMatchDate: t.lastMatchDate,
      lastVenue: t.lastVenue,
    });
  }

  // Include registered tournament teams that haven't completed a match yet so edited names show up right away
  for (const meta of teamsLookup.list) {
    const teamKey = normTeamKey(meta.name);
    if (!teamKey || teamsMap.has(teamKey)) continue;
    standings.push({
      team: meta.name,
      teamKey,
      shortName: meta.short_name || undefined,
      logoUrl: meta.logo_url || null,
      city: 'Tournament',
      played: 0,
      wins: 0,
      losses: 0,
      ties: 0,
      points: 0,
      winRate: 0,
      streak: 0,
      form: [],
      lastMatchDate: '',
      lastVenue: '',
    });
  }

  standings.sort(
    (a, b) =>
      Number(b.played > 0) - Number(a.played > 0) ||
      b.points - a.points ||
      b.wins - a.wins ||
      b.winRate - a.winRate ||
      b.played - a.played ||
      a.team.localeCompare(b.team)
  );

  const rivalries: RivalryPairRow[] = [];
  for (const [pairKey, p] of pairsMap.entries()) {
    const total = p.teamAWins + p.teamBWins + p.ties;
    if (total === 0) continue;
    let streakTeam = '';
    let streakCount = 0;
    const lastW = p.winnersChrono[p.winnersChrono.length - 1];
    if (lastW && lastW !== 'Tie') {
      streakTeam = lastW;
      for (let i = p.winnersChrono.length - 1; i >= 0; i--) {
        if (p.winnersChrono[i] === lastW) streakCount++;
        else break;
      }
    }
    const latest = p.recent[0];
    rivalries.push({
      pairKey,
      teamA: p.teamA,
      teamB: p.teamB,
      city: topCity(p.cityCounts),
      teamAWins: p.teamAWins,
      teamBWins: p.teamBWins,
      ties: p.ties,
      total,
      streakTeam,
      streakCount,
      lastMatchId: latest?.matchId || '',
      lastTitle: latest?.title || `${p.teamA} vs ${p.teamB}`,
      lastVenue: latest?.venue || '',
      lastDate: latest?.date || '',
      lastWinner: latest?.winner || 'Tie',
      lastResultText: latest?.resultText || '',
      recent: p.recent,
    });
  }
  rivalries.sort((a, b) => b.total - a.total || (Date.parse(b.lastDate) || 0) - (Date.parse(a.lastDate) || 0));

  return {
    standings,
    rivalries,
    cities: Array.from(citiesSet).sort((a, b) => a.localeCompare(b)),
  };
}

// GET /api/growth/team-standings?city= — Area League Table + Full Badla Rivalries
router.get('/team-standings', async (req, res) => {
  const city = String(req.query.city || '').trim();
  const { value, source } = await getOrSetCached(
    'growth:teams-rivalry',
    computeTeamStandingsAndRivalries,
    { l1TtlSec: 30, l2TtlSec: 120 }
  );
  res.setHeader('X-Cache', source);

  const lc = city.toLowerCase();
  const filterByCity = Boolean(lc && lc !== 'all');
  const standings = filterByCity
    ? value.standings.filter((t) => t.city.toLowerCase() === lc)
    : value.standings;
  const rivalries = filterByCity
    ? value.rivalries.filter((r) => r.city.toLowerCase() === lc)
    : value.rivalries;

  return res.json({
    city: city || 'all',
    cities: value.cities,
    standings: standings.slice(0, 40),
    rivalries: rivalries.slice(0, 30),
  });
});

function escapeIlikePattern(raw: string): string {
  return raw.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

// GET /api/growth/player-clips?name=... — Personal Career Clips Vault (4s, 6s, Wickets across matches)
router.get('/player-clips', async (req, res) => {
  const qName = normName(req.query.name).slice(0, 60);
  if (qName.length < 2) {
    return res.status(400).json({ error: 'Valid player name required' });
  }
  if (!isSupabaseConfigured) {
    return res.json({
      player: qName,
      counts: { total: 0, sixes: 0, fours: 0, wickets: 0 },
      clips: [],
    });
  }

  const slug = nameSlug(qName);
  const { value, source } = await getOrSetCached(
    `growth:player-clips:${slug}`,
    async () => {
      const escaped = escapeIlikePattern(qName);
      const { data: rows, error } = await supabase
        .from('highlights')
        .select('id, match_id, type, label, yt_video_id, yt_seconds, batter, created_at')
        .in('type', ['4', '6', 'W'])
        .ilike('batter', escaped)
        .order('created_at', { ascending: false })
        .limit(60);

      if (error || !Array.isArray(rows) || rows.length === 0) {
        return {
          player: qName,
          counts: { total: 0, sixes: 0, fours: 0, wickets: 0 },
          clips: [] as Array<Record<string, unknown>>,
        };
      }

      const matchIds = Array.from(
        new Set(rows.map((r: any) => String(r.match_id || '')).filter((id) => UUID_RE.test(id)))
      );

      const matchMap = new Map<string, { title: string; venue: string; match_date: string }>();
      if (matchIds.length > 0) {
        const { data: matches } = await supabase
          .from('matches')
          .select('id, title, venue, match_date, team_home, team_away')
          .in('id', matchIds);
        for (const m of matches || []) {
          const fallbackTitle =
            m.team_home && m.team_away ? `${m.team_home} vs ${m.team_away}` : 'GullyCast Match';
          matchMap.set(String(m.id), {
            title: String(m.title || fallbackTitle),
            venue: String(m.venue || ''),
            match_date: String(m.match_date || ''),
          });
        }
      }

      let sixes = 0;
      let fours = 0;
      let wickets = 0;
      const seen = new Set<string>();
      const clips: Array<Record<string, unknown>> = [];

      for (let i = 0; i < rows.length; i++) {
        const r: any = rows[i];
        const matchId = String(r.match_id || '');
        if (!matchId) continue;
        const enriched = enrichHighlight({
          id: String(r.id || `clip-${i}-${r.yt_seconds ?? 0}`),
          type: String(r.type || '4'),
          label: String(r.label || 'Highlight'),
          ytVideoId: String(r.yt_video_id || ''),
          ytSeconds: Number(r.yt_seconds) || 0,
          batter: String(r.batter || ''),
          created_at: r.created_at || new Date().toISOString(),
        });
        const dedupKey = enriched.ytVideoId
          ? `${matchId}:${enriched.ytVideoId}:${enriched.ytSeconds}:${enriched.type}`
          : `${matchId}:${enriched.id}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        if (enriched.type === '6') sixes++;
        else if (enriched.type === '4') fours++;
        else if (enriched.type === 'W') wickets++;

        const meta = matchMap.get(matchId);
        clips.push({
          id: enriched.id,
          matchId,
          matchTitle: meta?.title || 'Match Highlights',
          venue: meta?.venue || '',
          matchDate: meta?.match_date || '',
          type: enriched.type,
          label: enriched.label,
          batter: enriched.batter,
          ytVideoId: enriched.ytVideoId,
          ytSeconds: enriched.ytSeconds,
          startSec: enriched.startSec,
          endSec: enriched.endSec,
          durationSec: enriched.durationSec,
          created_at: enriched.created_at,
        });
      }

      return {
        player: qName,
        counts: { total: clips.length, sixes, fours, wickets },
        clips,
      };
    },
    { l1TtlSec: 30, l2TtlSec: 120 }
  );

  res.setHeader('X-Cache', source);
  return res.json(value);
});

export default router;
