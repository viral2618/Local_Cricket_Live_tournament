'use client';

import { useEffect, useRef } from 'react';
import { useAuthStore } from '@/store/authStore';
import { registerDevicePush } from '@/lib/firebase-messaging';

/**
 * Silently keeps FCM push tokens fresh & bound for signed-in users who have
 * already granted browser notification permission.
 * New permission requests are triggered only from explicit user actions
 * (such as the contextual match-screen alerts prompt), never on login load.
 */
export default function AutoPushPrompt() {
  const { token, user, _hasHydrated } = useAuthStore();
  const attemptedForUserRef = useRef<string | null>(null);

  useEffect(() => {
    if (!_hasHydrated || !token || !user?.id) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (attemptedForUserRef.current === user.id) return;
    attemptedForUserRef.current = user.id;

    if (Notification.permission === 'granted') {
      void registerDevicePush(token).catch(() => {});
    }
  }, [_hasHydrated, token, user?.id]);

  return null;
}
