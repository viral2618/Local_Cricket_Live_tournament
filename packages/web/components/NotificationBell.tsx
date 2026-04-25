'use client';
import { useState, useEffect } from 'react';
import { requestNotificationPermission } from '../lib/firebase-messaging';
import { useAuthStore } from '../store/authStore';

interface Props {
  matchId?: string;
}

export default function NotificationBell({ matchId }: Props) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'granted' | 'denied' | 'unsupported'>('idle');
  const { token: authToken } = useAuthStore();

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setStatus('unsupported');
      return;
    }
    if (Notification.permission === 'granted') {
      setStatus('granted');
      requestNotificationPermission(matchId, authToken || undefined);
    } else if (Notification.permission === 'denied') {
      setStatus('denied');
    }
  }, [matchId, authToken]);

  async function handleClick() {
    if (status === 'loading' || status === 'unsupported') return;
    if (status === 'denied') {
      const isChrome = /Chrome/.test(navigator.userAgent) && /Google Inc/.test(navigator.vendor);
      if (isChrome) {
        window.open('chrome://settings/content/notifications', '_blank');
      } else {
        alert('Notifications blocked hai. Browser settings mein jaake manually allow karo.');
      }
      return;
    }
    setStatus('loading');
    const token = await requestNotificationPermission(matchId, authToken || undefined);
    setStatus(token ? 'granted' : 'denied');
  }

  if (status === 'unsupported') return null;

  return (
    <button
      onClick={handleClick}
      disabled={status === 'loading'}
      title={
        status === 'granted' ? 'Notifications enabled' :
        status === 'denied'  ? 'Notifications blocked — click to see how to enable' :
        status === 'loading' ? 'Enabling...' :
        'Enable notifications'
      }
      className="relative p-2 rounded-full hover:bg-white/10 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
    >
      {/* Loading spinner */}
      {status === 'loading' && (
        <svg className="w-5 h-5 text-green-400 animate-spin" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
        </svg>
      )}

      {/* Granted — green bell */}
      {status === 'granted' && (
        <svg className="w-5 h-5 text-green-400" fill="currentColor" viewBox="0 0 24 24">
          <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6V11c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/>
        </svg>
      )}

      {/* Denied — red bell with slash */}
      {status === 'denied' && (
        <span className="relative flex items-center justify-center w-5 h-5">
          <svg className="w-5 h-5 text-red-400" fill="currentColor" viewBox="0 0 24 24">
            <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6V11c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/>
          </svg>
          {/* Slash line */}
          <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span className="block w-[18px] h-[2px] bg-red-400 rotate-45 rounded-full" />
          </span>
        </span>
      )}

      {/* Idle — grey bell with pulse dot */}
      {status === 'idle' && (
        <>
          <svg className="w-5 h-5 text-gray-400" fill="currentColor" viewBox="0 0 24 24">
            <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6V11c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/>
          </svg>
          <span className="absolute top-1 right-1 w-2 h-2 bg-green-400 rounded-full animate-pulse" />
        </>
      )}
    </button>
  );
}
