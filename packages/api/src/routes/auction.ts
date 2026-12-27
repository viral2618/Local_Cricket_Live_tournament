import { Router } from 'express';
import { authMiddleware } from '../middleware/auth';
import { logAdminAction } from '../services/auditLog';
import { getOrSetCached, invalidateCache, invalidateCacheByPrefix } from '../services/routeCache';
import { getSocketServer } from '../services/socketHub';
import {
  addAuctionTeam,
  addAuctionTeamPlayer,
  createAuctionStream,
  deleteAuctionStream,
  deleteAuctionTeam,
  getAuctionStreamById,
  isValidAuctionId,
  listAuctionChatMessages,
  listAuctionStreams,
  removeAuctionTeamPlayer,
  updateAuctionStream,
  updateAuctionTeam,
  type AuctionStream,
} from '../services/auctionStreamStore';

const CACHE_LIST_KEY = 'auctions:list';
const CACHE_ITEM_PREFIX = 'auctions:item:';

// In-memory live viewer counts keyed by auctionId (updated by Socket.IO handlers in index.ts)
const auctionViewers = new Map<string, Set<string>>();

export function getAuctionViewerCount(auctionId: string): number {
  return auctionViewers.get(auctionId)?.size ?? 0;
}

export function addAuctionViewer(auctionId: string, socketId: string): number {
  let set = auctionViewers.get(auctionId);
  if (!set) {
    set = new Set();
    auctionViewers.set(auctionId, set);
  }
  set.add(socketId);
  return set.size;
}

export function removeAuctionViewer(auctionId: string, socketId: string): number {
  const set = auctionViewers.get(auctionId);
  if (!set) return 0;
  set.delete(socketId);
  const count = set.size;
  if (count === 0) auctionViewers.delete(auctionId);
  return count;
}

export function removeSocketFromAllAuctionViewers(socketId: string): string[] {
  const affected: string[] = [];
  for (const [auctionId, set] of auctionViewers.entries()) {
    if (set.delete(socketId)) {
      affected.push(auctionId);
      if (set.size === 0) auctionViewers.delete(auctionId);
    }
  }
  return affected;
}

function attachViewerCount(stream: AuctionStream) {
  return {
    ...stream,
    viewerCount: getAuctionViewerCount(stream.id),
  };
}

function invalidateAuctionCache(id?: string) {
  invalidateCache(CACHE_LIST_KEY);
  if (id) invalidateCache(`${CACHE_ITEM_PREFIX}${id}`);
  else invalidateCacheByPrefix(CACHE_ITEM_PREFIX);
}

function emitAuctionUpdated(stream: AuctionStream) {
  const io = getSocketServer();
  if (!io) return;
  const payload = attachViewerCount(stream);
  io.to(`auction:${stream.id}`).emit('auction:update', payload);
  io.to('auctions:lobby').emit('auction:list:update', { reason: 'updated', stream: payload });
}

function emitAuctionDeleted(id: string) {
  const io = getSocketServer();
  if (!io) return;
  io.to(`auction:${id}`).emit('auction:deleted', { id });
  io.to('auctions:lobby').emit('auction:list:update', { reason: 'deleted', id });
}

function adminOnly(req: any, res: any, next: any) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  next();
}

// ── Public viewer endpoints (read-only, fast cached) ──────────────────────────
export const auctionPublicRouter = Router();

// GET /api/auctions
auctionPublicRouter.get('/', async (_req, res) => {
  try {
    const { value } = await getOrSetCached(
      CACHE_LIST_KEY,
      () => listAuctionStreams(),
      { l1TtlSec: 10, l2TtlSec: 60 }
    );
    res.setHeader('Cache-Control', 'public, max-age=10, stale-while-revalidate=30');
    res.json({
      streams: value.map(attachViewerCount),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load auction streams' });
  }
});

// GET /api/auctions/:id
auctionPublicRouter.get('/:id', async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!isValidAuctionId(id)) return res.status(404).json({ error: 'Stream not found' });

  try {
    const { value } = await getOrSetCached(
      `${CACHE_ITEM_PREFIX}${id}`,
      () => getAuctionStreamById(id),
      { l1TtlSec: 10, l2TtlSec: 60, shouldCache: (v) => v !== null }
    );
    if (!value) return res.status(404).json({ error: 'Stream not found' });

    res.setHeader('Cache-Control', 'public, max-age=10, stale-while-revalidate=30');
    res.json({ stream: attachViewerCount(value) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load auction stream' });
  }
});

// GET /api/auctions/:id/chat
auctionPublicRouter.get('/:id/chat', async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!isValidAuctionId(id)) return res.status(404).json({ error: 'Stream not found' });
  try {
    const messages = await listAuctionChatMessages(id);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ messages });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load chat' });
  }
});

