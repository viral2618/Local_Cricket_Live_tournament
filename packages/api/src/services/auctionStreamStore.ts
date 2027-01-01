import crypto from 'crypto';
import { getRedis, isRedisConfigured, isRedisConnected } from '../notifications/redis';

export type AuctionStreamStatus = 'upcoming' | 'live' | 'ended';

export interface AuctionTeamPlayer {
  id: string;
  name: string;
  addedAt: string;
}

export interface AuctionTeam {
  id: string;
  name: string;
  shortCode: string;
  color: string;
  players: AuctionTeamPlayer[];
  createdAt: string;
}

export interface AuctionStream {
  id: string;
  title: string;
  subtitle: string | null;
  youtubeVideoId: string;
  status: AuctionStreamStatus;
  scheduledAt: string | null;
  teams?: AuctionTeam[];
  createdAt: string;
  updatedAt: string;
}

const REDIS_KEY = 'gc:auction_streams:v1';
const MAX_STREAMS = 100;
const MAX_TEAMS_PER_STREAM = 32;
const MAX_PLAYERS_PER_TEAM = 40;
const TEAM_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const DEFAULT_TEAM_COLORS = ['#f5b83d', '#2dd4bf', '#ef4444', '#60a5fa', '#a78bfa', '#34d399', '#f97316', '#f472b6'];
const STATUS_ORDER: Record<AuctionStreamStatus, number> = {
  live: 0,
  upcoming: 1,
  ended: 2,
};

// Automatic in-memory fallback when Redis is unavailable or in local dev.
const memoryStore = new Map<string, AuctionStream>();

const VALID_ID_RE = /^[A-Za-z0-9_-]{6,32}$/;
const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extracts a clean 11-char YouTube video ID from live, watch, share, embed,
 * shorts URLs, or a raw 11-character ID. Returns null if invalid.
 */
