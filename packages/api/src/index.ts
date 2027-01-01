import path from 'path';
import dotenv from 'dotenv';
dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '../.env'), override: true });

import http from 'http';
import crypto from 'crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { generateCommentaryWithMeta, resolvePersonaFromVoice, stripSpeechTags, type CommentaryDialogueLine } from './services/commentary';
import { textToSpeech, uploadCommentaryAudioToCdn, TTS_VOICES, DEFAULT_VOICE, resolveVoiceKey, type TtsExcitement } from './services/tts';
import cors from 'cors';
import { Server } from 'socket.io';
import { v4 as uuidv4 } from 'uuid';
import { v2 as cloudinary } from 'cloudinary';
import { closeRedis, getRedis, isRedisConfigured, isRedisConnected } from './notifications/redis';
import authRoutes from './routes/auth';
import streamRoutes, { invalidateStreamsCache } from './routes/stream';
import matchRoutes, { invalidateMatchesCache, setLiveScoreProvider, setSyncInfoProvider, setMatchDeletedHandler } from './routes/matches';
import highlightRoutes, { invalidateHighlightsCache, buildHighlightPackage, finalizeMatchHighlights } from './routes/highlights';
import { enrichHighlight, deoverlapHighlightWindows } from './utils/highlightClip';
import {
  cancelJobsForHighlight,
  enqueueMatchHighlightJob,
  recoverStaleHighlightJobs,
  shutdownHighlightWorker,
} from './services/highlightJobQueue';
import { cleanExpiredTempImages, DEFAULT_TEMP_MAX_AGE_MS } from './services/cloudinaryImageTemp';
import summaryRoutes from './routes/summaries';
import reelRoutes from './routes/reel';
import reelsSocialRoutes from './routes/reelsSocial';
import manualClipRoutes from './routes/manualClips';
import monetizationRoutes from './routes/monetization';
import youtubeRoutes from './routes/youtube';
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
import growthRoutes, { invalidateGrowthCache } from './routes/growth';
import {
  auctionPublicRouter,
  auctionAdminRouter,
  addAuctionViewer,
  removeAuctionViewer,
  removeSocketFromAllAuctionViewers,
  getAuctionViewerCount,
} from './routes/auction';
import { appendAuctionChatMessage, isValidAuctionId } from './services/auctionStreamStore';
import {
  eventPublicRouter,
  eventAdminRouter,
  addEventViewer,
  removeEventViewer,
  removeSocketFromAllEventViewers,
  getEventViewerCount,
} from './routes/events';
import { appendEventChatMessage, isValidEventId } from './services/eventStreamStore';
import {
  VALID_PREDICT_PICKS,
  type PredictPick,
  normalizeActorKey,
  getPredictSnapshot,
  recordPredictPick,
  resolveBallPrediction,
  getSocketChatStreak,
  clearMatchPredictions,
} from './services/ballPredict';
import { supabase, isSupabaseConfigured, supabaseConfigIssue } from './services/supabase';
import { authMiddleware } from './middleware/auth';
import { getJwtSecret } from './services/jwtSecret';
import notificationRoutes from './routes/notifications';
import { initFirebase } from './notifications/fcm';
import { initNotificationQueue, enqueueNotification } from './notifications/queue';
import { startStreamHealthChecker } from './services/streamHealth';
import {
  setStreamEpoch, getStreamEpoch, clearStreamEpoch, isYouTubeUrl,
  isManualStreamEpoch, setStreamSyncDelay, getStreamSyncDelay, isManualSyncDelay,
  isStreamEpochCalibrated, isStreamEpochCalibratedAsync,
  getStreamOffsetSec, setStreamOffsetSec, pickCanonicalStream,
  getMatchClockState, markMatchClockRunning, freezeMatchStreamClock, resumeMatchStreamClock,
  saveScoreTimeline, loadScoreTimeline,
  saveCommentaryTimeline, loadCommentaryTimeline, clearMatchTimelines,
  DEFAULT_YT_SYNC_DELAY_SEC, LATENCY_DEFAULT_DELAY_SEC,
  computeAutoYtSyncDelaySec, getStreamLatencyProfile,
} from './services/streamEpoch';
import {
  setSocketServer,
  onStreamCacheInvalidate,
  DEV_CONSOLE_ROOM,
  REELS_FEED_ROOM,
  emitToDev,
  getDevRoomSize,
} from './services/socketHub';
import {
  getRelayContextForSocket,
  getRelayTarget,
  startRelayForSocket,
  stopRelayForSocket,
  writeRelayChunk,
} from './services/ytRtmpRelay';
import {
  getMatchStreamLifecycle,
  getRecentEndedLifecycles,
  markStreamLive,
  pauseMatchStreams,
  registerLifecycleCacheInvalidator,
  scheduleRelayDisconnectGrace,
  terminateMatchStreams,
} from './services/streamLifecycle';
import {
  getDrsStatePublic,
  hasDrsActivity,
  startDrsReview,
  castDrsVote,
  decideDrsReview,
  closeDrsReview,
  clearDrsMatch,
} from './services/drs';
import { spawnSync } from 'child_process';
import { initApiSentry, captureApiError } from './services/sentry';
import { startWatchdog, recordServerError, getWatchdogSnapshot } from './services/watchdog';
import {
  telemetryMiddleware,
  pushLog,
  startTelemetrySampler,
  recordLiveScoreActivity,
  recordHealthCheckResult,
  setTelemetryEventListeners,
  setFullLogCapture,
  type StructuredLogEntry,
} from './services/telemetry';
import {
  devConsoleRouter,
  telemetryBeaconRouter,
  setDevSocketStatsProvider,
  verifyDevSocketAccess,
  buildDevLiveIssuesPayload,
} from './routes/devConsole';
import sharp from 'sharp';

// Keep libvips off-heap memory tightly bounded on 1 GB t3.micro EC2 instances
sharp.cache(false);
sharp.concurrency(1);

initApiSentry();
initFirebase();
initNotificationQueue();
registerLifecycleCacheInvalidator(() => invalidateGrowthCache());

// CWE-117: sanitize any value before logging â€” strips newline/CR chars
const slog = (v: unknown): string => String(v ?? '').replace(/[\r\n]/g, '');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const app = express();
// Trust reverse proxy (Nginx terminates TLS and forwards X-Forwarded-Proto: https)
// so Secure + SameSite=None OAuth cookies are emitted inside the preview iframe.
app.set('trust proxy', 1);
app.set('etag', 'weak');
const server = http.createServer(app);
const PORT = process.env.PORT || 4000;

const ALLOWED_ORIGINS = [
  process.env.WEB_URL ? process.env.WEB_URL.trim().replace(/\/+$/, '') : '',
  process.env.APP_URL ? process.env.APP_URL.trim().replace(/\/+$/, '') : '',
  'http://localhost:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3000',
  ...(process.env.EXTRA_ORIGINS
    ? process.env.EXTRA_ORIGINS.split(',').map((s) => s.trim().replace(/\/+$/, ''))
    : []),
].filter(Boolean) as string[];

const isSameHostOrigin = (origin: string, reqHeaders?: http.IncomingHttpHeaders): boolean => {
  if (!reqHeaders) return false;
  const rawHost = String(reqHeaders['x-forwarded-host'] || reqHeaders.host || '').split(',')[0].trim().toLowerCase();
  if (!rawHost) return false;
  try {
    return new URL(origin).host.toLowerCase() === rawHost;
  } catch {
    return false;
  }
};

const isOriginAllowed = (origin: string | undefined, reqHeaders?: http.IncomingHttpHeaders): boolean => {
  if (!origin) return true;
  const clean = origin.trim().replace(/\/+$/, '');
  if (ALLOWED_ORIGINS.includes(clean)) return true;
  if (isSameHostOrigin(clean, reqHeaders)) return true;
  return false;
};

// Module-level score event idempotency map (survives socket reconnects)
const SCORE_EVENT_TTL_MS = 10 * 60 * 1000;
const globalSeenScoreEvents = new Map<string, number>();
async function claimScoreEventId(matchId: string, clientEventId: string): Promise<boolean> {
  const now = Date.now();
  const seenKey = `${matchId}:${clientEventId}`;
  const prev = globalSeenScoreEvents.get(seenKey);
  if (prev && now - prev < SCORE_EVENT_TTL_MS) return false;
  if (isRedisConfigured() && isRedisConnected()) {
    try {
      const ok = await getRedis().set(`gc:score:evt:${seenKey}`, '1', 'EX', 600, 'NX');
      if (ok !== 'OK') {
        globalSeenScoreEvents.set(seenKey, now);
        return false;
      }
    } catch {
      // fall back to in-memory map if Redis is briefly unavailable
    }
  }
  globalSeenScoreEvents.set(seenKey, now);
  if (globalSeenScoreEvents.size > 5000) {
    for (const [k, ts] of globalSeenScoreEvents) {
      if (now - ts > SCORE_EVENT_TTL_MS) globalSeenScoreEvents.delete(k);
    }
  }
  return true;
}

function resolveSocketDisplayName(socket: { id: string; data: { user?: SocketUser | null } }): string {
  const email = socket.data?.user?.email;
  if (email && typeof email === 'string') {
    const prefix = email.split('@')[0]?.replace(/[^\w.\- ]/g, '').trim().slice(0, 30);
    if (prefix) return prefix;
  }
  const tag = crypto.createHash('sha1').update(socket.id).digest('hex').slice(0, 4);
  return `Guest-${tag}`;
}

const io = new Server({
  allowRequest: (req, cb) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    if (isOriginAllowed(origin, req.headers)) return cb(null, true);
    cb('Origin not allowed', false);
  },
  cors: {
    origin: true,
    methods: ['GET', 'POST'],
    credentials: true,
  },
  pingTimeout: 15000,
  pingInterval: 10000,
  maxHttpBufferSize: 4 * 1024 * 1024,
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

app.use(cors((req, cb) => {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  cb(null, {
    origin: isOriginAllowed(origin, req.headers),
    credentials: true,
  });
}));
app.use(express.json({
  limit: '50kb',
  verify: (req: any, _res, buf) => {
    const urlStr = req.originalUrl ? String(req.originalUrl) : '';
    if (
      urlStr.startsWith('/api/advertisements/webhook/razorpay') ||
      urlStr.startsWith('/api/monetization/webhook/razorpay')
    ) {
      req.rawBody = Buffer.from(buf);
    }
  },
}));
app.use('/api/advertisements/dev-approval', express.urlencoded({ extended: false, limit: '8kb' }));

// Security headers (preserve cross-origin media & iframe preview compatibility)
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false,
    frameguard: false,
    hsts: process.env.NODE_ENV === 'production' ? { maxAge: 15552000, includeSubDomains: true } : false,
  })
);

// Gzip/deflate JSON & text responses (~70-80% smaller payloads on mobile networks)
app.use(
  compression({
    threshold: 1024,
    level: 5,
    filter: (req, res) => {
      if (req.path.startsWith('/api/streams/proxy') || req.path.startsWith('/api/reel/stream')) return false;
      if (req.path.startsWith('/commentary/')) return false;
      return compression.filter(req, res);
    },
  })
);

app.use((_req, res, next) => {
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(telemetryMiddleware);

// Tiered global rate limits (zero-cost DDoS/spam shield; CGNAT-friendly for shared Indian mobile NAT)
const PUBLIC_READ_PREFIXES = [
  '/matches',
  '/turfs',
  '/advertisements',
  '/growth',
  '/admin/settings/public',
  '/highlights',
  '/summaries',
];
const isSafePublicRead = (req: express.Request): boolean =>
  (req.method === 'GET' || req.method === 'HEAD') &&
  PUBLIC_READ_PREFIXES.some((p) => req.path === p || req.path.startsWith(`${p}/`));

const rateLimitKey = (req: express.Request): string => {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    try {
      const decoded = jwt.verify(auth.slice(7).trim(), getJwtSecret(), {
        algorithms: ['HS256'],
        issuer: 'cricket-live',
        audience: 'cricket-live-client',
      }) as { id?: string };
      if (decoded?.id) return `u:${decoded.id}`;
    } catch {
      // Invalid/expired token falls back to IP bucketing
    }
  }
  return ipKeyGenerator(req.ip || '127.0.0.1');
};

const publicReadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !isSafePublicRead(req),
  message: { error: 'Too many requests, please slow down briefly.' },
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => isSafePublicRead(req),
  keyGenerator: rateLimitKey,
  message: { error: 'Too many requests, please slow down briefly.' },
});
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many auth attempts. Please wait a few minutes and try again.' },
});
const heavyProxyLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many stream/reel requests. Please retry shortly.' },
});

const devApprovalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many approval attempts. Please wait a few minutes.' },
});

const telemetryBeaconLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded' },
});

app.use('/api/auth', authLimiter);
app.use('/api/advertisements/dev-approval', devApprovalLimiter);
app.use('/api/telemetry', telemetryBeaconLimiter);
app.use('/api/streams/yt-proxy', heavyProxyLimiter);
app.use('/api/streams/proxy', heavyProxyLimiter);
app.use('/api/reel', heavyProxyLimiter);
app.use('/api', publicReadLimiter);
app.use('/api', apiLimiter);

// Cache middleware — never cache private/admin/OAuth routes; use ETag 304 revalidation on live public reads and SWR on catalogs
app.use((req, res, next) => {
  const isPrivateOrRealtime =
    req.path.startsWith('/api/auth') ||
    req.path.startsWith('/api/youtube') ||
    req.path.startsWith('/api/admin') ||
    req.path.startsWith('/api/dev') ||
    req.path.startsWith('/api/telemetry') ||
    req.path.startsWith('/api/scorers') ||
    req.path.startsWith('/api/notifications') ||
    req.path.startsWith('/api/streams') ||
    req.path.startsWith('/api/ad-break') ||
    req.path.startsWith('/api/growth/my-claimed') ||
    req.path.startsWith('/api/growth/claim-requests') ||
    req.path.startsWith('/api/growth/card-unlocks') ||
    req.path.startsWith('/api/growth/card-unlock-requests') ||
    req.path.startsWith('/api/growth/match-stats') ||
    req.path.startsWith('/api/clips') ||
    req.path.startsWith('/api/monetization') ||
    req.path.startsWith('/api/reels');

  if (isPrivateOrRealtime || req.method !== 'GET') {
    res.setHeader('Cache-Control', 'no-store');
  } else if (req.path.startsWith('/api/matches')) {
    // Allow conditional ETag (304 Not Modified) revalidation without serving stale match scores
    res.setHeader('Cache-Control', 'no-cache');
  } else if (req.path.startsWith('/api/turfs')) {
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=180');
  } else if (
    req.path.startsWith('/api/growth/leaderboard') ||
    req.path.startsWith('/api/growth/turf-kings') ||
    req.path.startsWith('/api/growth/h2h') ||
    req.path.startsWith('/api/growth/player') ||
    req.path.startsWith('/api/summaries') ||
    req.path.startsWith('/api/advertisements')
  ) {
    res.setHeader('Cache-Control', 'public, max-age=20, stale-while-revalidate=60');
  } else {
    res.setHeader('Cache-Control', 'public, max-age=10, stale-while-revalidate=30');
  }
  next();
});

app.use('/api/auth', authRoutes);
app.use('/api/streams', streamRoutes);
app.use('/api/matches', matchRoutes);
app.use('/api/highlights', highlightRoutes);
app.use('/api/summaries', summaryRoutes);
app.use('/api/reel', reelRoutes);
app.use('/api/reels', reelsSocialRoutes);
app.use('/api/clips', manualClipRoutes);
app.use('/api/monetization', monetizationRoutes);
app.use('/api/youtube', youtubeRoutes);
app.use('/api/advertisements', advertisementRoutes);
app.use('/api/turfs', turfRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/growth', growthRoutes);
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
app.use('/api/dev', devConsoleRouter);
app.use('/api/telemetry', telemetryBeaconRouter);
app.use('/api/auctions', auctionPublicRouter);
app.use('/api/admin/auctions', auctionAdminRouter);
app.use('/api/events', eventPublicRouter);
app.use('/api/admin/events', eventAdminRouter);

app.get('/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const ok = !supabaseConfigIssue;
  recordHealthCheckResult(ok, supabaseConfigIssue || undefined);
  res.status(ok ? 200 : 503).json({
    status: ok ? 'ok' : 'degraded',
    dbConfigured: isSupabaseConfigured,
    redisConfigured: isRedisConfigured(),
    redisConnected: isRedisConnected(),
    ...(supabaseConfigIssue ? { dbIssue: supabaseConfigIssue } : {}),
    timestamp: new Date().toISOString(),
  });
});

