import { useEffect, useRef, useState, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, PanResponder, Dimensions, Animated } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import ScoreOverlay from './ScoreOverlay';

const DEMO_STREAM = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
const { width: SCREEN_W } = Dimensions.get('window');
const BAR_H = 3;
const THUMB_SIZE = 14;
const SEEK_BACK_SECS = 30; // how far back slider can go (seconds)

export default function VideoPlayer({ streamUrl, matchId }: { streamUrl: string | null; matchId?: string }) {
  const [useDemo, setUseDemo] = useState(false);
  const activeUrl = streamUrl ?? (useDemo ? DEMO_STREAM : '');

  const player = useVideoPlayer(activeUrl, (p) => {
    p.loop = false;
    if (activeUrl) p.play();
  });

  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [isLiveEdge, setIsLiveEdge] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [dragPos, setDragPos] = useState(0);
  const barRef = useRef<View>(null);
  const barX = useRef(0);
  const barWidth = useRef(SCREEN_W);
  const thumbAnim = useRef(new Animated.Value(0)).current;

  // Poll position every second
  useEffect(() => {
    if (!activeUrl) return;
    const interval = setInterval(() => {
      if (dragging) return;
      const dur = player.duration ?? 0;
      const pos = player.currentTime ?? 0;
      setDuration(dur);
      setPosition(pos);
      // consider "live edge" if within 3s of end
      setIsLiveEdge(dur > 0 ? dur - pos < 3 : true);
    }, 1000);
    return () => clearInterval(interval);
  }, [activeUrl, dragging]);

  const progress = duration > 0 ? Math.min(position / duration, 1) : (isLiveEdge ? 1 : 0);

  // Animate thumb position
  useEffect(() => {
    Animated.timing(thumbAnim, {
      toValue: dragging ? dragPos : progress,
      duration: dragging ? 0 : 300,
      useNativeDriver: false,
    }).start();
  }, [progress, dragging, dragPos]);

  const seekToLive = () => {
    if (duration > 0) {
      player.currentTime = duration;
      setIsLiveEdge(true);
    }
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        setDragging(true);
        const raw = (e.nativeEvent.pageX - barX.current) / barWidth.current;
        const clamped = Math.max(0, Math.min(1, raw));
        setDragPos(clamped);
      },
      onPanResponderMove: (e) => {
        const raw = (e.nativeEvent.pageX - barX.current) / barWidth.current;
        const clamped = Math.max(0, Math.min(1, raw));
        setDragPos(clamped);
      },
      onPanResponderRelease: (e) => {
        const raw = (e.nativeEvent.pageX - barX.current) / barWidth.current;
        const clamped = Math.max(0, Math.min(1, raw));
        setDragging(false);
        if (duration > 0) {
          const seekTo = clamped * duration;
          player.currentTime = seekTo;
          setPosition(seekTo);
          setIsLiveEdge(duration - seekTo < 3);
        }
      },
    })
  ).current;

  if (!streamUrl && !useDemo) {
    return (
      <View style={s.placeholder}>
        <Ionicons name="videocam-off-outline" size={32} color="#334155" />
        <Text style={s.placeholderTitle}>Stream abhi available nahi</Text>
        <Text style={s.placeholderSub}>Webcam issue resolve ho raha hai</Text>
        <TouchableOpacity style={s.demoBtn} onPress={() => setUseDemo(true)}>
          <Ionicons name="play-circle-outline" size={16} color="#0f172a" />
          <Text style={s.demoBtnText}>Demo Stream Dekho</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const displayProgress = dragging ? dragPos : progress;

  return (
    <View style={s.wrapper}>
      <VideoView
        player={player}
        style={s.video}
        nativeControls={false}
        allowsFullscreen={false}
        allowsPictureInPicture={false}
      />

      {/* Score + event overlay — zIndex 20 so it's above video */}
      {matchId && (
        <View style={s.overlayLayer}>
          <ScoreOverlay matchId={matchId} />
        </View>
      )}

      {/* LIVE / DEMO badge */}
      <View style={s.badge}>
        <View style={[s.badgeDot, { backgroundColor: streamUrl ? '#ef4444' : '#f59e0b' }]} />
        <Text style={[s.badgeText, { color: streamUrl ? '#ef4444' : '#f59e0b' }]}>
          {streamUrl ? 'LIVE' : 'DEMO'}
        </Text>
      </View>

      {/* Go to live button — only show when behind live */}
      {!isLiveEdge && (
        <TouchableOpacity style={s.goLiveBtn} onPress={seekToLive}>
          <Ionicons name="radio" size={12} color="#fff" />
          <Text style={s.goLiveText}>GO LIVE</Text>
        </TouchableOpacity>
      )}

      {/* Bottom progress bar + timeline */}
      <View style={s.bottomBar}>
        {/* Time labels */}
        <View style={s.timeRow}>
          <Text style={s.timeText}>
            {duration > 0 ? formatTime(displayProgress * duration) : '--:--'}
          </Text>
          <Text style={[s.timeText, isLiveEdge && !dragging && s.liveTimeText]}>
            {isLiveEdge && !dragging ? '● LIVE' : formatTime(duration)}
          </Text>
        </View>

        {/* Slider track */}
        <View
          ref={barRef}
          onLayout={(e) => {
            barWidth.current = e.nativeEvent.layout.width;
            barRef.current?.measure((x, y, w, h, px) => { barX.current = px; });
          }}
          style={s.trackWrap}
          {...panResponder.panHandlers}
          hitSlop={{ top: 12, bottom: 12 }}
        >
          {/* Track bg */}
          <View style={s.trackBg} />
          {/* Filled */}
          <View style={[s.trackFill, { width: `${displayProgress * 100}%` }]} />
          {/* Thumb */}
          <Animated.View
            style={[
              s.thumb,
              {
                left: thumbAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-(THUMB_SIZE / 2), barWidth.current - THUMB_SIZE / 2],
                }),
                transform: [{ scale: dragging ? 1.4 : 1 }],
              },
            ]}
          />
        </View>
      </View>
    </View>
  );
}

