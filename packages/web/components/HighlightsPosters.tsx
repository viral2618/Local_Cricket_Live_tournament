'use client';

import { useState } from 'react';
import {
  Highlight,
  formatDuration,
  formatTime,
  getHighlightWindow,
  getYtThumbUrl,
} from '@/lib/highlightClip';

export type PosterDesignId = 'editorial' | 'scrapbook' | 'polaroid';

export interface PosterShowcaseProps {
  design: PosterDesignId;
  matchTitle: string;
  venue?: string;
  matchEnded: boolean;
  isLive?: boolean;
  highlights: Highlight[];
  foursCount: number;
  sixesCount: number;
  wicketsCount: number;
  totalDurationSec: number;
  onPlayReel: () => void;
  onSelectClip: (clip: Highlight) => void;
  onWatchLive?: () => void;
}

const MOMENT_WORD: Record<string, string> = {
  '6': 'SIX',
  '4': 'FOUR',
  'W': 'WICKET',
  'NB': 'NO-BALL',
  'WD': 'WIDE',
};

const PAPER_NOISE_BG =
  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 220 220' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.88' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.18'/%3E%3C/svg%3E\")";

const GRAPH_GRID_BG =
  'linear-gradient(to right, rgba(96,154,163,0.34) 1px, transparent 1px), linear-gradient(to bottom, rgba(96,154,163,0.34) 1px, transparent 1px)';

function splitMatchTeams(raw: string): { teamA: string; teamB: string; heroWord: string } {
  const clean = (raw || 'Gullycast Match').trim();
  const vsMatch = clean.split(/\s+(?:vs\.?|v)\s+/i);
  if (vsMatch.length >= 2) {
    const a = vsMatch[0].trim();
    const b = vsMatch.slice(1).join(' ').trim();
    return {
      teamA: a,
      teamB: b,
      heroWord: a.split(/\s+/)[0] || a,
    };
  }
  const words = clean.split(/\s+/);
  return {
    teamA: words.slice(0, Math.max(1, Math.ceil(words.length / 2))).join(' '),
    teamB: words.length > 1 ? words.slice(Math.ceil(words.length / 2)).join(' ') : 'Highlights',
    heroWord: words[0] || 'Match',
  };
}