export function parseYouTubeVideoId(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const raw = input.trim();
  if (!raw) return null;
  if (YT_VIDEO_ID_RE.test(raw)) return raw;

  let normalized = raw;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const url = new URL(normalized);
    const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');

    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0] || '';
      return YT_VIDEO_ID_RE.test(seg) ? seg : null;
    }

    if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
      const v = url.searchParams.get('v');
      if (v && YT_VIDEO_ID_RE.test(v)) return v;

      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['live', 'embed', 'shorts', 'v'].includes(parts[0])) {
        return YT_VIDEO_ID_RE.test(parts[1]) ? parts[1] : null;
      }
    }

    if (host === 'studio.youtube.com') {
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && parts[0] === 'video') {
        return YT_VIDEO_ID_RE.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function isValidAuctionId(id: string): boolean {
  return VALID_ID_RE.test(id);
}

export function isValidAuctionStatus(value: unknown): value is AuctionStreamStatus {
  return value === 'upcoming' || value === 'live' || value === 'ended';
}

function sanitizeScheduledAt(input: unknown): string | null {
  if (input === null || input === undefined || input === '') return null;
  if (typeof input !== 'string') return null;
  const ts = Date.parse(input);
  if (!Number.isFinite(ts)) return null;
  return new Date(ts).toISOString();
}

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sortStreams(list: AuctionStream[]): AuctionStream[] {
  return [...list].sort((a, b) => {
    const sDiff = (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9);
    if (sDiff !== 0) return sDiff;
    if (a.status === 'upcoming') {
      const ta = a.scheduledAt ? Date.parse(a.scheduledAt) : Number.MAX_SAFE_INTEGER;
      const tb = b.scheduledAt ? Date.parse(b.scheduledAt) : Number.MAX_SAFE_INTEGER;
      if (ta !== tb) return ta - tb;
    }
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
}

function canUseRedis(): boolean {
  return isRedisConfigured() && isRedisConnected();
}

async function readAllRaw(): Promise<AuctionStream[]> {
  if (canUseRedis()) {
    try {
      const raw = await getRedis().get(REDIS_KEY);
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          const parsed: AuctionStream[] = [];
          memoryStore.clear();
          for (const obj of list as AuctionStream[]) {
            if (obj && obj.id && obj.title && obj.youtubeVideoId && isValidAuctionStatus(obj.status)) {
              parsed.push(obj);
              memoryStore.set(obj.id, obj);
            }
          }
          return parsed;
        }
      }
    } catch {
      // fall through to in-memory mirror
    }
  }
  return Array.from(memoryStore.values());
}

async function persistMemoryStore(): Promise<void> {
  if (!canUseRedis()) return;
  try {
    const payload = JSON.stringify(Array.from(memoryStore.values()));
    await getRedis().set(REDIS_KEY, payload);
  } catch {
    // keep in-memory copy alive for resilience
  }
}

async function writeOne(stream: AuctionStream): Promise<void> {
  memoryStore.set(stream.id, stream);
  await persistMemoryStore();
}

async function removeOne(id: string): Promise<void> {
  memoryStore.delete(id);
  await persistMemoryStore();
}

export async function listAuctionStreams(): Promise<AuctionStream[]> {
  const all = await readAllRaw();
  return sortStreams(all);
}

export async function getAuctionStreamById(id: string): Promise<AuctionStream | null> {
  if (!isValidAuctionId(id)) return null;
  if (canUseRedis()) {
    const all = await readAllRaw();
    return all.find((s) => s.id === id) ?? null;
  }
  return memoryStore.get(id) ?? null;
}

export interface CreateAuctionInput {
  title: unknown;
  subtitle?: unknown;
  youtubeUrl?: unknown;
  youtubeVideoId?: unknown;
  status?: unknown;
  scheduledAt?: unknown;
}

export async function createAuctionStream(
  input: CreateAuctionInput
): Promise<{ stream?: AuctionStream; error?: string }> {
  const title = sanitizeText(input.title, 120);
  if (!title) return { error: 'Stream title is required' };

  const youtubeVideoId = parseYouTubeVideoId(input.youtubeVideoId ?? input.youtubeUrl);
  if (!youtubeVideoId) return { error: 'Enter a valid YouTube Live URL or 11-character video ID' };

  const rawSubtitle = sanitizeText(input.subtitle, 160);
  const status: AuctionStreamStatus = isValidAuctionStatus(input.status) ? input.status : 'upcoming';
  const scheduledAt = sanitizeScheduledAt(input.scheduledAt);

  const existing = await readAllRaw();
  if (existing.length >= MAX_STREAMS) {
    return { error: `Maximum of ${MAX_STREAMS} auction streams reached. Delete an older stream first.` };
  }

  const now = new Date().toISOString();
  const id = crypto.randomBytes(5).toString('hex'); // 10-char short shareable ID
  const stream: AuctionStream = {
    id,
    title,
    subtitle: rawSubtitle || null,
    youtubeVideoId,
    status,
    scheduledAt,
    teams: [],
    createdAt: now,
    updatedAt: now,
  };

  await writeOne(stream);
  return { stream };
}

export async function updateAuctionStream(
  id: string,
  input: CreateAuctionInput
): Promise<{ stream?: AuctionStream; error?: string; notFound?: boolean }> {
  const current = await getAuctionStreamById(id);
  if (!current) return { notFound: true, error: 'Stream not found' };

  let title = current.title;
  if (input.title !== undefined) {
    const clean = sanitizeText(input.title, 120);
    if (!clean) return { error: 'Stream title cannot be empty' };
    title = clean;
  }

  let subtitle = current.subtitle;
  if (input.subtitle !== undefined) {
    const clean = sanitizeText(input.subtitle, 160);
    subtitle = clean || null;
  }

  let youtubeVideoId = current.youtubeVideoId;
  if (input.youtubeUrl !== undefined || input.youtubeVideoId !== undefined) {
    const parsed = parseYouTubeVideoId(input.youtubeVideoId ?? input.youtubeUrl);
    if (!parsed) return { error: 'Enter a valid YouTube Live URL or 11-character video ID' };
    youtubeVideoId = parsed;
  }

  let status = current.status;
  if (input.status !== undefined) {
    if (!isValidAuctionStatus(input.status)) {
      return { error: 'Status must be upcoming, live, or ended' };
    }
    status = input.status;
  }

  let scheduledAt = current.scheduledAt;
  if (input.scheduledAt !== undefined) {
    scheduledAt = sanitizeScheduledAt(input.scheduledAt);
  }

  const updated: AuctionStream = {
    ...current,
    title,
    subtitle,
    youtubeVideoId,
    status,
    scheduledAt,
    teams: Array.isArray(current.teams) ? current.teams : [],
    updatedAt: new Date().toISOString(),
  };

  await writeOne(updated);
  return { stream: updated };
}

export async function deleteAuctionStream(id: string): Promise<boolean> {
  const current = await getAuctionStreamById(id);
  if (!current) return false;
  await removeOne(id);
  await clearAuctionChatMessages(id);
  return true;
}

// ── Live Teams & Players Management (multi-admin friendly) ────────────────────
function buildShortCode(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words
      .slice(0, 3)
      .map((w) => w[0])
      .join('')
      .toUpperCase();
  }
  return name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'TM';
}

