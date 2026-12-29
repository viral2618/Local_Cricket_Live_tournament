'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useLiveScore, isMeaningfulScore, type MatchScore } from '@/hooks/useLiveScore';
import { apiFetch } from '@/lib/api';
import { appSocket } from '@/lib/appSocket';
import HighlightsNavbar from '@/components/HighlightsNavbar';
import HighlightsScoreboard from '@/components/HighlightsScoreboard';
import HighlightsFeed, { ClipPlayerModal } from '@/components/HighlightsFeed';
import HighlightReel from '@/components/HighlightReel';
import Watermark from '@/components/Watermark';
import { TeamAvatar } from '@/components/Photo';
import {
  Highlight,
  HighlightPackage,
  formatDuration,
  getHighlightWindow,
  getYtThumbUrl,
} from '@/lib/highlightClip';

interface MatchInfo {
  id: string;
  title: string;
  venue: string;
  status: string;
  match_date?: string;
  team_home?: string;
  team_away?: string;
  team_logo_home?: string;
  team_logo_away?: string;
  live_score?: MatchScore | null;
}

const MOMENT_WORD: Record<string, string> = {
  '6': 'Six',
  '4': 'Four',
  'W': 'Wicket',
  'NB': 'No-ball',
  'WD': 'Wide',
};

