import { useEffect, useState, useCallback, useRef } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet,
  ActivityIndicator, RefreshControl, StatusBar, Dimensions,
  Animated, ScrollView, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { getMatches } from '@/lib/api';
import { getMatchSocket, releaseMatchSocket, getSocket, connectSocket } from '@/lib/socket';

// ── Responsive helpers ──────────────────────────────────────────────
function getDims() {
  const { width, height } = Dimensions.get('window');
  const base = 390;
  const sp = (n: number) => Math.round((width / base) * n);
  const isTablet = width >= 768;
  return { width, height, sp, isTablet };
}

// ── Types ───────────────────────────────────────────────────────────
interface Match {
  id: string; title: string; venue: string; status: string;
  match_date: string; team_home: string; team_away: string;
}
const FILTERS = ['all', 'live', 'upcoming', 'completed'] as const;
type Filter = typeof FILTERS[number];

const STATUS_CFG = {
  live:      { color: '#ef4444', bg: '#3f0808', label: 'LIVE' },
  upcoming:  { color: '#f59e0b', bg: '#3f2008', label: 'UPCOMING' },
  completed: { color: '#64748b', bg: '#1e293b', label: 'DONE' },
} as const;

const TEAM_COLORS = ['#22c55e','#3b82f6','#f59e0b','#ec4899','#8b5cf6','#06b6d4','#f97316','#10b981'];

// ── Extract team names from title if team fields are empty ──────────
function getTeams(match: Match) {
  const home = match.team_home?.trim();
  const away = match.team_away?.trim();
  if (home && away) return { home, away };
  // Parse from title e.g. "India vs Australia - T20"
  const parts = match.title?.split(/\s+vs\.?\s+/i);
  if (parts?.length >= 2) {
    return {
      home: home || parts[0].trim(),
      away: away || parts[1].split(/[-–|]/)[0].trim(),
    };
  }
  return { home: home || 'Home', away: away || 'Away' };
}
function teamColor(name?: string | null) {
  if (!name) return TEAM_COLORS[0];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % TEAM_COLORS.length;
  return TEAM_COLORS[h];
}
function initials(name?: string | null) {
  if (!name) return '?';
  const p = name.trim().split(' ');
  return p.length >= 2 ? (p[0][0] + p[p.length - 1][0]).toUpperCase() : name.slice(0, 2).toUpperCase();
}
function fmtDate(d: string) {
  try { return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  catch { return ''; }
}

// ── Pulse dot ───────────────────────────────────────────────────────
function PulseDot({ color = '#ef4444', size = 7 }: { color?: string; size?: number }) {
  const ring = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.loop(Animated.sequence([
      Animated.timing(ring, { toValue: 0.15, duration: 750, useNativeDriver: true }),
      Animated.timing(ring, { toValue: 1,    duration: 750, useNativeDriver: true }),
    ])).start();
  }, []);
  const pad = 5;
  return (
    <View style={{ width: size + pad * 2, height: size + pad * 2, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{
        position: 'absolute',
        width: size + pad * 2, height: size + pad * 2,
        borderRadius: (size + pad * 2) / 2,
        backgroundColor: color, opacity: ring,
      }} />
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </View>
  );
}

// ── Score badge inside hero ─────────────────────────────────────────
function LiveScoreBadge({ matchId }: { matchId: string }) {
  const [score, setScore] = useState<{ runs: number; wickets: number; overs: number; battingTeam: string } | null>(null);
  useEffect(() => {
    const socket = getMatchSocket(matchId);
    const onScore = (s: any) => setScore({ runs: s.runs, wickets: s.wickets, overs: s.overs, battingTeam: s.battingTeam });
    socket.on('score', onScore);
    return () => {
      socket.off('score', onScore);
      releaseMatchSocket(matchId);
    };
  }, [matchId]);

  if (!score) return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#ffffff0d', borderWidth: 1, borderColor: '#ffffff14', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#334155' }} />
      <Text style={{ color: '#475569', fontSize: 12, fontWeight: '600' }}>Score loading...</Text>
    </View>
  );

  const { sp } = getDims();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: sp(6), backgroundColor: '#ffffff0d', borderWidth: 1, borderColor: '#ffffff14', borderRadius: sp(10), paddingHorizontal: sp(10), paddingVertical: sp(6) }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#22c55e' }} />
      <Text style={{ color: '#f1f5f9', fontSize: sp(12), fontWeight: '800', letterSpacing: 0.3 }}>
        {score.battingTeam} {score.runs}/{score.wickets}
      </Text>
      <Text style={{ color: '#64748b', fontSize: sp(11) }}>({score.overs} ov)</Text>
    </View>
  );
}

