'use client';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { Stream } from '@/components/VideoPlayer';
import { useLiveScore, acquireMatchSocket, releaseMatchSocket, type MatchScore } from '@/hooks/useLiveScore';
import { useChatMessages } from '@/hooks/useChatMessages';
import { apiFetch, invalidateCache } from '@/lib/api';
import WatchVideoSection from '@/components/WatchVideoSection';
import WatchChatSection from '@/components/WatchChatSection';
import CommentaryOverlay from '@/components/CommentaryOverlay';
import { PitchLoader } from '@/components/Ui';
import UpcomingMatchScreen from '@/components/UpcomingMatchScreen';

interface AdItem { id: string; title: string; image_url: string; link_url: string | null; sponsor_name?: string; match_id?: string | null; }
interface Match { id: string; title: string; venue: string; status: string; streaming_enabled: boolean; match_date?: string; created_by?: string; }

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
  const [pausedFrozenSec, setPausedFrozenSec] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<WatchTab>(() => parseTab(searchParams.get('tab')));
  const streamReqRef = useRef(0);
  const streamAppliedRef = useRef(0);
  const prevStreamUrlsRef = useRef('');
  const trackedRef = useRef<string | null>(null);
  const [streamFetchFailed, setStreamFetchFailed] = useState(false);
  const [ytRecoveryNonce, setYtRecoveryNonce] = useState(0);
  const ytRecoveryIframeRef = useRef<HTMLIFrameElement>(null);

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
    const retryMs = streamFetchFailed ? 3000 : 8000;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      refreshStreams();
      if (feedOffline) setYtRecoveryNonce((n) => n + 1);
    }, retryMs);
    return () => clearInterval(timer);
  }, [isWaitingForStream, streamFetchFailed, feedOffline, id, refreshStreams]);

  // Quiet background YouTube probe when paused mid-stream on the same URL — detects PRISM reconnect automatically
  const firstYtId = (() => {
    for (const s of streams) {
      const m = (s.hls_url || '').match(/(?:youtube\.com\/(?:watch\?v=|live\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
      if (m?.[1]) return m[1];
    }
    return '';
  })();
  useEffect(() => {
    if (!feedOffline || !streamingEnabled || !hasRealStream || !firstYtId || !id) return;
    let firstCur: number | null = null;
    const onMsg = (e: MessageEvent) => {
      if (!ytRecoveryIframeRef.current || e.source !== ytRecoveryIframeRef.current.contentWindow) return;
      let d: any = e.data;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return; } }
      if (!d || typeof d !== 'object') return;
      const info = d.info || (d.event === 'infoDelivery' ? d.info : null);
      const pState = info?.playerState;
      const cur = info?.currentTime ?? d.currentTime;
      const activeYtUrl = streams.find((s) => /youtube\.com|youtu\.be/i.test(s.hls_url))?.hls_url || '';
      if (typeof cur === 'number' && Number.isFinite(cur) && cur >= 0) {
        if (firstCur === null) firstCur = cur;
        else if (cur - firstCur >= 0.3 && pState !== 0) {
          setFeedOffline(false);
          setPausedFrozenSec(null);
          setStreamReloadKey((k) => k + 1);
          try {
            const s = acquireMatchSocket(id);
            s.emit('stream:feed:online', { matchId: id, url: activeYtUrl, rawPlayerSec: cur });
            releaseMatchSocket(id);
          } catch {}
          return;
        }
      }
      if (pState === 1 && typeof cur === 'number' && cur > 0) {
        setFeedOffline(false);
        setPausedFrozenSec(null);
        setStreamReloadKey((k) => k + 1);
        try {
          const s = acquireMatchSocket(id);
          s.emit('stream:feed:online', { matchId: id, url: activeYtUrl, rawPlayerSec: cur });
          releaseMatchSocket(id);
        } catch {}
      }
    };
    const pollProbe = () => {
      const win = ytRecoveryIframeRef.current?.contentWindow;
      if (!win) return;
      try { win.postMessage(JSON.stringify({ event: 'listening', id: 2, channel: 'widget' }), '*'); } catch {}
      try { win.postMessage(JSON.stringify({ event: 'command', func: 'getCurrentTime', args: [] }), '*'); } catch {}
      try { win.postMessage(JSON.stringify({ event: 'command', func: 'getPlayerState', args: [] }), '*'); } catch {}
    };
    window.addEventListener('message', onMsg);
    const iv = setInterval(pollProbe, 1200);
    return () => {
      window.removeEventListener('message', onMsg);
      clearInterval(iv);
    };
  }, [feedOffline, streamingEnabled, hasRealStream, firstYtId, id, streams, ytRecoveryNonce]);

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
        setFeedOffline(false);
        setPausedFrozenSec(null);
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
    const onFeedOffline = (payload: { matchId?: string; frozenSec?: number | null }) => {
      if (payload?.matchId && payload.matchId !== id) return;
      setFeedOffline(true);
      if (typeof payload?.frozenSec === 'number' && Number.isFinite(payload.frozenSec)) {
        setPausedFrozenSec(payload.frozenSec);
      }
    };
    const onFeedOnline = (payload: { matchId?: string }) => {
      if (payload?.matchId && payload.matchId !== id) return;
      setFeedOffline(false);
      setPausedFrozenSec(null);
      queueRefresh();
      setStreamReloadKey((k) => k + 1);
    };
    const onClockPayload = (payload: { matchId?: string; paused?: boolean; frozenSec?: number | null; epochMs?: number | null }) => {
      if (payload?.matchId && payload.matchId !== id) return;
      if (payload?.paused) {
        if (typeof payload.frozenSec === 'number' && Number.isFinite(payload.frozenSec)) {
          setPausedFrozenSec(payload.frozenSec);
        }
      } else if (typeof payload?.epochMs === 'number') {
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
      socket.off('stream:feed:online', onFeedOnline);
      socket.off('stream:epoch', onClockPayload);
      socket.off('sync:state', onClockPayload);
      socket.off('ad:break', onAdBreak);
      releaseMatchSocket(id);
    };
  }, [id, refreshStreams]);

  const handlePlayerOffline = useCallback(() => {
    setFeedOffline(true);
  }, []);
  const handlePlayerOnline = useCallback(() => {
    setFeedOffline(false);
    setPausedFrozenSec(null);
  }, []);
  const handleRetryStream = useCallback(() => {
    setFeedOffline(false);
    refreshStreams();
    setStreamReloadKey((k) => k + 1);
  }, [refreshStreams]);

  // Simple Real-Time mode: score, ball-by-ball & commentary update instantly alongside live video.
  // Ball ytSeconds timestamps remain recorded solely for tap-to-replay jump chips.
  const syncToVideo = false;
  const liveScore = useLiveScore(id, { syncToVideo });
  const score = (liveScore && (liveScore.runs > 0 || liveScore.battingTeam))
    ? liveScore
    : (summaryScore || liveScore);
  const { messages: chatMessages, connected: chatConnected, sendMessage: sendChatMessage } = useChatMessages(id, setViewerCount);
  const teamA = match?.title?.split(' vs ')[0] || 'Team A';
  const teamB = match?.title?.split(' vs ')[1] || 'Team B';

  const matchEnded = match?.status === 'completed' || (
    !!score && score.inning === 2 && score.target !== null && (
      score.runs >= score.target || score.wickets >= (score.maxWickets ?? 10) || score.overs >= score.totalOvers
    )
  );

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
            feedOffline={feedOffline}
            pausedFrozenSec={pausedFrozenSec}
            onStreamOffline={handlePlayerOffline}
            onStreamOnline={handlePlayerOnline}
            onRetryStream={handleRetryStream}
          />
          {feedOffline && streamingEnabled && hasRealStream && firstYtId && (
            <iframe
              key={`yt-rec-${ytRecoveryNonce}`}
              ref={ytRecoveryIframeRef}
              src={`https://www.youtube.com/embed/${firstYtId}?autoplay=1&mute=1&controls=0&playsinline=1&enablejsapi=1${typeof window !== 'undefined' ? `&origin=${encodeURIComponent(window.location.origin)}` : ''}`}
              tabIndex={-1}
              aria-hidden="true"
              className="w-px h-px opacity-0 pointer-events-none fixed -left-[9999px]"
            />
          )}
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
