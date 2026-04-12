import { useEffect, useRef, useState } from 'react';
import { View, Text, Animated, StyleSheet, Dimensions } from 'react-native';
import { getMatchSocket, releaseMatchSocket } from '@/lib/socket';
import type { MatchScore } from '@/hooks/useLiveScore';

const { width: W, height: H } = Dimensions.get('window');
const DURATION = 1800;

type EventType = 'SIX' | 'FOUR' | 'WICKET' | 'WIDE' | null;

// ── Confetti pieces for SIX / FOUR ──
function Confetti({ colors }: { colors: string[] }) {
  const pieces = useRef(
    Array.from({ length: 24 }, (_, i) => ({
      anim: new Animated.Value(0),
      color: colors[i % colors.length],
      left: 10 + Math.random() * 80,
      top: 5 + Math.random() * 35,
      fallY: 100 + Math.random() * 140,
      fallX: (Math.random() - 0.5) * 220,
      size: 6 + Math.random() * 7,
      delay: Math.random() * 350,
    }))
  ).current;

  useEffect(() => {
    pieces.forEach((p) => {
      p.anim.setValue(0);
      Animated.timing(p.anim, {
        toValue: 1,
        duration: 1100,
        delay: p.delay,
        useNativeDriver: true,
      }).start();
    });
  }, []);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {pieces.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            left: `${p.left}%` as any,
            top: `${p.top}%` as any,
            width: p.size,
            height: p.size,
            borderRadius: i % 2 === 0 ? p.size / 2 : 1,
            backgroundColor: p.color,
            opacity: p.anim.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateY: p.anim.interpolate({ inputRange: [0, 1], outputRange: [0, p.fallY] }) },
              { translateX: p.anim.interpolate({ inputRange: [0, 1], outputRange: [0, p.fallX] }) },
              { rotate: p.anim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${(Math.random() - 0.5) * 720}deg`] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

// ── Pulsing rings ──
function Rings({ color }: { color: string }) {
  const anims = useRef([new Animated.Value(0), new Animated.Value(0), new Animated.Value(0)]).current;

  useEffect(() => {
    anims.forEach((anim, i) => {
      anim.setValue(0);
      Animated.timing(anim, {
        toValue: 1,
        duration: 1000,
        delay: i * 150,
        useNativeDriver: true,
      }).start();
    });
  }, []);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {anims.map((anim, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            alignSelf: 'center',
            top: '50%',
            marginTop: -60,
            width: 120,
            height: 120,
            borderRadius: 60,
            borderWidth: 3,
            borderColor: color,
            opacity: anim.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }),
            transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 2.8] }) }],
          }}
        />
      ))}
    </View>
  );
}

// ── Flying stumps for WICKET ──
function FlyingStumps() {
  const STUMPS = [
    { sx: -60, sy: -80, sr: '-135deg', left: '44%' },
    { sx: 10,  sy: -100, sr: '20deg',  left: '49%' },
    { sx: 65,  sy: -75,  sr: '150deg', left: '54%' },
  ];
  const anims = useRef(STUMPS.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    anims.forEach((anim, i) => {
      anim.setValue(0);
      Animated.timing(anim, {
        toValue: 1,
        duration: 700,
        delay: i * 50,
        useNativeDriver: true,
      }).start();
    });
  }, []);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {STUMPS.map((s, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            bottom: '38%',
            left: s.left as any,
            width: 4,
            height: 28,
            backgroundColor: '#d4a96a',
            borderRadius: 2,
            opacity: anims[i].interpolate({ inputRange: [0, 0.1, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: anims[i].interpolate({ inputRange: [0, 1], outputRange: [0, s.sy] }) },
              { translateX: anims[i].interpolate({ inputRange: [0, 1], outputRange: [0, s.sx] }) },
              { rotate: anims[i].interpolate({ inputRange: [0, 1], outputRange: ['0deg', s.sr] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

// ── Main event card ──
function EventCard({ event, animKey }: { event: EventType; animKey: number }) {
  const bgAnim = useRef(new Animated.Value(0)).current;
  const textAnim = useRef(new Animated.Value(0)).current;
  const subAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    bgAnim.setValue(0); textAnim.setValue(0); subAnim.setValue(0);
    Animated.sequence([
      Animated.parallel([
        Animated.timing(bgAnim, { toValue: 1, duration: 120, useNativeDriver: true }),
        Animated.spring(textAnim, { toValue: 1, tension: 120, friction: 6, useNativeDriver: true }),
      ]),
      Animated.delay(900),
      Animated.parallel([
        Animated.timing(bgAnim, { toValue: 0, duration: 280, useNativeDriver: true }),
        Animated.timing(textAnim, { toValue: 2, duration: 280, useNativeDriver: true }),
      ]),
    ]).start();

    Animated.sequence([
      Animated.delay(350),
      Animated.timing(subAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.delay(800),
      Animated.timing(subAnim, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start();
  }, [animKey]);

  const cfg = {
    SIX:    { label: 'SIX!',   sub: '✦ MAXIMUM ✦',  textColor: '#22c55e', subColor: '#86efac', bg: 'rgba(34,197,94,0.55)',   confettiColors: ['#22c55e','#facc15','#f97316','#3b82f6','#ec4899','#fff','#a78bfa'] },
    FOUR:   { label: 'FOUR!',  sub: '✦ BOUNDARY ✦', textColor: '#3b82f6', subColor: '#93c5fd', bg: 'rgba(59,130,246,0.55)',  confettiColors: ['#3b82f6','#facc15','#22c55e','#ec4899','#fff','#a78bfa','#f97316'] },
    WICKET: { label: 'OUT!',   sub: '✦ WICKET ✦',   textColor: '#ef4444', subColor: '#fca5a5', bg: 'rgba(220,38,38,0.6)',    confettiColors: [] },
    WIDE:   { label: 'WIDE',   sub: '✦ +1 EXTRA ✦', textColor: '#f59e0b', subColor: '#fde68a', bg: 'rgba(245,158,11,0.45)', confettiColors: [] },
  }[event!];

  if (!cfg) return null;

  const isSixOrFour = event === 'SIX' || event === 'FOUR';
  const ringColor = event === 'SIX' ? 'rgba(34,197,94,0.7)' : 'rgba(59,130,246,0.7)';

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        { opacity: bgAnim, backgroundColor: 'transparent' },
      ]}
      pointerEvents="none"
    >
      {/* BG radial-like overlay */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: cfg.bg }]} />

      {isSixOrFour && <Confetti colors={cfg.confettiColors} />}
      {isSixOrFour && <Rings color={ringColor} />}
      {event === 'WICKET' && <FlyingStumps />}

      {/* Center text */}
      <View style={s.center} pointerEvents="none">
        <Animated.Text
          style={[
            s.mainText,
            { color: cfg.textColor },
            {
              opacity: textAnim.interpolate({ inputRange: [0, 0.3, 1, 2], outputRange: [0, 1, 1, 0] }),
              transform: [
                { scale: textAnim.interpolate({ inputRange: [0, 0.5, 0.8, 1, 2], outputRange: [2.5, 0.9, 1.06, 1, 0.85] }) },
              ],
            },
          ]}
        >
          {cfg.label}
        </Animated.Text>

        {event === 'WIDE' && (
          <Animated.Text
            style={[
              s.wideArrow,
              {
                opacity: subAnim,
                transform: [{ scaleX: subAnim.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }],
              },
            ]}
          >
            ◀━━━━━━━━━━▶
          </Animated.Text>
        )}

        <Animated.Text
          style={[
            s.subText,
            { color: cfg.subColor },
            {
              opacity: subAnim,
              transform: [{ translateY: subAnim.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }],
            },
          ]}
        >
          {cfg.sub}
        </Animated.Text>
      </View>
    </Animated.View>
  );
}

export default function ScoreOverlay({ matchId }: { matchId: string }) {
  const [lastBalls, setLastBalls] = useState<string[]>([]);
  const prevLastBalls = useRef<string[]>([]);
  const [event, setEvent] = useState<EventType>(null);
  const [animKey, setAnimKey] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const socket = getMatchSocket(matchId);
    const onScore = (s: MatchScore) => setLastBalls(s.lastBalls ?? []);
    socket.on('score', onScore);
    return () => {
      socket.off('score', onScore);
      releaseMatchSocket(matchId);
    };
  }, [matchId]);

  useEffect(() => {
    const prev = prevLastBalls.current;
    const curr = lastBalls;
    const isNew =
      curr.length > 0 &&
      (curr.length !== prev.length || curr[curr.length - 1] !== prev[prev.length - 1]);

    if (isNew) {
      const latest = curr[curr.length - 1];
      const detected: EventType =
        latest === '6'  ? 'SIX' :
        latest === '4'  ? 'FOUR' :
        latest === 'W'  ? 'WICKET' :
        latest === 'WD' ? 'WIDE' : null;

      if (detected) {
        if (timerRef.current) clearTimeout(timerRef.current);
        setEvent(detected);
        setAnimKey((k) => k + 1);
        timerRef.current = setTimeout(() => setEvent(null), DURATION);
      }
    }
    prevLastBalls.current = curr;
  }, [lastBalls]);

  if (!event) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <EventCard event={event} animKey={animKey} />
    </View>
  );
}

const s = StyleSheet.create({
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  mainText: {
    fontFamily: 'System',
    fontSize: 80,
    fontWeight: '900',
    lineHeight: 80,
    letterSpacing: -2,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { width: 0, height: 4 },
    textShadowRadius: 16,
  },
  subText: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 5,
    textTransform: 'uppercase',
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
  },
  wideArrow: {
    fontSize: 22,
    color: '#fde68a',
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
  },
});
