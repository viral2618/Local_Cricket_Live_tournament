import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

/* How a live event shows up while the app is open, matching the way each
   platform delivers notifications (notification-platforms.html):
   - iOS: an island pill at the top that springs from the compact score chip
     to the full card with Dismiss + the one primary action, then wickets and
     sixes settle back into the chip and stay.
   - Android: a light heads-up card that drops from the top with inline
     actions and leaves by itself.
   Backgrounded phones get the real system notification instead — these
   overlays are the in-app face of the same event. */

type EventType = 'match_started' | 'match_ended' | 'wicket' | 'six' | 'four' | 'upcoming_reminder';

interface EventN {
  id: number;
  type: EventType;
  title: string;
  body: string;
  matchId?: string;
}

const BALL = '#E8452C';
const TAPE = '#F3C53A';
const TURF = '#5FC48A';
const SLATE = '#8F9EC0';
const PLUM = '#A78BD8';
const DUSK = '#1A2140';
const CHALK = '#F1EEE4';

const ISLAND_BG = '#05060D';
const CARD_BG = '#E9E7F2';
const CARD_INK = '#1B1B2F';
const CARD_DIM = '#44455A';
const CARD_LINK = '#2B3A9A';

/* every event gets: a short code for the compact chip, a full position
   letter or glyph for the expanded disc, its accent colour, whether it
   settles back into the chip, and a fallback live piece */
type Vis = {
  code: string;
  glyph: keyof typeof Ionicons.glyphMap | null;
  accent: string;
  stay: boolean;
  live: string;
  cta: string;
};

const VIS: Record<EventType, Vis> = {
  six:               { code: '6',   glyph: null,       accent: TURF,  stay: true,  live: 'Live',   cta: 'Watch live' },
  four:              { code: '4',   glyph: null,       accent: SLATE, stay: false, live: 'Live',   cta: 'Watch live' },
  wicket:            { code: 'W',   glyph: null,       accent: BALL,  stay: true,  live: 'Live',   cta: 'Watch live' },
  match_started:     { code: 'L',   glyph: 'play',     accent: TURF,  stay: false, live: 'Live',   cta: 'Open match' },
  match_ended:       { code: 'F',   glyph: 'trophy',   accent: PLUM,  stay: false, live: 'Result', cta: 'View result' },
  upcoming_reminder: { code: '10',  glyph: 'time',     accent: TAPE,  stay: false, live: '10 min', cta: 'Open match' },
};

function livePiece(n: EventN): string {
  const m = /\b\d{1,3}\/\d{1,2}\b/.exec(n.body || '');
  return m ? m[0] : VIS[n.type].live;
}

let eventSeq = 0;

export default function NotificationBanner() {
  const [event, setEvent] = useState<EventN | null>(null);

  useEffect(() => {
    const sub = Notifications.addNotificationReceivedListener((notification) => {
      const content = notification.request.content;
      const data = (content.data || {}) as Record<string, unknown>;
      const type = (data.type as EventType) || 'match_started';
      setEvent({
        id: ++eventSeq,
        type: VIS[type] ? type : 'match_started',
        title: content.title || 'GullyCast',
        body: content.body || '',
        matchId: typeof data.matchId === 'string' ? data.matchId : undefined,
      });
    });
    return () => sub.remove();
  }, []);

  if (event === null) return null;
  const open = () => {
    if (event.matchId) router.push(`/match/${event.matchId}` as never);
  };
  return Platform.OS === 'android'
    ? <HeadsUp key={event.id} event={event} open={open} />
    : <Island key={event.id} event={event} open={open} />;
}

/* ── iOS: dynamic island pill ── */
const CHIP_W = 206;
const CHIP_H = 34;
const FULL_W = 274;
const FULL_H = 148;
const EXPAND_MS = 450;
const SETTLE_MS = 4800;
const STAY_MS = 26000;

