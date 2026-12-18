import path from 'path';
import dotenv from 'dotenv';
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../.env'), override: true });

import http from 'http';
import express from 'express';
import jwt from 'jsonwebtoken';
import { generateExpressiveCommentary, type CommentaryMood } from './services/commentary';
import { textToSpeech, TTS_VOICES, DEFAULT_VOICE, isHindiVoice, normalizeMood } from './services/tts';
import { createRateLimiter } from './middleware/rateLimit';
import cors from 'cors';
import { Server } from 'socket.io';
import { v4 as uuidv4 } from 'uuid';
import { v2 as cloudinary } from 'cloudinary';
import authRoutes from './routes/auth';
import streamRoutes, { invalidateStreamsCache } from './routes/stream';
import matchRoutes, { invalidateMatchesCache } from './routes/matches';
import highlightRoutes, { invalidateHighlightsCache } from './routes/highlights';
import summaryRoutes from './routes/summaries';
import reelRoutes from './routes/reel';
import advertisementRoutes from './routes/advertisements';
import turfRoutes from './routes/turfs';
import teamRoutes from './routes/teams';
import scorerRoutes from './routes/scorers';
import myScorerRoutes from './routes/myScorers';
import tournamentRoutes from './routes/tournaments';
import adminNotificationRoutes from './routes/adminNotifications';
import adminHighlightRoutes from './routes/adminHighlights';
import reportRoutes from './routes/reports';
import moderationRoutes from './routes/moderation';
import auditLogRoutes from './routes/auditLogs';
import adminSettingsRoutes from './routes/adminSettings';
import { supabase } from './services/supabase';
import { getJwtSecret } from './services/jwtSecret';
import notificationRoutes from './routes/notifications';
import { initFirebase } from './notifications/fcm';
import { initNotificationQueue, enqueueNotification } from './notifications/queue';
import { startStreamHealthChecker } from './services/streamHealth';
import {
  setStreamEpoch, getStreamEpoch, clearStreamEpoch, isYouTubeUrl,
  isManualStreamEpoch, setStreamSyncDelay, getStreamSyncDelay,
  DEFAULT_YT_SYNC_DELAY_SEC,
} from './services/streamEpoch';
import { setSocketServer, onStreamCacheInvalidate } from './services/socketHub';
import {
  addMatchViewer,
  removeMatchViewer,
  getMatchViewerCount,
  getScorerLock,
  setScorerLock,
  releaseScorerLocksForSocket,
  getMatchPoll,
  voteMatchPoll,
  resetMatchPoll,
  extractYtVideoId,
  isDuplicateNotification,
} from './services/matchTelemetry';
import { spawnSync } from 'child_process';

initFirebase();
initNotificationQueue();

// CWE-117: sanitize any value before logging â€” strips newline/CR chars
const slog = (v: unknown): string => String(v ?? '').replace(/[\r\n]/g, '');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 4000;

const ALLOWED_ORIGINS = [
  process.env.WEB_URL,
  'http://localhost:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3000',
  ...(process.env.EXTRA_ORIGINS ? process.env.EXTRA_ORIGINS.split(',').map((s) => s.trim()) : []),
].filter(Boolean) as string[];

const isOriginAllowed = (origin: string | undefined): boolean => {
  if (!origin) return true;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  if (origin.endsWith('.run.app') || origin.endsWith('.vercel.app')) return true;
  return false;
};

const io = new Server({
  cors: {
    origin: (origin, cb) => cb(null, isOriginAllowed(origin)),
    methods: ['GET', 'POST'],
    credentials: true,
  },
  pingTimeout: 20000,
  pingInterval: 10000,
  transports: ['websocket', 'polling'],
});
setSocketServer(io);

// â”€â”€ Socket auth (P0) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Connections may carry a JWT in handshake.auth.token. Verified sockets
// get socket.data.user; anonymous connections stay as plain viewers.
// Admin-only socket events check the role + match ownership below.
interface SocketUser { id: string; email: string; role: string; matchId?: string; cameraKey?: string }
io.use((socket, next) => {
  const token = socket.handshake.auth?.token as string | undefined;
  if (token) {
    try {
      const payload = jwt.verify(token, getJwtSecret(), {
        algorithms: ['HS256'],
        issuer: 'cricket-live',
        audience: 'cricket-live-client',
      }) as SocketUser & { matchId?: string; cameraKey?: string };
      // Co-streamer invite token: carries its own matchId + cameraKey binding
      if (payload.role === 'co-streamer') {
        payload.id = payload.id || `co-streamer:${payload.matchId || ''}`;
        payload.email = payload.email || '';
      }
      socket.data.user = payload;
    } catch { socket.data.user = null; }
  }
  next();
});
const isAdmin = (socket: { data: { user?: SocketUser | null } }) =>
  !!socket.data.user && socket.data.user.role === 'admin';

app.use(cors({
  origin: (origin, cb) => {
    if (isOriginAllowed(origin)) return cb(null, true);
    cb(new Error('Not allowed by CORS'));
  },
  credentials: true,
}));
app.use(express.json({ limit: '50kb' }));

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Cache middleware for GET routes
app.use((req, res, next) => {
  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'public, max-age=5, stale-while-revalidate=10');
  } else {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});

app.use('/api/auth', authRoutes);
app.use('/api/streams', streamRoutes);
app.use('/api/matches', matchRoutes);
app.use('/api/highlights', highlightRoutes);
app.use('/api/summaries', summaryRoutes);
app.use('/api/reel', reelRoutes);
app.use('/api/advertisements', advertisementRoutes);
app.use('/api/turfs', turfRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/admin/teams', teamRoutes);
app.use('/api/scorers', myScorerRoutes);
app.use('/api/admin/scorers', scorerRoutes);
app.use('/api/admin/tournaments', tournamentRoutes);
app.use('/api/admin/notifications', adminNotificationRoutes);
app.use('/api/admin/highlights', adminHighlightRoutes);
app.use('/api/admin/reports', reportRoutes);
app.use('/api/admin/moderation', moderationRoutes);
app.use('/api/admin/audit-logs', auditLogRoutes);
app.use('/api/admin/settings', adminSettingsRoutes);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

const ttsRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 45,
  keyPrefix: 'tts',
  message: 'Too many commentary audio requests, please slow down.',
});

const SAMPLE_LINES: Record<CommentaryMood, { en: string; hi: string }> = {
  six: {
    en: 'MASSIVE SIX! Clean strike high over long-on — that has sailed straight into the crowd!',
    hi: 'ग़ज़ब का छक्का! वाह क्या शॉट मारा है — गेंद सीधा दर्शकों के बीच स्टैंड्स में!',
  },
  wicket: {
    en: 'BOWLED HIM! Timber disturbed and the whole stadium erupts — huge breakthrough!',
    hi: 'ख़त्म! सीधा स्टंप्स बिखेर दिए — कमाल की गेंदबाज़ी, बड़ा विकेट मिल गया!',
  },
  four: {
    en: 'CRACKING FOUR! Pierces the gap like a bullet — pure timing to the boundary!',
    hi: 'कमाल का चौका! बेहतरीन टाइमिंग — गेंद सीधा बाउंड्री लाइन के पार!',
  },
  clutch: {
    en: 'Final over tension! Every single run is gold here — bowler charges in!',
    hi: 'साँसें थाम देने वाला पल! आख़िरी ओवर का रोमांच — हर गेंद पर मैच पलट सकता है!',
  },
  steady: {
    en: 'Good disciplined bowling, rotated smartly into the gap for a quick single.',
    hi: 'समझदारी भरा सिंगल! बढ़िया रनिंग बिटवीन द विकेट्स, स्ट्राइक रोटेट कर ली है।',
  },
};

app.get('/api/commentary/voices', (_req, res) => {
  res.json({
    voices: TTS_VOICES,
    defaultVoice: DEFAULT_VOICE,
    moods: ['steady', 'four', 'six', 'wicket', 'clutch'],
  });
});

// Expressive voice sample endpoint — lets spectators audition Hindi/English voices live
app.get('/api/commentary/sample.mp3', ttsRateLimiter, async (req, res) => {
  const requestedVoice = typeof req.query.voice === 'string' && TTS_VOICES[req.query.voice]
    ? req.query.voice
    : 'hi-IN-MadhurNeural';
  const mood = normalizeMood(req.query.mood || 'six');
  const lang = req.query.lang === 'en' ? 'en' : (req.query.lang === 'hi' || isHindiVoice(requestedVoice) ? 'hi' : 'en');
  const text = SAMPLE_LINES[mood][lang];

  try {
    const buf = await textToSpeech(text, requestedVoice, mood);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', buf.length);
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.end(buf);
  } catch {
    return res.status(503).json({ error: 'Voice synthesis temporarily unavailable' });
  }
});

// Commentary audio endpoint — serves latest MP3 for a match
// Optional ?voice=&lang=&mood= lets viewers hear expressive Hindi or English voices on-demand
app.get('/commentary/:matchId/audio.mp3', ttsRateLimiter, async (req, res) => {
  const matchId = req.params.matchId;
  if (!matchId || matchId.length > 80) return res.status(400).end();

  const requestedVoice = typeof req.query.voice === 'string' && TTS_VOICES[req.query.voice] ? req.query.voice : null;
  const serverVoice = commentaryVoice.get(matchId) ?? DEFAULT_VOICE;
  const activeVoice = requestedVoice ?? serverVoice;
  const requestedLang = req.query.lang === 'hi' ? 'hi' : (req.query.lang === 'en' ? 'en' : null);
  const effectiveLang = requestedLang ?? (isHindiVoice(activeVoice) ? 'hi' : 'en');

  const bilingual = commentaryBilingualCache.get(matchId);
  const cachedMood = bilingual?.mood ?? 'steady';
  const activeMood = req.query.mood ? normalizeMood(req.query.mood) : cachedMood;

  const targetText = bilingual
    ? (effectiveLang === 'hi' ? bilingual.hi : bilingual.en)
    : commentaryTextCache.get(matchId);

  if (!requestedVoice && !requestedLang && !req.query.mood) {
    const buf = commentaryAudioCache.get(matchId);
    if (buf) {
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', buf.length);
      res.setHeader('Cache-Control', 'no-store');
      return res.end(buf);
    }
  }

  if (!targetText) return res.status(404).end();
  try {
    const buf = await textToSpeech(targetText, activeVoice, activeMood);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', buf.length);
    res.setHeader('Cache-Control', 'no-store');
    return res.end(buf);
  } catch {
    return res.status(503).end();
  }
});

