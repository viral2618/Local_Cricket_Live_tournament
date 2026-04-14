'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import VideoPlayer, { Stream } from '@/components/VideoPlayer';
import ScoreOverlay from '@/components/ScoreOverlay';
import LiveChat from '@/components/LiveChat';
import ScoreBar from '@/components/ScoreBar';
import StreamOffScreen from '@/components/StreamOffScreen';
import BallEventDisplay from '@/components/BallEventDisplay';
import MatchReport from '@/components/MatchReport';
import ScoreHistory from '@/components/ScoreHistory';
import { useLiveScore } from '@/hooks/useLiveScore';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

const TEST_STREAMS: Stream[] = [
  { key: 'test1', label: 'Demo Stream 1', hls_url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8' },
  { key: 'test2', label: 'Demo Stream 2', hls_url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8' },
];

interface Match { id: string; title: string; venue: string; status: string; streaming_enabled: boolean; }

export default function WatchPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuthStore();
  const [streams, setStreams] = useState<Stream[]>([]);
  const [match, setMatch] = useState<Match | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewerCount, setViewerCount] = useState<number | null>(null);
  const [hasRealStream, setHasRealStream] = useState(false);
  const [chatReady, setChatReady] = useState(false);
  const [showChat, setShowChat] = useState(true);

  useEffect(() => {
    Promise.all([
      apiFetch(`/api/streams/${id}`).catch(() => []),
      apiFetch(`/api/matches/${id}`).catch(() => null),
    ]).then(([streamData, matchData]) => {
      if (Array.isArray(streamData) && streamData.length > 0) {
        setStreams(streamData.map((s: any) => ({ key: s.rtmp_key || s.id, label: s.camera_name, hls_url: s.hls_url })));
        setHasRealStream(true);
      } else {
        setStreams(TEST_STREAMS);
        setHasRealStream(false);
      }
      setMatch(matchData);
    }).finally(() => { setLoading(false); setChatReady(true); });

    // Stop all video/audio on page leave
    return () => {
      document.querySelectorAll('video, audio').forEach((el) => {
        const media = el as HTMLMediaElement;
        media.pause();
        media.src = '';
        media.load();
      });
    };
  }, [id]);

  const score = useLiveScore(id);
  const teamA = match?.title?.split(' vs ')[0] || 'Team A';
  const teamB = match?.title?.split(' vs ')[1] || 'Team B';

  const matchEnded = score?.inning === 2 && score?.target !== null && (
    score.runs >= score.target ||
    score.wickets >= 10 ||
    score.overs >= score.totalOvers
  );

  return (
    <div className="min-h-screen bg-[#08080f] text-white flex flex-col">

      {/* ── Top Nav ── */}
      <nav className="flex items-center justify-between px-4 md:px-6 h-14 border-b border-white/[0.06] bg-[#08080f]/90 backdrop-blur-xl sticky top-0 z-30 flex-shrink-0">
        <button
          onClick={() => router.push('/')}
          className="flex items-center gap-2 text-zinc-400 hover:text-white transition-colors group"
        >
          <div className="w-8 h-8 rounded-lg bg-white/5 group-hover:bg-white/10 flex items-center justify-center transition-colors">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m15 18-6-6 6-6"/></svg>
          </div>
          <span className="text-sm font-medium hidden sm:block">Back</span>
        </button>

        {/* Center — match title */}
        <div className="flex items-center gap-2.5 absolute left-1/2 -translate-x-1/2">
          <div className="w-7 h-7 bg-gradient-to-br from-green-400 to-emerald-600 rounded-lg flex items-center justify-center text-sm shadow-lg shadow-green-500/30">🏏</div>
          <span className="text-white font-bold text-sm hidden sm:block truncate max-w-[200px]">
            {match?.title || 'CricketLive'}
          </span>
        </div>

        {/* Right */}
        <div className="flex items-center gap-2">
          {viewerCount !== null && (
            <div className="hidden sm:flex items-center gap-1.5 bg-white/5 border border-white/8 px-2.5 py-1.5 rounded-full">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#a1a1aa" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
              <span className="text-zinc-400 text-xs font-medium">{viewerCount.toLocaleString()}</span>
            </div>
          )}
          {hasRealStream && (
            <div className="flex items-center gap-1.5 bg-red-500/15 border border-red-500/25 px-2.5 py-1.5 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
              <span className="text-red-400 text-xs font-bold tracking-wide">LIVE</span>
            </div>
          )}
          {user?.role === 'admin' && (
            <button
              onClick={() => router.push('/admin')}
              className="w-8 h-8 rounded-lg bg-yellow-500/10 hover:bg-yellow-500/20 border border-yellow-500/20 flex items-center justify-center transition-colors"
              title="Admin"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#eab308" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            </button>
          )}
          {/* Toggle chat on mobile */}
          <button
            onClick={() => setShowChat(!showChat)}
            className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center transition-colors lg:hidden"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          </button>
        </div>
      </nav>

      {/* ── Main Content ── */}
      <div className="flex-1 flex flex-col lg:flex-row max-w-[1600px] w-full mx-auto">

        {/* ── Left: Video + Score ── */}
        <div className="flex-1 flex flex-col min-w-0">

          {/* Match title bar */}
          <div className="px-4 md:px-5 pt-4 pb-3 flex items-center justify-between">
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2">
                {hasRealStream && (
                  <span className="flex items-center gap-1 bg-red-600 text-white text-[10px] font-bold px-2 py-0.5 rounded tracking-widest">
                    <span className="w-1 h-1 rounded-full bg-white animate-pulse" />LIVE
                  </span>
                )}
                {!hasRealStream && (
                  <span className="text-[10px] bg-yellow-500/15 text-yellow-400 border border-yellow-500/20 px-2 py-0.5 rounded font-semibold">DEMO</span>
                )}
                <h1 className="text-white font-bold text-lg leading-none">{match?.title || 'Live Match'}</h1>
              </div>
              {match?.venue && (
                <p className="text-zinc-500 text-xs flex items-center gap-1 mt-0.5">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                  {match.venue}
                </p>
              )}
            </div>
            {viewerCount !== null && (
              <div className="sm:hidden flex items-center gap-1.5 bg-white/5 px-2.5 py-1.5 rounded-full">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#a1a1aa" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
                <span className="text-zinc-400 text-xs">{viewerCount.toLocaleString()}</span>
              </div>
            )}
          </div>

          {/* Video Player */}
          <div className="px-4 md:px-5">
            {loading ? (
              <div className="w-full aspect-video bg-white/[0.03] border border-white/[0.06] rounded-2xl flex flex-col items-center justify-center gap-4">
                <div className="relative w-14 h-14">
                  <div className="absolute inset-0 rounded-full border-4 border-white/10" />
                  <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-blue-500 animate-spin" />
                  <div className="absolute inset-2 rounded-full border-4 border-transparent border-t-purple-400 animate-spin" style={{ animationDuration: '0.7s', animationDirection: 'reverse' }} />
                </div>
                <p className="text-zinc-500 text-sm">Loading stream...</p>
              </div>
            ) : (match?.streaming_enabled === false) ? (
              <StreamOffScreen matchTitle={match?.title} matchId={id} />
            ) : (
              <VideoPlayer
                streams={streams}
                scoreOverlay={<ScoreOverlay matchId={id} teamA={teamA} teamB={teamB} />}
              />
            )}
          </div>

          {/* ScoreBar */}
          <div className="px-4 md:px-5 mt-3">
            <div className="rounded-2xl overflow-hidden border border-white/[0.06]">
              <ScoreBar matchId={id} />
            </div>
          </div>

          {/* Score History */}
          {score && (
            <div className="px-4 md:px-5 mt-3">
              <ScoreHistory matchId={id} />
            </div>
          )}

          {/* Match Report — shows after match ends */}
          {matchEnded && score && (
            <div className="px-4 md:px-5 mt-3">
              <MatchReport
                score={score}
                matchTitle={match?.title || 'Cricket Match'}
                matchVenue={match?.venue}
              />
            </div>
          )}

          {/* Match meta strip */}
          <div className="px-4 md:px-5 mt-3 mb-4">
            <div className="flex items-center gap-3 bg-white/[0.03] border border-white/[0.05] rounded-xl px-4 py-2.5">
              <div className="flex items-center gap-1.5">
                <div className={`w-1.5 h-1.5 rounded-full animate-pulse ${hasRealStream ? 'bg-red-500' : 'bg-yellow-500'}`} />
                <span className="text-zinc-400 text-xs">{hasRealStream ? 'Live Stream' : 'Demo Stream'}</span>
              </div>
              <div className="w-px h-3 bg-white/10" />
              <span className="text-zinc-600 text-xs">{streams.length} camera{streams.length !== 1 ? 's' : ''}</span>
              {hasRealStream && streams.length > 0 && (
                <>
                  <div className="w-px h-3 bg-white/10" />
                  <span className="text-zinc-600 text-xs">{streams[0].label}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* ── Right: Chat ── */}
        <div className={`w-full lg:w-[360px] flex-shrink-0 border-t lg:border-t-0 lg:border-l border-white/[0.06] flex flex-col ${showChat ? 'flex' : 'hidden lg:flex'}`}>
          <div className="flex-1 p-4">
            {chatReady && <LiveChat matchId={id} onViewerCount={setViewerCount} />}
          </div>
        </div>
      </div>
    </div>
  );
}
