import { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, StatusBar } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuthStore } from '@/store/authStore';

export default function SplashScreen() {
  const router = useRouter();
  const _hasHydrated = useAuthStore((s) => s._hasHydrated);
  const token = useAuthStore((s) => s.token);
  const tokenExpiry = useAuthStore((s) => s.tokenExpiry);

  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.8)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const liveOpacity = useRef(new Animated.Value(0)).current;
  const dotOpacity1 = useRef(new Animated.Value(0.3)).current;
  const dotOpacity2 = useRef(new Animated.Value(0.3)).current;
  const dotOpacity3 = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, { toValue: 1, duration: 400, useNativeDriver: false }),
        Animated.timing(logoScale, { toValue: 1, duration: 400, useNativeDriver: false }),
      ]),
      Animated.timing(textOpacity, { toValue: 1, duration: 500, useNativeDriver: false }),
      Animated.timing(liveOpacity, { toValue: 1, duration: 300, useNativeDriver: false }),
    ]).start();

    const dotLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(dotOpacity1, { toValue: 1, duration: 300, useNativeDriver: false }),
        Animated.timing(dotOpacity2, { toValue: 1, duration: 300, useNativeDriver: false }),
        Animated.timing(dotOpacity3, { toValue: 1, duration: 300, useNativeDriver: false }),
        Animated.delay(200),
        Animated.parallel([
          Animated.timing(dotOpacity1, { toValue: 0.3, duration: 200, useNativeDriver: false }),
          Animated.timing(dotOpacity2, { toValue: 0.3, duration: 200, useNativeDriver: false }),
          Animated.timing(dotOpacity3, { toValue: 0.3, duration: 200, useNativeDriver: false }),
        ]),
      ])
    );
    dotLoop.start();
    return () => dotLoop.stop();
  }, []);

  useEffect(() => {
    if (!_hasHydrated) return;
    const authed = !!token && !!tokenExpiry && Date.now() < tokenExpiry;
    const timer = setTimeout(() => {
      router.replace(authed ? '/(tabs)' : '/(auth)/login');
    }, 2800);
    return () => clearTimeout(timer);
  }, [_hasHydrated]);

  return (
    <View style={s.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0f172a" />
      <View style={s.glow} />

      <Animated.View style={[s.logoWrap, { opacity: logoOpacity, transform: [{ scale: logoScale }] }]}>
        <Text style={s.logoEmoji}>🏏</Text>
      </Animated.View>

      <Animated.View style={{ opacity: textOpacity, alignItems: 'center' }}>
        <Text style={s.appName}>Cricket Live</Text>
        <Text style={s.tagline}>Stream • Score • Chat</Text>
      </Animated.View>

      <Animated.View style={[s.liveBadge, { opacity: liveOpacity }]}>
        <View style={s.liveDot} />
        <Text style={s.liveText}>LIVE</Text>
      </Animated.View>

      <View style={s.dotsRow}>
        <Animated.View style={[s.dot, { opacity: dotOpacity1 }]} />
        <Animated.View style={[s.dot, { opacity: dotOpacity2 }]} />
        <Animated.View style={[s.dot, { opacity: dotOpacity3 }]} />
      </View>

      <Text style={s.version}>v1.0.0</Text>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a', alignItems: 'center', justifyContent: 'center', gap: 20 },
  glow: { position: 'absolute', width: 300, height: 300, borderRadius: 150, backgroundColor: '#22c55e', opacity: 0.06, top: '30%' },
  logoWrap: { width: 110, height: 110, borderRadius: 55, backgroundColor: '#1e293b', borderWidth: 2, borderColor: '#22c55e', alignItems: 'center', justifyContent: 'center', shadowColor: '#22c55e', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.6, shadowRadius: 20, elevation: 10 },
  logoEmoji: { fontSize: 52 },
  appName: { fontSize: 34, fontWeight: '800', color: '#f8fafc', letterSpacing: 1 },
  tagline: { fontSize: 13, color: '#64748b', letterSpacing: 3, marginTop: 4, textTransform: 'uppercase' },
  liveBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#dc2626', paddingHorizontal: 14, paddingVertical: 5, borderRadius: 20, gap: 6 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#fff' },
  liveText: { color: '#fff', fontWeight: '800', fontSize: 12, letterSpacing: 2 },
  dotsRow: { flexDirection: 'row', gap: 8, marginTop: 30 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#22c55e' },
  version: { position: 'absolute', bottom: 40, color: '#334155', fontSize: 12 },
});