function HighlightsSkeleton() {
  return (
    <div className="flex flex-col gap-8 animate-pulse" aria-label="Loading highlights">
      {/* Hero Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-6 items-stretch">
        <div className="flex flex-col justify-center gap-4">
          <div className="h-3.5 w-48 rounded bg-[var(--gc-skeleton-b)]" />
          <div className="h-11 w-4/5 rounded-lg bg-[var(--gc-skeleton-b)]" />
          <div className="h-16 w-full max-w-md rounded-xl bg-[var(--gc-skeleton-a)]" />
          <div className="flex items-center gap-3 pt-1">
            <div className="h-11 w-44 rounded-xl bg-[var(--gc-skeleton-b)]" />
            <div className="h-11 w-32 rounded-xl bg-[var(--gc-skeleton-a)]" />
          </div>
        </div>
        <div className="w-full aspect-video rounded-2xl bg-[var(--gc-skeleton-b)] border border-[var(--gc-border)]" />
      </div>

      {/* Stat Strip Skeleton */}
      <div className="grid grid-cols-2 sm:grid-cols-4 border-y border-[var(--gc-border)] py-5 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col gap-2 px-2 sm:px-4">
            <div className="h-8 w-16 rounded bg-[var(--gc-skeleton-b)]" />
            <div className="h-3 w-24 rounded bg-[var(--gc-skeleton-a)]" />
          </div>
        ))}
      </div>

      {/* Category & Video Cards Skeleton */}
      <div className="flex flex-col gap-5">
        <div className="h-10 w-full max-w-xl rounded-xl bg-[var(--gc-skeleton-a)]" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-6">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex flex-col gap-2.5">
              <div className="w-full aspect-video rounded-xl bg-[var(--gc-skeleton-b)]" />
              <div className="h-4 w-3/4 rounded bg-[var(--gc-skeleton-b)]" />
              <div className="h-3 w-1/2 rounded bg-[var(--gc-skeleton-a)]" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function HighlightsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const liveScore = useLiveScore(id);

  const [match, setMatch] = useState<MatchInfo | null>(null);
  const [pkg, setPkg] = useState<HighlightPackage | null>(null);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [loadingPkg, setLoadingPkg] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [showReel, setShowReel] = useState(false);
  const [featuredIdx, setFeaturedIdx] = useState<number | null>(null);
  const [heroImgBroken, setHeroImgBroken] = useState(false);

  const pkgRef = useRef<HighlightPackage | null>(null);
  const matchRef = useRef<MatchInfo | null>(null);
  const loadSeqRef = useRef(0);
  const readySignaledRef = useRef(false);
  const completionRefreshDoneRef = useRef(false);
  pkgRef.current = pkg;
  matchRef.current = match;

  useEffect(() => {
    setMounted(true);
    return () => {
      loadSeqRef.current += 1;
    };
  }, []);

  const loadData = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoadingPkg(true);
    setFetchError(null);
    const API = process.env.NEXT_PUBLIC_API_URL || '';

    try {
      const [matchRes, pkgRes] = await Promise.allSettled([
        apiFetch(`/api/matches/${id}`),
        fetch(`${API}/api/highlights/${id}/package`, { cache: 'no-store' }).then(async (r) => {
          if (!r.ok) {
            const msg = await r.text().catch(() => '');
            throw new Error(msg || `HTTP ${r.status}`);
          }
          return r.json() as Promise<HighlightPackage>;
        }),
      ]);

      if (seq !== loadSeqRef.current) return;

      if (matchRes.status === 'fulfilled' && matchRes.value) {
        setMatch(matchRes.value);
      }

      if (pkgRes.status === 'fulfilled' && pkgRes.value && typeof pkgRes.value === 'object' && 'ready' in pkgRes.value) {
        setPkg(pkgRes.value);
        setHighlights(
          pkgRes.value.ready && Array.isArray(pkgRes.value.highlights)
            ? pkgRes.value.highlights
            : []
        );
      } else if (matchRes.status === 'rejected' && pkgRes.status === 'rejected') {
        setFetchError('Unable to reach match highlights right now. Check your connection and retry.');
      } else if (pkgRes.status === 'rejected') {
        setFetchError('Highlight package could not be loaded for this match.');
      }
    } catch {
      if (seq !== loadSeqRef.current) return;
      setFetchError('Unable to load match highlights right now.');
    } finally {
      if (seq === loadSeqRef.current) {
        setLoadingPkg(false);
      }
    }
  }, [id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Real-time Socket.IO sync — live moment count updates + auto-unlock on full time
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
      setFetchError(null);
      setLoadingPkg(false);
    });
    socket.on('highlight:list', (list: Highlight[]) => {
      const ready =
        readySignaledRef.current ||
        pkgRef.current?.ready === true ||
        matchRef.current?.status === 'completed';
      if (ready) {
        setHighlights(Array.isArray(list) ? list : []);
      }
    });
    socket.on('highlights:ready', () => {
      readySignaledRef.current = true;
      socket.emit('highlight:get', { matchId: id });
      apiFetch(`/api/matches/${id}`).then(setMatch).catch(() => {});
    });
    return () => {
      socket.disconnect();
    };
  }, [id]);

  const effectiveScore: MatchScore | null =
    liveScore && isMeaningfulScore(liveScore)
      ? liveScore
      : match?.live_score && isMeaningfulScore(match.live_score)
        ? match.live_score
        : liveScore ?? match?.live_score ?? null;

  const matchEnded =
    pkg?.ready === true ||
    match?.status === 'completed' ||
    Boolean(effectiveScore?.matchOver);

  useEffect(() => {
    if (effectiveScore?.matchOver && pkg?.ready !== true && !completionRefreshDoneRef.current) {
      completionRefreshDoneRef.current = true;
      loadData();
    }
  }, [effectiveScore?.matchOver, pkg?.ready, loadData]);

  const useResolvedListCounts = pkg?.ready === true || highlights.length > 0;

  const foursCount = useResolvedListCounts
    ? highlights.filter((h) => h.type === '4').length
    : (pkg?.counts.fours ?? 0);
  const sixesCount = useResolvedListCounts
    ? highlights.filter((h) => h.type === '6').length
    : (pkg?.counts.sixes ?? 0);
  const wicketsCount = useResolvedListCounts
    ? highlights.filter((h) => h.type === 'W').length
    : (pkg?.counts.wickets ?? 0);

  const reelClips = highlights.filter((h) => Boolean(h.ytVideoId));
  const totalDurationSec = useResolvedListCounts
    ? reelClips.reduce((sum, h) => sum + getHighlightWindow(h).durationSec, 0)
    : (pkg?.counts.totalDurationSec ?? 0);
  const totalCaptured = useResolvedListCounts ? highlights.length : (pkg?.totalCaptured ?? 0);

  // Best available featured moment for hero video preview (prefer Wicket or Six)
  const featuredClip =
    reelClips.find((c) => c.type === 'W') ||
    reelClips.find((c) => c.type === '6') ||
    reelClips[0] ||
    null;

  const teamHome = match?.team_home || effectiveScore?.battingTeam || '';
  const teamAway = match?.team_away || effectiveScore?.bowlingTeam || '';
  const formattedDate = match?.match_date
    ? new Date(match.match_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : '';

  const openFeaturedClip = () => {
    if (!featuredClip) return;
    const idx = reelClips.findIndex((c) => c.id === featuredClip.id);
    if (idx >= 0) setFeaturedIdx(idx);
    else setShowReel(true);
  };

  // Auto-open specific clip when navigated via ?clip=<id> (e.g. from Career Clips Vault)
  const clipDeepLinkHandledRef = useRef(false);
  useEffect(() => {
    if (!mounted || clipDeepLinkHandledRef.current || reelClips.length === 0) return;
    try {
      const targetId = new URLSearchParams(window.location.search).get('clip');
      if (!targetId) return;
      const idx = reelClips.findIndex((c) => c.id === targetId);
      if (idx >= 0) {
        clipDeepLinkHandledRef.current = true;
        setFeaturedIdx(idx);
      }
    } catch {}
  }, [mounted, reelClips]);

  return (
    <div className="min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)] flex flex-col">
      <div className="relative flex-1 flex flex-col">
        <Watermark />

        <HighlightsNavbar
          matchId={id}
          matchTitle={mounted ? (match?.title ?? null) : null}
          matchEnded={Boolean(matchEnded)}
          isLive={Boolean(effectiveScore) && !matchEnded && match?.status === 'live'}
          mounted={mounted}
          hasReel={reelClips.length > 0}
          onPlayReel={() => setShowReel(true)}
        />

        <main className="relative z-10 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-8">
          {/* 1. Loading Skeleton */}
          {(!mounted || loadingPkg) && <HighlightsSkeleton />}

          {/* 2. Error State */}
          {mounted && !loadingPkg && fetchError && (
            <section
              role="alert"
              className="rounded-2xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
            >
              <div className="flex flex-col gap-1.5">
                <p className="text-xs font-bold uppercase tracking-[0.06em] text-[var(--gc-live-ink)]">
                  Highlights Unavailable
                </p>
                <h1 className="text-xl font-bold text-[var(--gc-text)]">
                  Could not load match highlights
                </h1>
                <p className="text-sm text-[var(--gc-text-2)]">{fetchError}</p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={loadData}
                  className="min-h-[42px] px-4 rounded-xl bg-[var(--gc-ochre)] hover:brightness-95 text-[#0d111f] text-xs font-bold cursor-pointer transition-all"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => router.push(`/match/${id}/watch`)}
                  className="min-h-[42px] px-4 rounded-xl bg-[var(--gc-raised)] hover:bg-[var(--gc-sunken)] border border-[var(--gc-border)] text-xs font-semibold text-[var(--gc-text)] cursor-pointer transition-colors"
                >
                  Back to Match
                </button>
              </div>
            </section>
          )}

          {/* 3. Live / Upcoming Pre-Match Highlight Vault */}
          {mounted && !loadingPkg && !fetchError && !matchEnded && (
            <>
              <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-6 items-stretch">
                <div className="flex flex-col justify-center gap-4">
                  <div className="flex items-center gap-2 flex-wrap text-xs font-semibold text-[var(--gc-text-3)]">
                    <span className={match?.status === 'live' ? 'text-[var(--gc-live-ink)]' : 'text-[var(--gc-ochre-ink)]'}>
                      {match?.status === 'live' ? 'Live Match' : 'Upcoming Match'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Highlights unlock at full time</span>
                    {match?.venue && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{match.venue}</span>
                      </>
                    )}
                  </div>

                  {(teamHome || teamAway) && (
                    <div className="flex items-center gap-2.5">
                      {teamHome && <TeamAvatar team={match?.team_logo_home || teamHome} name={teamHome} size="sm" ring />}
                      {teamAway && <TeamAvatar team={match?.team_logo_away || teamAway} name={teamAway} size="sm" ring overlap />}
                      <span className="text-xs font-medium text-[var(--gc-text-2)] ml-1">
                        {teamHome && teamAway ? `${teamHome} vs ${teamAway}` : (teamHome || teamAway)}
                      </span>
                    </div>
                  )}

                  <h1
                    className="font-anton text-[clamp(30px,5vw,48px)] leading-[1.03] tracking-[0.01em] text-[var(--gc-text)]"
                    style={{ textWrap: 'balance' }}
                  >
                    {match?.title || 'Match Highlights'}
                  </h1>

                  <p className="text-sm text-[var(--gc-text-2)] leading-relaxed max-w-[54ch]">
                    Every six, boundary, and wicket is automatically timestamped during play and unlocked as trimmed highlight clips once the match finishes.
                  </p>

                  <div className="flex items-center gap-3 flex-wrap pt-1">
                    <button
                      type="button"
                      onClick={() => router.push(`/match/${id}/watch`)}
                      className="min-h-[44px] inline-flex items-center gap-2 px-5 rounded-xl bg-[var(--gc-ochre)] hover:brightness-95 text-[#0d111f] text-sm font-bold transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <polygon points="5 3 19 12 5 21 5 3" />
                      </svg>
                      Watch Live Match
                    </button>
                    {totalCaptured > 0 && (
                      <span className="text-xs font-semibold text-[var(--gc-text-3)] tabular-nums">
                        {totalCaptured} moment{totalCaptured === 1 ? '' : 's'} queued
                      </span>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-5 sm:p-6 flex flex-col justify-between gap-5">
                  <div>
                    <p className="text-xs font-semibold text-[var(--gc-ochre-ink)]">Highlight Capture Queue</p>
                    <h2 className="text-lg font-bold text-[var(--gc-text)] mt-1">
                      Recording key deliveries
                    </h2>
                    <p className="text-xs text-[var(--gc-text-3)] mt-1 leading-relaxed">
                      Clips stay locked until full time so live broadcast feeds never appear inside Highlights.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-x-4 gap-y-4 pt-4 border-t border-[var(--gc-border)]">
                    {[
                      { label: 'Sixes queued', value: sixesCount, color: 'var(--gc-ochre-ink)' },
                      { label: 'Fours queued', value: foursCount, color: 'var(--gc-green-ink)' },
                      { label: 'Wickets queued', value: wicketsCount, color: 'var(--gc-live-ink)' },
                      { label: 'Est. reel time', value: totalDurationSec > 0 ? formatDuration(totalDurationSec) : '0:00', color: 'var(--gc-text)' },
                    ].map((st) => (
                      <div key={st.label} className="flex flex-col gap-0.5">
                        <span
                          className="text-3xl leading-none tabular-nums"
                          style={{
                            color: st.color,
                            fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
                            fontWeight: 700,
                          }}
                        >
                          {st.value}
                        </span>
                        <span className="text-xs text-[var(--gc-text-3)]">{st.label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              {effectiveScore && (
                <HighlightsScoreboard
                  score={effectiveScore}
                  foursCount={foursCount}
                  sixesCount={sixesCount}
                  wicketsCount={wicketsCount}
                />
              )}
            </>
          )}

          {/* 4. Completed Match — Premium Video-First Highlights Experience */}
          {mounted && !loadingPkg && !fetchError && matchEnded && (
            <>
              <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-6 lg:gap-8 items-stretch">
                {/* Left Match Header, Teams, Score & Innings Context */}
                <div className="flex flex-col justify-center gap-4">
                  <div className="flex items-center gap-2 flex-wrap text-xs font-semibold text-[var(--gc-text-3)]">
                    <span className="text-[var(--gc-green-ink)]">Full Time</span>
                    {match?.venue && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{match.venue}</span>
                      </>
                    )}
                    {formattedDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formattedDate}</span>
                      </>
                    )}
                    {totalDurationSec > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {reelClips.length} clip{reelClips.length === 1 ? '' : 's'} · {formatDuration(totalDurationSec)}
                        </span>
                      </>
                    )}
                  </div>

                  {(teamHome || teamAway) && (
                    <div className="flex items-center gap-2.5">
                      {teamHome && <TeamAvatar team={match?.team_logo_home || teamHome} name={teamHome} size="sm" ring />}
                      {teamAway && <TeamAvatar team={match?.team_logo_away || teamAway} name={teamAway} size="sm" ring overlap />}
                      <span className="text-xs font-semibold text-[var(--gc-text-2)] ml-1 truncate">
                        {teamHome && teamAway ? `${teamHome} vs ${teamAway}` : (teamHome || teamAway)}
                      </span>
                    </div>
                  )}

                  <h1
                    className="font-anton text-[clamp(30px,5vw,48px)] leading-[1.03] tracking-[0.01em] text-[var(--gc-text)]"
                    style={{ textWrap: 'balance' }}
                  >
                    {match?.title || 'Match Highlights'}
                  </h1>

                  {/* Compact Score & Innings Summary */}
                  {effectiveScore && isMeaningfulScore(effectiveScore) && (
                    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5 py-2.5 px-3.5 rounded-xl bg-[var(--gc-surface)] border border-[var(--gc-border)] w-fit max-w-full">
                      <div className="flex items-baseline gap-2">
                        <span className="text-xs font-bold text-[var(--gc-text-2)]">
                          {effectiveScore.battingTeam || teamHome}
                        </span>
                        <span
                          className="text-2xl leading-none text-[var(--gc-text)] tabular-nums"
                          style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
                        >
                          {effectiveScore.runs}/{effectiveScore.wickets}
                        </span>
                        <span className="text-xs text-[var(--gc-text-3)] tabular-nums">
                          ({effectiveScore.overs}/{effectiveScore.totalOvers} ov)
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-[var(--gc-text-3)]">
                        <span>Inning {effectiveScore.inning}</span>
                        {effectiveScore.target ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[var(--gc-ochre-ink)] font-semibold tabular-nums">
                              Target {effectiveScore.target}
                            </span>
                          </>
                        ) : effectiveScore.crr > 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">CRR {effectiveScore.crr.toFixed(2)}</span>
                          </>
                        ) : null}
                      </div>
                    </div>
                  )}

                  {/* Primary Action CTA + Secondary */}
                  <div className="flex items-center gap-3 flex-wrap pt-1">
                    {reelClips.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowReel(true)}
                        className="min-h-[46px] inline-flex items-center gap-2 px-6 rounded-xl bg-[var(--gc-ochre)] hover:brightness-95 text-[#0d111f] text-sm font-bold transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <polygon points="5 3 19 12 5 21 5 3" />
                        </svg>
                        Play Match Reel
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => router.push(`/match/${id}/watch?tab=report`)}
                      className="min-h-[46px] inline-flex items-center gap-1.5 px-4 rounded-xl text-sm font-semibold text-[var(--gc-text)] bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)] border border-[var(--gc-border)] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Full Scorecard & Report
                    </button>
                  </div>
                </div>

                {/* Right 16:9 Featured Video Highlight Frame */}
                <button
                  type="button"
                  disabled={!featuredClip}
                  onClick={openFeaturedClip}
                  aria-label={featuredClip ? `Watch featured moment: ${featuredClip.label}` : 'No highlight video available yet'}
                  className={`group relative w-full aspect-video lg:aspect-auto lg:min-h-[260px] lg:h-full rounded-2xl overflow-hidden border border-[var(--gc-border-strong)] bg-[var(--gc-sunken)] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-ochre)] ${
                    featuredClip ? 'cursor-pointer' : 'cursor-default'
                  }`}
                >
                  {featuredClip && !heroImgBroken ? (
                    <img
                      src={getYtThumbUrl(featuredClip.ytVideoId, 'hqdefault')}
                      alt={featuredClip.label}
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgBroken(true)}
                      className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-[var(--gc-surface)] p-6 text-center">
                      <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="text-[var(--gc-text-3)]" aria-hidden="true">
                        <polygon points="5 3 19 12 5 21 5 3" />
                      </svg>
                      <span className="text-xs font-semibold text-[var(--gc-text-3)]">
                        {featuredClip ? featuredClip.label : 'No video clips recorded for this match'}
                      </span>
                    </div>
                  )}

                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />

                  {featuredClip && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <span className="w-14 h-14 rounded-full bg-white/95 text-[#0d111f] flex items-center justify-center shadow-lg transition-transform duration-150 group-hover:scale-105">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" className="ml-0.5" aria-hidden="true">
                          <polygon points="5 3 19 12 5 21 5 3" />
                        </svg>
                      </span>
                    </div>
                  )}

                  <div className="pointer-events-none absolute inset-x-0 bottom-0 p-4 flex items-end justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-white/80">
                        {featuredClip
                          ? `Featured ${MOMENT_WORD[featuredClip.type] || 'Moment'}${featuredClip.batter ? ` · ${featuredClip.batter}` : ''}`
                          : 'Match Archive'}
                      </p>
                      <p className="text-sm sm:text-base font-bold text-white truncate">
                        {featuredClip ? featuredClip.label : 'Waiting for highlight clips'}
                      </p>
                    </div>
                    {featuredClip && (
                      <span className="px-2 py-0.5 rounded bg-black/75 text-xs font-semibold text-white tabular-nums shrink-0">
                        {formatDuration(getHighlightWindow(featuredClip).durationSec)}
                      </span>
                    )}
                  </div>
                </button>
              </section>

              {/* Hairline-Divided 4-Column Stat Strip */}
              <section className="grid grid-cols-2 sm:grid-cols-4 border-y border-[var(--gc-border)] py-5 gap-y-5">
                {[
                  { label: 'Match Highlights', value: highlights.length, color: 'var(--gc-text)' },
                  { label: 'Sixes', value: sixesCount, color: 'var(--gc-ochre-ink)' },
                  { label: 'Fours', value: foursCount, color: 'var(--gc-green-ink)' },
                  { label: 'Wickets', value: wicketsCount, color: 'var(--gc-live-ink)' },
                ].map((s, idx) => (
                  <div
                    key={s.label}
                    className={`flex flex-col gap-1 px-2 sm:px-5 ${
                      idx > 0 ? 'sm:border-l sm:border-[var(--gc-border)]' : 'sm:pl-0'
                    }`}
                  >
                    <span
                      className="text-3xl sm:text-4xl leading-none tabular-nums"
                      style={{
                        color: s.color,
                        fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
                        fontWeight: 700,
                      }}
                    >
                      {s.value}
                    </span>
                    <span className="text-xs font-medium text-[var(--gc-text-3)]">{s.label}</span>
                  </div>
                ))}
              </section>

              {/* Category Tabs, Recent Highlights Rail & 16:9 Highlights Video Grid */}
              <HighlightsFeed
                highlights={highlights}
                foursCount={foursCount}
                sixesCount={sixesCount}
                wicketsCount={wicketsCount}
                matchEnded={Boolean(matchEnded)}
              />

              {/* Featured Single Clip Player */}
              {featuredIdx !== null && reelClips[featuredIdx] && (
                <ClipPlayerModal
                  clips={reelClips}
                  initialIndex={featuredIdx}
                  matchEnded={Boolean(matchEnded)}
                  onClose={() => setFeaturedIdx(null)}
                />
              )}

              {/* Full Match Highlight Reel Player */}
              {showReel && (
                <HighlightReel
                  highlights={highlights}
                  matchTitle={match?.title || 'Match Highlights'}
                  matchEnded={Boolean(matchEnded)}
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
