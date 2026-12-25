'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useLiveScore } from '@/hooks/useLiveScore';
import { apiFetch } from '@/lib/api';
import { appSocket } from '@/lib/appSocket';
import HighlightsNavbar from '@/components/HighlightsNavbar';
import HighlightsScoreboard from '@/components/HighlightsScoreboard';
import HighlightsFeed from '@/components/HighlightsFeed';
import HighlightReel from '@/components/HighlightReel';
import Watermark from '@/components/Watermark';
import {
  Highlight,
  HighlightPackage,
  formatDuration,
  getHighlightWindow,
  getYtThumbUrl,
} from '@/lib/highlightClip';

interface Match {
  id: string;
  title: string;
  venue: string;
  status: string;
}

const MOMENT_WORD: Record<string, string> = {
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
  const [heroImgBroken, setHeroImgBroken] = useState(false);
  const pkgRef = useRef<HighlightPackage | null>(null);
  const matchRef = useRef<Match | null>(null);
  pkgRef.current = pkg;
  matchRef.current = match;

  useEffect(() => { setMounted(true); }, []);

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
  const totalCaptured = matchEnded ? highlights.length : (pkg?.totalCaptured ?? 0);

  // Pick a signature moment (prefer Wicket or Six) for the hero broadcast preview frame
  const featuredClip =
    reelClips.find((c) => c.type === 'W') ||
    reelClips.find((c) => c.type === '6') ||
    reelClips[0] ||
    null;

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

        <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-8">
          {/* Loading state */}
          {(!mounted || loadingPkg) && (
            <div className="flex flex-col items-center justify-center py-24 gap-3">
              <div className="w-9 h-9 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" />
              <p className="text-xs font-medium text-[var(--gc-text-3)]">Loading match highlights…</p>
            </div>
          )}

          {/* State 1: Match still live / upcoming (gated post-match vault) */}
          {mounted && !loadingPkg && !matchEnded && (
            <>
              <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-6 items-stretch">
                <div className="flex flex-col justify-center gap-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--gc-text-3)]">
                    <span>{match?.status === 'live' ? 'Live match' : 'Upcoming'}</span>
                    <span aria-hidden="true">·</span>
                    <span>Highlights unlock after full time</span>
                  </div>

                  <h1
                    className="font-anton text-[clamp(30px,5vw,48px)] leading-[1.02] tracking-[0.01em] text-[var(--gc-text)]"
                    style={{ textWrap: 'balance' }}
                  >
                    {match?.title || 'Match Highlights'}
                  </h1>

                  <p className="text-sm text-[var(--gc-text-2)] leading-relaxed max-w-[56ch]">
                    Har six, four aur wicket ka exact timestamp live save ho raha hai. Match khatam hote hi yahan sirf clipped moments play honge.
                  </p>

                  {match?.venue && (
                    <div className="flex items-center gap-2 text-xs text-[var(--gc-text-3)]">
                      <span>{match.venue}</span>
                      {totalCaptured > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {totalCaptured} moment{totalCaptured === 1 ? '' : 's'} queued
                          </span>
                        </>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => router.push(`/match/${id}/watch`)}
                      className="min-h-[44px] inline-flex items-center gap-2 px-5 rounded-xl bg-[var(--gc-ochre)] hover:brightness-95 text-[#0d111f] text-sm font-bold transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                        <polygon points="5 3 19 12 5 21 5 3" />
                      </svg>
                      Watch Live Match
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-5 flex flex-col justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-[var(--gc-ochre-ink)]">Vault status</p>
                    <h2 className="text-lg font-bold text-[var(--gc-text)] mt-1">
                      Recording key deliveries
                    </h2>
                    <p className="text-xs text-[var(--gc-text-3)] mt-1 leading-relaxed">
                      Clips stay locked during play so you never see raw live video inside highlights.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-x-4 gap-y-4 pt-3 border-t border-[var(--gc-border)]">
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

              {score && (
                <HighlightsScoreboard
                  score={score}
                  foursCount={foursCount}
                  sixesCount={sixesCount}
                  wicketsCount={wicketsCount}
                />
              )}
            </>
          )}

          {/* State 2: Match completed — Editorial Broadcast Highlights Hero + Clip Grid */}
          {mounted && !loadingPkg && matchEnded && (
            <>
              <section className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-6 lg:gap-8 items-stretch">
                {/* Left focal header */}
                <div className="flex flex-col justify-center gap-4">
                  <div className="flex items-center gap-2 flex-wrap text-xs font-semibold text-[var(--gc-text-3)]">
                    <span className="text-[var(--gc-green-ink)]">Full time</span>
                    <span aria-hidden="true">·</span>
                    <span>Highlights ready</span>
                    {totalDurationSec > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {reelClips.length} clips · {formatDuration(totalDurationSec)}
                        </span>
                      </>
                    )}
                  </div>

                  <h1
                    className="font-anton text-[clamp(32px,5.2vw,52px)] leading-[1.02] tracking-[0.01em] text-[var(--gc-text)]"
                    style={{ textWrap: 'balance' }}
                  >
                    {match?.title || 'Match Highlights'}
                  </h1>

                  {match?.venue && (
                    <p className="text-sm text-[var(--gc-text-2)]">{match.venue}</p>
                  )}

                  <div className="flex items-center gap-3 flex-wrap pt-1">
                    {reelClips.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowReel(true)}
                        className="min-h-[46px] inline-flex items-center gap-2 px-6 rounded-xl bg-[var(--gc-ochre)] hover:brightness-95 text-[#0d111f] text-sm font-bold transition-transform active:scale-[0.98] whitespace-nowrap cursor-pointer"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                          <polygon points="5 3 19 12 5 21 5 3" />
                        </svg>
                        Play Highlight Reel
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => router.push(`/match/${id}/watch?tab=report`)}
                      className="min-h-[46px] inline-flex items-center gap-1.5 px-4 rounded-xl text-sm font-semibold text-[var(--gc-text)] bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)] border border-[var(--gc-border)] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Match Report
                    </button>
                  </div>
                </div>

                {/* Right 16:9 Featured Moment Preview */}
                <button
                  type="button"
                  disabled={!featuredClip}
                  onClick={() => featuredClip && setShowReel(true)}
                  aria-label={featuredClip ? `Play highlight reel starting with ${featuredClip.label}` : 'No playable highlight video yet'}
                  className={`group relative w-full min-h-[210px] lg:h-full rounded-2xl overflow-hidden border border-[var(--gc-border-strong)] bg-[#0b0e14] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-ochre)] ${
                    featuredClip ? 'cursor-pointer' : 'cursor-default'
                  }`}
                >
                  {featuredClip && !heroImgBroken ? (
                    <img
                      src={getYtThumbUrl(featuredClip.ytVideoId, 'hqdefault')}
                      alt={featuredClip.label}
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgBroken(true)}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div
                      className="w-full h-full flex items-center justify-center"
                      style={{ background: 'linear-gradient(135deg, #161b26 0%, #0b0e14 100%)' }}
                    >
                      <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="1.6">
                        <polygon points="5 3 19 12 5 21 5 3" />
                      </svg>
                    </div>
                  )}

                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />

                  {featuredClip && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <span className="w-14 h-14 rounded-full bg-white/95 text-[#0d111f] flex items-center justify-center shadow-xl transition-transform duration-200 group-hover:scale-105">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" className="ml-0.5">
                          <polygon points="5 3 19 12 5 21 5 3" />
                        </svg>
                      </span>
                    </div>
                  )}

                  <div className="pointer-events-none absolute inset-x-0 bottom-0 p-4 flex items-end justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-white/75">
                        {featuredClip ? `Featured ${MOMENT_WORD[featuredClip.type] || 'Moment'}` : 'Match Vault'}
                      </p>
                      <p className="text-sm sm:text-base font-bold text-white truncate">
                        {featuredClip ? featuredClip.label : 'No video moments captured yet'}
                      </p>
                    </div>
                    {totalDurationSec > 0 && (
                      <span className="text-xs font-semibold text-white tabular-nums shrink-0">
                        {formatDuration(totalDurationSec)}
                      </span>
                    )}
                  </div>
                </button>
              </section>

              {/* Full-width hairline-divided 4-column stat strip */}
              <section className="grid grid-cols-2 sm:grid-cols-4 border-y border-[var(--gc-border)] py-5 gap-y-5">
                {[
                  { label: 'Sixes', value: sixesCount, color: 'var(--gc-ochre-ink)' },
                  { label: 'Fours', value: foursCount, color: 'var(--gc-green-ink)' },
                  { label: 'Wickets', value: wicketsCount, color: 'var(--gc-live-ink)' },
                  { label: 'Total Reel', value: formatDuration(totalDurationSec), color: 'var(--gc-text)' },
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

              <HighlightsFeed
                highlights={highlights}
                foursCount={foursCount}
                sixesCount={sixesCount}
                wicketsCount={wicketsCount}
              />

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