// ── Full IPL-style + Event-Sourced score structure ──
export interface MatchScore {
  battingTeam: string;
  bowlingTeam: string;
  battingSide?: 'home' | 'away';
  runs: number;
  wickets: number;
  overs: number;
  legalBalls?: number;
  totalOvers: number;
  maxWickets?: number;
  lastManBats?: boolean;
  matchType: string;
  inning: number;
  target: number | null;
  // Batsmen
  batter1Name: string; batter1Runs: number; batter1Balls: number; batter1Fours: number; batter1Sixes: number; batter1Retired?: boolean;
  batter2Name: string; batter2Runs: number; batter2Balls: number; batter2Fours: number; batter2Sixes: number; batter2Retired?: boolean;
  // Bowler
  bowlerName: string; bowlerOvers: number; bowlerRuns: number; bowlerWickets: number;
  // Ball by ball
  lastBalls: string[];
  // Stats
  crr: number;
  rrr: number;
  partnership: number;
  partnershipBalls: number;
  last5OversRuns: number;
  // Extra info & event-sourced state
  lastWicket: string;
  tossInfo: string;
  isFreeHit?: boolean;
  pendingBatterSlot?: 1 | 2 | null;
  awaitingNewBowler?: boolean;
  inningsComplete?: boolean;
  matchComplete?: boolean;
  resultText?: string;
  innings1Score?: number | null;
  innings1Wickets?: number | null;
  innings1Overs?: number | null;
  innings1LegalBalls?: number | null;
  innings1Team?: string | null;
  battingCard?: any[];
  bowlingCard?: any[];
  innings1BattingCard?: any[];
  innings1BowlingCard?: any[];
  ballEvents?: any[];
  lastBallText?: string;
  lastEventType?: string;
  lastEventBy?: string;
  seq: number;
}

const defaultScore = (): MatchScore => ({
  battingTeam: '', bowlingTeam: '', battingSide: 'home',
  runs: 0, wickets: 0, overs: 0, legalBalls: 0, totalOvers: 20,
  matchType: 'T20', inning: 1, target: null,
  batter1Name: '', batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0,
  batter2Name: '', batter2Runs: 0, batter2Balls: 0, batter2Fours: 0, batter2Sixes: 0,
  bowlerName: '', bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0,
  lastBalls: [],
  crr: 0, rrr: 0,
  partnership: 0, partnershipBalls: 0,
  last5OversRuns: 0,
  lastWicket: '', tossInfo: '',
  isFreeHit: false,
  pendingBatterSlot: null,
  awaitingNewBowler: false,
  inningsComplete: false,
  matchComplete: false,
  resultText: '',
  seq: 0,
});

function oversToLegalBallsServer(overs: number): number {
  if (!Number.isFinite(overs) || overs <= 0) return 0;
  const completed = Math.floor(overs + 1e-9);
  const partial = Math.round((overs - completed) * 10);
  return completed * 6 + Math.min(5, Math.max(0, partial));
}

function legalBallsToOversServer(balls: number): number {
  const safe = Math.max(0, Math.floor(balls));
  return Math.floor(safe / 6) + (safe % 6) / 10;
}

const matchScores = new Map<string, MatchScore>();
// Per-match timeline of score snapshots tagged with YT stream seconds (for auto sync)
const matchScoreTimeline = new Map<string, { ytSeconds: number; scoredAt: number; score: MatchScore }[]>();
const chatHistory = new Map<string, Array<{ id: string; username: string; message: string; created_at: string }>>();

// Commentary state — per match (bounded caches prevent long-running memory bloat)
const commentaryEnabled = new Map<string, boolean>();
const commentaryBusy = new Map<string, boolean>(); // per-match lock
const commentaryVoice = new Map<string, string>(); // per-match selected voice

const commentaryAudioCache = new Map<string, Buffer>();
const commentaryTextCache = new Map<string, string>();
const commentaryBilingualCache = new Map<string, { en: string; hi: string; mood: CommentaryMood }>();

// Cached ball_history + single-flight per match so 5L concurrent viewers joining don't stampede DB
const ballHistoryCache = new Map<string, { rows: any[]; ts: number }>();
const inflightBallHistory = new Map<string, Promise<any[]>>();
const BALL_HISTORY_TTL_MS = 4000;

function invalidateBallHistoryCache(matchId: string) {
  ballHistoryCache.delete(matchId);
}

async function getCachedBallHistory(matchId: string): Promise<any[]> {
  const hit = ballHistoryCache.get(matchId);
  if (hit && Date.now() - hit.ts < BALL_HISTORY_TTL_MS) return hit.rows;
  let pending = inflightBallHistory.get(matchId);
  if (!pending) {
    pending = (async () => {
      const { data } = await supabase
        .from('ball_history')
        .select('inning, over_label, ball, bowler_name, batter1_name, batter1_runs, batter2_name, batter2_runs')
        .eq('match_id', matchId)
        .order('created_at', { ascending: true });
      const mapped = (data || []).map((r: any) => ({
        inning: r.inning,
        overLabel: r.over_label,
        ball: r.ball,
        bowler: r.bowler_name,
        batter1: r.batter1_name,
        batter1Runs: r.batter1_runs,
        batter2: r.batter2_name,
        batter2Runs: r.batter2_runs,
      }));
      setBoundedMap(ballHistoryCache, matchId, { rows: mapped, ts: Date.now() }, 150);
      return mapped;
    })().finally(() => {
      inflightBallHistory.delete(matchId);
    });
    inflightBallHistory.set(matchId, pending);
  }
  return pending;
}

// Coalesced viewer-count broadcast flush: turns O(N^2) viewer join/leave storms into O(1) every 2s
const dirtyViewerMatches = new Set<string>();
function scheduleViewerBroadcast(matchId: string) {
  if (matchId) dirtyViewerMatches.add(matchId);
}
setInterval(() => {
  if (dirtyViewerMatches.size === 0) return;
  for (const matchId of dirtyViewerMatches) {
    io.to(`match:${matchId}`).emit('viewers', getMatchViewerCount(matchId));
  }
  dirtyViewerMatches.clear();
}, 2000).unref();

