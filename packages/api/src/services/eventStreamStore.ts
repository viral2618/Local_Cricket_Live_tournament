import crypto from 'crypto';
import { getRedis, isRedisConfigured, isRedisConnected } from '../notifications/redis';
import { supabase, isSupabaseConfigured } from './supabase';
import { parseYouTubeVideoId } from './auctionStreamStore';

export { parseYouTubeVideoId };

export type EventStreamKind = 'opening' | 'champion';
export type EventStreamStatus = 'upcoming' | 'live' | 'ended';

export interface EventTeamSummary {
  id: string;
  name: string;
  shortName: string;
  logoUrl: string | null;
}

export interface EventStream {
  id: string;
  title: string;
  subtitle: string | null;
  kind: EventStreamKind;
  status: EventStreamStatus;
  youtubeVideoId: string;
  scheduledAt: string | null;
  venue: string | null;
  headline: string | null;
  winnerTeamId: string | null;
  winnerTeamName: string | null;
  winnerTeamLogo: string | null;
  rtmpUrl?: string | null;
  streamKey?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EventChatMessage {
  id: string;
  eventId: string;
  author: string;
  text: string;
  color: string;
  createdAt: string;
}

const REDIS_KEY = 'gc:event_streams:v1';
const CHAT_KEY_PREFIX = 'gc:event_chat:v1:';
const MAX_STREAMS = 50;
const MAX_CHAT_MESSAGES = 100;
const STATUS_ORDER: Record<EventStreamStatus, number> = { live: 0, upcoming: 1, ended: 2 };
const VALID_ID_RE = /^[a-z0-9][a-z0-9_-]{2,40}$/i;
const AVATAR_COLORS = ['#f5b83d', '#00d2b2', '#e85d4a', '#60a5fa', '#a78bfa', '#34d399'];

const memoryStore = new Map<string, EventStream>();
const chatMemoryStore = new Map<string, EventChatMessage[]>();

function canUseRedis(): boolean {
  return isRedisConfigured() && isRedisConnected();
}

export function isValidEventId(id: string): boolean {
  return VALID_ID_RE.test(id);
}

export function isValidEventKind(val: unknown): val is EventStreamKind {
  return val === 'opening' || val === 'champion';
}

export function isValidEventStatus(val: unknown): val is EventStreamStatus {
  return val === 'upcoming' || val === 'live' || val === 'ended';
}

export function slugifyEventId(raw: unknown): string {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  if (s.length >= 3 && VALID_ID_RE.test(s)) return s;
  return `evt-${crypto.randomBytes(4).toString('hex')}`;
}

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeScheduledAt(input: unknown): string | null {
  if (input === null || input === undefined || input === '') return null;
  if (typeof input !== 'string') return null;
  const ts = Date.parse(input);
  if (!Number.isFinite(ts)) return null;
  return new Date(ts).toISOString();
}

function sanitizeImageUrl(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const t = input.trim();
  if (!t) return null;
  if (/^https?:\/\//i.test(t) || t.startsWith('/')) return t.slice(0, 500);
  return null;
}

function sanitizeRtmpUrl(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const t = input.trim();
  if (!t) return null;
  if (/^(rtmps?|https?):\/\//i.test(t)) return t.slice(0, 300);
  return null;
}

function sanitizeStreamKey(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const t = input.replace(/[\r\n\t]+/g, '').trim();
  if (!t) return null;
  return t.slice(0, 200);
}

function sortEvents(list: EventStream[]): EventStream[] {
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

async function readAllRaw(): Promise<EventStream[]> {
  if (canUseRedis()) {
    try {
      const raw = await getRedis().get(REDIS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          memoryStore.clear();
          for (const item of parsed as EventStream[]) {
            if (item?.id) memoryStore.set(item.id, item);
          }
          return sortEvents(Array.from(memoryStore.values()));
        }
      }
    } catch {}
  }
  return sortEvents(Array.from(memoryStore.values()));
}

async function persistAll(list: EventStream[]): Promise<void> {
  const trimmed = sortEvents(list).slice(0, MAX_STREAMS);
  memoryStore.clear();
  for (const item of trimmed) memoryStore.set(item.id, item);
  if (canUseRedis()) {
    try {
      await getRedis().set(REDIS_KEY, JSON.stringify(trimmed));
    } catch {}
  }
}

export async function listEventTeamsSummary(): Promise<EventTeamSummary[]> {
  if (!isSupabaseConfigured) return [];
  try {
    const { data, error } = await supabase
      .from('teams')
      .select('id, name, short_name, logo_url')
      .order('created_at', { ascending: true })
      .limit(32);
    if (error || !Array.isArray(data)) return [];
    return (data as any[])
      .map((row) => {
        const id = String(row?.id || '').trim();
        const name = sanitizeText(row?.name, 80);
        if (!id || !name) return null;
        const rawShort = sanitizeText(row?.short_name, 6).toUpperCase();
        const shortName = rawShort || name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'TM';
        return {
          id,
          name,
          shortName,
          logoUrl: sanitizeImageUrl(row?.logo_url),
        };
      })
      .filter((x): x is EventTeamSummary => x !== null);
  } catch {
    return [];
  }
}

export async function listEventStreams(): Promise<EventStream[]> {
  return readAllRaw();
}

export async function getEventStreamById(id: string): Promise<EventStream | null> {
  if (!isValidEventId(id)) return null;
  const all = await readAllRaw();
  return all.find((s) => s.id === id) || null;
}

export async function createEventStream(input: {
  id?: unknown;
  title?: unknown;
  subtitle?: unknown;
  kind?: unknown;
  status?: unknown;
  youtubeUrl?: unknown;
  scheduledAt?: unknown;
  venue?: unknown;
  headline?: unknown;
  winnerTeamId?: unknown;
  winnerTeamName?: unknown;
  winnerTeamLogo?: unknown;
  rtmpUrl?: unknown;
  streamKey?: unknown;
  exclusiveLive?: unknown;
}): Promise<{ stream?: EventStream; error?: string }> {
  const title = sanitizeText(input.title, 100);
  if (!title) return { error: 'Event title is required' };

  const kind: EventStreamKind = isValidEventKind(input.kind) ? input.kind : 'champion';
  const status: EventStreamStatus = isValidEventStatus(input.status) ? input.status : 'upcoming';

  let youtubeVideoId = '';
  if (typeof input.youtubeUrl === 'string' && input.youtubeUrl.trim()) {
    const parsed = parseYouTubeVideoId(input.youtubeUrl);
    if (!parsed) return { error: 'Invalid YouTube URL or video ID' };
    youtubeVideoId = parsed;
  } else if (status === 'live') {
    return { error: 'Paste a YouTube link before setting status to Live' };
  }

  const all = await readAllRaw();
  let id = input.id ? slugifyEventId(input.id) : slugifyEventId(title);
  if (all.some((s) => s.id === id)) {
    id = `${id.slice(0, 28)}-${crypto.randomBytes(2).toString('hex')}`;
  }

  const now = new Date().toISOString();
  const stream: EventStream = {
    id,
    title,
    subtitle: sanitizeText(input.subtitle, 160) || null,
    kind,
    status,
    youtubeVideoId,
    scheduledAt: sanitizeScheduledAt(input.scheduledAt),
    venue: sanitizeText(input.venue, 100) || null,
    headline: sanitizeText(input.headline, 48) || null,
    winnerTeamId: typeof input.winnerTeamId === 'string' && input.winnerTeamId.trim() ? input.winnerTeamId.trim().slice(0, 64) : null,
    winnerTeamName: sanitizeText(input.winnerTeamName, 80) || null,
    winnerTeamLogo: sanitizeImageUrl(input.winnerTeamLogo),
    rtmpUrl: sanitizeRtmpUrl(input.rtmpUrl),
    streamKey: sanitizeStreamKey(input.streamKey),
    createdAt: now,
    updatedAt: now,
  };

  const nextList = [stream, ...all];
  if (input.exclusiveLive === true && stream.status === 'live') {
    for (let i = 1; i < nextList.length; i++) {
      if (nextList[i].status === 'live') {
        nextList[i] = { ...nextList[i], status: 'ended', updatedAt: now };
      }
    }
  }
  await persistAll(nextList);
  return { stream };
}

export async function updateEventStream(
  id: string,
  input: Record<string, unknown>
): Promise<{ stream?: EventStream; notFound?: boolean; error?: string }> {
  if (!isValidEventId(id)) return { notFound: true, error: 'Event not found' };
  const all = await readAllRaw();
  const idx = all.findIndex((s) => s.id === id);
  if (idx < 0) return { notFound: true, error: 'Event not found' };

  const cur = all[idx];
  const next: EventStream = { ...cur };

  if (typeof input.title === 'string') {
    const t = sanitizeText(input.title, 100);
    if (!t) return { error: 'Title cannot be empty' };
    next.title = t;
  }
  if (input.subtitle === null || typeof input.subtitle === 'string') {
    next.subtitle = sanitizeText(input.subtitle, 160) || null;
  }
  if (input.kind !== undefined) {
    if (!isValidEventKind(input.kind)) return { error: 'Invalid event kind' };
    next.kind = input.kind;
  }
  if (input.status !== undefined) {
    if (!isValidEventStatus(input.status)) return { error: 'Invalid status' };
    next.status = input.status;
  }
  if (input.youtubeUrl !== undefined) {
    if (input.youtubeUrl === null || input.youtubeUrl === '') {
      next.youtubeVideoId = '';
    } else if (typeof input.youtubeUrl === 'string') {
      const parsed = parseYouTubeVideoId(input.youtubeUrl);
      if (!parsed) return { error: 'Invalid YouTube URL or video ID' };
      next.youtubeVideoId = parsed;
    }
  }
  if (input.scheduledAt !== undefined) {
    next.scheduledAt = sanitizeScheduledAt(input.scheduledAt);
  }
  if (input.venue === null || typeof input.venue === 'string') {
    next.venue = sanitizeText(input.venue, 100) || null;
  }
  if (input.headline === null || typeof input.headline === 'string') {
    next.headline = sanitizeText(input.headline, 48) || null;
  }
  if (input.winnerTeamId === null || typeof input.winnerTeamId === 'string') {
    next.winnerTeamId =
      typeof input.winnerTeamId === 'string' && input.winnerTeamId.trim()
        ? input.winnerTeamId.trim().slice(0, 64)
        : null;
  }
  if (input.winnerTeamName === null || typeof input.winnerTeamName === 'string') {
    next.winnerTeamName = sanitizeText(input.winnerTeamName, 80) || null;
  }
  if (input.winnerTeamLogo === null || typeof input.winnerTeamLogo === 'string') {
    next.winnerTeamLogo = sanitizeImageUrl(input.winnerTeamLogo);
  }
  if (input.rtmpUrl === null || typeof input.rtmpUrl === 'string') {
    if (typeof input.rtmpUrl === 'string' && input.rtmpUrl.trim() && !sanitizeRtmpUrl(input.rtmpUrl)) {
      return { error: 'RTMP / Stream Server URL must start with rtmp://, rtmps://, or https://' };
    }
    next.rtmpUrl = sanitizeRtmpUrl(input.rtmpUrl);
  }
  if (input.streamKey === null || typeof input.streamKey === 'string') {
    next.streamKey = sanitizeStreamKey(input.streamKey);
  }

  if (next.status === 'live' && !next.youtubeVideoId) {
    return { error: 'Paste a YouTube link before setting status to Live' };
  }

  next.updatedAt = new Date().toISOString();
  const updatedList = [...all];
  updatedList[idx] = next;

  // Optional 1-tap exclusive live switcher: ends other live ceremonies when switching Opening <-> Champion
  const exclusiveLive = input.exclusiveLive === true;
  if (exclusiveLive && next.status === 'live') {
    for (let i = 0; i < updatedList.length; i++) {
      if (i !== idx && updatedList[i].status === 'live') {
        updatedList[i] = {
          ...updatedList[i],
          status: 'ended',
          updatedAt: next.updatedAt,
        };
      }
    }
  }

  await persistAll(updatedList);
  return { stream: next };
}

export async function deleteEventStream(id: string): Promise<boolean> {
  if (!isValidEventId(id)) return false;
  const all = await readAllRaw();
  const filtered = all.filter((s) => s.id !== id);
  if (filtered.length === all.length) return false;
  await persistAll(filtered);
  await clearEventChatMessages(id);
  return true;
}

function pickAuthorColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export async function listEventChatMessages(eventId: string): Promise<EventChatMessage[]> {
  if (!isValidEventId(eventId)) return [];
  if (canUseRedis()) {
    try {
      const raw = await getRedis().get(`${CHAT_KEY_PREFIX}${eventId}`);
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          const clean = list.slice(-MAX_CHAT_MESSAGES) as EventChatMessage[];
          chatMemoryStore.set(eventId, clean);
          return clean;
        }
      }
    } catch {}
  }
  return chatMemoryStore.get(eventId) ?? [];
}

export async function appendEventChatMessage(
  eventId: string,
  author: string,
  rawText: unknown,
  clientId?: unknown
): Promise<{ message?: EventChatMessage; error?: string; duplicate?: boolean }> {
  if (!isValidEventId(eventId)) return { error: 'Invalid event ID' };
  const text = sanitizeText(rawText, 280);
  if (!text) return { error: 'Message cannot be empty' };

  const safeAuthor = sanitizeText(author, 32) || 'Viewer';
  const existing = await listEventChatMessages(eventId);
  const msgId =
    typeof clientId === 'string' && /^[A-Za-z0-9_-]{8,48}$/.test(clientId)
      ? clientId
      : crypto.randomBytes(8).toString('hex');

  const dup = existing.find((m) => m.id === msgId);
  if (dup) return { message: dup, duplicate: true };

  const message: EventChatMessage = {
    id: msgId,
    eventId,
    author: safeAuthor,
    text,
    color: pickAuthorColor(safeAuthor),
    createdAt: new Date().toISOString(),
  };

  const next = [...existing, message].slice(-MAX_CHAT_MESSAGES);
  chatMemoryStore.set(eventId, next);

  if (canUseRedis()) {
    try {
      await getRedis().set(`${CHAT_KEY_PREFIX}${eventId}`, JSON.stringify(next), 'EX', 60 * 60 * 24 * 14);
    } catch {}
  }

  return { message };
}

export async function clearEventChatMessages(eventId: string): Promise<void> {
  chatMemoryStore.delete(eventId);
  if (canUseRedis()) {
    try {
      await getRedis().del(`${CHAT_KEY_PREFIX}${eventId}`);
    } catch {}
  }
}