// ── Hero banner ─────────────────────────────────────────────────────
function HeroBanner({ matches, onPress }: { matches: Match[]; onPress: (id: string) => void }) {
  const { sp, width } = getDims();
  const [active, setActive] = useState(0);
  const fade = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade,  { toValue: 1, duration: 500, useNativeDriver: true }),
      Animated.timing(slide, { toValue: 0, duration: 440, useNativeDriver: true }),
    ]).start();
  }, []);

  useEffect(() => {
    if (matches.length <= 1) return;
    const t = setInterval(() => setActive(a => (a + 1) % matches.length), 4000);
    return () => clearInterval(t);
  }, [matches.length]);

  const match = matches[active] ?? matches[0];
  if (!match) return null;
  const { home, away } = getTeams(match);
  const homeC = teamColor(home);
  const awayC = teamColor(away);
  const avatarSize = sp(62);

  return (
    <Animated.View style={{ opacity: fade, transform: [{ translateY: slide }], marginHorizontal: sp(16), marginBottom: sp(20) }}>
      <TouchableOpacity onPress={() => onPress(match.id)} activeOpacity={0.88}>
        <LinearGradient
          colors={['#111827', '#1c0808', '#111827']}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={{ borderRadius: sp(22), padding: sp(20), borderWidth: 1, borderColor: '#ef444422', overflow: 'hidden' }}
        >
          {/* Glow blobs */}
          <View style={{ position: 'absolute', left: -30, top: -30, width: 180, height: 180, borderRadius: 90, backgroundColor: homeC + '1a' }} />
          <View style={{ position: 'absolute', right: -30, bottom: -30, width: 180, height: 180, borderRadius: 90, backgroundColor: awayC + '1a' }} />
          {/* Subtle grid lines */}
          <View style={{ position: 'absolute', inset: 0, opacity: 0.03,
            // @ts-ignore
            backgroundImage: 'linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)',
          }} />

          {/* Top row */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: sp(20) }}>
            <View style={styles.livePill}>
              <PulseDot color="#ef4444" size={6} />
              <Text style={styles.livePillText}>LIVE NOW</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: sp(6) }}>
              {!!match.venue && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  <Ionicons name="location-outline" size={10} color="#475569" />
                  <Text style={{ color: '#475569', fontSize: sp(10) }} numberOfLines={1}>{match.venue}</Text>
                </View>
              )}
              {/* Dots for multiple matches */}
              {matches.length > 1 && (
                <View style={{ flexDirection: 'row', gap: 4, marginLeft: 6 }}>
                  {matches.map((_, i) => (
                    <TouchableOpacity key={i} onPress={() => setActive(i)}>
                      <View style={{ width: i === active ? 16 : 5, height: 5, borderRadius: 3, backgroundColor: i === active ? '#ef4444' : '#334155' }} />
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          </View>

          {/* Teams */}
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: sp(22) }}>
            {/* Home */}
            <View style={{ flex: 1, alignItems: 'center', gap: sp(10) }}>
              <LinearGradient
                colors={[homeC + '50', homeC + '18']}
                style={{ width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2, borderWidth: 2.5, borderColor: homeC + '99', alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ color: homeC, fontSize: sp(22), fontWeight: '900' }}>{initials(home)}</Text>
              </LinearGradient>
              <Text style={{ color: '#f1f5f9', fontSize: sp(13), fontWeight: '800', textAlign: 'center', letterSpacing: 0.2 }} numberOfLines={2}>{home}</Text>
            </View>

            {/* VS */}
            <View style={{ width: sp(56), alignItems: 'center', gap: sp(6) }}>
              <View style={{ width: 1, height: sp(20), backgroundColor: '#1e293b' }} />
              <Text style={{ color: '#334155', fontSize: sp(12), fontWeight: '900', letterSpacing: 3 }}>VS</Text>
              <View style={{ width: 1, height: sp(20), backgroundColor: '#1e293b' }} />
            </View>

            {/* Away */}
            <View style={{ flex: 1, alignItems: 'center', gap: sp(10) }}>
              <LinearGradient
                colors={[awayC + '50', awayC + '18']}
                style={{ width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2, borderWidth: 2.5, borderColor: awayC + '99', alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ color: awayC, fontSize: sp(22), fontWeight: '900' }}>{initials(away)}</Text>
              </LinearGradient>
              <Text style={{ color: '#f1f5f9', fontSize: sp(13), fontWeight: '800', textAlign: 'center', letterSpacing: 0.2 }} numberOfLines={2}>{away}</Text>
            </View>
          </View>

          {/* Live score hint */}
          <View style={{ alignItems: 'center', marginBottom: sp(16) }}>
            <LiveScoreBadge matchId={match.id} />
          </View>

          {/* CTA */}
          <LinearGradient
            colors={['#dc2626', '#7f1d1d']}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: sp(8), borderRadius: sp(14), paddingVertical: sp(15) }}
          >
            <Ionicons name="play-circle" size={sp(20)} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: sp(15), letterSpacing: 0.4 }}>Watch Live Stream</Text>
            <Ionicons name="chevron-forward" size={sp(16)} color="#ffffff88" />
          </LinearGradient>
        </LinearGradient>
      </TouchableOpacity>
    </Animated.View>
  );
}

