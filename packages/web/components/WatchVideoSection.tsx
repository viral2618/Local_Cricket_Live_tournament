'use client';
import { useRouter } from 'next/navigation';
import VideoPlayer, { Stream } from '@/components/VideoPlayer';
import ScoreOverlay from '@/components/ScoreOverlay';
import ScoreBar from '@/components/ScoreBar';
import ScoreHistory from '@/components/ScoreHistory';
import MatchReport from '@/components/MatchReport';
import StreamOffScreen from '@/components/StreamOffScreen';
import AdSlider from '@/components/AdBanner';
import type { MatchScore } from '@/hooks/useLiveScore';

interface AdItem { id: string; title: string; image_url: string; link_url: string | null; }

interface Props {
  matchId: string;
  matchTitle: string;
  matchVenue?: string;
  streams: Stream[];
  hasRealStream: boolean;
  loading: boolean;
  streamingEnabled: boolean;
  streamReloadKey: number;
  adBreak: boolean;
  adList: AdItem[];
  viewerCount: number | null;
  score: MatchScore | null;
  matchEnded: boolean;
  teamA: string;
  teamB: string;
}

export default function WatchVideoSection({
  matchId, matchTitle, matchVenue, streams, hasRealStream,
  loading, streamingEnabled, streamReloadKey,
  adBreak, adList, viewerCount, score, matchEnded, teamA, teamB,
}: Props) {
  const router = useRouter();

  return (
    <div className="flex-1 flex flex-col min-w-0">

      {/* ── Match title bar (sm+) ── */}
      <div className="hidden sm:flex px-4 md:px-5 pt-4 pb-2.5 items-center justify-between">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-2">
            {hasRealStream ? (
              <span className="flex items-center gap-1 bg-red-500/15 border border-red-500/25 text-red-400 text-[10px] font-black px-2.5 py-0.5 rounded-full tracking-widest">
                <span className="w-1 h-1 rounded-full bg-red-400 animate-pulse" />LIVE
              </span>
            ) : (
              <span className="text-[10px] bg-yellow-500/10 text-yellow-400 border border-yellow-500/20 px-2.5 py-0.5 rounded-full font-bold">DEMO</span>
            )}
            <h1 className="text-white font-bold text-base leading-none">{matchTitle}</h1>
          </div>
          {matchVenue && (
            <p className="text-zinc-600 text-xs flex items-center gap-1 mt-0.5">
              <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>
              </svg>
              {matchVenue}
            </p>
          )}
        </div>
        {viewerCount !== null && (
          <div className="flex items-center gap-1.5 bg-white/[0.04] border border-white/[0.06] px-2.5 py-1.5 rounded-full">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#71717a" strokeWidth="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
            </svg>
            <span className="text-zinc-400 text-xs tabular-nums">{viewerCount.toLocaleString()} watching</span>
          </div>
        )}
      </div>

      {/* ── Video Player ── */}
      <div className="sm:px-4 md:px-5">
        {loading ? (
          <div className="w-full aspect-video bg-white/[0.03] border border-white/[0.05] sm:rounded-2xl flex flex-col items-center justify-center gap-4">
            <div className="relative w-14 h-14">
              <div className="absolute inset-0 rounded-full border-4 border-white/[0.06]" />
              <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-green-500 animate-spin" />
              <div className="absolute inset-2 rounded-full border-4 border-transparent border-t-emerald-400 animate-spin" style={{ animationDuration: '0.7s', animationDirection: 'reverse' }} />
            </div>
            <p className="text-zinc-600 text-sm">Loading stream...</p>
          </div>
        ) : adBreak ? (
          <AdSlider ads={adList} />
        ) : !streamingEnabled ? (
          <StreamOffScreen matchTitle={matchTitle} matchId={matchId} />
        ) : (
          <VideoPlayer
            streams={streams}
            scoreOverlay={<ScoreOverlay matchId={matchId} teamA={teamA} teamB={teamB} />}
            reloadKey={streamReloadKey}
          />
        )}
      </div>

      {/* ── ScoreBar ── */}
      <div className="px-3 sm:px-4 md:px-5 mt-2 sm:mt-3">
        <div className="rounded-2xl overflow-hidden border border-white/[0.06] bg-[#0d1117]">
          <ScoreBar matchId={matchId} />
        </div>
      </div>

      {/* ── Viewer count strip (mobile) ── */}
      {viewerCount !== null && (
        <div className="px-3 sm:px-4 md:px-5 mt-2">
          <div className="flex items-center gap-2 bg-white/[0.03] border border-white/[0.05] rounded-xl px-3 py-2">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#71717a" strokeWidth="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
              <circle cx="9" cy="7" r="4"/>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
            </svg>
            <span className="text-zinc-500 text-xs font-medium tabular-nums">{viewerCount.toLocaleString()} watching live</span>
            <span className="relative flex h-1.5 w-1.5 ml-auto">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-red-500" />
            </span>
          </div>
        </div>
      )}

      {/* ── Score History ── */}
      {score && (
        <div className="px-3 sm:px-4 md:px-5 mt-2 sm:mt-3">
          <ScoreHistory matchId={matchId} />
        </div>
      )}

      {/* ── Match Ended Banner ── */}
      {matchEnded && (
        <div className="px-3 sm:px-4 md:px-5 mt-2 sm:mt-3">
          <div
            className="relative overflow-hidden rounded-2xl border border-green-500/20 flex items-center justify-between gap-3 px-4 py-3.5"
            style={{ background: 'linear-gradient(135deg, rgba(34,197,94,0.08) 0%, rgba(0,0,0,0.2) 100%)' }}
          >
            {/* Glow */}
            <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-green-500/50 to-transparent" />
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-green-500/15 border border-green-500/20 flex items-center justify-center flex-shrink-0">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2">
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
                </svg>
              </div>
              <div>
                <p className="text-white font-bold text-sm">Match Summary Ready!</p>
                <p className="text-zinc-500 text-xs">Highlights reel aur match stats dekho</p>
              </div>
            </div>
            <button
              onClick={() => router.push(`/match/${matchId}/summary`)}
              className="flex items-center gap-1.5 bg-green-500 hover:bg-green-400 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition-colors flex-shrink-0 shadow-lg shadow-green-500/20"
            >
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
              View
            </button>
          </div>
        </div>
      )}

      {/* ── Match Report ── */}
      {matchEnded && score && (
        <div className="px-3 sm:px-4 md:px-5 mt-2 sm:mt-3">
          <MatchReport
            score={score}
            matchTitle={matchTitle}
            matchVenue={matchVenue}
          />
        </div>
      )}

      {/* ── Stream meta strip ── */}
      <div className="px-3 sm:px-4 md:px-5 mt-2 sm:mt-3 mb-4">
        <div className="flex items-center gap-3 bg-white/[0.02] border border-white/[0.04] rounded-xl px-4 py-2.5">
          <div className="flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full ${hasRealStream ? 'bg-red-500 animate-pulse' : 'bg-yellow-500'}`} />
            <span className="text-zinc-600 text-xs">{hasRealStream ? 'Live Stream' : 'Demo Stream'}</span>
          </div>
          <div className="w-px h-3 bg-white/[0.08]" />
          <span className="text-zinc-700 text-xs">{streams.length} camera{streams.length !== 1 ? 's' : ''}</span>
          {hasRealStream && streams.length > 0 && (
            <>
              <div className="w-px h-3 bg-white/[0.08]" />
              <span className="text-zinc-700 text-xs truncate">{streams[0].label}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
