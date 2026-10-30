'use client';
import { useEffect, useState } from 'react';
import { onForegroundMessage } from '../lib/firebase-messaging';

type EventType = 'match_started' | 'match_ended' | 'wicket' | 'six' | 'four' | 'upcoming_reminder';

interface ToastData {
  id: number;
  type: EventType;
  title: string;
  body: string;
  url: string;
}

const TEMPLATES: Record<EventType, { bg: string; border: string; icon: string; accent: string }> = {
  six: {
  bg: 'bg-[var(--gc-raised)]',
  border: 'border-[var(--gc-ochre)]/50',
  icon: '💥',
  accent: 'text-[var(--gc-ochre-ink)]',
  },
  four: {
  bg: 'bg-[var(--gc-raised)]',
  border: 'border-[var(--gc-slate)]/50',
  icon: '🔥',
  accent: 'text-[var(--gc-slate-ink)]',
  },
  wicket: {
  bg: 'bg-[var(--gc-raised)]',
  border: 'border-[var(--gc-live)]/50',
  icon: '🎯',
  accent: 'text-[var(--gc-live-ink)]',
  },
  match_started: {
  bg: 'bg-[var(--gc-raised)]',
  border: 'border-[var(--gc-green)]/50',
  icon: '🏏',
  accent: 'text-[var(--gc-green-ink)]',
  },
  match_ended: {
  bg: 'bg-[var(--gc-raised)]',
  border: 'border-[var(--gc-plum)]/50',
  icon: '🏆',
  accent: 'text-[var(--gc-plum-ink)]',
  },
  upcoming_reminder: {
  bg: 'bg-[var(--gc-raised)]',
  border: 'border-[var(--gc-ochre)]/50',
  icon: '⏰',
  accent: 'text-[var(--gc-ochre-ink)]',
  },
};

let toastId = 0;

export default function NotificationToast() {
  const [toasts, setToasts] = useState<ToastData[]>([]);

  useEffect(() => {
  const unsub = onForegroundMessage((payload) => {
  const data = payload.data || {};
  const type = (data.type as EventType) || 'match_started';
  const toast: ToastData = {
  id: ++toastId,
  type,
  title: payload.notification?.title || 'GullyCast',
  body: payload.notification?.body || '',
  url: data.url || '/',
  };
  setToasts((prev) => [...prev, toast]);
  setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== toast.id)), 5000);
  });
  return unsub;
  }, []);

  if (toasts.length === 0) return null;

  return (
  <div className="fixed top-4 right-4 z-[9999] flex flex-col gap-2 pointer-events-none">
  {toasts.map((toast) => {
  const tpl = TEMPLATES[toast.type] ?? TEMPLATES.match_started;
  return (
  <a
  key={toast.id}
  href={toast.url}
  className={`pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-2xl border shadow-2xl  max-w-sm w-full animate-float-up ${tpl.bg} ${tpl.border}`}
  >
  {/* Icon */}
  <span className="text-2xl leading-none mt-0.5 shrink-0">{tpl.icon}</span>

  {/* Text */}
  <div className="flex-1 min-w-0">
   <p className={`text-sm font-bold truncate ${tpl.accent}`}>{toast.title}</p>
   {toast.body && (
   <p className="text-xs text-[var(--gc-text-2)] mt-0.5 line-clamp-2">{toast.body}</p>
   )}
   </div>

   {/* Gullycast badge */}
   <span className="text-[10px] text-[var(--gc-text-3)] shrink-0 self-start mt-0.5">GullyCast</span>
  </a>
  );
  })}
  </div>
  );
}
