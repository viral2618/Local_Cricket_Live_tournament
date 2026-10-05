import { Tabs, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, Dimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '@/store/authStore';
import { BlurView } from 'expo-blur';

const { width: SW } = Dimensions.get('window');

function CustomTabBar({ state, descriptors, navigation }: any) {
  const insets = useSafeAreaInsets();
  const isAdmin = useAuthStore((s) => s.isAdmin);

  const tabs = state.routes
    .filter((route: any) => {
      if (route.name === 'admin' && !isAdmin()) return false;
      const { options } = descriptors[route.key];
      if (options.href === null) return false;
      return true;
    })
    .map((route: any) => {
      const { options } = descriptors[route.key];
      const isFocused = state.index === state.routes.indexOf(route);
      return { route, options, isFocused };
    });

  const TAB_CFG: Record<string, { icon: string; activeIcon: string; label: string; activeColor: string }> = {
    index:   { icon: 'tennisball-outline',      activeIcon: 'tennisball',      label: 'Matches', activeColor: '#4f8a5b' },
    admin:   { icon: 'shield-outline',          activeIcon: 'shield',          label: 'Admin',   activeColor: '#d9a441' },
    profile: { icon: 'person-circle-outline',   activeIcon: 'person-circle',   label: 'Profile', activeColor: '#5b7c99' },
  };

  return (
    <View style={[s.tabBarWrap, { paddingBottom: insets.bottom || 8 }]}>
      {/* Blur background */}
      {Platform.OS === 'ios' ? (
        <BlurView intensity={80} tint="dark" style={StyleSheet.absoluteFill} />
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: '#0a1020ee' }]} />
      )}

      {/* Top border glow */}
      <View style={s.topBorder} />

      <View style={s.tabRow}>
        {tabs.map(({ route, isFocused }: any) => {
          const cfg = TAB_CFG[route.name] ?? TAB_CFG.index;

          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!isFocused && !event.defaultPrevented) navigation.navigate(route.name);
          };

          return (
            <TouchableOpacity
              key={route.key}
              onPress={onPress}
              activeOpacity={0.75}
              style={s.tabItem}
            >
              {/* Active pill bg */}
              {isFocused && (
                <View style={[s.activePill, { backgroundColor: cfg.activeColor + '18', borderColor: cfg.activeColor + '30' }]} />
              )}

              {/* Icon */}
              <View style={s.iconWrap}>
                <Ionicons
                  name={(isFocused ? cfg.activeIcon : cfg.icon) as any}
                  size={22}
                  color={isFocused ? cfg.activeColor : '#4c4239'}
                />
                {/* Active dot */}
                {isFocused && (
                  <View style={[s.activeDot, { backgroundColor: cfg.activeColor }]} />
                )}
              </View>

              {/* Label */}
              <Text style={[s.tabLabel, isFocused && { color: cfg.activeColor }]}>
                {cfg.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const router = useRouter();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const _hasHydrated = useAuthStore((s) => s._hasHydrated);

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) router.replace('/(auth)/login');
  }, [_hasHydrated]);

  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <CustomTabBar {...props} />}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="admin" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}

const s = StyleSheet.create({
  tabBarWrap: {
    position: 'absolute',
    bottom: 0, left: 0, right: 0,
    overflow: 'hidden',
  },
  topBorder: {
    height: 1,
    backgroundColor: '#ffffff0d',
  },
  tabRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    gap: 3,
    position: 'relative',
  },
  activePill: {
    position: 'absolute',
    top: 0, left: 8, right: 8, bottom: 0,
    borderRadius: 14,
    borderWidth: 1,
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeDot: {
    position: 'absolute',
    bottom: -4,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#4c4239',
    letterSpacing: 0.2,
  },
});
