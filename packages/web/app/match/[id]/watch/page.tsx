'use client';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { Stream } from '@/components/VideoPlayer';
import { useLiveScore, acquireMatchSocket, releaseMatchSocket, type MatchScore } from '@/hooks/useLiveScore';
import { useChatMessages } from '@/hooks/useChatMessages';
import { apiFetch, invalidateCache } from '@/lib/api';
import { getAdaptivePollMs } from '@/lib/perf';
import WatchVideoSection from '@/components/WatchVideoSection';
import WatchChatSection from '@/components/WatchChatSection';
import CommentaryOverlay from '@/components/CommentaryOverlay';
import { PitchLoader } from '@/components/Ui';
import UpcomingMatchScreen from '@/components/UpcomingMatchScreen';
import { getReplayUnlockState } from '@/lib/replayUnlock';

interface AdItem { id: string; title: string; image_url: string; link_url: string | null; sponsor_name?: string; match_id?: string | null; }
interface Match {
  id: string;
  title: string;
  venue: string;
  status: string;
  streaming_enabled: boolean;
  match_date?: string;
  created_by?: string;
  stream_ended_at?: string | null;
  replay_unlock_at?: string | null;
  replay_unlocked?: boolean;
  replay_video_url?: string | null;
  replay_yt_video_id?: string | null;
}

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
    offsetSec: typeof s.offsetSec === 'number' && Number.isFinite(s.offsetSec) ? s.offsetSec : 0,
    isPrimary: Boolean(s.isPrimary),
  }));
}

export type WatchTab = 'score' | 'chat' | 'history' | 'report';

function parseTab(raw: string | null): WatchTab {
  if (raw === 'history' || raw === 'report' || raw === 'score' || raw === 'chat') return raw;
  return 'score';
}

