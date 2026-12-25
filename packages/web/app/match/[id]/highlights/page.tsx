'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useLiveScore } from '@/hooks/useLiveScore';
import { apiFetch } from '@/lib/api';
import { appSocket } from '@/lib/appSocket';
import HighlightsNavbar from '@/components/HighlightsNavbar';
import { ClipPlayerModal } from '@/components/HighlightsFeed';
import HighlightReel from '@/components/HighlightReel';
import {
  HighlightsPosterShowcase,
  POSTER_DESIGNS,
  PosterDesignId,
} from '@/components/HighlightsPosters';
import {
  Highlight,
  HighlightPackage,
  formatDuration,
  formatTime,
  getHighlightWindow,
} from '@/lib/highlightClip';

interface Match {
  id: string;
  title: string;
  venue: string;
  status: string;
}

const DESIGN_STORAGE_KEY = 'gc-highlights-design';

const PAGE_THEME: Record<
  PosterDesignId,
  {
    bg: string;
    surface: string;
    ink: string;
    muted: string;
    border: string;
    accentBg: string;
    accentInk: string;
    tabActiveBg: string;
    tabActiveInk: string;
    badgeSix: string;
    badgeFour: string;
    badgeWicket: string;
  }
> = {
  editorial: {
    bg: '#DDD7C8',
    surface: '#EAE4D7',
    ink: '#171716',
    muted: 'rgba(23, 23, 22, 0.66)',
    border: 'rgba(23, 23, 22, 0.16)',
    accentBg: '#D33F30',
    accentInk: '#FAF6EE',
    tabActiveBg: '#171716',
    tabActiveInk: '#FAF6EE',
    badgeSix: '#1E59A8',
    badgeFour: '#A16207',
    badgeWicket: '#D33F30',
  },
  scrapbook: {
    bg: '#E3DBD0',
    surface: '#EDE6DB',
    ink: '#5E162B',
    muted: 'rgba(94, 22, 43, 0.68)',
    border: 'rgba(94, 22, 43, 0.22)',
    accentBg: '#5E162B',
    accentInk: '#FAF6EE',
    tabActiveBg: '#5E162B',
    tabActiveInk: '#FAF6EE',
    badgeSix: '#5E162B',
    badgeFour: '#7C2D12',
    badgeWicket: '#991B1B',
  },
  polaroid: {
    bg: '#E5E1D4',
    surface: '#EFECE2',
    ink: '#122436',
    muted: 'rgba(18, 36, 54, 0.65)',
    border: 'rgba(18, 36, 54, 0.18)',
    accentBg: '#D97736',
    accentInk: '#FAF8F2',
    tabActiveBg: '#122436',
    tabActiveInk: '#FAF8F2',
    badgeSix: '#122436',
    badgeFour: '#0F766E',
    badgeWicket: '#B45309',
  },
};

