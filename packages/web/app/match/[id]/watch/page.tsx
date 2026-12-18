'use client';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { Stream } from '@/components/VideoPlayer';
import { useLiveScore, type MatchScore } from '@/hooks/useLiveScore';
import { useChatMessages } from '@/hooks/useChatMessages';
import { apiFetch, invalidateCache } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { appSocket } from '@/lib/appSocket';
import { trialExpired } from '@/lib/trial';
import { getLegalBalls, getMaxWickets, type CommentaryLang } from '@/lib/scoring';
import WatchVideoSection from '@/components/WatchVideoSection';
import WatchChatSection from '@/components/WatchChatSection';
import CommentaryOverlay from '@/components/CommentaryOverlay';
import { TrialGateOverlay } from '@/components/TrialBanner';
import { PitchLoader } from '@/components/Ui';

interface AdItem { id: string; title: string; image_url: string; link_url: string | null; }
interface Match { id: string; title: string; venue: string; status: string; streaming_enabled: boolean; }

const TEST_STREAMS: Stream[] = [
  { key: 'test1', label: 'Demo Stream 1', hls_url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8' },
  { key: 'test2', label: 'Demo Stream 2', hls_url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_16x9/bipbop_16x9_variant.m3u8' },
];

function mapStreams(data: any[]): Stream[] {
  return data.map((s: any, idx: number) => ({
    key: `${s.rtmp_key || s.id}-${idx}`,
    label: s.camera_name,
    hls_url: s.hls_url,
    cameraKey: s.rtmp_key || '',
  }));
}

export type WatchTab = 'score' | 'chat' | 'history' | 'report';

function parseTab(raw: string | null): WatchTab {
  if (raw === 'history' || raw === 'report' || raw === 'score') return raw;
  if (raw === 'chat') {
    if (typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches) return 'score';
    return 'chat';
  }
  return 'score';
}

const DEFAULT_SYNC_TO_VIDEO = process.env.NEXT_PUBLIC_WATCH_DEFAULT_SYNC_MODE === 'video';

function WatchPageContent() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const { _hasHydrated } = useAuthStore();

  const [streams, setStreams] = useState<Stream[]>([]);
  const [match, setMatch] = useState<Match | null>(null);
  const [summaryScore, setSummaryScore] = useState<MatchScore | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewerCount, setViewerCount] = useState<number | null>(null);
  const [hasRealStream, setHasRealStream] = useState(false);
  const [chatReady, setChatReady] = useState(false);
  const [streamReloadKey, setStreamReloadKey] = useState(0);
  const [activeTab, setActiveTab] = useState<WatchTab>(() => parseTab(searchParams.get('tab')));
  const [syncToVideo, setSyncToVideo] = useState<boolean>(DEFAULT_SYNC_TO_VIDEO);
  const [manualOffsetSec, setManualOffsetSec] = useState<number>(0);
  const [lowDataMode, setLowDataMode] = useState<boolean>(false);
  const [commentaryLang, setCommentaryLang] = useState<CommentaryLang>('en');
  const streamReqRef = useRef(0);
  const streamAppliedRef = useRef(0);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t) setActiveTab(parseTab(t));
  }, [searchParams]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const syncDesktopTab = () => {
      if (mq.matches) {
        setActiveTab((prev) => (prev === 'chat' ? 'score' : prev));
      }
    };
    syncDesktopTab();
    mq.addEventListener('change', syncDesktopTab);
    return () => mq.removeEventListener('change', syncDesktopTab);
  }, []);

  const adKey = `ad_break_${id}`;
  const [adBreak, setAdBreak] = useState(() => {
    if (typeof window === 'undefined') return false;
    return sessionStorage.getItem(adKey) === '1';
  });
  const [adList, setAdList] = useState<AdItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try { return JSON.parse(sessionStorage.getItem(`${adKey}_list`) || '[]'); } catch { return []; }
  });

  // Record lightweight ad impression when an ad break activates
  useEffect(() => {
    if (!adBreak || adList.length === 0) return;
    const firstAd = adList[0];
    if (!firstAd?.id) return;
    apiFetch(`/api/advertisements/${firstAd.id}/impression`, {
      method: 'POST',
      body: JSON.stringify({ match_id: id }),
    }).catch(() => {});
  }, [adBreak, adList, id]);

  const applyStreams = useCallback((streamData: unknown) => {
    if (!Array.isArray(streamData)) return;
    const mapped = mapStreams(streamData);
    if (mapped.length > 0) {
      setStreams(mapped);
      setHasRealStream(true);
    } else {
      setStreams(TEST_STREAMS);
      setHasRealStream(false);
    }
  }, []);

  const applyLatestStreams = useCallback((streamData: unknown, req: number) => {
    if (req < streamAppliedRef.current) return;
    streamAppliedRef.current = req;
    applyStreams(streamData);
  }, [applyStreams]);

  const refreshStreams = useCallback(async () => {
    invalidateCache('/api/streams/');
    const req = ++streamReqRef.current;
    const data = await apiFetch(`/api/streams/${id}`, { cache: 'no-store' }).catch(() => null);
    applyLatestStreams(data, req);
  }, [id, applyLatestStreams]);

  useEffect(() => {
    let cancelled = false;
    const req = ++streamReqRef.current;
    Promise.all([
      apiFetch(`/api/streams/${id}`, { cache: 'no-store' }).catch(() => null),
      apiFetch(`/api/matches/${id}`, { cache: 'no-store' }).catch(() => null),
    ]).then(([streamData, matchData]) => {
      if (cancelled) return;
      applyLatestStreams(streamData, req);
      setMatch(matchData);
      if (matchData?.status === 'completed') {
        apiFetch(`/api/summaries/${id}`).then((list) => {
          if (cancelled || !Array.isArray(list) || list.length === 0) return;
          const last = list[list.length - 1];
          if (last?.score) setSummaryScore(last.score);
        }).catch(() => {});
      }
    }).finally(() => {
      if (cancelled) return;
      setLoading(false);
      setChatReady(true);
    });

    return () => {
      cancelled = true;
      document.querySelectorAll('video, audio').forEach((el) => {
        const media = el as HTMLMediaElement;
        media.pause(); media.src = ''; media.load();
      });
    };
  }, [id, applyLatestStreams]);

  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || '';
    const socket = appSocket(API);
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const queueRefresh = () => {
      if (refreshTimer) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        refreshStreams();
      }, 250);
    };
    socket.on('connect', () => {
      socket.emit('join:match', id);
      queueRefresh();
    });
    socket.on('streams:update', ({ matchId }: { matchId?: string }) => {
      if (!matchId || matchId === id) queueRefresh();
    });
    socket.on('stream:reload', () => setStreamReloadKey((k) => k + 1));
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
    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      socket.disconnect();
    };
  }, [id, adKey, refreshStreams]);

  // Single shared live score subscription — Instant Real-Time by default, optional Video Sync with manual offset
  const liveScore = useLiveScore(id, {
    syncToVideo: syncToVideo && hasRealStream && !adBreak && !lowDataMode,
    manualOffsetSec,
  });
  const score = (liveScore && (liveScore.runs > 0 || liveScore.battingTeam || (liveScore.seq ?? 0) > 0))
    ? liveScore
    : (summaryScore || liveScore);
  const { messages: chatMessages, connected: chatConnected, sendMessage: sendChatMessage } = useChatMessages(id, setViewerCount);
  const teamA = match?.title?.split(/\s+vs\.?\s+/i)[0]?.trim() || 'Team A';
  const teamB = match?.title?.split(/\s+vs\.?\s+/i)[1]?.trim() || 'Team B';

  const maxW = score ? getMaxWickets(score) : 10;
  const legalBalls = score ? getLegalBalls(score) : 0;
  const matchEnded = match?.status === 'completed' || !!score?.matchOver || (
    !!score && score.inning === 2 && score.target !== null && (
      score.runs >= score.target || score.wickets >= maxW || legalBalls >= score.totalOvers * 6
    )
  );

  if (_hasHydrated) {
    const { isAuthenticated } = useAuthStore.getState();
    if (!isAuthenticated() && trialExpired()) return <TrialGateOverlay />;
  }

  return (
    <div className="min-h-[100dvh] lg:h-[100dvh] flex flex-col lg:overflow-hidden overflow-x-hidden" style={{ background: 'var(--gc-bg)' }}>
      <div className="flex-1 flex flex-col lg:flex-row lg:min-h-0 min-w-0">

        {/* Left — video + content */}
        <div className="flex-1 flex flex-col min-w-0 lg:overflow-y-auto overflow-x-hidden">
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
            syncToVideo={syncToVideo}
            onToggleSyncToVideo={() => setSyncToVideo((v) => !v)}
            manualOffsetSec={manualOffsetSec}
            onAdjustOffset={(delta) => setManualOffsetSec((prev) => delta === 0 ? 0 : Math.max(-60, Math.min(60, prev + delta)))}
            lowDataMode={lowDataMode}
            onToggleLowData={() => setLowDataMode((v) => !v)}
            commentaryLang={commentaryLang}
            onToggleLang={() => setCommentaryLang((l: CommentaryLang) => (l === 'en' ? 'hi' : 'en'))}
          />
        </div>

        <CommentaryOverlay
          matchId={id}
          hasRightRail
          commentaryLang={commentaryLang}
          onToggleLang={() => setCommentaryLang((l: CommentaryLang) => (l === 'en' ? 'hi' : 'en'))}
        />

        {/* Right rail chat — desktop/laptop only */}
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

export default function WatchPage() {
  return (
    <Suspense fallback={
      <div className="min-h-[100dvh] flex items-center justify-center" style={{ background: 'var(--gc-bg)' }}>
        <PitchLoader text="Connecting to broadcast…" sub="Syncing cameras, live audio & scoreboard" />
      </div>
    }>
      <WatchPageContent />
    </Suspense>
  );
}
