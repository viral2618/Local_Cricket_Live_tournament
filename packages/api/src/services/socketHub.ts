import type { Server } from 'socket.io';

let io: Server | null = null;
export const DEV_CONSOLE_ROOM = 'dev:console';
export const REELS_FEED_ROOM = 'reels:feed';

export function setSocketServer(server: Server) {
  io = server;
}

export function getSocketServer(): Server | null {
  return io;
}

export function emitToMatch(matchId: string, event: string, ...args: any[]) {
  if (!io || !matchId) return;
  io.to(`match:${matchId}`).emit(event, ...args);
}

export function emitToReels(event: string, ...args: any[]) {
  if (!io) return;
  io.to(REELS_FEED_ROOM).emit(event, ...args);
}

export function emitToAdmin(adminId: string, event: string, ...args: any[]) {
  if (!io || !adminId) return;
  io.to(`admin:${adminId}`).emit(event, ...args);
}

export function emitToDev(event: string, payload: any) {
  if (!io) return;
  io.to(DEV_CONSOLE_ROOM).emit(event, payload);
}

export function getDevRoomSize(): number {
  if (!io) return 0;
  return io.sockets.adapter.rooms.get(DEV_CONSOLE_ROOM)?.size ?? 0;
}

export function kickDevRoom(reason: string, exceptSocketId?: string) {
  if (!io) return;
  const room = io.sockets.adapter.rooms.get(DEV_CONSOLE_ROOM);
  if (!room) return;
  for (const sid of Array.from(room)) {
    if (exceptSocketId && sid === exceptSocketId) continue;
    const sock = io.sockets.sockets.get(sid);
    if (!sock) continue;
    sock.emit('dev:revoked', { reason });
    sock.leave(DEV_CONSOLE_ROOM);
  }
}

export type StreamChangeReason = 'created' | 'updated' | 'deleted' | 'health' | 'ended';

const streamUrlInvalidators = new Set<(matchId: string) => void>();

export function onStreamCacheInvalidate(fn: (matchId: string) => void) {
  streamUrlInvalidators.add(fn);
}

export function emitStreamsChanged(matchId: string, reason: StreamChangeReason = 'updated') {
  streamUrlInvalidators.forEach((fn) => fn(matchId));
  emitToMatch(matchId, 'streams:update', { matchId, reason });
}