function setBoundedMap<K, V>(map: Map<K, V>, key: K, val: V, max = 150) {
  if (map.has(key)) map.delete(key);
  map.set(key, val);
  while (map.size > max) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

async function loadChatHistory(matchId: string) {
  if (chatHistory.has(matchId)) return;
  const { data } = await supabase
    .from('chat_messages')
    .select('id, username, message, created_at')
    .eq('match_id', matchId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (data && data.length > 0) {
    chatHistory.set(matchId, data.reverse());
  } else {
    chatHistory.set(matchId, []);
  }
}

// â”€â”€ Challenge Chat (global room) â”€â”€
interface ChallengeMsg { id: string; username: string; teamName: string; location: string; lat: number | null; lng: number | null; message: string; type: 'challenge' | 'chat'; created_at: string; }
const challengeHistory: ChallengeMsg[] = [];

export interface Highlight {
  id: string;
  type: '4' | '6' | 'W' | 'NB' | 'WD';
  label: string;
  ytVideoId: string;
  ytSeconds: number;
  batter: string;
  /** WebRTC highlight clip ka public URL (Supabase storage highlight-clips bucket) */
  created_at: string;
}


export interface MatchSummary {
  matchId: string;
  matchTitle: string;
  score: MatchScore;
  highlights: Highlight[];
  createdAt: string;
}

const matchHighlights = new Map<string, Highlight[]>();
const matchSummaries = new Map<string, MatchSummary[]>();

function getHighlights(matchId: string) {
  if (!matchHighlights.has(matchId)) matchHighlights.set(matchId, []);
  return matchHighlights.get(matchId)!;
}

function getScore(matchId: string) {
  if (!matchScores.has(matchId)) matchScores.set(matchId, defaultScore());
  return matchScores.get(matchId)!;
}

function getChatHistory(matchId: string) {
  if (!chatHistory.has(matchId)) chatHistory.set(matchId, []);
  return chatHistory.get(matchId)!;
}

// Per-match viewer tracking delegated to matchTelemetry (shared with /api/admin/reports)
function getViewerCount(matchId: string) {
  return getMatchViewerCount(matchId);
}

function addViewer(matchId: string, socketId: string) {
  addMatchViewer(matchId, socketId);
}

function removeViewer(matchId: string, socketId: string) {
  removeMatchViewer(matchId, socketId);
}

// â”€â”€ WebRTC gully mode (P2P mesh, server is signaling-only) â”€â”€
// Media flows admin/co-streamer phones â†” viewers directly; Railway relays
// only SDP/ICE. Mesh hard-cap protects the publisher's upload (â‰ˆ2 Mbps/viewer).
const WEBRTC_MAX_VIEWERS = 8;
// composite key `matchId|cameraKey` â†’ publisher socketId (one publisher per camera)
const webrtcPublishers = new Map<string, string>();
// composite key â†’ Set of attached viewer socketIds (negotiated or waiting)
const webrtcAttached = new Map<string, Set<string>>();

function webrtcPubKey(matchId: string, cameraKey: unknown): string {
  const cam = typeof cameraKey === 'string' && cameraKey.trim() ? cameraKey.trim().replace(/[|:]/g, '_') : '__default__';
  return `${matchId}|${cam}`;
}

function getAttachedCount(pubKey: string) {
  return webrtcAttached.get(pubKey)?.size ?? 0;
}

function addAttachedViewer(pubKey: string, socketId: string) {
  if (!webrtcAttached.has(pubKey)) webrtcAttached.set(pubKey, new Set());
  webrtcAttached.get(pubKey)!.add(socketId);
}

function removeAttachedViewer(pubKey: string, socketId: string) {
  webrtcAttached.get(pubKey)?.delete(socketId);
  if (webrtcAttached.get(pubKey)?.size === 0) webrtcAttached.delete(pubKey);
}

// â”€â”€ Special moment detection â”€â”€
// Returns a notification payload only when something genuinely special happens.
// Returns null for ordinary balls â€” no notification sent.
function detectSpecialMoment(
  score: MatchScore,
  prev: MatchScore,
  ball: string
): { title: string; body: string } | null {
  const batter = score.batter1Name || score.batter2Name || 'Batter';
  const last3 = score.lastBalls.slice(-3);

  // â”€ SIXES â”€
  // Hat-trick of sixes: last 3 balls are all 6
  if (ball === '6' && last3.length === 3 && last3.every((b) => b === '6'))
    return { title: `ðŸ’¥ðŸ’¥ðŸ’¥ HAT-TRICK OF SIXES!`, body: `${batter} hits 3 sixes in a row! ${score.battingTeam} on fire!` };

  // â”€ FOURS â”€
  // Boundary burst: 3+ fours in last 5 balls
  if (ball === '4') {
    const foursInLast5 = score.lastBalls.slice(-5).filter((b) => b === '4').length;
    if (foursInLast5 >= 3)
      return { title: `ðŸ”¥ Boundary Burst!`, body: `${foursInLast5} fours in 5 balls by ${batter}!` };
  }

  // â”€ WICKETS â”€
  if (ball === 'W') {
    const w = score.wickets;
    // Hat-trick: 3 wickets in last 3 balls
    if (last3.every((b) => b === 'W'))
      return { title: `ðŸŽ“ðŸŽ“ðŸŽ“ HAT-TRICK!`, body: `${score.bowlerName || 'Bowler'} takes 3 wickets in 3 balls!` };
    // 5-wicket haul
    if (score.bowlerWickets === 5)
      return { title: `ðŸŒŸ 5-Wicket Haul!`, body: `${score.bowlerName || 'Bowler'} takes 5 wickets!` };
    // Tail-end collapse: 8th, 9th, 10th wicket
    if (w >= 8)
      return { title: `âš¡ Wicket #${w}!`, body: `${score.battingTeam} in deep trouble at ${score.runs}/${w}` };
  }

  // â”€ RUN MILESTONES â”€
  // Team century / 150 / 200
  const prevRuns = prev.runs;
  const currRuns = score.runs;
  for (const milestone of [50, 100, 150, 200, 250]) {
    if (prevRuns < milestone && currRuns >= milestone)
      return { title: `ðŸŽ‰ ${score.battingTeam} ${milestone}!`, body: `${score.battingTeam} reach ${milestone} runs in ${score.overs} overs` };
  }

  // Halfway point in T20 (10 overs)
  if (score.matchType === 'T20' && prev.overs < 10 && score.overs >= 10)
    return { title: `â±ï¸ Halfway!`, body: `${score.battingTeam} at ${score.runs}/${score.wickets} after 10 overs` };

  return null;
}

// â”€â”€ Live score persistence (P2) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Persists the in-memory MatchScore into matches.live_score on every
// score:update, and re-seeds the RAM map from live matches at boot so a
// restart mid-innings no longer wipes the scoreboard.
async function persistLiveScore(matchId: string, score: MatchScore, opts?: { await?: boolean }) {
  const q = supabase.from('matches').update({ live_score: score }).eq('id', matchId);
  if (opts?.await) {
    const { error } = await q;
    if (error) console.error('live_score persist error:', error.message);
    return;
  }
  void q.then(({ error }) => { if (error) console.error('live_score persist error:', error.message); });
}
async function flushLiveScores(reason: string) {
  const entries = Array.from(matchScores.entries());
  console.log(`[Shutdown] flushing ${entries.length} live scores (${reason})`);
  await Promise.allSettled(entries.map(([id, score]) => persistLiveScore(id, score, { await: true })));
}
async function seedLiveScoresFromDb() {
  const { data, error } = await supabase
    .from('matches')
    .select('id, live_score')
    .eq('status', 'live');
  if (error) { console.error('live_score seed error:', error.message); return; }
  for (const row of data || []) {
    if (row.live_score && typeof row.live_score === 'object' && Object.keys(row.live_score).length > 0) {
      matchScores.set(row.id, { ...defaultScore(), ...row.live_score });
      console.log('Seeded live score from DB for match:', slog(row.id));
    }
  }
}

const activeStreamUrlCache = new Map<string, { url: string; ts: number }>();
const STREAM_URL_CACHE_TTL_MS = 15_000;
onStreamCacheInvalidate((matchId) => {
  activeStreamUrlCache.delete(matchId);
  invalidateStreamsCache(matchId);
});

async function getActiveStreamUrl(matchId: string): Promise<string> {
  if (!matchId) return '';
  const hit = activeStreamUrlCache.get(matchId);
  if (hit && Date.now() - hit.ts < STREAM_URL_CACHE_TTL_MS) return hit.url;
  const { data } = await supabase
    .from('streams')
    .select('hls_url')
    .eq('match_id', matchId)
    .eq('is_active', true)
    .limit(1);
  const url = data?.[0]?.hls_url || '';
  activeStreamUrlCache.set(matchId, { url, ts: Date.now() });
  return url;
}

io.on('connection', (socket) => {
  if (process.env.NODE_ENV !== 'production') console.log('Client connected:', slog(socket.id));

  // Track which match this socket is viewing
  let currentMatchId: string | null = null;

  const joinedMatches = new Set<string>();

  // Admin match ownership — verified once per (socket, matchId), cached after
  const ownChecked = new Set<string>();
  const ownsMatch = async (matchId: string): Promise<boolean> => {
    if (ownChecked.has(matchId)) return true;
    const { data } = await supabase.from('matches').select('created_by').eq('id', matchId).single();
    const ok = !!data && data.created_by === socket.data.user?.id;
    if (ok) ownChecked.add(matchId);
    return ok;
  };

  // Assigned scorer access — lets an invited scorer control score for their match.
  const scorerChecked = new Set<string>();
  const canScoreMatch = async (matchId: string): Promise<boolean> => {
    if (isAdmin(socket) && (await ownsMatch(matchId))) return true;
    if (scorerChecked.has(matchId)) return true;
    const email = String(socket.data.user?.email || '').toLowerCase();
    if (!email) return false;
    const { data } = await supabase
      .from('scorers')
      .select('id')
      .eq('match_id', matchId)
      .eq('is_active', true)
      .ilike('email', email)
      .limit(1);
    const ok = Array.isArray(data) && data.length > 0;
    if (ok) scorerChecked.add(matchId);
    return ok;
  };

  // Lightweight multi-match score subscription (1 socket, 0 DB queries) for /home and /matches
  socket.on('subscribe:scores', (matchIds: string[]) => {
    if (!Array.isArray(matchIds)) return;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const batch: Record<string, MatchScore> = {};
    for (const rawId of matchIds.slice(0, 50)) {
      if (typeof rawId !== 'string' || !uuidRegex.test(rawId)) continue;
      socket.join(`scores:${rawId}`);
      batch[rawId] = getScore(rawId);
    }
    socket.emit('scores:batch', batch);
  });

  const emitLockStatus = (matchId: string, targetSocket?: typeof socket) => {
    const lock = getScorerLock(matchId);
    const active = lock && io.sockets.sockets.has(lock.socketId) ? lock : null;
    const payload = active
      ? {
          matchId,
          locked: true,
          holderSocketId: active.socketId,
          holderEmail: active.email,
          holderName: active.name,
          claimedAt: active.claimedAt,
        }
      : {
          matchId,
          locked: false,
          holderSocketId: null,
          holderEmail: '',
          holderName: '',
          claimedAt: null,
        };
    if (targetSocket) targetSocket.emit('scorer:lock:status', payload);
    else io.to(`match:${matchId}`).emit('scorer:lock:status', payload);
  };

  socket.on('scorer:claim', async ({ matchId }: { matchId: string }) => {
    if (!matchId || !(await canScoreMatch(matchId))) return;
    const existing = getScorerLock(matchId);
    const alive = existing && io.sockets.sockets.has(existing.socketId);
    if (!alive || existing.socketId === socket.id) {
      setScorerLock(matchId, {
        socketId: socket.id,
        userId: socket.data.user?.id || socket.id,
        email: socket.data.user?.email || 'Organiser',
        name: socket.data.user?.email?.split('@')[0] || 'Organiser',
        claimedAt: Date.now(),
      });
      emitLockStatus(matchId);
    } else {
      emitLockStatus(matchId, socket);
    }
  });

  socket.on('scorer:takeover', async ({ matchId }: { matchId: string }) => {
    if (!matchId || !(await canScoreMatch(matchId))) return;
    setScorerLock(matchId, {
      socketId: socket.id,
      userId: socket.data.user?.id || socket.id,
      email: socket.data.user?.email || 'Organiser',
      name: socket.data.user?.email?.split('@')[0] || 'Organiser',
      claimedAt: Date.now(),
    });
    emitLockStatus(matchId);
  });

  socket.on('poll:vote', ({ matchId, side, voterId }: { matchId: string; side: 'home' | 'away'; voterId?: string }) => {
    if (!matchId || (side !== 'home' && side !== 'away')) return;
    const key = String(voterId || socket.data.user?.id || socket.id).slice(0, 80);
    const state = voteMatchPoll(matchId, key, side);
    io.to(`match:${matchId}`).emit('poll:state', { matchId, ...state });
  });

  let lastReactionTime = 0;
  socket.on('match:reaction', ({ matchId, emoji }: { matchId: string; emoji: string }) => {
    if (!matchId || typeof emoji !== 'string') return;
    const now = Date.now();
    if (now - lastReactionTime < 600) return;
    lastReactionTime = now;
    const allowedEmoji = ['🔥', '🏏', '👏', '😮', '💥', '🎉'];
    if (!allowedEmoji.includes(emoji)) return;
    io.to(`match:${matchId}`).emit('match:reaction', { matchId, emoji, id: uuidv4() });
  });

  socket.on('join:match', async (matchId: string) => {
    socket.join(`match:${matchId}`);
    // Send stream epoch & YT timeline if active stream exists
    try {
      const sUrl = await getActiveStreamUrl(matchId);
      const ytVideoId = extractYtVideoId(sUrl);
      if (sUrl && isYouTubeUrl(sUrl)) {
        const delaySec = await getStreamSyncDelay(sUrl);
        let ep = await getStreamEpoch(sUrl);
        if (!ep) {
          ep = Date.now() - delaySec * 1000;
          await setStreamEpoch(sUrl, ep, { manual: false });
        }
        const tl = matchScoreTimeline.get(matchId) || [];
        socket.emit('score:sync-mode', { matchId, mode: 'yt' });
        socket.emit('score:timeline', { matchId, events: tl.slice(-200), epochMs: ep || null, delaySec });
        socket.emit('stream:epoch', {
          epochMs: ep,
          url: sUrl,
          ytVideoId,
          delaySec,
          epochSeconds: ep ? Math.floor((Date.now() - ep) / 1000) : 0,
        });
      }
    } catch {}
    // Always send authoritative current score, poll state, and scorer lock status (essential on reconnect)
    socket.emit('score', getScore(matchId));
    socket.emit('poll:state', { matchId, ...getMatchPoll(matchId) });
    emitLockStatus(matchId, socket);
    // Only send chat history once per socket per match - prevents duplicate on reconnect
    if (!joinedMatches.has(matchId)) {
      joinedMatches.add(matchId);
      await loadChatHistory(matchId);
      socket.emit('chat:history', getChatHistory(matchId).slice(-50));
    }
    // Send cached/coalesced ball history so late joiners see complete history without DB stampedes
    try {
      const historyRows = await getCachedBallHistory(matchId);
      socket.emit('score:history', historyRows);
    } catch { /* ignore transient history fetch failure */ }
  });

  // Separate viewer tracking — batchedfan-out avoids O(N^2) broadcast storms under high viewer load
  socket.on('viewer:join', (matchId: string) => {
    if (!matchId || typeof matchId !== 'string') return;
    if (currentMatchId && currentMatchId !== matchId) {
      removeViewer(currentMatchId, socket.id);
      scheduleViewerBroadcast(currentMatchId);
    }
    currentMatchId = matchId;
    const count = addViewer(matchId, socket.id);
    socket.emit('viewers', count);
    scheduleViewerBroadcast(matchId);
  });

  socket.on('viewer:leave', (matchId: string) => {
    if (!matchId || typeof matchId !== 'string') return;
    removeViewer(matchId, socket.id);
    if (currentMatchId === matchId) currentMatchId = null;
    scheduleViewerBroadcast(matchId);
  });

  // Rate limiting â€” max 1 message per second per socket
  let lastMsgTime = 0;
  let lastScoreTime = 0;
  const seenScoreEvents = new Map<string, number>();
  socket.on('chat:send', async ({ matchId, message, username }: { matchId: string; message: string; username: string }) => {
    if (!message?.trim() || !matchId) return;
    const now = Date.now();
    if (now - lastMsgTime < 1000) return; // drop silently
    lastMsgTime = now;
    const msg = { id: uuidv4(), username: (username || 'Guest').slice(0, 30), message: message.trim().slice(0, 200), created_at: new Date().toISOString() };
    const history = getChatHistory(matchId);
    history.push(msg);
    if (history.length > 200) history.shift();
    io.to(`match:${matchId}`).emit('chat:message', msg);
    // Persist to DB
    supabase.from('chat_messages').insert({
      id: msg.id,
      match_id: matchId,
      username: msg.username,
      message: msg.message,
      created_at: msg.created_at,
    }).then(({ error }) => { if (error) console.error('chat:send persist error:', error.message); });
  });

  // Admin or assigned scorer — full score update (event-sourced compatible, monotonic seq, no 120ms drop)
  socket.on('score:update', async ({ matchId, score, isUndo }: { matchId: string; score: Partial<MatchScore> & { clientEventId?: string }; isUndo?: boolean }) => {
    const nowScoreTs = Date.now();
    const clientEventId = typeof (score as any)?.clientEventId === 'string' ? String((score as any).clientEventId).slice(0, 80) : '';
    if (clientEventId) {
      const seenKey = matchId + ':' + clientEventId;
      const prevSeen = seenScoreEvents.get(seenKey);
      if (prevSeen && nowScoreTs - prevSeen < 10 * 60 * 1000) return;
      seenScoreEvents.set(seenKey, nowScoreTs);
      if (seenScoreEvents.size > 5000) {
        for (const [k, ts] of seenScoreEvents) { if (nowScoreTs - ts > 10 * 60 * 1000) seenScoreEvents.delete(k); }
      }
    }
    if (!(await canScoreMatch(matchId))) {
      console.warn('score:update rejected — not authorised:', slog(socket.id), slog(matchId));
      socket.emit('score:error', { matchId, code: 'forbidden', message: 'Not authorised to score this match' });
      return;
    }
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) {
      console.error('score:update — invalid matchId:', matchId);
      return;
    }
    if (!score || typeof score !== 'object' || Array.isArray(score)) return;

    // Single Active Scorer Lock guard — prevents two devices from overwriting each other
    const activeLock = getScorerLock(matchId);
    if (activeLock && activeLock.socketId !== socket.id && io.sockets.sockets.has(activeLock.socketId)) {
      socket.emit('score:error', {
        matchId,
        code: 'locked_by_other',
        message: `${activeLock.email || 'Another scorer'} is currently scoring this match. Click Take Over to claim control.`,
        holderEmail: activeLock.email,
        holderName: activeLock.name,
      });
      emitLockStatus(matchId, socket);
      return;
    }
    if (!activeLock || !io.sockets.sockets.has(activeLock.socketId)) {
      setScorerLock(matchId, {
        socketId: socket.id,
        userId: socket.data.user?.id || socket.id,
        email: socket.data.user?.email || 'Organiser',
        name: socket.data.user?.email?.split('@')[0] || 'Organiser',
        claimedAt: nowScoreTs,
      });
      emitLockStatus(matchId);
    }

    const current = getScore(matchId);
    const allowed: (keyof MatchScore)[] = [
      'battingTeam','bowlingTeam','battingSide','runs','wickets','overs','legalBalls','totalOvers','maxWickets','lastManBats','matchType','inning','target',
      'batter1Name','batter1Runs','batter1Balls','batter1Fours','batter1Sixes','batter1Retired',
      'batter2Name','batter2Runs','batter2Balls','batter2Fours','batter2Sixes','batter2Retired',
      'bowlerName','bowlerOvers','bowlerRuns','bowlerWickets',
      'lastBalls','crr','rrr','partnership','partnershipBalls','last5OversRuns','lastWicket','tossInfo',
      'isFreeHit','pendingBatterSlot','awaitingNewBowler','inningsComplete','matchComplete','resultText',
      'innings1Score','innings1Wickets','innings1Overs','innings1LegalBalls','innings1Team',
      'battingCard','bowlingCard','innings1BattingCard','innings1BowlingCard','ballEvents',
      'lastBallText','lastEventType','lastEventBy'
    ];
    const incoming: Partial<MatchScore> = {};
    for (const k of allowed) {
      if ((score as any)[k] !== undefined) (incoming as any)[k] = (score as any)[k];
    }
    const num = (v: any, def: number, min: number, max: number) => {
      const n = typeof v === 'number' ? v : Number(v);
      if (!Number.isFinite(n)) return def;
      return Math.min(max, Math.max(min, n));
    };
    const str = (v: any, def: string, max = 60) => typeof v === 'string' ? v.slice(0, max) : def;
    const updated: MatchScore = { ...current, ...incoming };
    updated.battingTeam = str(updated.battingTeam, current.battingTeam, 60);
    updated.bowlingTeam = str(updated.bowlingTeam, current.bowlingTeam, 60);
    updated.battingSide = updated.battingSide === 'away' ? 'away' : 'home';
    updated.matchType = str(updated.matchType, current.matchType, 30);
    updated.batter1Name = str(updated.batter1Name, current.batter1Name, 60);
    updated.batter2Name = str(updated.batter2Name, current.batter2Name, 60);
    updated.bowlerName = str(updated.bowlerName, current.bowlerName, 60);
    updated.lastWicket = str(updated.lastWicket, current.lastWicket, 140);
    updated.tossInfo = str(updated.tossInfo, current.tossInfo, 160);
    updated.resultText = str(updated.resultText || '', current.resultText || '', 180);
    updated.lastBallText = str(updated.lastBallText || '', current.lastBallText || '', 220);
    updated.runs = Math.floor(num(updated.runs, current.runs, 0, 9999));
    updated.wickets = Math.floor(num(updated.wickets, current.wickets, 0, 15));
    updated.totalOvers = Math.floor(num(updated.totalOvers, current.totalOvers, 1, 99));
    updated.inning = (updated.inning === 2 ? 2 : 1);
    updated.target = updated.target == null ? null : Math.floor(num(updated.target, current.target ?? 0, 1, 99999));
    updated.batter1Runs = Math.floor(num(updated.batter1Runs, current.batter1Runs, 0, 9999));
    updated.batter1Balls = Math.floor(num(updated.batter1Balls, current.batter1Balls, 0, 9999));
    updated.batter1Fours = Math.floor(num(updated.batter1Fours, current.batter1Fours, 0, 999));
    updated.batter1Sixes = Math.floor(num(updated.batter1Sixes, current.batter1Sixes, 0, 999));
    updated.batter2Runs = Math.floor(num(updated.batter2Runs, current.batter2Runs, 0, 9999));
    updated.batter2Balls = Math.floor(num(updated.batter2Balls, current.batter2Balls, 0, 9999));
    updated.batter2Fours = Math.floor(num(updated.batter2Fours, current.batter2Fours, 0, 999));
    updated.batter2Sixes = Math.floor(num(updated.batter2Sixes, current.batter2Sixes, 0, 999));
    updated.bowlerOvers = num(updated.bowlerOvers, current.bowlerOvers, 0, 99);
    updated.bowlerRuns = Math.floor(num(updated.bowlerRuns, current.bowlerRuns, 0, 9999));
    updated.bowlerWickets = Math.floor(num(updated.bowlerWickets, current.bowlerWickets, 0, 15));
    updated.partnership = Math.floor(num(updated.partnership, current.partnership, 0, 9999));
    updated.partnershipBalls = Math.floor(num(updated.partnershipBalls, current.partnershipBalls, 0, 9999));
    updated.last5OversRuns = Math.floor(num(updated.last5OversRuns, current.last5OversRuns, 0, 9999));

    // Authoritative integer legalBalls → exact display overs, CRR, and RRR
    if (typeof incoming.legalBalls === 'number' && Number.isFinite(incoming.legalBalls)) {
      updated.legalBalls = Math.max(0, Math.floor(incoming.legalBalls));
      updated.overs = legalBallsToOversServer(updated.legalBalls);
    } else if (incoming.overs !== undefined) {
      updated.overs = num(incoming.overs, current.overs, 0, 99);
      updated.legalBalls = oversToLegalBallsServer(updated.overs);
    } else {
      updated.legalBalls = current.legalBalls ?? oversToLegalBallsServer(current.overs);
      updated.overs = legalBallsToOversServer(updated.legalBalls);
    }

    if (Array.isArray(updated.lastBalls)) {
      updated.lastBalls = updated.lastBalls.slice(-24).map((b: any) => String(b).slice(0, 12));
    } else {
      updated.lastBalls = current.lastBalls;
    }
    if (Array.isArray(updated.ballEvents) && updated.ballEvents.length > 600) {
      updated.ballEvents = updated.ballEvents.slice(-600);
    }

    // Server-authoritative monotonic seq — increments on EVERY accepted update
    updated.seq = (current.seq ?? 0) + 1;

    // Exact CRR & RRR from integer legalBalls (never divide by decimal cricket overs like 1.3!)
    const totalBalls = updated.legalBalls || 0;
    updated.crr = totalBalls > 0 ? parseFloat(((updated.runs * 6) / totalBalls).toFixed(2)) : 0;
    if (updated.target && updated.target > 0) {
      const ballsLeft = Math.max(0, updated.totalOvers * 6 - totalBalls);
      const runsNeeded = Math.max(0, updated.target - updated.runs);
      updated.rrr = runsNeeded === 0 ? 0 : ballsLeft > 0 ? parseFloat(((runsNeeded * 6) / ballsLeft).toFixed(2)) : 0;
    } else {
      updated.rrr = 0;
    }

    matchScores.set(matchId, updated);

    // Tag timeline event for optional YT Video Sync mode
    let scoreEvent: { ytSeconds: number; scoredAt: number; score: MatchScore } | null = null;
    let baselineEvent: { ytSeconds: number; scoredAt: number; score: MatchScore } | null = null;
    let isYtMatch = false;
    try {
      const streamUrl = await getActiveStreamUrl(matchId);
      if (streamUrl && isYouTubeUrl(streamUrl)) {
        isYtMatch = true;
        const delaySec = await getStreamSyncDelay(streamUrl);
        let epoch = await getStreamEpoch(streamUrl);
        if (!epoch) {
          epoch = Date.now() - delaySec * 1000;
          await setStreamEpoch(streamUrl, epoch, { manual: false });
        }
        const ytSeconds = Math.max(0, Math.floor((Date.now() - epoch) / 1000));
        const arr = matchScoreTimeline.get(matchId) || [];
        if (arr.length === 0) {
          baselineEvent = { ytSeconds: Math.max(0, ytSeconds - 1), scoredAt: Date.now() - 1000, score: { ...current } };
          arr.push(baselineEvent);
        }
        scoreEvent = { ytSeconds, scoredAt: Date.now(), score: { ...updated } };
        arr.push(scoreEvent);
        if (arr.length > 400) arr.splice(0, arr.length - 400);
        matchScoreTimeline.set(matchId, arr);
      }
    } catch (e) {
      console.error('[ScoreSync] yt sync tag failed:', (e as any)?.message || e);
    }

    // Broadcast live score IMMEDIATELY to all spectators & match list subscribers
    io.to(`match:${matchId}`).emit('score', updated);
    io.to(`scores:${matchId}`).emit('score:match', { matchId, score: updated });
    if (isYtMatch) io.to(`match:${matchId}`).emit('score:sync-mode', { matchId, mode: 'yt' });
    if (baselineEvent) io.to(`match:${matchId}`).emit('score:event', { matchId, ...baselineEvent });
    if (scoreEvent) io.to(`match:${matchId}`).emit('score:event', { matchId, ...scoreEvent });

    // Persist full live score so server restarts & reconnects recover exact state
    persistLiveScore(matchId, updated);

    // Handle UNDO cleanly: remove latest ball_history row & re-broadcast score:history
    if (isUndo) {
      void (async () => {
        try {
          const { data: latestRow } = await supabase
            .from('ball_history')
            .select('id')
            .eq('match_id', matchId)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (latestRow?.id) {
            await supabase.from('ball_history').delete().eq('id', latestRow.id);
          }
          const { data: refreshed } = await supabase
            .from('ball_history')
            .select('inning, over_label, ball, bowler_name, batter1_name, batter1_runs, batter2_name, batter2_runs')
            .eq('match_id', matchId)
            .order('created_at', { ascending: true });
          io.to(`match:${matchId}`).emit('score:history', (refreshed || []).map((r: any) => ({
            inning: r.inning,
            overLabel: r.over_label,
            ball: r.ball,
            bowler: r.bowler_name,
            batter1: r.batter1_name,
            batter1Runs: r.batter1_runs,
            batter2: r.batter2_name,
            batter2Runs: r.batter2_runs,
          })));
        } catch (err: any) {
          console.error('[Undo] ball_history rollback error:', err?.message || err);
        }
      })();
      return;
    }

    // Detect if a new ball was delivered (checks ballEvents length OR lastBalls change)
    const prevEventsLen = Array.isArray(current.ballEvents) ? current.ballEvents.length : 0;
    const nextEventsLen = Array.isArray(updated.ballEvents) ? updated.ballEvents.length : 0;
    const lastBallsChanged =
      score.lastBalls !== undefined &&
      JSON.stringify(updated.lastBalls) !== JSON.stringify(current.lastBalls);
    const isNewBallDelivery = (nextEventsLen > prevEventsLen && updated.lastEventType === 'ball') ||
      (lastBallsChanged && updated.lastBalls.length > 0 && (nextEventsLen === 0 || nextEventsLen >= prevEventsLen));

    if (isNewBallDelivery) {
      const { data: matchRow } = await supabase
        .from('matches')
        .select('title, status')
        .eq('id', matchId)
        .single();
      const matchTitle = matchRow?.title || 'Match';
      if (matchRow && matchRow.status !== 'live') {
        await supabase.from('matches').update({ status: 'live' }).eq('id', matchId);
        invalidateMatchesCache();
        if (!isDuplicateNotification(`match_started:${matchId}`, 120_000)) {
          enqueueNotification({ type: 'match_started', matchId, matchTitle });
        }
      }

      const newBall = updated.lastBalls[updated.lastBalls.length - 1];
      if (newBall) {
        const overLabel = Math.floor(Math.max(0, (updated.legalBalls || 1) - 1) / 6) + 1;
        invalidateBallHistoryCache(matchId);
        supabase.from('ball_history').insert({
          match_id: matchId,
          client_event_id: clientEventId || null,
          inning: updated.inning,
          over_label: overLabel,
          ball: newBall,
          bowler_name: updated.bowlerName || '',
          batter1_name: updated.batter1Name || '',
          batter1_runs: updated.batter1Runs || 0,
          batter2_name: updated.batter2Name || '',
          batter2_runs: updated.batter2Runs || 0,
        }).then(({ error }) => { if (error) console.error('ball_history insert error:', error.message); });

        // AI Commentary on ball delivery (dual EN + expressive Hindi/Hinglish + SSML prosody)
        if (commentaryEnabled.get(matchId) && !commentaryBusy.get(matchId)) {
          commentaryBusy.set(matchId, true);
          const snap = { ...updated };
          const voice = commentaryVoice.get(matchId) ?? DEFAULT_VOICE;
          const lang = isHindiVoice(voice) ? 'hi' : 'en';
          setImmediate(async () => {
            try {
              const result = await generateExpressiveCommentary({
                ball: newBall,
                batter: snap.batter1Name || 'Batter',
                bowler: snap.bowlerName || 'Bowler',
                runs: snap.runs, wickets: snap.wickets,
                overs: snap.overs, totalOvers: snap.totalOvers,
                battingTeam: snap.battingTeam, bowlingTeam: snap.bowlingTeam,
                inning: snap.inning, target: snap.target,
                crr: snap.crr, rrr: snap.rrr, lastBalls: snap.lastBalls,
              }, { lang });
              if (result.text) {
                const audioBuffer = await textToSpeech(result.text, voice, result.mood);
                setBoundedMap(commentaryTextCache, matchId, result.text, 150);
                setBoundedMap(commentaryBilingualCache, matchId, {
                  en: result.en,
                  hi: result.hi,
                  mood: result.mood,
                }, 150);
                setBoundedMap(commentaryAudioCache, matchId, audioBuffer, 80);
                const audioUrl = `/commentary/${matchId}/audio.mp3?t=${Date.now()}`;
                io.to(`match:${matchId}`).emit('commentary:audio', {
                  text: result.text,
                  textEn: result.en,
                  textHi: result.hi,
                  mood: result.mood,
                  lang: result.lang,
                  audioUrl,
                  matchId,
                });
              }
            } catch (e: any) {
              console.error('[CMT] error:', e?.message || e);
            } finally {
              commentaryBusy.set(matchId, false);
            }
          });
        }

        // Push notifications for wickets & boundaries
        if (updated.wickets > (current.wickets ?? 0)) {
          const lastBatter = updated.lastWicket || updated.batter1Name || updated.batter2Name || 'Batter';
          const moment = detectSpecialMoment(updated, current, 'W');
          if (moment) {
            enqueueNotification({ type: 'special_moment', matchId, matchTitle, title: moment.title, body: moment.body });
          } else {
            enqueueNotification({ type: 'wicket', matchId, matchTitle, batter: lastBatter, score: `${updated.runs}/${updated.wickets}` });
          }
        } else if (newBall === '6' || newBall === '4' || newBall === 'FH-6' || newBall === 'FH-4') {
          const baseBall = newBall.endsWith('6') ? '6' : '4';
          const batter = updated.batter1Name || updated.batter2Name || 'Batter';
          const moment = detectSpecialMoment(updated, current, baseBall);
          if (moment) {
            enqueueNotification({ type: 'special_moment', matchId, matchTitle, title: moment.title, body: moment.body });
          } else {
            enqueueNotification({ type: baseBall === '6' ? 'six' : 'four', matchId, matchTitle, batter });
          }
        }
      }
    }
  });

  // Admin — toggle AI commentary on/off for a match (role + ownership required)
  socket.on('commentary:toggle', async ({ matchId, enabled }: { matchId: string; enabled: boolean }) => {
    if (!isAdmin(socket) || !(await ownsMatch(matchId))) {
      console.warn('commentary:toggle rejected — not an authorised admin:', slog(socket.id), slog(matchId));
      return;
    }
    commentaryEnabled.set(matchId, !!enabled);
    const voice = commentaryVoice.get(matchId) ?? DEFAULT_VOICE;
    console.log(`[CMT] toggle matchId=${slog(matchId)} enabled=${!!enabled}`);
    io.to(`match:${matchId}`).emit('commentary:state', { enabled: !!enabled, voice, voices: TTS_VOICES });
  });

  socket.on('commentary:state:get', ({ matchId }: { matchId: string }) => {
    const state = commentaryEnabled.get(matchId) ?? false;
    const voice = commentaryVoice.get(matchId) ?? DEFAULT_VOICE;
    console.log(`[CMT] state:get matchId=${slog(matchId)} => ${state}`);
    socket.emit('commentary:state', { enabled: state, voice, voices: TTS_VOICES });
  });

  socket.on('commentary:voice:set', async ({ matchId, voice }: { matchId: string; voice: string }) => {
    if (!isAdmin(socket) || !(await ownsMatch(matchId))) {
      console.warn('commentary:voice:set rejected â€” not an authorised admin:', slog(socket.id), slog(matchId));
      return;
    }
    if (!TTS_VOICES[voice]) return;
    commentaryVoice.set(matchId, voice);
    console.log(`[CMT] voice set matchId=${slog(matchId)} voice=${slog(voice)}`);
    io.to(`match:${matchId}`).emit('commentary:state', { enabled: commentaryEnabled.get(matchId) ?? false, voice, voices: TTS_VOICES });
  });

  // Admin or assigned scorer — add highlight (save to DB + broadcast)
  socket.on('highlight:add', async ({ matchId, highlight }: { matchId: string; highlight: Highlight }) => {
    if (!(await canScoreMatch(matchId))) {
      console.warn('highlight:add rejected — not authorised:', slog(socket.id), slog(matchId));
      return;
    }
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) {
      console.error('highlight:add — invalid matchId:', matchId);
      return;
    }
    let ytSeconds = highlight.ytSeconds || 0;
    let ytVideoId = (highlight.ytVideoId || '').trim();
    const streamUrl = await getActiveStreamUrl(matchId);
    if (streamUrl) {
      if (!ytVideoId) ytVideoId = extractYtVideoId(streamUrl);
      const epoch = await getStreamEpoch(streamUrl);
      if (epoch) ytSeconds = Math.max(0, Math.floor((Date.now() - epoch) / 1000));
    }
    const { data } = await supabase.from('highlights').insert({
      match_id: matchId,
      type: highlight.type,
      label: highlight.label,
      yt_video_id: ytVideoId,
      yt_seconds: ytSeconds,
      batter: highlight.batter || '',
    }).select().single();
    const saved: Highlight = data ? {
      id: data.id, type: data.type, label: data.label,
      ytVideoId: data.yt_video_id, ytSeconds: data.yt_seconds,
      batter: data.batter, created_at: data.created_at,
    } : { ...highlight, ytVideoId, ytSeconds };
    invalidateHighlightsCache(matchId);
    const list = getHighlights(matchId);
    list.push(saved);
    if (list.length > 100) list.shift();
    io.to(`match:${matchId}`).emit('highlight:list', list);
  });

  // Admin or assigned scorer — edit a saved highlight
  socket.on('highlight:edit', async ({ matchId, id, patch }: { matchId: string; id: string; patch: { label?: string; yt_video_id?: string; yt_seconds?: number; batter?: string } }) => {
    if (!(await canScoreMatch(matchId))) {
      console.warn('highlight:edit rejected — not authorised:', slog(socket.id), slog(matchId));
      return;
    }
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId) || !id || !patch) return;
    const updates: Record<string, unknown> = {};
    if (patch.label !== undefined) updates.label = String(patch.label).slice(0, 120);
    if (patch.yt_video_id !== undefined) updates.yt_video_id = String(patch.yt_video_id).slice(0, 24);
    if (patch.yt_seconds !== undefined) updates.yt_seconds = Math.max(0, Math.round(patch.yt_seconds));
    if (patch.batter !== undefined) updates.batter = String(patch.batter).slice(0, 40);
    if (Object.keys(updates).length === 0) return;
    await supabase.from('highlights').update(updates).eq('id', id).eq('match_id', matchId);
    const { data } = await supabase
      .from('highlights')
      .select('id, type, label, yt_video_id, yt_seconds, batter , created_at')
      .eq('match_id', matchId)
      .order('created_at', { ascending: true });
    const list: Highlight[] = (data || []).map((h: any) => ({
      id: h.id, type: h.type, label: h.label,
      ytVideoId: h.yt_video_id, ytSeconds: h.yt_seconds,
      batter: h.batter, created_at: h.created_at,
    }));
    invalidateHighlightsCache(matchId);
    matchHighlights.set(matchId, list);
    io.to(`match:${matchId}`).emit('highlight:list', list);
  });

  // Admin or assigned scorer — delete a wrongly captured highlight
  socket.on('highlight:remove', async ({ matchId, id }: { matchId: string; id: string }) => {
    if (!(await canScoreMatch(matchId))) {
      console.warn('highlight:remove rejected — not authorised:', slog(socket.id), slog(matchId));
      return;
    }
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId) || !id) return;
    await supabase.from('highlights').delete().eq('id', id).eq('match_id', matchId);
    invalidateHighlightsCache(matchId);
    const list = getHighlights(matchId).filter((h) => h.id !== id);
    matchHighlights.set(matchId, list);
    io.to(`match:${matchId}`).emit('highlight:list', list);
  });

  socket.on('highlight:get', async ({ matchId }: { matchId: string }) => {
    const { data } = await supabase
      .from('highlights')
      .select('id, type, label, yt_video_id, yt_seconds, batter , created_at')
      .eq('match_id', matchId)
      .order('created_at', { ascending: true });
    const dbHighlights: Highlight[] = (data || []).map((h: any) => ({
      id: h.id, type: h.type, label: h.label,
      ytVideoId: h.yt_video_id, ytSeconds: h.yt_seconds,
      batter: h.batter, created_at: h.created_at,
    }));
    matchHighlights.set(matchId, dbHighlights);
    socket.emit('highlight:list', dbHighlights);
  });

  // Admin or assigned scorer — mark/sync stream epoch (supports forceReset for re-sync)
  socket.on('stream:mark-start', async ({ matchId, forceReset }: { matchId: string; forceReset?: boolean }) => {
    if (!(await canScoreMatch(matchId))) {
      console.warn('stream:mark-start rejected — not authorised:', slog(socket.id), slog(matchId));
      socket.emit('stream:epoch', { epochMs: null, url: '', ytVideoId: '', error: 'not_authorised' });
      return;
    }
    const url = await getActiveStreamUrl(matchId);
    if (!url) {
      socket.emit('stream:epoch', { epochMs: null, url: '', ytVideoId: '', error: 'no_active_stream' });
      return;
    }
    const ytVideoId = extractYtVideoId(url);
    const delaySec = await getStreamSyncDelay(url);
    const existing = await getStreamEpoch(url);
    const manual = await isManualStreamEpoch(url);
    if (existing && manual && !forceReset) {
      socket.emit('stream:epoch', {
        epochMs: existing, url, ytVideoId, alreadyRunning: true, delaySec,
        epochSeconds: Math.floor((Date.now() - existing) / 1000),
      });
      return;
    }
    const epoch = Date.now();
    await setStreamEpoch(url, epoch, { manual: true });
    console.log(`[StreamEpoch] marked match=${slog(matchId)} epoch=${epoch} forceReset=${!!forceReset}`);
    const payload = { epochMs: epoch, url, ytVideoId, epochSeconds: 0, delaySec };
    socket.emit('stream:epoch', payload);
    io.to(`match:${matchId}`).emit('stream:epoch', payload);
  });

  // Admin or scorer — set YouTube live stream broadcast delay (0-60s)
  socket.on('stream:sync-delay:set', async ({ matchId, delaySec }: { matchId: string; delaySec: number }) => {
    if (!(await canScoreMatch(matchId))) return;
    const url = await getActiveStreamUrl(matchId);
    if (!url) return;
    const ytVideoId = extractYtVideoId(url);
    const prevDelay = await getStreamSyncDelay(url);
    const nextDelay = await setStreamSyncDelay(url, Number(delaySec));
    const epoch = await getStreamEpoch(url);
    const manual = await isManualStreamEpoch(url);
    let updatedEpoch = epoch;
    if (epoch && !manual && prevDelay !== nextDelay) {
      updatedEpoch = epoch - (nextDelay - prevDelay) * 1000;
      await setStreamEpoch(url, updatedEpoch, { manual: false });
    }
    io.to(`match:${matchId}`).emit('stream:epoch', {
      epochMs: updatedEpoch,
      url,
      ytVideoId,
      delaySec: nextDelay,
      epochSeconds: updatedEpoch ? Math.floor((Date.now() - updatedEpoch) / 1000) : 0,
    });
  });

  // Admin or scorer — explicit re-mark (physical feed restart)
  socket.on('stream:epoch:clear', async ({ matchId }: { matchId: string }) => {
    if (!(await canScoreMatch(matchId))) {
      console.warn('stream:epoch:clear rejected — not authorised:', slog(socket.id), slog(matchId));
      return;
    }
    const url = await getActiveStreamUrl(matchId);
    const ytVideoId = extractYtVideoId(url);
    await clearStreamEpoch(url);
    const payload = { epochMs: null, url, ytVideoId, cleared: true };
    socket.emit('stream:epoch', payload);
    io.to(`match:${matchId}`).emit('stream:epoch', payload);
  });

  const epochSamples = (global as any).__gcEpochSamples || ((global as any).__gcEpochSamples = new Map<string, number[]>());
  socket.on('stream:time:report', async ({ matchId, ytSeconds, url: clientUrl }: { matchId: string; ytSeconds: number; url?: string }) => {
    try {
      if (!matchId || typeof ytSeconds !== 'number' || !isFinite(ytSeconds) || ytSeconds < 0) return;
      const url = clientUrl || await getActiveStreamUrl(matchId);
      if (!url || !isYouTubeUrl(url)) return;
      if (await isManualStreamEpoch(url)) return;
      const ytVideoId = extractYtVideoId(url);
      const delaySec = await getStreamSyncDelay(url);
      const implied = Date.now() - Math.floor((ytSeconds + delaySec) * 1000);
      const arr = epochSamples.get(url) || [];
      arr.push(implied);
      if (arr.length > 15) arr.shift();
      epochSamples.set(url, arr);
      if (arr.length < 2) return;
      const sorted = arr.slice().sort((a: number, b: number) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      const existing = await getStreamEpoch(url);
      if (!existing || Math.abs(existing - median) > 3000) {
        await setStreamEpoch(url, median, { manual: false });
        const epochSeconds = Math.floor((Date.now() - median) / 1000);
        io.to(`match:${matchId}`).emit('stream:epoch', { epochMs: median, url, ytVideoId, epochSeconds, delaySec, auto: true });
      }
    } catch {}
  });

  socket.on('stream:epoch:get', async ({ matchId }: { matchId: string }) => {
    const url = await getActiveStreamUrl(matchId);
    if (!url) {
      socket.emit('stream:epoch', { epochMs: null, url: '', ytVideoId: '', delaySec: DEFAULT_YT_SYNC_DELAY_SEC });
      return;
    }
    const ytVideoId = extractYtVideoId(url);
    const [epoch, delaySec] = await Promise.all([getStreamEpoch(url), getStreamSyncDelay(url)]);
    socket.emit('stream:epoch', epoch
      ? { epochMs: epoch, url, ytVideoId, delaySec, epochSeconds: Math.floor((Date.now() - epoch) / 1000) }
      : { epochMs: null, url, ytVideoId, delaySec });
  });

  // Admin â€” reset score for match (saves summary snapshot first; role +
  // ownership required; auto-marks the match completed per lifecycle)
  socket.on('score:reset', async ({ matchId, matchTitle }: { matchId: string; matchTitle?: string }) => {
    if (!(await canScoreMatch(matchId))) {
      console.warn('score:reset rejected â€” not authorised:', slog(socket.id), slog(matchId));
      return;
    }
    // Validate UUID before any DB operation
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) {
      console.error('score:reset â€” invalid matchId:', matchId);
      return;
    }
    const currentScore = getScore(matchId);
    let currentHighlights = [...getHighlights(matchId)];

    // If in-memory is empty, fetch from DB (handles server restart case)
    if (currentHighlights.length === 0) {
      const { data } = await supabase
        .from('highlights')
        .select('id, type, label, yt_video_id, yt_seconds, batter , created_at')
        .eq('match_id', matchId)
        .order('created_at', { ascending: true });
      if (data && data.length > 0) {
        currentHighlights = data.map((h: any) => ({
          id: h.id, type: h.type, label: h.label,
          ytVideoId: h.yt_video_id, ytSeconds: h.yt_seconds,
          batter: h.batter, created_at: h.created_at,
        }));
      }
    }
    if (currentHighlights.length > 0 || currentScore.runs > 0) {
      const createdAt = new Date().toISOString();
      const summary: MatchSummary = {
        matchId,
        matchTitle: matchTitle || 'Match',
        score: { ...currentScore },
        highlights: currentHighlights,
        createdAt,
      };
      // Persist to DB so summaries survive server restarts
      await supabase.from('match_summaries').insert({
        match_id: matchId,
        match_title: summary.matchTitle,
        score: summary.score,
        highlights: summary.highlights,
        created_at: createdAt,
      });
      const list = matchSummaries.get(matchId) || [];
      list.push(summary);
      matchSummaries.set(matchId, list);
      io.to(`match:${matchId}`).emit('highlight:summary', summary);
      io.to(`match:${matchId}`).emit('highlight:summary:list', list);
    }
    // Delete highlights + ball history from DB so next requests don't return old data
    await supabase.from('highlights').delete().eq('match_id', matchId);
    await supabase.from('ball_history').delete().eq('match_id', matchId);
    // Save reel clip IDs to match for home page display
    if (currentHighlights.length > 0) {
      const reelClips = currentHighlights
        .filter((h) => h.ytVideoId)
        .map((h) => ({ ytVideoId: h.ytVideoId, ytSeconds: h.ytSeconds, type: h.type, label: h.label, batter: h.batter }));
      if (reelClips.length > 0) {
        await supabase.from('matches').update({ reel_clips: reelClips }).eq('id', matchId);
      }
    }
    matchHighlights.set(matchId, []);
    matchScoreTimeline.delete(matchId);
    resetMatchPoll(matchId);
    const freshScore = defaultScore();
    matchScores.set(matchId, freshScore);
    persistLiveScore(matchId, freshScore);
    io.to(`match:${matchId}`).emit('score:reset', { matchId });
    io.to(`match:${matchId}`).emit('score', freshScore);
    io.to(`match:${matchId}`).emit('score:history', []);
    io.to(`match:${matchId}`).emit('poll:state', { matchId, homeVotes: 0, awayVotes: 0, total: 0 });
    io.to(`scores:${matchId}`).emit('score:match', { matchId, score: freshScore });
    io.to(`match:${matchId}`).emit('highlight:list', []);

    // Lifecycle: end match → status completed + one match_ended notification,
    // so users stop seeing a ghost "live" match after a reset. The next
    // score:update auto re-lives the match (see score:update handler).
    const resetTitle = matchTitle || (await supabase.from('matches').select('title').eq('id', matchId).single()).data?.title || 'Match';
    await supabase.from('matches').update({ status: 'completed' }).eq('id', matchId);
    invalidateMatchesCache();
    enqueueNotification({ type: 'match_ended', matchId, matchTitle: resetTitle });
    console.log(`[Lifecycle] match ${slog(matchId)} completed on score:reset`);
  });

  socket.on('highlight:summary:get', async ({ matchId }: { matchId: string }) => {
    // First check in-memory (fast path)
    let list = matchSummaries.get(matchId) || [];
    // If in-memory empty (e.g. server restart), fetch from DB
    if (list.length === 0) {
      const { data } = await supabase
        .from('match_summaries')
        .select('match_id, match_title, score, highlights, created_at')
        .eq('match_id', matchId)
        .order('created_at', { ascending: true });
      if (data && data.length > 0) {
        list = data.map((r: any) => ({
          matchId: r.match_id,
          matchTitle: r.match_title,
          score: r.score,
          highlights: r.highlights,
          createdAt: r.created_at,
        }));
        matchSummaries.set(matchId, list);
      }
    }
    if (list.length > 0) socket.emit('highlight:summary', list[list.length - 1]);
    socket.emit('highlight:summary:list', list);
  });

  // Admin â€” force reload stream for all viewers (role + ownership required)
  socket.on('stream:reload', async ({ matchId }: { matchId: string }) => {
    if (!isAdmin(socket) || !(await ownsMatch(matchId))) {
      console.warn('stream:reload rejected â€” not an authorised admin:', slog(socket.id), slog(matchId));
      return;
    }
    io.to(`match:${matchId}`).emit('stream:reload');
  });

  // Admin â€” ad break toggle (broadcast active ads to all viewers; role +
  // ownership required)
  socket.on('ad:break', async ({ matchId, isActive }: { matchId: string; isActive: boolean }) => {
    if (!isAdmin(socket) || !(await ownsMatch(matchId))) {
      console.warn('ad:break rejected â€” not an authorised admin:', slog(socket.id), slog(matchId));
      return;
    }
    let adList: any[] = [];
    if (isActive) {
      const { data } = await supabase
        .from('advertisements')
        .select('id, title, image_url, link_url, payment_status')
        .eq('is_active', true)
        .order('display_order', { ascending: true });
      adList = (data || []).filter((a: any) => a.payment_status === 'paid').map(({ payment_status: _ps, ...rest }: any) => rest);
    }
    io.to(`match:${matchId}`).emit('ad:break', { isActive, ads: adList });
  });

  // â”€â”€ WebRTC signaling â€” server only routes, media is P2P â”€â”€

  // Admin (match owner) or invited co-streamer phone becomes the publisher
  // for one camera slot of this match. Several cameras can publish in parallel.
  socket.on('webrtc:publish', async ({ matchId, cameraKey }: { matchId: string; cameraKey?: string }) => {
    if (!matchId) return;
    const pubKey = webrtcPubKey(matchId, cameraKey);
    const cam = pubKey.split('|')[1];
    const u: SocketUser | null = socket.data.user ?? null;
    const ownerOk = !!u && u.role === 'admin' && (await ownsMatch(matchId));
    const inviteOk = !!u && u.role === 'co-streamer'
      && u.matchId === matchId
      && (u.cameraKey === cam || (u.cameraKey || '') === '');
    if (!ownerOk && !inviteOk) {
      console.warn('webrtc:publish rejected â€” not an authorised publisher:', slog(socket.id), slog(matchId), slog(cam));
      socket.emit('webrtc:error', { code: 'forbidden' });
      return;
    }
    // A camera slot has exactly one publisher â€” ek doosre ke upar overwrite
    // nahi hota, warna pehle broadcaster ka feed chupchap mar jaata hai.
    // Alag socket ka live publisher slot pe hai â†’ clear error bhejo.
    // Stale entry (socket disconnect ho chuka, cleanup pending) â†’ takeover ok.
    const current = webrtcPublishers.get(pubKey);
    if (current && current !== socket.id && io.sockets.sockets.has(current)) {
      console.warn('webrtc:publish rejected â€” slot_taken:', slog(socket.id), slog(matchId), slog(cam));
      socket.emit('webrtc:error', { code: 'slot_taken', message: 'Is camera slot pe already koi broadcaster live hai' });
      return;
    }
    webrtcPublishers.set(pubKey, socket.id);
    socket.join(`webrtc:${pubKey}`);
    addAttachedViewer(pubKey, socket.id); // publisher counts like a viewer for routing
    io.to(`match:${matchId}`).emit('webrtc:publisher', { matchId, cameraKey: cam, online: true });
    socket.emit('webrtc:publisher', { matchId, cameraKey: cam, online: true });
  });

  // Viewer asks to attach to a camera's publisher feed
  socket.on('webrtc:attach', ({ matchId, cameraKey }: { matchId: string; cameraKey?: string }) => {
    if (!matchId) return;
    const pubKey = webrtcPubKey(matchId, cameraKey);
    const cam = pubKey.split('|')[1];
    const publisher = webrtcPublishers.get(pubKey);
    if (!publisher) {
      socket.emit('webrtc:publisher', { matchId, cameraKey: cam, online: false });
      return;
    }
    // Cap mesh size â€” publisher phone upload is the bottleneck
    if (!webrtcAttached.get(pubKey)?.has(socket.id) && getAttachedCount(pubKey) >= WEBRTC_MAX_VIEWERS + 1) {
      socket.emit('webrtc:error', { code: 'room_full', max: WEBRTC_MAX_VIEWERS });
      return;
    }
    socket.join(`webrtc:${pubKey}`);
    addAttachedViewer(pubKey, socket.id);
    socket.emit('webrtc:ready', { matchId, cameraKey: cam, publisher });
    // Publisher must know to start the offer for this viewer (mesh)
    io.to(publisher).emit('webrtc:viewer', { viewer: socket.id, matchId, cameraKey: cam });
  });

  // SDP / ICE routing between a camera's publisher and a specific viewer.
  // The sender's webrtc:* room uniquely identifies the camera â€” no arg needed.
  socket.on('webrtc:signal', ({ to, kind, payload }: { matchId?: string; cameraKey?: string; to: string; kind: string; payload: unknown }) => {
    if (!['offer', 'answer', 'ice', 'bye', 'quality'].includes(kind)) return;
    const room = [...socket.rooms].find((r) => r.startsWith('webrtc:'));
    if (!room) return;
    io.to(to).emit('webrtc:signal', { from: socket.id, kind, payload });
  });

  socket.on('webrtc:unpublish', ({ matchId, cameraKey }: { matchId: string; cameraKey?: string }) => {
    // Release every camera slot this socket publishes (stale keys included)
    for (const [pubKey, sid] of [...webrtcPublishers.entries()]) {
      if (sid !== socket.id) continue;
      if (matchId && pubKey.split('|')[0] !== matchId) continue;
      const [mid, cam] = pubKey.split('|');
      webrtcPublishers.delete(pubKey);
      socket.leave(`webrtc:${pubKey}`);
      removeAttachedViewer(pubKey, socket.id);
      io.to(`match:${mid}`).emit('webrtc:publisher', { matchId: mid, cameraKey: cam, online: false });
    }
  });

  // â”€â”€ Challenge Chat â”€â”€
  socket.on('challenge:join', async () => {
    socket.join('challenge:global');
    // Try DB first, fall back to in-memory challengeHistory
    const { data } = await supabase
      .from('challenge_messages')
      .select('id, username, team_name, location, lat, lng, message, type, created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    if (data && data.length > 0) {
      const msgs: ChallengeMsg[] = data.reverse().map((r: any) => ({
        id: r.id, username: r.username, teamName: r.team_name,
        location: r.location, lat: r.lat ?? null, lng: r.lng ?? null,
        message: r.message, type: r.type, created_at: r.created_at,
      }));
      challengeHistory.length = 0;
      challengeHistory.push(...msgs);
      socket.emit('challenge:history', msgs);
    } else {
      // DB unavailable or empty â€” send in-memory history
      socket.emit('challenge:history', challengeHistory.slice(-100));
    }
  });

  let lastChallengeTime = 0;
  socket.on('challenge:send', async ({ username, teamName, location, lat, lng, message, type }: Omit<ChallengeMsg, 'id' | 'created_at'>) => {
    if (!message?.trim()) return;
    const now = Date.now();
    if (now - lastChallengeTime < 1500) return;
    lastChallengeTime = now;
    // Broadcast immediately (don't block on Supabase)
    const msg: ChallengeMsg = {
      id: uuidv4(),
      username: (username || 'Guest').slice(0, 30),
      teamName: (teamName || 'My Team').slice(0, 100),
      location: (location || 'Unknown').slice(0, 150),
      lat: typeof lat === 'number' ? lat : null,
      lng: typeof lng === 'number' ? lng : null,
      message: message.trim().slice(0, 200),
      type: type === 'challenge' ? 'challenge' : 'chat',
      created_at: new Date().toISOString(),
    };
    challengeHistory.push(msg);
    if (challengeHistory.length > 200) challengeHistory.shift();
    io.to('challenge:global').emit('challenge:message', msg);
    // Persist in background — failure won't affect delivery
    supabase.from('challenge_messages').insert({
      username: msg.username,
      team_name: msg.teamName,
      location: msg.location,
      lat: msg.lat,
      lng: msg.lng,
      message: msg.message,
      type: msg.type,
    }).then(({ error }) => {
      if (error) console.error('challenge:send persist error:', error.message);
    });
  });

  socket.on('disconnect', () => {
    if (currentMatchId) {
      removeViewer(currentMatchId, socket.id);
      scheduleViewerBroadcast(currentMatchId);
    }
    // Release any active scorer locks held by this socket
    const releasedMatches = releaseScorerLocksForSocket(socket.id);
    for (const mid of releasedMatches) {
      emitLockStatus(mid);
    }
    // WebRTC cleanup
    for (const [pubKey, sid] of [...webrtcPublishers.entries()]) {
      if (sid !== socket.id) continue;
      const [mid, cam] = pubKey.split('|');
      webrtcPublishers.delete(pubKey);
      removeAttachedViewer(pubKey, socket.id);
      io.to(`match:${mid}`).emit('webrtc:publisher', { matchId: mid, cameraKey: cam, online: false });
      console.log('[WebRTC] publisher disconnected:', slog(mid), slog(cam));
    }
    for (const [pubKey, set] of [...webrtcAttached.entries()]) {
      if (set.has(socket.id)) removeAttachedViewer(pubKey, socket.id);
    }
    if (currentMatchId) {
      removeAttachedViewer(currentMatchId, socket.id);
    }
    if (process.env.NODE_ENV !== 'production') console.log('Client disconnected:', slog(socket.id));
  });
});