// Ad Break REST endpoints — persistent source of truth synced with Socket.IO
app.get('/api/ad-break', authMiddleware, async (req, res) => {
  const user = (req as any).user;
  if (user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  try {
    const { data: owned, error } = await supabase
      .from('matches')
      .select('id')
      .eq('created_by', user.id);
    if (error) return res.status(500).json({ error: error.message });
    const ids = (owned || []).map((m: any) => String(m.id));
    const states = await Promise.all(ids.map(async (id) => ({ id, state: await getAdBreakState(id) })));
    const activeMatchIds = states.filter((x) => x.state.isActive).map((x) => x.id);
    return res.json({ activeMatchIds });
  } catch (e: any) {
    return res.status(500).json({ error: e?.message || 'Failed to read ad break state' });
  }
});

app.get('/api/ad-break/:matchId', async (req, res) => {
  const matchId = String(req.params.matchId || '').trim();
  if (!matchId) return res.status(400).json({ error: 'matchId required' });
  const state = await getAdBreakState(matchId);
  return res.json({ matchId, ...state });
});

app.post('/api/ad-break/:matchId', authMiddleware, async (req, res) => {
  const user = (req as any).user;
  const matchId = String(req.params.matchId || '').trim();
  if (!matchId) return res.status(400).json({ error: 'matchId required' });
  if (user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const { data: matchRow, error: matchErr } = await supabase
    .from('matches')
    .select('id, created_by')
    .eq('id', matchId)
    .maybeSingle();
  if (matchErr || !matchRow) return res.status(404).json({ error: 'Match not found' });
  if (matchRow.created_by !== user.id) return res.status(403).json({ error: 'Not authorised for this match' });

  const nextActive = Boolean(req.body?.isActive);
  const adList = nextActive ? await loadPaidActiveAdsForMatch(matchId) : [];
  if (nextActive && adList.length === 0) {
    return res.status(400).json({ error: 'No paid active ads ready for this match. Approve payment and activate at least one banner first.' });
  }
  await setAdBreakState(matchId, nextActive, adList);
  io.to(`match:${matchId}`).emit('ad:break', { matchId, isActive: nextActive, ads: adList });
  return res.json({ ok: true, matchId, isActive: nextActive, count: adList.length, ads: adList });
});

// Commentary audio endpoint — serves exact immutable audio clip for a match (?clip=id&voice=...)
// Redirects to Cloudinary CDN when available so Node RAM & egress stay near zero.
// Uses strong ETag + 304 + immutable Cache-Control on direct fallback responses.
function sendCachedAudio(
  req: express.Request,
  res: express.Response,
  blob: CommentaryAudioBlob,
  immutable: boolean
) {
  const etag = blob.etag || `"${crypto.createHash('sha1').update(blob.buffer).digest('hex').slice(0, 16)}"`;
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', immutable ? 'public, max-age=3600, immutable' : 'no-store');
  if (immutable && req.headers['if-none-match'] === etag) {
    return res.status(304).end();
  }
  res.setHeader('Content-Type', blob.mimeType);
  res.setHeader('Content-Length', blob.buffer.length);
  return res.end(blob.buffer);
}

app.get('/commentary/:matchId/audio.mp3', async (req, res) => {
  const matchId = req.params.matchId;
  const clipId = typeof req.query.clip === 'string' && req.query.clip.length <= 80 ? req.query.clip : '';
  const requestedVoice = typeof req.query.voice === 'string' && req.query.voice.trim()
    ? resolveVoiceKey(req.query.voice)
    : null;
  const serverVoice = resolveVoiceKey(commentaryVoice.get(matchId) ?? DEFAULT_VOICE);
  const targetVoice = requestedVoice ?? serverVoice;

  const matchClips = commentaryClipCache.get(matchId);
  const clip = clipId ? matchClips?.get(clipId) : undefined;
  if (clip) {
    const cdnUrl = clip.cdnUrlByVoice.get(targetVoice);
    if (cdnUrl) {
      res.setHeader('Cache-Control', 'public, max-age=3600, immutable');
      return res.redirect(302, cdnUrl);
    }
    const cached = clip.audioByVoice.get(targetVoice);
    if (cached) {
      return sendCachedAudio(req, res, cached, true);
    }
    try {
      const targetPersona = resolvePersonaFromVoice(targetVoice);
      const reroutedLines = clip.lines?.length
        ? clip.lines.map((line, idx) => ({
            ...line,
            speaker: idx === 0
              ? targetPersona
              : (targetPersona === 'meera' ? 'kabir' : 'meera') as 'kabir' | 'meera',
          }))
        : undefined;
      const rendered = await textToSpeech(
        clip.speechText,
        targetVoice,
        clip.excitement || 'lively',
        { lines: reroutedLines, banter: clip.banter }
      );
      const etag = `"${crypto.createHash('sha1').update(rendered.buffer).digest('hex').slice(0, 16)}"`;
      const blob: CommentaryAudioBlob = { buffer: rendered.buffer, mimeType: rendered.mimeType, etag };
      clip.audioByVoice.set(targetVoice, blob);
      void uploadCommentaryAudioToCdn(rendered.buffer, rendered.mimeType, `${matchId}_${clipId}_${targetVoice}`)
        .then((url) => { if (url) clip.cdnUrlByVoice.set(targetVoice, url); });
      return sendCachedAudio(req, res, blob, true);
    } catch { return res.status(500).end(); }
  }

  // If user requests a different voice than server voice, generate on-the-fly from latest text
  if (requestedVoice && requestedVoice !== serverVoice) {
    const textCache = commentaryTextCache.get(matchId);
    if (!textCache) return res.status(404).end();
    try {
      const rendered = await textToSpeech(textCache, requestedVoice);
      return sendCachedAudio(req, res, { buffer: rendered.buffer, mimeType: rendered.mimeType }, false);
    } catch { return res.status(500).end(); }
  }

  const latest = commentaryAudioCache.get(matchId);
  if (!latest) return res.status(404).end();
  return sendCachedAudio(req, res, latest, false);
});

// â”€â”€ Full IPL-style score structure â”€â”€
export interface MatchScore {
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  overs: number;
  totalOvers: number;
  matchType: string;
  inning: number;
  target: number | null;
  // Batsmen
  batter1Name: string; batter1Runs: number; batter1Balls: number; batter1Fours: number; batter1Sixes: number;
  batter2Name: string; batter2Runs: number; batter2Balls: number; batter2Fours: number; batter2Sixes: number;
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
  // Extra info
  lastWicket: string;
  tossInfo: string;
  seq: number;
  freeHit?: boolean;
  legalBalls?: number;
  matchOver?: boolean;
  isInningOver?: boolean;
  resultText?: string;
  result?: string;
  winner?: string;
  extras?: number;
  wides?: number;
  noBalls?: number;
  byes?: number;
  legByes?: number;
  penalty?: number;
  battingCard?: Record<string, any> | any[];
  bowlingCard?: Record<string, any> | any[];
  firstInningSummary?: Record<string, any> | null;
  battingSide?: 'home' | 'away';
  maxWickets?: number;
  lastManBats?: boolean;
  pendingBatterSlot?: 'striker' | 'nonStriker' | null;
  pendingBowler?: boolean;
  dismissedBatters?: string[];
  retiredHurtBatters?: string[];
  teamHome?: string;
  teamAway?: string;
  freeHitEnabled?: boolean;
}

const defaultScore = (): MatchScore => ({
  battingTeam: '', bowlingTeam: '',
  runs: 0, wickets: 0, overs: 0, totalOvers: 20,
  matchType: 'T20', inning: 1, target: null,
  batter1Name: '', batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0,
  batter2Name: '', batter2Runs: 0, batter2Balls: 0, batter2Fours: 0, batter2Sixes: 0,
  bowlerName: '', bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0,
  lastBalls: [],
  crr: 0, rrr: 0,
  partnership: 0, partnershipBalls: 0,
  last5OversRuns: 0,
  lastWicket: '', tossInfo: '',
  seq: 0,
  freeHit: false,
  legalBalls: 0,
  matchOver: false,
  isInningOver: false,
});

const matchScores = new Map<string, MatchScore>();
// Per-match RAM cache of ball_history so hundreds of mid-match joiners hit RAM instead of Supabase.
interface BallHistoryItem {
  inning: number;
  overLabel: number;
  ball: string;
  bowler: string;
  batter1: string;
  batter1Runs: number;
  batter2: string;
  batter2Runs: number;
}
const BALL_HISTORY_TTL_MS = 15_000;
const ballHistoryCache = new Map<string, { rows: BallHistoryItem[]; ts: number }>();
// Per-match timeline of score snapshots tagged with YT stream seconds (for ball replay jump chips)
const matchScoreTimeline = new Map<string, { ytSeconds: number; scoredAt: number; score: MatchScore }[]>();
// Per-match timeline of commentary events tagged with YT stream seconds
const matchCommentaryTimeline = new Map<string, { id: string; seq: number; ytSeconds: number; scoredAt: number; text: string; audioUrl: string; apiAudioUrl?: string; momentTag?: string; excitement?: string }[]>();
const chatHistory = new Map<string, Array<{ id: string; username: string; message: string; created_at: string }>>();

// Commentary state — per match
const commentaryEnabled = new Map<string, boolean>();
const commentaryBusy = new Map<string, boolean>(); // per-match lock
const commentaryVoice = new Map<string, string>(); // per-match selected voice
const matchCommentaryMemory = new Map<string, string[]>(); // last 4 commentary lines per match (anti-repeat)
const matchStreakMemory = new Map<string, { batters: Map<string, string[]>; bowlers: Map<string, string[]> }>();

// Commentary audio cache — keep the latest 25 clips per match keyed by clipId so
// delayed viewers always hear the exact audio matching the ball on their screen.
interface CommentaryAudioBlob {
  buffer: Buffer;
  mimeType: string;
  etag?: string;
}
interface CommentaryClipEntry {
  speechText: string;
  excitement?: TtsExcitement;
  banter?: boolean;
  lines?: CommentaryDialogueLine[];
  audioByVoice: Map<string, CommentaryAudioBlob>;
  cdnUrlByVoice: Map<string, string>;
}
const MAX_COMMENTARY_CLIPS = 20;
const commentaryClipCache = new Map<string, Map<string, CommentaryClipEntry>>();
const commentaryAudioCache = new Map<string, CommentaryAudioBlob>();
const commentaryTextCache = new Map<string, string>();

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

function isMeaningfulScore(s: Partial<MatchScore> | null | undefined): boolean {
  if (!s || typeof s !== 'object') return false;
  return Boolean(
    (s.runs ?? 0) > 0 ||
    (s.wickets ?? 0) > 0 ||
    (s.overs ?? 0) > 0 ||
    (s.inning ?? 1) > 1 ||
    (typeof s.battingTeam === 'string' && s.battingTeam.trim() !== '') ||
    (typeof s.batter1Name === 'string' && s.batter1Name.trim() !== '') ||
    (typeof s.bowlerName === 'string' && s.bowlerName.trim() !== '') ||
    (Array.isArray(s.lastBalls) && s.lastBalls.length > 0)
  );
}

function getScore(matchId: string) {
  if (!matchScores.has(matchId)) matchScores.set(matchId, defaultScore());
  return matchScores.get(matchId)!;
}

// Hydrate score from DB when RAM is missing or blank (survives restarts and non-live matches).
async function hydrateScoreFromDb(matchId: string): Promise<MatchScore> {
  const existing = matchScores.get(matchId);
  if (existing && isMeaningfulScore(existing)) return existing;
  try {
    const { data } = await supabase
      .from('matches')
      .select('live_score')
      .eq('id', matchId)
      .single();
    const rowScore = data?.live_score;
    if (rowScore && typeof rowScore === 'object' && isMeaningfulScore(rowScore)) {
      const merged = { ...defaultScore(), ...rowScore };
      matchScores.set(matchId, merged);
      return merged;
    }
  } catch (e: any) {
    console.error('hydrateScoreFromDb error:', e?.message || e);
  }
  return getScore(matchId);
}

// Per-match delayed public score timers (Admin-only No-Spoiler mode)
// Keeps scorer screen instant while viewers, /home cards, ball chips & commentary wait X sec.
const pendingPublicScoreTimers = new Map<string, ReturnType<typeof setTimeout>[]>();
const matchSpoilerDelaySec = new Map<string, number>();
const matchPublicScores = new Map<string, MatchScore>();
const matchPendingBallCount = new Map<string, number>();
const matchPublicHoldUntil = new Map<string, number>();
const SPOILER_DELAY_PREFIX = 'spoiler:delay:';
const SPOILER_DELAY_TTL_SECONDS = 60 * 60 * 24;

function clampSpoilerDelaySec(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.max(5, Math.min(60, Math.round(n)));
}

async function getSpoilerDelaySec(matchId: string): Promise<number> {
  if (matchSpoilerDelaySec.has(matchId)) {
    return matchSpoilerDelaySec.get(matchId)!;
  }
  const redis = getRedis();
  if (redis) {
    try {
      const raw = await redis.get(`${SPOILER_DELAY_PREFIX}${matchId}`);
      if (raw !== null) {
        const val = clampSpoilerDelaySec(raw);
        matchSpoilerDelaySec.set(matchId, val);
        return val;
      }
    } catch {}
  }
  matchSpoilerDelaySec.set(matchId, 0);
  return 0;
}

async function setSpoilerDelaySec(matchId: string, rawDelay: unknown): Promise<number> {
  const val = clampSpoilerDelaySec(rawDelay);
  matchSpoilerDelaySec.set(matchId, val);
  const redis = getRedis();
  if (redis) {
    try {
      if (val > 0) {
        await redis.set(`${SPOILER_DELAY_PREFIX}${matchId}`, String(val), 'EX', SPOILER_DELAY_TTL_SECONDS);
      } else {
        await redis.del(`${SPOILER_DELAY_PREFIX}${matchId}`);
      }
    } catch {}
  }
  return val;
}

function getPublicScore(matchId: string): MatchScore | null {
  const delaySec = matchSpoilerDelaySec.get(matchId) ?? 0;
  const raw = matchScores.get(matchId);
  if (delaySec > 0) {
    const pub = matchPublicScores.get(matchId);
    const hasPending =
      (matchPendingBallCount.get(matchId) ?? 0) > 0 ||
      (matchPublicHoldUntil.get(matchId) ?? 0) > Date.now();
    if (pub) {
      if (hasPending || !raw || (pub.seq ?? 0) >= (raw.seq ?? 0)) {
        return pub;
      }
      // Public snapshot fell behind after hold ended — sync cleanly to latest real score
      matchPublicScores.set(matchId, raw);
      return raw;
    }
    if (hasPending) return raw ? zeroBaselineScore(raw) : null;
  }
  return raw && isMeaningfulScore(raw) ? raw : null;
}

function clearPendingPublicScoreTimers(matchId: string) {
  const timers = pendingPublicScoreTimers.get(matchId);
  if (timers) {
    for (const t of timers) clearTimeout(t);
    pendingPublicScoreTimers.delete(matchId);
  }
  matchPendingBallCount.delete(matchId);
  matchPublicHoldUntil.delete(matchId);
}

function trackPendingTimer(matchId: string, timer: ReturnType<typeof setTimeout>) {
  const list = pendingPublicScoreTimers.get(matchId) || [];
  list.push(timer);
  if (list.length > 40) {
    const oldest = list.shift();
    if (oldest) clearTimeout(oldest);
  }
  pendingPublicScoreTimers.set(matchId, list);
}

function untrackPendingTimer(matchId: string, timer: ReturnType<typeof setTimeout>) {
  const arr = pendingPublicScoreTimers.get(matchId);
  if (!arr) return;
  const idx = arr.indexOf(timer);
  if (idx >= 0) arr.splice(idx, 1);
  if (arr.length === 0) pendingPublicScoreTimers.delete(matchId);
}

function resolveScoreAtTime(
  tl: { ytSeconds: number; scoredAt: number; score: MatchScore }[],
  t: number,
): MatchScore | null {
  if (!tl || tl.length === 0) return null;
  let lo = 0;
  let hi = tl.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (tl[mid].ytSeconds <= t) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans >= 0 ? tl[ans].score : null;
}

function zeroBaselineScore(base: MatchScore): MatchScore {
  return {
    ...base,
    runs: 0,
    wickets: 0,
    overs: 0,
    inning: 1,
    target: null,
    batter1Runs: 0,
    batter1Balls: 0,
    batter1Fours: 0,
    batter1Sixes: 0,
    batter2Runs: 0,
    batter2Balls: 0,
    batter2Fours: 0,
    batter2Sixes: 0,
    bowlerOvers: 0,
    bowlerRuns: 0,
    bowlerWickets: 0,
    lastBalls: [],
    crr: 0,
    rrr: 0,
    partnership: 0,
    partnershipBalls: 0,
    last5OversRuns: 0,
    lastWicket: '',
    matchOver: false,
    isInningOver: false,
    seq: 0,
  };
}

async function getPublicSyncSnapshot(matchId: string): Promise<{
  synced_score: MatchScore | null;
  sync_state: {
    matchId: string;
    mode: 'yt' | 'hls' | 'live';
    serverNowMs: number;
    epochMs: number | null;
    delaySec: number;
    targetVideoSec: number | null;
    paused: boolean;
    frozenSec: number | null;
    spoilerDelaySec?: number;
  };
}> {
  const serverNowMs = Date.now();
  const [sInfo, clock, spoilerDelaySec] = await Promise.all([
    getCanonicalStreamInfo(matchId),
    getMatchClockState(matchId),
    getSpoilerDelaySec(matchId),
  ]);
  const sUrl = sInfo.url;
  const isPaused = Boolean(clock?.paused);
  if (sUrl && isYouTubeUrl(sUrl)) {
    const [ep, delaySec] = await Promise.all([getStreamEpoch(sUrl), getStreamSyncDelay(sUrl)]);
    const targetVideoSec = isPaused
      ? Math.max(0, clock!.frozenSec)
      : ep
        ? Math.max(0, Math.round(((serverNowMs - ep) / 1000) * 10) / 10)
        : null;
    let tl = matchScoreTimeline.get(matchId) || [];
    if (tl.length === 0) {
      const persisted = await loadScoreTimeline(matchId);
      if (persisted.length > 0) {
        tl = persisted.map((e) => ({ ytSeconds: e.ytSeconds, scoredAt: e.scoredAt, score: e.score as MatchScore }));
        matchScoreTimeline.set(matchId, tl);
      }
    }
    let syncedScore: MatchScore | null = null;
    if (tl.length > 0 && targetVideoSec !== null) {
      const resolved = resolveScoreAtTime(tl, targetVideoSec);
      if (resolved) {
        syncedScore = resolved;
      } else {
        const earliest = tl[0];
        const hasAction =
          (earliest.score?.runs ?? 0) > 0 ||
          (earliest.score?.wickets ?? 0) > 0 ||
          (earliest.score?.overs ?? 0) > 0;
        syncedScore = earliest.ytSeconds - targetVideoSec > 0.5 && hasAction
          ? zeroBaselineScore(earliest.score)
          : earliest.score;
      }
    } else {
      const raw = matchScores.get(matchId);
      syncedScore = raw && isMeaningfulScore(raw) ? raw : null;
    }
    return {
      synced_score: syncedScore,
      sync_state: {
        matchId,
        mode: 'yt',
        serverNowMs,
        epochMs: isPaused ? null : (ep || null),
        delaySec,
        targetVideoSec,
        paused: isPaused,
        frozenSec: isPaused ? clock!.frozenSec : null,
        spoilerDelaySec,
      },
    };
  }
  const raw = matchScores.get(matchId);
  return {
    synced_score: raw && isMeaningfulScore(raw) ? raw : null,
    sync_state: {
      matchId,
      mode: sUrl ? 'hls' : 'live',
      serverNowMs,
      epochMs: null,
      delaySec: 0,
      targetVideoSec: isPaused ? clock!.frozenSec : null,
      paused: isPaused,
      frozenSec: isPaused ? clock!.frozenSec : null,
      spoilerDelaySec,
    },
  };
}

function scheduleDelayedPublicScoreEmit(matchId: string, ytSeconds: number, score: MatchScore, liveEdgeSec: number) {
  const waitMs = Math.max(0, Math.min(45_000, Math.round((ytSeconds - liveEdgeSec) * 1000)));
  if (waitMs < 350) {
    io.to(`scores:${matchId}`).emit('score:match', { matchId, score });
    return;
  }
  const timer = setTimeout(() => {
    const arr = pendingPublicScoreTimers.get(matchId);
    if (arr) {
      const idx = arr.indexOf(timer);
      if (idx >= 0) arr.splice(idx, 1);
      if (arr.length === 0) pendingPublicScoreTimers.delete(matchId);
    }
    const tl = matchScoreTimeline.get(matchId);
    if (!tl || tl.length === 0) return;
    io.to(`scores:${matchId}`).emit('score:match', { matchId, score });
  }, waitMs);
  if (typeof (timer as any).unref === 'function') (timer as any).unref();
  const list = pendingPublicScoreTimers.get(matchId) || [];
  list.push(timer);
  if (list.length > 25) {
    const oldest = list.shift();
    if (oldest) clearTimeout(oldest);
  }
  pendingPublicScoreTimers.set(matchId, list);
}

setLiveScoreProvider((matchId: string) => {
  return getPublicScore(matchId);
});

setSyncInfoProvider(async (matchId: string) => {
  return getPublicSyncSnapshot(matchId);
});

const activeAdBreaks = new Map<string, { isActive: boolean; ads: any[] }>();
const AD_BREAK_PREFIX = 'ad:break:';
const AD_BREAK_TTL_SECONDS = 60 * 60 * 24;

async function getAdBreakState(matchId: string): Promise<{ isActive: boolean; ads: any[] }> {
  const mem = activeAdBreaks.get(matchId);
  if (mem) return mem;
  const redis = getRedis();
  if (redis) {
    try {
      const raw = await redis.get(`${AD_BREAK_PREFIX}${matchId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        const state = { isActive: Boolean(parsed?.isActive), ads: Array.isArray(parsed?.ads) ? parsed.ads : [] };
        if (state.isActive) activeAdBreaks.set(matchId, state);
        return state;
      }
    } catch {}
  }
  return { isActive: false, ads: [] };
}

async function loadPaidActiveAdsForMatch(matchId: string): Promise<any[]> {
  const { data } = await supabase
    .from('advertisements')
    .select('id, title, image_url, link_url, sponsor_name, match_id, payment_status')
    .eq('is_active', true)
    .order('display_order', { ascending: true });
  return (data || [])
    .filter((a: any) => a.payment_status === 'paid' && (!a.match_id || a.match_id === matchId))
    .map(({ payment_status: _ps, ...rest }: any) => rest);
}

async function setAdBreakState(matchId: string, isActive: boolean, ads: any[]): Promise<void> {
  if (isActive) {
    const state = { isActive: true, ads };
    activeAdBreaks.set(matchId, state);
    const redis = getRedis();
    if (redis) {
      try { await redis.set(`${AD_BREAK_PREFIX}${matchId}`, JSON.stringify(state), 'EX', AD_BREAK_TTL_SECONDS); } catch {}
    }
  } else {
    activeAdBreaks.delete(matchId);
    const redis = getRedis();
    if (redis) {
      try { await redis.del(`${AD_BREAK_PREFIX}${matchId}`); } catch {}
    }
  }
}

const drsVoteBroadcastTimers = new Map<string, ReturnType<typeof setTimeout>>();

function clearDrsVoteBroadcast(matchId: string) {
  const t = drsVoteBroadcastTimers.get(matchId);
  if (t) {
    clearTimeout(t);
    drsVoteBroadcastTimers.delete(matchId);
  }
}

function scheduleDrsVoteBroadcast(matchId: string) {
  if (drsVoteBroadcastTimers.has(matchId)) return;
  const timer = setTimeout(() => {
    drsVoteBroadcastTimers.delete(matchId);
    io.to(`match:${matchId}`).emit('drs:state', getDrsStatePublic(matchId));
  }, 250);
  drsVoteBroadcastTimers.set(matchId, timer);
}

setMatchDeletedHandler((matchId: string) => {
  matchScores.delete(matchId);
  chatHistory.delete(matchId);
  matchHighlights.delete(matchId);
  matchSummaries.delete(matchId);
  matchScoreTimeline.delete(matchId);
  matchCommentaryTimeline.delete(matchId);
  ballHistoryCache.delete(matchId);
  clearPendingPublicScoreTimers(matchId);
  matchPublicScores.delete(matchId);
  matchSpoilerDelaySec.delete(matchId);
  activeStreamUrlCache.delete(matchId);
  clearMatchViewers(matchId);
  commentaryClipCache.delete(matchId);
  matchCommentaryMemory.delete(matchId);
  matchStreakMemory.delete(matchId);
  commentaryAudioCache.delete(matchId);
  commentaryTextCache.delete(matchId);
  void setAdBreakState(matchId, false, []);
  clearDrsVoteBroadcast(matchId);
  clearDrsMatch(matchId);
  void clearMatchTimelines(matchId);
});

function getChatHistory(matchId: string) {
  if (!chatHistory.has(matchId)) chatHistory.set(matchId, []);
  return chatHistory.get(matchId)!;
}

// Per-match unique viewer tracking: matchId -> (viewerKey -> Set<socketId>)
// Two tabs or a quick refresh from the same browser share one viewerKey and count as 1.
const matchViewers = new Map<string, Map<string, Set<string>>>();
// Reverse index: socketId -> Map<matchId, viewerKey> for O(1) leak-free cleanup
const socketViewerEntries = new Map<string, Map<string, string>>();
const VIEWER_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeViewerKey(raw: unknown, socketId: string): string {
  if (typeof raw !== 'string') return `s:${socketId}`;
  const trimmed = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (trimmed.length >= 6 && trimmed.length <= 64) return `v:${trimmed}`;
  return `s:${socketId}`;
}

function getViewerCount(matchId: string) {
  return matchViewers.get(matchId)?.size ?? 0;
}

// Coalesce viewer-count room broadcasts per match (max 1/sec) to prevent O(N^2) storms on viral spikes.
// The joining socket still receives its exact count immediately at 0ms.
const viewerBroadcastTimers = new Map<string, ReturnType<typeof setTimeout>>();

function emitViewerCountNow(matchId: string) {
  const count = getViewerCount(matchId);
  io.to(`match:${matchId}`).emit('viewers', count);
  io.to(`scores:${matchId}`).emit('viewers:match', { matchId, count });
  return count;
}

function broadcastViewerCount(matchId: string) {
  if (viewerBroadcastTimers.has(matchId)) return;
  const t = setTimeout(() => {
    viewerBroadcastTimers.delete(matchId);
    emitViewerCountNow(matchId);
  }, 1000);
  if (typeof (t as any).unref === 'function') (t as any).unref();
  viewerBroadcastTimers.set(matchId, t);
}

function addViewer(matchId: string, socketId: string, viewerKey: string): boolean {
  const prevEntries = socketViewerEntries.get(socketId);
  const existingKey = prevEntries?.get(matchId);
  let changed = false;

  if (existingKey && existingKey !== viewerKey) {
    if (removeViewer(matchId, socketId)) changed = true;
  }

  if (!matchViewers.has(matchId)) matchViewers.set(matchId, new Map());
  const byViewer = matchViewers.get(matchId)!;
  const prevCount = byViewer.size;
  if (!byViewer.has(viewerKey)) byViewer.set(viewerKey, new Set());
  byViewer.get(viewerKey)!.add(socketId);

  if (!socketViewerEntries.has(socketId)) socketViewerEntries.set(socketId, new Map());
  socketViewerEntries.get(socketId)!.set(matchId, viewerKey);

  return changed || byViewer.size !== prevCount;
}

function removeViewer(matchId: string, socketId: string): boolean {
  const entries = socketViewerEntries.get(socketId);
  const viewerKey = entries?.get(matchId);
  entries?.delete(matchId);
  if (entries && entries.size === 0) socketViewerEntries.delete(socketId);

  const byViewer = matchViewers.get(matchId);
  if (!byViewer) return false;
  const prevCount = byViewer.size;

  if (viewerKey) {
    const sockets = byViewer.get(viewerKey);
    if (sockets) {
      sockets.delete(socketId);
      if (sockets.size === 0) byViewer.delete(viewerKey);
    }
  } else {
    for (const [vk, sockets] of byViewer.entries()) {
      if (sockets.delete(socketId) && sockets.size === 0) {
        byViewer.delete(vk);
      }
    }
  }
  if (byViewer.size === 0) matchViewers.delete(matchId);
  return byViewer.size !== prevCount;
}

function removeSocketFromAllViewers(socketId: string): string[] {
  const entries = socketViewerEntries.get(socketId);
  if (!entries || entries.size === 0) return [];
  const affected: string[] = [];
  for (const matchId of [...entries.keys()]) {
    if (removeViewer(matchId, socketId)) affected.push(matchId);
  }
  return affected;
}

function clearMatchViewers(matchId: string) {
  const pendingTimer = viewerBroadcastTimers.get(matchId);
  if (pendingTimer) {
    clearTimeout(pendingTimer);
    viewerBroadcastTimers.delete(matchId);
  }
  const byViewer = matchViewers.get(matchId);
  if (byViewer) {
    for (const sockets of byViewer.values()) {
      for (const sid of sockets) {
        const e = socketViewerEntries.get(sid);
        e?.delete(matchId);
        if (e && e.size === 0) socketViewerEntries.delete(sid);
      }
    }
  }
  matchViewers.delete(matchId);
  io.to(`scores:${matchId}`).emit('viewers:match', { matchId, count: 0 });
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
function isWicketBallCode(ball: string): boolean {
  const up = (ball || '').toUpperCase().trim();
  return up === 'W' || up === 'RO' || up.includes('+W') || up.includes('W+') || /^W\d/.test(up) || (up.includes('W') && !up.startsWith('WD') && !up.endsWith('WD'));
}

function detectSpecialMoment(
  score: MatchScore,
  prev: MatchScore,
  ball: string
): { title: string; body: string } | null {
  const batter = score.batter1Name || score.batter2Name || 'Batter';
  const last3 = score.lastBalls.slice(-3);

  // SIXES — hat-trick of sixes (3 in a row)
  if (ball === '6' && last3.length === 3 && last3.every((b) => b === '6')) {
    return {
      title: 'Hat-trick of Sixes!',
      body: `${batter} hits 3 sixes in a row! ${score.battingTeam} ${score.runs}/${score.wickets} (${score.overs} ov).`,
    };
  }

  // BOUNDARY BURST — 3+ boundaries (4s/6s) in last 5 balls
  if (ball === '4' || ball === '6') {
    const boundariesInLast5 = score.lastBalls.slice(-5).filter((b) => b === '4' || b === '6').length;
    if (boundariesInLast5 >= 3) {
      return {
        title: 'Boundary Blitz!',
        body: `${boundariesInLast5} boundaries in 5 balls — ${score.battingTeam} ${score.runs}/${score.wickets} (${score.overs} ov).`,
      };
    }
  }

  // WICKETS — only rare moments (hat-trick, 5-for, collapse / last wicket)
  if (isWicketBallCode(ball)) {
    const w = score.wickets;
    if (last3.length === 3 && last3.every((b) => isWicketBallCode(b))) {
      return {
        title: 'Hat-trick!',
        body: `${score.bowlerName || 'Bowler'} takes 3 wickets in 3 balls! ${score.battingTeam} ${score.runs}/${w}.`,
      };
    }
    if (score.bowlerWickets === 5 && (prev.bowlerWickets ?? 0) < 5) {
      return {
        title: '5-Wicket Haul!',
        body: `${score.bowlerName || 'Bowler'} claims 5 wickets — ${score.battingTeam} ${score.runs}/${w}.`,
      };
    }
    const maxW = score.maxWickets ?? 10;
    if (w >= maxW - 1 && prev.wickets < w) {
      return {
        title: w >= maxW ? 'All Out!' : `Last Wicket Stand (${w} down)`,
        body: `${score.battingTeam} ${score.runs}/${w} after ${score.overs} overs.`,
      };
    }
  }

  // BATTER MILESTONES (50 & 100 — guarded by matching name so batter swaps never misfire)
  const batterPairs: [number, number, string, string][] = [
    [prev.batter1Runs ?? 0, score.batter1Runs ?? 0, score.batter1Name || '', prev.batter1Name || ''],
    [prev.batter2Runs ?? 0, score.batter2Runs ?? 0, score.batter2Name || '', prev.batter2Name || ''],
  ];
  for (const [prevR, currR, name, prevName] of batterPairs) {
    if (!name || name !== prevName) continue;
    if (prevR < 100 && currR >= 100) {
      return {
        title: `Century! ${name} ${currR}*`,
        body: `${name} brings up a 100! ${score.battingTeam} ${score.runs}/${score.wickets} (${score.overs} ov).`,
      };
    }
    if (prevR < 50 && currR >= 50) {
      return {
        title: `Fifty! ${name} ${currR}*`,
        body: `${name} reaches a half-century! ${score.battingTeam} ${score.runs}/${score.wickets} (${score.overs} ov).`,
      };
    }
  }

  // TEAM RUN MILESTONES (50, 100, 150, 200, 250)
  const prevRuns = prev.runs;
  const currRuns = score.runs;
  for (const milestone of [50, 100, 150, 200, 250]) {
    if (prevRuns < milestone && currRuns >= milestone) {
      return {
        title: `${score.battingTeam} reaches ${milestone}!`,
        body: `${score.battingTeam} ${score.runs}/${score.wickets} in ${score.overs} overs.`,
      };
    }
  }

  // Innings break (1st innings finished, not yet match over)
  if (!prev.isInningOver && score.isInningOver && !score.matchOver) {
    return {
      title: `Innings Break — ${score.battingTeam} ${score.runs}/${score.wickets}`,
      body: `Target set for ${score.bowlingTeam || 'chase'}: ${score.runs + 1} in ${score.totalOvers} overs.`,
    };
  }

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
    .not('live_score', 'is', null);
  if (error) { console.error('live_score seed error:', error.message); return; }
  for (const row of data || []) {
    if (row.live_score && typeof row.live_score === 'object' && isMeaningfulScore(row.live_score)) {
      matchScores.set(row.id, { ...defaultScore(), ...row.live_score });
      console.log('Seeded live score from DB for match:', slog(row.id));
    }
  }
}

const activeStreamUrlCache = new Map<string, { url: string; ts: number }>();
const STREAM_URL_CACHE_TTL_MS = 15_000;
const matchMetaCache = new Map<string, { title: string; status: string; ts: number }>();
const MATCH_META_CACHE_TTL_MS = 30_000;

onStreamCacheInvalidate((matchId) => {
  activeStreamUrlCache.delete(matchId);
  canonicalStreamCache.delete(matchId);
  invalidateStreamsCache(matchId);
});

async function getMatchMeta(matchId: string): Promise<{ title: string; status: string } | null> {
  if (!matchId) return null;
  const hit = matchMetaCache.get(matchId);
  if (hit && Date.now() - hit.ts < MATCH_META_CACHE_TTL_MS) return hit;
  const { data } = await supabase.from('matches').select('title, status').eq('id', matchId).single();
  if (!data) return null;
  const entry = { title: data.title || 'Match', status: data.status || 'upcoming', ts: Date.now() };
  matchMetaCache.set(matchId, entry);
  return entry;
}

interface CanonicalStreamInfo {
  url: string;
  cameraName: string;
  isFallbackCamera: boolean;
  offsetSec: number;
}

const canonicalStreamCache = new Map<string, { info: CanonicalStreamInfo; ts: number }>();

async function getCanonicalStreamInfo(matchId: string): Promise<CanonicalStreamInfo> {
  if (!matchId) return { url: '', cameraName: '', isFallbackCamera: false, offsetSec: 0 };
  const hit = canonicalStreamCache.get(matchId);
  if (hit && Date.now() - hit.ts < STREAM_URL_CACHE_TTL_MS) return hit.info;
  const { data } = await supabase
    .from('streams')
    .select('id, camera_name, rtmp_key, hls_url, is_active, health_state')
    .eq('match_id', matchId)
    .eq('is_active', true);
  const { stream, isFallbackCamera } = pickCanonicalStream(data || []);
  const url = String(stream?.hls_url || '');
  const info: CanonicalStreamInfo = {
    url,
    cameraName: String(stream?.camera_name || 'Main Camera'),
    isFallbackCamera,
    offsetSec: url ? await getStreamOffsetSec(url) : 0,
  };
  canonicalStreamCache.set(matchId, { info, ts: Date.now() });
  activeStreamUrlCache.set(matchId, { url, ts: Date.now() });
  return info;
}

async function getActiveStreamUrl(matchId: string): Promise<string> {
  const info = await getCanonicalStreamInfo(matchId);
  return info.url;
}

// ── Lazy Real-Time Dev Console Streaming (0% idle CPU/RAM on t3.micro) ──
let devHeartbeatTimer: ReturnType<typeof setInterval> | null = null;
let devLogFlushTimer: ReturnType<typeof setTimeout> | null = null;
let devPendingLogs: StructuredLogEntry[] = [];
let devPulseTimer: ReturnType<typeof setTimeout> | null = null;

function flushDevLogs() {
  devLogFlushTimer = null;
  if (devPendingLogs.length === 0) return;
  if (getDevRoomSize() === 0) {
    devPendingLogs = [];
    return;
  }
  const batch = devPendingLogs;
  devPendingLogs = [];
  emitToDev('dev:logs', { entries: batch });
}

function syncDevLiveStreamState() {
  const active = getDevRoomSize() > 0;
  setFullLogCapture(active);
  if (active) {
    if (!devHeartbeatTimer) {
      devHeartbeatTimer = setInterval(() => {
        if (getDevRoomSize() === 0) {
          syncDevLiveStreamState();
          return;
        }
        emitToDev('dev:health', buildDevLiveIssuesPayload());
      }, 2000);
      if (typeof devHeartbeatTimer.unref === 'function') devHeartbeatTimer.unref();
    }
    setTelemetryEventListeners({
      onLog: (entry) => {
        if (getDevRoomSize() === 0) return;
        devPendingLogs.push(entry);
        if (devPendingLogs.length > 50) devPendingLogs.shift();
        if (!devLogFlushTimer) {
          devLogFlushTimer = setTimeout(flushDevLogs, 150);
          if (typeof devLogFlushTimer.unref === 'function') devLogFlushTimer.unref();
        }
      },
      onPageview: () => {
        if (getDevRoomSize() === 0 || devPulseTimer) return;
        devPulseTimer = setTimeout(() => {
          devPulseTimer = null;
          if (getDevRoomSize() > 0) {
            emitToDev('dev:pulse', { type: 'pageview', ts: Date.now() });
          }
        }, 1000);
        if (typeof devPulseTimer.unref === 'function') devPulseTimer.unref();
      },
    });
  } else {
    if (devHeartbeatTimer) {
      clearInterval(devHeartbeatTimer);
      devHeartbeatTimer = null;
    }
    if (devLogFlushTimer) {
      clearTimeout(devLogFlushTimer);
      devLogFlushTimer = null;
    }
    if (devPulseTimer) {
      clearTimeout(devPulseTimer);
      devPulseTimer = null;
    }
    devPendingLogs = [];
    setTelemetryEventListeners({});
  }
}

io.on('connection', (socket) => {
  if (process.env.NODE_ENV !== 'production') console.log('Client connected:', slog(socket.id));

  // Private room for authenticated admin real-time alerts (e.g. Razorpay ad verification)
  if (isAdmin(socket) && socket.data.user?.id) {
    socket.join(`admin:${socket.data.user.id}`);
  }

  // Isolated Live Auction Stream rooms (completely separate from match:* rooms)
  socket.on('auction:lobby:join', () => {
    socket.join('auctions:lobby');
  });
  socket.on('auction:lobby:leave', () => {
    socket.leave('auctions:lobby');
  });
  socket.on('auction:join', (rawId: unknown) => {
    const auctionId = typeof rawId === 'string' ? rawId.trim() : '';
    if (!isValidAuctionId(auctionId)) return;
    socket.join(`auction:${auctionId}`);
    const count = addAuctionViewer(auctionId, socket.id);
    io.to(`auction:${auctionId}`).emit('auction:viewers', { id: auctionId, viewerCount: count });
  });
  socket.on('auction:leave', (rawId: unknown) => {
    const auctionId = typeof rawId === 'string' ? rawId.trim() : '';
    if (!isValidAuctionId(auctionId)) return;
    socket.leave(`auction:${auctionId}`);
    const count = removeAuctionViewer(auctionId, socket.id);
    io.to(`auction:${auctionId}`).emit('auction:viewers', { id: auctionId, viewerCount: count });
  });
  let lastAuctionChatTs = 0;
  socket.on(
    'auction:chat:send',
    async (
      payload: { auctionId?: unknown; text?: unknown; clientId?: unknown } | undefined,
      ack?: (res: any) => void
    ) => {
      const now = Date.now();
      if (now - lastAuctionChatTs < 700) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Slow down a moment.' });
        return;
      }
      const auctionId = typeof payload?.auctionId === 'string' ? payload.auctionId.trim() : '';
      if (!isValidAuctionId(auctionId)) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Invalid stream' });
        return;
      }
      lastAuctionChatTs = now;
      const author = resolveSocketDisplayName(socket);
      const res = await appendAuctionChatMessage(auctionId, author, payload?.text, payload?.clientId);
      if (res.error || !res.message) {
        if (typeof ack === 'function') ack({ ok: false, error: res.error || 'Could not send' });
        return;
      }
      if (!res.duplicate) {
        io.to(`auction:${auctionId}`).emit('auction:chat:message', res.message);
      }
      if (typeof ack === 'function') ack({ ok: true, message: res.message });
    }
  );

  // Isolated Ceremony / Finals Event Stream rooms (Opening & Champion streams)
  socket.on('event:lobby:join', () => {
    socket.join('events:lobby');
  });
  socket.on('event:lobby:leave', () => {
    socket.leave('events:lobby');
  });
  socket.on('event:join', (rawId: unknown) => {
    const eventId = typeof rawId === 'string' ? rawId.trim() : '';
    if (!isValidEventId(eventId)) return;
    socket.join(`event:${eventId}`);
    const count = addEventViewer(eventId, socket.id);
    io.to(`event:${eventId}`).emit('event:viewers', { id: eventId, viewerCount: count });
  });
  socket.on('event:leave', (rawId: unknown) => {
    const eventId = typeof rawId === 'string' ? rawId.trim() : '';
    if (!isValidEventId(eventId)) return;
    socket.leave(`event:${eventId}`);
    const count = removeEventViewer(eventId, socket.id);
    io.to(`event:${eventId}`).emit('event:viewers', { id: eventId, viewerCount: count });
  });
  let lastEventChatTs = 0;
  socket.on(
    'event:chat:send',
    async (
      payload: { eventId?: unknown; text?: unknown; clientId?: unknown } | undefined,
      ack?: (res: any) => void
    ) => {
      const now = Date.now();
      if (now - lastEventChatTs < 700) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Slow down a moment.' });
        return;
      }
      const eventId = typeof payload?.eventId === 'string' ? payload.eventId.trim() : '';
      if (!isValidEventId(eventId)) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Invalid event' });
        return;
      }
      lastEventChatTs = now;
      const author = resolveSocketDisplayName(socket);
      const res = await appendEventChatMessage(eventId, author, payload?.text, payload?.clientId);
      if (res.error || !res.message) {
        if (typeof ack === 'function') ack({ ok: false, error: res.error || 'Could not send' });
        return;
      }
      if (!res.duplicate) {
        io.to(`event:${eventId}`).emit('event:chat:message', res.message);
      }
      if (typeof ack === 'function') ack({ ok: true, message: res.message });
    }
  );
  let lastEventReactTs = 0;
  const ALLOWED_EVENT_REACTIONS = new Set(['🏆', '🔥', '👏', '🎉', '❤️']);
  socket.on('event:reaction:send', (payload: { eventId?: unknown; emoji?: unknown } | undefined) => {
    const now = Date.now();
    if (now - lastEventReactTs < 350) return;
    const eventId = typeof payload?.eventId === 'string' ? payload.eventId.trim() : '';
    const emoji = typeof payload?.emoji === 'string' ? payload.emoji.trim() : '';
    if (!isValidEventId(eventId) || !ALLOWED_EVENT_REACTIONS.has(emoji)) return;
    lastEventReactTs = now;
    io.to(`event:${eventId}`).emit('event:reaction', {
      id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
      emoji,
    });
  });

  // Private double-gated real-time telemetry subscription for Developer Console
  socket.on('dev:subscribe', async (payload: { authToken?: string; devToken?: string } | undefined, ack?: (res: any) => void) => {
    const check = await verifyDevSocketAccess({
      authToken: payload?.authToken,
      devToken: payload?.devToken,
      userAgent: String(socket.handshake.headers['user-agent'] || ''),
    });
    if (!check.ok) {
      if (typeof ack === 'function') ack({ ok: false, error: check.error || 'Unauthorized' });
      return;
    }
    socket.join(DEV_CONSOLE_ROOM);
    socket.data.isDevConsole = true;
    syncDevLiveStreamState();
    const initial = buildDevLiveIssuesPayload();
    socket.emit('dev:health', initial);
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('dev:unsubscribe', () => {
    if (socket.data.isDevConsole) {
      socket.leave(DEV_CONSOLE_ROOM);
      socket.data.isDevConsole = false;
      syncDevLiveStreamState();
    }
  });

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

  // Lightweight multi-match score + viewer subscription (1 socket) for /home and /matches.
  // Real-time mode: immediately sends the latest live score so /home, /matches, and /watch always match.
  socket.on('subscribe:scores', async (matchIds: string[]) => {
    if (!Array.isArray(matchIds)) return;
    const validIds = matchIds
      .slice(0, 50)
      .filter((rawId): rawId is string => typeof rawId === 'string' && VIEWER_UUID_RE.test(rawId));
    const batch: Record<string, MatchScore> = {};
    const viewersBatch: Record<string, number> = {};
    await Promise.all(
      validIds.map(async (rawId) => {
        socket.join(`scores:${rawId}`);
        viewersBatch[rawId] = getViewerCount(rawId);
        try {
          const delaySec = await getSpoilerDelaySec(rawId);
          if (delaySec > 0) {
            const pub = getPublicScore(rawId);
            batch[rawId] = pub || defaultScore();
          } else {
            batch[rawId] = await hydrateScoreFromDb(rawId);
          }
        } catch {
          batch[rawId] = getPublicScore(rawId) || getScore(rawId);
        }
      })
    );
    socket.emit('scores:batch', batch);
    socket.emit('viewers:batch', viewersBatch);
  });

  socket.on('join:match', async (matchId: string) => {
    if (typeof matchId !== 'string' || !VIEWER_UUID_RE.test(matchId)) return;
    socket.join(`match:${matchId}`);
    const spoilerDelaySec = await getSpoilerDelaySec(matchId);
    const pendingBalls = spoilerDelaySec > 0 ? (matchPendingBallCount.get(matchId) ?? 0) : 0;
    // YT-sync mode: send timeline + epoch + delaySec so client renders score at the video's playhead.
    try {
      const [sInfo, clock] = await Promise.all([
        getCanonicalStreamInfo(matchId),
        getMatchClockState(matchId),
      ]);
      const sUrl = sInfo.url;
      const serverNowMs = Date.now();
      if (sUrl && isYouTubeUrl(sUrl)) {
        const delaySec = await getStreamSyncDelay(sUrl);
        let ep = await getStreamEpoch(sUrl);
        if (!ep && !clock?.paused) {
          ep = serverNowMs;
          await setStreamEpoch(sUrl, ep, { manual: false, calibrated: false });
        }
        let tl = matchScoreTimeline.get(matchId) || [];
        if (tl.length === 0) {
          const persisted = await loadScoreTimeline(matchId);
          if (persisted.length > 0) {
            tl = persisted.map((e) => ({ ytSeconds: e.ytSeconds, scoredAt: e.scoredAt, score: e.score as MatchScore }));
            matchScoreTimeline.set(matchId, tl);
          }
        }
        let ctl = matchCommentaryTimeline.get(matchId) || [];
        if (ctl.length === 0) {
          const persistedCmt = await loadCommentaryTimeline(matchId);
          if (persistedCmt.length > 0) {
            ctl = persistedCmt;
            matchCommentaryTimeline.set(matchId, ctl);
          }
        }
        const isPaused = Boolean(clock?.paused);
        const targetVideoSec = isPaused
          ? Math.max(0, clock!.frozenSec)
          : ep
            ? Math.max(0, Math.round(((serverNowMs - ep) / 1000) * 10) / 10)
            : 0;
        socket.emit('score:sync-mode', {
          matchId,
          mode: 'yt',
          primaryCamera: sInfo.cameraName,
          isFallbackCamera: sInfo.isFallbackCamera,
          delaySec,
        });
        socket.emit('sync:state', {
          matchId,
          mode: 'yt',
          serverNowMs,
          epochMs: isPaused ? null : ep,
          delaySec,
          targetVideoSec,
          paused: isPaused,
          frozenSec: isPaused ? clock!.frozenSec : null,
        });
        if (isPaused) {
          socket.emit('stream:feed:offline', { matchId, url: sUrl, frozenSec: clock!.frozenSec, reason: 'clock_paused' });
        }
        const visibleTl = pendingBalls > 0 ? tl.slice(0, Math.max(0, tl.length - pendingBalls)) : tl;
        const cmtCutoffMs = spoilerDelaySec > 0 ? serverNowMs - spoilerDelaySec * 1000 : Infinity;
        const visibleCtl = spoilerDelaySec > 0 ? ctl.filter((e) => (e.scoredAt ?? 0) <= cmtCutoffMs) : ctl;
        socket.emit('score:timeline', { matchId, events: visibleTl.slice(-250), epochMs: isPaused ? null : (ep || null), delaySec, serverNowMs });
        socket.emit('commentary:timeline', { matchId, events: visibleCtl.slice(-120), serverNowMs });
      } else if (clock?.paused) {
        const delaySec = sUrl ? await getStreamSyncDelay(sUrl) : DEFAULT_YT_SYNC_DELAY_SEC;
        socket.emit('sync:state', {
          matchId,
          mode: sUrl ? 'hls' : 'live',
          serverNowMs,
          epochMs: null,
          delaySec,
          targetVideoSec: clock.frozenSec,
          paused: true,
          frozenSec: clock.frozenSec,
        });
        socket.emit('stream:feed:offline', { matchId, url: sUrl || clock.activeUrl, frozenSec: clock.frozenSec, reason: 'clock_paused' });
      }
      const lifecycle = await getMatchStreamLifecycle(matchId);
      if (lifecycle) {
        socket.emit('stream:lifecycle', lifecycle);
        if (lifecycle.status === 'ENDED') {
          socket.emit('stream:ended', {
            matchId,
            streamId: lifecycle.streamId,
            url: lifecycle.streamUrl,
            ytVideoId: lifecycle.ytVideoId,
            ytVideoIds: lifecycle.ytVideoIds || [],
            reason: lifecycle.reason || 'ended',
            endedAt: lifecycle.endedAt,
            version: lifecycle.version,
          });
          socket.emit('stream:feed:offline', {
            matchId,
            url: lifecycle.streamUrl || sUrl,
            ytVideoId: lifecycle.ytVideoId,
            frozenSec: clock?.frozenSec ?? 0,
            reason: lifecycle.reason || 'ended',
            ended: true,
            version: lifecycle.version,
          });
        }
      }
    } catch {}
    // Hydrate from DB if RAM is cold or empty, then send score.
    // Scorers always receive the real live score; viewers wait during an active No-Spoiler hold
    // without ever wiping a saved match to 0/0 when RAM is cold and no hold is active.
    const hydratedScore = await hydrateScoreFromDb(matchId);
    const isScorer = await canScoreMatch(matchId);
    const holdUntilMs = matchPublicHoldUntil.get(matchId) ?? 0;
    const hasPendingHold = (matchPendingBallCount.get(matchId) ?? 0) > 0 || holdUntilMs > Date.now();
    const currentScore = !isScorer && spoilerDelaySec > 0
      ? (matchPublicScores.get(matchId) || (hasPendingHold ? zeroBaselineScore(hydratedScore) : hydratedScore))
      : hydratedScore;
    socket.emit('spoiler:state', { matchId, delaySec: spoilerDelaySec });
    if (isScorer && holdUntilMs > Date.now()) {
      const serverNowMs = Date.now();
      socket.emit('spoiler:hold', {
        matchId,
        untilMs: holdUntilMs,
        remainingMs: Math.max(0, holdUntilMs - serverNowMs),
        serverNowMs,
        delaySec: spoilerDelaySec,
      });
    }
    socket.emit('score', currentScore);
    const currentAdBreak = await getAdBreakState(matchId);
    socket.emit('ad:break', { matchId, ...currentAdBreak });
    if (hasDrsActivity(matchId)) {
      socket.emit('drs:state', getDrsStatePublic(matchId));
    }
    // Only send chat history once per socket per match - prevents duplicate on reconnect
    if (!joinedMatches.has(matchId)) {
      joinedMatches.add(matchId);
      await loadChatHistory(matchId);
      socket.emit('chat:history', getChatHistory(matchId).slice(-50));
    }
    // Send full ball history from RAM cache (15s TTL + live append on score:update)
    // Trim balls still inside the Admin No-Spoiler hold window so refreshes never spoil.
    const emitTrimmedHistory = (rows: BallHistoryItem[]) => {
      const visible = pendingBalls > 0 ? rows.slice(0, Math.max(0, rows.length - pendingBalls)) : rows;
      if (visible.length > 0) socket.emit('score:history', visible);
    };
    const cachedHist = ballHistoryCache.get(matchId);
    if (cachedHist && Date.now() - cachedHist.ts < BALL_HISTORY_TTL_MS) {
      emitTrimmedHistory(cachedHist.rows);
    } else {
      const { data: ballRows } = await supabase
        .from('ball_history')
        .select('inning, over_label, ball, bowler_name, batter1_name, batter1_runs, batter2_name, batter2_runs')
        .eq('match_id', matchId)
        .order('created_at', { ascending: true });
      const mapped: BallHistoryItem[] = Array.isArray(ballRows)
        ? ballRows.map((r: any) => ({
            inning: r.inning,
            overLabel: r.over_label,
            ball: r.ball,
            bowler: r.bowler_name,
            batter1: r.batter1_name,
            batter1Runs: r.batter1_runs,
            batter2: r.batter2_name,
            batter2Runs: r.batter2_runs,
          }))
        : [];
      ballHistoryCache.set(matchId, { rows: mapped, ts: Date.now() });
      emitTrimmedHistory(mapped);
    }
  });

  // Separate viewer tracking — sirf watch page se call hoga
  socket.on('viewer:join', (payload: string | { matchId?: string; viewerId?: string }) => {
    const matchId = typeof payload === 'string' ? payload : payload?.matchId;
    if (typeof matchId !== 'string' || !VIEWER_UUID_RE.test(matchId)) return;
    const viewerKey = sanitizeViewerKey(
      typeof payload === 'object' && payload ? payload.viewerId : undefined,
      socket.id
    );
    if (currentMatchId && currentMatchId !== matchId) {
      const prevChanged = removeViewer(currentMatchId, socket.id);
      if (prevChanged) broadcastViewerCount(currentMatchId);
    }
    currentMatchId = matchId;
    // Guarantee caller is in the match room even if viewer:join arrives before join:match
    socket.join(`match:${matchId}`);
    const changed = addViewer(matchId, socket.id, viewerKey);
    const count = getViewerCount(matchId);
    // Instant direct count for the joining viewer (0ms perceived delay)
    socket.emit('viewers', count);
    if (changed) broadcastViewerCount(matchId);
  });

  socket.on('viewer:leave', (payload: string | { matchId?: string; viewerId?: string }) => {
    const matchId = typeof payload === 'string' ? payload : payload?.matchId;
    if (typeof matchId !== 'string' || !VIEWER_UUID_RE.test(matchId)) return;
    const changed = removeViewer(matchId, socket.id);
    if (currentMatchId === matchId) currentMatchId = null;
    if (changed) broadcastViewerCount(matchId);
  });

  // Rate limiting — max 1 chat message/sec; burst-friendly window for rapid scorer sequences
  let lastMsgTime = 0;
  let scoreWindowStart = 0;
  let scoreWindowCount = 0;
  const scoreUpdateLocks: Map<string, Promise<void>> =
    (globalThis as any).__gcScoreUpdateLocks || ((globalThis as any).__gcScoreUpdateLocks = new Map<string, Promise<void>>());
  socket.on('predict:get', async ({ matchId, viewerId }: { matchId: string; viewerId?: string }) => {
    if (typeof matchId !== 'string' || !VIEWER_UUID_RE.test(matchId)) return;
    const actorKey = normalizeActorKey(viewerId, socket.data?.user?.id, resolveSocketDisplayName(socket), socket.id);
    const snapshot = await getPredictSnapshot(matchId, actorKey);
    socket.emit('predict:state', snapshot);
  });

  socket.on('predict:pick', async (
    { matchId, pick, viewerId }: { matchId: string; pick: string; viewerId?: string },
    ack?: (res: any) => void
  ) => {
    if (typeof matchId !== 'string' || !VIEWER_UUID_RE.test(matchId)) return;
    const normalized = String(pick || '').trim().toLowerCase() as PredictPick;
    if (!VALID_PREDICT_PICKS.has(normalized)) return;
    const username = resolveSocketDisplayName(socket);
    const actorKey = normalizeActorKey(viewerId, socket.data?.user?.id, username, socket.id);
    const res = await recordPredictPick({
      matchId,
      actorKey,
      socketId: socket.id,
      username,
      pick: normalized,
      io,
    });
    if (typeof ack === 'function') ack(res);
  });

  socket.on('chat:send', async ({ matchId, message, viewerId }: { matchId: string; message: string; username?: string; viewerId?: string }) => {
    if (typeof matchId !== 'string' || !VIEWER_UUID_RE.test(matchId)) return;
    if (typeof message !== 'string' || !message.trim()) return;
    const now = Date.now();
    if (now - lastMsgTime < 1000) return; // drop silently
    lastMsgTime = now;
    const username = resolveSocketDisplayName(socket);
    const actorKey = normalizeActorKey(viewerId, socket.data?.user?.id, username, socket.id);
    const streak = getSocketChatStreak(matchId, socket.id, actorKey);
    const msg = {
      id: uuidv4(),
      username,
      message: message.trim().slice(0, 200),
      created_at: new Date().toISOString(),
      ...(streak >= 2 ? { streak } : {}),
    };
    const history = getChatHistory(matchId);
    history.push(msg);
    if (history.length > 200) history.shift();
    io.to(`match:${matchId}`).emit('chat:message', msg);
    // Persist to DB (keep schema compatible — streak is live ephemeral flair)
    supabase.from('chat_messages').insert({
      id: msg.id,
      match_id: matchId,
      username: msg.username,
      message: msg.message,
      created_at: msg.created_at,
    }).then(({ error }) => { if (error) console.error('chat:send persist error:', error.message); });
  });

  // Admin or assigned scorer — full score update
  socket.on('score:update', async (
    { matchId, score }: { matchId: string; score: Partial<MatchScore> & { clientEventId?: string; isDelivery?: boolean; isUndo?: boolean } },
    ack?: (res: { ok: boolean; seq?: number; duplicate?: boolean; dropped?: boolean; reason?: string }) => void
  ) => {
    const nowScoreTs = Date.now();
    if (nowScoreTs - scoreWindowStart > 1000) {
      scoreWindowStart = nowScoreTs;
      scoreWindowCount = 0;
    }
    scoreWindowCount += 1;
    if (scoreWindowCount > 20) {
      ack?.({ ok: false, dropped: true, reason: 'rate_limit' });
      return;
    }
    if (typeof matchId !== 'string' || !VIEWER_UUID_RE.test(matchId)) {
      console.error('score:update — invalid matchId:', slog(matchId));
      ack?.({ ok: false, reason: 'invalid_match' });
      return;
    }
    if (!(await canScoreMatch(matchId))) {
      console.warn('score:update rejected — not authorised:', slog(socket.id), slog(matchId));
      ack?.({ ok: false, reason: 'unauthorized' });
      return;
    }
    if (!score || typeof score !== 'object' || Array.isArray(score)) {
      ack?.({ ok: false, reason: 'invalid_payload' });
      return;
    }
    const clientEventId = typeof (score as any)?.clientEventId === 'string' ? String((score as any).clientEventId).slice(0, 80) : '';
    const isDelivery = (score as any)?.isDelivery === true;
    const isUndo = (score as any)?.isUndo === true;
    // Cap large nested scorecard payloads defensively
    if (Array.isArray((score as any).battingCard) && (score as any).battingCard.length > 30) {
      ack?.({ ok: false, reason: 'payload_too_large' });
      return;
    }
    if (Array.isArray((score as any).bowlingCard) && (score as any).bowlingCard.length > 30) {
      ack?.({ ok: false, reason: 'payload_too_large' });
      return;
    }
    const runUpdate = async () => {
      try {
        const runNowTs = Date.now();
        // Lock completed matches server-side — users must create a new match to play again
        const preMeta = await getMatchMeta(matchId);
        if (preMeta?.status === 'completed') {
          socket.emit('score:locked', {
            matchId,
            message: 'Match is completed. Create a new match to play again.',
          });
          ack?.({ ok: false, reason: 'locked' });
          return;
        }
        recordLiveScoreActivity(matchId);
        // Under Admin No-Spoiler mode, block rapid extra deliveries while the current ball is still held
        // Check BEFORE claiming clientEventId so a hold_blocked rejection never poisons idempotency
        const activeSpoilerDelay = await getSpoilerDelaySec(matchId);
        const activeHoldUntil = matchPublicHoldUntil.get(matchId) ?? 0;
        if (isDelivery && !isUndo && activeSpoilerDelay > 0 && activeHoldUntil > runNowTs + 350) {
          const remainingMs = Math.max(0, activeHoldUntil - runNowTs);
          socket.emit('spoiler:hold', {
            matchId,
            untilMs: activeHoldUntil,
            remainingMs,
            serverNowMs: runNowTs,
            delaySec: activeSpoilerDelay,
          });
          socket.emit('score:hold:blocked', {
            matchId,
            remainingSec: Math.max(1, Math.ceil(remainingMs / 1000)),
            remainingMs,
          });
          ack?.({ ok: false, reason: 'hold_blocked' });
          return;
        }
        if (clientEventId) {
          const fresh = await claimScoreEventId(matchId, clientEventId);
          if (!fresh) {
            ack?.({ ok: true, duplicate: true });
            return;
          }
        }
        const wasInsideHold = activeHoldUntil > runNowTs;
        const current = await hydrateScoreFromDb(matchId);
    const allowed: (keyof MatchScore)[] = [
      'battingTeam','bowlingTeam','runs','wickets','overs','totalOvers','matchType','inning','target',
      'batter1Name','batter1Runs','batter1Balls','batter1Fours','batter1Sixes',
      'batter2Name','batter2Runs','batter2Balls','batter2Fours','batter2Sixes',
      'bowlerName','bowlerOvers','bowlerRuns','bowlerWickets',
      'lastBalls','crr','rrr','partnership','partnershipBalls','last5OversRuns','lastWicket','tossInfo',
      'freeHit','legalBalls','matchOver','isInningOver','resultText','result','winner',
      'extras','wides','noBalls','byes','legByes','penalty','battingCard','bowlingCard','firstInningSummary',
      'battingSide','maxWickets','lastManBats','pendingBatterSlot','pendingBowler','dismissedBatters','retiredHurtBatters','teamHome','teamAway','freeHitEnabled'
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
    updated.matchType = str(updated.matchType, current.matchType, 30);
    updated.batter1Name = str(updated.batter1Name, current.batter1Name, 60);
    updated.batter2Name = str(updated.batter2Name, current.batter2Name, 60);
    updated.bowlerName = str(updated.bowlerName, current.bowlerName, 60);
    updated.lastWicket = str(updated.lastWicket, current.lastWicket, 120);
    updated.tossInfo = str(updated.tossInfo, current.tossInfo, 160);
    updated.runs = num(updated.runs, current.runs, 0, 9999);
    updated.wickets = Math.floor(num(updated.wickets, current.wickets, 0, 10));
    updated.totalOvers = num(updated.totalOvers, current.totalOvers, 1, 99);
    updated.overs = num(updated.overs, current.overs, 0, 99);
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
    updated.bowlerWickets = Math.floor(num(updated.bowlerWickets, current.bowlerWickets, 0, 10));
    updated.partnership = Math.floor(num(updated.partnership, current.partnership, 0, 9999));
    updated.partnershipBalls = Math.floor(num(updated.partnershipBalls, current.partnershipBalls, 0, 9999));
    updated.last5OversRuns = Math.floor(num(updated.last5OversRuns, current.last5OversRuns, 0, 9999));
    updated.crr = num(updated.crr, current.crr, 0, 999);
    updated.rrr = num(updated.rrr, current.rrr, 0, 999);
    const toBalls = (ov: number) => {
      const whole = Math.floor(ov + 1e-9);
      return whole * 6 + Math.round((ov - whole) * 10);
    };
    updated.legalBalls = updated.legalBalls !== undefined
      ? Math.floor(num(updated.legalBalls, toBalls(updated.overs), 0, 600))
      : toBalls(updated.overs);
    updated.freeHit = Boolean(updated.freeHit);
    const wicketCapForEnd = Math.max(1, Math.min(10, updated.maxWickets ?? 10));
    const autoCompletedByScore =
      updated.inning === 2 &&
      updated.target !== null &&
      updated.target !== undefined &&
      (updated.runs >= updated.target ||
        updated.wickets >= wicketCapForEnd ||
        (updated.totalOvers > 0 && updated.overs >= updated.totalOvers));
    updated.matchOver = Boolean(updated.matchOver || autoCompletedByScore);
    updated.isInningOver = Boolean(updated.isInningOver);
    if (updated.resultText !== undefined) updated.resultText = str(updated.resultText, '', 160);
    if (updated.result !== undefined) updated.result = str(updated.result, '', 160);
    if (updated.winner !== undefined) updated.winner = str(updated.winner, '', 60);
    if (updated.extras !== undefined) updated.extras = Math.floor(num(updated.extras, 0, 0, 999));
    if (updated.wides !== undefined) updated.wides = Math.floor(num(updated.wides, 0, 0, 999));
    if (updated.noBalls !== undefined) updated.noBalls = Math.floor(num(updated.noBalls, 0, 0, 999));
    if (updated.byes !== undefined) updated.byes = Math.floor(num(updated.byes, 0, 0, 999));
    if (updated.legByes !== undefined) updated.legByes = Math.floor(num(updated.legByes, 0, 0, 999));
    if (updated.penalty !== undefined) updated.penalty = Math.floor(num(updated.penalty, 0, 0, 999));
    if (updated.maxWickets !== undefined) updated.maxWickets = Math.floor(num(updated.maxWickets, 10, 1, 10));
    if (updated.lastManBats !== undefined) updated.lastManBats = Boolean(updated.lastManBats);
    if (updated.freeHitEnabled !== undefined) updated.freeHitEnabled = Boolean(updated.freeHitEnabled);
    if (updated.pendingBowler !== undefined) updated.pendingBowler = Boolean(updated.pendingBowler);
    if (updated.pendingBatterSlot !== undefined) {
      updated.pendingBatterSlot = updated.pendingBatterSlot === 'striker' || updated.pendingBatterSlot === 'nonStriker' ? updated.pendingBatterSlot : null;
    }
    if (updated.battingSide !== undefined) {
      updated.battingSide = updated.battingSide === 'home' || updated.battingSide === 'away' ? updated.battingSide : undefined;
    }
    if (updated.teamHome !== undefined) updated.teamHome = str(updated.teamHome, '', 60);
    if (updated.teamAway !== undefined) updated.teamAway = str(updated.teamAway, '', 60);
    if (Array.isArray(updated.dismissedBatters)) {
      updated.dismissedBatters = updated.dismissedBatters.slice(0, 22).map((n: any) => String(n).slice(0, 60));
    }
    if (Array.isArray(updated.retiredHurtBatters)) {
      updated.retiredHurtBatters = updated.retiredHurtBatters.slice(0, 22).map((n: any) => String(n).slice(0, 60));
    }
    if (Array.isArray(updated.lastBalls)) updated.lastBalls = updated.lastBalls.slice(-24).map((b: any) => String(b).slice(0, 12));
    else updated.lastBalls = current.lastBalls;
    // Increment seq on any meaningful scoreboard change (balls, bowler, batters, innings, wickets, overs, matchOver)
    // so clients & video-sync timelines never deduplicate/drop bowler-only or batter-only updates.
    const ballChangedForSeq = Boolean(score.lastBalls && JSON.stringify(score.lastBalls) !== JSON.stringify(current.lastBalls));
    const playerOrStateChanged =
      ballChangedForSeq ||
      updated.bowlerName !== current.bowlerName ||
      updated.bowlerOvers !== current.bowlerOvers ||
      updated.bowlerRuns !== current.bowlerRuns ||
      updated.bowlerWickets !== current.bowlerWickets ||
      updated.pendingBowler !== current.pendingBowler ||
      updated.batter1Name !== current.batter1Name ||
      updated.batter2Name !== current.batter2Name ||
      updated.pendingBatterSlot !== current.pendingBatterSlot ||
      updated.runs !== current.runs ||
      updated.wickets !== current.wickets ||
      updated.overs !== current.overs ||
      updated.inning !== current.inning ||
      updated.matchOver !== current.matchOver;
    if (playerOrStateChanged) {
      updated.seq = (current.seq ?? 0) + 1;
    }
    // Auto calculate CRR using exact legalBalls (avoids decimal-overs bug like 0.5 -> 20.00)
    if (updated.legalBalls && updated.legalBalls > 0) {
      updated.crr = parseFloat(((updated.runs * 6) / updated.legalBalls).toFixed(2));
    } else if (updated.overs > 0) {
      const lb = toBalls(updated.overs);
      updated.crr = lb > 0 ? parseFloat(((updated.runs * 6) / lb).toFixed(2)) : 0;
    } else {
      updated.crr = 0;
    }
    // Auto calculate RRR (and clear stale RRR once target is reached or overs are exhausted)
    if (updated.inning === 2 && updated.target && !updated.matchOver && updated.overs < updated.totalOvers && updated.runs < updated.target) {
      const ballsLeft = Math.max(0, toBalls(updated.totalOvers) - updated.legalBalls);
      const runsNeeded = Math.max(0, updated.target - updated.runs);
      updated.rrr = ballsLeft > 0 ? parseFloat(((runsNeeded / ballsLeft) * 6).toFixed(2)) : 0;
    } else {
      updated.rrr = 0;
    }
    matchScores.set(matchId, updated);
    // Clear any lingering DRS popup/review when transitioning to a new inning
    if (updated.inning !== current.inning) {
      clearDrsVoteBroadcast(matchId);
      io.to(`match:${matchId}`).emit('drs:state', closeDrsReview(matchId));
    }
    // Auto YT sync: tag score with YT stream second so viewers see it at the
    // same moment as the video (handles YouTube's live broadcast latency).
    let scoreEvent: { ytSeconds: number; scoredAt: number; score: MatchScore } | null = null;
    let baselineEvent: { ytSeconds: number; scoredAt: number; score: MatchScore } | null = null;
    let isYtMatch = false;
    let ytLiveEdgeNowSec = 0;
    try {
      const [streamInfo, clock] = await Promise.all([
        getCanonicalStreamInfo(matchId),
        getMatchClockState(matchId),
      ]);
      const streamUrl = streamInfo.url;
      if (streamUrl && isYouTubeUrl(streamUrl)) {
        isYtMatch = true;
        const delaySec = await getStreamSyncDelay(streamUrl);
        const serverNowMs = Date.now();
        // Prefer relative pressedAgoMs (immune to admin device vs server clock skew); clamp raw fallback conservatively
        const pressedAgoMs =
          typeof (score as any)?.pressedAgoMs === 'number' && Number.isFinite((score as any).pressedAgoMs)
            ? Math.max(0, Math.min(2500, Number((score as any).pressedAgoMs)))
            : null;
        const rawPressedMs =
          typeof (score as any)?.clientPressedAtMs === 'number' && Number.isFinite((score as any).clientPressedAtMs)
            ? Number((score as any).clientPressedAtMs)
            : serverNowMs;
        const clampedPressedMs =
          pressedAgoMs !== null
            ? serverNowMs - pressedAgoMs - 80
            : Math.max(serverNowMs - 600, Math.min(serverNowMs, rawPressedMs));
        let epoch = await getStreamEpoch(streamUrl);
        if (!epoch && !clock?.paused) {
          epoch = serverNowMs;
          await setStreamEpoch(streamUrl, epoch, { manual: false, calibrated: false });
          console.log('[ScoreSync] auto-set epoch for', slog(matchId));
        }
        // When stream feed is offline/paused, freeze timestamp at clock.frozenSec so scores never drift into the dead gap.
        const liveEdgeSec = clock?.paused
          ? Math.max(0, clock.frozenSec)
          : Math.max(0, (clampedPressedMs - (epoch ?? serverNowMs)) / 1000);
        ytLiveEdgeNowSec = clock?.paused
          ? Math.max(0, clock.frozenSec)
          : Math.max(0, (serverNowMs - (epoch ?? serverNowMs)) / 1000);
        const ytSeconds = Math.round((liveEdgeSec + delaySec) * 10) / 10;
        let arr = matchScoreTimeline.get(matchId) || [];
        if (arr.length === 0) {
          const persisted = await loadScoreTimeline(matchId);
          if (persisted.length > 0) {
            arr = persisted.map((e) => ({ ytSeconds: e.ytSeconds, scoredAt: e.scoredAt, score: e.score as MatchScore }));
          }
        }
        if (arr.length === 0) {
          // Record pre-ball snapshot 0.5s earlier so viewers waiting for ytSeconds never see a spoiler or blank gap.
          baselineEvent = {
            ytSeconds: Math.max(0, Math.round((ytSeconds - 0.5) * 10) / 10),
            scoredAt: clampedPressedMs - 500,
            score: { ...current },
          };
          arr.push(baselineEvent);
        }
        scoreEvent = { ytSeconds, scoredAt: clampedPressedMs, score: { ...updated } };
        arr.push(scoreEvent);
        arr.sort((a, b) => a.ytSeconds - b.ytSeconds || (a.score?.seq ?? 0) - (b.score?.seq ?? 0));
        if (arr.length > 400) arr.splice(0, arr.length - 400);
        matchScoreTimeline.set(matchId, arr);
        void saveScoreTimeline(matchId, arr);
        const targetVideoSec = ytLiveEdgeNowSec;
        io.to(`match:${matchId}`).emit('sync:state', {
          matchId,
          mode: 'yt',
          serverNowMs,
          epochMs: clock?.paused ? null : epoch,
          delaySec,
          targetVideoSec: Math.round(targetVideoSec * 10) / 10,
          paused: Boolean(clock?.paused),
          frozenSec: clock?.paused ? clock.frozenSec : null,
        });
      }
    } catch (e) {
      console.error('[ScoreSync] yt sync tag failed:', (e as any)?.message || e);
    }
    // Admin-only No-Spoiler mode: if delaySec > 0, hold public score & ball chips for X seconds
    // so viewers watching YouTube Live aren't spoiled. Scorer always receives instant score:scorer.
    const ballChanged = Boolean(score.lastBalls && JSON.stringify(score.lastBalls) !== JSON.stringify(current.lastBalls));
    const spoilerDelaySec = activeSpoilerDelay;
    const scoreScoredAtMs = Date.now();
    if (spoilerDelaySec > 0) {
      socket.emit('score:scorer', updated);
      if (!matchPublicScores.has(matchId)) {
        matchPublicScores.set(matchId, { ...current });
      }
      if (isUndo && wasInsideHold) {
        // Ball was undone before viewers ever saw it: cancel the pending reveal cleanly.
        clearPendingPublicScoreTimers(matchId);
        socket.emit('spoiler:hold', { matchId, untilMs: 0, delaySec: spoilerDelaySec });
      } else {
        const shouldResetHoldWindow = isDelivery || (ballChanged && !wasInsideHold);
        const holdUntilMs = shouldResetHoldWindow
          ? scoreScoredAtMs + spoilerDelaySec * 1000
          : Math.max(scoreScoredAtMs + 250, activeHoldUntil || scoreScoredAtMs + spoilerDelaySec * 1000);
        const delayMs = Math.max(200, holdUntilMs - scoreScoredAtMs);
        // Replace any prior pending emit with the latest state so rapid/follow-up updates never fire out of order.
        const prevTimers = pendingPublicScoreTimers.get(matchId);
        if (prevTimers) {
          for (const t of prevTimers) clearTimeout(t);
          pendingPublicScoreTimers.delete(matchId);
        }
        matchPublicHoldUntil.set(matchId, holdUntilMs);
        if (shouldResetHoldWindow) {
          matchPendingBallCount.set(matchId, 1);
          socket.emit('spoiler:hold', {
            matchId,
            untilMs: holdUntilMs,
            remainingMs: Math.max(0, holdUntilMs - scoreScoredAtMs),
            serverNowMs: scoreScoredAtMs,
            delaySec: spoilerDelaySec,
          });
        }
        const snapshotScore = { ...updated };
        const snapshotBaseline = baselineEvent ? { ...baselineEvent } : null;
        const snapshotEvent = scoreEvent ? { ...scoreEvent } : null;
        const snapshotBallChanged = ballChanged && !isUndo;
        const snapshotBallCode = snapshotBallChanged ? (snapshotScore.lastBalls[snapshotScore.lastBalls.length - 1] || '') : '';
        const snapshotWicketFell = snapshotBallChanged && snapshotScore.wickets > current.wickets;
        const snapshotNextBallKey = `${snapshotScore.inning}:${snapshotScore.legalBalls}:${snapshotScore.seq}`;
        const holdTimer = setTimeout(() => {
          untrackPendingTimer(matchId, holdTimer);
          matchPendingBallCount.delete(matchId);
          matchPublicHoldUntil.delete(matchId);
          matchPublicScores.set(matchId, snapshotScore);
          io.to(`match:${matchId}`).emit('score', snapshotScore);
          io.to(`scores:${matchId}`).emit('score:match', { matchId, score: snapshotScore });
          if (snapshotBaseline) io.to(`match:${matchId}`).emit('score:event', { matchId, ...snapshotBaseline });
          if (snapshotEvent) io.to(`match:${matchId}`).emit('score:event', { matchId, ...snapshotEvent });
          if (snapshotBallChanged && snapshotBallCode) {
            void resolveBallPrediction({
              matchId,
              ballCode: snapshotBallCode,
              nextBallKey: snapshotNextBallKey,
              wicketFell: snapshotWicketFell,
              io,
            });
          }
        }, delayMs);
        trackPendingTimer(matchId, holdTimer);
      }
    } else {
      matchPublicScores.set(matchId, updated);
      io.to(`match:${matchId}`).emit('score', updated);
      io.to(`scores:${matchId}`).emit('score:match', { matchId, score: updated });
      if (baselineEvent) io.to(`match:${matchId}`).emit('score:event', { matchId, ...baselineEvent });
      if (scoreEvent) io.to(`match:${matchId}`).emit('score:event', { matchId, ...scoreEvent });
      if (ballChanged && !isUndo) {
        const latestBallCode = updated.lastBalls[updated.lastBalls.length - 1] || '';
        if (latestBallCode) {
          void resolveBallPrediction({
            matchId,
            ballCode: latestBallCode,
            nextBallKey: `${updated.inning}:${updated.legalBalls}:${updated.seq}`,
            wicketFell: updated.wickets > current.wickets,
            io,
          });
        }
      }
    }
    // Durability: persist the whole live score so a restart can re-seed
    persistLiveScore(matchId, updated);
    ack?.({ ok: true, seq: updated.seq });

    // Lifecycle: auto-complete match once finished, otherwise move upcoming → live on first ball
    if (updated.matchOver) {
      const meta = preMeta || (await getMatchMeta(matchId));
      const matchTitle = meta?.title || 'Match';
      if (!meta || meta.status !== 'completed') {
        await supabase.from('matches').update({ status: 'completed' }).eq('id', matchId);
        matchMetaCache.set(matchId, { title: matchTitle, status: 'completed', ts: Date.now() });
        await terminateMatchStreams(matchId, {
          reason: 'match_completed',
          deactivateDbStreams: true,
          forceEndAll: true,
        });
        invalidateMatchesCache();
        invalidateGrowthCache();
        io.to(`match:${matchId}`).emit('match:update', { matchId, status: 'completed' });
        // Archive summary snapshot + finalize tight 5–10s highlights + lightweight clip window metadata
        const createdAt = new Date().toISOString();
        const finalized = await finalizeMatchHighlights(matchId);
        const summary: MatchSummary = {
          matchId,
          matchTitle,
          score: { ...updated },
          highlights: finalized,
          createdAt,
        };
        try {
          const { error: sumErr } = await supabase.from('match_summaries').insert({
            match_id: matchId,
            match_title: summary.matchTitle,
            score: summary.score,
            highlights: summary.highlights,
            created_at: createdAt,
          });
          if (sumErr) console.error('[Lifecycle] match_summaries insert error:', sumErr.message);
        } catch (err) {
          console.error('[Lifecycle] match_summaries insert error:', err);
        }
        const sumList = matchSummaries.get(matchId) || [];
        sumList.push(summary);
        matchSummaries.set(matchId, sumList);
        io.to(`match:${matchId}`).emit('highlight:summary', summary);
        io.to(`match:${matchId}`).emit('highlight:summary:list', sumList);
        const readyPkg = await buildHighlightPackage(matchId);
        io.to(`match:${matchId}`).emit('highlight:package', readyPkg);
        io.to(`match:${matchId}`).emit('highlight:list', readyPkg.highlights);
        io.to(`match:${matchId}`).emit('highlights:ready', { matchId, total: readyPkg.highlights.length });
        void enqueueMatchHighlightJob(matchId, io);
        enqueueNotification({ type: 'match_ended', matchId, matchTitle });
        console.log(`[Lifecycle] match ${slog(matchId)} auto-completed & locked`);
      }
    } else if (ballChanged) {
      const meta = preMeta || (await getMatchMeta(matchId));
      const matchTitle = meta?.title || 'Match';
      if (meta && meta.status === 'upcoming') {
        await supabase.from('matches').update({ status: 'live' }).eq('id', matchId);
        matchMetaCache.set(matchId, { title: matchTitle, status: 'live', ts: Date.now() });
        invalidateMatchesCache();
        io.to(`match:${matchId}`).emit('match:update', { matchId, status: 'live' });
        enqueueNotification({ type: 'match_started', matchId, matchTitle });
        console.log(`[Lifecycle] match ${slog(matchId)} transitioned upcoming → live`);
      }
    }

    // Persist new ball(s) to DB if lastBalls changed (handles rare multi-ball jumps safely)
    if (score.lastBalls && JSON.stringify(score.lastBalls) !== JSON.stringify(current.lastBalls)) {
      const prevArr = Array.isArray(current.lastBalls) ? current.lastBalls : [];
      const nextArr = Array.isArray(updated.lastBalls) ? updated.lastBalls : [];
      let newBalls: string[] = [];
      if (nextArr.length > prevArr.length && prevArr.every((b, idx) => nextArr[idx] === b)) {
        newBalls = nextArr.slice(prevArr.length, nextArr.length).slice(-5);
      } else if (nextArr.length > 0 && prevArr.length > 0) {
        // Handle capped rolling arrays by finding longest suffix-prefix overlap
        let overlap = 0;
        const maxCheck = Math.min(prevArr.length, nextArr.length);
        for (let k = maxCheck; k >= 1; k--) {
          let matched = true;
          for (let i = 0; i < k; i++) {
            if (prevArr[prevArr.length - k + i] !== nextArr[i]) {
              matched = false;
              break;
            }
          }
          if (matched) {
            overlap = k;
            break;
          }
        }
        const delta = nextArr.length - overlap;
        if (delta >= 1 && delta <= 5) {
          newBalls = nextArr.slice(overlap);
        } else {
          newBalls = [nextArr[nextArr.length - 1]];
        }
      } else if (nextArr.length > 0) {
        newBalls = [nextArr[nextArr.length - 1]];
      }
      const newBall = newBalls[newBalls.length - 1];
      if (newBall) {
        const overLabel = Math.floor(updated.overs) + 1;
        const cachedHistEntry = ballHistoryCache.get(matchId);
        for (let bi = 0; bi < newBalls.length; bi++) {
          const bCode = newBalls[bi];
          if (!bCode) continue;
          const ballRow = {
            match_id: matchId,
            inning: updated.inning,
            over_label: overLabel,
            ball: bCode,
            bowler_name: updated.bowlerName || '',
            batter1_name: updated.batter1Name || '',
            batter1_runs: updated.batter1Runs || 0,
            batter2_name: updated.batter2Name || '',
            batter2_runs: updated.batter2Runs || 0,
          };
          if (cachedHistEntry) {
            cachedHistEntry.rows.push({
              inning: updated.inning,
              overLabel,
              ball: bCode,
              bowler: updated.bowlerName || '',
              batter1: updated.batter1Name || '',
              batter1Runs: updated.batter1Runs || 0,
              batter2: updated.batter2Name || '',
              batter2Runs: updated.batter2Runs || 0,
            });
            cachedHistEntry.ts = Date.now();
          }
          const evIdForRow = bi === newBalls.length - 1 ? (clientEventId || null) : (clientEventId ? `${clientEventId}:${bi}` : null);
          supabase.from('ball_history').insert({
            ...ballRow,
            client_event_id: evIdForRow,
          }).then(async ({ error }) => {
            if (!error) return;
            if (/client_event_id/i.test(error.message || '')) {
              const { error: retryErr } = await supabase.from('ball_history').insert(ballRow);
              if (retryErr) console.error('ball_history fallback insert error:', retryErr.message);
              return;
            }
            console.error('ball_history insert error:', error.message);
          });
        }

        // AI Commentary on score:update — queue latest ball if previous TTS is still rendering
        console.log(`[CMT] score:update ball=${slog(newBall)} matchId=${slog(matchId)} enabled=${commentaryEnabled.get(matchId)} busy=${commentaryBusy.get(matchId)}`);
        if (commentaryEnabled.get(matchId)) {
          const pendingMap: Map<string, { newBall: string; snap: MatchScore; cYtSeconds: number | null }> =
            (global as any).__gcPendingCommentary || ((global as any).__gcPendingCommentary = new Map());
          const job = { newBall, snap: { ...updated }, cYtSeconds: scoreEvent ? scoreEvent.ytSeconds : null };
          if (commentaryBusy.get(matchId)) {
            pendingMap.set(matchId, job);
          } else {
            const runCommentaryJob = async (currentJob: { newBall: string; snap: MatchScore; cYtSeconds: number | null }) => {
              commentaryBusy.set(matchId, true);
              const voice = resolveVoiceKey(commentaryVoice.get(matchId) ?? DEFAULT_VOICE);
              const persona = resolvePersonaFromVoice(voice);
              try {
                console.log(`[CMT] generating text for ball=${slog(currentJob.newBall)} persona=${persona}...`);
                const meta = await getMatchMeta(matchId).catch(() => null);
                const rawTitle = meta?.title || '';
                const dashIdx = rawTitle.indexOf(' - ');
                const tournamentName = dashIdx > 0 ? rawTitle.slice(dashIdx + 3).trim() : undefined;
                const batterName = currentJob.snap.batter1Name || 'Batter';
                const bowlerName = currentJob.snap.bowlerName || 'Bowler';
                let streakState = matchStreakMemory.get(matchId);
                if (!streakState) {
                  streakState = { batters: new Map(), bowlers: new Map() };
                  matchStreakMemory.set(matchId, streakState);
                }
                const batHist = [...(streakState.batters.get(batterName) || []), currentJob.newBall].slice(-8);
                streakState.batters.set(batterName, batHist);
                const bowlHist = [...(streakState.bowlers.get(bowlerName) || []), currentJob.newBall].slice(-8);
                streakState.bowlers.set(bowlerName, bowlHist);
                const recentLines = (matchCommentaryMemory.get(matchId) || []).slice(-3);

                const generated = await generateCommentaryWithMeta({
                  ball: currentJob.newBall,
                  batter: batterName,
                  bowler: bowlerName,
                  runs: currentJob.snap.runs, wickets: currentJob.snap.wickets,
                  overs: currentJob.snap.overs, totalOvers: currentJob.snap.totalOvers,
                  battingTeam: currentJob.snap.battingTeam, bowlingTeam: currentJob.snap.bowlingTeam,
                  inning: currentJob.snap.inning, target: currentJob.snap.target,
                  crr: currentJob.snap.crr, rrr: currentJob.snap.rrr, lastBalls: currentJob.snap.lastBalls,
                  matchTitle: rawTitle || undefined,
                  tournamentName,
                  persona,
                  recentLines,
                  batterRecentBalls: batHist,
                  bowlerRecentBalls: bowlHist,
                  batterRuns: currentJob.snap.batter1Runs,
                  batterBalls: currentJob.snap.batter1Balls,
                  bowlerWickets: currentJob.snap.bowlerWickets,
                  bowlerRuns: currentJob.snap.bowlerRuns,
                });
                const text = generated.text;
                const speechText = generated.speechText || text;
                const momentTag = generated.moment.tag;
                const excitement = generated.moment.excitement;
                const banter = Boolean(generated.banter);
                const lines = generated.lines || [];
                console.log(`[CMT] text (${momentTag}/${excitement}${banter ? '/banter' : ''}): "${slog(text?.slice(0, 80))}"`);
                if (text) {
                  const displayText = stripSpeechTags(text);
                  const publicLines = lines.map((line) => ({
                    speaker: line.speaker,
                    text: stripSpeechTags(line.text),
                  }));
                  const rendered = await textToSpeech(speechText, voice, excitement, { lines, banter });
                  console.log(`[CMT] audio provider=${rendered.provider} voice=${voice} banter=${banter} mime=${rendered.mimeType} size=${rendered.buffer.length}`);
                  const clipId = `${Date.now()}-${currentJob.snap.seq}`;
                  const etag = `"${crypto.createHash('sha1').update(rendered.buffer).digest('hex').slice(0, 16)}"`;
                  const blob: CommentaryAudioBlob = { buffer: rendered.buffer, mimeType: rendered.mimeType, etag };
                  let clips = commentaryClipCache.get(matchId);
                  if (!clips) {
                    clips = new Map();
                    commentaryClipCache.set(matchId, clips);
                  }
                  const audioByVoice = new Map<string, CommentaryAudioBlob>();
                  const cdnUrlByVoice = new Map<string, string>();
                  audioByVoice.set(voice, blob);
                  const cdnUrl = await uploadCommentaryAudioToCdn(
                    rendered.buffer,
                    rendered.mimeType,
                    `${matchId}_${clipId}_${voice}`
                  );
                  if (cdnUrl) cdnUrlByVoice.set(voice, cdnUrl);
                  clips.set(clipId, { speechText, excitement, banter, lines, audioByVoice, cdnUrlByVoice });
                  while (clips.size > MAX_COMMENTARY_CLIPS) {
                    const oldest = clips.keys().next().value;
                    if (!oldest) break;
                    clips.delete(oldest);
                  }
                  commentaryTextCache.set(matchId, speechText);
                  commentaryAudioCache.set(matchId, blob);
                  const nextMem = [...(matchCommentaryMemory.get(matchId) || []), displayText].slice(-4);
                  matchCommentaryMemory.set(matchId, nextMem);
                  const apiAudioUrl = `/commentary/${matchId}/audio.mp3?clip=${encodeURIComponent(clipId)}`;
                  const audioUrl = cdnUrl || apiAudioUrl;
                  const cYtSeconds = currentJob.cYtSeconds;
                  const scoredAt = Date.now();
                  if (typeof cYtSeconds === 'number') {
                    let ctl = matchCommentaryTimeline.get(matchId) || [];
                    if (ctl.length === 0) {
                      const persistedCmt = await loadCommentaryTimeline(matchId);
                      if (persistedCmt.length > 0) ctl = persistedCmt;
                    }
                    ctl.push({ id: clipId, seq: currentJob.snap.seq, ytSeconds: cYtSeconds, scoredAt, text: displayText, audioUrl, apiAudioUrl, momentTag, excitement });
                    ctl.sort((a, b) => a.ytSeconds - b.ytSeconds || a.seq - b.seq);
                    if (ctl.length > 200) ctl.splice(0, ctl.length - 200);
                    matchCommentaryTimeline.set(matchId, ctl);
                    void saveCommentaryTimeline(matchId, ctl);
                  }
                  const emitCommentary = () => {
                    io.to(`match:${matchId}`).emit('commentary:audio', {
                      id: clipId,
                      seq: currentJob.snap.seq,
                      text: displayText,
                      audioUrl,
                      apiAudioUrl,
                      matchId,
                      ytSeconds: cYtSeconds,
                      scoredAt,
                      serverNowMs: Date.now(),
                      momentTag,
                      excitement,
                      voice,
                      banter,
                      lines: publicLines,
                    });
                    console.log(`[CMT] emitted commentary:audio clip=${slog(clipId)} provider=${rendered.provider} banter=${banter} cdn=${Boolean(cdnUrl)}`);
                  };
                  const remainMs = spoilerDelaySec > 0
                    ? Math.max(0, spoilerDelaySec * 1000 - (Date.now() - scoreScoredAtMs))
                    : 0;
                  if (remainMs > 200) {
                    const cmtTimer = setTimeout(() => {
                      untrackPendingTimer(matchId, cmtTimer);
                      emitCommentary();
                    }, remainMs);
                    trackPendingTimer(matchId, cmtTimer);
                  } else {
                    emitCommentary();
                  }
                }
              } catch (e: any) {
                console.error('[CMT] error:', e.message);
              } finally {
                commentaryBusy.set(matchId, false);
                const nextJob = pendingMap.get(matchId);
                if (nextJob && commentaryEnabled.get(matchId)) {
                  pendingMap.delete(matchId);
                  setImmediate(() => { void runCommentaryJob(nextJob); });
                } else {
                  pendingMap.delete(matchId);
                }
              }
            };
            setImmediate(() => { void runCommentaryJob(job); });
          }
        }
      }
    }

    // Smart anti-spam push notification rules:
    // - Ordinary 4s & 6s NEVER send push notifications.
    // - Wickets send at most 1 push every 90s per match (enforced in queue.ts).
    // - Special moments (hat-trick, boundary blitz, batter 50/100, team 50/100/150/200,
    //   5-wicket haul, all-out, innings break) send with a 2-min per-match cooldown.
    // - Under Admin No-Spoiler mode, push alerts wait the same delay so lock screens never spoil.
    const scheduleMatchNotification = (job: Parameters<typeof enqueueNotification>[0]) => {
      if (spoilerDelaySec > 0) {
        const nTimer = setTimeout(() => {
          untrackPendingTimer(matchId, nTimer);
          void enqueueNotification(job);
        }, spoilerDelaySec * 1000);
        trackPendingTimer(matchId, nTimer);
      } else {
        void enqueueNotification(job);
      }
    };

    const ballEventSeq = clientEventId || updated.seq;
    const isWicketFall = score.wickets !== undefined && score.wickets > (current.wickets ?? 0);
    const lastBallCode = ballChanged ? updated.lastBalls[updated.lastBalls.length - 1] || '' : '';

    if (isWicketFall || ballChanged || (!current.isInningOver && updated.isInningOver)) {
      const moment = detectSpecialMoment(updated, current, isWicketFall ? 'W' : lastBallCode);
      if (moment) {
        const meta = await getMatchMeta(matchId);
        const title = meta?.title || 'Match';
        scheduleMatchNotification({
          type: 'special_moment',
          matchId,
          matchTitle: title,
          title: moment.title,
          body: moment.body,
          seq: updated.seq,
          eventId: `gc-moment-${matchId}-${ballEventSeq}`,
        });
      } else if (isWicketFall) {
        const meta = await getMatchMeta(matchId);
        const title = meta?.title || 'Match';
        const lastBatter = updated.batter1Name || updated.batter2Name || 'Batter';
        scheduleMatchNotification({
          type: 'wicket',
          matchId,
          matchTitle: title,
          batter: lastBatter,
          bowler: updated.bowlerName || undefined,
          score: `${updated.runs}/${updated.wickets}`,
          overs: updated.overs,
          seq: updated.seq,
          eventId: `gc-wicket-${matchId}-${ballEventSeq}`,
        });
      }
    }
      } catch (err) {
        console.error('score:update failed:', (err as any)?.message || err);
        ack?.({ ok: false, reason: 'error' });
      }
    };
    const prevLock = scoreUpdateLocks.get(matchId) || Promise.resolve();
    const nextLock = prevLock.then(runUpdate, runUpdate).finally(() => {
      if (scoreUpdateLocks.get(matchId) === nextLock) scoreUpdateLocks.delete(matchId);
    });
    scoreUpdateLocks.set(matchId, nextLock);
    await nextLock;
  });

  // Admin â€” toggle AI commentary on/off for a match (role + ownership required)
  socket.on('commentary:toggle', async ({ matchId, enabled }: { matchId: string; enabled: boolean }) => {
    if (!isAdmin(socket) || !(await ownsMatch(matchId))) {
      console.warn('commentary:toggle rejected â€” not an authorised admin:', slog(socket.id), slog(matchId));
      return;
    }
    commentaryEnabled.set(matchId, enabled);
    const voice = commentaryVoice.get(matchId) ?? DEFAULT_VOICE;
    console.log(`[CMT] toggle matchId=${slog(matchId)} enabled=${enabled}`);
    const payload = { enabled, voice, voices: TTS_VOICES };
    socket.emit('commentary:state', payload);
    io.to(`match:${matchId}`).emit('commentary:state', payload);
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
    const nextVoice = resolveVoiceKey(voice);
    commentaryVoice.set(matchId, nextVoice);
    console.log(`[CMT] voice set matchId=${slog(matchId)} voice=${slog(nextVoice)}`);
    io.to(`match:${matchId}`).emit('commentary:state', { enabled: commentaryEnabled.get(matchId) ?? false, voice: nextVoice, voices: TTS_VOICES });
  });

  // Admin â€” add highlight (save to DB + broadcast; role + ownership required)
  const highlightAddTimes = new Map<string, number[]>();
  socket.on('highlight:add', async ({ matchId, highlight }: { matchId: string; highlight: Highlight }) => {
    if (!(await canScoreMatch(matchId))) {
      console.warn('highlight:add rejected — not authorised:', slog(socket.id), slog(matchId));
      return;
    }
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) {
      console.error('highlight:add â€” invalid matchId:', matchId);
      return;
    }
    // Server-side absolute yt seconds from the persisted stream epoch + pause-clock guard.
    // The admin's local clock is stale/unreliable (device drift, second tabs,
    // refreshes) AND re-zeroing per match breaks a continuous feed — the epoch
    // (marked once per stream URL) always wins when it exists.
    // Always anchor highlights to canonical Main Camera (graceful fallback if offline)
    let ytSeconds = Math.max(0, Math.round(Number(highlight.ytSeconds) || 0));
    let ytVideoId = (highlight.ytVideoId || '').trim();
    const [sInfo, clock] = await Promise.all([
      getCanonicalStreamInfo(matchId),
      getMatchClockState(matchId),
    ]);
    const streamUrl = sInfo.url;
    if (streamUrl) {
      const m = streamUrl.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
      const canonicalYtId = m?.[1] || '';
      const [epoch, delaySec] = await Promise.all([getStreamEpoch(streamUrl), getStreamSyncDelay(streamUrl)]);
      if (clock?.paused) {
        const pausedElapsed = Math.max(0, clock.frozenSec + delaySec);
        ytSeconds = Math.max(0, Math.round(pausedElapsed - sInfo.offsetSec));
        if (canonicalYtId) ytVideoId = canonicalYtId;
      } else if (epoch) {
        // Subtract camera segment offset so clips land on the exact second inside that recording!
        const unifiedElapsed = Math.max(0, (Date.now() - epoch) / 1000 + delaySec);
        ytSeconds = Math.max(0, Math.round(unifiedElapsed - sInfo.offsetSec));
        if (canonicalYtId) ytVideoId = canonicalYtId;
      } else if (!ytVideoId && canonicalYtId) {
        ytVideoId = canonicalYtId;
      }
    } else if (!ytVideoId) {
      // Winning/final ball highlight can arrive right after score:update deactivated streams; recover from match's stream rows
      try {
        const { data: pastStreams } = await supabase
          .from('streams')
          .select('hls_url, camera_name, rtmp_key, is_active')
          .eq('match_id', matchId)
          .order('is_active', { ascending: false })
          .limit(10);
        if (Array.isArray(pastStreams) && pastStreams.length > 0) {
          const { stream: canonical } = pickCanonicalStream(pastStreams);
          const ordered = canonical ? [canonical, ...pastStreams.filter((s) => s !== canonical)] : pastStreams;
          for (const s of ordered) {
            const m = String((s as any)?.hls_url || '').match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
            if (m) { ytVideoId = m[1]; break; }
          }
        }
      } catch {}
    }
    const hlType = String(highlight.type || '').trim().toUpperCase();
    const hlLabel = String(highlight.label || 'Highlight').slice(0, 120);
    const hlBatter = String(highlight.batter || '').slice(0, 60);

    // Prevent accidental double-tap / reconnect-retry duplicate highlights within 3 seconds at the exact same second
    const existingList = getHighlights(matchId);
    const dupRecent = existingList.some((h) => {
      const ts = Date.parse(h.created_at || '');
      return (
        h.type === hlType &&
        h.label === hlLabel &&
        Math.abs((h.ytSeconds || 0) - ytSeconds) <= 1 &&
        Number.isFinite(ts) &&
        Date.now() - ts < 3000
      );
    });
    if (dupRecent) {
      return;
    }

    // Save to Supabase — check DB errors so highlight failures are never silent.
    // Note: legacy schemas may enforce CHECK (type IN ('4','6','W')); skip noisy failure on NB/WD if rejected.
    const { data, error: hlInsertErr } = await supabase.from('highlights').insert({
      match_id: matchId,
      type: hlType,
      label: hlLabel,
      yt_video_id: ytVideoId,
      yt_seconds: Math.max(0, Math.round(ytSeconds)),
      batter: hlBatter,
    }).select().single();
    if (hlInsertErr) {
      const isTypeCheck = /highlights_type_check|check constraint/i.test(hlInsertErr.message || '') && (hlType === 'NB' || hlType === 'WD');
      if (isTypeCheck) {
        console.warn(`[Highlights] DB schema rejects type="${slog(hlType)}" for match ${slog(matchId)} (run migration to allow NB/WD). Skipping DB row.`);
      } else {
        console.error(`[Highlights] insert failed for match ${slog(matchId)} type=${slog(hlType)}:`, hlInsertErr.message);
      }
    }
    // Use DB id if available, else fallback to in-memory for supported highlight types
    const saved: Highlight = data ? {
      id: data.id, type: data.type, label: data.label,
      ytVideoId: data.yt_video_id || ytVideoId, ytSeconds: data.yt_seconds,
      batter: data.batter, created_at: data.created_at,
    } : { ...highlight, type: hlType as Highlight['type'], ytVideoId, ytSeconds: Math.max(0, Math.round(ytSeconds)) };
    invalidateHighlightsCache(matchId);
    const list = getHighlights(matchId);
    list.push(saved);
    if (list.length > 100) list.shift();
    const metaAfter = await getMatchMeta(matchId);
    if (metaAfter?.status === 'completed') {
      await finalizeMatchHighlights(matchId);
    }
    const pkg = await buildHighlightPackage(matchId);
    io.to(`match:${matchId}`).emit('highlight:package', pkg);
    io.to(`match:${matchId}`).emit('highlight:list', pkg.ready ? pkg.highlights : []);
    if (pkg.ready) {
      io.to(`match:${matchId}`).emit('highlights:ready', { matchId, total: pkg.highlights.length });
    }
  });

  // Admin — edit a saved highlight (fix seconds / backfill videoId / relabel)
  socket.on('highlight:edit', async ({ matchId, id, patch }: { matchId: string; id: string; patch: { label?: string; yt_video_id?: string; yt_seconds?: number; batter?: string } }) => {
    if (!isAdmin(socket) || !(await ownsMatch(matchId))) {
      console.warn('highlight:edit rejected — not an authorised admin:', slog(socket.id), slog(matchId));
      return;
    }
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId) || !id || !patch) {
      console.error('highlight:edit — invalid payload');
      return;
    }
    const updates: Record<string, unknown> = {};
    if (patch.label !== undefined) updates.label = String(patch.label).slice(0, 120);
    if (patch.yt_video_id !== undefined) updates.yt_video_id = String(patch.yt_video_id).slice(0, 24);
    if (patch.yt_seconds !== undefined) updates.yt_seconds = Math.max(0, Math.round(patch.yt_seconds));
    if (patch.batter !== undefined) updates.batter = String(patch.batter).slice(0, 40);
    if (Object.keys(updates).length === 0) return;
    await supabase.from('highlights').update(updates).eq('id', id).eq('match_id', matchId);
    void cancelJobsForHighlight(id, matchId);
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
    const meta = await getMatchMeta(matchId);
    if (meta?.status === 'completed') {
      await finalizeMatchHighlights(matchId, { clearIfEmpty: true });
    } else {
      invalidateHighlightsCache(matchId);
    }
    matchHighlights.set(matchId, list);
    const pkg = await buildHighlightPackage(matchId);
    io.to(`match:${matchId}`).emit('highlight:package', pkg);
    io.to(`match:${matchId}`).emit('highlight:list', pkg.ready ? pkg.highlights : []);
  });

  // Admin — delete a wrongly captured highlight
  socket.on('highlight:remove', async ({ matchId, id }: { matchId: string; id: string }) => {
    if (!isAdmin(socket) || !(await ownsMatch(matchId))) {
      console.warn('highlight:remove rejected — not an authorised admin:', slog(socket.id), slog(matchId));
      return;
    }
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId) || !id) {
      console.error('highlight:remove — invalid payload');
      return;
    }
    await supabase.from('highlights').delete().eq('id', id).eq('match_id', matchId);
    void cancelJobsForHighlight(id, matchId);
    const meta = await getMatchMeta(matchId);
    if (meta?.status === 'completed') {
      await finalizeMatchHighlights(matchId, { clearIfEmpty: true });
    } else {
      invalidateHighlightsCache(matchId);
    }
    const list = getHighlights(matchId).filter((h) => h.id !== id);
    matchHighlights.set(matchId, list);
    const pkg = await buildHighlightPackage(matchId);
    io.to(`match:${matchId}`).emit('highlight:package', pkg);
    io.to(`match:${matchId}`).emit('highlight:list', pkg.ready ? pkg.highlights : []);
  });

  // Scorer — revert the most recent phantom wicket highlight within 3 minutes when DRS gives NOT OUT / Undo
  socket.on('highlight:revert-last', async ({ matchId, type = 'W' }: { matchId: string; type?: string }) => {
    if (!(await canScoreMatch(matchId))) return;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) return;
    const safeType = String(type || 'W').toUpperCase().slice(0, 4);
    const cutoffIso = new Date(Date.now() - 180_000).toISOString();
    const { data: recent } = await supabase
      .from('highlights')
      .select('id, created_at')
      .eq('match_id', matchId)
      .eq('type', safeType)
      .gte('created_at', cutoffIso)
      .order('created_at', { ascending: false })
      .limit(1);
    const targetId = recent?.[0]?.id;
    if (!targetId) return;
    await supabase.from('highlights').delete().eq('id', targetId).eq('match_id', matchId);
    void cancelJobsForHighlight(targetId, matchId);
    const meta = await getMatchMeta(matchId);
    if (meta?.status === 'completed') {
      await finalizeMatchHighlights(matchId, { clearIfEmpty: true });
    } else {
      invalidateHighlightsCache(matchId);
    }
    matchHighlights.set(matchId, getHighlights(matchId).filter((h) => h.id !== targetId));
    const pkg = await buildHighlightPackage(matchId);
    io.to(`match:${matchId}`).emit('highlight:package', pkg);
    io.to(`match:${matchId}`).emit('highlight:list', pkg.ready ? pkg.highlights : []);
  });

  socket.on('highlight:get', async ({ matchId }: { matchId: string }) => {
    try {
      const pkg = await buildHighlightPackage(matchId);
      if (pkg.ready) {
        matchHighlights.set(matchId, pkg.highlights);
      }
      socket.emit('highlight:package', pkg);
      socket.emit('highlight:list', pkg.ready ? pkg.highlights : []);
    } catch (err) {
      console.error('highlight:get error:', err);
      socket.emit('highlight:list', []);
    }
  });

  // â”€â”€ Stream epoch â€” one continuous YT feed, many back-to-back matches â”€â”€
  // Mark ONCE per stream URL (stored server-side in Redis, not the admin's
  // tab): match 2 on the same feed must NOT re-zero, its highlights continue
  // at absolute timestamps right after match 1 ended.

  // Admin / scorer — mark the epoch. Idempotent per URL: if an epoch already runs for
  // this feed it is returned unchanged unless explicit ytSeconds is passed.
  socket.on('stream:mark-start', async ({ matchId, ytSeconds }: { matchId: string; ytSeconds?: number }) => {
    if (!(await canScoreMatch(matchId))) {
      console.warn('stream:mark-start rejected — not authorised:', slog(socket.id), slog(matchId));
      return;
    }
    const url = await getActiveStreamUrl(matchId);
    if (!url) {
      socket.emit('stream:epoch', { epochMs: null, url: '', error: 'no_active_stream' });
      return;
    }
    const [delaySec, manualDelay, clock] = await Promise.all([
      getStreamSyncDelay(url),
      isManualSyncDelay(url),
      getMatchClockState(matchId),
    ]);
    const serverNowMs = Date.now();
    if (typeof ytSeconds === 'number' && Number.isFinite(ytSeconds) && ytSeconds >= 0) {
      const clamped = Math.min(86400, ytSeconds);
      const epoch = serverNowMs - Math.floor(clamped * 1000);
      await setStreamEpoch(url, epoch, { manual: true, calibrated: true });
      await markMatchClockRunning(matchId, url, clamped);
      epochSamples.set(url, [epoch]);
      const payload = {
        epochMs: epoch,
        serverNowMs,
        url,
        epochSeconds: Math.floor((serverNowMs - epoch) / 1000),
        delaySec,
        manualDelay,
        manual: true,
        calibrated: true,
        paused: false,
        frozenSec: null,
      };
      socket.emit('stream:epoch', payload);
      io.to(`match:${matchId}`).emit('stream:epoch', payload);
      io.to(`match:${matchId}`).emit('sync:state', {
        matchId,
        mode: 'yt',
        serverNowMs,
        epochMs: epoch,
        delaySec,
        targetVideoSec: Math.max(0, Math.round(((serverNowMs - epoch) / 1000) * 10) / 10),
        paused: false,
        frozenSec: null,
      });
      return;
    }
    if (clock?.paused) {
      socket.emit('stream:epoch', {
        epochMs: null,
        serverNowMs,
        url,
        delaySec,
        manualDelay,
        manual: false,
        calibrated: true,
        paused: true,
        frozenSec: clock.frozenSec,
        epochSeconds: Math.floor(clock.frozenSec),
      });
      return;
    }
    const existing = await getStreamEpoch(url);
    const manual = await isManualStreamEpoch(url);
    const calibrated = await isStreamEpochCalibratedAsync(url);
    if (existing) {
      socket.emit('stream:epoch', {
        epochMs: existing,
        serverNowMs,
        url,
        alreadyRunning: true,
        delaySec,
        manualDelay,
        manual,
        calibrated,
        paused: false,
        frozenSec: null,
        epochSeconds: Math.floor((serverNowMs - existing) / 1000),
      });
      return;
    }
    const epoch = serverNowMs;
    await setStreamEpoch(url, epoch, { manual: false, calibrated: false });
    await markMatchClockRunning(matchId, url, 0);
    console.log(`[StreamEpoch] marked match=${slog(matchId)} epoch=${epoch}`);
    const payload = {
      epochMs: epoch,
      serverNowMs,
      url,
      epochSeconds: 0,
      delaySec,
      manualDelay,
      manual: false,
      calibrated: false,
      paused: false,
      frozenSec: null,
    };
    socket.emit('stream:epoch', payload);
    io.to(`match:${matchId}`).emit('stream:epoch', payload);
  });

  // Admin / scorer — explicitly set current elapsed YouTube stream time (seconds)
  socket.on('stream:time:set', async ({ matchId, elapsedSec, url: clientUrl }: { matchId: string; elapsedSec: number; url?: string }) => {
    if (!(await canScoreMatch(matchId))) return;
    if (typeof elapsedSec !== 'number' || !Number.isFinite(elapsedSec) || elapsedSec < 0) return;
    const clamped = Math.min(86400, Math.round(elapsedSec));
    let url = await getActiveStreamUrl(matchId);
    if (!url && typeof clientUrl === 'string' && isYouTubeUrl(clientUrl)) {
      url = clientUrl.slice(0, 300);
    }
    if (!url) {
      socket.emit('stream:epoch', { epochMs: null, url: '', error: 'no_active_stream' });
      return;
    }
    const [delaySec, manualDelay] = await Promise.all([getStreamSyncDelay(url), isManualSyncDelay(url)]);
    const serverNowMs = Date.now();
    const epoch = serverNowMs - Math.floor(clamped * 1000);
    await setStreamEpoch(url, epoch, { manual: true, calibrated: true });
    await markMatchClockRunning(matchId, url, clamped);
    epochSamples.set(url, [epoch]);
    const payload = {
      epochMs: epoch,
      serverNowMs,
      url,
      epochSeconds: clamped,
      delaySec,
      manualDelay,
      manual: true,
      calibrated: true,
      paused: false,
      frozenSec: null,
    };
    socket.emit('stream:epoch', payload);
    io.to(`match:${matchId}`).emit('stream:epoch', payload);
    io.to(`match:${matchId}`).emit('sync:state', {
      matchId,
      mode: 'yt',
      serverNowMs,
      epochMs: epoch,
      delaySec,
      targetVideoSec: clamped,
      paused: false,
      frozenSec: null,
    });
  });

  // Admin or scorer — set or reset to auto YouTube live stream broadcast delay (0-45s)
  socket.on('stream:sync-delay:set', async ({ matchId, delaySec, auto }: { matchId: string; delaySec?: number; auto?: boolean }) => {
    if (!(await canScoreMatch(matchId))) return;
    const url = await getActiveStreamUrl(matchId);
    if (!url) return;
    const prevDelay = await getStreamSyncDelay(url);
    const profile = auto ? await getStreamLatencyProfile(url) : null;
    const autoDefault = profile ? LATENCY_DEFAULT_DELAY_SEC[profile] : DEFAULT_YT_SYNC_DELAY_SEC;
    const nextDelay = auto
      ? await setStreamSyncDelay(url, autoDefault, { manual: false })
      : await setStreamSyncDelay(url, Number(delaySec ?? DEFAULT_YT_SYNC_DELAY_SEC), { manual: true });
    const [epoch, manual, clock] = await Promise.all([
      getStreamEpoch(url),
      isManualStreamEpoch(url),
      getMatchClockState(matchId),
    ]);
    const serverNowMs = Date.now();
    const isPaused = Boolean(clock?.paused);
    const targetVideoSec = isPaused
      ? Math.max(0, clock!.frozenSec)
      : epoch
        ? Math.max(0, Math.round(((serverNowMs - epoch) / 1000) * 10) / 10)
        : null;
    // Shift any still-pending (unrevealed) score & commentary events by the delay delta so tweaks apply immediately
    const delayDelta = nextDelay - prevDelay;
    if (delayDelta !== 0 && targetVideoSec !== null) {
      const tl = matchScoreTimeline.get(matchId);
      if (tl && tl.length > 0) {
        let changed = false;
        const nextTl = tl.map((e) => {
          if (e.ytSeconds > targetVideoSec) {
            changed = true;
            return { ...e, ytSeconds: Math.max(targetVideoSec, Math.round((e.ytSeconds + delayDelta) * 10) / 10) };
          }
          return e;
        });
        if (changed) {
          nextTl.sort((a, b) => a.ytSeconds - b.ytSeconds || (a.score?.seq ?? 0) - (b.score?.seq ?? 0));
          matchScoreTimeline.set(matchId, nextTl);
          void saveScoreTimeline(matchId, nextTl);
          clearPendingPublicScoreTimers(matchId);
          for (const e of nextTl) {
            if (e.ytSeconds > targetVideoSec) {
              scheduleDelayedPublicScoreEmit(matchId, e.ytSeconds, e.score, targetVideoSec);
            }
          }
          io.to(`match:${matchId}`).emit('score:timeline', {
            matchId,
            events: nextTl.slice(-250),
            epochMs: isPaused ? null : epoch,
            delaySec: nextDelay,
            serverNowMs,
          });
        }
      }
      const ctl = matchCommentaryTimeline.get(matchId);
      if (ctl && ctl.length > 0) {
        let changedCmt = false;
        const nextCtl = ctl.map((e) => {
          if (e.ytSeconds > targetVideoSec) {
            changedCmt = true;
            return { ...e, ytSeconds: Math.max(targetVideoSec, Math.round((e.ytSeconds + delayDelta) * 10) / 10) };
          }
          return e;
        });
        if (changedCmt) {
          nextCtl.sort((a, b) => a.ytSeconds - b.ytSeconds || a.seq - b.seq);
          matchCommentaryTimeline.set(matchId, nextCtl);
          void saveCommentaryTimeline(matchId, nextCtl);
          io.to(`match:${matchId}`).emit('commentary:timeline', {
            matchId,
            events: nextCtl.slice(-120),
            serverNowMs,
          });
        }
      }
    }
    io.to(`match:${matchId}`).emit('stream:epoch', {
      epochMs: isPaused ? null : epoch,
      serverNowMs,
      url,
      delaySec: nextDelay,
      manualDelay: !auto,
      manual,
      calibrated: await isStreamEpochCalibratedAsync(url),
      paused: isPaused,
      frozenSec: isPaused ? clock!.frozenSec : null,
      epochSeconds: isPaused ? Math.floor(clock!.frozenSec) : (epoch ? Math.floor((serverNowMs - epoch) / 1000) : 0),
    });
    io.to(`match:${matchId}`).emit('sync:state', {
      matchId,
      mode: 'yt',
      serverNowMs,
      epochMs: isPaused ? null : epoch,
      delaySec: nextDelay,
      targetVideoSec,
      paused: isPaused,
      frozenSec: isPaused ? clock!.frozenSec : null,
    });
  });

  // Admin — explicit re-mark (physical feed restart: new recording, new VOD 0:00)
  socket.on('stream:epoch:clear', async ({ matchId }: { matchId: string }) => {
    if (!isAdmin(socket) || !(await ownsMatch(matchId))) {
      console.warn('stream:epoch:clear rejected — not an authorised admin:', slog(socket.id), slog(matchId));
      return;
    }
    const url = await getActiveStreamUrl(matchId);
    await clearStreamEpoch(url);
    epochSamples.delete(url);
    delaySamples.delete(url);
    const clearedPayload = { epochMs: null, serverNowMs: Date.now(), url, cleared: true, manual: false, calibrated: false, paused: false, frozenSec: null };
    socket.emit('stream:epoch', clearedPayload);
    io.to(`match:${matchId}`).emit('stream:epoch', clearedPayload);
    io.to(`match:${matchId}`).emit('sync:state', {
      matchId,
      mode: url && isYouTubeUrl(url) ? 'yt' : 'live',
      serverNowMs: clearedPayload.serverNowMs,
      epochMs: null,
      targetVideoSec: null,
      paused: false,
      frozenSec: null,
      cleared: true,
    });
  });

  const epochSamples = (global as any).__gcEpochSamples || ((global as any).__gcEpochSamples = new Map<string, number[]>());
  const delaySamples = (global as any).__gcDelaySamples || ((global as any).__gcDelaySamples = new Map<string, number[]>());
  const lastHealthyLiveEdgeByMatch: Map<string, number> =
    (global as any).__gcLastHealthyLiveEdge || ((global as any).__gcLastHealthyLiveEdge = new Map<string, number>());
  let lastViewerLiveEdgeAt = 0;

  async function calibrateEpochFromTelemetry(params: {
    matchId: string;
    ytSeconds: number;
    duration?: number;
    clientUrl?: string;
    force?: boolean;
    trusted: boolean;
  }) {
    const { matchId, ytSeconds, duration, clientUrl, force, trusted } = params;
    const url = (typeof clientUrl === 'string' && isYouTubeUrl(clientUrl) ? clientUrl : '') || await getActiveStreamUrl(matchId);
    if (!url || !isYouTubeUrl(url)) return;
    if ((await isManualStreamEpoch(url)) && !force) return;

    // If a trusted admin/co-streamer player is actively sending valid live telemetry for a live match
    // whose streaming_enabled is NOT false, auto-heal any stale clock.paused state (e.g. after a 1-hr pause/restart).
    const clock = await getMatchClockState(matchId);
    if (clock?.paused && !force) {
      if (!trusted) return;
      const { data: matchRow } = await supabase
        .from('matches')
        .select('streaming_enabled, status')
        .eq('id', matchId)
        .maybeSingle();
      if (matchRow && ((matchRow as any).streaming_enabled === false || (matchRow as any).status === 'completed')) {
        return;
      }
      const resumed = await resumeMatchStreamClock(matchId, url);
      await markStreamLive(matchId, { streamUrl: url });
      const nowHeal = Date.now();
      lastHealthyLiveEdgeByMatch.set(matchId, nowHeal);
      io.to(`match:${matchId}`).emit('stream:epoch', {
        epochMs: resumed.epochMs,
        serverNowMs: nowHeal,
        url,
        delaySec: resumed.delaySec,
        paused: false,
        frozenSec: resumed.resumedFromSec,
        epochSeconds: Math.floor(resumed.resumedFromSec),
      });
      io.to(`match:${matchId}`).emit('sync:state', {
        matchId,
        mode: isYouTubeUrl(url) ? 'yt' : 'hls',
        serverNowMs: nowHeal,
        epochMs: resumed.epochMs,
        delaySec: resumed.delaySec,
        targetVideoSec: resumed.resumedFromSec,
        paused: false,
        frozenSec: resumed.resumedFromSec,
      });
      io.to(`match:${matchId}`).emit('stream:feed:online', {
        matchId,
        url,
        resumedFromSec: resumed.resumedFromSec,
      });
    }
    lastHealthyLiveEdgeByMatch.set(matchId, Date.now());

    const validCurrent = typeof ytSeconds === 'number' && Number.isFinite(ytSeconds) && ytSeconds >= 0 && ytSeconds <= 86400;
    const validDuration = typeof duration === 'number' && Number.isFinite(duration) && duration > 0 && duration <= 86400;
    // Always anchor epoch to actual player currentTime (`ytSeconds`) — NEVER fall back to DVR duration (1h/12h caps)!
    const effectiveYt = validCurrent && ytSeconds >= 0.5 ? ytSeconds : null;
    if (effectiveYt === null) return;

    // Auto-infer total camera -> PRISM/RTMP -> YouTube ingest -> Watch player latency when not manually locked
    const prevDelaySec = await getStreamSyncDelay(url);
    let delaySec = prevDelaySec;
    const manualDelay = await isManualSyncDelay(url);
    const offsetSec = await getStreamOffsetSec(url);
    const rawApproxYt = Math.max(0, effectiveYt - offsetSec);
    const existing = await getStreamEpoch(url);
    const wasCalibrated = await isStreamEpochCalibratedAsync(url);
    const nowMs = Date.now();
    const existingAgeSec = existing !== null ? Math.max(0, (nowMs - existing) / 1000) : null;

    // Reject suspicious YouTube Live DVR cap jumps (e.g., 3600s / 1:00:00 or 43200s / 12:00:00) even when forced
    if (validDuration && duration >= 1800) {
      const isStandardDvrCap =
        Math.abs(duration - 3600) <= 20 ||
        Math.abs(duration - 7200) <= 20 ||
        Math.abs(duration - 14400) <= 30 ||
        Math.abs(duration - 43200) <= 45;
      const nearDvrCeiling = rawApproxYt >= duration - 25;
      const streamTooYoungForCap = existingAgeSec !== null && existingAgeSec < duration - 300;
      if (nearDvrCeiling && isStandardDvrCap && (existing === null || streamTooYoungForCap)) {
        console.warn(`[Sync] Ignoring suspicious DVR-cap epoch report match=${slog(matchId)} yt=${effectiveYt}s dur=${duration}s existingAge=${existingAgeSec ?? 'none'}s`);
        return;
      }
      if (nearDvrCeiling && streamTooYoungForCap && existingAgeSec! < 25 * 60 && duration >= 3500) {
        console.warn(`[Sync] Ignoring implausible jump to video ceiling match=${slog(matchId)} yt=${effectiveYt}s dur=${duration}s existingAge=${existingAgeSec}s`);
        return;
      }
    }

    // Reject rewound embeds/probes (>25s behind live DVR edge) unless admin explicitly forced calibration
    if (validCurrent && validDuration && duration > 60 && duration - rawApproxYt > 25 && !force) {
      return;
    }
    if (!manualDelay && validCurrent && validDuration && duration >= rawApproxYt && duration - rawApproxYt <= 45) {
      const gap = duration - rawApproxYt;
      const dArr = delaySamples.get(url) || [];
      dArr.push(gap);
      if (dArr.length > 7) dArr.shift();
      delaySamples.set(url, dArr);
      const dSorted = dArr.slice().sort((a: number, b: number) => a - b);
      const medGap = dSorted[Math.floor(dSorted.length / 2)];
      const profile = await getStreamLatencyProfile(url);
      const inferred = computeAutoYtSyncDelaySec(medGap, profile);
      if (Math.abs(inferred - delaySec) >= 1 && (dArr.length >= 2 || trusted)) {
        delaySec = await setStreamSyncDelay(url, inferred, { manual: false });
      }
    }

    const implied = nowMs - Math.round(effectiveYt * 1000);

    const broadcastCalibration = async (nextEpoch: number) => {
      await setStreamEpoch(url, nextEpoch, { manual: false, calibrated: true });
      await markMatchClockRunning(matchId, url, Math.max(0, (nowMs - nextEpoch) / 1000));
      // Shift timeline entries on first real calibration (>= 3s) OR on a forced correction fixing a poisoned clock (>= 30s)
      const shiftSec = existing !== null ? (existing - nextEpoch) / 1000 + (delaySec - prevDelaySec) : 0;
      const shouldShiftTimeline =
        existing !== null &&
        Math.abs(shiftSec) <= 14400 &&
        ((!wasCalibrated && Math.abs(shiftSec) >= 3) || (Boolean(force) && Math.abs(shiftSec) >= 30));
      if (shouldShiftTimeline) {
        if (Math.abs(shiftSec) >= 3) {
          const tl = matchScoreTimeline.get(matchId);
          if (tl && tl.length > 0 && tl.length <= 250) {
            const shifted = tl.map((e) => ({
              ...e,
              ytSeconds: Math.max(0, Math.round((e.ytSeconds + shiftSec) * 10) / 10),
            }));
            matchScoreTimeline.set(matchId, shifted);
            void saveScoreTimeline(matchId, shifted);
            const liveNowAfter = Math.max(0, (nowMs - nextEpoch) / 1000);
            clearPendingPublicScoreTimers(matchId);
            for (const ev of shifted) {
              if (ev.ytSeconds > liveNowAfter) {
                scheduleDelayedPublicScoreEmit(matchId, ev.ytSeconds, ev.score, liveNowAfter);
              }
            }
            io.to(`match:${matchId}`).emit('score:timeline', {
              matchId,
              events: shifted.slice(-250),
              epochMs: nextEpoch,
              delaySec,
              serverNowMs: nowMs,
            });
          }
          const ctl = matchCommentaryTimeline.get(matchId);
          if (ctl && ctl.length > 0 && ctl.length <= 120) {
            const shiftedCmt = ctl.map((e) => ({
              ...e,
              ytSeconds: Math.max(0, Math.round((e.ytSeconds + shiftSec) * 10) / 10),
            }));
            matchCommentaryTimeline.set(matchId, shiftedCmt);
            void saveCommentaryTimeline(matchId, shiftedCmt);
            io.to(`match:${matchId}`).emit('commentary:timeline', {
              matchId,
              events: shiftedCmt.slice(-120),
              serverNowMs: nowMs,
            });
          }
        }
      }
      const epochSeconds = Math.max(0, Math.floor((nowMs - nextEpoch) / 1000));
      const targetVideoSec = Math.max(0, Math.round(((nowMs - nextEpoch) / 1000) * 10) / 10);
      io.to(`match:${matchId}`).emit('stream:epoch', {
        epochMs: nextEpoch,
        serverNowMs: nowMs,
        url,
        epochSeconds,
        delaySec,
        manualDelay,
        auto: true,
        manual: false,
        calibrated: true,
        paused: false,
        frozenSec: null,
      });
      io.to(`match:${matchId}`).emit('sync:state', {
        matchId,
        mode: 'yt',
        serverNowMs: nowMs,
        epochMs: nextEpoch,
        delaySec,
        targetVideoSec,
        paused: false,
        frozenSec: null,
      });
    };

    // Immediate snap when missing, forced, or first real-player calibration replacing an uncalibrated guess
    if (force || !existing || (!wasCalibrated && effectiveYt >= 0.5)) {
      epochSamples.set(url, [implied]);
      await broadcastCalibration(implied);
      return;
    }

    // Reject obvious wild outliers (>10m) unless forced
    if (Math.abs(existing - implied) > 10 * 60 * 1000) return;

    const arr = epochSamples.get(url) || [];
    arr.push(implied);
    if (arr.length > 9) arr.shift();
    epochSamples.set(url, arr);
    const minSamples = trusted ? 2 : 3;
    if (arr.length < minSamples) return;
    const sorted = arr.slice().sort((a: number, b: number) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    if (Math.abs(existing - median) > 1200) {
      await broadcastCalibration(median);
    }
  }

  // Authorised admin / scorer / co-streamer reports real YouTube player currentTime
  socket.on('stream:time:report', async ({ matchId, ytSeconds, duration, url: clientUrl, force }: { matchId: string; ytSeconds: number; duration?: number; url?: string; force?: boolean }) => {
    try {
      if (!matchId || typeof ytSeconds !== 'number' || !isFinite(ytSeconds) || ytSeconds < 0) return;
      const role = socket.data?.user?.role;
      const authorized = role === 'co-streamer' || (await canScoreMatch(matchId));
      if (!authorized) return;
      await calibrateEpochFromTelemetry({ matchId, ytSeconds, duration, clientUrl, force, trusted: true });
    } catch {}
  });

  // Trusted live-edge calibration only (prevents unauthenticated viewers from poisoning epoch samples)
  socket.on('stream:live-edge', async ({ matchId, ytSeconds, duration, url: clientUrl }: { matchId: string; ytSeconds: number; duration?: number; url?: string }) => {
    try {
      const now = Date.now();
      if (now - lastViewerLiveEdgeAt < 10000) return;
      lastViewerLiveEdgeAt = now;
      if (typeof matchId !== 'string' || !VIEWER_UUID_RE.test(matchId)) return;
      const role = socket.data?.user?.role;
      const authorized = role === 'co-streamer' || (await canScoreMatch(matchId));
      if (!authorized) return;
      if (typeof ytSeconds !== 'number' || !isFinite(ytSeconds) || ytSeconds < 0.5 || ytSeconds > 86400) return;
      if (typeof duration === 'number' && isFinite(duration) && duration > 0 && duration - ytSeconds > 28) return;
      await calibrateEpochFromTelemetry({ matchId, ytSeconds, duration, clientUrl, force: false, trusted: true });
    } catch {}
  });

  // Automatic feed drop / recovery handlers (from PRISM/YouTube player watchdogs or admin/scorer)
  socket.on('stream:feed:offline', async ({ matchId, reason, url: clientUrl }: { matchId: string; reason?: string; url?: string }) => {
    try {
      if (!matchId || !VIEWER_UUID_RE.test(matchId)) return;
      // Ignore transient client-side buffering / postMessage / HTML5 hiccups — never pause the room for those!
      if (
        reason === 'yt_stall' ||
        reason === 'yt_unavailable' ||
        reason === 'yt_error_2' ||
        reason === 'yt_error_5'
      ) {
        return;
      }
      const role = socket.data?.user?.role;
      const trusted = role === 'co-streamer' || (await canScoreMatch(matchId));
      // NEVER let an unauthenticated guest browser freeze the entire match room into paused/ended
      // (a single viewer's YouTube hiccup/VOD/ad blocker would kick every live viewer to Stream Ended).
      if (!trusted) return;

      const lastHealthy = lastHealthyLiveEdgeByMatch.get(matchId) || 0;
      const recentlyHealthy = Date.now() - lastHealthy < 45000;
      const hardEnd = reason === 'yt_ended' || reason === 'hls_ended';
      if (recentlyHealthy && !hardEnd) return;

      const activeUrl = (await getActiveStreamUrl(matchId)) || (typeof clientUrl === 'string' ? clientUrl.slice(0, 300) : '');
      if (hardEnd) {
        await terminateMatchStreams(matchId, {
          reason: reason || 'yt_ended',
          streamUrl: activeUrl || undefined,
          deactivateDbStreams: true,
          checkRemainingStreams: true,
        });
        return;
      }

      const frozen = await freezeMatchStreamClock(matchId, activeUrl);
      if (frozen.alreadyPaused) return;
      await pauseMatchStreams(matchId, {
        reason: reason || 'feed_stopped',
        streamUrl: activeUrl || undefined,
        emitOffline: true,
      });
    } catch {}
  });

  socket.on('stream:feed:online', async ({ matchId, url: clientUrl, rawPlayerSec }: { matchId: string; url?: string; rawPlayerSec?: number }) => {
    try {
      if (!matchId || !VIEWER_UUID_RE.test(matchId)) return;
      const now = Date.now();
      const clock = await getMatchClockState(matchId);
      if (!clock?.paused) {
        lastHealthyLiveEdgeByMatch.set(matchId, now);
        return;
      }

      const role = socket.data?.user?.role;
      const trusted = role === 'co-streamer' || (await canScoreMatch(matchId));
      // Only trusted scorer/admin/co-streamer sockets can unpause a genuinely paused room clock
      if (!trusted) return;

      // Never auto-resume if admin explicitly switched streaming off or the match is completed
      const { data: matchRow } = await supabase
        .from('matches')
        .select('streaming_enabled, status')
        .eq('id', matchId)
        .maybeSingle();
      if (matchRow && ((matchRow as any).streaming_enabled === false || (matchRow as any).status === 'completed')) return;
      lastHealthyLiveEdgeByMatch.set(matchId, now);

      const activeUrl = (await getActiveStreamUrl(matchId)) || (typeof clientUrl === 'string' ? clientUrl.slice(0, 300) : '') || clock.activeUrl;
      // If YouTube restarted the same live broadcast from 0 while match clock was at frozenSec, preserve seamless continuity
      if (
        activeUrl &&
        typeof rawPlayerSec === 'number' &&
        Number.isFinite(rawPlayerSec) &&
        rawPlayerSec >= 0 &&
        clock.frozenSec > 15 &&
        rawPlayerSec < clock.frozenSec - 10
      ) {
        await setStreamOffsetSec(activeUrl, Math.max(0, Math.round(clock.frozenSec - rawPlayerSec)));
        invalidateStreamsCache(matchId);
      }

      const resumed = await resumeMatchStreamClock(matchId, activeUrl);
      await markStreamLive(matchId, { streamUrl: activeUrl });
      io.to(`match:${matchId}`).emit('stream:epoch', {
        epochMs: resumed.epochMs,
        serverNowMs: now,
        url: activeUrl,
        delaySec: resumed.delaySec,
        paused: false,
        frozenSec: resumed.resumedFromSec,
        epochSeconds: Math.floor(resumed.resumedFromSec),
      });
      io.to(`match:${matchId}`).emit('sync:state', {
        matchId,
        mode: activeUrl && isYouTubeUrl(activeUrl) ? 'yt' : 'hls',
        serverNowMs: now,
        epochMs: resumed.epochMs,
        delaySec: resumed.delaySec,
        targetVideoSec: resumed.resumedFromSec,
        paused: false,
        frozenSec: resumed.resumedFromSec,
      });
      io.to(`match:${matchId}`).emit('stream:feed:online', {
        matchId,
        url: activeUrl,
        resumedFromSec: resumed.resumedFromSec,
      });
    } catch {}
  });

  socket.on('sync:state:get', async ({ matchId, includeTimelines }: { matchId: string; includeTimelines?: boolean }) => {
    try {
      if (!matchId) return;
      const serverNowMs = Date.now();
      const [sInfo, clock] = await Promise.all([
        getCanonicalStreamInfo(matchId),
        getMatchClockState(matchId),
      ]);
      const url = sInfo.url;
      const isPaused = Boolean(clock?.paused);
      if (!url || !isYouTubeUrl(url)) {
        socket.emit('sync:state', {
          matchId,
          mode: url ? 'hls' : 'live',
          serverNowMs,
          epochMs: null,
          delaySec: 0,
          targetVideoSec: isPaused ? clock!.frozenSec : null,
          paused: isPaused,
          frozenSec: isPaused ? clock!.frozenSec : null,
        });
        return;
      }
      const [ep, delaySec] = await Promise.all([getStreamEpoch(url), getStreamSyncDelay(url)]);
      const targetVideoSec = isPaused
        ? Math.max(0, clock!.frozenSec)
        : ep
          ? Math.max(0, Math.round(((serverNowMs - ep) / 1000) * 10) / 10)
          : null;
      socket.emit('sync:state', {
        matchId,
        mode: 'yt',
        serverNowMs,
        epochMs: isPaused ? null : (ep || null),
        delaySec,
        targetVideoSec,
        paused: isPaused,
        frozenSec: isPaused ? clock!.frozenSec : null,
      });
      if (includeTimelines !== false && (ep || isPaused)) {
        let tl = matchScoreTimeline.get(matchId) || [];
        if (tl.length === 0) {
          const persisted = await loadScoreTimeline(matchId);
          if (persisted.length > 0) {
            tl = persisted;
            matchScoreTimeline.set(matchId, tl);
          }
        }
        let ctl = matchCommentaryTimeline.get(matchId) || [];
        if (ctl.length === 0) {
          const persistedCmt = await loadCommentaryTimeline(matchId);
          if (persistedCmt.length > 0) {
            ctl = persistedCmt;
            matchCommentaryTimeline.set(matchId, ctl);
          }
        }
        if (tl.length > 0) {
          socket.emit('score:timeline', { matchId, events: tl.slice(-250), epochMs: isPaused ? null : ep, delaySec, serverNowMs });
        }
        if (ctl.length > 0) {
          socket.emit('commentary:timeline', { matchId, events: ctl.slice(-120), serverNowMs });
        }
      }
    } catch {}
  });

  socket.on('stream:epoch:get', async ({ matchId }: { matchId: string }) => {
    const [url, clock] = await Promise.all([
      getActiveStreamUrl(matchId),
      getMatchClockState(matchId),
    ]);
    const serverNowMs = Date.now();
    if (clock?.paused) {
      const delaySec = url ? await getStreamSyncDelay(url) : DEFAULT_YT_SYNC_DELAY_SEC;
      socket.emit('stream:epoch', {
        epochMs: null,
        serverNowMs,
        url: url || clock.activeUrl,
        delaySec,
        manualDelay: url ? await isManualSyncDelay(url) : false,
        manual: false,
        calibrated: true,
        paused: true,
        frozenSec: clock.frozenSec,
        epochSeconds: Math.floor(clock.frozenSec),
      });
      return;
    }
    if (!url) {
      socket.emit('stream:epoch', { epochMs: null, serverNowMs, url: '', delaySec: DEFAULT_YT_SYNC_DELAY_SEC, manualDelay: false, manual: false, calibrated: false, paused: false, frozenSec: null });
      return;
    }
    const [epoch, delaySec, manual, manualDelay, calibrated] = await Promise.all([
      getStreamEpoch(url),
      getStreamSyncDelay(url),
      isManualStreamEpoch(url),
      isManualSyncDelay(url),
      isStreamEpochCalibratedAsync(url),
    ]);
    socket.emit('stream:epoch', epoch
      ? { epochMs: epoch, serverNowMs, url, delaySec, manualDelay, manual, calibrated, paused: false, frozenSec: null, epochSeconds: Math.max(0, Math.floor((serverNowMs - epoch) / 1000)) }
      : { epochMs: null, serverNowMs, url, delaySec, manualDelay, manual, calibrated: false, paused: false, frozenSec: null });
  });

  // Reels feed subscription & immediate lifecycle sync on connect/reconnect
  socket.on('reels:join', () => {
    socket.join(REELS_FEED_ROOM);
    socket.emit('reels:lifecycle:snapshot', {
      lifecycles: getRecentEndedLifecycles(),
      serverNowMs: Date.now(),
    });
  });

  socket.on('reels:leave', () => {
    socket.leave(REELS_FEED_ROOM);
  });

  // Free built-in phone/browser camera -> YouTube Live RTMP relay (via FFmpeg, admin only)
  socket.on(
    'yt-relay:start',
    async (
      { relayId, hasAudio, isH264, quality }: { relayId: string; hasAudio?: boolean; isH264?: boolean; quality?: '480p' | '720p' },
      ack?: (res: any) => void
    ) => {
      if (!isAdmin(socket)) {
        const denied = { ok: false, error: 'Forbidden — admin login required to start camera relay.' };
        if (typeof ack === 'function') ack(denied);
        socket.emit('yt-relay:status', { state: 'error', bytesIn: 0, elapsedSec: 0, message: denied.error });
        return;
      }
      const targetMeta = getRelayTarget(String(relayId || ''));
      let liveNotified = false;
      const result = await startRelayForSocket({
        socketId: socket.id,
        relayId: String(relayId || ''),
        ownerUserId: socket.data.user?.id,
        hasAudio: hasAudio !== false,
        isH264: Boolean(isH264),
        quality: quality === '720p' ? '720p' : '480p',
        onStatus: (status) => {
          socket.emit('yt-relay:status', status);
          if (targetMeta?.matchId) {
            if (status.state === 'live' && !liveNotified) {
              liveNotified = true;
              void markStreamLive(targetMeta.matchId, {
                streamId: targetMeta.matchStreamId,
                streamUrl: targetMeta.watchUrl,
                ytVideoId: targetMeta.broadcastId,
              });
            } else if (status.state === 'stopped') {
              void terminateMatchStreams(targetMeta.matchId, {
                reason: 'manual_stop',
                streamId: targetMeta.matchStreamId || undefined,
                streamUrl: targetMeta.watchUrl,
                ytVideoId: targetMeta.broadcastId,
                deactivateDbStreams: true,
                checkRemainingStreams: true,
              });
            } else if (status.state === 'error') {
              scheduleRelayDisconnectGrace({
                matchId: targetMeta.matchId,
                streamId: targetMeta.matchStreamId || undefined,
                streamUrl: targetMeta.watchUrl,
                ytVideoId: targetMeta.broadcastId,
                reason: 'broadcaster_disconnected',
              });
            }
          }
        },
      });
      if (typeof ack === 'function') ack(result);
      if (!result.ok) {
        socket.emit('yt-relay:status', { state: 'error', bytesIn: 0, elapsedSec: 0, message: result.error });
      }
    }
  );

  socket.on('yt-relay:chunk', (chunk: ArrayBuffer | Buffer | Uint8Array) => {
    if (!chunk) return;
    writeRelayChunk(socket.id, chunk);
  });

  socket.on('yt-relay:stop', () => {
    const relayCtx = getRelayContextForSocket(socket.id);
    const stopped = stopRelayForSocket(socket.id);
    if (stopped) {
      socket.emit('yt-relay:status', { state: 'stopped', bytesIn: 0, elapsedSec: 0, message: 'Stopped streaming.' });
    }
    if (relayCtx?.matchId) {
      void terminateMatchStreams(relayCtx.matchId, {
        reason: 'manual_stop',
        streamId: relayCtx.matchStreamId || undefined,
        streamUrl: relayCtx.watchUrl,
        ytVideoId: relayCtx.broadcastId,
        deactivateDbStreams: true,
        checkRemainingStreams: true,
      });
    }
  });

  // Admin — cleanly end & lock a match while preserving final score, scorecard,
  // ball history, highlights, reel clips, and leaderboard stats (NO reset).
  socket.on('match:end', async ({ matchId, matchTitle }: { matchId: string; matchTitle?: string }) => {
    if (!(await canScoreMatch(matchId))) {
      console.warn('match:end rejected — not authorised:', slog(socket.id), slog(matchId));
      return;
    }
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) {
      console.error('match:end — invalid matchId:', matchId);
      return;
    }

    const hydrated = await hydrateScoreFromDb(matchId);
    const finalScore: MatchScore = {
      ...hydrated,
      matchOver: true,
      rrr: 0,
      pendingBowler: false,
      pendingBatterSlot: null,
      seq: (hydrated.seq ?? 0) + 1,
    };

    // Cancel any delayed public timer and publish final score immediately
    clearPendingPublicScoreTimers(matchId);
    matchPendingBallCount.delete(matchId);
    matchPublicHoldUntil.delete(matchId);
    matchScores.set(matchId, finalScore);
    matchPublicScores.set(matchId, finalScore);
    await persistLiveScore(matchId, finalScore, { await: true });

    const meta = await getMatchMeta(matchId);
    const finalTitle =
      (typeof matchTitle === 'string' && matchTitle.trim()) ||
      meta?.title ||
      (await supabase.from('matches').select('title').eq('id', matchId).single()).data?.title ||
      'Match';

    // Mark completed BEFORE finalize/buildHighlightPackage so highlights are marked ready
    await supabase.from('matches').update({ status: 'completed' }).eq('id', matchId);
    matchMetaCache.set(matchId, { title: finalTitle, status: 'completed', ts: Date.now() });

    // Preserve DB highlights + finalize lightweight clip windows into matches.reel_clips
    let finalized = await finalizeMatchHighlights(matchId);
    // If DB returned nothing (e.g. legacy constraint/transient issue), fall back to in-memory highlights
    if (finalized.length === 0) {
      const memList = getHighlights(matchId);
      if (memList.length > 0) {
        let canonicalYtId = '';
        try {
          const sInfo = await getCanonicalStreamInfo(matchId);
          const m = (sInfo.url || '').match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
          if (m) canonicalYtId = m[1];
        } catch {}
        finalized = deoverlapHighlightWindows(
          memList.map((h) => enrichHighlight({ ...h, ytVideoId: (h.ytVideoId || '').trim() || canonicalYtId }))
        );
        const reelClips = finalized
          .filter((h) => h.ytVideoId)
          .map((h) => ({
            id: h.id, ytVideoId: h.ytVideoId, ytSeconds: h.ytSeconds,
            startSec: h.startSec, endSec: h.endSec, durationSec: h.durationSec,
            type: h.type, label: h.label, batter: h.batter, created_at: h.created_at,
          }));
        if (reelClips.length > 0) {
          await supabase.from('matches').update({ reel_clips: reelClips }).eq('id', matchId);
        }
      }
    }

    const createdAt = new Date().toISOString();
    const summary: MatchSummary = {
      matchId,
      matchTitle: finalTitle,
      score: { ...finalScore },
      highlights: finalized,
      createdAt,
    };
    try {
      const { error: sumErr } = await supabase.from('match_summaries').insert({
        match_id: matchId,
        match_title: summary.matchTitle,
        score: summary.score,
        highlights: summary.highlights,
        created_at: createdAt,
      });
      if (sumErr) console.error('[Lifecycle] match:end summary insert error:', sumErr.message);
    } catch (err) {
      console.error('[Lifecycle] match:end summary insert error:', err);
    }
    const list = matchSummaries.get(matchId) || [];
    list.push(summary);
    matchSummaries.set(matchId, list);

    void setAdBreakState(matchId, false, []);
    clearDrsVoteBroadcast(matchId);
    clearDrsMatch(matchId);
    clearMatchPredictions(matchId);
    await terminateMatchStreams(matchId, {
      reason: 'match_completed',
      deactivateDbStreams: true,
      forceEndAll: true,
    });
    invalidateHighlightsCache(matchId);
    invalidateMatchesCache();
    invalidateGrowthCache();

    io.to(`match:${matchId}`).emit('score', finalScore);
    io.to(`scores:${matchId}`).emit('score:match', { matchId, score: finalScore });
    io.to(`match:${matchId}`).emit('match:update', { matchId, status: 'completed' });
    io.to(`match:${matchId}`).emit('score:locked', {
      matchId,
      message: 'Match ended and saved. Create a new match to play again.',
    });
    io.to(`match:${matchId}`).emit('highlight:summary', summary);
    io.to(`match:${matchId}`).emit('highlight:summary:list', list);

    const readyPkg = await buildHighlightPackage(matchId);
    io.to(`match:${matchId}`).emit('highlight:package', readyPkg);
    io.to(`match:${matchId}`).emit('highlight:list', readyPkg.highlights);
    io.to(`match:${matchId}`).emit('highlights:ready', { matchId, total: readyPkg.highlights.length });

    void enqueueMatchHighlightJob(matchId, io);
    enqueueNotification({ type: 'match_ended', matchId, matchTitle: finalTitle });
    console.log(`[Lifecycle] match ${slog(matchId)} ended & saved (highlights=${finalized.length}, no reset)`);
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

    // Backfill missing ytVideoId from canonical match stream so no highlight is dropped from reel_clips
    let canonicalYtId = '';
    try {
      const sInfo = await getCanonicalStreamInfo(matchId);
      const m = (sInfo.url || '').match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
      if (m) canonicalYtId = m[1];
    } catch {}
    if (canonicalYtId) {
      currentHighlights = currentHighlights.map((h) => ({
        ...h,
        ytVideoId: (h.ytVideoId || '').trim() || canonicalYtId,
      }));
    }

    const enrichedClips = deoverlapHighlightWindows(currentHighlights.map((h) => enrichHighlight(h)));

    if (enrichedClips.length > 0 || currentScore.runs > 0) {
      const createdAt = new Date().toISOString();
      const summary: MatchSummary = {
        matchId,
        matchTitle: matchTitle || 'Match',
        score: { ...currentScore },
        highlights: enrichedClips,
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
    // Save enriched de-overlapped reel clip windows to match for home page & post-match highlights
    if (enrichedClips.length > 0) {
      const reelClips = enrichedClips
        .filter((h) => h.ytVideoId)
        .map((h) => ({
          id: h.id,
          ytVideoId: h.ytVideoId,
          ytSeconds: h.ytSeconds,
          startSec: h.startSec,
          endSec: h.endSec,
          durationSec: h.durationSec,
          type: h.type,
          label: h.label,
          batter: h.batter,
          created_at: h.created_at,
        }));
      if (reelClips.length > 0) {
        await supabase.from('matches').update({ reel_clips: reelClips }).eq('id', matchId);
      }
    }
    matchHighlights.set(matchId, []);
    matchScoreTimeline.delete(matchId);
    matchCommentaryTimeline.delete(matchId);
    ballHistoryCache.delete(matchId);
    clearPendingPublicScoreTimers(matchId);
    matchPublicScores.delete(matchId);
    void clearMatchTimelines(matchId);
    commentaryClipCache.delete(matchId);
    matchCommentaryMemory.delete(matchId);
    matchStreakMemory.delete(matchId);
    commentaryAudioCache.delete(matchId);
    commentaryTextCache.delete(matchId);
    void setAdBreakState(matchId, false, []);
    clearDrsVoteBroadcast(matchId);
    clearDrsMatch(matchId);
    invalidateHighlightsCache(matchId);
    const resetScore = defaultScore();
    matchScores.set(matchId, resetScore);
    await persistLiveScore(matchId, resetScore, { await: true });
    io.to(`match:${matchId}`).emit('score:reset:done', { matchId });
    io.to(`match:${matchId}`).emit('score', resetScore);
    io.to(`scores:${matchId}`).emit('score:match', { matchId, score: resetScore });

    // Lifecycle: end match → status completed + one match_ended notification,
    // so users stop seeing a ghost "live" match after a reset. The next
    // score:update auto re-lives the match (see score:update handler).
    const resetTitle = matchTitle || (await supabase.from('matches').select('title').eq('id', matchId).single()).data?.title || 'Match';
    await supabase.from('matches').update({ status: 'completed' }).eq('id', matchId);
    matchMetaCache.set(matchId, { title: resetTitle, status: 'completed', ts: Date.now() });
    await terminateMatchStreams(matchId, {
      reason: 'match_completed',
      deactivateDbStreams: true,
      forceEndAll: true,
    });
    invalidateMatchesCache();
    invalidateGrowthCache();
    io.to(`match:${matchId}`).emit('match:update', { matchId, status: 'completed' });
    // Publish finalized clipped highlights now that the match is completed
    const readyPkg = await buildHighlightPackage(matchId);
    io.to(`match:${matchId}`).emit('highlight:package', readyPkg);
    io.to(`match:${matchId}`).emit('highlight:list', readyPkg.highlights);
    io.to(`match:${matchId}`).emit('highlights:ready', { matchId, total: readyPkg.highlights.length });
    if (enrichedClips.length > 0) {
      void enqueueMatchHighlightJob(matchId, io);
    }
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

  // Public — query current persistent Ad Break state for a match
  socket.on('ad:break:get', async ({ matchId }: { matchId: string }) => {
    if (!matchId || typeof matchId !== 'string') return;
    const state = await getAdBreakState(matchId);
    socket.emit('ad:break', { matchId, ...state });
  });

  // Admin â€” ad break toggle (persistent ON/OFF + broadcast to all viewers)
  socket.on('ad:break', async (
    { matchId, isActive }: { matchId: string; isActive: boolean },
    ack?: (res: { ok: boolean; isActive?: boolean; count?: number; error?: string }) => void
  ) => {
    if (!matchId || !isAdmin(socket) || !(await ownsMatch(matchId))) {
      console.warn('ad:break rejected â€” not an authorised admin:', slog(socket.id), slog(matchId));
      if (typeof ack === 'function') ack({ ok: false, error: 'Not authorised for this match' });
      return;
    }
    const nextActive = Boolean(isActive);
    const adList = nextActive ? await loadPaidActiveAdsForMatch(matchId) : [];
    if (nextActive && adList.length === 0) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'No paid active ads ready for this match. Approve payment and activate at least one banner first.' });
      }
      return;
    }
    await setAdBreakState(matchId, nextActive, adList);
    io.to(`match:${matchId}`).emit('ad:break', { matchId, isActive: nextActive, ads: adList });
    if (typeof ack === 'function') ack({ ok: true, isActive: nextActive, count: adList.length });
  });

  // ── Admin-only No-Spoiler Delay Toggle ──
  socket.on('spoiler:get', async ({ matchId }: { matchId?: string }) => {
    if (!matchId || typeof matchId !== 'string') return;
    const delaySec = await getSpoilerDelaySec(matchId);
    socket.emit('spoiler:state', { matchId, delaySec });
    const holdUntilMs = matchPublicHoldUntil.get(matchId) ?? 0;
    const nowMs = Date.now();
    if (delaySec > 0 && holdUntilMs > nowMs && (await canScoreMatch(matchId))) {
      socket.emit('spoiler:hold', {
        matchId,
        untilMs: holdUntilMs,
        remainingMs: Math.max(0, holdUntilMs - nowMs),
        serverNowMs: nowMs,
        delaySec,
      });
    }
  });

  socket.on('spoiler:set', async (payload: { matchId?: string; delaySec?: number }, ack?: (res: any) => void) => {
    const matchId = payload?.matchId;
    if (!matchId || typeof matchId !== 'string' || !(await canScoreMatch(matchId))) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Not authorised' });
      return;
    }
    const prevDelay = await getSpoilerDelaySec(matchId);
    const nextDelay = await setSpoilerDelaySec(matchId, payload?.delaySec);
    if (nextDelay === 0) {
      // Turning OFF: flush any held score immediately so viewers catch up to real time
      clearPendingPublicScoreTimers(matchId);
      io.to(`match:${matchId}`).emit('spoiler:hold', { matchId, untilMs: 0, delaySec: 0 });
      const latest = matchScores.get(matchId);
      if (latest) {
        matchPublicScores.set(matchId, latest);
        io.to(`match:${matchId}`).emit('score', latest);
        io.to(`scores:${matchId}`).emit('score:match', { matchId, score: latest });
      } else {
        matchPublicScores.delete(matchId);
      }
    } else if (prevDelay === 0) {
      // Turning ON: lock the current already-visible score as the public baseline
      const current = matchScores.get(matchId);
      if (current) matchPublicScores.set(matchId, { ...current });
    }
    io.to(`match:${matchId}`).emit('spoiler:state', { matchId, delaySec: nextDelay });
    if (typeof ack === 'function') ack({ ok: true, delaySec: nextDelay });
  });

  // ── Third Umpire / DRS Review System ──
  socket.on('drs:state:get', ({ matchId }: { matchId: string }) => {
    if (!matchId || typeof matchId !== 'string') return;
    socket.emit('drs:state', getDrsStatePublic(matchId));
  });

  socket.on('drs:start', async (payload: {
    matchId: string;
    type: string;
    reviewingSide: string;
    reviewingTeamSlot?: string;
    reviewingTeamName?: string;
    note?: string;
    ytVideoId?: string | null;
    incidentYtSeconds?: number | null;
    incidentLabel?: string;
  }, ack?: (res: any) => void) => {
    const matchId = payload?.matchId;
    if (!matchId || !(await canScoreMatch(matchId))) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Not authorised' });
      return;
    }
    let ytSeconds: number | null = null;
    let ytVideoId: string | null =
      typeof payload?.ytVideoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(payload.ytVideoId.trim())
        ? payload.ytVideoId.trim()
        : null;
    let incidentLabel = typeof payload?.incidentLabel === 'string' ? payload.incidentLabel.trim().slice(0, 80) : '';
    let currentRawLiveEdge: number | null = null;
    try {
      const sInfo = await getCanonicalStreamInfo(matchId);
      if (!ytVideoId && sInfo.url) {
        const m = sInfo.url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
        if (m) ytVideoId = m[1];
      }
      if (sInfo.url) {
        const [clock, epoch] = await Promise.all([
          getMatchClockState(matchId),
          getStreamEpoch(sInfo.url),
        ]);
        const currentUnifiedEdge = clock?.paused
          ? Math.max(0, clock.frozenSec)
          : epoch
            ? Math.max(0, (Date.now() - epoch) / 1000)
            : null;
        if (currentUnifiedEdge !== null) {
          currentRawLiveEdge = Math.max(0, currentUnifiedEdge - sInfo.offsetSec);
        }
      }
      // 1) Explicit scorer-selected incident timestamp wins (e.g. "Last Wicket", "Last Ball", or manually nudged time)
      if (typeof payload?.incidentYtSeconds === 'number' && Number.isFinite(payload.incidentYtSeconds) && payload.incidentYtSeconds >= 0) {
        ytSeconds = Math.max(0, Math.round(payload.incidentYtSeconds - sInfo.offsetSec));
      }
      // 2) Otherwise look up the actual last wicket / last ball event from the match timeline (never "now"!)
      if (ytSeconds === null) {
        let timeline = matchScoreTimeline.get(matchId) || [];
        if (timeline.length === 0) {
          const persisted = await loadScoreTimeline(matchId);
          if (persisted.length > 0) {
            timeline = persisted.map((e) => ({ ytSeconds: e.ytSeconds, scoredAt: e.scoredAt, score: e.score as MatchScore }));
            matchScoreTimeline.set(matchId, timeline);
          }
        }
        if (timeline.length > 0) {
          const isDismissalCheck = payload.type !== 'boundary';
          const lastWkt = isDismissalCheck
            ? [...timeline].reverse().find((ev) => {
                const last = ev?.score?.lastBalls?.[ev.score.lastBalls.length - 1];
                if (typeof last !== 'string') return false;
                const up = last.toUpperCase().trim();
                return (
                  up === 'W' ||
                  up === 'RO' ||
                  up.includes('+W') ||
                  up.includes('W+') ||
                  /^W\d/.test(up) ||
                  (up.includes('W') && !up.startsWith('WD') && !up.endsWith('WD'))
                );
              })
            : null;
          const targetEv = lastWkt || timeline[timeline.length - 1];
          if (targetEv && typeof targetEv.ytSeconds === 'number' && Number.isFinite(targetEv.ytSeconds)) {
            ytSeconds = Math.max(0, Math.round(targetEv.ytSeconds - sInfo.offsetSec));
            if (!incidentLabel && targetEv.score?.overs !== undefined) {
              incidentLabel = lastWkt
                ? `Wicket · ${targetEv.score.overs} ov`
                : `Ball · ${targetEv.score.overs} ov`;
            }
          }
        }
      }
      // 3) Final fallback: actual live-edge minus appeal delay so the clip lands cleanly inside live DVR
      if (ytSeconds === null && currentRawLiveEdge !== null) {
        ytSeconds = Math.max(0, Math.round(currentRawLiveEdge - 7));
        if (!incidentLabel) incidentLabel = 'Appeal moment';
      }
      // Keep live DRS incidents inside the playable DVR window (score timeline includes future delaySec)
      if (ytSeconds !== null && currentRawLiveEdge !== null && currentRawLiveEdge >= 8 && ytSeconds > currentRawLiveEdge - 3) {
        ytSeconds = Math.max(0, Math.floor(currentRawLiveEdge - 3));
      }
    } catch {}
    const clipStartSec = ytSeconds !== null ? Math.max(0, ytSeconds - 5) : null;
    const rawClipEnd = clipStartSec !== null ? clipStartSec + 10 : null;
    const clipEndSec =
      rawClipEnd !== null && currentRawLiveEdge !== null && currentRawLiveEdge >= 8 && rawClipEnd > currentRawLiveEdge - 1
        ? Math.max(clipStartSec! + 3, Math.floor(currentRawLiveEdge - 1))
        : rawClipEnd;
    const res = startDrsReview(matchId, {
      id: uuidv4(),
      type: payload.type,
      reviewingSide: payload.reviewingSide,
      reviewingTeamSlot: payload.reviewingTeamSlot,
      reviewingTeamName: payload.reviewingTeamName,
      note: payload.note,
      ytSeconds,
      ytVideoId,
      clipStartSec,
      clipEndSec,
      incidentLabel: incidentLabel || undefined,
    });
    if (res.ok) {
      io.to(`match:${matchId}`).emit('drs:state', res.state);
    }
    if (typeof ack === 'function') ack(res);
  });

  let lastDrsVoteAt = 0;
  socket.on('drs:vote', (payload: { matchId: string; reviewId: string; vote: string; voterId?: string }) => {
    const now = Date.now();
    if (now - lastDrsVoteAt < 250) return;
    lastDrsVoteAt = now;
    const matchId = payload?.matchId;
    if (!matchId || typeof matchId !== 'string' || !VIEWER_UUID_RE.test(matchId)) return;
    const voterKey = String(socket.data?.user?.id || socket.id).slice(0, 80);
    const res = castDrsVote(matchId, String(payload?.reviewId || ''), voterKey, payload?.vote);
    if (res.ok) {
      scheduleDrsVoteBroadcast(matchId);
    }
  });

  socket.on('drs:decision', async (payload: { matchId: string; decision: string }, ack?: (res: any) => void) => {
    const matchId = payload?.matchId;
    if (!matchId || !(await canScoreMatch(matchId))) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Not authorised' });
      return;
    }
    const res = decideDrsReview(matchId, payload?.decision);
    if (res.ok) {
      clearDrsVoteBroadcast(matchId);
      io.to(`match:${matchId}`).emit('drs:state', res.state);
    }
    if (typeof ack === 'function') ack(res);
  });

  socket.on('drs:close', async ({ matchId }: { matchId: string }) => {
    if (!matchId || !(await canScoreMatch(matchId))) return;
    clearDrsVoteBroadcast(matchId);
    const state = closeDrsReview(matchId);
    io.to(`match:${matchId}`).emit('drs:state', state);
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
    if (typeof to !== 'string' || !to) return;
    const room = [...socket.rooms].find((r) => r.startsWith('webrtc:'));
    if (!room) return;
    const targetSocket = io.sockets.sockets.get(to);
    if (!targetSocket || !targetSocket.rooms.has(room)) return;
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
  socket.on('challenge:send', async ({ teamName, location, lat, lng, message, type }: Omit<ChallengeMsg, 'id' | 'created_at'>) => {
    if (typeof message !== 'string' || !message.trim()) return;
    const nowChallengeTs = Date.now();
    if (nowChallengeTs - lastChallengeTime < 1200) return;
    lastChallengeTime = nowChallengeTs;
    // Broadcast immediately (don't block on Supabase)
    const msg: ChallengeMsg = {
      id: uuidv4(),
      username: resolveSocketDisplayName(socket),
      teamName: (typeof teamName === 'string' && teamName.trim() ? teamName.trim() : 'My Team').slice(0, 100),
      location: (typeof location === 'string' && location.trim() ? location.trim() : 'Unknown').slice(0, 150),
      lat: typeof lat === 'number' && Number.isFinite(lat) ? lat : null,
      lng: typeof lng === 'number' && Number.isFinite(lng) ? lng : null,
      message: message.trim().slice(0, 200),
      type: type === 'challenge' ? 'challenge' : 'chat',
      created_at: new Date().toISOString(),
    };
    challengeHistory.push(msg);
    if (challengeHistory.length > 200) challengeHistory.shift();
    io.to('challenge:global').emit('challenge:message', msg);
    // Persist in background â€” failure won't affect delivery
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
    const relayCtx = getRelayContextForSocket(socket.id);
    stopRelayForSocket(socket.id);
    if (relayCtx?.matchId) {
      scheduleRelayDisconnectGrace({
        matchId: relayCtx.matchId,
        streamId: relayCtx.matchStreamId || undefined,
        streamUrl: relayCtx.watchUrl,
        ytVideoId: relayCtx.broadcastId,
        reason: 'broadcaster_disconnected',
      });
    }
    const affectedViewerMatches = removeSocketFromAllViewers(socket.id);
    for (const mid of affectedViewerMatches) {
      broadcastViewerCount(mid);
    }
    const affectedAuctions = removeSocketFromAllAuctionViewers(socket.id);
    for (const aid of affectedAuctions) {
      io.to(`auction:${aid}`).emit('auction:viewers', { id: aid, viewerCount: getAuctionViewerCount(aid) });
    }
    const affectedEvents = removeSocketFromAllEventViewers(socket.id);
    for (const eid of affectedEvents) {
      io.to(`event:${eid}`).emit('event:viewers', { id: eid, viewerCount: getEventViewerCount(eid) });
    }
    // WebRTC cleanup â€” detour through every camera slot of this socket:
    // publisher drop â†’ viewers must see offline state; viewer drop â†’ slot free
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
    if (socket.data.isDevConsole) {
      socket.leave(DEV_CONSOLE_ROOM);
      socket.data.isDevConsole = false;
      setImmediate(syncDevLiveStreamState);
    }
    if (process.env.NODE_ENV !== 'production') console.log('Client disconnected:', slog(socket.id));
  });
});

// ── Cron: Clean expired (>24h) Cloudinary temp images safely across all folders ──
const TEMP_CLEANUP_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // check every 6h for items >24h old
const TEMP_CLEANUP_BOOT_DELAY_MS = 2 * 60 * 1000; // non-blocking startup sweep 2 min after boot

const runTempImageCleanup = () => {
  void cleanExpiredTempImages({
    maxAgeMs: DEFAULT_TEMP_MAX_AGE_MS,
    useLock: true,
  }).catch((e: any) => {
    console.error('[TempImage] Scheduled cleanup error:', e?.message || e);
  });
};

const tempCleanupBootTimer = setTimeout(runTempImageCleanup, TEMP_CLEANUP_BOOT_DELAY_MS);
if (typeof tempCleanupBootTimer.unref === 'function') tempCleanupBootTimer.unref();

const tempCleanupInterval = setInterval(runTempImageCleanup, TEMP_CLEANUP_CHECK_INTERVAL_MS);
if (typeof tempCleanupInterval.unref === 'function') tempCleanupInterval.unref();

// â”€â”€ Global error handler (P0) â€” must be last middleware, AFTER all routes â”€â”€
// Any unhandled route error â†’ JSON response instead of raw HTML crash page
app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(`[ERROR] ${slog(req.method)} ${slog(req.originalUrl)} — ${err?.stack || err}`);
  const status = err?.status || err?.statusCode || 500;
  if (status >= 500) {
    captureApiError(err, { method: req.method, url: req.originalUrl });
    recordServerError(err, `${req.method} ${req.originalUrl}`);
    pushLog({
      level: 'error',
      source: 'error',
      method: req.method,
      route: req.originalUrl,
      status,
      message: err?.message || 'Unhandled route error',
    });
  }
  if (res.headersSent) return res.end();
  res.status(status).json({ error: err?.message || 'Internal server error' });
});

// unhandledRejection — log instead of crash (live match ke beech process mat maro)
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
  captureApiError(reason, { extra: { type: 'unhandledRejection' } });
  recordServerError(reason, 'unhandledRejection');
  pushLog({
    level: 'error',
    source: 'error',
    route: '/process/unhandledRejection',
    status: 500,
    message: reason instanceof Error ? reason.message : String(reason || 'Unhandled rejection'),
  });
});
// uncaughtException — flush active scores and exit cleanly so process manager restarts healthy
let fatalExitStarted = false;
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err?.stack || err);
  captureApiError(err, { extra: { type: 'uncaughtException' } });
  recordServerError(err, 'uncaughtException');
  pushLog({
    level: 'error',
    source: 'error',
    route: '/process/uncaughtException',
    status: 500,
    message: err?.message || 'Uncaught exception',
  });
  if (fatalExitStarted) return;
  fatalExitStarted = true;
  const forceExitTimer = setTimeout(() => process.exit(1), 4000);
  forceExitTimer.unref?.();
  flushLiveScores('uncaughtException')
    .catch(() => {})
    .finally(() => process.exit(1));
});


export function startApiRuntime() {
  seedLiveScoresFromDb();
  startStreamHealthChecker();
  startWatchdog(() => io.engine?.clientsCount ?? 0);
  setDevSocketStatsProvider({
    getConnectedClients: () => io.engine?.clientsCount ?? 0,
    getMatchViewerMap: () => {
      const out: Record<string, number> = {};
      for (const [mid, byViewer] of matchViewers.entries()) {
        out[mid] = byViewer.size;
      }
      return out;
    },
    getLiveMatchMeta: () => {
      const out: Array<{ matchId: string; title?: string; viewers: number }> = [];
      for (const [mid, byViewer] of matchViewers.entries()) {
        if (byViewer.size > 0) {
          out.push({ matchId: mid, viewers: byViewer.size });
        }
      }
      return out;
    },
  });
  startTelemetrySampler(() => {
    const clients = io.engine?.clientsCount ?? 0;
    const snap = getWatchdogSnapshot(clients);
    return { connectedClients: clients, ramPct: snap.memory.usedPct };
  });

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
    try { await shutdownHighlightWorker(); } catch {}
    try { await flushLiveScores(signal); } catch (e) { console.error('[Shutdown] flush failed', e); }
    try { await closeRedis(); } catch {}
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
    void recoverStaleHighlightJobs();
  });
}

