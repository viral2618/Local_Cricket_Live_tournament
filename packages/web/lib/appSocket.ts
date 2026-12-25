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
  const socket = io(apiUrl, {
    transports: ['websocket'],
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
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) resume(); };
    const onVisibilityChange = () => { if (!document.hidden) resume(); };
    const onOnline = () => resume();

    // bfcache restore fires pageshow with persisted=true
    window.addEventListener('pageshow', onPageShow);
    // tab visible again after being frozen/backgrounded
    document.addEventListener('visibilitychange', onVisibilityChange);
    // network came back
    window.addEventListener('online', onOnline);

    let cleaned = false;
    const origDisconnect = socket.disconnect.bind(socket);
    socket.disconnect = () => {
      if (!cleaned) {
        cleaned = true;
        window.removeEventListener('pageshow', onPageShow);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener('online', onOnline);
      }
      return origDisconnect();
    };
  }

  return socket;
}
