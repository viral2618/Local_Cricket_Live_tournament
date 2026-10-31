import type { Server } from 'socket.io';

let io: Server | null = null;

export function setSocketServer(server: Server) {
  io = server;
}

export function emitToMatch(matchId: string, event: string, ...args: any[]) {
  if (!io || !matchId) return;
  io.to(`match:${matchId}`).emit(event, ...args);
}

export type StreamChangeReason = 'created' | 'updated' | 'deleted' | 'health';

export function emitStreamsChanged(matchId: string, reason: StreamChangeReason = 'updated') {
  emitToMatch(matchId, 'streams:update', { matchId, reason });
}