function formatTime(secs: number) {
  const s = Math.floor(secs % 60);
  const m = Math.floor(secs / 60) % 60;
  const h = Math.floor(secs / 3600);
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}
function pad(n: number) { return n.toString().padStart(2, '0'); }

const s = StyleSheet.create({
  wrapper: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000', overflow: 'hidden' },
  video: { ...StyleSheet.absoluteFillObject },
  overlayLayer: { ...StyleSheet.absoluteFillObject, zIndex: 20 },
  placeholder: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#0a0f1a', alignItems: 'center', justifyContent: 'center', gap: 6 },
  placeholderTitle: { color: '#94a3b8', fontSize: 14, fontWeight: '600', marginTop: 4 },
  placeholderSub: { color: '#475569', fontSize: 12 },
  demoBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#22c55e', paddingHorizontal: 16, paddingVertical: 9, borderRadius: 20, marginTop: 10 },
  demoBtnText: { color: '#0f172a', fontWeight: '700', fontSize: 13 },

  badge: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 20 },
  badgeDot: { width: 6, height: 6, borderRadius: 3 },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },

  goLiveBtn: { position: 'absolute', top: 10, right: 10, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#ef4444', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20 },
  goLiveText: { color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },

  bottomBar: { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 12, paddingBottom: 8 },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  timeText: { color: 'rgba(255,255,255,0.5)', fontSize: 10 },
  liveTimeText: { color: '#ef4444', fontWeight: '700' },

  trackWrap: { height: THUMB_SIZE, justifyContent: 'center' },
  trackBg: { position: 'absolute', left: 0, right: 0, height: BAR_H, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: BAR_H },
  trackFill: { position: 'absolute', left: 0, height: BAR_H, backgroundColor: '#ef4444', borderRadius: BAR_H },
  thumb: { position: 'absolute', width: THUMB_SIZE, height: THUMB_SIZE, borderRadius: THUMB_SIZE / 2, backgroundColor: '#fff', top: 0 },
});
