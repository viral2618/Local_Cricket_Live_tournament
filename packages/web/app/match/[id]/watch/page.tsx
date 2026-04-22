'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Stream } from '@/components/VideoPlayer';
import { useLiveScore } from '@/hooks/useLiveScore';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import WatchNavbar from '@/components/WatchNavbar';
import WatchVideoSection from '@/components/WatchVideoSection';
import WatchChatSection from '@/components/WatchChatSection';

interface AdItem { id: string; title: string; image_url: string; link_url: string | null; }
interface Match { id: string; title: string; venue: string; status: string; streaming_enabled: boolean; }

const TEST_STREAMS: Stream[] = [
  { key: 'test1', label: 'Demo Stream 1', hls_url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8' },
  { key: 'test2', label: 'Demo Stream 2', hls_url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_16x9/bipbop_16x9_variant.m3u8' },
];

export default function WatchPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, _hasHydrated } = useAuthStore();

  const [streams, setStreams] = useState<Stream[]>([]);
  const [match, setMatch] = useState<Match | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewerCount, setViewerCount] = useState<number | null>(null);
  const [hasRealStream, setHasRealStream] = useState(false);
  const [chatReady, setChatReady] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [streamReloadKey, setStreamReloadKey] = useState(0);

  const adKey = `ad_break_${id}`;
  const [adBreak, setAdBreak] = useState(() => {
    if (typeof window === 'undefined') return false;
    return sessionStorage.getItem(adKey) === '1';
  });
  const [adList, setAdList] = useState<AdItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try { return JSON.parse(sessionStorage.getItem(`${adKey}_list`) || '[]'); } catch { return []; }
  });

  // Load streams + match
  useEffect(() => {
    Promise.all([
      apiFetch(`/api/streams/${id}`).catch(() => []),
      apiFetch(`/api/matches/${id}`).catch(() => null),
    ]).then(([streamData, matchData]) => {
      if (Array.isArray(streamData) && streamData.length > 0) {
        // Ensure unique keys by appending index if duplicates exist
        const uniqueStreams = streamData.map((s: any, idx: number) => ({
          key: `${s.rtmp_key || s.id}-${idx}`,
          label: s.camera_name,
          hls_url: s.hls_url,
        }));
        setStreams(uniqueStreams);
        setHasRealStream(true);
      } else {
        setStreams(TEST_STREAMS);
        setHasRealStream(false);
      }
      setMatch(matchData);
    }).finally(() => { setLoading(false); setChatReady(true); });

    return () => {
      document.querySelectorAll('video, audio').forEach((el) => {
        const media = el as HTMLMediaElement;
        media.pause(); media.src = ''; media.load();
      });
    };
  }, [id]);

  // Socket — stream reload + ad break
  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const { io } = require('socket.io-client');
    const socket = io(API, { transports: ['websocket'] });
    socket.on('connect', () => socket.emit('join:match', id));
    socket.on('stream:reload', () => setStreamReloadKey(k => k + 1));
    socket.on('ad:break', ({ isActive, ads }: { isActive: boolean; ads: AdItem[] }) => {
      setAdBreak(isActive);
      if (isActive && ads?.length) {
        setAdList(ads);
        sessionStorage.setItem(adKey, '1');
        sessionStorage.setItem(`${adKey}_list`, JSON.stringify(ads));
      } else {
        setAdList([]);
        sessionStorage.removeItem(adKey);
        sessionStorage.removeItem(`${adKey}_list`);
      }
    });
    return () => socket.disconnect();
  }, [id]);

  const score = useLiveScore(id);
  const teamA = match?.title?.split(' vs ')[0] || 'Team A';
  const teamB = match?.title?.split(' vs ')[1] || 'Team B';

  const matchEnded = score?.inning === 2 && score?.target !== null && (
    score.runs >= score.target || score.wickets >= 10 || score.overs >= score.totalOvers
  );

  return (
    <div className="min-h-screen bg-[#08080f] text-white flex flex-col">

      <WatchNavbar
        matchId={id}
        matchTitle={match?.title ?? null}
        hasRealStream={hasRealStream}
        viewerCount={viewerCount}
        showChat={showChat}
        isAdmin={!!(_hasHydrated && user?.role === 'admin')}
        onToggleChat={() => setShowChat(v => !v)}
      />

      <div className="flex-1 flex flex-col lg:flex-row max-w-[1600px] w-full mx-auto">

        <WatchVideoSection
          matchId={id}
          matchTitle={match?.title || 'Live Match'}
          matchVenue={match?.venue}
          streams={streams}
          hasRealStream={hasRealStream}
          loading={loading}
          streamingEnabled={match?.streaming_enabled ?? true}
          streamReloadKey={streamReloadKey}
          adBreak={adBreak}
          adList={adList}
          viewerCount={viewerCount}
          score={score}
          matchEnded={!!matchEnded}
          teamA={teamA}
          teamB={teamB}
        />

        <WatchChatSection
          matchId={id}
          show={showChat}
          chatReady={chatReady}
          onViewerCount={setViewerCount}
        />
      </div>
    </div>
  );
}