// ── Stats row ────────────────────────────────────────────────────────
function StatsRow({ matches }: { matches: Match[] }) {
  const { sp } = getDims();
  const stats = [
    { label: 'Live',      value: matches.filter(m => m.status === 'live').length,      color: '#ef4444', icon: 'radio'            as const },
    { label: 'Upcoming',  value: matches.filter(m => m.status === 'upcoming').length,  color: '#f59e0b', icon: 'calendar-outline' as const },
    { label: 'Done',      value: matches.filter(m => m.status === 'completed').length, color: '#64748b', icon: 'checkmark-circle' as const },
    { label: 'Total',     value: matches.length,                                       color: '#22c55e', icon: 'trophy'           as const },
  ];
  return (
    <View style={{ flexDirection: 'row', gap: sp(8) }}>
      {stats.map(st => (
        <View key={st.label} style={{
          flex: 1, backgroundColor: '#0f172a', borderRadius: sp(14),
          borderWidth: 1, borderColor: '#1e293b',
          paddingVertical: sp(12), alignItems: 'center', gap: sp(4),
        }}>
          <Ionicons name={st.icon} size={sp(15)} color={st.color} />
          <Text style={{ color: st.color, fontSize: sp(18), fontWeight: '800', lineHeight: sp(22) }}>{st.value}</Text>
          <Text style={{ color: '#334155', fontSize: sp(9), fontWeight: '600', letterSpacing: 0.3 }}>{st.label}</Text>
        </View>
      ))}
    </View>
  );
}

