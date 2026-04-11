'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import VideoPlayer, { Stream } from '@/components/VideoPlayer';
import ScoreOverlay from '@/components/ScoreOverlay';
import LiveChat from '@/components/LiveChat';
import ScoreBar from '@/components/ScoreBar';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

const TEST_STREAMS: Stream[] = [
  { key: 'test1', label: 'Demo Stream 1', hls_url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8' },
  { key: 'test2', label: 'Demo Stream 2', hls_url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8' },
];

interface Match { id: string; title: string; venue: string; status: string; }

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

  // Streams + match data
  useEffect(() => {
    Promise.all([
      apiFetch(`/api/streams/${id}`).catch(() => []),
      apiFetch(`/api/matches/${id}`).catch(() => null),
    ]).then(([streamData, matchData]) => {
      if (Array.isArray(streamData) && streamData.length > 0) {
        setStreams(streamData.map((s: any) => ({ key: s.rtmp_key, label: s.camera_name, hls_url: s.hls_url })));
        setHasRealStream(true);
      } else {
        setStreams(TEST_STREAMS);
        setHasRealStream(false);
      }
      setMatch(matchData);
    }).finally(() => { setLoading(false); setChatReady(true); });
  }, [id]);

  return (
    <div className="min-h-screen bg-[#0a0a0f] text-white">

      {/* Nav */}
      <nav className="flex items-center justify-between px-4 md:px-6 py-3 border-b border-white/6 bg-[#0a0a0f]/80 backdrop-blur-sm sticky top-0 z-10">
        <button onClick={() => router.push('/')} className="flex items-center gap-2 text-zinc-400 hover:text-white transition-colors text-sm">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6"/></svg>
          <span className="hidden sm:block">Back</span>
        </button>

        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-green-500 rounded-lg flex items-center justify-center text-sm shadow-lg shadow-green-500/30">🏏</div>
          <span className="text-white font-semibold text-sm hidden sm:block">CricketLive</span>
        </div>

        <div className="flex items-center gap-2">
          {viewerCount !== null && (
            <div className="flex items-center gap-1.5 bg-white/5 border border-white/8 px-2.5 py-1.5 rounded-full">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#a1a1aa" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
              <span className="text-zinc-400 text-xs font-medium">{viewerCount.toLocaleString()}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5 bg-red-500/10 border border-red-500/20 px-2.5 py-1.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
            <span className="text-red-400 text-xs font-bold tracking-wide">LIVE</span>
          </div>
        </div>
      </nav>

      <div className="max-w-7xl mx-auto px-4 md:px-6 py-5 flex flex-col gap-5">

        {/* Match Info */}
        <div className="flex items-center justify-between">
          <div className="flex flex-col gap-0.5">
            <h1 className="text-white font-bold text-xl">{match?.title || 'Live Match'}</h1>
            <p className="text-zinc-500 text-sm flex items-center gap-1">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
              {match?.venue || '...'}
            </p>
          </div>
          {!hasRealStream && (
            <div className="flex items-center gap-1.5 bg-yellow-500/10 border border-yellow-500/20 px-3 py-1.5 rounded-lg">
              <span className="w-1.5 h-1.5 rounded-full bg-yellow-500 animate-pulse" />
              <span className="text-yellow-400 text-xs">Demo Mode</span>
            </div>
          )}
        </div>

        {/* Video + Chat */}
        <div className="flex flex-col lg:flex-row gap-4 items-start">

          {/* Video side */}
          <div className="flex-1 flex flex-col gap-3 min-w-0">
            {loading ? (
              <div className="w-full aspect-video bg-white/5 border border-white/8 rounded-2xl flex items-center justify-center">
                <div className="w-10 h-10 border-4 border-white/10 border-t-green-500 rounded-full animate-spin" />
              </div>
            ) : (
              <>
                <VideoPlayer
                  streams={streams}
                  scoreOverlay={<ScoreOverlay matchId={id} teamA={match?.title?.split(' vs ')[0] || 'Team A'} teamB={match?.title?.split(' vs ')[1] || 'Team B'} />}
                />
                <ScoreBar matchId={id} />
              </>
            )}

            {/* Stream info bar */}
            <div className="flex items-center justify-between bg-white/4 border border-white/6 rounded-xl px-4 py-2.5">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-1.5">
                  <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                  <span className="text-zinc-400 text-xs">{hasRealStream ? 'IP Webcam Live' : 'Demo Stream'}</span>
                </div>
                <div className="hidden sm:flex items-center gap-1.5 text-zinc-600 text-xs">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M23 7 16 12 23 17V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>
                  {streams.length} camera{streams.length !== 1 ? 's' : ''}
                </div>
              </div>
              {user?.role === 'admin' && (
                <button onClick={() => router.push('/admin')} className="text-xs text-zinc-500 hover:text-yellow-400 transition-colors flex items-center gap-1">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                  Manage
                </button>
              )}
            </div>
          </div>

          {/* Chat side */}
          <div className="w-full lg:w-[340px] flex-shrink-0">
            {chatReady && <LiveChat matchId={id} onViewerCount={setViewerCount} />}
          </div>
        </div>
      </div>
    </div>
  );
}
