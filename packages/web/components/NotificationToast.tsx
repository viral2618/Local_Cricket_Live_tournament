'use client';

/* Lightweight, non-intrusive native-style foreground alert toast.
   Replaces the previous blocking Dynamic Island overlay:
   - Compact corner alert (~68px tall, pointer-events-none wrapper) that never
     blocks live video, scoring controls, or chat.
   - Displays all 8 cricket event types with their distinct icon PNG + accent color.
   - Strictly deduplicated by eventId / notificationId / tag so each event appears once. */
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { onForegroundMessage, registerDevicePush } from '../lib/firebase-messaging';
import { useAuthStore } from '../store/authStore';
import { Icon } from './Icon';

export type NotificationEventType =
  | 'match_started'
  | 'match_ended'
  | 'wicket'
  | 'six'
  | 'four'
  | 'upcoming_reminder'
  | 'special_moment'
  | 'custom';

interface AlertItem {
  id: number;
  eventId: string;
  type: NotificationEventType;
  title: string;
  body: string;
  url: string;
}

const META: Record<NotificationEventType, { label: string; iconPath: string; accent: string }> = {
  wicket:            { label: 'Wicket',          iconPath: '/notifications/wicket-icon.png',            accent: '#E8452C' },
  six:               { label: 'Six',             iconPath: '/notifications/six-icon.png',               accent: '#2EA96D' },
  four:              { label: 'Four',            iconPath: '/notifications/four-icon.png',              accent: '#E5B225' },
  match_started:     { label: 'Match Live',      iconPath: '/notifications/match_started-icon.png',     accent: '#2EA96D' },
  match_ended:       { label: 'Result',          iconPath: '/notifications/match_ended-icon.png',       accent: '#E5B225' },
  upcoming_reminder: { label: 'Starting Soon',   iconPath: '/notifications/upcoming_reminder-icon.png', accent: '#E5B225' },
  special_moment:    { label: 'Special Moment',  iconPath: '/notifications/special_moment-icon.png',    accent: '#8B6CD1' },
  custom:            { label: 'Gullycast',       iconPath: '/notifications/custom-icon.png',            accent: '#E5B225' },
};

const AUTO_DISMISS_MS = 4500;
const DEDUPE_TTL_MS = 60_000;
const QUEUE_MAX = 8;

function resolveEventType(raw?: string): NotificationEventType {
  if (raw && raw in META) return raw as NotificationEventType;
  return 'match_started';
}

function safeTargetUrl(raw?: string): string {
  if (typeof raw !== 'string') return '/alerts';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/alerts';
  return trimmed;
}

function demoAlerts(): Omit<AlertItem, 'id'>[] {
  const ts = Date.now();
  return [
    { eventId: `demo-rem-${ts}`, type: 'upcoming_reminder', title: 'Wide Warriors vs Rising Stars', body: 'Starts in 10 min — MBA Road Turf.', url: '/alerts' },
    { eventId: `demo-live-${ts}`, type: 'match_started', title: 'Wide Warriors vs Rising Stars', body: 'Toss done. Match is live now.', url: '/alerts' },
    { eventId: `demo-4-${ts}`, type: 'four', title: 'Four! Harry finds the gap', body: 'Wide Warriors — 41/0 after 4.2 ov.', url: '/alerts' },
    { eventId: `demo-6-${ts}`, type: 'six', title: 'Six! Harry into the crowd', body: 'Wide Warriors — 47/0 after 4.3 ov.', url: '/alerts' },
    { eventId: `demo-w-${ts}`, type: 'wicket', title: 'Wicket! Rahul is out', body: 'Wide Warriors — 133/6 after 16.2 ov.', url: '/alerts' },
    { eventId: `demo-m-${ts}`, type: 'special_moment', title: 'Hat-trick!', body: '3 wickets in 3 balls at Andheri Turf!', url: '/alerts' },
    { eventId: `demo-end-${ts}`, type: 'match_ended', title: 'Final Result: Galli Cup', body: 'Mahakal won by 4 runs.', url: '/alerts' },
    { eventId: `demo-c-${ts}`, type: 'custom', title: 'Floodlight Final Tonight', body: 'Gates open at 8:00 PM — watch live.', url: '/alerts' },
  ];
}