// â”€â”€ Cron: Delete temp images every 24 hours â”€â”€
async function cleanTempFolders() {
  const folders = ['cricket-live/advertisements/temp', 'cricket-live/team-logos/temp'];
  for (const folder of folders) {
    try {
      const result = await cloudinary.api.resources({ type: 'upload', prefix: folder, max_results: 500 });
      if (result.resources?.length) {
        const ids = result.resources.map((r: any) => r.public_id);
        await cloudinary.api.delete_resources(ids);
        console.log(`Cleaned ${ids.length} temp images from ${folder}`);
      }
    } catch (e: any) {
      console.error(`Temp cleanup failed for ${folder}:`, e.message);
    }
  }
}

const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
setInterval(cleanTempFolders, TWENTY_FOUR_HOURS);

// â”€â”€ Global error handler (P0) â€” must be last middleware, AFTER all routes â”€â”€
// Any unhandled route error â†’ JSON response instead of raw HTML crash page
app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(`[ERROR] ${slog(req.method)} ${slog(req.originalUrl)} — ${err?.stack || err}`);
  if (res.headersSent) return res.end();
  const status = Number(err?.status || err?.statusCode || 500);
  const safeMsg = status >= 500 ? 'Internal server error' : (err?.message || 'Request failed');
  res.status(status).json({ error: safeMsg });
});

