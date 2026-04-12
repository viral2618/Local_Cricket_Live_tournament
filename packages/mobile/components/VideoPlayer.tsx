import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, Dimensions } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import ScoreOverlay from './ScoreOverlay';

export interface Stream {
  key: string;
  label: string;
  hls_url: string;
}

const { width: SW } = Dimensions.get('window');
// stretch = 15% of screen width on each side
const STRETCH = Math.round(SW * 0.15);
const HEADER_H = 56;

function isYouTube(url: string): boolean {
  return url.includes('youtube.com') || url.includes('youtu.be');
}

function getVideoId(url: string): string {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return v;
      if (u.pathname.startsWith('/live/')) return u.pathname.split('/live/')[1]?.split('?')[0] ?? '';
    } else if (u.hostname === 'youtu.be') {
      return u.pathname.slice(1).split('?')[0];
    }
  } catch {}
  return '';
}

const HIDE_YT_UI = `
(function() {
  var style = document.createElement('style');
  style.innerHTML = [
    'ytm-mobile-topbar-renderer,ytm-pivot-bar-renderer,ytm-bottom-bar-renderer,',
    '.mobile-topbar-renderer,#header,.header,#masthead,',
    'ytm-slim-video-metadata-renderer,ytm-watch-metadata,',
    'ytm-section-list-renderer,ytm-item-section-renderer,',
    'ytm-comment-section-renderer,ytm-related-chip-cloud-renderer,',
    '.watch-below-the-fold,#watch-below-the-fold,',
    'ytm-like-button-renderer,ytm-subscribe-button-renderer,',
    '.ytm-watch__action-buttons,.slim-video-action-bar,',
    '#tab-bar,.tab-bar,.pivot-bar,ytm-pivot-bar-item-renderer,',
    'ytm-app-bottom-bar-renderer,#navigation-bar,.navigation-bar,',
    '.open-app-banner,#open-app-banner,.smartapp-banner,',
    'ytm-app-bar-renderer,.interstitial-wrapper,',
    'ytm-watch-app-promo-renderer,.ytp-chrome-top,',
    '.ytp-title,.ytp-watermark,.ytp-share-button,',
    '.ytp-gradient-bottom,[data-layer="4"]',
    '{display:none!important}',
    'body,html{overflow:hidden!important;margin:0!important;padding:0!important;background:#000!important}',
    'video{position:fixed!important;top:0!important;left:0!important;',
    'width:100vw!important;height:100vh!important;',
    'object-fit:fill!important;background:#000!important;z-index:9999!important}'
  ].join('');
  document.head.appendChild(style);

  function run() {
    [
      'ytm-mobile-topbar-renderer','ytm-pivot-bar-renderer',
      'ytm-bottom-bar-renderer','.mobile-topbar-renderer',
      '#header','#masthead','ytm-slim-video-metadata-renderer',
      'ytm-watch-metadata','ytm-section-list-renderer',
      '.watch-below-the-fold','#watch-below-the-fold',
      'ytm-like-button-renderer','ytm-subscribe-button-renderer',
      '#tab-bar','.tab-bar','.pivot-bar','ytm-app-bottom-bar-renderer',
      '.open-app-banner','#open-app-banner','.smartapp-banner',
      'ytm-app-bar-renderer','ytm-watch-app-promo-renderer',
      '.ytp-chrome-top','[data-layer="4"]'
    ].forEach(function(sel) {
      document.querySelectorAll(sel).forEach(function(el) {
        el.style.cssText = 'display:none!important';
      });
    });
    var video = document.querySelector('video');
    if (video) {
      video.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;object-fit:fill;background:#000;z-index:9999';
      if (video.paused) video.play();
    }
    window.scrollTo(0, 0);
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';
  }

  setInterval(run, 200);
  document.addEventListener('DOMContentLoaded', run);
})();
true;
`;

function NativePlayer({ url, onError }: { url: string; onError: () => void }) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = false;
    p.play();
  });

  useEffect(() => {
    const sub = player.addListener('statusChange', (e: any) => {
      if (e.status === 'error') onError();
    });
    return () => sub.remove();
  }, [player]);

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

function YouTubePlayer({ url }: { url: string }) {
  const videoId = getVideoId(url);
  const mobileUrl = `https://m.youtube.com/watch?v=${videoId}&autoplay=1`;

  return (
    // Outer clips the header bar off screen
    <View style={s.ytClip}>
      {/* Push WebView up by 56 to hide the ~56px YouTube top bar */}
      <View style={s.ytShift}>
        <WebView
          source={{
            uri: mobileUrl,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Mobile Safari/537.36',
            },
          }}
          style={StyleSheet.absoluteFill}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          javaScriptEnabled
          allowsFullscreenVideo
          domStorageEnabled
          injectedJavaScriptBeforeContentLoaded={HIDE_YT_UI}
          injectedJavaScript={HIDE_YT_UI}
          scrollEnabled={false}
          onMessage={() => {}}
          startInLoadingState
          renderLoading={() => (
            <View style={[StyleSheet.absoluteFill, s.center]}>
              <ActivityIndicator color="#ef4444" size="large" />
              <Text style={s.statusText}>Loading stream...</Text>
            </View>
          )}
        />
      </View>
      <View style={s.badge} pointerEvents="none">
        <View style={s.badgeDot} />
        <Text style={s.badgeText}>LIVE</Text>
      </View>
    </View>
  );
}

interface Props {
  streams: Stream[];
  matchId?: string;
}

export default function VideoPlayer({ streams, matchId }: Props) {
  const [activeCam, setActiveCam] = useState(streams[0]?.key ?? '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (streams.length > 0) { setActiveCam(streams[0].key); setError(null); }
  }, [streams]);

  const activeStream = streams.find((s) => s.key === activeCam) ?? streams[0];
  const rawUrl = activeStream?.hls_url ?? '';
  const isYT = isYouTube(rawUrl);

  return (
    <View style={s.wrapper}>
      {!rawUrl ? (
        <View style={s.center}>
          <Ionicons name="videocam-off-outline" size={28} color="#334155" />
          <Text style={s.statusText}>No stream available</Text>
        </View>
      ) : error ? (
        <View style={s.center}>
          <Ionicons name="alert-circle-outline" size={32} color="#ef4444" />
          <Text style={s.statusText}>Stream unavailable</Text>
          <TouchableOpacity style={s.retryBtn} onPress={() => setError(null)}>
            <Text style={s.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : isYT ? (
        <YouTubePlayer key={rawUrl} url={rawUrl} />
      ) : (
        <NativePlayer key={rawUrl} url={rawUrl} onError={() => setError('Stream failed to load')} />
      )}

      {matchId && (
        <View style={s.overlayLayer} pointerEvents="none">
          <ScoreOverlay matchId={matchId} />
        </View>
      )}

      {!isYT && rawUrl && !error && (
        <View style={s.badge} pointerEvents="none">
          <View style={s.badgeDot} />
          <Text style={s.badgeText}>LIVE</Text>
        </View>
      )}

      {streams.length > 1 && (
        <View style={s.camBar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.camScroll}>
            {streams.map((stream) => (
              <TouchableOpacity
                key={stream.key}
                onPress={() => { setActiveCam(stream.key); setError(null); }}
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
  // Clips the YouTube header bar
  ytClip: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  // Shifts WebView up so header goes off screen, adds same height at bottom to compensate
  ytShift: { position: 'absolute', top: -HEADER_H, left: -STRETCH, right: -STRETCH, bottom: -HEADER_H },
  overlayLayer: { ...StyleSheet.absoluteFillObject, zIndex: 20 },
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
