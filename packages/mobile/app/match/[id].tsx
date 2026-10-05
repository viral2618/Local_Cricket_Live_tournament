import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity, StatusBar } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useLiveScore } from '@/hooks/useLiveScore';
import { getStreams, getMatches } from '@/lib/api';
import { Stream } from '@/components/VideoPlayer';
import ScoreCard from '@/components/ScoreCard';
import VideoPlayer from '@/components/VideoPlayer';
import LiveChat from '@/components/LiveChat';

type Tab = 'score' | 'chat';

interface Match {
  id: string; title: string; team_home: string; team_away: string;
  venue: string; status: string; match_date: string;
}

export default function MatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { score, viewers } = useLiveScore(id);
  const [streams, setStreams] = useState<Stream[]>([]);
  const [streamLoading, setStreamLoading] = useState(true);
  const [match, setMatch] = useState<Match | null>(null);
  const [tab, setTab] = useState<Tab>('score');

  useEffect(() => {
    getStreams(id)
      .then(({ data }) => {
        if (Array.isArray(data) && data.length > 0) {
          setStreams(data.map((s: any, i: number) => ({ key: s.id || `${s.rtmp_key || 'stream'}_${i}`, label: s.camera_name, hls_url: s.hls_url })));
        } else if (data?.hls_url) {
          setStreams([{ key: 'main', label: 'Main Camera', hls_url: data.hls_url }]);
        } else {
          setStreams([]);
        }
      })
      .catch(() => setStreams([]))
      .finally(() => setStreamLoading(false));

    getMatches().then(({ data }) => {
      const found = data.find((m: Match) => m.id === id);
      if (found) setMatch(found);
    }).catch(() => { });
  }, [id]);

  const isLive = match?.status === 'live';

  return (
    <View style={s.container}>
      <StatusBar barStyle="light-content" backgroundColor="#1f1b18" />

      {/* Custom header */}
      <View style={s.topBar}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#f3ece0" />
        </TouchableOpacity>
        <View style={s.topBarCenter}>
          <Text style={s.topBarTitle} numberOfLines={1}>
            {match
              ? (match.team_home && match.team_away
                  ? `${match.team_home} vs ${match.team_away}`
                  : match.title)
              : 'Match'}
          </Text>
          {match?.venue ? (
            <View style={s.venueRow}>
              <Ionicons name="location-outline" size={11} color="#8b8073" />
              <Text style={s.topBarSub} numberOfLines={1}>{match.venue}</Text>
            </View>
          ) : null}
        </View>
        {isLive && (
          <View style={s.liveTag}>
            <View style={s.liveDot} />
            <Text style={s.liveTagText}>LIVE</Text>
          </View>
        )}
      </View>

      {/* Video player */}
      <View style={s.videoWrap}>
        {streamLoading
          ? <View style={s.videoPlaceholder}><ActivityIndicator color="#4f8a5b" /></View>
          : <VideoPlayer streams={streams} matchId={id} />
        }
      </View>

      {/* Viewers bar */}
      <View style={s.viewerBar}>
        <View style={s.viewerLeft}>
          <View style={s.viewerDot} />
          <Ionicons name="eye-outline" size={13} color="#b8ac9c" />
          <Text style={s.viewerText}>{viewers} watching</Text>
        </View>
        {score && (
          <Text style={s.miniScore}>
            {score.battingTeam} {score.runs}/{score.wickets} ({score.overs} ov)
          </Text>
        )}
      </View>

      {/* Tabs - screenshot style: Live, Match Feed, Highlights, Play-by-play */}
      <View style={s.tabRow}>
        {(['score', 'chat'] as Tab[]).map((t) => (
          <TouchableOpacity
            key={t}
            style={[s.tabBtn, tab === t && s.tabBtnActive]}
            onPress={() => setTab(t)}
          >
            <Text style={[s.tabText, tab === t && s.tabTextActive]}>
              {t === 'score' ? 'Live' : 'Match Feed'}
            </Text>
          </TouchableOpacity>
        ))}
        <View style={s.tabBtn}><Text style={s.tabText}>Highlights</Text></View>
        <View style={s.tabBtn}><Text style={s.tabText}>Play-by</Text></View>
      </View>

      {/* Tab content */}
      {tab === 'score' ? (
        <ScrollView style={s.scroll} contentContainerStyle={{ paddingBottom: 24 }}>
          {score
            ? <ScoreCard score={score} />
            : (
              <View style={s.noScore}>
                <Ionicons name="time-outline" size={40} color="#4c4239" />
                <Text style={s.noScoreTitle}>Waiting for live score</Text>
                <Text style={s.noScoreSub}>Score will appear once the match starts</Text>
              </View>
            )
          }
        </ScrollView>
      ) : (
        <View style={s.chatWrap}>
          <LiveChat matchId={id} />
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1f1b18' },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, gap: 10 },
  backBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#3a332d', alignItems: 'center', justifyContent: 'center' },
  topBarCenter: { flex: 1 },
  topBarTitle: { color: '#f3ece0', fontSize: 15, fontWeight: '700' },
  venueRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 1 },
  topBarSub: { color: '#8b8073', fontSize: 11 },
  liveTag: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#b23a27', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, gap: 4 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#fff' },
  liveTagText: { color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  videoWrap: { width: '100%' },
  videoPlaceholder: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#1a1613', alignItems: 'center', justifyContent: 'center' },
  viewerBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8 },
  viewerLeft: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  viewerDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#b23a27' },
  viewerText: { color: '#b8ac9c', fontSize: 12 },
  miniScore: { color: '#4f8a5b', fontSize: 12, fontWeight: '700' },
  tabRow: { flexDirection: 'row', marginHorizontal: 0, marginBottom: 4, backgroundColor: '#1f1b18', borderBottomWidth: 1, borderBottomColor: '#3a332d', paddingHorizontal: 12 },
  tabBtn: { paddingVertical: 12, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  tabBtnActive: { borderBottomWidth: 2, borderBottomColor: '#d9a441' },
  tabText: { color: '#8b8073', fontSize: 13, fontWeight: '600' },
  tabTextActive: { color: '#f3ece0', fontWeight: '800' },
  scroll: { flex: 1 },
  chatWrap: { flex: 1 },
  noScore: { margin: 16, backgroundColor: '#3a332d', borderRadius: 16, padding: 32, alignItems: 'center', gap: 8 },
  noScoreTitle: { color: '#f3ece0', fontSize: 16, fontWeight: '700' },
  noScoreSub: { color: '#8b8073', fontSize: 13, textAlign: 'center' },
});