function WatchPageContent() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();

  const [streams, setStreams] = useState<Stream[]>([]);
  const [match, setMatch] = useState<Match | null>(null);
  const [summaryScore, setSummaryScore] = useState<MatchScore | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewerCount, setViewerCount] = useState<number | null>(null);
  const [hasRealStream, setHasRealStream] = useState(false);
  const [chatReady, setChatReady] = useState(false);
  const [streamReloadKey, setStreamReloadKey] = useState(0);
  const [feedOffline, setFeedOffline] = useState(false);
  const feedOfflineRef = useRef(false);
  useEffect(() => { feedOfflineRef.current = feedOffline; }, [feedOffline]);
  const streamingEnabledRef = useRef(true);
  useEffect(() => { streamingEnabledRef.current = match?.streaming_enabled ?? true; }, [match?.streaming_enabled]);
  const [pausedFrozenSec, setPausedFrozenSec] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<WatchTab>(() => parseTab(searchParams.get('tab')));
  const streamReqRef = useRef(0);
  const streamAppliedRef = useRef(0);
  const prevStreamUrlsRef = useRef('');
  const trackedRef = useRef<string | null>(null);
  const [streamFetchFailed, setStreamFetchFailed] = useState(false);
  const [replayNowMs, setReplayNowMs] = useState(() => Date.now());

  // Track referral attribution (?src=wa|qr|reel|captain) once per session/match
  useEffect(() => {
    if (!id || trackedRef.current === id) return;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(id)) return;
    trackedRef.current = id;
    const rawSrc = (searchParams.get('src') || 'direct').toLowerCase();
    const src = ['wa', 'qr', 'reel', 'captain'].includes(rawSrc) ? rawSrc : 'direct';
    const ssKey = `gc_tracked_${id}_${src}`;
    if (typeof window !== 'undefined' && sessionStorage.getItem(ssKey)) return;
    if (typeof window !== 'undefined') sessionStorage.setItem(ssKey, '1');
    apiFetch('/api/growth/track', {
      method: 'POST',
      body: JSON.stringify({ matchId: id, src }),
    }).catch(() => {});
  }, [id, searchParams]);

  // Sync URL ?tab= changes (e.g. from Scorecard / Report links)
  useEffect(() => {
    const t = searchParams.get('tab');
    if (t) setActiveTab(parseTab(t));
  }, [searchParams]);

  // Keep only ONE chat active: on desktop (>=1024px) force off 'chat' tab onto 'score'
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

  const [adBreak, setAdBreak] = useState(false);
  const [adList, setAdList] = useState<AdItem[]>([]);
  const [overlayAds, setOverlayAds] = useState<AdItem[]>([]);
  const [h2h, setH2h] = useState<{ teamAWins: number; teamBWins: number; ties: number; total: number } | null>(null);

  // Clear any legacy sessionStorage ad-break flags so stale ON state never sticks
  useEffect(() => {
    if (typeof window === 'undefined' || !id) return;
    try {
      sessionStorage.removeItem(`ad_break_${id}`);
      sessionStorage.removeItem(`ad_break_${id}_list`);
    } catch {}
  }, [id]);

  // Hydrate persistent ad-break state immediately via REST (works even before WS connects)
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    apiFetch(`/api/ad-break/${id}`, { cache: 'no-store' })
      .then((res) => {
        if (cancelled || res?.isActive === undefined) return;
        const active = Boolean(res.isActive);
        setAdBreak(active);
        setAdList(active && Array.isArray(res?.ads) ? res.ads : []);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [id]);

  // Fetch public paid active ads for Ad Break overlay
  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/advertisements', { cache: 'no-store' })
      .then((rows) => {
        if (cancelled || !Array.isArray(rows)) return;
        const matching = rows.filter((a: AdItem) => !a.match_id || a.match_id === id);
        setOverlayAds(matching);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [id]);

  const applyStreams = useCallback((streamData: unknown): boolean => {
    if (!Array.isArray(streamData)) return false;
    const mapped = mapStreams(streamData);
    const next = mapped.length > 0 ? mapped : TEST_STREAMS;
    const nextUrlSig = mapped.map((s) => s.hls_url).join('|');
    if (nextUrlSig && prevStreamUrlsRef.current && nextUrlSig !== prevStreamUrlsRef.current) {
      // A brand-new stream URL was attached — exit Stream Off immediately so playback resumes seamlessly
      setFeedOffline(false);
    }
    if (nextUrlSig) prevStreamUrlsRef.current = nextUrlSig;
    setStreams((prev) =>
      prev.length === next.length &&
      prev.every((s, i) => s.key === next[i].key && s.label === next[i].label && s.hls_url === next[i].hls_url && (s.offsetSec ?? 0) === (next[i].offsetSec ?? 0))
        ? prev
        : next,
    );
    setHasRealStream(mapped.length > 0);
    setStreamFetchFailed(false);
    return true;
  }, []);

  const applyLatestStreams = useCallback((streamData: unknown, req: number) => {
    if (req < streamAppliedRef.current) return;
    if (applyStreams(streamData)) {
      streamAppliedRef.current = req;
    } else {
      setStreamFetchFailed(true);
    }
  }, [applyStreams]);

  const refreshStreams = useCallback(async () => {
    invalidateCache('/api/streams/');
    invalidateCache('/api/matches/');
    const req = ++streamReqRef.current;
    const [data, matchData] = await Promise.all([
      apiFetch(`/api/streams/${id}`, { cache: 'no-store' }).catch(() => null),
      apiFetch(`/api/matches/${id}`, { cache: 'no-store' }).catch(() => null),
    ]);
    applyLatestStreams(data, req);
    if (matchData && typeof matchData === 'object' && 'id' in matchData) {
      setMatch(matchData);
      if (matchData.sync_state?.paused || matchData.streaming_enabled === false) {
        setFeedOffline(true);
        if (typeof matchData.sync_state?.frozenSec === 'number' && Number.isFinite(matchData.sync_state.frozenSec)) {
          setPausedFrozenSec(matchData.sync_state.frozenSec);
        }
      } else if (matchData.sync_state && matchData.sync_state.paused === false && matchData.streaming_enabled !== false) {
        setFeedOffline(false);
        setPausedFrozenSec(null);
      }
    }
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
      if (matchData && typeof matchData === 'object' && 'id' in matchData) {
        setMatch(matchData);
        if (matchData.sync_state?.paused || matchData.streaming_enabled === false) {
          setFeedOffline(true);
          if (typeof matchData.sync_state?.frozenSec === 'number' && Number.isFinite(matchData.sync_state.frozenSec)) {
            setPausedFrozenSec(matchData.sync_state.frozenSec);
          }
        }
      }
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

  const streamingEnabled = match?.streaming_enabled ?? true;
  const isWaitingForStream = !loading && (!streamingEnabled || streams.length === 0 || streamFetchFailed || feedOffline);

  // Auto-recheck stream status while paused/empty/offline so viewers never stay stuck if a socket event was missed
  useEffect(() => {
    if (!isWaitingForStream || !id) return;
    const retryMs = streamFetchFailed
      ? getAdaptivePollMs(3000, 5000)
      : getAdaptivePollMs(8000, 12000);
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      refreshStreams();
    }, retryMs);
    return () => clearInterval(timer);
  }, [isWaitingForStream, streamFetchFailed, feedOffline, id, refreshStreams]);

  useEffect(() => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!id || !uuidRegex.test(id)) return;
    const socket = acquireMatchSocket(id);
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const queueRefresh = () => {
      if (refreshTimer) return;
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        refreshStreams();
      }, 250);
    };
    const onConnect = () => {
      queueRefresh();
      socket.emit('ad:break:get', { matchId: id });
    };
    const onStreamsUpdate = ({ matchId }: { matchId?: string }) => {
      if (!matchId || matchId === id) {
        queueRefresh();
      }
    };
    const onMatchUpdate = (patch: { matchId?: string; status?: string; streaming_enabled?: boolean; title?: string; venue?: string; match_date?: string }) => {
      if (patch?.matchId && patch.matchId !== id) return;
      invalidateCache('/api/matches/');
      if (patch?.streaming_enabled === false) {
        setFeedOffline(true);
      } else if (patch?.streaming_enabled === true) {
        setFeedOffline(false);
        setPausedFrozenSec(null);
      }
      setMatch((prev) =>
        prev
          ? {
              ...prev,
              ...(patch.status !== undefined ? { status: patch.status } : {}),
              ...(patch.streaming_enabled !== undefined ? { streaming_enabled: patch.streaming_enabled } : {}),
              ...(patch.title !== undefined ? { title: patch.title } : {}),
              ...(patch.venue !== undefined ? { venue: patch.venue } : {}),
              ...(patch.match_date !== undefined ? { match_date: patch.match_date } : {}),
            }
          : {
              id,
              title: patch.title || 'Live Match',
              venue: patch.venue || '',
              status: patch.status || 'live',
              streaming_enabled: patch.streaming_enabled ?? true,
              match_date: patch.match_date,
            }
      );
      if (patch?.streaming_enabled !== undefined || patch?.status === 'live') {
        queueRefresh();
      }
    };
    const onStreamReload = () => {
      setFeedOffline(false);
      setPausedFrozenSec(null);
      queueRefresh();
      setStreamReloadKey(k => k + 1);
    };
    const onFeedOffline = (payload: { matchId?: string; frozenSec?: number | null; reason?: string; ended?: boolean }) => {
      if (payload?.matchId && payload.matchId !== id) return;
      if (
        payload?.reason === 'yt_stall' ||
        payload?.reason === 'yt_unavailable' ||
        payload?.reason === 'yt_error_2' ||
        payload?.reason === 'yt_error_5'
      ) {
        return;
      }
      setFeedOffline(true);
      if (typeof payload?.frozenSec === 'number' && Number.isFinite(payload.frozenSec)) {
        setPausedFrozenSec(payload.frozenSec);
      }
      if (payload?.ended) {
        queueRefresh();
      }
    };
    const onStreamEnded = (payload: { matchId?: string; endedAt?: number | null; ytVideoId?: string | null; url?: string | null }) => {
      if (payload?.matchId && payload.matchId !== id) return;
      setFeedOffline(true);
      setReplayNowMs(Date.now());
      if (payload?.endedAt || payload?.ytVideoId || payload?.url) {
        setMatch((prev) =>
          prev
            ? {
                ...prev,
                ...(typeof payload.endedAt === 'number' && Number.isFinite(payload.endedAt)
                  ? { stream_ended_at: new Date(payload.endedAt).toISOString() }
                  : {}),
                ...(payload.ytVideoId ? { replay_yt_video_id: payload.ytVideoId } : {}),
                ...(payload.url ? { replay_video_url: payload.url } : {}),
              }
            : prev
        );
      }
      queueRefresh();
    };
    const onFeedOnline = (payload: { matchId?: string }) => {
      if (payload?.matchId && payload.matchId !== id) return;
      const wasOffline = feedOfflineRef.current;
      setFeedOffline(false);
      setPausedFrozenSec(null);
      if (wasOffline) {
        queueRefresh();
        setStreamReloadKey((k) => k + 1);
      }
    };
    const onClockPayload = (payload: { matchId?: string; paused?: boolean; ended?: boolean; frozenSec?: number | null; epochMs?: number | null }) => {
      if (payload?.matchId && payload.matchId !== id) return;
      if (payload?.paused || payload?.ended) {
        setFeedOffline(true);
        if (typeof payload.frozenSec === 'number' && Number.isFinite(payload.frozenSec)) {
          setPausedFrozenSec(payload.frozenSec);
        }
      } else if (typeof payload?.epochMs === 'number' && streamingEnabledRef.current) {
        setPausedFrozenSec(null);
        setFeedOffline(false);
      }
    };
    const onAdBreak = (payload: { matchId?: string; isActive: boolean; ads?: AdItem[] }) => {
      if (payload?.matchId && payload.matchId !== id) return;
      const active = Boolean(payload?.isActive);
      setAdBreak(active);
      setAdList(active && Array.isArray(payload?.ads) ? payload.ads : []);
    };
    socket.on('connect', onConnect);
    socket.on('streams:update', onStreamsUpdate);
    socket.on('match:update', onMatchUpdate);
    socket.on('stream:reload', onStreamReload);
    socket.on('stream:feed:offline', onFeedOffline);
    socket.on('stream:ended', onStreamEnded);
    socket.on('stream:feed:online', onFeedOnline);
    socket.on('stream:epoch', onClockPayload);
    socket.on('sync:state', onClockPayload);
    socket.on('ad:break', onAdBreak);
    if (socket.connected) onConnect();
    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      socket.off('connect', onConnect);
      socket.off('streams:update', onStreamsUpdate);
      socket.off('match:update', onMatchUpdate);
      socket.off('stream:reload', onStreamReload);
      socket.off('stream:feed:offline', onFeedOffline);
      socket.off('stream:ended', onStreamEnded);
      socket.off('stream:feed:online', onFeedOnline);
      socket.off('stream:epoch', onClockPayload);
      socket.off('sync:state', onClockPayload);
      socket.off('ad:break', onAdBreak);
      releaseMatchSocket(id);
    };
  }, [id, refreshStreams]);

  const handlePlayerOffline = useCallback((info?: { reason?: string }) => {
    if (
      info?.reason === 'yt_stall' ||
      info?.reason === 'yt_unavailable' ||
      info?.reason === 'yt_error_2' ||
      info?.reason === 'yt_error_5'
    ) {
      return;
    }
    setFeedOffline(true);
  }, []);
  const handlePlayerOnline = useCallback(() => {
    if (!streamingEnabledRef.current) return;
    setFeedOffline(false);
    setPausedFrozenSec(null);
  }, []);
  const handleRetryStream = useCallback(() => {
    void refreshStreams();
    setStreamReloadKey((k) => k + 1);
  }, [refreshStreams]);

  // Viewer-selectable score mode: Real-Time (instant, default) vs Video-Sync (no spoiler)
  const [syncToVideo, setSyncToVideo] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem('gc-watch-sync-mode') === 'video') {
        setSyncToVideo(true);
      }
    } catch {}
  }, []);
  const toggleSyncToVideo = useCallback(() => {
    setSyncToVideo((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('gc-watch-sync-mode', next ? 'video' : 'realtime');
      } catch {}
      return next;
    });
  }, []);
  const liveScore = useLiveScore(id, { syncToVideo });
  const score = (liveScore && (liveScore.runs > 0 || liveScore.battingTeam))
    ? liveScore
    : (summaryScore || liveScore);
  const { messages: chatMessages, connected: chatConnected, sendMessage: sendChatMessage } = useChatMessages(id, setViewerCount);
  const teamA = match?.title?.split(' vs ')[0] || 'Team A';
  const teamB = match?.title?.split(' vs ')[1] || 'Team B';

  useEffect(() => {
    const a = match?.title?.split(' vs ')[0]?.trim();
    const b = match?.title?.split(' vs ')[1]?.trim();
    if (!a || !b || a === b) {
      setH2h(null);
      return;
    }
    let cancelled = false;
    apiFetch(`/api/growth/h2h?teamA=${encodeURIComponent(a)}&teamB=${encodeURIComponent(b)}`)
      .then((res) => {
        if (cancelled || !res || typeof res.total !== 'number' || res.total <= 0) return;
        setH2h({
          teamAWins: Number(res.teamAWins) || 0,
          teamBWins: Number(res.teamBWins) || 0,
          ties: Number(res.ties) || 0,
          total: res.total,
        });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [match?.title]);

  const matchEnded = match?.status === 'completed' || (
    !!score && score.inning === 2 && score.target !== null && (
      score.runs >= score.target || score.wickets >= (score.maxWickets ?? 10) || score.overs >= score.totalOvers
    )
  );
  const replayUnlock = matchEnded
    ? getReplayUnlockState(match?.stream_ended_at ?? null, null, replayNowMs)
    : getReplayUnlockState(null, null, replayNowMs);

  useEffect(() => {
    if (!matchEnded || !replayUnlock.locked) return;
    setReplayNowMs(Date.now());
    const t = window.setInterval(() => setReplayNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [matchEnded, replayUnlock.locked]);

  // Upcoming matches show a dedicated animated waiting screen until status flips to live
  if (!loading && match?.status === 'upcoming') {
    return (
      <UpcomingMatchScreen
        matchId={id}
        title={match.title || 'Upcoming Match'}
        venue={match.venue}
        matchDate={match.match_date}
        createdBy={match.created_by}
        hasStream={hasRealStream}
        streamingEnabled={streamingEnabled}
        onDateUpdated={(nextIso) => {
          setMatch((prev) => (prev ? { ...prev, match_date: nextIso } : prev));
        }}
        onRefresh={refreshStreams}
      />
    );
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
            streamingEnabled={streamingEnabled}
            streamReloadKey={streamReloadKey}
            adBreak={adBreak}
            adList={adList}
            overlayAds={overlayAds}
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
            onToggleSyncToVideo={toggleSyncToVideo}
            feedOffline={feedOffline}
            pausedFrozenSec={pausedFrozenSec}
            onStreamOffline={handlePlayerOffline}
            onStreamOnline={handlePlayerOnline}
            onRetryStream={handleRetryStream}
            replayUnlock={matchEnded ? replayUnlock : null}
            replayYtVideoId={match?.replay_yt_video_id ?? null}
            replayVideoUrl={match?.replay_video_url ?? null}
            h2h={h2h}
          />
        </div>

        <CommentaryOverlay matchId={id} hasRightRail syncToVideo={syncToVideo} />

        {/* Right rail chat — desktop/laptop only (single chat per viewport) */}
        <div className="hidden lg:flex flex-col w-[340px] xl:w-[372px] flex-shrink-0 border-l border-[var(--gc-border)] bg-[var(--gc-surface)] min-h-0">
          <WatchChatSection
            chatMessages={chatMessages}
            chatConnected={chatConnected}
            onChatSend={sendChatMessage}
            score={!adBreak ? score : null}
            breakLabel={
              adBreak
                ? 'Ad Break'
                : matchEnded
                  ? 'Match Final'
                  : score?.isInningOver
                    ? 'Innings Break'
                    : null
            }
            teamA={teamA}
            teamB={teamB}
            matchId={id}
            matchEnded={!!matchEnded}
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