const MOMENT_TYPE_LABEL: Record<string, string> = {
  '6': 'Six',
  '4': 'Four',
  'W': 'Wicket',
  'NB': 'No-ball',
  'WD': 'Wide',
};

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
  const [momentFilter, setMomentFilter] = useState<'all' | '6' | '4' | 'W'>('all');
  const [showIndexDrawer, setShowIndexDrawer] = useState(false);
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

  const filteredClips =
    momentFilter === 'all' ? reelClips : reelClips.filter((h) => h.type === momentFilter);

  const handleSelectPosterClip = (clip: Highlight) => {
    const idx = reelClips.findIndex((c) => c.id === clip.id);
    if (idx >= 0) setPosterClipIdx(idx);
    else if (reelClips.length > 0) setShowReel(true);
  };

  const t = PAGE_THEME[posterDesign];

  return (
    <div
      className="min-h-screen flex flex-col transition-colors duration-200"
      style={{ backgroundColor: t.bg, color: t.ink }}
    >
      <HighlightsNavbar
        matchId={id}
        matchTitle={mounted ? (match?.title ?? null) : null}
        matchEnded={Boolean(matchEnded)}
        isLive={Boolean(score) && !matchEnded}
        mounted={mounted}
        design={posterDesign}
        hasReel={reelClips.length > 0}
        onPlayReel={() => setShowReel(true)}
      />

      <main className="max-w-5xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-7 flex flex-col gap-5 sm:gap-6">
        {(!mounted || loadingPkg) && (
          <div className="flex flex-col items-center justify-center py-24 gap-3">
            <div
              className="w-8 h-8 border-2 rounded-full animate-spin"
              style={{ borderColor: t.border, borderTopColor: t.ink }}
            />
            <p className="text-xs font-semibold" style={{ color: t.muted }}>
              Loading match highlights…
            </p>
          </div>
        )}

        {mounted && !loadingPkg && (
          <>
            {/* ── Compact Paper-Themed Controls & 3-Design Switcher ── */}
            <div
              className="max-w-[820px] w-full mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b"
              style={{ borderColor: t.border }}
            >
              <div className="flex items-center gap-2 text-xs font-semibold min-w-0">
                <span style={{ color: matchEnded ? t.ink : '#B91C1C' }}>
                  {matchEnded ? 'Full time' : match?.status === 'live' ? 'Live match' : 'Upcoming'}
                </span>
                <span aria-hidden="true" style={{ color: t.muted }}>·</span>
                <span className="tabular-nums truncate" style={{ color: t.muted }}>
                  {matchEnded
                    ? `${reelClips.length} clip${reelClips.length === 1 ? '' : 's'}${totalDurationSec > 0 ? ` · ${formatDuration(totalDurationSec)}` : ''}`
                    : `${sixesCount} Sixes · ${foursCount} Fours · ${wicketsCount} Wickets queued`}
                </span>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <div
                  role="tablist"
                  aria-label="Choose highlights poster layout"
                  className="inline-flex items-center p-0.5 border"
                  style={{ backgroundColor: t.surface, borderColor: t.border }}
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
                        className="min-h-[34px] px-3 text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        style={
                          active
                            ? { backgroundColor: t.tabActiveBg, color: t.tabActiveInk }
                            : { color: t.muted }
                        }
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>

                {matchEnded && reelClips.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowIndexDrawer((s) => !s)}
                    className="min-h-[36px] px-3 border text-xs font-bold whitespace-nowrap cursor-pointer transition-opacity hover:opacity-80"
                    style={{
                      backgroundColor: showIndexDrawer ? t.tabActiveBg : t.surface,
                      color: showIndexDrawer ? t.tabActiveInk : t.ink,
                      borderColor: t.border,
                    }}
                  >
                    {showIndexDrawer ? 'Hide Index' : `All Clips (${reelClips.length})`}
                  </button>
                )}
              </div>
            </div>

            {/* ── Live Score Strip when match hasn't ended yet (styled cleanly on paper) ── */}
            {!matchEnded && score && (
              <section
                className="max-w-[820px] w-full mx-auto px-4 py-3 border flex items-center justify-between gap-4 flex-wrap"
                style={{ backgroundColor: t.surface, borderColor: t.border }}
              >
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <span
                    className="text-base sm:text-lg font-black"
                    style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
                  >
                    {score.battingTeam} {score.runs}/{score.wickets}
                  </span>
                  <span className="text-xs font-semibold tabular-nums" style={{ color: t.muted }}>
                    ({score.overs}/{score.totalOvers} ov) · vs {score.bowlingTeam}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => router.push(`/match/${id}/watch`)}
                  className="min-h-[36px] px-3.5 text-xs font-bold cursor-pointer"
                  style={{ backgroundColor: t.accentBg, color: t.accentInk }}
                >
                  Watch Live Match
                </button>
              </section>
            )}

            {/* ── The Exact Poster Replica Centerpiece ── */}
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

            {/* ── Paper-Native Editorial Index Drawer (zero YouTube thumbnails, zero dark boxes) ── */}
            {matchEnded && showIndexDrawer && (
              <section
                aria-label="Match highlights index"
                className="max-w-[820px] w-full mx-auto border p-4 sm:p-6 flex flex-col gap-4"
                style={{ backgroundColor: t.surface, borderColor: t.border }}
              >
                <div
                  className="flex items-center justify-between gap-3 flex-wrap pb-3 border-b"
                  style={{ borderColor: t.border }}
                >
                  <div className="flex items-baseline gap-2.5">
                    <h2
                      className="text-xl sm:text-2xl font-black tracking-[-0.02em]"
                      style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
                    >
                      Programme Index
                    </h2>
                    <span className="text-xs font-semibold tabular-nums" style={{ color: t.muted }}>
                      {filteredClips.length} clip{filteredClips.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 flex-wrap">
                    {[
                      { id: 'all' as const, label: 'All' },
                      { id: '6' as const, label: `Sixes (${sixesCount})` },
                      { id: '4' as const, label: `Fours (${foursCount})` },
                      { id: 'W' as const, label: `Wickets (${wicketsCount})` },
                    ].map((tab) => {
                      const active = momentFilter === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setMomentFilter(tab.id)}
                          className="min-h-[34px] px-2.5 text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap"
                          style={
                            active
                              ? { backgroundColor: t.tabActiveBg, color: t.tabActiveInk, borderColor: t.tabActiveBg }
                              : { borderColor: t.border, color: t.muted }
                          }
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {filteredClips.length === 0 ? (
                  <p className="text-xs font-semibold py-4 text-center" style={{ color: t.muted }}>
                    No playable clips recorded under this category yet.
                  </p>
                ) : (
                  <div className="divide-y" style={{ borderColor: t.border }}>
                    {filteredClips.map((clip, i) => {
                      const win = getHighlightWindow(clip);
                      const typeColor =
                        clip.type === '6' ? t.badgeSix : clip.type === 'W' ? t.badgeWicket : t.badgeFour;
                      return (
                        <button
                          key={clip.id}
                          type="button"
                          onClick={() => handleSelectPosterClip(clip)}
                          className="w-full min-h-[46px] py-2.5 px-1 flex items-center justify-between gap-3 text-left hover:opacity-75 transition-opacity cursor-pointer"
                          style={{ borderColor: t.border }}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="text-xs font-bold tabular-nums w-6 shrink-0" style={{ color: t.muted }}>
                              {String(i + 1).padStart(2, '0')}
                            </span>
                            <span className="text-xs font-extrabold uppercase tracking-[0.04em] shrink-0" style={{ color: typeColor }}>
                              {MOMENT_TYPE_LABEL[clip.type] || 'Moment'}
                            </span>
                            <span className="text-sm font-bold truncate">{clip.label}</span>
                            {clip.batter && (
                              <span className="hidden sm:inline text-xs truncate" style={{ color: t.muted }}>
                                · {clip.batter}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-xs font-semibold tabular-nums" style={{ color: t.muted }}>
                              {formatTime(win.durationSec)}
                            </span>
                            <span
                              className="px-2.5 py-1 text-[11px] font-bold"
                              style={{ backgroundColor: t.tabActiveBg, color: t.tabActiveInk }}
                            >
                              Play
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Modal when user clicks any panel inside the 3 posters or Programme Index */}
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
  );
}
