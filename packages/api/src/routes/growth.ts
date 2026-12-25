import { Router } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { v2 as cloudinary } from 'cloudinary';
import { supabase, isSupabaseConfigured } from '../services/supabase';
import { getRedis } from '../notifications/redis';
import { getOrSetCached, invalidateCache } from '../services/routeCache';
import { authMiddleware } from '../middleware/auth';

export const invalidateGrowthCache = () => invalidateCache('growth:agg:all', 'growth:agg:week');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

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

async function compressAndUploadWebp(
  buffer: Buffer,
  folder: string,
  publicId: string,
  square = false
): Promise<{ url: string; publicId: string; bytes: number }> {
  if (!isCloudinaryConfigured()) {
    throw new Error('Cloudinary is not configured on the server');
  }
  const pipeline = sharp(buffer).rotate();
  const webpBuffer = square
    ? await pipeline
        .resize({ width: 512, height: 512, fit: 'cover', position: 'attention', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer()
    : await pipeline
        .resize({ width: 640, height: 800, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();

  const uploaded = await new Promise<{ url: string; publicId: string }>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        public_id: publicId,
        resource_type: 'image',
        format: 'webp',
        overwrite: true,
        invalidate: true,
      },
      (err, result) => {
        if (err || !result?.secure_url) return reject(err || new Error('Cloudinary upload failed'));
        resolve({ url: result.secure_url, publicId: result.public_id });
      }
    );
    stream.end(webpBuffer);
  });

  return { ...uploaded, bytes: webpBuffer.length };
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

  const players: PlayerAgg[] = Array.from(map.values())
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
        recentMatches: entry.recentMatches,
      };
    })
    .filter((p) => p.runs > 0 || p.wickets > 0 || p.balls > 0)
    .sort((a, b) => b.impactScore - a.impactScore || b.runs - a.runs || b.sixes - a.sixes);

  return {
    players,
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

  const sorted = list.slice().sort((a, b) => {
    if (sort === 'runs') return b.runs - a.runs || b.impactScore - a.impactScore;
    if (sort === 'sixes') return b.sixes - a.sixes || b.runs - a.runs;
    if (sort === 'wickets') return b.wickets - a.wickets || (a.economy || Infinity) - (b.economy || Infinity);
    return b.impactScore - a.impactScore;
  });

  res.json({
    period,
    city: city || 'all',
    cities: base.cities,
    players: sorted.slice(0, 50),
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
    const status = parsed.status === 'pending' ? 'pending' : 'verified';
    const base = await computeAggregates('all');
    const player = base.players.find((p) => p.slug === slug) || null;
    return res.json({
      claimedName: parsed.name || null,
      claimStatus: status,
      player,
      profilePhotoUrl: profilePhotoUrl || player?.photoUrl || null,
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
  const isAdminUser = user?.role === 'admin';
  if (!userId) return res.status(401).json({ error: 'Sign in required to upload a player photo' });
  if (!req.file?.buffer) return res.status(400).json({ error: 'Photo file is required' });

  const rawTarget = normName(req.body?.slug || req.body?.playerName || '');
  const slug = nameSlug(rawTarget);
  if (!slug || slug.length < 2) return res.status(400).json({ error: 'Valid player name or slug is required' });

  try {
    const client = getRedis();
    // Protect verified/pending player cards from being overwritten by another user
    if (!isAdminUser) {
      const ownerRaw = await client.get(`gc:claimed:slug:${slug}`).catch(() => null);
      if (ownerRaw) {
        const owner = JSON.parse(ownerRaw);
        if (owner?.userId && owner.userId !== userId) {
          return res.status(403).json({ error: 'Only the card owner or an admin can update this player photo.' });
        }
      }
    }

    const uploaded = await compressAndUploadWebp(req.file.buffer, 'cricket-live/players', `player-${slug}`, false);
    memoryPlayerPhotos.set(slug, uploaded.url);
    const [photoMap, pubIdMap] = await Promise.all([
      getJsonMap(PHOTO_HASH_KEY),
      getJsonMap(PHOTO_PUBID_HASH_KEY),
    ]);
    photoMap[slug] = uploaded.url;
    pubIdMap[slug] = uploaded.publicId;
    const LONG_TTL = 60 * 60 * 24 * 365;
    await Promise.allSettled([
      client.set(PHOTO_HASH_KEY, JSON.stringify(photoMap), 'EX', LONG_TTL),
      client.set(PHOTO_PUBID_HASH_KEY, JSON.stringify(pubIdMap), 'EX', LONG_TTL),
    ]);
    invalidateGrowthCache();

    return res.json({
      ok: true,
      slug,
      photoUrl: uploaded.url,
      sizeKb: Math.max(1, Math.round(uploaded.bytes / 1024)),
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
  const isAdminUser = user?.role === 'admin';
  const slug = nameSlug(req.params.slug);
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!slug) return res.status(400).json({ error: 'Invalid player slug' });

  try {
    const client = getRedis();
    if (!isAdminUser) {
      const ownerRaw = await client.get(`gc:claimed:slug:${slug}`).catch(() => null);
      if (ownerRaw) {
        const owner = JSON.parse(ownerRaw);
        if (owner?.userId && owner.userId !== userId) {
          return res.status(403).json({ error: 'Only the card owner or an admin can remove this photo.' });
        }
      }
    }

    const [photoMap, pubIdMap] = await Promise.all([
      getJsonMap(PHOTO_HASH_KEY),
      getJsonMap(PHOTO_PUBID_HASH_KEY),
    ]);
    const pubId = pubIdMap[slug] || null;
    if (pubId && isCloudinaryConfigured()) {
      await cloudinary.uploader.destroy(pubId, { invalidate: true }).catch(() => {});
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
    const uploaded = await compressAndUploadWebp(req.file.buffer, 'cricket-live/profiles', `user-${safeUserId}`, true);
    memoryUserPhotos.set(userId, uploaded.url);
    const client = getRedis();
    await Promise.allSettled([
      client.set(`${USER_PHOTO_PREFIX}${userId}`, uploaded.url),
      client.set(`${USER_PHOTO_PUBID_PREFIX}${userId}`, uploaded.publicId),
    ]);

    // If user owns a claimed player handle, also mirror the photo onto their leaderboard card if none exists yet
    try {
      const claimRaw = await client.get(`gc:claimed:user:${userId}`);
      if (claimRaw) {
        const claim = JSON.parse(claimRaw);
        const slug = claim?.slug;
        if (slug) {
          const photoMap = await getJsonMap(PHOTO_HASH_KEY);
          if (!photoMap[slug]) {
            photoMap[slug] = uploaded.url;
            memoryPlayerPhotos.set(slug, uploaded.url);
            await client.set(PHOTO_HASH_KEY, JSON.stringify(photoMap), 'EX', 60 * 60 * 24 * 365);
            invalidateGrowthCache();
          }
        }
      }
    } catch {}

    return res.json({
      ok: true,
      photoUrl: uploaded.url,
      sizeKb: Math.max(1, Math.round(uploaded.bytes / 1024)),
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
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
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
      const parsed = JSON.parse(raw);
      if (parsed.status === 'pending') requests.push(parsed);
    }
    return res.json({ requests });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'Failed to load claim requests' });
  }
});

// POST /api/growth/claim-requests/:slug/review — admin approves or rejects a player handle claim
router.post('/claim-requests/:slug/review', authMiddleware, async (req, res) => {
  if ((req as any).user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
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

    await client.srem('gc:claimed:pending_set', slug);
    const rawPending = await client.get('gc:claimed:pending_list');
    if (rawPending) {
      const pSet = new Set<string>(JSON.parse(rawPending));
      pSet.delete(slug);
      await client.set('gc:claimed:pending_list', JSON.stringify(Array.from(pSet)), 'EX', TTL);
    }

    if (action === 'approve') {
      const updated = { ...record, status: 'verified', reviewedAt: new Date().toISOString() };
      await client.set(`gc:claimed:slug:${slug}`, JSON.stringify(updated), 'EX', TTL);
      await client.set(`gc:claimed:user:${record.userId}`, JSON.stringify(updated), 'EX', TTL);
      await client.sadd('gc:claimed:names_set', slug);
      await client.expire('gc:claimed:names_set', TTL);
    } else {
      await client.del(`gc:claimed:slug:${slug}`);
      await client.del(`gc:claimed:user:${record.userId}`);
      await client.srem('gc:claimed:names_set', slug);
      const rawList = await client.get('gc:claimed:names_list');
      if (rawList) {
        const set = new Set<string>(JSON.parse(rawList));
        set.delete(slug);
        await client.set('gc:claimed:names_list', JSON.stringify(Array.from(set)), 'EX', TTL);
      }
    }

    invalidateGrowthCache();
    return res.json({ success: true, slug, action });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'Failed to review claim' });
  }
});

export default router;