function sanitizeTeamColor(input: unknown, fallbackIndex: number): string {
  if (typeof input === 'string' && TEAM_COLOR_RE.test(input.trim())) {
    return input.trim();
  }
  return DEFAULT_TEAM_COLORS[Math.abs(fallbackIndex) % DEFAULT_TEAM_COLORS.length];
}

export async function addAuctionTeam(
  auctionId: string,
  input: { name?: unknown; color?: unknown }
): Promise<{ stream?: AuctionStream; team?: AuctionTeam; error?: string; notFound?: boolean }> {
  const current = await getAuctionStreamById(auctionId);
  if (!current) return { notFound: true, error: 'Stream not found' };

  const name = sanitizeText(input.name, 60);
  if (!name) return { error: 'Team name is required' };

  const teams = Array.isArray(current.teams) ? [...current.teams] : [];
  if (teams.length >= MAX_TEAMS_PER_STREAM) {
    return { error: `Maximum of ${MAX_TEAMS_PER_STREAM} teams allowed per stream.` };
  }
  if (teams.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
    return { error: `Team "${name}" already exists.` };
  }

  const team: AuctionTeam = {
    id: crypto.randomBytes(4).toString('hex'),
    name,
    shortCode: buildShortCode(name),
    color: sanitizeTeamColor(input.color, teams.length),
    players: [],
    createdAt: new Date().toISOString(),
  };

  teams.push(team);
  const updated: AuctionStream = {
    ...current,
    teams,
    updatedAt: new Date().toISOString(),
  };
  await writeOne(updated);
  return { stream: updated, team };
}

export async function updateAuctionTeam(
  auctionId: string,
  teamId: string,
  input: { name?: unknown; color?: unknown }
): Promise<{ stream?: AuctionStream; team?: AuctionTeam; error?: string; notFound?: boolean }> {
  const current = await getAuctionStreamById(auctionId);
  if (!current) return { notFound: true, error: 'Stream not found' };

  const teams = Array.isArray(current.teams) ? [...current.teams] : [];
  const idx = teams.findIndex((t) => t.id === teamId);
  if (idx === -1) return { notFound: true, error: 'Team not found' };

  const existing = teams[idx];
  let name = existing.name;
  if (input.name !== undefined) {
    const clean = sanitizeText(input.name, 60);
    if (!clean) return { error: 'Team name cannot be empty' };
    if (teams.some((t, i) => i !== idx && t.name.toLowerCase() === clean.toLowerCase())) {
      return { error: `Team "${clean}" already exists.` };
    }
    name = clean;
  }

  const color =
    input.color !== undefined && typeof input.color === 'string' && TEAM_COLOR_RE.test(input.color.trim())
      ? input.color.trim()
      : existing.color;

  const team: AuctionTeam = {
    ...existing,
    name,
    shortCode: buildShortCode(name),
    color,
  };
  teams[idx] = team;

  const updated: AuctionStream = {
    ...current,
    teams,
    updatedAt: new Date().toISOString(),
  };
  await writeOne(updated);
  return { stream: updated, team };
}

export async function deleteAuctionTeam(
  auctionId: string,
  teamId: string
): Promise<{ stream?: AuctionStream; error?: string; notFound?: boolean }> {
  const current = await getAuctionStreamById(auctionId);
  if (!current) return { notFound: true, error: 'Stream not found' };

  const teams = Array.isArray(current.teams) ? [...current.teams] : [];
  const next = teams.filter((t) => t.id !== teamId);
  if (next.length === teams.length) return { notFound: true, error: 'Team not found' };

  const updated: AuctionStream = {
    ...current,
    teams: next,
    updatedAt: new Date().toISOString(),
  };
  await writeOne(updated);
  return { stream: updated };
}

export async function addAuctionTeamPlayer(
  auctionId: string,
  teamId: string,
  rawName: unknown
): Promise<{ stream?: AuctionStream; player?: AuctionTeamPlayer; error?: string; notFound?: boolean }> {
  const current = await getAuctionStreamById(auctionId);
  if (!current) return { notFound: true, error: 'Stream not found' };

  const playerName = sanitizeText(rawName, 60);
  if (!playerName) return { error: 'Player name is required' };

  const teams = Array.isArray(current.teams) ? [...current.teams] : [];
  const idx = teams.findIndex((t) => t.id === teamId);
  if (idx === -1) return { notFound: true, error: 'Team not found' };

  const team = teams[idx];
  const players = Array.isArray(team.players) ? [...team.players] : [];
  if (players.length >= MAX_PLAYERS_PER_TEAM) {
    return { error: `Maximum of ${MAX_PLAYERS_PER_TEAM} players allowed per team.` };
  }

  const player: AuctionTeamPlayer = {
    id: crypto.randomBytes(4).toString('hex'),
    name: playerName,
    addedAt: new Date().toISOString(),
  };
  players.push(player);
  teams[idx] = { ...team, players };

  const updated: AuctionStream = {
    ...current,
    teams,
    updatedAt: new Date().toISOString(),
  };
  await writeOne(updated);
  return { stream: updated, player };
}