// unhandledRejection â€” log instead of crash (live match ke beech process mat maro)
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});
// uncaughtException â€” yahi day ka surface hai: keep-alive for event-testing day
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err?.stack || err);
});


export function startApiRuntime() {
  seedLiveScoresFromDb();
  startStreamHealthChecker();

  // Edge case #8 â€” deployment check: yt-dlp must be on PATH for reel compile
  try {
    const yt = spawnSync('yt-dlp', ['--version'], { encoding: 'utf8', timeout: 10_000 });
    if (yt.status === 0) {
      console.log(`Reel compile ready â€” yt-dlp ${(yt.stdout || '').trim()}`);
    } else {
      console.warn('Reel compile UNAVAILABLE: yt-dlp not found on PATH â€” /api/reel/compile will fail');
    }
  } catch {
    console.warn('Reel compile UNAVAILABLE: yt-dlp not found on PATH — /api/reel/compile will fail');
  }
}

export { app, server, io, flushLiveScores };

if (require.main === module) {
  let shuttingDown = false;
  async function gracefulShutdown(signal: string) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Shutdown] received ${signal}`);
    try { await flushLiveScores(signal); } catch (e) { console.error('[Shutdown] flush failed', e); }
    try { io.close(); } catch {}
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10000).unref();
  }
  process.on('SIGTERM', () => { void gracefulShutdown('SIGTERM'); });
  process.on('SIGINT', () => { void gracefulShutdown('SIGINT'); });
  io.attach(server);
  server.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`API server running on http://0.0.0.0:${PORT}`);
    startApiRuntime();
  });
}

