import { io, Socket } from 'socket.io-client';

const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';

// ── Global singleton socket (for chat, score overlay etc.) ──────────
let _socket: Socket | null = null;

export function getSocket(): Socket {
  if (!_socket) {
    _socket = io(API_URL, {
      transports: ['websocket'],
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });
  }
  return _socket;
}

export function connectSocket() {
  const s = getSocket();
  if (!s.connected) s.connect();
}

export function disconnectSocket() {
  _socket?.disconnect();
  _socket = null;
}

// ── Per-matchId sockets — isolated, no bleed between matches ────────
const matchSockets = new Map<string, { socket: Socket; refs: number }>();

export function getMatchSocket(matchId: string): Socket {
  if (!matchSockets.has(matchId)) {
    const socket = io(API_URL, {
      transports: ['websocket'],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });
    socket.on('connect', () => socket.emit('join:match', matchId));
    socket.emit('join:match', matchId);
    matchSockets.set(matchId, { socket, refs: 0 });
  }
  const entry = matchSockets.get(matchId)!;
  entry.refs++;
  return entry.socket;
}

export function releaseMatchSocket(matchId: string) {
  const entry = matchSockets.get(matchId);
  if (!entry) return;
  entry.refs = Math.max(0, entry.refs - 1);
  if (entry.refs === 0) {
    setTimeout(() => {
      const e = matchSockets.get(matchId);
      if (e && e.refs === 0) {
        e.socket.disconnect();
        matchSockets.delete(matchId);
      }
    }, 300);
  }
}