export async function removeAuctionTeamPlayer(
  auctionId: string,
  teamId: string,
  playerId: string
): Promise<{ stream?: AuctionStream; error?: string; notFound?: boolean }> {
  const current = await getAuctionStreamById(auctionId);
  if (!current) return { notFound: true, error: 'Stream not found' };

  const teams = Array.isArray(current.teams) ? [...current.teams] : [];
  const idx = teams.findIndex((t) => t.id === teamId);
  if (idx === -1) return { notFound: true, error: 'Team not found' };

  const team = teams[idx];
  const players = Array.isArray(team.players) ? team.players.filter((p) => p.id !== playerId) : [];
  if (players.length === (team.players?.length ?? 0)) {
    return { notFound: true, error: 'Player not found' };
  }
  teams[idx] = { ...team, players };

  const updated: AuctionStream = {
    ...current,
    teams,
    updatedAt: new Date().toISOString(),
  };
  await writeOne(updated);
  return { stream: updated };
}

// ── Isolated Live Auction Chat (max 100 msgs per stream) ──────────────────────
export interface AuctionChatMessage {
  id: string;
  auctionId: string;
  author: string;
  text: string;
  color: string;
  createdAt: string;
}

const CHAT_KEY_PREFIX = 'gc:auction_chat:v1:';
const MAX_CHAT_MESSAGES = 100;
const chatMemoryStore = new Map<string, AuctionChatMessage[]>();
const AVATAR_COLORS = ['#e85d4a', '#3aa8a8', '#d9a441', '#7c89c9', '#c9789d', '#68b07b'];

function pickAuthorColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export async function listAuctionChatMessages(auctionId: string): Promise<AuctionChatMessage[]> {
  if (!isValidAuctionId(auctionId)) return [];
  if (canUseRedis()) {
    try {
      const raw = await getRedis().get(`${CHAT_KEY_PREFIX}${auctionId}`);
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          const clean = list.slice(-MAX_CHAT_MESSAGES) as AuctionChatMessage[];
          chatMemoryStore.set(auctionId, clean);
          return clean;
        }
      }
    } catch {
      // fall back to in-memory copy
    }
  }
  return chatMemoryStore.get(auctionId) ?? [];
}

export async function appendAuctionChatMessage(
  auctionId: string,
  author: string,
  rawText: unknown,
  clientId?: unknown
): Promise<{ message?: AuctionChatMessage; error?: string; duplicate?: boolean }> {
  if (!isValidAuctionId(auctionId)) return { error: 'Invalid stream ID' };
  const text = sanitizeText(rawText, 280);
  if (!text) return { error: 'Message cannot be empty' };

  const safeAuthor = sanitizeText(author, 32) || 'Viewer';
  const existing = await listAuctionChatMessages(auctionId);
  const msgId =
    typeof clientId === 'string' && /^[A-Za-z0-9_-]{8,48}$/.test(clientId)
      ? clientId
      : crypto.randomBytes(8).toString('hex');

  const dup = existing.find((m) => m.id === msgId);
  if (dup) return { message: dup, duplicate: true };

  const message: AuctionChatMessage = {
    id: msgId,
    auctionId,
    author: safeAuthor,
    text,
    color: pickAuthorColor(safeAuthor),
    createdAt: new Date().toISOString(),
  };

  const next = [...existing, message].slice(-MAX_CHAT_MESSAGES);
  chatMemoryStore.set(auctionId, next);

  if (canUseRedis()) {
    try {
      await getRedis().set(`${CHAT_KEY_PREFIX}${auctionId}`, JSON.stringify(next), 'EX', 60 * 60 * 24 * 14);
    } catch {
      // keep in-memory copy alive
    }
  }

  return { message };
}

export async function clearAuctionChatMessages(auctionId: string): Promise<void> {
  chatMemoryStore.delete(auctionId);
  if (canUseRedis()) {
    try {
      await getRedis().del(`${CHAT_KEY_PREFIX}${auctionId}`);
    } catch {
      // ignore transient error
    }
  }
}
