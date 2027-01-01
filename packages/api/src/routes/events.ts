import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import { logAdminAction } from '../services/auditLog';
import { getOrSetCached, invalidateCache, invalidateCacheByPrefix } from '../services/routeCache';
import { getSocketServer } from '../services/socketHub';
import {
  clearEventChatMessages,
  createEventStream,
  deleteEventStream,
  getEventStreamById,
  isValidEventId,
  listEventChatMessages,
  listEventStreams,
  listEventTeamsSummary,
  updateEventStream,
  type EventStream,
  type EventTeamSummary,
} from '../services/eventStreamStore';

const CACHE_LIST_KEY = 'events:list';
const CACHE_ITEM_PREFIX = 'events:item:';
const CACHE_TEAMS_KEY = 'events:teams';

const eventViewers = new Map<string, Set<string>>();

export function getEventViewerCount(eventId: string): number {
  return eventViewers.get(eventId)?.size ?? 0;
}

export function addEventViewer(eventId: string, socketId: string): number {
  let set = eventViewers.get(eventId);
  if (!set) {
    set = new Set();
    eventViewers.set(eventId, set);
  }
  set.add(socketId);
  return set.size;
}

export function removeEventViewer(eventId: string, socketId: string): number {
  const set = eventViewers.get(eventId);
  if (!set) return 0;
  set.delete(socketId);
  const count = set.size;
  if (count === 0) eventViewers.delete(eventId);
  return count;
}

export function removeSocketFromAllEventViewers(socketId: string): string[] {
  const affected: string[] = [];
  for (const [eventId, set] of eventViewers.entries()) {
    if (set.delete(socketId)) {
      affected.push(eventId);
      if (set.size === 0) eventViewers.delete(eventId);
    }
  }
  return affected;
}

function attachLiveMeta(stream: EventStream, teams: EventTeamSummary[]) {
  let winnerTeamName = stream.winnerTeamName;
  let winnerTeamLogo = stream.winnerTeamLogo;
  if (stream.winnerTeamId) {
    const matched = teams.find((t) => t.id === stream.winnerTeamId);
    if (matched) {
      winnerTeamName = matched.name;
      winnerTeamLogo = matched.logoUrl || winnerTeamLogo;
    }
  }
  return {
    ...stream,
    winnerTeamName,
    winnerTeamLogo,
    viewerCount: getEventViewerCount(stream.id),
  };
}

function toPublicEventStream(stream: EventStream, teams: EventTeamSummary[]) {
  const withMeta = attachLiveMeta(stream, teams);
  const { rtmpUrl: _rtmp, streamKey: _key, ...safePublic } = withMeta;
  return safePublic;
}

export function invalidateEventCache(id?: string) {
  invalidateCache(CACHE_LIST_KEY, CACHE_TEAMS_KEY);
  if (id) invalidateCache(`${CACHE_ITEM_PREFIX}${id}`);
  else invalidateCacheByPrefix(CACHE_ITEM_PREFIX);
}

function emitEventUpdated(stream: EventStream, teams: EventTeamSummary[]) {
  const io = getSocketServer();
  if (!io) return;
  const payload = toPublicEventStream(stream, teams);
  io.to(`event:${stream.id}`).emit('event:update', payload);
  io.to('events:lobby').emit('event:list:update', { reason: 'updated', stream: payload });
}

function emitEventListChanged() {
  const io = getSocketServer();
  if (!io) return;
  io.to('events:lobby').emit('event:list:update', { reason: 'bulk' });
}

function emitEventDeleted(id: string) {
  const io = getSocketServer();
  if (!io) return;
  io.to(`event:${id}`).emit('event:deleted', { id });
  io.to('events:lobby').emit('event:list:update', { reason: 'deleted', id });
}

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

async function getCachedTeams(): Promise<EventTeamSummary[]> {
  const { value } = await getOrSetCached(
    CACHE_TEAMS_KEY,
    () => listEventTeamsSummary(),
    { l1TtlSec: 15, l2TtlSec: 60 }
  );
  return value;
}

// ── Public endpoints (/api/events) ───────────────────────────────────────────
export const eventPublicRouter = Router();

eventPublicRouter.get('/', async (_req, res) => {
  try {
    const [{ value: streams }, teams] = await Promise.all([
      getOrSetCached(CACHE_LIST_KEY, () => listEventStreams(), { l1TtlSec: 10, l2TtlSec: 60 }),
      getCachedTeams(),
    ]);
    res.setHeader('Cache-Control', 'public, max-age=10, stale-while-revalidate=30');
    res.json({
      streams: streams.map((s) => toPublicEventStream(s, teams)),
      teams,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load events' });
  }
});

eventPublicRouter.get('/:id', async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!isValidEventId(id)) return res.status(404).json({ error: 'Event not found' });
  try {
    const [{ value: stream }, teams] = await Promise.all([
      getOrSetCached(`${CACHE_ITEM_PREFIX}${id}`, () => getEventStreamById(id), {
        l1TtlSec: 10,
        l2TtlSec: 60,
        shouldCache: (v) => v !== null,
      }),
      getCachedTeams(),
    ]);
    if (!stream) return res.status(404).json({ error: 'Event not found' });
    res.setHeader('Cache-Control', 'public, max-age=10, stale-while-revalidate=30');
    res.json({
      stream: toPublicEventStream(stream, teams),
      teams,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load event' });
  }
});

eventPublicRouter.get('/:id/chat', async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!isValidEventId(id)) return res.status(404).json({ error: 'Event not found' });
  try {
    const messages = await listEventChatMessages(id);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ messages });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load chat' });
  }
});