function Island({ event, open }: { event: EventN; open: () => void }) {
  const [hidden, setHidden] = useState(false);
  const [settled, setSettled] = useState(false);
  const [full, setFull] = useState(false);
  const { width: screenW } = useWindowDimensions();
  /* 1 = compact chip, 2 = full card */
  const progress = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  const fadeOut = () => {
    setSettled(false);
    setFull(false);
    Animated.timing(opacity, { toValue: 0, duration: 230, useNativeDriver: false }).start(() => setHidden(true));
  };

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    Animated.timing(opacity, { toValue: 1, duration: 170, useNativeDriver: false }).start();

    timers.push(setTimeout(() => {
      setFull(true);
      Animated.spring(progress, { toValue: 2, friction: 9, tension: 68, useNativeDriver: false }).start();
    }, EXPAND_MS));

    timers.push(setTimeout(() => {
      if (VIS[event.type].stay) {
        setSettled(true);
        setFull(false);
        Animated.spring(progress, { toValue: 1, friction: 9, tension: 68, useNativeDriver: false }).start();
        /* safeguard so the settled chip never outlives the moment */
        timers.push(setTimeout(fadeOut, STAY_MS - SETTLE_MS));
      } else {
        fadeOut();
      }
    }, SETTLE_MS));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const vis = VIS[event.type];
  const w = progress.interpolate({
    inputRange: [1, 2],
    outputRange: [Math.min(screenW - 24, CHIP_W), Math.min(screenW - 24, FULL_W)],
    extrapolate: 'clamp',
  });
  const h = progress.interpolate({ inputRange: [1, 2], outputRange: [CHIP_H, FULL_H], extrapolate: 'clamp' });
  const chipO = progress.interpolate({ inputRange: [1, 2], outputRange: [1, 0], extrapolate: 'clamp' });
  const fullO = progress.interpolate({ inputRange: [1.55, 2], outputRange: [0, 1], extrapolate: 'clamp' });

  if (hidden) return null;
  return (
    <View style={styles.iwrap} pointerEvents="box-none">
      <Animated.View
        style={[styles.island, { width: w, height: h, opacity }]}
        accessibilityLiveRegion="polite"
      >
        {/* the chip is tappable in both chip states — entrance and settle */}
        {!full && (
          <Pressable
            onPress={open}
            style={StyleSheet.absoluteFill}
            accessibilityLabel={event.title}
          />
        )}
        {/* compact chip: coloured dot + the live piece */}
        <Animated.View style={[styles.chip, { opacity: chipO }]}>
          <View style={[styles.dot, { backgroundColor: vis.accent }]} />
          <Text style={styles.piece} numberOfLines={1}>{livePiece(event)}</Text>
          {settled && (
            <Pressable
              onPress={fadeOut}
              hitSlop={10}
              accessibilityLabel="Dismiss"
              style={styles.iclose}
            >
              <Ionicons name="close" size={13} color="rgba(241,238,228,0.55)" />
            </Pressable>
          )}
        </Animated.View>
        {/* full card: disc, title, body, pills */}
        <Animated.View style={[styles.iFull, { opacity: fullO }]} pointerEvents={full ? 'auto' : 'none'}>
          <View style={styles.iRow}>
            <View style={[styles.disc, { backgroundColor: `${vis.accent}26` }]}>
              {vis.glyph !== null
                ? <Ionicons name={vis.glyph} size={16} color={vis.accent} />
                : <Text style={[styles.code, { color: vis.accent }]}>{vis.code}</Text>}
            </View>
            <View style={styles.iText}>
              <Text style={styles.iTitle} numberOfLines={1}>{event.title}</Text>
              {!!event.body && <Text style={styles.iBody} numberOfLines={2}>{event.body}</Text>}
            </View>
          </View>
          <View style={styles.pills}>
            <Pressable style={styles.pill} onPress={fadeOut}>
              <Text style={styles.pillText}>Dismiss</Text>
            </Pressable>
            <Pressable style={[styles.pill, styles.pillMain]} onPress={open}>
              <Text style={styles.pillMainText}>{vis.cta}</Text>
            </Pressable>
          </View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/* ── Android: light heads-up card ── */
const UP_MS = 5600;

function HeadsUp({ event, open }: { event: EventN; open: () => void }) {
  const [hidden, setHidden] = useState(false);
  const drop = useRef(new Animated.Value(-190)).current;
  const vis = VIS[event.type];

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(setTimeout(() => {
      Animated.spring(drop, { toValue: 0, friction: 9, tension: 70, useNativeDriver: true }).start();
      timers.push(setTimeout(() => {
        Animated.timing(drop, { toValue: -190, duration: 240, useNativeDriver: true }).start(() => setHidden(true));
      }, UP_MS));
    }, 60));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (hidden) return null;
  return (
    <View style={styles.awrap} pointerEvents="box-none">
      <Animated.View style={{ transform: [{ translateY: drop }], width: '100%' }}>
        <Pressable style={styles.card} onPress={open} accessibilityLiveRegion="polite">
          <View style={styles.aRow}>
            <View style={styles.logo}>
              <Text style={styles.logoText}>g</Text>
            </View>
            <Text style={styles.aMeta}>Gullycast, now</Text>
          </View>
          <Text style={styles.aTitle} numberOfLines={2}>{event.title}</Text>
          {!!event.body && <Text style={styles.aBody} numberOfLines={2}>{event.body}</Text>}
          <View style={styles.aActs}>
            <Pressable onPress={open} hitSlop={8}>
              <Text style={styles.aLink}>{vis.cta}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                Animated.timing(drop, { toValue: -190, duration: 220, useNativeDriver: true }).start(() => setHidden(true));
              }}
              hitSlop={8}
            >
              <Text style={styles.aLink}>Mute match</Text>
            </Pressable>
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  /* iOS island */
  iwrap: {
    position: 'absolute',
    top: 14,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 9999,
  },
  island: {
    borderRadius: 20,
    backgroundColor: ISLAND_BG,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 24,
  },
  chip: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  dot: { width: 9, height: 9, borderRadius: 5 },
  piece: { color: CHALK, fontSize: 16, fontWeight: '800', letterSpacing: 0.2 },
  iclose: { position: 'absolute', right: 8, alignSelf: 'center' },
  iFull: {
    ...StyleSheet.absoluteFillObject,
    padding: 12,
  },
  iRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  disc: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  code: { fontSize: 14, fontWeight: '800' },
  iText: { flex: 1, minWidth: 0 },
  iTitle: { color: CHALK, fontSize: 14, fontWeight: '700', lineHeight: 18 },
  iBody: { color: 'rgba(241,238,228,0.68)', fontSize: 12, lineHeight: 16, marginTop: 2 },
  pills: { flexDirection: 'row', gap: 8, marginTop: 10 },
  pill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
  },
  pillText: { color: CHALK, fontSize: 13, fontWeight: '600' },
  pillMain: { backgroundColor: TAPE },
  pillMainText: { color: DUSK, fontSize: 13, fontWeight: '700' },

  /* Android heads-up */
  awrap: {
    position: 'absolute',
    top: 36,
    left: 10,
    right: 10,
    zIndex: 9999,
  },
  card: {
    backgroundColor: CARD_BG,
    borderRadius: 26,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  aRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  logo: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: DUSK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: { color: TAPE, fontSize: 11, fontWeight: '800', lineHeight: 14 },
  aMeta: { color: CARD_DIM, fontSize: 12, fontWeight: '500' },
  aTitle: { color: CARD_INK, fontSize: 15.5, fontWeight: '600', lineHeight: 20 },
  aBody: { color: CARD_DIM, fontSize: 14, lineHeight: 19, marginTop: 2 },
  aActs: { flexDirection: 'row', gap: 18, marginTop: 12 },
  aLink: { color: CARD_LINK, fontSize: 14, fontWeight: '600', paddingVertical: 4 },
});
