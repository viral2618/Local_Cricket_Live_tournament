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
          setStreams(data.map((s: any) => ({ key: s.rtmp_key || s.id, label: s.camera_name, hls_url: s.hls_url })));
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
      <StatusBar barStyle="light-content" backgroundColor="#0f172a" />

      {/* Custom header */}
      <View style={s.topBar}>
        <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#f8fafc" />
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
              <Ionicons name="location-outline" size={11} color="#64748b" />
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
          ? <View style={s.videoPlaceholder}><ActivityIndicator color="#22c55e" /></View>
          : <VideoPlayer streams={streams} matchId={id} />
        }
      </View>

      {/* Viewers bar */}
      <View style={s.viewerBar}>
        <View style={s.viewerLeft}>
          <View style={s.viewerDot} />
          <Ionicons name="eye-outline" size={13} color="#94a3b8" />
          <Text style={s.viewerText}>{viewers} watching</Text>
        </View>
        {score && (
          <Text style={s.miniScore}>
            {score.battingTeam} {score.runs}/{score.wickets} ({score.overs} ov)
          </Text>
        )}
      </View>

      {/* Tabs */}
      <View style={s.tabRow}>
        <TouchableOpacity style={[s.tabBtn, tab === 'score' && s.tabBtnActive]} onPress={() => setTab('score')}>
          <Ionicons name="stats-chart" size={14} color={tab === 'score' ? '#f8fafc' : '#64748b'} />
          <Text style={[s.tabText, tab === 'score' && s.tabTextActive]}>Scorecard</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[s.tabBtn, tab === 'chat' && s.tabBtnActive]} onPress={() => setTab('chat')}>
          <Ionicons name="chatbubbles-outline" size={14} color={tab === 'chat' ? '#f8fafc' : '#64748b'} />
          <Text style={[s.tabText, tab === 'chat' && s.tabTextActive]}>Live Chat</Text>
        </TouchableOpacity>
      </View>

      {/* Tab content */}
      {tab === 'score' ? (
        <ScrollView style={s.scroll} contentContainerStyle={{ paddingBottom: 24 }}>
          {score
            ? <ScoreCard score={score} />
            : (
              <View style={s.noScore}>
                <Ionicons name="time-outline" size={40} color="#334155" />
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
  container: { flex: 1, backgroundColor: '#0f172a' },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, gap: 10 },
  backBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#1e293b', alignItems: 'center', justifyContent: 'center' },
  topBarCenter: { flex: 1 },
  topBarTitle: { color: '#f8fafc', fontSize: 15, fontWeight: '700' },
  venueRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 1 },
  topBarSub: { color: '#64748b', fontSize: 11 },
  liveTag: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#dc2626', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, gap: 4 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#fff' },
  liveTagText: { color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  videoWrap: { width: '100%' },
  videoPlaceholder: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#0a0f1a', alignItems: 'center', justifyContent: 'center' },
  viewerBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8 },
  viewerLeft: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  viewerDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#dc2626' },
  viewerText: { color: '#94a3b8', fontSize: 12 },
  miniScore: { color: '#22c55e', fontSize: 12, fontWeight: '700' },
  tabRow: { flexDirection: 'row', marginHorizontal: 12, marginBottom: 4, backgroundColor: '#1e293b', borderRadius: 10, padding: 3 },
  tabBtn: { flex: 1, paddingVertical: 9, borderRadius: 8, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 5 },
  tabBtnActive: { backgroundColor: '#0f172a' },
  tabText: { color: '#64748b', fontSize: 13, fontWeight: '700' },
  tabTextActive: { color: '#f8fafc' },
  scroll: { flex: 1 },
  chatWrap: { flex: 1 },
  noScore: { margin: 16, backgroundColor: '#1e293b', borderRadius: 16, padding: 32, alignItems: 'center', gap: 8 },
  noScoreTitle: { color: '#f8fafc', fontSize: 16, fontWeight: '700' },
  noScoreSub: { color: '#64748b', fontSize: 13, textAlign: 'center' },
});
