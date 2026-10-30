'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Stream } from '@/components/VideoPlayer';
import { useLiveScore } from '@/hooks/useLiveScore';
import { useChatMessages } from '@/hooks/useChatMessages';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { appSocket } from '@/lib/appSocket';
import { trialExpired } from '@/lib/trial';
import WatchVideoSection from '@/components/WatchVideoSection';
import WatchChatSection from '@/components/WatchChatSection';
import CommentaryOverlay from '@/components/CommentaryOverlay';
import { TrialGateOverlay } from '@/components/TrialBanner';

interface AdItem { id: string; title: string; image_url: string; link_url: string | null; }
interface Match { id: string; title: string; venue: string; status: string; streaming_enabled: boolean; }

const TEST_STREAMS: Stream[] = [
  { key: 'test1', label: 'Demo Stream 1', hls_url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8' },
  { key: 'test2', label: 'Demo Stream 2', hls_url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_16x9/bipbop_16x9_variant.m3u8' },
];

export type WatchTab = 'score' | 'chat' | 'history' | 'report';

export default function WatchPage() {
  const { id } = useParams<{ id: string }>();
  const { user, _hasHydrated } = useAuthStore();

  const [streams, setStreams] = useState<Stream[]>([]);
  const [match, setMatch] = useState<Match | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewerCount, setViewerCount] = useState<number | null>(null);
  const [hasRealStream, setHasRealStream] = useState(false);
  const [chatReady, setChatReady] = useState(false);
  const [streamReloadKey, setStreamReloadKey] = useState(0);
  const [activeTab, setActiveTab] = useState<WatchTab>('score');

  const adKey = `ad_break_${id}`;
  const [adBreak, setAdBreak] = useState(() => {
    if (typeof window === 'undefined') return false;
    return sessionStorage.getItem(adKey) === '1';
  });
  const [adList, setAdList] = useState<AdItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try { return JSON.parse(sessionStorage.getItem(`${adKey}_list`) || '[]'); } catch { return []; }
  });

  useEffect(() => {
    Promise.all([
      apiFetch(`/api/streams/${id}`).catch(() => []),
      apiFetch(`/api/matches/${id}`).catch(() => null),
    ]).then(([streamData, matchData]) => {
      if (Array.isArray(streamData) && streamData.length > 0) {
        const uniqueStreams = streamData.map((s: any, idx: number) => ({
          key: `${s.rtmp_key || s.id}-${idx}`,
          label: s.camera_name,
          hls_url: s.hls_url,
          cameraKey: s.rtmp_key || '',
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

  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const socket = appSocket(API);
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
    return () => { socket.disconnect(); };
  }, [id]);

  const score = useLiveScore(id);
  const { messages: chatMessages, connected: chatConnected, sendMessage: sendChatMessage } = useChatMessages(id, setViewerCount);
  const teamA = match?.title?.split(' vs ')[0] || 'Team A';
  const teamB = match?.title?.split(' vs ')[1] || 'Team B';

  const matchEnded = score?.inning === 2 && score?.target !== null && (
    score.runs >= score.target || score.wickets >= 10 || score.overs >= score.totalOvers
  );

  /* soft trial gate: free pass over and not signed in -> wall instead of the player */
  if (_hasHydrated) {
    const { isAuthenticated } = useAuthStore.getState();
    if (!isAuthenticated() && trialExpired()) return <TrialGateOverlay />;
  }

  return (
    <div className="h-screen flex flex-col" style={{ background: 'var(--gc-bg)' }}>
      {/* One header only: WatchVideoSection draws the match header, so the
          old WatchNavbar is not rendered here. */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">

        {/* Left — video + content */}
        <div className="flex-1 flex flex-col min-w-0 lg:overflow-y-auto">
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
            activeTab={activeTab}
            onTabChange={setActiveTab}
            chatReady={chatReady}
            onViewerCount={setViewerCount}
            chatMessages={chatMessages}
            chatConnected={chatConnected}
            onChatSend={sendChatMessage}
          />
        </div>

        <CommentaryOverlay matchId={id} />

      {/* right rail chat, desktop only */}
        <div className="hidden lg:flex flex-col w-[320px] xl:w-[340px] flex-shrink-0 border-l border-[var(--gc-border)] bg-[var(--gc-bg)] min-h-0">
          <WatchChatSection
            chatMessages={chatMessages}
            chatConnected={chatConnected}
            onChatSend={sendChatMessage}
          />
        </div>
      </div>
    </div>
  );
}
