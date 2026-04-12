import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import ScoreOverlay from './ScoreOverlay';

export interface Stream {
  key: string;
  label: string;
  hls_url: string;
}

const API = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';

function isYouTube(url: string) {
  return url.includes('youtube.com') || url.includes('youtu.be');
}

// Fetches real stream URL from backend for YouTube links
async function resolveStreamUrl(url: string): Promise<string> {
  if (!isYouTube(url)) return url;
  const res = await fetch(`${API}/api/streams/yt-proxy?url=${encodeURIComponent(url)}`);
  if (!res.ok) throw new Error('Failed to resolve YouTube URL');
  const data = await res.json();
  return data.url;
}

// Native HLS/MP4 player — remounts on url change via key
function NativePlayer({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = false;
    p.play();
  });
  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      nativeControls={false}
      allowsFullscreen={false}
      allowsPictureInPicture={false}
    />
  );
}

interface Props {
  streams: Stream[];
  matchId?: string;
}

export default function VideoPlayer({ streams, matchId }: Props) {
  const [activeCam, setActiveCam] = useState(streams[0]?.key ?? '');
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset to first cam when streams load
  useEffect(() => {
    if (streams.length > 0) setActiveCam(streams[0].key);
  }, [streams]);

  const activeStream = streams.find((s) => s.key === activeCam) ?? streams[0];
  const rawUrl = activeStream?.hls_url ?? '';

  // Resolve URL whenever active stream changes
  useEffect(() => {
    if (!rawUrl) { setResolvedUrl(null); return; }
    setResolving(true);
    setError(null);
    setResolvedUrl(null);
    resolveStreamUrl(rawUrl)
      .then(setResolvedUrl)
      .catch((e) => setError(e.message))
      .finally(() => setResolving(false));
  }, [rawUrl]);

  return (
    <View style={s.wrapper}>

      {/* Player */}
      {resolving ? (
        <View style={s.center}>
          <ActivityIndicator color="#ef4444" size="large" />
          <Text style={s.statusText}>Loading stream...</Text>
        </View>
      ) : error ? (
        <View style={s.center}>
          <Ionicons name="alert-circle-outline" size={32} color="#ef4444" />
          <Text style={s.statusText}>Stream unavailable</Text>
          <TouchableOpacity style={s.retryBtn} onPress={() => {
            setResolving(true); setError(null);
            resolveStreamUrl(rawUrl).then(setResolvedUrl).catch((e) => setError(e.message)).finally(() => setResolving(false));
          }}>
            <Text style={s.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : resolvedUrl ? (
        <NativePlayer key={resolvedUrl} url={resolvedUrl} />
      ) : (
        <View style={s.center}>
          <Ionicons name="videocam-off-outline" size={28} color="#334155" />
          <Text style={s.statusText}>No stream available</Text>
        </View>
      )}

      {/* Score overlay */}
      {matchId && (
        <View style={s.overlayLayer}>
          <ScoreOverlay matchId={matchId} />
        </View>
      )}

      {/* LIVE badge */}
      {resolvedUrl && !resolving && (
        <View style={s.badge}>
          <View style={s.badgeDot} />
          <Text style={s.badgeText}>LIVE</Text>
        </View>
      )}

      {/* Camera switcher */}
      {streams.length > 1 && (
        <View style={s.camBar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.camScroll}>
            {streams.map((stream) => (
              <TouchableOpacity
                key={stream.key}
                onPress={() => setActiveCam(stream.key)}
                style={[s.camBtn, activeCam === stream.key && s.camBtnActive]}
              >
                <Ionicons name="videocam" size={11} color={activeCam === stream.key ? '#fff' : '#64748b'} />
                <Text style={[s.camText, activeCam === stream.key && s.camTextActive]}>{stream.label}</Text>
                {activeCam === stream.key && <View style={s.camDot} />}
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrapper: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000', overflow: 'hidden' },
  overlayLayer: { ...StyleSheet.absoluteFillObject, zIndex: 20, pointerEvents: 'none' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  statusText: { color: '#64748b', fontSize: 13 },
  retryBtn: { marginTop: 4, paddingHorizontal: 20, paddingVertical: 8, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 20 },
  retryText: { color: '#fff', fontSize: 13, fontWeight: '600' },

  badge: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 20, zIndex: 25 },
  badgeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#ef4444' },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 1, color: '#ef4444' },

  camBar: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.80)', zIndex: 25 },
  camScroll: { flexDirection: 'row', paddingHorizontal: 8, paddingVertical: 6, gap: 6 },
  camBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.08)' },
  camBtnActive: { backgroundColor: 'rgba(255,255,255,0.20)' },
  camText: { color: '#64748b', fontSize: 11, fontWeight: '700' },
  camTextActive: { color: '#fff' },
  camDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#ef4444' },
});
