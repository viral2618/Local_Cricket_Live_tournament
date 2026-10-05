import { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Animated, StatusBar, TouchableOpacity, Dimensions, Image } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuthStore } from '@/store/authStore';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';

const { width, height } = Dimensions.get('window');

const MENU_ITEMS = [
  { label: 'Video', title: 'Tutorials', icon: 'play-circle-outline' as const },
  { label: 'Fantasy', title: 'Tips', icon: 'bulb-outline' as const },
  { label: 'Match', title: 'Recap', icon: 'document-text-outline' as const },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const _hasHydrated = useAuthStore((s) => s._hasHydrated);
  const token = useAuthStore((s) => s.token);
  const tokenExpiry = useAuthStore((s) => s.tokenExpiry);

  const fadeIn = useRef(new Animated.Value(0)).current;
  const slideUp = useRef(new Animated.Value(40)).current;
  const btnScale = useRef(new Animated.Value(1)).current;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeIn, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(slideUp, { toValue: 0, duration: 600, useNativeDriver: true }),
    ]).start(() => setReady(true));
  }, []);

  const handleContinue = () => {
    if (!_hasHydrated) return;
    const authed = !!token && !!tokenExpiry && Date.now() < tokenExpiry;
    router.replace(authed ? '/(tabs)' : '/(auth)/login');
  };

  const onPressIn = () => Animated.spring(btnScale, { toValue: 0.96, useNativeDriver: true, speed: 60 }).start();
  const onPressOut = () => Animated.spring(btnScale, { toValue: 1, useNativeDriver: true, speed: 60 }).start();

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor="#0a0a0a" translucent />

      {/* Background gradient */}
      <LinearGradient colors={['#0a0a0a', '#1e1817', '#0a0a0a']} style={StyleSheet.absoluteFill} />

      {/* Cricket player silhouette area - dark overlay with gradient */}
      <View style={s.playerArea}>
        <LinearGradient
          colors={['transparent', '#0a0a0a']}
          style={s.playerGradient}
        />
        {/* Decorative glow behind player */}
        <View style={s.glowCircle} />
      </View>

      {/* Top content */}
      <Animated.View style={[s.topContent, { opacity: fadeIn, transform: [{ translateY: slideUp }] }]}>
        {/* Edit/menu icon */}
        <View style={s.editBtn}>
          <Ionicons name="pencil" size={16} color="#fff" />
        </View>

        <Text style={s.headline}>Daily Cricket{'\n'}Thrills</Text>
        <Text style={s.subtext}>Catch every score{'\n'}as it happens</Text>
      </Animated.View>

      {/* Bottom content */}
      <Animated.View style={[s.bottomContent, { opacity: fadeIn }]}>
        {/* Menu items */}
        <View style={s.menuList}>
          {MENU_ITEMS.map((item) => (
            <View key={item.title} style={s.menuItem}>
              <Text style={s.menuLabel}>{item.label}</Text>
              <Text style={s.menuTitle}>{item.title}</Text>
            </View>
          ))}
        </View>

        {/* Continue button */}
        <Animated.View style={{ transform: [{ scale: btnScale }] }}>
          <TouchableOpacity
            onPress={handleContinue}
            onPressIn={onPressIn}
            onPressOut={onPressOut}
            activeOpacity={1}
            style={s.continueBtn}
          >
            <View style={s.continueBtnLeft}>
              <View style={s.continueBtnIcon}>
                <Ionicons name="chevron-forward" size={20} color="#0a0a0a" />
              </View>
            </View>
            <Text style={s.continueBtnText}>Continue</Text>
            <View style={s.continueBtnArrows}>
              <Ionicons name="chevron-forward" size={16} color="#ffffff60" />
              <Ionicons name="chevron-forward" size={16} color="#ffffff40" />
            </View>
          </TouchableOpacity>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0a0a0a' },
  playerArea: {
    position: 'absolute',
    right: 0,
    top: height * 0.1,
    width: width * 0.75,
    height: height * 0.65,
  },
  playerGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 200,
    zIndex: 1,
  },
  glowCircle: {
    position: 'absolute',
    right: -60,
    top: '20%',
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: '#b23a27',
    opacity: 0.08,
  },
  topContent: {
    paddingTop: 80,
    paddingHorizontal: 28,
    flex: 1,
  },
  editBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#b23a27',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  headline: {
    fontSize: 48,
    fontWeight: '900',
    color: '#ffffff',
    lineHeight: 52,
    letterSpacing: -1,
  },
  subtext: {
    fontSize: 14,
    color: '#ffffff80',
    marginTop: 12,
    lineHeight: 20,
  },
  bottomContent: {
    paddingHorizontal: 28,
    paddingBottom: 48,
    gap: 24,
  },
  menuList: {
    gap: 16,
  },
  menuItem: {
    gap: 2,
  },
  menuLabel: {
    fontSize: 12,
    color: '#ffffff50',
    fontWeight: '500',
  },
  menuTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: 0.2,
  },
  continueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#d9a441',
    borderRadius: 50,
    paddingVertical: 16,
    paddingHorizontal: 8,
    gap: 12,
  },
  continueBtnLeft: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#0a0a0a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueBtnIcon: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  continueBtnText: {
    flex: 1,
    fontSize: 18,
    fontWeight: '800',
    color: '#0a0a0a',
    letterSpacing: 0.3,
  },
  continueBtnArrows: {
    flexDirection: 'row',
    marginRight: 8,
  },
});