// ── Admin endpoints (/api/admin/events) ──────────────────────────────────────
export const eventAdminRouter = Router();

eventAdminRouter.get('/', authMiddleware, adminOnly, async (_req, res) => {
  try {
    const [streams, teams] = await Promise.all([listEventStreams(), listEventTeamsSummary()]);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      streams: streams.map((s) => attachLiveMeta(s, teams)),
      teams,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load events' });
  }
});

eventAdminRouter.post('/', authMiddleware, adminOnly, async (req, res) => {
  try {
    const body = req.body || {};
    const teams = await listEventTeamsSummary();
    let winnerTeamName = body.winnerTeamName;
    let winnerTeamLogo = body.winnerTeamLogo;
    if (typeof body.winnerTeamId === 'string' && body.winnerTeamId.trim()) {
      const matched = teams.find((t) => t.id === body.winnerTeamId.trim());
      if (matched) {
        winnerTeamName = matched.name;
        winnerTeamLogo = matched.logoUrl;
      }
    }

    const result = await createEventStream({
      id: body.id,
      title: body.title,
      subtitle: body.subtitle,
      kind: body.kind,
      status: body.status,
      youtubeUrl: body.youtubeUrl,
      scheduledAt: body.scheduledAt,
      venue: body.venue,
      headline: body.headline,
      winnerTeamId: body.winnerTeamId,
      winnerTeamName,
      winnerTeamLogo,
      rtmpUrl: body.rtmpUrl,
      streamKey: body.streamKey,
      exclusiveLive: body.exclusiveLive === true,
    });
    if (result.error || !result.stream) {
      return res.status(400).json({ error: result.error || 'Could not create event' });
    }
    const isExclusive = body.exclusiveLive === true && result.stream.status === 'live';
    invalidateEventCache(isExclusive ? undefined : result.stream.id);
    emitEventUpdated(result.stream, teams);
    if (isExclusive) {
      const all = await listEventStreams();
      const io = getSocketServer();
      if (io) {
        for (const s of all) {
          if (s.id !== result.stream.id) {
            io.to(`event:${s.id}`).emit('event:update', toPublicEventStream(s, teams));
          }
        }
      }
      emitEventListChanged();
    }
    logAdminAction({
      actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
      action: 'event.create',
      target: `event:${result.stream.id}`,
      detail: `${result.stream.title} (${result.stream.kind} · ${result.stream.status})`,
    });
    res.status(201).json({ stream: attachLiveMeta(result.stream, teams) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not create event' });
  }
});

eventAdminRouter.patch('/:id', authMiddleware, adminOnly, async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!isValidEventId(id)) return res.status(404).json({ error: 'Event not found' });
  try {
    const body = { ...(req.body || {}) };
    const teams = await listEventTeamsSummary();
    if (typeof body.winnerTeamId === 'string' && body.winnerTeamId.trim()) {
      const matched = teams.find((t) => t.id === body.winnerTeamId.trim());
      if (matched) {
        body.winnerTeamName = matched.name;
        body.winnerTeamLogo = matched.logoUrl;
      }
    } else if (body.winnerTeamId === null || body.winnerTeamId === '') {
      body.winnerTeamId = null;
      body.winnerTeamName = null;
      body.winnerTeamLogo = null;
    }

    const result = await updateEventStream(id, body);
    if (result.notFound) return res.status(404).json({ error: result.error || 'Event not found' });
    if (result.error || !result.stream) {
      return res.status(400).json({ error: result.error || 'Could not update event' });
    }
    const isExclusive = body.exclusiveLive === true && result.stream.status === 'live';
    invalidateEventCache(isExclusive ? undefined : result.stream.id);
    emitEventUpdated(result.stream, teams);
    if (isExclusive) {
      // Notify any other open stage rooms whose status switched to 'ended'
      const all = await listEventStreams();
      const io = getSocketServer();
      if (io) {
        for (const s of all) {
          if (s.id !== result.stream.id) {
            io.to(`event:${s.id}`).emit('event:update', toPublicEventStream(s, teams));
          }
        }
      }
      emitEventListChanged();
    }
    logAdminAction({
      actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
      action: 'event.update',
      target: `event:${result.stream.id}`,
      detail: `${result.stream.status} · ${result.stream.youtubeVideoId || 'no-video'}`,
    });
    res.json({ stream: attachLiveMeta(result.stream, teams) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not update event' });
  }
});

eventAdminRouter.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!isValidEventId(id)) return res.status(404).json({ error: 'Event not found' });
  const ok = await deleteEventStream(id);
  if (!ok) return res.status(404).json({ error: 'Event not found' });
  invalidateEventCache(id);
  emitEventDeleted(id);
  logAdminAction({
    actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
    action: 'event.delete',
    target: `event:${id}`,
  });
  res.json({ ok: true });
});

eventAdminRouter.delete('/:id/chat', authMiddleware, adminOnly, async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!isValidEventId(id)) return res.status(404).json({ error: 'Event not found' });
  await clearEventChatMessages(id);
  const io = getSocketServer();
  if (io) io.to(`event:${id}`).emit('event:chat:cleared', { id });
  res.json({ ok: true });
});