function shortWord(label: string, maxLen = 11): string {
  const trimmed = label.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, maxLen - 1)}…`;
}

function pickSlotClips(highlights: Highlight[], count: number): (Highlight | null)[] {
  const playable = highlights.filter((h) => Boolean(h.ytVideoId));
  const pool = playable.length > 0 ? playable : highlights;
  if (pool.length === 0) return Array.from({ length: count }, () => null);
  const wickets = pool.filter((h) => h.type === 'W');
  const sixes = pool.filter((h) => h.type === '6');
  const fours = pool.filter((h) => h.type === '4');
  const ordered: Highlight[] = [];
  const seen = new Set<string>();
  const push = (list: Highlight[]) => {
    for (const c of list) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        ordered.push(c);
      }
    }
  };
  push(wickets.slice(0, 2));
  push(sixes.slice(0, 3));
  push(fours.slice(0, 3));
  push(pool);
  return Array.from({ length: count }, (_, idx) => ordered[idx] ?? ordered[idx % ordered.length] ?? null);
}

/* Resilient poster photo slot — always renders styled typographic fallback if YouTube thumbnail fails */
function PosterPhoto({
  clip,
  fallbackTitle,
  fallbackBg,
  fallbackInk = '#f5f0e6',
  grayscale = false,
  className = '',
  imgClassName = '',
  showPlayHint = true,
}: {
  clip: Highlight | null;
  fallbackTitle: string;
  fallbackBg: string;
  fallbackInk?: string;
  grayscale?: boolean;
  className?: string;
  imgClassName?: string;
  showPlayHint?: boolean;
}) {
  const [broken, setBroken] = useState(false);
  const hasImg = Boolean(clip?.ytVideoId) && !broken;

  return (
    <div className={`relative w-full h-full overflow-hidden ${className}`} style={{ background: fallbackBg }}>
      {hasImg && clip ? (
        <img
          src={getYtThumbUrl(clip.ytVideoId, 'hqdefault')}
          alt={clip.label}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setBroken(true)}
          className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04] ${
            grayscale ? 'grayscale contrast-125' : ''
          } ${imgClassName}`}
        />
      ) : (
        <div
          className="w-full h-full flex flex-col items-center justify-center p-3 text-center select-none"
          style={{ color: fallbackInk }}
        >
          <span
            className="text-lg sm:text-2xl leading-[0.95] tracking-[0.02em] font-black uppercase opacity-90"
            style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
          >
            {fallbackTitle}
          </span>
          {clip && (
            <span className="mt-1 text-[10px] font-semibold opacity-75 line-clamp-2">
              {clip.label}
            </span>
          )}
        </div>
      )}

      {showPlayHint && clip?.ytVideoId && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/28 transition-colors">
          <span className="w-10 h-10 rounded-full bg-black/70 border border-white/40 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-lg">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="ml-0.5">
              <polygon points="5 3 19 12 5 21 5 3" />
            </svg>
          </span>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   DESIGN 1: EDITORIAL MAGAZINE (Reference: The Guardian — Euro 2024 Cover)
   Warm newsprint paper + Bauhaus Blue/Yellow/Red blocks + Tight Serif + Diagonal Hero
   ═══════════════════════════════════════════════════════════════════════════ */
function EditorialMagazinePoster({
  matchTitle,
  venue,
  matchEnded,
  highlights,
  foursCount,
  sixesCount,
  wicketsCount,
  totalDurationSec,
  onPlayReel,
  onSelectClip,
  onWatchLive,
}: Omit<PosterShowcaseProps, 'design'>) {
  const { teamA, teamB, heroWord } = splitMatchTeams(matchTitle);
  const slots = pickSlotClips(highlights, 6);
  const yearLabel = String(new Date().getFullYear());
  const hasPlayable = highlights.some((h) => Boolean(h.ytVideoId));

  const triggerSlot = (clip: Highlight | null) => {
    if (clip?.ytVideoId) onSelectClip(clip);
    else if (hasPlayable) onPlayReel();
  };

  return (
    <article
      aria-label="Editorial magazine highlights cover"
      className="relative w-full max-w-[920px] mx-auto overflow-hidden rounded-[6px] shadow-[0_24px_60px_rgba(0,0,0,0.42)] text-[#191918] border border-black/15"
      style={{ backgroundColor: '#E7E2D6' }}
    >
      {/* Recycled newsprint grain & subtle spine fold */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-65 mix-blend-multiply"
        style={{ backgroundImage: PAPER_NOISE_BG }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-7 z-20"
        style={{ background: 'linear-gradient(90deg, rgba(0,0,0,0.14) 0%, rgba(0,0,0,0.03) 45%, transparent 100%)' }}
      />

      <div className="relative z-10 p-4 sm:p-7 md:p-8 flex flex-col gap-3 sm:gap-4">
        {/* ── ROW 1: Giant Tight Serif Masthead + Blue/Yellow/Red Feature Block ── */}
        <div className="grid grid-cols-12 gap-3 sm:gap-4 items-stretch">
          {/* Masthead Left */}
          <div className="col-span-12 sm:col-span-6 flex flex-col justify-between gap-2 pt-1">
            <div>
              <div className="flex items-start justify-between gap-2">
                <p
                  className="text-[11px] sm:text-sm font-bold tracking-[-0.01em] text-[#191918] leading-tight"
                  style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
                >
                  {matchEnded ? 'The complete guide' : 'Live match edition'}
                </p>
                {venue && (
                  <p className="hidden md:block text-[10px] font-semibold text-[#191918]/65 text-right truncate max-w-[160px]">
                    {venue}
                  </p>
                )}
              </div>

              <h1
                className="mt-0.5 font-black text-[#171716] tracking-[-0.055em] leading-[0.84]"
                style={{
                  fontFamily: 'var(--font-gc-playfair), Georgia, serif',
                  fontSize: 'clamp(46px, 8.6vw, 96px)',
                  textWrap: 'balance',
                }}
              >
                {shortWord(heroWord, 9)}
              </h1>
              <div
                className="font-black text-[#171716] tracking-[-0.06em] leading-[0.88] tabular-nums"
                style={{
                  fontFamily: 'var(--font-gc-playfair), Georgia, serif',
                  fontSize: 'clamp(44px, 8.2vw, 92px)',
                }}
              >
                {matchEnded ? yearLabel : 'LIVE'}
              </div>
              <p className="mt-2 text-xs sm:text-sm font-semibold text-[#191918]/78 leading-snug">
                {teamA} <span className="italic font-normal">v</span> {teamB}
              </p>
            </div>

            <div className="flex items-center gap-2.5 pt-2 flex-wrap">
              {matchEnded && hasPlayable ? (
                <button
                  type="button"
                  onClick={onPlayReel}
                  className="min-h-[42px] px-5 bg-[#171716] hover:bg-[#D13F31] text-[#F4EFE6] text-xs sm:text-sm font-bold tracking-[0.02em] transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="5 3 19 12 5 21 5 3" />
                  </svg>
                  Play Full Reel
                </button>
              ) : !matchEnded && onWatchLive ? (
                <button
                  type="button"
                  onClick={onWatchLive}
                  className="min-h-[42px] px-5 bg-[#D13F31] hover:bg-[#171716] text-[#F4EFE6] text-xs sm:text-sm font-bold tracking-[0.02em] transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  Watch Live Match
                </button>
              ) : null}
              <span className="text-[11px] font-semibold text-[#191918]/70 tabular-nums">
                {totalDurationSec > 0 ? formatDuration(totalDurationSec) : `${highlights.length} moments`}
              </span>
            </div>
          </div>

          {/* Right Bauhaus Blue + Yellow + Red Quarter-Circle Block */}
          <div className="col-span-12 sm:col-span-6 relative min-h-[190px] sm:min-h-[240px] flex overflow-hidden">
            {/* Blue vertical slab */}
            <div className="w-[34%] bg-[#1F58A5]" />
            {/* Mustard yellow main slab */}
            <div className="relative flex-1 bg-[#E5BD43] overflow-hidden">
              {/* Signature giant red circle in top-right */}
              <div
                aria-hidden="true"
                className="absolute -top-14 -right-12 w-36 h-36 sm:w-44 sm:h-44 rounded-full bg-[#D13F31]"
              />
            </div>

            {/* Primary top-right highlight cutout */}
            <button
              type="button"
              onClick={() => triggerSlot(slots[0])}
              disabled={!slots[0]?.ytVideoId && !hasPlayable}
              className="group absolute inset-x-4 top-4 bottom-3 sm:inset-x-5 sm:top-5 sm:bottom-3.5 shadow-[0_14px_28px_rgba(0,0,0,0.28)] border-[3px] border-[#F6F2E9] text-left cursor-pointer disabled:cursor-default overflow-hidden"
              aria-label={slots[0]?.label || 'Featured highlight'}
            >
              <PosterPhoto
                clip={slots[0]}
                fallbackTitle={slots[0] ? (MOMENT_WORD[slots[0].type] || 'MOMENT') : `${sixesCount} SIXES`}
                fallbackBg="linear-gradient(135deg, #1a3b70 0%, #101d35 100%)"
              />
              {slots[0] && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent px-3 py-2 flex items-end justify-between gap-2">
                  <span className="text-[11px] font-bold text-white truncate">{slots[0].label}</span>
                  <span className="text-[10px] font-semibold text-[#E5BD43] shrink-0 tabular-nums">
                    {MOMENT_WORD[slots[0].type] || 'CLIP'}
                  </span>
                </div>
              )}
            </button>
          </div>
        </div>

        {/* ── ROW 2: Blue + Yellow Mid Tiles, Monochrome Square + Red Semicircles, Massive Diagonal Red Hero ── */}
        <div className="grid grid-cols-12 gap-3 sm:gap-4 items-stretch">
          {/* Left Column (5 cols on sm+) */}
          <div className="col-span-12 sm:col-span-5 flex flex-col gap-3">
            {/* Blue + Yellow split moment pair */}
            <div className="grid grid-cols-2 min-h-[126px] sm:min-h-[146px]">
              <button
                type="button"
                onClick={() => triggerSlot(slots[1])}
                disabled={!slots[1]?.ytVideoId && !hasPlayable}
                className="group relative bg-[#1F58A5] p-2.5 text-left cursor-pointer disabled:cursor-default overflow-hidden"
                aria-label={slots[1]?.label || 'Key moment 2'}
              >
                <div className="w-full h-full overflow-hidden shadow-md border border-white/40">
                  <PosterPhoto
                    clip={slots[1]}
                    fallbackTitle={`${wicketsCount} W`}
                    fallbackBg="linear-gradient(135deg, #163d76 0%, #0d2244 100%)"
                  />
                </div>
                <span className="pointer-events-none absolute left-2.5 top-2.5 bg-[#171716]/85 text-[#F4EFE6] text-[9px] font-bold tracking-[0.06em] px-1.5 py-0.5">
                  {slots[1] ? MOMENT_WORD[slots[1].type] || 'CLIP' : 'WICKET'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => triggerSlot(slots[2])}
                disabled={!slots[2]?.ytVideoId && !hasPlayable}
                className="group relative bg-[#E5BD43] p-2.5 text-left cursor-pointer disabled:cursor-default overflow-hidden"
                aria-label={slots[2]?.label || 'Key moment 3'}
              >
                <div className="w-full h-full overflow-hidden shadow-md border border-black/15">
                  <PosterPhoto
                    clip={slots[2]}
                    fallbackTitle={`${foursCount}×4`}
                    fallbackBg="linear-gradient(135deg, #27251f 0%, #141310 100%)"
                  />
                </div>
                <span className="pointer-events-none absolute left-2.5 top-2.5 bg-[#D13F31] text-white text-[9px] font-bold tracking-[0.06em] px-1.5 py-0.5">
                  {slots[2] ? MOMENT_WORD[slots[2].type] || 'CLIP' : 'FOUR'}
                </span>
              </button>
            </div>

            {/* Iconic Monochrome Square Portrait + Pair of Red Semicircles */}
            <div className="grid grid-cols-12 gap-2 items-center min-h-[112px] sm:min-h-[132px]">
              <button
                type="button"
                onClick={() => triggerSlot(slots[3])}
                disabled={!slots[3]?.ytVideoId && !hasPlayable}
                className="group col-span-7 h-full overflow-hidden border border-black/20 shadow-sm cursor-pointer disabled:cursor-default"
                aria-label={slots[3]?.label || 'Classic moment'}
              >
                <PosterPhoto
                  clip={slots[3]}
                  grayscale
                  fallbackTitle="CLASSIC"
                  fallbackBg="linear-gradient(135deg, #323230 0%, #171716 100%)"
                />
              </button>
              <div className="col-span-5 flex items-center justify-center gap-1 h-full px-1" aria-hidden="true">
                <div className="w-10 h-20 sm:w-11 sm:h-24 rounded-r-full bg-[#D13F31]" />
                <div className="w-10 h-20 sm:w-11 sm:h-24 rounded-r-full bg-[#D13F31]" />
              </div>
            </div>
          </div>

          {/* Right Column (7 cols on sm+): Crimson Red Backdrop + Huge Diagonal Foreground Hero */}
          <div className="col-span-12 sm:col-span-7 relative min-h-[250px] sm:min-h-[296px] bg-[#D13F31] overflow-hidden">
            {/* Upper-right subtle dark cream angle accent */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-1 right-0 w-[68%] h-[72%] bg-[#E7E2D6]"
              style={{ clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }}
            />

            {/* Main diagonal hero card */}
            <button
              type="button"
              onClick={() => triggerSlot(slots[4] ?? slots[0])}
              disabled={!(slots[4] ?? slots[0])?.ytVideoId && !hasPlayable}
              className="group absolute inset-3 sm:inset-4 shadow-[0_18px_36px_rgba(0,0,0,0.34)] border-[4px] border-[#F6F2E9] text-left cursor-pointer disabled:cursor-default overflow-hidden"
              style={{
                clipPath: 'polygon(0 4%, 100% 0, 100% 88%, 22% 100%, 0 100%)',
              }}
              aria-label={(slots[4] ?? slots[0])?.label || 'Hero highlight'}
            >
              <PosterPhoto
                clip={slots[4] ?? slots[0]}
                fallbackTitle={matchEnded ? 'FULL TIME' : 'COMING SOON'}
                fallbackBg="linear-gradient(135deg, #25201e 0%, #0f0d0c 100%)"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/82 via-black/15 to-transparent" />
              <div className="pointer-events-none absolute left-4 bottom-4 right-10">
                <p
                  className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E5BD43]"
                >
                  {slots[4] ? `${MOMENT_WORD[slots[4].type] || 'FEATURED'} · ${formatTime(getHighlightWindow(slots[4]).durationSec)}` : 'Cover story'}
                </p>
                <p
                  className="text-base sm:text-xl font-black text-white leading-tight line-clamp-2"
                  style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
                >
                  {(slots[4] ?? slots[0])?.label || matchTitle}
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* ── ROW 3: Bottom-Left Crimson Circle Moment + Bottom-Right Editorial Inside Credits & Masthead ── */}
        <div className="grid grid-cols-12 gap-3 sm:gap-4 items-end pt-1">
          {/* Bottom-left curved red circle moment */}
          <div className="col-span-12 sm:col-span-6 relative min-h-[120px] sm:min-h-[144px] overflow-hidden flex items-end">
            <div
              aria-hidden="true"
              className="absolute -left-8 -bottom-10 w-52 h-52 sm:w-60 sm:h-60 rounded-full bg-[#D13F31]"
            />
            <button
              type="button"
              onClick={() => triggerSlot(slots[5] ?? slots[1])}
              disabled={!(slots[5] ?? slots[1])?.ytVideoId && !hasPlayable}
              className="group relative z-10 w-[86%] sm:w-[80%] aspect-[16/9] ml-2 mb-1 border-[3px] border-[#F6F2E9] shadow-[0_12px_24px_rgba(0,0,0,0.28)] overflow-hidden text-left cursor-pointer disabled:cursor-default"
              aria-label={(slots[5] ?? slots[1])?.label || 'Highlight finale'}
            >
              <PosterPhoto
                clip={slots[5] ?? slots[1]}
                fallbackTitle="FINALE"
                fallbackBg="linear-gradient(135deg, #4b1814 0%, #1c0907 100%)"
              />
              {slots[5] && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/82 to-transparent px-2.5 py-1.5">
                  <p className="text-[11px] font-bold text-white truncate">{slots[5].label}</p>
                </div>
              )}
            </button>
          </div>

          {/* Bottom-right "Inside" Stats & Gullycast Serif Masthead */}
          <div className="col-span-12 sm:col-span-6 flex items-end justify-between gap-4 px-1 pb-1">
            <div className="flex flex-col gap-0.5 text-[#191918]">
              <span
                className="text-[11px] italic font-semibold text-[#191918]/75"
                style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
              >
                Inside
              </span>
              <span
                className="text-sm sm:text-base font-bold leading-[1.2] tabular-nums"
                style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
              >
                {sixesCount} Sixes
              </span>
              <span
                className="text-sm sm:text-base font-bold leading-[1.2] tabular-nums"
                style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
              >
                {foursCount} Fours
              </span>
              <span
                className="text-sm sm:text-base font-bold leading-[1.2] tabular-nums"
                style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
              >
                {wicketsCount} Wickets
              </span>
            </div>

            <div className="text-right shrink-0">
              <div
                className="text-2xl sm:text-3xl font-black leading-[0.86] tracking-[-0.04em] text-[#171716]"
                style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
              >
                <span className="block text-sm sm:text-base font-bold tracking-[-0.02em]">The</span>
                Gullycast
              </div>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   DESIGN 2: SCRAPBOOK MATCHDAY (Reference: Emirates FA Cup — Road to Wembley)
   Cream cardstock + Deep Claret frame + 2×2 Collage + Center 12-point Starburst Seal
   ═══════════════════════════════════════════════════════════════════════════ */
function ScrapbookMatchdayPoster({
  matchTitle,
  matchEnded,
  highlights,
  foursCount,
  sixesCount,
  wicketsCount,
  totalDurationSec,
  onPlayReel,
  onSelectClip,
  onWatchLive,
}: Omit<PosterShowcaseProps, 'design'>) {
  const { teamA, teamB } = splitMatchTeams(matchTitle);
  const slots = pickSlotClips(highlights, 6);
  const hasPlayable = highlights.some((h) => Boolean(h.ytVideoId));

  const triggerSlot = (clip: Highlight | null) => {
    if (clip?.ytVideoId) onSelectClip(clip);
    else if (hasPlayable) onPlayReel();
  };

  return (
    <article
      aria-label="Scrapbook matchday collage poster"
      className="relative w-full max-w-[920px] mx-auto overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.45)] p-2.5 sm:p-3.5"
      style={{ backgroundColor: '#ECE6DC' }}
    >
      {/* Subtle archival paper grain */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60 mix-blend-multiply z-20"
        style={{ backgroundImage: PAPER_NOISE_BG }}
      />

      {/* Deep Claret Outer Border Frame */}
      <div className="relative z-10 border-[6px] sm:border-[10px] border-[#5D172B] bg-[#ECE6DC] p-2 sm:p-2.5">
        {/* Top Centered Archival Crest Box overlapping border */}
        <div className="relative z-30 -mt-5 sm:-mt-7 mb-2 flex justify-center">
          <div className="bg-[#ECE6DC] border-x-[4px] border-[#5D172B] px-4 py-1.5 flex flex-col items-center shadow-sm">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5D172B" strokeWidth="1.9" aria-hidden="true">
              <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
              <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
              <path d="M4 22h16" />
              <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
              <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
              <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
            </svg>
            <span
              className="text-[10px] sm:text-[11px] font-black uppercase tracking-[0.14em] text-[#5D172B] leading-none mt-0.5"
              style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
            >
              Gullycast
            </span>
            <span className="text-[8px] font-bold uppercase tracking-[0.16em] text-[#5D172B]/75">
              {matchEnded ? 'Highlight Edition' : 'Live Matchday'}
            </span>
          </div>
        </div>

        {/* 2×2 Comic-Panel Collage Grid with Center Starburst Seal */}
        <div className="relative grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
          {/* PANEL 1 — Top Left: Sixes */}
          <div className="relative aspect-[4/3] sm:aspect-[1/0.92] overflow-hidden bg-[#1e1a1b] border-2 border-[#5D172B]/30">
            <button
              type="button"
              onClick={() => triggerSlot(slots[0])}
              disabled={!slots[0]?.ytVideoId && !hasPlayable}
              className="group w-full h-full cursor-pointer disabled:cursor-default text-left block"
              aria-label={slots[0]?.label || 'Sixes panel'}
            >
              <PosterPhoto
                clip={slots[0]}
                fallbackTitle="FIRST INNINGS"
                fallbackBg="linear-gradient(135deg, #2d161d 0%, #140c0f 100%)"
              />
            </button>
            <div className="pointer-events-none absolute top-3 left-3 flex flex-col items-start gap-1">
              <span className="bg-[#ECE6DC] text-[#5D172B] px-2 py-0.5 text-[9px] sm:text-[10px] font-black uppercase tracking-[0.08em] shadow-sm">
                Powerplay & Sixes
              </span>
              <div className="border-2 border-[#5D172B] bg-[#ECE6DC] px-2.5 py-1 shadow-md">
                <span className="font-anton text-2xl sm:text-3xl leading-none text-[#5D172B] tabular-nums">
                  {sixesCount}
                </span>
                <span className="ml-1 text-[10px] font-black text-[#5D172B]">6S</span>
              </div>
              <span className="bg-[#5D172B] text-[#F5EFE6] px-2 py-0.5 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-[0.04em] shadow-md max-w-[170px] truncate">
                {shortWord(teamA, 14)}
              </span>
            </div>

            {/* Tilted white die-cut inset cutout */}
            {slots[4] && (
              <button
                type="button"
                onClick={() => triggerSlot(slots[4])}
                className="group hidden sm:block absolute bottom-3 left-3 w-[36%] aspect-[4/3] -rotate-6 border-[3px] border-[#F8F5EE] shadow-[0_10px_22px_rgba(0,0,0,0.45)] overflow-hidden cursor-pointer"
                aria-label={slots[4].label}
              >
                <PosterPhoto
                  clip={slots[4]}
                  fallbackTitle="CLIP"
                  fallbackBg="#2b141a"
                  showPlayHint={false}
                />
              </button>
            )}
          </div>

          {/* PANEL 2 — Top Right: Wickets */}
          <div className="relative aspect-[4/3] sm:aspect-[1/0.92] overflow-hidden bg-[#1b1a1c] border-2 border-[#5D172B]/30">
            <button
              type="button"
              onClick={() => triggerSlot(slots[1])}
              disabled={!slots[1]?.ytVideoId && !hasPlayable}
              className="group w-full h-full cursor-pointer disabled:cursor-default text-left block"
              aria-label={slots[1]?.label || 'Wickets panel'}
            >
              <PosterPhoto
                clip={slots[1]}
                fallbackTitle="WICKETS"
                fallbackBg="linear-gradient(135deg, #3b1721 0%, #160c10 100%)"
              />
            </button>
            <div className="pointer-events-none absolute top-3 right-3 flex flex-col items-end gap-1">
              <div className="border-2 border-[#5D172B] bg-[#ECE6DC] px-2.5 py-1 shadow-md">
                <span className="font-anton text-2xl sm:text-3xl leading-none text-[#5D172B] tabular-nums">
                  {wicketsCount}
                </span>
                <span className="ml-1 text-[10px] font-black text-[#5D172B]">WKTS</span>
              </div>
              <span className="bg-[#5D172B] text-[#F5EFE6] px-2 py-0.5 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-[0.04em] shadow-md max-w-[170px] truncate">
                VS {shortWord(teamB, 13)}
              </span>
            </div>

            {slots[5] && (
              <button
                type="button"
                onClick={() => triggerSlot(slots[5])}
                className="group hidden sm:block absolute bottom-3 left-3 w-[38%] aspect-[16/10] rotate-3 border-[3px] border-[#F8F5EE] shadow-[0_10px_22px_rgba(0,0,0,0.45)] overflow-hidden cursor-pointer"
                aria-label={slots[5].label}
              >
                <PosterPhoto
                  clip={slots[5]}
                  fallbackTitle="KEY"
                  fallbackBg="#2b141a"
                  showPlayHint={false}
                />
              </button>
            )}
          </div>

          {/* PANEL 3 — Bottom Left: Fours */}
          <div className="relative aspect-[4/3] sm:aspect-[1/0.92] overflow-hidden bg-[#1e1a1b] border-2 border-[#5D172B]/30">
            <button
              type="button"
              onClick={() => triggerSlot(slots[2])}
              disabled={!slots[2]?.ytVideoId && !hasPlayable}
              className="group w-full h-full cursor-pointer disabled:cursor-default text-left block"
              aria-label={slots[2]?.label || 'Fours panel'}
            >
              <PosterPhoto
                clip={slots[2]}
                fallbackTitle="BOUNDARIES"
                fallbackBg="linear-gradient(135deg, #2b181f 0%, #120b0d 100%)"
              />
            </button>
            <div className="pointer-events-none absolute bottom-3 left-3 flex flex-col items-start gap-1">
              <span className="bg-[#ECE6DC] text-[#5D172B] px-2 py-0.5 text-[9px] sm:text-[10px] font-black uppercase tracking-[0.08em] shadow-sm">
                Boundary Blitz
              </span>
              <div className="border-2 border-[#5D172B] bg-[#ECE6DC] px-2.5 py-1 shadow-md">
                <span className="font-anton text-2xl sm:text-3xl leading-none text-[#5D172B] tabular-nums">
                  {foursCount}
                </span>
                <span className="ml-1 text-[10px] font-black text-[#5D172B]">4S</span>
              </div>
              <span className="bg-[#5D172B] text-[#F5EFE6] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.05em] shadow-md max-w-[180px] truncate">
                {slots[2]?.label || 'Top Boundaries'}
              </span>
            </div>
          </div>

          {/* PANEL 4 — Bottom Right: Reel Finale */}
          <div className="relative aspect-[4/3] sm:aspect-[1/0.92] overflow-hidden bg-[#1e1a1b] border-2 border-[#5D172B]/30">
            <button
              type="button"
              onClick={() => triggerSlot(slots[3])}
              disabled={!slots[3]?.ytVideoId && !hasPlayable}
              className="group w-full h-full cursor-pointer disabled:cursor-default text-left block"
              aria-label={slots[3]?.label || 'Finale reel panel'}
            >
              <PosterPhoto
                clip={slots[3]}
                fallbackTitle="FINALE"
                fallbackBg="linear-gradient(135deg, #3c1822 0%, #140a0e 100%)"
              />
            </button>
            <div className="pointer-events-none absolute bottom-3 right-3 flex flex-col items-end gap-1">
              <div className="border-2 border-[#5D172B] bg-[#ECE6DC] px-2.5 py-1 shadow-md">
                <span className="font-anton text-2xl sm:text-3xl leading-none text-[#5D172B] tabular-nums">
                  {totalDurationSec > 0 ? formatDuration(totalDurationSec) : highlights.length}
                </span>
              </div>
              <span className="bg-[#5D172B] text-[#F5EFE6] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.06em] shadow-md">
                {matchEnded ? 'Full Highlight Reel' : 'Moments Queued'}
              </span>
            </div>
          </div>

          {/* ── CENTERPIECE: Iconic 12-Point Jagged Claret Starburst Seal ── */}
          <button
            type="button"
            onClick={() => (matchEnded && hasPlayable ? onPlayReel() : onWatchLive?.())}
            aria-label={matchEnded && hasPlayable ? 'Play full highlight reel' : 'Open match'}
            className="group hidden sm:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 w-[238px] h-[238px] md:w-[274px] md:h-[274px] items-center justify-center cursor-pointer transition-transform duration-200 hover:scale-[1.04] active:scale-[0.98]"
          >
            <svg viewBox="0 0 260 260" className="absolute inset-0 w-full h-full drop-shadow-[0_14px_26px_rgba(0,0,0,0.45)]" aria-hidden="true">
              <polygon
                points="130,8 152,44 196,24 189,70 238,76 206,112 248,142 203,160 222,206 176,196 168,242 130,210 92,242 84,196 38,206 57,160 12,142 54,112 22,76 71,70 64,24 108,44"
                fill="#5D172B"
                stroke="#F3EDE2"
                strokeWidth="4"
                strokeLinejoin="miter"
              />
            </svg>
            <div className="relative z-10 flex flex-col items-center justify-center text-center px-6 text-[#F5EFE6]">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" className="mb-1 opacity-95" aria-hidden="true">
                <polygon points="5 3 19 12 5 21 5 3" />
              </svg>
              <span
                className="font-anton text-[26px] md:text-[31px] leading-[0.94] uppercase tracking-[0.02em]"
                style={{ textShadow: '0 2px 6px rgba(0,0,0,0.28)' }}
              >
                {matchEnded ? 'ROAD TO' : 'MATCH'}
                <br />
                {matchEnded ? 'GLORY' : 'VAULT'}
              </span>
              <span className="mt-1.5 text-[9px] font-bold uppercase tracking-[0.16em] text-[#ECE6DC]/88">
                {matchEnded && hasPlayable ? 'Tap to Play Reel' : 'Live Capture'}
              </span>
            </div>
          </button>
        </div>

        {/* Mobile Starburst CTA Strip (keeps mobile ultra-readable with zero cramped overlap) */}
        <div className="sm:hidden mt-3 flex items-center justify-center">
          <button
            type="button"
            onClick={() => (matchEnded && hasPlayable ? onPlayReel() : onWatchLive?.())}
            className="w-full min-h-[46px] bg-[#5D172B] text-[#F5EFE6] font-anton text-lg uppercase tracking-[0.06em] inline-flex items-center justify-center gap-2 cursor-pointer shadow-md"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <polygon points="5 3 19 12 5 21 5 3" />
            </svg>
            {matchEnded && hasPlayable ? 'Play Highlight Reel' : 'Watch Live Match'}
          </button>
        </div>
      </div>
    </article>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   DESIGN 3: GRAPH POLAROID (Reference: Spurs v Leicester Matchday Scrapbook)
   Linen cream + Teal drafting graph grid + Taped tilted Polaroids + Stacked Italic Serif
   ═══════════════════════════════════════════════════════════════════════════ */
function GraphPolaroidPoster({
  matchTitle,
  venue,
  matchEnded,
  highlights,
  foursCount,
  sixesCount,
  wicketsCount,
  totalDurationSec,
  onPlayReel,
  onSelectClip,
  onWatchLive,
}: Omit<PosterShowcaseProps, 'design'>) {
  const { teamA, teamB } = splitMatchTeams(matchTitle);
  const slots = pickSlotClips(highlights, 5);
  const hasPlayable = highlights.some((h) => Boolean(h.ytVideoId));

  const triggerSlot = (clip: Highlight | null) => {
    if (clip?.ytVideoId) onSelectClip(clip);
    else if (hasPlayable) onPlayReel();
  };

  return (
    <article
      aria-label="Graph grid polaroid matchday poster"
      className="relative w-full max-w-[920px] mx-auto overflow-hidden rounded-[6px] shadow-[0_24px_60px_rgba(0,0,0,0.4)] text-[#122436] border border-black/10 p-4 sm:p-7 md:p-9"
      style={{ backgroundColor: '#F1ECE2' }}
    >
      {/* Subtle linen paper texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-45 mix-blend-multiply"
        style={{ backgroundImage: PAPER_NOISE_BG }}
      />

      {/* Teal Drafting Graph-Paper Patch */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-4 sm:inset-x-10 inset-y-6 sm:inset-y-9 opacity-85"
        style={{
          backgroundImage: GRAPH_GRID_BG,
          backgroundSize: '18px 18px',
        }}
      />

      {/* Hand-drawn Accent Marks & Crosshairs (SVG doodles) */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute right-5 top-4 w-16 h-16 opacity-60 text-[#122436]"
        viewBox="0 0 80 80"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
      >
        <circle cx="46" cy="30" r="18" />
        <circle cx="42" cy="33" r="16" opacity="0.5" />
        <path d="M18 58l8 8M26 58l-8 8" />
      </svg>

      <div className="relative z-10 flex flex-col gap-5 sm:gap-0">
        {/* ── UPPER & MIDDLE SCRAPBOOK COMPOSITION ── */}
        <div className="grid grid-cols-12 gap-4 sm:gap-3 items-start relative">
          {/* Top-Left Tilted Taped Polaroid */}
          <div className="col-span-12 sm:col-span-5 relative sm:pt-4">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-1 sm:top-1 left-1/2 -translate-x-1/2 w-20 h-6 rotate-[-4deg] bg-[#DFD2B7]/85 border border-black/5 shadow-sm z-20"
            />
            <button
              type="button"
              onClick={() => triggerSlot(slots[0])}
              disabled={!slots[0]?.ytVideoId && !hasPlayable}
              className="group relative w-full bg-[#FAF8F3] p-2.5 sm:p-3 pb-7 sm:pb-9 shadow-[0_14px_30px_rgba(18,36,54,0.24)] border border-black/8 sm:-rotate-[4deg] transition-transform duration-200 hover:rotate-0 hover:scale-[1.02] cursor-pointer disabled:cursor-default text-left"
              aria-label={slots[0]?.label || 'Top left highlight polaroid'}
            >
              <div className="w-full aspect-[4/3] overflow-hidden bg-[#122436]">
                <PosterPhoto
                  clip={slots[0]}
                  fallbackTitle="KEY SHOT"
                  fallbackBg="linear-gradient(135deg, #1b3650 0%, #0e1e2e 100%)"
                />
              </div>
              <p
                className="mt-2 text-lg sm:text-xl leading-none text-[#122436] text-center truncate"
                style={{ fontFamily: 'var(--font-gc-script), cursive' }}
              >
                {slots[0]?.label || `${sixesCount} big sixes`}
              </p>
            </button>
          </div>

          {/* Center Tall Proud Hero Polaroid Frame */}
          <div className="col-span-12 sm:col-span-4 sm:-ml-6 sm:mt-8 relative z-20">
            <button
              type="button"
              onClick={() => triggerSlot(slots[1] ?? slots[0])}
              disabled={!(slots[1] ?? slots[0])?.ytVideoId && !hasPlayable}
              className="group relative w-full bg-[#FAF8F3] p-2.5 sm:p-3 pb-8 shadow-[0_18px_36px_rgba(18,36,54,0.3)] border border-black/10 transition-transform duration-200 hover:scale-[1.02] cursor-pointer disabled:cursor-default text-left"
              aria-label={(slots[1] ?? slots[0])?.label || 'Hero highlight polaroid'}
            >
              <div className="w-full aspect-[4/5] sm:aspect-[3/4] overflow-hidden bg-[#122436]">
                <PosterPhoto
                  clip={slots[1] ?? slots[0]}
                  fallbackTitle={shortWord(teamA, 8)}
                  fallbackBg="linear-gradient(135deg, #183649 0%, #0c1d28 100%)"
                />
              </div>
              <p
                className="mt-2 text-base sm:text-lg leading-none text-[#122436] text-center truncate"
                style={{ fontFamily: 'var(--font-gc-script), cursive' }}
              >
                {slots[1]?.batter || (matchEnded ? 'match winner' : 'live capture')}
              </p>
            </button>
          </div>

          {/* Top-Right Small Taped Polaroid + Sketchy Loop Circle */}
          <div className="col-span-6 sm:col-span-3 relative sm:-ml-2">
            {/* Hand-drawn double loop SVG around top-left corner */}
            <svg
              aria-hidden="true"
              className="pointer-events-none hidden sm:block absolute -top-6 -left-6 w-20 h-20 z-30 text-[#122436]/80"
              viewBox="0 0 90 90"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <ellipse cx="45" cy="45" rx="34" ry="30" transform="rotate(-14 45 45)" />
              <ellipse cx="44" cy="47" rx="31" ry="34" transform="rotate(18 44 47)" opacity="0.7" />
            </svg>
            <button
              type="button"
              onClick={() => triggerSlot(slots[2])}
              disabled={!slots[2]?.ytVideoId && !hasPlayable}
              className="group relative w-full bg-[#FAF8F3] p-2 pb-6 shadow-[0_12px_24px_rgba(18,36,54,0.22)] border border-black/8 sm:rotate-[3deg] transition-transform duration-200 hover:rotate-0 cursor-pointer disabled:cursor-default text-left"
              aria-label={slots[2]?.label || 'Top right highlight'}
            >
              <div className="w-full aspect-square overflow-hidden bg-[#122436]">
                <PosterPhoto
                  clip={slots[2]}
                  fallbackTitle={`${wicketsCount} W`}
                  fallbackBg="linear-gradient(135deg, #274857 0%, #10242d 100%)"
                />
              </div>
              <p
                className="mt-1.5 text-sm leading-none text-[#122436] text-center truncate"
                style={{ fontFamily: 'var(--font-gc-script), cursive' }}
              >
                {slots[2] ? (MOMENT_WORD[slots[2].type] || 'moment').toLowerCase() : 'wickets'}
              </p>
            </button>

            {/* Stacked Bold Italic Serif Match Headline below top-right polaroid */}
            <div className="hidden sm:flex flex-col items-end text-right mt-6 relative z-30 -ml-24">
              <div className="flex items-center gap-2 mb-1">
                <span className="w-7 h-7 rounded-full border-2 border-[#122436] bg-[#FAF8F3] flex items-center justify-center text-[10px] font-black text-[#122436]">
                  GC
                </span>
                <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#122436]/75">
                  Matchday
                </span>
              </div>
              <h1
                className="italic font-black uppercase text-[#122436] tracking-[-0.03em] leading-[0.86]"
                style={{
                  fontFamily: 'var(--font-gc-playfair), Georgia, serif',
                  fontSize: 'clamp(34px, 4.8vw, 58px)',
                  WebkitTextStroke: '5px #F1ECE2',
                  paintOrder: 'stroke fill',
                }}
              >
                {shortWord(teamA, 10)}
              </h1>
              <span
                className="italic font-bold uppercase text-[#122436] tracking-[-0.01em] leading-[1.05] mt-1"
                style={{
                  fontFamily: 'var(--font-gc-playfair), Georgia, serif',
                  fontSize: 'clamp(16px, 2.2vw, 24px)',
                  WebkitTextStroke: '3px #F1ECE2',
                  paintOrder: 'stroke fill',
                }}
              >
                {shortWord(teamB, 14)}
              </span>
            </div>
          </div>

          {/* Mobile Stacked Italic Serif Title (cleanly placed beside top-right mini polaroid) */}
          <div className="col-span-6 sm:hidden flex flex-col justify-center gap-1 pt-2">
            <span
              className="text-base leading-none text-[#122436]/80"
              style={{ fontFamily: 'var(--font-gc-script), cursive' }}
            >
              matchday highlights
            </span>
            <h1
              className="italic font-black uppercase text-[#122436] tracking-[-0.03em] leading-[0.88] text-2xl"
              style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
            >
              {shortWord(teamA, 11)}
            </h1>
            <span
              className="italic font-bold uppercase text-[#122436]/90 text-sm leading-tight"
              style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
            >
              v {shortWord(teamB, 14)}
            </span>
          </div>
        </div>

        {/* ── LOWER SCRAPBOOK ROW: Wide Polaroid, Stamped MATCHDAY box, Orange Ring Doodle, Tall Right Polaroid ── */}
        <div className="grid grid-cols-12 gap-4 items-end sm:-mt-10 relative z-10">
          {/* Bottom-Left Wide Polaroid + Stamped MATCHDAY Tag */}
          <div className="col-span-12 sm:col-span-5 flex flex-col gap-3">
            <button
              type="button"
              onClick={() => triggerSlot(slots[3])}
              disabled={!slots[3]?.ytVideoId && !hasPlayable}
              className="group bg-[#FAF8F3] p-2 pb-6 shadow-[0_12px_26px_rgba(18,36,54,0.22)] border border-black/8 sm:rotate-[-2deg] transition-transform duration-200 hover:rotate-0 cursor-pointer disabled:cursor-default text-left"
              aria-label={slots[3]?.label || 'Wide highlight polaroid'}
            >
              <div className="w-full aspect-[16/9] overflow-hidden bg-[#122436]">
                <PosterPhoto
                  clip={slots[3]}
                  fallbackTitle={`${foursCount} FOURS`}
                  fallbackBg="linear-gradient(135deg, #214056 0%, #0f1e29 100%)"
                />
              </div>
              <p
                className="mt-1.5 text-base leading-none text-[#122436] text-center"
                style={{ fontFamily: 'var(--font-gc-script), cursive' }}
              >
                {sixesCount} sixes · {foursCount} fours · {wicketsCount} wickets
              </p>
            </button>

            <div className="flex items-center gap-3 flex-wrap pt-1">
              <div className="border-2 border-[#122436] bg-[#F1ECE2] px-3 py-1 rotate-[-2deg] shadow-sm">
                <span
                  className="text-xs sm:text-sm font-black uppercase tracking-[0.12em] text-[#122436]"
                  style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
                >
                  {matchEnded ? 'Matchday' : 'Live Desk'}
                </span>
              </div>
              {matchEnded && hasPlayable ? (
                <button
                  type="button"
                  onClick={onPlayReel}
                  className="min-h-[40px] px-4 bg-[#122436] hover:bg-[#D97736] text-[#FAF8F3] text-xs font-bold tracking-[0.04em] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="5 3 19 12 5 21 5 3" />
                  </svg>
                  Play Reel {totalDurationSec > 0 ? `(${formatDuration(totalDurationSec)})` : ''}
                </button>
              ) : !matchEnded && onWatchLive ? (
                <button
                  type="button"
                  onClick={onWatchLive}
                  className="min-h-[40px] px-4 bg-[#D97736] hover:bg-[#122436] text-[#FAF8F3] text-xs font-bold tracking-[0.04em] transition-colors cursor-pointer"
                >
                  Watch Live
                </button>
              ) : null}
            </div>
          </div>

          {/* Center Decorative Drawn Terracotta Ring + Venue Script Note */}
          <div className="hidden sm:flex col-span-3 flex-col items-center justify-end pb-2">
            <div className="relative w-24 h-24 flex items-center justify-center">
              <svg aria-hidden="true" viewBox="0 0 110 110" className="absolute inset-0 w-full h-full">
                <ellipse cx="55" cy="60" rx="46" ry="30" fill="none" stroke="#D97736" strokeWidth="2.4" transform="rotate(-12 55 60)" />
              </svg>
              <div className="text-center leading-tight">
                <p
                  className="text-2xl text-[#122436] leading-none tabular-nums"
                  style={{ fontFamily: 'var(--font-gc-script), cursive' }}
                >
                  {totalDurationSec > 0 ? formatDuration(totalDurationSec) : `${highlights.length}`}
                </p>
                <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#122436]/75">
                  {totalDurationSec > 0 ? 'total reel' : 'clips'}
                </p>
              </div>
            </div>
            {venue && (
              <p
                className="text-sm text-[#122436]/80 text-center max-w-[140px] truncate mt-1"
                style={{ fontFamily: 'var(--font-gc-script), cursive' }}
              >
                {venue}
              </p>
            )}
          </div>

          {/* Bottom-Right Tall Polaroid */}
          <div className="col-span-12 sm:col-span-4 relative">
            <button
              type="button"
              onClick={() => triggerSlot(slots[4] ?? slots[2])}
              disabled={!(slots[4] ?? slots[2])?.ytVideoId && !hasPlayable}
              className="group w-full bg-[#FAF8F3] p-2.5 pb-7 shadow-[0_14px_30px_rgba(18,36,54,0.24)] border border-black/8 sm:rotate-[2.5deg] transition-transform duration-200 hover:rotate-0 cursor-pointer disabled:cursor-default text-left"
              aria-label={(slots[4] ?? slots[2])?.label || 'Bottom right highlight polaroid'}
            >
              <div className="w-full aspect-[4/3] sm:aspect-[5/4] overflow-hidden bg-[#122436]">
                <PosterPhoto
                  clip={slots[4] ?? slots[2]}
                  fallbackTitle="FULL TIME"
                  fallbackBg="linear-gradient(135deg, #1b3650 0%, #0f1f2f 100%)"
                />
              </div>
              <p
                className="mt-2 text-base leading-none text-[#122436] text-center truncate"
                style={{ fontFamily: 'var(--font-gc-script), cursive' }}
              >
                {(slots[4] ?? slots[2])?.label || 'gullycast archive'}
              </p>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

/* ── Exported Poster Switcher Target ──────────────────────────────────────── */
export function HighlightsPosterShowcase(props: PosterShowcaseProps) {
  if (props.design === 'scrapbook') {
    return <ScrapbookMatchdayPoster {...props} />;
  }
  if (props.design === 'polaroid') {
    return <GraphPolaroidPoster {...props} />;
  }
  return <EditorialMagazinePoster {...props} />;
}

export const POSTER_DESIGNS: { id: PosterDesignId; label: string; subtitle: string }[] = [
  { id: 'editorial', label: 'Magazine', subtitle: 'Bold newsprint cover' },
  { id: 'scrapbook', label: 'Matchday', subtitle: 'Claret starburst collage' },
  { id: 'polaroid', label: 'Polaroid', subtitle: 'Graph grid scrapbook' },
];
