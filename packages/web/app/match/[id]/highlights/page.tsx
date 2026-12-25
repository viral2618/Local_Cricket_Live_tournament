'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useLiveScore } from '@/hooks/useLiveScore';
import { apiFetch } from '@/lib/api';
import { appSocket } from '@/lib/appSocket';
import HighlightsNavbar from '@/components/HighlightsNavbar';
import HighlightsScoreboard from '@/components/HighlightsScoreboard';
import HighlightsFeed, { ClipPlayerModal } from '@/components/HighlightsFeed';
import HighlightReel from '@/components/HighlightReel';
import Watermark from '@/components/Watermark';
import {
  HighlightsPosterShowcase,
  POSTER_DESIGNS,
  PosterDesignId,
} from '@/components/HighlightsPosters';
import {
  Highlight,
  HighlightPackage,
  formatDuration,
  getHighlightWindow,
} from '@/lib/highlightClip';

interface Match {
  id: string;
  title: string;
  venue: string;
  status: string;
}

const DESIGN_STORAGE_KEY = 'gc-highlights-design';

export default function HighlightsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const score = useLiveScore(id);
  const [match, setMatch] = useState<Match | null>(null);
  const [pkg, setPkg] = useState<HighlightPackage | null>(null);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [loadingPkg, setLoadingPkg] = useState(true);
  const [mounted, setMounted] = useState(false);
  const [showReel, setShowReel] = useState(false);
  const [posterDesign, setPosterDesign] = useState<PosterDesignId>('editorial');
  const [posterClipIdx, setPosterClipIdx] = useState<number | null>(null);
  const pkgRef = useRef<HighlightPackage | null>(null);
  const matchRef = useRef<Match | null>(null);
  pkgRef.current = pkg;
  matchRef.current = match;

  useEffect(() => {
    setMounted(true);
    try {
      const saved = window.localStorage.getItem(DESIGN_STORAGE_KEY);
      if (saved === 'editorial' || saved === 'scrapbook' || saved === 'polaroid') {
        setPosterDesign(saved);
      }
    } catch {}
  }, []);

  const selectDesign = (next: PosterDesignId) => {
    setPosterDesign(next);
    try {
      window.localStorage.setItem(DESIGN_STORAGE_KEY, next);
    } catch {}
  };

  useEffect(() => {
    apiFetch(`/api/matches/${id}`).then(setMatch).catch(() => {});
  }, [id]);

  // Initial REST fetch — gated post-match package
  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || '';
    fetch(`${API}/api/highlights/${id}/package`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: HighlightPackage | null) => {
        if (data && typeof data === 'object' && 'ready' in data) {
          setPkg(data);
          setHighlights(data.ready && Array.isArray(data.highlights) ? data.highlights : []);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingPkg(false));
  }, [id]);

  // Socket — live moment count updates while match plays, auto-unlock on completion
  useEffect(() => {
    const API = process.env.NEXT_PUBLIC_API_URL || '';
    const socket = appSocket(API);
    socket.on('connect', () => {
      socket.emit('join:match', id);
      socket.emit('highlight:get', { matchId: id });
    });
    socket.on('highlight:package', (nextPkg: HighlightPackage) => {
      setPkg(nextPkg);
      setHighlights(nextPkg.ready && Array.isArray(nextPkg.highlights) ? nextPkg.highlights : []);
      setLoadingPkg(false);
    });
    socket.on('highlight:list', (list: Highlight[]) => {
      const ready = pkgRef.current?.ready === true || matchRef.current?.status === 'completed';
      if (ready) {
        setHighlights(Array.isArray(list) ? list : []);
      }
    });
    socket.on('highlights:ready', () => {
      socket.emit('highlight:get', { matchId: id });
      apiFetch(`/api/matches/${id}`).then(setMatch).catch(() => {});
    });
    return () => { socket.disconnect(); };
  }, [id]);

  const matchEnded = pkg?.ready === true || match?.status === 'completed';

  const foursCount = matchEnded
    ? highlights.filter((h) => h.type === '4').length
    : (pkg?.counts.fours ?? 0);
  const sixesCount = matchEnded
    ? highlights.filter((h) => h.type === '6').length
    : (pkg?.counts.sixes ?? 0);
  const wicketsCount = matchEnded
    ? highlights.filter((h) => h.type === 'W').length
    : (pkg?.counts.wickets ?? 0);

  const reelClips = highlights.filter((h) => Boolean(h.ytVideoId));
  const totalDurationSec = matchEnded
    ? reelClips.reduce((sum, h) => sum + getHighlightWindow(h).durationSec, 0)
    : (pkg?.counts.totalDurationSec ?? 0);

  const handleSelectPosterClip = (clip: Highlight) => {
    const idx = reelClips.findIndex((c) => c.id === clip.id);
    if (idx >= 0) setPosterClipIdx(idx);
    else if (reelClips.length > 0) setShowReel(true);
  };

  return (
    <div className="min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)] flex flex-col">
      <div className="relative flex-1 flex flex-col">
        <Watermark />

        <HighlightsNavbar
          matchId={id}
          matchTitle={mounted ? (match?.title ?? null) : null}
          matchEnded={Boolean(matchEnded)}
          isLive={Boolean(score) && !matchEnded}
          mounted={mounted}
        />

        <main className="max-w-6xl w-full mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 flex flex-col gap-7 sm:gap-9">
          {/* Loading state */}
          {(!mounted || loadingPkg) && (
            <div className="flex flex-col items-center justify-center py-24 gap-3">
              <div className="w-9 h-9 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" />
              <p className="text-xs font-medium text-[var(--gc-text-3)]">Loading match highlights…</p>
            </div>
          )}

          {mounted && !loadingPkg && (
            <>
              {/* ── 3-Design Poster Switcher Bar ── */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 max-w-[920px] w-full mx-auto">
                <div className="flex items-center gap-2 text-xs text-[var(--gc-text-3)] min-w-0">
                  <span className={matchEnded ? 'text-[var(--gc-green-ink)] font-semibold' : 'text-[var(--gc-ochre-ink)] font-semibold'}>
                    {matchEnded ? 'Full time' : match?.status === 'live' ? 'Live match' : 'Upcoming'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums truncate">
                    {matchEnded
                      ? `${reelClips.length} clip${reelClips.length === 1 ? '' : 's'}${totalDurationSec > 0 ? ` · ${formatDuration(totalDurationSec)}` : ''}`
                      : 'Highlights unlock after full time'}
                  </span>
                </div>

                {/* Segmented interactive selector for the 3 reference replicas */}
                <div
                  role="tablist"
                  aria-label="Choose poster layout design"
                  className="flex items-center gap-1 p-1 rounded-xl bg-[var(--gc-sunken)] border border-[var(--gc-border)] w-full sm:w-auto overflow-x-auto no-scrollbar"
                >
                  {POSTER_DESIGNS.map((d) => {
                    const active = posterDesign === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => selectDesign(d.id)}
                        className={`flex-1 sm:flex-none min-h-[38px] px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-[var(--gc-surface)] text-[var(--gc-text)] shadow-sm border border-[var(--gc-border-strong)]'
                            : 'text-[var(--gc-text-3)] hover:text-[var(--gc-text)] border border-transparent'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ── Active Poster Replica Showcase ── */}
              <HighlightsPosterShowcase
                design={posterDesign}
                matchTitle={match?.title || 'Match Highlights'}
                venue={match?.venue}
                matchEnded={Boolean(matchEnded)}
                isLive={Boolean(score) && !matchEnded}
                highlights={highlights}
                foursCount={foursCount}
                sixesCount={sixesCount}
                wicketsCount={wicketsCount}
                totalDurationSec={totalDurationSec}
                onPlayReel={() => setShowReel(true)}
                onSelectClip={handleSelectPosterClip}
                onWatchLive={() => router.push(`/match/${id}/watch`)}
              />

              {/* Live Match Scoreboard (when match hasn't finished yet) */}
              {!matchEnded && score && (
                <div className="max-w-[920px] w-full mx-auto">
                  <HighlightsScoreboard
                    score={score}
                    foursCount={foursCount}
                    sixesCount={sixesCount}
                    wicketsCount={wicketsCount}
                  />
                </div>
              )}

              {/* Post-match Complete Clip Archive Feed */}
              {matchEnded && (
                <div className="max-w-[920px] w-full mx-auto pt-2 border-t border-[var(--gc-border)]">
                  <HighlightsFeed
                    highlights={highlights}
                    foursCount={foursCount}
                    sixesCount={sixesCount}
                    wicketsCount={wicketsCount}
                  />
                </div>
              )}

              {/* Modal when user clicks a moment directly inside any of the 3 posters */}
              {posterClipIdx !== null && reelClips[posterClipIdx] && (
                <ClipPlayerModal
                  clips={reelClips}
                  initialIndex={posterClipIdx}
                  onClose={() => setPosterClipIdx(null)}
                />
              )}

              {/* Full Highlight Reel Modal */}
              {showReel && (
                <HighlightReel
                  highlights={highlights}
                  matchTitle={match?.title || 'Match Highlights'}
                  onClose={() => setShowReel(false)}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
