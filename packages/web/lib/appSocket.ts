'use client';
import { io, Socket } from 'socket.io-client';
import { useAuthStore } from '@/store/authStore';

/**
 * Socket wrapper that survives browser events which silently kill WebSockets:
 * - Back-Forward Cache restore (bfcache tears down live WS connections)
 * - Tab going to sleep / OS freezing (mobile Safari/Chrome)
 * - Network switches (WiFi -> hotspot)
 *
 * socket.io retries on its own while `active`, but after bfcache restores the
 * manager can end up disconnected with active=false and never recover — this
 * forces a reconnect on every such resume event.
 *
 * Also injects the auth JWT into every handshake so the server can recognise
 * admins — admin-only socket events (score:update, score:reset, etc.) are
 * rejected without it. Viewers without a token still connect fine.
 */
export function appSocket(apiUrl: string, opts?: Parameters<typeof io>[1]): Socket {
  const token = useAuthStore.getState().token || undefined;
  const safeUrl = /your-api\.up\.railway\.app|yourdomain\.com/i.test(apiUrl || '') ? '' : apiUrl;
  const socket = io(safeUrl || undefined, {
    transports: ['websocket', 'polling'],
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    auth: { token },
    ...opts,
  });

  const resume = () => {
    if (socket.disconnected && !socket.active) {
      socket.connect();
    }
  };

  if (typeof window !== 'undefined') {
    // bfcache restore fires pageshow with persisted=true
    window.addEventListener('pageshow', (e) => { if (e.persisted) resume(); });
    // tab visible again after being frozen/backgrounded
    document.addEventListener('visibilitychange', () => { if (!document.hidden) resume(); });
    // network came back
    window.addEventListener('online', resume);
  }

  return socket;
}
