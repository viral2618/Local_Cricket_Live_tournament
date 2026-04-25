import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';

type EventType = 'match_started' | 'match_ended' | 'wicket' | 'six' | 'four' | 'upcoming_reminder';

interface BannerData {
  id: number;
  type: EventType;
  title: string;
  body: string;
  matchId?: string;
}

const TEMPLATES: Record<EventType, { icon: string; bg: string; accent: string }> = {
  six:               { icon: '💥', bg: '#2d1a00', accent: '#facc15' },
  four:              { icon: '🔥', bg: '#001a2d', accent: '#38bdf8' },
  wicket:            { icon: '🎯', bg: '#2d0000', accent: '#f87171' },
  match_started:     { icon: '🏏', bg: '#002d0a', accent: '#4ade80' },
  match_ended:       { icon: '🏆', bg: '#1a002d', accent: '#c084fc' },
  upcoming_reminder: { icon: '⏰', bg: '#00162d', accent: '#7dd3fc' },
};

let bannerId = 0;

export default function NotificationBanner() {
  const [banners, setBanners] = useState<BannerData[]>([]);
  const translateY = useRef(new Animated.Value(-100)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const sub = Notifications.addNotificationReceivedListener((notification) => {
      const content = notification.request.content;
      const data = content.data as any;
      const type = (data?.type as EventType) || 'match_started';
      const banner: BannerData = {
        id: ++bannerId,
        type,
        title: content.title || 'GullyCast',
        body: content.body || '',
        matchId: data?.matchId,
      };
      setBanners((prev) => [...prev, banner]);
      Animated.parallel([
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true, tension: 80, friction: 10 }),
        Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]).start();
      setTimeout(() => dismiss(banner.id), 4500);
    });
    return () => sub.remove();
  }, []);

  function dismiss(id: number) {
    Animated.parallel([
      Animated.timing(translateY, { toValue: -100, duration: 250, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0, duration: 250, useNativeDriver: true }),
    ]).start(() => setBanners((prev) => prev.filter((b) => b.id !== id)));
  }

  if (banners.length === 0) return null;
  const banner = banners[banners.length - 1];
  const tpl = TEMPLATES[banner.type] ?? TEMPLATES.match_started;

  return (
    <Animated.View style={[styles.wrapper, { transform: [{ translateY }], opacity }]}>
      <Pressable
        style={[styles.banner, { backgroundColor: tpl.bg, borderColor: tpl.accent + '99' }]}
        onPress={() => {
          dismiss(banner.id);
          if (banner.matchId) router.push(`/match/${banner.matchId}` as any);
        }}
      >
        <Text style={styles.icon}>{tpl.icon}</Text>
        <View style={styles.textBlock}>
          <Text style={[styles.title, { color: tpl.accent }]} numberOfLines={1}>
            {banner.title}
          </Text>
          {!!banner.body && (
            <Text style={styles.body} numberOfLines={2}>
              {banner.body}
            </Text>
          )}
        </View>
        <Pressable onPress={() => dismiss(banner.id)} hitSlop={12}>
          <Text style={styles.close}>✕</Text>
        </Pressable>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    top: 52,
    left: 12,
    right: 12,
    zIndex: 9999,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 10,
  },
  icon: { fontSize: 24, lineHeight: 28 },
  textBlock: { flex: 1 },
  title: { fontSize: 13, fontWeight: '700' },
  body: { fontSize: 12, color: 'rgba(255,255,255,0.65)', marginTop: 2 },
  close: { fontSize: 13, color: 'rgba(255,255,255,0.4)', paddingLeft: 4 },
});
