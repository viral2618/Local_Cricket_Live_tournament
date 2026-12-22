'use client';

import { useEffect, useRef } from 'react';
import { useAuthStore } from '@/store/authStore';
import { registerDevicePush } from '@/lib/firebase-messaging';

/**
 * Automatically subscribes signed-in users for Gullycast push notifications.
 * - If permission is already granted: silently keeps FCM token fresh & bound to user.
 * - If permission is default: attempts immediate opt-in after login (including full-page OAuth redirects),
 *   and if the browser requires a user gesture, falls back to a single passive pointerdown prompt.
 */
export default function AutoPushPrompt() {
  const { token, user, _hasHydrated } = useAuthStore();
  const attemptedForUserRef = useRef<string | null>(null);

  useEffect(() => {
    if (!_hasHydrated || !token || !user?.id) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (attemptedForUserRef.current === user.id) return;
    attemptedForUserRef.current = user.id;

    const perm = Notification.permission;
    if (perm === 'denied') return;

    if (perm === 'granted') {
      void registerDevicePush(token).catch(() => {});
      return;
    }

    // Avoid repeatedly re-prompting inside the same browser tab session
    const sessionKey = `gc_auto_push_${user.id}`;
    try {
      if (sessionStorage.getItem(sessionKey) === '1') return;
    } catch {}

    let cleanupGesture: (() => void) | null = null;
    const triggerSubscribe = () => {
      try {
        sessionStorage.setItem(sessionKey, '1');
      } catch {}
      void registerDevicePush(token).catch(() => {});
      if (cleanupGesture) {
        cleanupGesture();
        cleanupGesture = null;
      }
    };

    // Wait briefly so redirect navigation settles, then attempt direct prompt
    const timer = window.setTimeout(() => {
      if (Notification.permission === 'granted') {
        void registerDevicePush(token).catch(() => {});
        return;
      }
      if (Notification.permission !== 'default') return;
      try {
        const res = Notification.requestPermission();
        if (res && typeof res.then === 'function') {
          res
            .then((result) => {
              if (result === 'granted') {
                try {
                  sessionStorage.setItem(sessionKey, '1');
                } catch {}
                void registerDevicePush(token).catch(() => {});
              } else if (result === 'default') {
                const onFirstTap = () => triggerSubscribe();
                document.addEventListener('pointerdown', onFirstTap, { once: true, passive: true });
                cleanupGesture = () => document.removeEventListener('pointerdown', onFirstTap);
              }
            })
            .catch(() => {
              const onFirstTap = () => triggerSubscribe();
              document.addEventListener('pointerdown', onFirstTap, { once: true, passive: true });
              cleanupGesture = () => document.removeEventListener('pointerdown', onFirstTap);
            });
        }
      } catch {
        const onFirstTap = () => triggerSubscribe();
        document.addEventListener('pointerdown', onFirstTap, { once: true, passive: true });
        cleanupGesture = () => document.removeEventListener('pointerdown', onFirstTap);
      }
    }, 1200);

    return () => {
      window.clearTimeout(timer);
      if (cleanupGesture) cleanupGesture();
    };
  }, [_hasHydrated, token, user?.id]);

  return null;
}
