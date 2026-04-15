import dotenv from 'dotenv';
dotenv.config();

import http from 'http';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { v4 as uuidv4 } from 'uuid';
import authRoutes from './routes/auth';
import streamRoutes from './routes/stream';
import matchRoutes from './routes/matches';

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 4000;

const ALLOWED_ORIGINS = [
  process.env.WEB_URL || 'http://localhost:3000',
  'http://localhost:3000',
  'http://localhost:3001',
].filter(Boolean);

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
app.use(express.json({ limit: '10kb' }));

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use('/api/auth', authRoutes);
app.use('/api/streams', streamRoutes);
app.use('/api/matches', matchRoutes);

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
  battingTeam: 'India', bowlingTeam: 'Australia',
  runs: 0, wickets: 0, overs: 0, totalOvers: 20,
  matchType: 'T20', inning: 1, target: null,
  batter1Name: 'Rohit Sharma', batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0,
  batter2Name: 'Virat Kohli', batter2Runs: 0, batter2Balls: 0, batter2Fours: 0, batter2Sixes: 0,
  bowlerName: 'Bumrah', bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0,
  lastBalls: [],
  crr: 0, rrr: 0,
  partnership: 0, partnershipBalls: 0,
  last5OversRuns: 0,
  lastWicket: '', tossInfo: '',
  seq: 0,
});

const matchScores = new Map<string, MatchScore>();
const chatHistory = new Map<string, Array<{ id: string; username: string; message: string; created_at: string }>>();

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
  socket.on('score:update', ({ matchId, score }: { matchId: string; score: Partial<MatchScore> }) => {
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
  });

  // Admin — add ball result
  socket.on('score:ball', ({ matchId, ball }: { matchId: string; ball: string }) => {
    const score = getScore(matchId);
    score.lastBalls = [...score.lastBalls.slice(-5), ball];
    score.seq = (score.seq ?? 0) + 1;
    matchScores.set(matchId, score);
    // Broadcast full score so all clients stay in sync
    io.to(`match:${matchId}`).emit('score', score);
  });

  // Admin — reset score for match
  socket.on('score:reset', ({ matchId }: { matchId: string }) => {
    matchScores.set(matchId, defaultScore());
    io.to(`match:${matchId}`).emit('score', getScore(matchId));
  });

  socket.on('disconnect', () => {
    if (currentMatchId) {
      removeViewer(currentMatchId, socket.id);
      io.to(`match:${currentMatchId}`).emit('viewers', getViewerCount(currentMatchId));
    }
    if (process.env.NODE_ENV !== 'production') console.log('Client disconnected:', socket.id);
  });
});

server.listen(PORT, () => {
  console.log(`API server running on http://localhost:${PORT}`);
});
