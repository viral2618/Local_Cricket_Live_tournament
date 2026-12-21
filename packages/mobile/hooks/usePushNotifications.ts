import { useEffect, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { router } from 'expo-router';
import { api } from '../lib/api';

// Bounded deduplication caches prevent duplicate alerts/navigations across
// retries, re-mounts, foreground handlers, and cold-start launches.
const DEDUPE_TTL_MS = 60_000;
const seenNotificationIds = new Map<string, number>();
const handledResponseIds = new Set<string>();
const subscribedKeys = new Set<string>();

function isDuplicateEvent(map: Map<string, number>, key: string): boolean {
  if (!key) return false;
  const now = Date.now();
  const prev = map.get(key);
  if (prev && now - prev < DEDUPE_TTL_MS) return true;
  map.set(key, now);
  if (map.size > 120) {
    const oldest = map.keys().next().value;
    if (oldest) map.delete(oldest);
  }
  return false;
}

function eventKeyFromNotification(notification: Notifications.Notification): string {
  const data = (notification.request.content.data || {}) as Record<string, unknown>;
  const explicit = data.eventId || data.notificationId || data.tag;
  if (typeof explicit === 'string' && explicit.trim()) return explicit.trim();
  return notification.request.identifier || '';
}

function navigateFromResponse(response: Notifications.NotificationResponse | null) {
  if (!response) return;
  const respId = response.notification.request.identifier;
  if (respId && handledResponseIds.has(respId)) return;
  if (respId) handledResponseIds.add(respId);

  const data = (response.notification.request.content.data || {}) as Record<string, unknown>;
  const matchId = typeof data.matchId === 'string' ? data.matchId.trim() : '';
  if (matchId && /^[a-zA-Z0-9_-]{1,64}$/.test(matchId)) {
    router.push(`/match/${matchId}` as never);
  }
}

// Foreground behavior: show ONE lightweight native OS alert banner (no custom overlay),
// suppressing duplicates before the OS displays them.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const key = eventKeyFromNotification(notification);
    if (isDuplicateEvent(seenNotificationIds, key)) {
      return {
        shouldShowAlert: false,
        shouldShowBanner: false,
        shouldShowList: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
      };
    }
    return {
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    };
  },
});

const ANDROID_CHANNELS = [
  { id: 'cricket-wicket', name: 'Wickets', importance: Notifications.AndroidImportance.MAX, lightColor: '#E8452C', vibrationPattern: [0, 260, 90, 260, 90, 260] },
  { id: 'cricket-six', name: 'Sixes', importance: Notifications.AndroidImportance.HIGH, lightColor: '#2EA96D', vibrationPattern: [0, 120, 60, 120, 60, 240] },
  { id: 'cricket-four', name: 'Fours', importance: Notifications.AndroidImportance.HIGH, lightColor: '#E5B225', vibrationPattern: [0, 120, 60, 180] },
  { id: 'cricket-match', name: 'Match Updates', importance: Notifications.AndroidImportance.HIGH, lightColor: '#2EA96D', vibrationPattern: [0, 180, 90, 180] },
  { id: 'cricket-moment', name: 'Special Moments', importance: Notifications.AndroidImportance.HIGH, lightColor: '#8B6CD1', vibrationPattern: [0, 160, 70, 160] },
  { id: 'cricket-custom', name: 'Announcements', importance: Notifications.AndroidImportance.DEFAULT, lightColor: '#E5B225', vibrationPattern: [0, 120, 60, 120] },
];

async function ensureAndroidChannels() {
  if (Platform.OS !== 'android') return;
  for (const ch of ANDROID_CHANNELS) {
    await Notifications.setNotificationChannelAsync(ch.id, {
      name: ch.name,
      importance: ch.importance,
      vibrationPattern: ch.vibrationPattern,
      lightColor: ch.lightColor,
      sound: 'default',
    });
  }
}

async function registerForPushNotifications(matchId?: string): Promise<void> {
  if (!Device.isDevice) return;

  await ensureAndroidChannels();

  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;
  if (existing !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') return;

  // Prefer native FCM/APNs device token since backend sends via Firebase Admin SDK.
  let token = '';
  try {
    const deviceToken = await Notifications.getDevicePushTokenAsync();
    token = typeof deviceToken.data === 'string' ? deviceToken.data : String(deviceToken.data || '');
  } catch {
    try {
      const expoToken = await Notifications.getExpoPushTokenAsync();
      token = expoToken.data || '';
    } catch {
      return;
    }
  }
  if (!token) return;

  const subKey = `${token}:${matchId || 'all'}`;
  if (subscribedKeys.has(subKey)) return;
  subscribedKeys.add(subKey);

  try {
    await api.post('/api/notifications/subscribe', { token, matchId });
  } catch {
    subscribedKeys.delete(subKey);
  }
}

export function usePushNotifications(matchId?: string) {
  const responseListener = useRef<Notifications.EventSubscription | null>(null);

  useEffect(() => {
    void registerForPushNotifications(matchId);

    // Handle terminated/closed-app launch from notification tap (deduped)
    Notifications.getLastNotificationResponseAsync()
      .then((last) => navigateFromResponse(last))
      .catch(() => {});

    responseListener.current?.remove();
    responseListener.current = Notifications.addNotificationResponseReceivedListener((response) => {
      navigateFromResponse(response);
    });

    return () => {
      responseListener.current?.remove();
      responseListener.current = null;
    };
  }, [matchId]);
}