export default function NotificationToast() {
  const router = useRouter();
  const { token, user } = useAuthStore();
  const [active, setActive] = useState<AlertItem | null>(null);
  const [queue, setQueue] = useState<AlertItem[]>([]);
  const seqRef = useRef(0);
  const seenRef = useRef<Map<string, number>>(new Map());
  const syncedUserRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    const key = user?.id || 'anon';
    if (syncedUserRef.current === key) return;
    syncedUserRef.current = key;
    registerDevicePush(token || undefined).catch(() => {});
  }, [token, user?.id]);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let activeMount = true;

    const enqueue = (item: Omit<AlertItem, 'id'>) => {
      const now = Date.now();
      const prev = seenRef.current.get(item.eventId);
      if (prev && now - prev < DEDUPE_TTL_MS) return;
      seenRef.current.set(item.eventId, now);
      if (seenRef.current.size > 120) {
        const oldest = seenRef.current.keys().next().value;
        if (oldest) seenRef.current.delete(oldest);
      }
      setQueue((q) => [...q, { ...item, id: ++seqRef.current }].slice(-QUEUE_MAX));
    };

    onForegroundMessage((payload) => {
      if (!activeMount) return;
      const data = (payload?.data || {}) as Record<string, string>;
      const type = resolveEventType(data.type);
      const title = payload?.notification?.title || data.title || 'Gullycast';
      const body = payload?.notification?.body || data.body || '';
      const eventId = String(
        data.eventId || data.notificationId || data.tag || `${type}:${title}:${body}`
      ).slice(0, 140);
      enqueue({
        eventId,
        type,
        title,
        body,
        url: safeTargetUrl(data.url),
      });
    }).then((fn) => {
      if (!activeMount) fn();
      else cleanup = fn;
    });

    const onPreviewSingle = (ev: Event) => {
      const detail = (ev as CustomEvent<Partial<AlertItem>>).detail;
      if (!detail || !detail.type) return;
      const item: AlertItem = {
        id: ++seqRef.current,
        eventId: `preview-${Date.now()}-${seqRef.current}`,
        type: resolveEventType(detail.type),
        title: detail.title || 'Gullycast',
        body: detail.body || '',
        url: safeTargetUrl(detail.url),
      };
      setQueue([]);
      setActive(item);
    };

    const onPreviewAll = () => {
      setActive(null);
      setQueue(demoAlerts().map((a) => ({ ...a, id: ++seqRef.current })));
    };

    const onPreviewClear = () => {
      setQueue([]);
      setActive(null);
    };

    window.addEventListener('gc:preview-notice', onPreviewSingle);
    window.addEventListener('gc:preview-notice-all', onPreviewAll);
    window.addEventListener('gc:preview-notice-clear', onPreviewClear);

    return () => {
      activeMount = false;
      cleanup?.();
      window.removeEventListener('gc:preview-notice', onPreviewSingle);
      window.removeEventListener('gc:preview-notice-all', onPreviewAll);
      window.removeEventListener('gc:preview-notice-clear', onPreviewClear);
    };
  }, []);

  useEffect(() => {
    if (active || queue.length === 0) return;
    setActive(queue[0]);
    setQueue((q) => q.slice(1));
  }, [active, queue]);

  useEffect(() => {
    if (!active) return;
    const t = window.setTimeout(() => setActive(null), AUTO_DISMISS_MS);
    return () => window.clearTimeout(t);
  }, [active]);

  if (!active) return null;
  const meta = META[active.type] ?? META.match_started;

  return (
    <div
      className="fixed top-3 left-3 right-3 sm:left-auto sm:right-4 sm:w-[340px] z-[60] pointer-events-none"
      role="status"
      aria-live="polite"
    >
      <div
        onClick={() => {
          const dest = active.url;
          setActive(null);
          if (dest) router.push(dest);
        }}
        className="pointer-events-auto flex items-center gap-3 rounded-xl bg-[#101624]/95 backdrop-blur-md text-white shadow-lg border border-white/10 px-3 py-2.5 cursor-pointer transition-transform active:scale-[0.98]"
        style={{ borderLeft: `3px solid ${meta.accent}` }}
      >
        <img
          src={meta.iconPath}
          alt={meta.label}
          width={36}
          height={36}
          className="w-9 h-9 rounded-lg object-cover shrink-0 bg-white/5"
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span
              className="text-[10px] font-bold uppercase tracking-[.08em]"
              style={{ color: meta.accent }}
            >
              {meta.label}
            </span>
            <span className="text-[10px] text-white/45">&bull; now</span>
          </div>
          <p className="text-[13px] font-semibold text-white leading-snug truncate">
            {active.title}
          </p>
          {active.body && (
            <p className="text-[11.5px] text-white/70 leading-snug line-clamp-1">
              {active.body}
            </p>
          )}
        </div>
        <button
          type="button"
          aria-label="Dismiss notification"
          onClick={(e) => {
            e.stopPropagation();
            setActive(null);
          }}
          className="shrink-0 w-7 h-7 rounded-full grid place-items-center text-white/55 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <Icon name="x" size={14} strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
}
