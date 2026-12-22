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
import IgReelStudio from '@/components/IgReelStudio';
import Watermark from '@/components/Watermark';
import {
  Highlight,
  HighlightPackage,
  formatDuration,
  getYtThumbUrl,
  getHighlightWindow,
} from '@/lib/highlightClip';

interface Match {
  id: string;
  title: string;
  venue: string;
  status: string;
}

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
  const [showIgStudio, setShowIgStudio] = useState(false);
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

  const matchEnded =
    pkg?.ready === true || match?.status === 'completed';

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
  const heroThumb = reelClips[0]?.ytVideoId ? getYtThumbUrl(reelClips[0].ytVideoId, 'hqdefault') : null;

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

        <main className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
          {/* ── LOADING STATE ── */}
          {(!mounted || loadingPkg) && (
            <div className="flex justify-center py-20">
              <div className="relative w-10 h-10">
                <div className="absolute inset-0 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" />
                <div
                  className="absolute inset-1.5 border-2 border-transparent border-b-[var(--gc-green)] rounded-full animate-spin"
                  style={{ animationDirection: 'reverse', animationDuration: '0.7s' }}
                />
              </div>
            </div>
          )}

          {/* ── STATE 1: MATCH NOT COMPLETED YET (GATED POST-MATCH VAULT) ── */}
          {mounted && !loadingPkg && !matchEnded && (
            <>
              <div className="flex flex-col gap-1">
                <h1 className="font-anton text-[clamp(26px,5vw,38px)] leading-none tracking-[0.01em]">
                  {match?.title || 'Match Highlights'}
                </h1>
                {match?.venue && (
                  <p className="text-[var(--gc-text-3)] text-sm flex items-center gap-1.5">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
                    {match.venue}
                  </p>
                )}
              </div>

              {/* Post-Match Unlock Banner */}
              <section className="rounded-2xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] overflow-hidden">
                <div className="h-[2px] bg-gradient-to-r from-transparent via-[var(--gc-ochre)] to-transparent" />
                <div className="p-5 sm:p-6 flex flex-col gap-5">
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex items-start gap-3.5 max-w-xl">
                      <div className="w-11 h-11 rounded-xl bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/40 flex items-center justify-center flex-shrink-0 text-[var(--gc-ochre-ink)]">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                        </svg>
                      </div>
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2
                            className="text-[var(--gc-text)] text-xl leading-none tracking-[0.02em]"
                            style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
                          >
                            HIGHLIGHTS UNLOCK AFTER FULL TIME
                          </h2>
                          {match?.status === 'live' && (
                            <span className="text-[10px] font-bold tracking-[0.08em] px-2 py-0.5 rounded bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] border border-[var(--gc-live)]/30">
                              RECORDING LIVE
                            </span>
                          )}
                        </div>
                        <p className="text-[var(--gc-text-2)] text-sm leading-relaxed">
                          Har Six, Four aur Wicket ka exact timestamp background me capture ho raha hai. Jaise hi match complete hoga, sirf cut kiye hue moment clips yahan unlock honge.
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() => router.push(`/match/${id}/watch`)}
                      className="flex-shrink-0 flex items-center gap-2 bg-[var(--gc-ochre)] hover:opacity-90 text-[var(--gc-bg)] font-bold text-xs px-4 py-2.5 rounded-xl transition-transform active:scale-95"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                        <polygon points="5 3 19 12 5 21 5 3" />
                      </svg>
                      Watch Live Match
                    </button>
                  </div>

                  {/* Captured Moments Counter Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {[
                      { label: 'SIXES QUEUED', value: sixesCount, ink: 'var(--gc-ochre-ink)', tint: 'var(--gc-ochre-tint)' },
                      { label: 'FOURS QUEUED', value: foursCount, ink: 'var(--gc-green-ink)', tint: 'var(--gc-green-tint)' },
                      { label: 'WICKETS QUEUED', value: wicketsCount, ink: 'var(--gc-live-ink)', tint: 'var(--gc-live-tint)' },
                      {
                        label: 'EST. REEL TIME',
                        value: totalDurationSec > 0 ? formatDuration(totalDurationSec) : '0:00',
                        ink: 'var(--gc-text)',
                        tint: 'var(--gc-sunken)',
                      },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-xl border border-[var(--gc-border)] px-3.5 py-3 flex flex-col gap-0.5"
                        style={{ background: stat.tint }}
                      >
                        <span
                          className="text-2xl leading-none tabular-nums"
                          style={{
                            color: stat.ink,
                            fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
                            fontWeight: 700,
                          }}
                        >
                          {stat.value}
                        </span>
                        <span className="text-[10px] font-bold tracking-[0.08em] text-[var(--gc-text-3)]">
                          {stat.label}
                        </span>
                      </div>
                    ))}
                  </div>

                  <p className="text-[var(--gc-text-3)] text-xs">
                    {totalCaptured > 0
                      ? `${totalCaptured} moment${totalCaptured === 1 ? '' : 's'} already locked in the match vault — full video kabhi play nahi hoga, sirf har event ka clipped part.`
                      : 'Match shuru hote hi scoring ke saath key moments automatically vault me save honge.'}
                  </p>
                </div>
              </section>

              {/* Show live scoreboard below so viewers waiting on the page still get value */}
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

          {/* ── STATE 2: MATCH COMPLETED (BROADCAST HIGHLIGHTS HERO + CLIP GRID) ── */}
          {mounted && !loadingPkg && matchEnded && (
            <>
              <section className="relative overflow-hidden rounded-2xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)]">
                {/* Real Thumbnail Backdrop */}
                {heroThumb && (
                  <>
                    <img
                      src={heroThumb}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover opacity-30"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[var(--gc-surface)] via-[var(--gc-surface)]/85 to-[var(--gc-surface)]/45" />
                  </>
                )}

                <div className="relative p-5 sm:p-7 flex flex-col gap-5">
                  <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div className="flex flex-col gap-2 max-w-2xl">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className="px-2 py-0.5 rounded-[4px] text-[10px] tracking-[0.12em] bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] border border-[var(--gc-green)]/40"
                          style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
                        >
                          FULL TIME · HIGHLIGHTS READY
                        </span>
                        {totalDurationSec > 0 && (
                          <span className="text-[11px] font-semibold text-[var(--gc-text-2)] tabular-nums">
                            {reelClips.length} clipped moments · {formatDuration(totalDurationSec)}
                          </span>
                        )}
                      </div>

                      <h1 className="font-anton text-[clamp(28px,5vw,42px)] leading-none tracking-[0.01em] text-[var(--gc-text)]">
                        {match?.title || 'Match Highlights'}
                      </h1>

                      {match?.venue && (
                        <p className="text-[var(--gc-text-2)] text-sm flex items-center gap-1.5">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                            <circle cx="12" cy="10" r="3" />
                          </svg>
                          {match.venue}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {highlights.length > 0 && (
                        <button
                          onClick={() => setShowIgStudio(true)}
                          className="flex items-center gap-2 px-5 py-3 rounded-xl font-bold text-sm text-[#090C12] transition-transform hover:scale-[1.01] active:scale-[0.98]"
                          style={{ background: '#F5EE4B' }}
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                            <rect x="4" y="2" width="16" height="20" rx="3" />
                            <polygon points="10 9 15 12 10 15 10 9" fill="currentColor" />
                          </svg>
                          Create IG Reel
                        </button>
                      )}
                      {reelClips.length > 0 && (
                        <button
                          onClick={() => setShowReel(true)}
                          className="flex items-center gap-2 px-5 py-3 rounded-xl font-bold text-sm text-[var(--gc-bg)] transition-transform hover:scale-[1.01] active:scale-[0.98]"
                          style={{ background: 'var(--gc-ochre)' }}
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                            <polygon points="5 3 19 12 5 21 5 3" />
                          </svg>
                          Play Highlight Reel
                        </button>
                      )}
                      <button
                        onClick={() => router.push(`/match/${id}/watch?tab=report`)}
                        className="flex items-center gap-1.5 px-4 py-3 rounded-xl font-semibold text-xs text-[var(--gc-text)] bg-[var(--gc-raised)] hover:bg-[var(--gc-sunken)] border border-[var(--gc-border-strong)] transition-colors"
                      >
                        Match Report
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                          <path d="m9 18 6-6-6-6" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  {/* Compact Broadcast Stat Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {[
                      { label: 'SIXES', value: sixesCount, ink: 'var(--gc-ochre-ink)', tint: 'var(--gc-ochre-tint)', border: 'var(--gc-ochre)' },
                      { label: 'FOURS', value: foursCount, ink: 'var(--gc-green-ink)', tint: 'var(--gc-green-tint)', border: 'var(--gc-green)' },
                      { label: 'WICKETS', value: wicketsCount, ink: 'var(--gc-live-ink)', tint: 'var(--gc-live-tint)', border: 'var(--gc-live)' },
                      { label: 'REEL LENGTH', value: formatDuration(totalDurationSec), ink: 'var(--gc-text)', tint: 'var(--gc-raised)', border: 'var(--gc-border-strong)' },
                    ].map((s) => (
                      <div
                        key={s.label}
                        className="rounded-xl px-4 py-3 flex flex-col gap-0.5 border"
                        style={{ background: s.tint, borderColor: `color-mix(in oklab, ${s.border} 35%, transparent)` }}
                      >
                        <span
                          className="text-2xl sm:text-3xl leading-none tabular-nums"
                          style={{
                            color: s.ink,
                            fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
                            fontWeight: 700,
                          }}
                        >
                          {s.value}
                        </span>
                        <span className="text-[10px] font-bold tracking-[0.1em] text-[var(--gc-text-3)]">
                          {s.label}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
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

              {showIgStudio && (
                <IgReelStudio
                  matchId={id}
                  highlights={highlights}
                  matchTitle={match?.title || 'Match Highlights'}
                  venue={match?.venue}
                  onClose={() => setShowIgStudio(false)}
                  onWatchClips={reelClips.length > 0 ? () => {
                    setShowIgStudio(false);
                    setShowReel(true);
                  } : undefined}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
