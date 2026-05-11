'use client';
import { useState, useEffect, useRef } from 'react';
import { requestNotificationPermission, onForegroundMessage } from '../lib/firebase-messaging';
import { useAuthStore } from '../store/authStore';

interface Props { matchId?: string; }


interface NotifItem {
  id: string;
  type: string;
  title: string;
  body: string;
  url: string;
  ts: number;
  read: boolean;
}

const TYPE_META: Record<string, { icon: string; color: string }> = {
  six:               { icon: '💥', color: 'text-yellow-400' },
  four:              { icon: '🔥', color: 'text-blue-400' },
  wicket:            { icon: '🎯', color: 'text-red-400' },
  match_started:     { icon: '🏏', color: 'text-green-400' },
  match_ended:       { icon: '🏆', color: 'text-purple-400' },
  upcoming_reminder: { icon: '⏰', color: 'text-sky-400' },
};

const STORAGE_KEY = 'gc_notifications';
const MAX = 50;

function load(): NotifItem[] {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch { return []; }
}
function save(items: NotifItem[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX)));
}

function timeAgo(ts: number) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export default function NotificationBell({ matchId }: Props) {
  const { token: authToken } = useAuthStore();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotifItem[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);

  // Load from storage on mount
  useEffect(() => { setItems(load()); }, []);

  // Request permission silently + register token
  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    // Always attempt — requestNotificationPermission handles permission state internally
    // This ensures returning users with 'granted' permission get re-registered on every mount
    requestNotificationPermission(matchId, authToken || undefined);
  }, [matchId, authToken]);

  // Listen for foreground FCM messages
  useEffect(() => {
    const unsub = onForegroundMessage((payload) => {
      const data = payload.data || {};
      const newItem: NotifItem = {
        id: `${Date.now()}-${Math.random()}`,
        type: data.type || 'match_started',
        title: payload.notification?.title || 'GullyCast',
        body: payload.notification?.body || '',
        url: data.url || '/',
        ts: Date.now(),
        read: false,
      };
      setItems((prev) => {
        const updated = [newItem, ...prev].slice(0, MAX);
        save(updated);
        return updated;
      });
    });
    return unsub;
  }, []);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    function handler(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const unread = items.filter((n) => !n.read).length;

  function markRead(id: string) {
    setItems((prev) => {
      const updated = prev.map((n) => n.id === id ? { ...n, read: true } : n);
      save(updated);
      return updated;
    });
  }

  function markAllRead() {
    setItems((prev) => {
      const updated = prev.map((n) => ({ ...n, read: true }));
      save(updated);
      return updated;
    });
  }

  function clearAll() {
    save([]);
    setItems([]);
  }

  async function handleBellClick() {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission !== 'granted') {
      await requestNotificationPermission(matchId, authToken || undefined);
    }
    setOpen((v) => !v);
  }

  return (
    <div className="relative" ref={panelRef}>
      {/* Bell button */}
      <button
        onClick={handleBellClick}
        className="relative p-2 rounded-full hover:bg-white/10 transition-colors"
        title="Notifications"
      >
        <svg className="w-5 h-5 text-gray-400" fill="currentColor" viewBox="0 0 24 24">
          <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6V11c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/>
        </svg>
        {unread > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-0.5 bg-red-500 rounded-full text-[9px] font-black text-white flex items-center justify-center leading-none">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {/* Dropdown panel */}
      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 rounded-2xl border border-white/[0.08] bg-[#0e0f1a] shadow-2xl z-50 flex flex-col overflow-hidden"
          style={{ maxHeight: '420px' }}>

          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
            <span className="text-white text-sm font-bold">Notifications</span>
            <div className="flex items-center gap-2">
              {unread > 0 && (
                <button onClick={markAllRead} className="text-[11px] text-green-400 hover:text-green-300 transition-colors">
                  Mark all read
                </button>
              )}
              {items.length > 0 && (
                <button onClick={clearAll} className="text-[11px] text-zinc-600 hover:text-zinc-400 transition-colors">
                  Clear all
                </button>
              )}
            </div>
          </div>

          {/* List */}
          <div className="overflow-y-auto flex-1" style={{ scrollbarWidth: 'none' }}>
            {items.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 gap-2">
                <svg className="w-8 h-8 text-zinc-700" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6V11c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/>
                </svg>
                <p className="text-zinc-600 text-xs">No notifications yet</p>
              </div>
            ) : (
              items.map((n) => {
                const meta = TYPE_META[n.type] ?? TYPE_META.match_started;
                return (
                  <div
                    key={n.id}
                    className={`flex items-start gap-3 px-4 py-3 border-b border-white/[0.04] transition-colors ${n.read ? 'opacity-50' : 'bg-white/[0.02]'}`}
                  >
                    <span className="text-xl leading-none mt-0.5 shrink-0">{meta.icon}</span>
                    <a href={n.url} className="flex-1 min-w-0" onClick={() => { markRead(n.id); setOpen(false); }}>
                      <p className={`text-xs font-semibold truncate ${meta.color}`}>{n.title}</p>
                      {n.body && <p className="text-[11px] text-zinc-400 mt-0.5 line-clamp-2">{n.body}</p>}
                      <p className="text-[10px] text-zinc-700 mt-1">{timeAgo(n.ts)}</p>
                    </a>
                    {!n.read && (
                      <button
                        onClick={() => markRead(n.id)}
                        className="shrink-0 mt-1 w-2 h-2 rounded-full bg-green-500 hover:bg-green-300 transition-colors"
                        title="Mark as read"
                      />
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