// ── Match card ───────────────────────────────────────────────────────
function MatchCard({ match, onPress }: { match: Match; onPress: () => void }) {
  const { sp } = getDims();
  const isLive = match.status === 'live';
  const isUpcoming = match.status === 'upcoming';
  const cfg = STATUS_CFG[match.status as keyof typeof STATUS_CFG] ?? STATUS_CFG.completed;
  const { home, away } = getTeams(match);
  const homeC = teamColor(home);
  const awayC = teamColor(away);
  const scale = useRef(new Animated.Value(1)).current;
  const avatarSize = sp(44);

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <TouchableOpacity
        activeOpacity={1}
        onPressIn={() => Animated.spring(scale, { toValue: 0.975, useNativeDriver: true, speed: 60 }).start()}
        onPressOut={() => Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 60 }).start()}
        onPress={onPress}
        style={[
          styles.card,
          { borderRadius: sp(18), padding: sp(16) },
          isLive && styles.cardLive,
        ]}
      >
        {/* Live accent bar */}
        {isLive && (
          <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, backgroundColor: '#ef4444', borderTopLeftRadius: sp(18), borderBottomLeftRadius: sp(18) }} />
        )}

        {/* Top: title + badge */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: sp(14), paddingLeft: isLive ? sp(8) : 0 }}>
          <Text style={{ color: '#64748b', fontSize: sp(11), flex: 1, marginRight: sp(8) }} numberOfLines={1}>{match.title}</Text>
          <View style={{
            flexDirection: 'row', alignItems: 'center', gap: 4,
            backgroundColor: cfg.bg, borderWidth: 1, borderColor: cfg.color + '55',
            paddingHorizontal: sp(9), paddingVertical: sp(4), borderRadius: 20,
          }}>
            {isLive && <PulseDot color={cfg.color} size={5} />}
            <Text style={{ color: cfg.color, fontSize: sp(9), fontWeight: '800', letterSpacing: 0.8 }}>{cfg.label}</Text>
          </View>
        </View>

        {/* Teams row */}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: sp(14), paddingLeft: isLive ? sp(8) : 0 }}>
          {/* Home */}
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: sp(10) }}>
            <LinearGradient
              colors={[homeC + '35', homeC + '12']}
              style={{ width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2, borderWidth: 1.5, borderColor: homeC + '66', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
            >
              <Text style={{ color: homeC, fontSize: sp(15), fontWeight: '900' }}>{initials(home)}</Text>
            </LinearGradient>
            <Text style={{ color: '#e2e8f0', fontSize: sp(13), fontWeight: '700', flexShrink: 1 }} numberOfLines={1}>{home}</Text>
          </View>

          {/* VS */}
          <View style={{ width: sp(38), alignItems: 'center' }}>
            <Text style={{ color: '#1e293b', fontSize: sp(10), fontWeight: '900', letterSpacing: 1 }}>VS</Text>
          </View>

          {/* Away */}
          <View style={{ flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: sp(10) }}>
            <LinearGradient
              colors={[awayC + '35', awayC + '12']}
              style={{ width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2, borderWidth: 1.5, borderColor: awayC + '66', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
            >
              <Text style={{ color: awayC, fontSize: sp(15), fontWeight: '900' }}>{initials(away)}</Text>
            </LinearGradient>
            <Text style={{ color: '#e2e8f0', fontSize: sp(13), fontWeight: '700', flexShrink: 1, textAlign: 'right' }} numberOfLines={1}>{away}</Text>
          </View>
        </View>

        {/* Footer: venue + date */}
        <View style={{
          flexDirection: 'row', justifyContent: 'space-between',
          borderTopWidth: 1, borderTopColor: '#1e293b',
          paddingTop: sp(10), gap: sp(8),
          paddingLeft: isLive ? sp(8) : 0,
        }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, flex: 1 }}>
            <Ionicons name="location-outline" size={10} color="#334155" />
            <Text style={{ color: '#334155', fontSize: sp(10), flexShrink: 1 }} numberOfLines={1}>{match.venue || '—'}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Ionicons name="time-outline" size={10} color="#334155" />
            <Text style={{ color: '#334155', fontSize: sp(10) }}>{fmtDate(match.match_date)}</Text>
          </View>
        </View>

        {/* Watch Live button — only for live */}
        {isLive && (
          <LinearGradient
            colors={['#dc2626', '#991b1b']}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: sp(6), marginTop: sp(12), borderRadius: sp(12), paddingVertical: sp(12) }}
          >
            <Ionicons name="play-circle" size={sp(16)} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: sp(13) }}>Watch Live</Text>
            <Ionicons name="chevron-forward" size={sp(14)} color="#ffffff88" />
          </LinearGradient>
        )}

        {/* Upcoming reminder chip */}
        {isUpcoming && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: sp(6), marginTop: sp(10), backgroundColor: '#f59e0b18', borderWidth: 1, borderColor: '#f59e0b33', borderRadius: sp(10), paddingVertical: sp(8), paddingHorizontal: sp(12) }}>
            <Ionicons name="notifications-outline" size={sp(13)} color="#f59e0b" />
            <Text style={{ color: '#f59e0b', fontSize: sp(11), fontWeight: '700' }}>Upcoming Match</Text>
          </View>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
}