// ── Admin-only stream management endpoints ────────────────────────────────────
export const auctionAdminRouter = Router();

// GET /api/admin/auctions (fresh uncached view for admin manager)
auctionAdminRouter.get('/', authMiddleware, adminOnly, async (_req, res) => {
  try {
    const streams = await listAuctionStreams();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ streams: streams.map(attachViewerCount) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load auction streams' });
  }
});

// POST /api/admin/auctions
auctionAdminRouter.post('/', authMiddleware, adminOnly, async (req, res) => {
  try {
    const result = await createAuctionStream(req.body || {});
    if (result.error || !result.stream) {
      return res.status(400).json({ error: result.error || 'Invalid stream data' });
    }
    invalidateAuctionCache(result.stream.id);
    emitAuctionUpdated(result.stream);
    logAdminAction({
      actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
      action: 'auction.stream.create',
      target: `auction:${result.stream.id}`,
      detail: `${result.stream.title} (${result.stream.status})`,
    });
    res.status(201).json({ stream: attachViewerCount(result.stream) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create auction stream' });
  }
});

// PATCH /api/admin/auctions/:id
auctionAdminRouter.patch('/:id', authMiddleware, adminOnly, async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!isValidAuctionId(id)) return res.status(404).json({ error: 'Stream not found' });

  try {
    const result = await updateAuctionStream(id, req.body || {});
    if (result.notFound) return res.status(404).json({ error: 'Stream not found' });
    if (result.error || !result.stream) {
      return res.status(400).json({ error: result.error || 'Invalid stream update' });
    }
    invalidateAuctionCache(result.stream.id);
    emitAuctionUpdated(result.stream);
    logAdminAction({
      actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
      action: 'auction.stream.update',
      target: `auction:${result.stream.id}`,
      detail: `${result.stream.title} (${result.stream.status})`,
    });
    res.json({ stream: attachViewerCount(result.stream) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to update auction stream' });
  }
});

// DELETE /api/admin/auctions/:id
auctionAdminRouter.delete('/:id', authMiddleware, adminOnly, async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!isValidAuctionId(id)) return res.status(404).json({ error: 'Stream not found' });

  try {
    const deleted = await deleteAuctionStream(id);
    if (!deleted) return res.status(404).json({ error: 'Stream not found' });
    auctionViewers.delete(id);
    invalidateAuctionCache(id);
    emitAuctionDeleted(id);
    logAdminAction({
      actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
      action: 'auction.stream.delete',
      target: `auction:${id}`,
      detail: 'Deleted auction stream',
    });
    res.json({ ok: true, id });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to delete auction stream' });
  }
});

// POST /api/admin/auctions/:id/teams
auctionAdminRouter.post('/:id/teams', authMiddleware, adminOnly, async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!isValidAuctionId(id)) return res.status(404).json({ error: 'Stream not found' });

  try {
    const result = await addAuctionTeam(id, req.body || {});
    if (result.notFound) return res.status(404).json({ error: result.error || 'Stream not found' });
    if (result.error || !result.stream) return res.status(400).json({ error: result.error || 'Invalid team' });

    invalidateAuctionCache(id);
    emitAuctionUpdated(result.stream);
    logAdminAction({
      actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
      action: 'auction.team.add',
      target: `auction:${id}`,
      detail: `Added team ${result.team?.name || ''}`,
    });
    res.status(201).json({ stream: attachViewerCount(result.stream), team: result.team });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to add team' });
  }
});

