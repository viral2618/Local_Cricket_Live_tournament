import dotenv from 'dotenv';
dotenv.config();

import http from 'http';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { v4 as uuidv4 } from 'uuid';
import { v2 as cloudinary } from 'cloudinary';
import authRoutes from './routes/auth';
import streamRoutes from './routes/stream';
import matchRoutes from './routes/matches';
import highlightRoutes from './routes/highlights';
import reelRoutes from './routes/reel';
import advertisementRoutes from './routes/advertisements';
import turfRoutes from './routes/turfs';
import { supabase } from './services/supabase';
import notificationRoutes from './routes/notifications';
import { initFirebase } from './notifications/fcm';
import { initNotificationQueue, enqueueNotification } from './notifications/queue';

initFirebase();
initNotificationQueue();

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
  ...(process.env.EXTRA_ORIGINS ? process.env.EXTRA_ORIGINS.split(',') : []),
].filter(Boolean) as string[];

const io = new Server(server, {
  cors: {
    origin: ALLOWED_ORIGINS,
    methods: ['GET', 'POST'],
    credentials: true,
  },
  pingTimeout: 20000,
  pingInterval: 10000,
  transports: ['websocket', 'polling'],
});

app.use(cors({
  origin: (origin, cb) => {
    // allow no-origin (curl, mobile apps) and allowed origins
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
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
app.use('/api/reel', reelRoutes);
app.use('/api/advertisements', advertisementRoutes);
app.use('/api/turfs', turfRoutes);
app.use('/api/notifications', notificationRoutes);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── Full IPL-style score structure ──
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
});

const matchScores = new Map<string, MatchScore>();
const chatHistory = new Map<string, Array<{ id: string; username: string; message: string; created_at: string }>>();

// ── Challenge Chat (global room) ──
interface ChallengeMsg { id: string; username: string; teamName: string; location: string; lat: number | null; lng: number | null; message: string; type: 'challenge' | 'chat'; created_at: string; }
const challengeHistory: ChallengeMsg[] = [];

export interface Highlight {
  id: string;
  type: '4' | '6' | 'W';
  label: string;
  ytVideoId: string;
  ytSeconds: number;
  batter: string;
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

// Per-match actual viewer tracking (socket.id set)
const matchViewers = new Map<string, Set<string>>();

function getViewerCount(matchId: string) {
  return matchViewers.get(matchId)?.size ?? 0;
}

function addViewer(matchId: string, socketId: string) {
  if (!matchViewers.has(matchId)) matchViewers.set(matchId, new Set());
  matchViewers.get(matchId)!.add(socketId);
}

function removeViewer(matchId: string, socketId: string) {
  matchViewers.get(matchId)?.delete(socketId);
}

io.on('connection', (socket) => {
  if (process.env.NODE_ENV !== 'production') console.log('Client connected:', socket.id);

  // Track which match this socket is viewing
  let currentMatchId: string | null = null;

  const joinedMatches = new Set<string>();

  socket.on('join:match', (matchId: string) => {
    socket.join(`match:${matchId}`);
    socket.emit('score', getScore(matchId));
    // Only send chat history once per socket per match — prevents duplicate on reconnect
    if (!joinedMatches.has(matchId)) {
      joinedMatches.add(matchId);
      socket.emit('chat:history', getChatHistory(matchId).slice(-50));
    }
  });

  // Separate viewer tracking — sirf watch page se call hoga
  socket.on('viewer:join', (matchId: string) => {
    if (currentMatchId && currentMatchId !== matchId) {
      removeViewer(currentMatchId, socket.id);
      io.to(`match:${currentMatchId}`).emit('viewers', getViewerCount(currentMatchId));
    }
    currentMatchId = matchId;
    addViewer(matchId, socket.id);
    io.to(`match:${matchId}`).emit('viewers', getViewerCount(matchId));
  });

  socket.on('viewer:leave', (matchId: string) => {
    removeViewer(matchId, socket.id);
    currentMatchId = null;
    io.to(`match:${matchId}`).emit('viewers', getViewerCount(matchId));
  });

  // Rate limiting — max 1 message per second per socket
  let lastMsgTime = 0;
  socket.on('chat:send', ({ matchId, message, username }: { matchId: string; message: string; username: string }) => {
    if (!message?.trim() || !matchId) return;
    const now = Date.now();
    if (now - lastMsgTime < 1000) return; // drop silently
    lastMsgTime = now;
    const msg = { id: uuidv4(), username: (username || 'Guest').slice(0, 30), message: message.trim().slice(0, 200), created_at: new Date().toISOString() };
    const history = getChatHistory(matchId);
    history.push(msg);
    if (history.length > 200) history.shift();
    io.to(`match:${matchId}`).emit('chat:message', msg);
  });

  // Admin — full score update
  socket.on('score:update', async ({ matchId, score }: { matchId: string; score: Partial<MatchScore> }) => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) {
      console.error('score:update — invalid matchId:', matchId);
      return;
    }
    const current = getScore(matchId);
    const updated = { ...current, ...score };
    // Increment seq if lastBalls changed — triggers overlay on clients
    if (score.lastBalls && JSON.stringify(score.lastBalls) !== JSON.stringify(current.lastBalls)) {
      updated.seq = (current.seq ?? 0) + 1;
    }
    // Auto calculate CRR
    if (updated.overs > 0) updated.crr = parseFloat((updated.runs / updated.overs).toFixed(2));
    // Auto calculate RRR
    if (updated.target && updated.overs < updated.totalOvers) {
      const ballsLeft = (updated.totalOvers - updated.overs) * 6;
      const runsNeeded = updated.target - updated.runs;
      updated.rrr = ballsLeft > 0 ? parseFloat(((runsNeeded / ballsLeft) * 6).toFixed(2)) : 0;
    }
    matchScores.set(matchId, updated);
    io.to(`match:${matchId}`).emit('score', updated);

    // Notify on wicket
    if (score.wickets !== undefined && score.wickets > (current.wickets ?? 0)) {
      const matchData = await supabase.from('matches').select('title').eq('id', matchId).single();
      const title = matchData.data?.title || 'Match';
      const lastBatter = updated.batter1Name || updated.batter2Name || 'Batter';
      enqueueNotification({ type: 'wicket', matchId, matchTitle: title, batter: lastBatter, score: `${updated.runs}/${updated.wickets}` });
    }
  });

  // Admin — add ball result
  socket.on('score:ball', async ({ matchId, ball }: { matchId: string; ball: string }) => {
    const score = getScore(matchId);
    score.lastBalls = [...score.lastBalls.slice(-5), ball];
    score.seq = (score.seq ?? 0) + 1;

    // Update runs
    const runMap: Record<string, number> = { '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, '6': 6 };
    if (ball in runMap) {
      score.runs += runMap[ball];
      // Increment balls — overs update every 6 legal balls
      const totalBalls = Math.round(score.overs * 6) + 1;
      score.overs = parseFloat((Math.floor(totalBalls / 6) + (totalBalls % 6) / 10).toFixed(1));
      if (score.overs > 0) score.crr = parseFloat((score.runs / score.overs).toFixed(2));
    }
    // Wicket
    if (ball === 'W') score.wickets = Math.min((score.wickets ?? 0) + 1, 10);

    matchScores.set(matchId, score);
    io.to(`match:${matchId}`).emit('score', score);

    // Notify on six or four
    if (ball === '6' || ball === '4') {
      const matchData = await supabase.from('matches').select('title').eq('id', matchId).single();
      const title = matchData.data?.title || 'Match';
      const batter = score.batter1Name || score.batter2Name || 'Batter';
      enqueueNotification({ type: ball === '6' ? 'six' : 'four', matchId, matchTitle: title, batter });
    }
  });

  // Admin — add highlight (save to DB + broadcast)
  socket.on('highlight:add', async ({ matchId, highlight }: { matchId: string; highlight: Highlight }) => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) {
      console.error('highlight:add — invalid matchId:', matchId);
      return;
    }
    // Save to Supabase
    const { data } = await supabase.from('highlights').insert({
      match_id: matchId,
      type: highlight.type,
      label: highlight.label,
      yt_video_id: highlight.ytVideoId || '',
      yt_seconds: highlight.ytSeconds || 0,
      batter: highlight.batter || '',
    }).select().single();
    // Use DB id if available, else fallback to in-memory
    const saved: Highlight = data ? {
      id: data.id, type: data.type, label: data.label,
      ytVideoId: data.yt_video_id, ytSeconds: data.yt_seconds,
      batter: data.batter, created_at: data.created_at,
    } : { ...highlight };
    const list = getHighlights(matchId);
    list.push(saved);
    if (list.length > 100) list.shift();
    io.to(`match:${matchId}`).emit('highlight:list', list);
  });

  socket.on('highlight:get', async ({ matchId }: { matchId: string }) => {
    // Always fetch from DB — ensures fresh data after score:reset
    const { data } = await supabase
      .from('highlights')
      .select('id, type, label, yt_video_id, yt_seconds, batter, created_at')
      .eq('match_id', matchId)
      .order('created_at', { ascending: true });
    if (data && data.length > 0) {
      const dbHighlights: Highlight[] = data.map((h: any) => ({
        id: h.id, type: h.type, label: h.label,
        ytVideoId: h.yt_video_id, ytSeconds: h.yt_seconds,
        batter: h.batter, created_at: h.created_at,
      }));
      matchHighlights.set(matchId, dbHighlights);
      socket.emit('highlight:list', dbHighlights);
    } else {
      // DB empty — use in-memory (live match highlights not yet persisted)
      const cached = getHighlights(matchId);
      socket.emit('highlight:list', cached);
    }
  });

  // Admin — reset score for match (saves summary snapshot first)
  socket.on('score:reset', async ({ matchId, matchTitle }: { matchId: string; matchTitle?: string }) => {
    // Validate UUID before any DB operation
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRegex.test(matchId)) {
      console.error('score:reset — invalid matchId:', matchId);
      return;
    }
    const currentScore = getScore(matchId);
    let currentHighlights = [...getHighlights(matchId)];

    // If in-memory is empty, fetch from DB (handles server restart case)
    if (currentHighlights.length === 0) {
      const { data } = await supabase
        .from('highlights')
        .select('id, type, label, yt_video_id, yt_seconds, batter, created_at')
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
      const summary: MatchSummary = {
        matchId,
        matchTitle: matchTitle || 'Match',
        score: { ...currentScore },
        highlights: currentHighlights,
        createdAt: new Date().toISOString(),
      };
      const list = matchSummaries.get(matchId) || [];
      list.push(summary);
      matchSummaries.set(matchId, list);
      io.to(`match:${matchId}`).emit('highlight:summary', summary);
      io.to(`match:${matchId}`).emit('highlight:summary:list', list);
    }
    // Delete highlights from DB so next highlight:get doesn't return old data
    await supabase.from('highlights').delete().eq('match_id', matchId);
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
    matchScores.set(matchId, defaultScore());
    io.to(`match:${matchId}`).emit('score', getScore(matchId));
    io.to(`match:${matchId}`).emit('highlight:list', []);
  });

  socket.on('highlight:summary:get', ({ matchId }: { matchId: string }) => {
    const list = matchSummaries.get(matchId) || [];
    // emit latest summary for backward compat + full list
    if (list.length > 0) socket.emit('highlight:summary', list[list.length - 1]);
    socket.emit('highlight:summary:list', list);
  });

  // Admin — force reload stream for all viewers
  socket.on('stream:reload', ({ matchId }: { matchId: string }) => {
    io.to(`match:${matchId}`).emit('stream:reload');
  });

  // Admin — ad break toggle (broadcast active ads to all viewers)
  socket.on('ad:break', async ({ matchId, isActive }: { matchId: string; isActive: boolean }) => {
    let adList: any[] = [];
    if (isActive) {
      const { data } = await supabase
        .from('advertisements')
        .select('id, title, image_url, link_url')
        .eq('is_active', true)
        .order('display_order', { ascending: true });
      adList = data || [];
    }
    io.to(`match:${matchId}`).emit('ad:break', { isActive, ads: adList });
  });

  // ── Challenge Chat ──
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
      // DB unavailable or empty — send in-memory history
      socket.emit('challenge:history', challengeHistory.slice(-100));
    }
  });

  socket.on('challenge:send', async ({ username, teamName, location, lat, lng, message, type }: Omit<ChallengeMsg, 'id' | 'created_at'>) => {
    if (!message?.trim()) return;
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
      io.to(`match:${currentMatchId}`).emit('viewers', getViewerCount(currentMatchId));
    }
    if (process.env.NODE_ENV !== 'production') console.log('Client disconnected:', socket.id);
  });
});

// ── Cron: Delete temp images every 24 hours ──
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

server.listen(PORT, () => {
  console.log(`API server running on http://localhost:${PORT}`);
});