// ── Home screen ──────────────────────────────────────────────────────
export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { sp, isTablet } = getDims();
  const [matches, setMatches] = useState<Match[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const headerFade = useRef(new Animated.Value(0)).current;

  const fetchMatches = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try { const { data } = await getMatches(); setMatches(Array.isArray(data) ? data : []); } catch {}
    finally { setLoading(false); setRefreshing(false); }
  };

  useEffect(() => {
    fetchMatches();
    Animated.timing(headerFade, { toValue: 1, duration: 550, useNativeDriver: true }).start();
  }, []);

  const onRefresh = useCallback(() => fetchMatches(true), []);
  const liveMatches = matches.filter(m => m.status === 'live');
  const filtered = filter === 'all' ? matches : matches.filter(m => m.status === filter);

  if (loading) return (
    <View style={[styles.center, { backgroundColor: '#080f1e' }]}>
      <StatusBar barStyle="light-content" backgroundColor="#080f1e" />
      <LinearGradient colors={['#0f2a1a', '#0a1a10']} style={{ width: 80, height: 80, borderRadius: 24, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#22c55e22' }}>
        <Ionicons name="trophy" size={36} color="#22c55e" />
      </LinearGradient>
      <ActivityIndicator color="#22c55e" size="large" style={{ marginTop: 24 }} />
      <Text style={{ color: '#334155', fontSize: 14, marginTop: 12 }}>Loading matches...</Text>
    </View>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar barStyle="light-content" backgroundColor="#080f1e" />

      <FlatList
        data={filtered}
        keyExtractor={m => m.id}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#22c55e" colors={['#22c55e']} />}
        contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
        ListHeaderComponent={
          <>
            {/* ── HEADER ── */}
            <Animated.View style={{
              opacity: headerFade,
              transform: [{ translateY: headerFade.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }],
            }}>
              <LinearGradient colors={['#080f1e', '#0b1525']} style={{
                flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
                paddingHorizontal: sp(20), paddingTop: sp(14), paddingBottom: sp(18),
              }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: sp(12) }}>
                  <LinearGradient colors={['#0f2a1a', '#0a1a10']} style={{
                    width: sp(46), height: sp(46), borderRadius: sp(14),
                    borderWidth: 1, borderColor: '#22c55e30',
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Ionicons name="trophy" size={sp(22)} color="#22c55e" />
                  </LinearGradient>
                  <View>
                    <Text style={{ color: '#f8fafc', fontSize: sp(22), fontWeight: '800', letterSpacing: 0.2 }}>Cricket Live</Text>
                    <Text style={{ color: '#475569', fontSize: sp(11), marginTop: 2 }}>
                      {liveMatches.length > 0 ? `${liveMatches.length} match${liveMatches.length > 1 ? 'es' : ''} live now` : 'Live cricket streaming'}
                    </Text>
                  </View>
                </View>
                {liveMatches.length > 0 && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#3f0808', borderWidth: 1, borderColor: '#ef444440', paddingHorizontal: sp(12), paddingVertical: sp(7), borderRadius: 20 }}>
                    <PulseDot color="#ef4444" size={6} />
                    <Text style={{ color: '#ef4444', fontWeight: '800', fontSize: sp(11), letterSpacing: 1 }}>LIVE</Text>
                  </View>
                )}
              </LinearGradient>
            </Animated.View>

            {/* ── HERO ── */}
            {liveMatches.length > 0 && (
              <HeroBanner matches={liveMatches} onPress={(id) => router.push(`/match/${id}`)} />
            )}

            {/* ── STATS ── */}
            <View style={{ paddingHorizontal: sp(16), marginBottom: sp(20) }}>
              <StatsRow matches={matches} />
            </View>

            {/* ── SECTION HEADER ── */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: sp(16), marginBottom: sp(12) }}>
              <Text style={{ color: '#f8fafc', fontSize: sp(16), fontWeight: '800' }}>Matches</Text>
              <Text style={{ color: '#334155', fontSize: sp(12) }}>{filtered.length} total</Text>
            </View>

            {/* ── FILTER CHIPS ── */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: sp(16), gap: sp(8) }} style={{ marginBottom: sp(16) }}>
              {FILTERS.map(f => {
                const active = filter === f;
                const count = f === 'all' ? matches.length : matches.filter(m => m.status === f).length;
                const dotC = f === 'live' ? '#ef4444' : f === 'upcoming' ? '#f59e0b' : f === 'completed' ? '#64748b' : '#22c55e';
                return (
                  <TouchableOpacity
                    key={f}
                    onPress={() => setFilter(f)}
                    activeOpacity={0.75}
                    style={{
                      flexDirection: 'row', alignItems: 'center', gap: sp(6),
                      paddingHorizontal: sp(14), paddingVertical: sp(9),
                      borderRadius: 20, borderWidth: 1,
                      backgroundColor: active ? dotC + '20' : '#0f172a',
                      borderColor: active ? dotC : '#1e293b',
                    }}
                  >
                    {f !== 'all' && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: active ? dotC : '#334155' }} />}
                    <Text style={{ color: active ? dotC : '#475569', fontSize: sp(12), fontWeight: '700' }}>
                      {f === 'all' ? 'All' : f.charAt(0).toUpperCase() + f.slice(1)}
                    </Text>
                    <View style={{ backgroundColor: active ? dotC + '30' : '#1e293b', borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2 }}>
                      <Text style={{ color: active ? dotC : '#475569', fontSize: sp(10), fontWeight: '800' }}>{count}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </>
        }
        ListEmptyComponent={
          <View style={[styles.center, { marginTop: 60, gap: 14 }]}>
            <View style={{ width: 80, height: 80, borderRadius: 24, backgroundColor: '#0f172a', borderWidth: 1, borderColor: '#1e293b', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="calendar-outline" size={36} color="#1e293b" />
            </View>
            <Text style={{ color: '#334155', fontSize: sp(16), fontWeight: '700' }}>No matches found</Text>
            <Text style={{ color: '#1e293b', fontSize: sp(13) }}>Pull down to refresh</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: sp(16), marginBottom: sp(12) }}>
            <MatchCard match={item} onPress={() => router.push(`/match/${item.id}`)} />
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root:     { flex: 1, backgroundColor: '#080f1e' },
  center:   { flex: 1, alignItems: 'center', justifyContent: 'center' },
  hero:     { borderWidth: 1, borderColor: '#1e293b', overflow: 'hidden' },
  livePill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#3f0808', borderWidth: 1, borderColor: '#ef444455', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20 },
  livePillText: { color: '#ef4444', fontWeight: '800', fontSize: 10, letterSpacing: 1.5 },
  card:     { backgroundColor: '#0f172a', borderWidth: 1, borderColor: '#1e293b', overflow: 'hidden' },
  cardLive: { borderColor: '#ef444428' },
});