// PATCH /api/admin/auctions/:id/teams/:teamId
auctionAdminRouter.patch('/:id/teams/:teamId', authMiddleware, adminOnly, async (req, res) => {
  const id = String(req.params.id || '').trim();
  const teamId = String(req.params.teamId || '').trim();
  if (!isValidAuctionId(id) || !teamId) return res.status(404).json({ error: 'Not found' });

  try {
    const result = await updateAuctionTeam(id, teamId, req.body || {});
    if (result.notFound) return res.status(404).json({ error: result.error || 'Not found' });
    if (result.error || !result.stream) return res.status(400).json({ error: result.error || 'Invalid team update' });

    invalidateAuctionCache(id);
    emitAuctionUpdated(result.stream);
    logAdminAction({
      actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
      action: 'auction.team.update',
      target: `auction:${id}`,
      detail: `Updated team ${result.team?.name || teamId}`,
    });
    res.json({ stream: attachViewerCount(result.stream), team: result.team });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to update team' });
  }
});

// DELETE /api/admin/auctions/:id/teams/:teamId
auctionAdminRouter.delete('/:id/teams/:teamId', authMiddleware, adminOnly, async (req, res) => {
  const id = String(req.params.id || '').trim();
  const teamId = String(req.params.teamId || '').trim();
  if (!isValidAuctionId(id) || !teamId) return res.status(404).json({ error: 'Not found' });

  try {
    const result = await deleteAuctionTeam(id, teamId);
    if (result.notFound || !result.stream) return res.status(404).json({ error: result.error || 'Not found' });

    invalidateAuctionCache(id);
    emitAuctionUpdated(result.stream);
    logAdminAction({
      actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
      action: 'auction.team.delete',
      target: `auction:${id}`,
      detail: `Deleted team ${teamId}`,
    });
    res.json({ stream: attachViewerCount(result.stream) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to delete team' });
  }
});

// POST /api/admin/auctions/:id/teams/:teamId/players
auctionAdminRouter.post('/:id/teams/:teamId/players', authMiddleware, adminOnly, async (req, res) => {
  const id = String(req.params.id || '').trim();
  const teamId = String(req.params.teamId || '').trim();
  if (!isValidAuctionId(id) || !teamId) return res.status(404).json({ error: 'Not found' });

  try {
    const result = await addAuctionTeamPlayer(id, teamId, req.body?.name);
    if (result.notFound) return res.status(404).json({ error: result.error || 'Not found' });
    if (result.error || !result.stream) return res.status(400).json({ error: result.error || 'Invalid player' });

    invalidateAuctionCache(id);
    emitAuctionUpdated(result.stream);
    logAdminAction({
      actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
      action: 'auction.team.player.add',
      target: `auction:${id}`,
      detail: `Added player ${result.player?.name || ''}`,
    });
    res.status(201).json({ stream: attachViewerCount(result.stream), player: result.player });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to add player' });
  }
});

// DELETE /api/admin/auctions/:id/teams/:teamId/players/:playerId
auctionAdminRouter.delete('/:id/teams/:teamId/players/:playerId', authMiddleware, adminOnly, async (req, res) => {
  const id = String(req.params.id || '').trim();
  const teamId = String(req.params.teamId || '').trim();
  const playerId = String(req.params.playerId || '').trim();
  if (!isValidAuctionId(id) || !teamId || !playerId) return res.status(404).json({ error: 'Not found' });

  try {
    const result = await removeAuctionTeamPlayer(id, teamId, playerId);
    if (result.notFound || !result.stream) return res.status(404).json({ error: result.error || 'Not found' });

    invalidateAuctionCache(id);
    emitAuctionUpdated(result.stream);
    logAdminAction({
      actor: String((req as any).user?.email || (req as any).user?.id || 'admin'),
      action: 'auction.team.player.delete',
      target: `auction:${id}`,
      detail: `Removed player ${playerId}`,
    });
    res.json({ stream: attachViewerCount(result.stream) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to remove player' });
  }
});
