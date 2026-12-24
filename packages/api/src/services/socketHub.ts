import type { Server } from 'socket.io';

let io: Server | null = null;

export function setSocketServer(server: Server) {
  io = server;
}

export function emitToMatch(matchId: string, event: string, ...args: any[]) {
  if (!io || !matchId) return;
  io.to(`match:${matchId}`).emit(event, ...args);
}

export function emitToAdmin(adminId: string, event: string, ...args: any[]) {
  if (!io || !adminId) return;
  io.to(`admin:${adminId}`).emit(event, ...args);
}

export type StreamChangeReason = 'created' | 'updated' | 'deleted' | 'health';

const streamUrlInvalidators = new Set<(matchId: string) => void>();

export function onStreamCacheInvalidate(fn: (matchId: string) => void) {
  streamUrlInvalidators.add(fn);
}

export function emitStreamsChanged(matchId: string, reason: StreamChangeReason = 'updated') {
  streamUrlInvalidators.forEach((fn) => fn(matchId));
  emitToMatch(matchId, 'streams:update', { matchId, reason });
}
