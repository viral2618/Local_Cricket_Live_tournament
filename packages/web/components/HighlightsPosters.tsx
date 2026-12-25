'use client';

import { useState } from 'react';
import {
  Highlight,
  formatDuration,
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

const ART = {
  hero: '/posters/hero.jpg',
  six: '/posters/six.jpg',
  huddle: '/posters/huddle.jpg',
  stance: '/posters/stance.jpg',
  wicket: '/posters/wicket.jpg',
};

const PAPER_NOISE_BG =
  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 220 220' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.88' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.22'/%3E%3C/svg%3E\")";

const GRAPH_GRID_BG =
  'linear-gradient(to right, rgba(96,154,163,0.38) 1px, transparent 1px), linear-gradient(to bottom, rgba(96,154,163,0.38) 1px, transparent 1px)';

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
    teamB: words.length > 1 ? words.slice(Math.ceil(words.length / 2)).join(' ') : 'Cup',
    heroWord: words[0] || 'Match',
  };
}

function shortWord(label: string, maxLen = 10): string {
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
  push(sixes.slice(0, 2));
  push(wickets.slice(0, 2));
  push(fours.slice(0, 2));
  push(pool);
  return Array.from({ length: count }, (_, idx) => ordered[idx] ?? ordered[idx % ordered.length] ?? null);
}

/* Resilient editorial artwork slot (strictly local cricket art, zero YouTube thumbnails) */
function ArtFrame({
  src,
  alt,
  fallbackTitle,
  fallbackBg,
  imgClassName = '',
  style,
}: {
  src: string;
  alt: string;
  fallbackTitle: string;
  fallbackBg: string;
  imgClassName?: string;
  style?: React.CSSProperties;
}) {
  const [broken, setBroken] = useState(false);

  if (broken) {
    return (
      <div
        className="w-full h-full flex items-center justify-center p-3 text-center"
        style={{ background: fallbackBg }}
      >
        <span
          className="text-xl font-black uppercase tracking-[0.04em] text-[#FAF6EE]/85"
          style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
        >
          {fallbackTitle}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${imgClassName}`}
      style={style}
    />
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   DESIGN 1: EDITORIAL MAGAZINE (Replica of The Guardian Euro 2024 Cover)
   Flecked newsprint paper + Bauhaus Cobalt/Mustard/Crimson blocks +
   Tight Playfair Serif + Monochrome Portrait & Semicircles + Diagonal Hero
   ═══════════════════════════════════════════════════════════════════════════ */
function EditorialMagazinePoster({
  matchTitle,
  matchEnded,
  highlights,
  foursCount,
  sixesCount,
  wicketsCount,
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
    else if (!matchEnded && onWatchLive) onWatchLive();
  };

  return (
    <article
      aria-label="Editorial magazine highlights cover"
      className="relative w-full max-w-[820px] mx-auto overflow-hidden bg-[#EAE4D7] text-[#171716] shadow-[0_28px_70px_rgba(0,0,0,0.22)] border border-black/15"
    >
      {/* Newsprint paper grain & subtle spine fold */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-75 mix-blend-multiply z-30"
        style={{ backgroundImage: PAPER_NOISE_BG }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-7 z-30"
        style={{ background: 'linear-gradient(90deg, rgba(0,0,0,0.16) 0%, rgba(0,0,0,0.04) 48%, transparent 100%)' }}
      />

      <div className="relative z-10 px-4 py-5 sm:px-8 sm:py-7 flex flex-col">
        {/* ── ROW 1: Giant Tight Serif Masthead + Blue/Mustard/Red Action Block ── */}
        <div className="grid grid-cols-12 items-end">
          {/* Masthead Left */}
          <div className="col-span-6 pr-2 pb-2 sm:pb-3">
            <p
              className="text-[11px] sm:text-[15px] font-bold tracking-[-0.02em] text-[#171716] text-right pr-2 sm:pr-5 leading-none mb-0.5"
              style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
            >
              {matchEnded ? 'The complete guide' : 'Live match edition'}
            </p>
            <h1
              className="font-black text-[#171716] tracking-[-0.065em] leading-[0.81]"
              style={{
                fontFamily: 'var(--font-gc-playfair), Georgia, serif',
                fontSize: 'clamp(42px, 8.8vw, 94px)',
              }}
            >
              {shortWord(heroWord, 7)}
            </h1>
            <div
              className="font-black text-[#171716] tracking-[-0.07em] leading-[0.84] tabular-nums"
              style={{
                fontFamily: 'var(--font-gc-playfair), Georgia, serif',
                fontSize: 'clamp(42px, 8.8vw, 94px)',
              }}
            >
              {matchEnded ? yearLabel : 'LIVE'}
            </div>
          </div>

          {/* Top-Right Blue + Yellow + Red Circle Block with integrated Lofted Six Artwork */}
          <button
            type="button"
            onClick={() => triggerSlot(slots[0])}
            aria-label={slots[0]?.label || 'Play opening highlight'}
            className="group col-span-6 relative h-[155px] sm:h-[235px] overflow-hidden flex text-left cursor-pointer"
          >
            {/* Left Blue vertical slab */}
            <div className="w-[34%] h-full bg-[#1E59A8]" />
            {/* Right Mustard Yellow slab with giant Crimson circle top-right */}
            <div className="relative flex-1 h-full bg-[#E7BE42] overflow-hidden">
              <div
                aria-hidden="true"
                className="absolute -top-12 -right-10 w-28 h-28 sm:w-40 sm:h-40 rounded-full bg-[#D33F30]"
              />
            </div>

            {/* Integrated editorial batter stroke over Blue & Mustard (blended directly into color fields) */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <ArtFrame
                src={ART.six}
                alt="Lofted six editorial illustration"
                fallbackTitle={`${sixesCount} SIXES`}
                fallbackBg="transparent"
                imgClassName="object-[58%_25%] scale-[1.08] mix-blend-multiply contrast-[1.15]"
              />
            </div>
          </button>
        </div>

        {/* ── ROW 2: Blue/Yellow Squares + Monochrome Portrait + Crimson Semicircles + Giant Diagonal Hero ── */}
        <div className="grid grid-cols-12 items-stretch">
          {/* Left 5 columns */}
          <div className="col-span-5 flex flex-col">
            {/* Blue & Yellow split action squares (edge-to-edge Bauhaus grid, zero white border clutter) */}
            <div className="grid grid-cols-2 h-[88px] sm:h-[138px]">
              <button
                type="button"
                onClick={() => triggerSlot(slots[1])}
                aria-label={slots[1]?.label || 'Wicket moment'}
                className="group relative bg-[#1E59A8] overflow-hidden cursor-pointer"
              >
                <ArtFrame
                  src={ART.wicket}
                  alt="Bowler roar celebration"
                  fallbackTitle={`${wicketsCount}W`}
                  fallbackBg="#1E59A8"
                  imgClassName="object-[30%_18%] mix-blend-luminosity contrast-[1.22] opacity-90"
                />
              </button>

              <button
                type="button"
                onClick={() => triggerSlot(slots[2])}
                aria-label={slots[2]?.label || 'Boundary moment'}
                className="group relative bg-[#E7BE42] overflow-hidden cursor-pointer"
              >
                <ArtFrame
                  src={ART.stance}
                  alt="Batter ready at crease"
                  fallbackTitle={`${foursCount}×4`}
                  fallbackBg="#E7BE42"
                  imgClassName="object-[50%_12%] scale-[1.28] mix-blend-multiply contrast-[1.15]"
                />
              </button>
            </div>

            {/* Iconic Monochrome Portrait Square + Two Crimson Red Semicircles */}
            <div className="grid grid-cols-2 h-[84px] sm:h-[132px] items-center">
              <button
                type="button"
                onClick={() => triggerSlot(slots[3])}
                aria-label={slots[3]?.label || 'Classic match portrait'}
                className="group relative h-full overflow-hidden bg-[#2b2a27] cursor-pointer"
              >
                <ArtFrame
                  src={ART.hero}
                  alt="Intense monochrome cricket portrait"
                  fallbackTitle="CLASSIC"
                  fallbackBg="#2b2a27"
                  imgClassName="grayscale contrast-[1.38] brightness-[1.04] object-[50%_22%] scale-[1.14]"
                />
              </button>

              {/* Two signature Crimson right-facing semicircles */}
              <div className="h-full flex items-center justify-center gap-0.5 pl-1" aria-hidden="true">
                <div className="w-[44%] h-[84%] rounded-r-full bg-[#D33F30]" />
                <div className="w-[44%] h-[84%] rounded-r-full bg-[#D33F30]" />
              </div>
            </div>

            {/* Bottom-Left Crimson Quarter Circle + Action Celebration */}
            <button
              type="button"
              onClick={() => triggerSlot(slots[4])}
              aria-label={slots[4]?.label || 'Team huddle moment'}
              className="group relative h-[116px] sm:h-[178px] overflow-hidden text-left cursor-pointer"
            >
              <div
                aria-hidden="true"
                className="absolute -left-6 -bottom-6 w-[108%] h-[108%] rounded-tr-full bg-[#D33F30]"
              />
              <div className="relative z-10 w-full h-full pt-2 pr-3 overflow-hidden">
                <ArtFrame
                  src={ART.wicket}
                  alt="Wicket celebration on crimson circle"
                  fallbackTitle="HIGHLIGHTS"
                  fallbackBg="transparent"
                  imgClassName="object-[26%_16%] mix-blend-multiply contrast-[1.2] brightness-[1.06]"
                />
              </div>
            </button>
          </div>

          {/* Right 7 columns: Giant Crimson Backdrop + Iconic Diagonal Closeup Portrait + Cream Bottom-Right Corner */}
          <div className="col-span-7 relative flex flex-col">
            {/* Upper Crimson Block + Diagonal Giant Hero Portrait */}
            <button
              type="button"
              onClick={() => (matchEnded && hasPlayable ? onPlayReel() : triggerSlot(slots[0]))}
              aria-label={matchEnded && hasPlayable ? 'Play full highlight reel' : 'Open highlight cover'}
              className="group relative flex-1 min-h-[250px] sm:min-h-[400px] bg-[#D33F30] overflow-hidden text-left cursor-pointer"
            >
              {/* Clean diagonal cream corner slice bottom-right */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-px -right-px w-[78%] h-[52%] bg-[#EAE4D7] z-10"
                style={{ clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }}
              />

              {/* Giant Foreground Hero Portrait clipped along the editorial diagonal */}
              <div
                className="absolute inset-0 z-10"
                style={{ clipPath: 'polygon(0 0, 100% 0, 100% 56%, 24% 100%, 0 100%)' }}
              >
                <ArtFrame
                  src={ART.hero}
                  alt="Cover star cricket batter"
                  fallbackTitle={heroWord}
                  fallbackBg="#2a2420"
                  imgClassName="object-[50%_18%] contrast-[1.08]"
                />
              </div>

              {/* Small foreground action figure on the bottom-right cream slope */}
              <div className="pointer-events-none absolute right-[24%] bottom-2 w-[30%] h-[38%] z-20 hidden sm:block">
                <ArtFrame
                  src={ART.stance}
                  alt="Match batter silhouette"
                  fallbackTitle=""
                  fallbackBg="transparent"
                  imgClassName="object-[50%_15%] mix-blend-multiply contrast-[1.12]"
                />
              </div>
            </button>

            {/* Bottom-Right "Inside" Editorial Column + "The Gullycast" Serif Wordmark */}
            <div className="relative z-20 -mt-16 sm:-mt-24 pl-10 sm:pl-20 pr-1 pt-2 flex items-end justify-between gap-3">
              <div className="flex flex-col text-[#171716] min-w-0">
                <span
                  className="text-[11px] sm:text-xs italic font-semibold text-[#171716]/80"
                  style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
                >
                  Inside
                </span>
                <span
                  className="text-[13px] sm:text-[15px] font-bold leading-[1.2] truncate"
                  style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
                >
                  {teamA} v {teamB}
                </span>
                <span
                  className="text-[13px] sm:text-[15px] font-bold leading-[1.2] tabular-nums"
                  style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
                >
                  {sixesCount} Sixes · {foursCount} Fours
                </span>
                <span
                  className="text-[13px] sm:text-[15px] font-bold leading-[1.2] tabular-nums"
                  style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
                >
                  {wicketsCount} Wickets
                </span>
              </div>

              <div className="text-right shrink-0">
                <div
                  className="text-xl sm:text-[32px] font-black leading-[0.84] tracking-[-0.045em] text-[#171716]"
                  style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
                >
                  <span className="block text-[12px] sm:text-[17px] font-bold tracking-[-0.02em]">The</span>
                  Gullycast
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   DESIGN 2: SCRAPBOOK MATCHDAY (Replica of Emirates FA Cup Road to Wembley)
   Cream archival paper + Claret border + 2×2 Gritty Vintage Photos +
   Tilted Sticker Cutouts + Score Stamp Boxes + Center 12-Point Starburst Seal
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
    else if (!matchEnded && onWatchLive) onWatchLive();
  };

  return (
    <article
      aria-label="Scrapbook matchday collage poster"
      className="relative w-full max-w-[820px] mx-auto overflow-hidden bg-[#EDE6DB] shadow-[0_28px_70px_rgba(0,0,0,0.25)] p-3 sm:p-5"
    >
      {/* Archival warm paper grain */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-70 mix-blend-multiply z-30"
        style={{ backgroundImage: PAPER_NOISE_BG }}
      />

      {/* Deep Claret Outer Frame */}
      <div className="relative z-10 border-[7px] sm:border-[11px] border-[#5E162B] bg-[#EDE6DB] p-2 sm:p-2.5">
        {/* Top Centered Crest Tab cutting through the Claret Border */}
        <div className="relative z-30 -mt-6 sm:-mt-9 mb-2 flex justify-center">
          <div className="bg-[#EDE6DB] border-x-[6px] border-[#EDE6DB] px-4 py-1 flex flex-col items-center">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#5E162B" strokeWidth="2" aria-hidden="true">
              <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
              <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
              <path d="M4 22h16" />
              <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
              <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
              <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
            </svg>
            <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[#5E162B] leading-none mt-1">
              Gullycast
            </span>
            <span className="font-anton text-xs tracking-[0.08em] text-[#5E162B] leading-tight">
              CUP HIGHLIGHTS
            </span>
          </div>
        </div>

        {/* 2×2 Vintage Photo Collage Grid */}
        <div className="relative grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
          {/* PANEL 1 (Top-Left): Huddle Celebration + Tilted Inset Cutout */}
          <div className="relative aspect-[1/0.94] overflow-hidden bg-[#1e1216]">
            <button
              type="button"
              onClick={() => triggerSlot(slots[0])}
              className="group w-full h-full block cursor-pointer"
              aria-label={slots[0]?.label || 'Sixes highlight panel'}
            >
              <ArtFrame
                src={ART.huddle}
                alt="Cricket teammates celebration huddle"
                fallbackTitle="FIRST INNINGS"
                fallbackBg="#2b141a"
                imgClassName="sepia-[0.28] contrast-[1.18] brightness-[0.86]"
              />
            </button>

            {/* Stamp label + Score Box + Claret Bar */}
            <div className="pointer-events-none absolute top-3 left-3 flex flex-col items-start gap-1">
              <span className="bg-[#FAF6EE] text-[#5E162B] px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.08em]">
                First Innings
              </span>
              <div className="border-2 border-[#5E162B] bg-[#FAF6EE] px-2.5 py-0.5 shadow-sm">
                <span className="font-anton text-2xl sm:text-3xl leading-none text-[#5E162B] tabular-nums">
                  {sixesCount}-6
                </span>
              </div>
              <span className="bg-[#5E162B] text-[#FAF6EE] px-2 py-0.5 font-anton text-xs sm:text-sm uppercase tracking-[0.04em] shadow-sm">
                vs {shortWord(teamB, 13)}
              </span>
            </div>

            {/* Tilted White Sticker Cutout */}
            <button
              type="button"
              onClick={() => triggerSlot(slots[4])}
              aria-label={slots[4]?.label || 'Player portrait clip'}
              className="group hidden sm:block absolute bottom-3 left-3 w-[34%] aspect-[3/4] -rotate-[7deg] border-[3px] border-[#FAF6EE] shadow-[0_10px_22px_rgba(0,0,0,0.48)] overflow-hidden cursor-pointer"
            >
              <ArtFrame
                src={ART.hero}
                alt="Player portrait sticker"
                fallbackTitle="STAR"
                fallbackBg="#2b141a"
                imgClassName="sepia-[0.25] contrast-[1.15] object-[50%_18%]"
              />
            </button>
          </div>

          {/* PANEL 2 (Top-Right): Roaring Bowler Wicket + Tilted Inset Cutout */}
          <div className="relative aspect-[1/0.94] overflow-hidden bg-[#1e1216]">
            <button
              type="button"
              onClick={() => triggerSlot(slots[1])}
              className="group w-full h-full block cursor-pointer"
              aria-label={slots[1]?.label || 'Wickets highlight panel'}
            >
              <ArtFrame
                src={ART.wicket}
                alt="Fast bowler roaring with stumps flying"
                fallbackTitle="WICKETS"
                fallbackBg="#2b141a"
                imgClassName="sepia-[0.26] contrast-[1.2] brightness-[0.88] object-[32%_20%]"
              />
            </button>

            <div className="pointer-events-none absolute top-3 right-3 flex flex-col items-end gap-1">
              <div className="border-2 border-[#5E162B] bg-[#FAF6EE] px-2.5 py-0.5 shadow-sm">
                <span className="font-anton text-2xl sm:text-3xl leading-none text-[#5E162B] tabular-nums">
                  {wicketsCount}W
                </span>
              </div>
              <span className="bg-[#5E162B] text-[#FAF6EE] px-2 py-0.5 font-anton text-xs sm:text-sm uppercase tracking-[0.04em] shadow-sm">
                {shortWord(teamA, 13)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => triggerSlot(slots[5])}
              aria-label={slots[5]?.label || 'Six shot inset clip'}
              className="group hidden sm:block absolute bottom-3 left-3 w-[38%] aspect-[4/3] rotate-[4deg] border-[3px] border-[#FAF6EE] shadow-[0_10px_22px_rgba(0,0,0,0.48)] overflow-hidden cursor-pointer"
            >
              <ArtFrame
                src={ART.six}
                alt="Lofted six shot inset"
                fallbackTitle="SIX"
                fallbackBg="#2b141a"
                imgClassName="sepia-[0.24] contrast-[1.15]"
              />
            </button>
          </div>

          {/* PANEL 3 (Bottom-Left): Lofted Six Action + Small Cutout */}
          <div className="relative aspect-[1/0.94] overflow-hidden bg-[#1e1216]">
            <button
              type="button"
              onClick={() => triggerSlot(slots[2])}
              className="group w-full h-full block cursor-pointer"
              aria-label={slots[2]?.label || 'Boundaries highlight panel'}
            >
              <ArtFrame
                src={ART.six}
                alt="Batter smashing lofted boundary"
                fallbackTitle="FOURS"
                fallbackBg="#2b141a"
                imgClassName="sepia-[0.3] contrast-[1.2] brightness-[0.9] object-[55%_42%]"
              />
            </button>

            <div className="pointer-events-none absolute bottom-3 left-3 flex flex-col items-start gap-1">
              <span className="bg-[#FAF6EE] text-[#5E162B] px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.08em]">
                Boundary Blitz
              </span>
              <div className="border-2 border-[#5E162B] bg-[#FAF6EE] px-2.5 py-0.5 shadow-sm">
                <span className="font-anton text-2xl sm:text-3xl leading-none text-[#5E162B] tabular-nums">
                  {foursCount}-4
                </span>
              </div>
              <span className="bg-[#5E162B] text-[#FAF6EE] px-2 py-0.5 font-anton text-xs sm:text-sm uppercase tracking-[0.04em] shadow-sm">
                Match Boundary Reel
              </span>
            </div>
          </div>

          {/* PANEL 4 (Bottom-Right): Jerseys From Behind Huddle */}
          <div className="relative aspect-[1/0.94] overflow-hidden bg-[#1e1216]">
            <button
              type="button"
              onClick={() => triggerSlot(slots[3])}
              className="group w-full h-full block cursor-pointer"
              aria-label={slots[3]?.label || 'Finale huddle highlight panel'}
            >
              <ArtFrame
                src={ART.huddle}
                alt="Players walking off shoulder to shoulder"
                fallbackTitle="FINALE"
                fallbackBg="#2b141a"
                imgClassName="sepia-[0.32] contrast-[1.22] brightness-[0.9] object-[50%_35%]"
              />
            </button>

            <div className="pointer-events-none absolute bottom-3 right-3 flex flex-col items-end gap-1">
              <div className="border-2 border-[#5E162B] bg-[#FAF6EE] px-2.5 py-0.5 shadow-sm">
                <span className="font-anton text-2xl sm:text-3xl leading-none text-[#5E162B] tabular-nums">
                  {totalDurationSec > 0 ? formatDuration(totalDurationSec) : highlights.length}
                </span>
              </div>
              <span className="bg-[#5E162B] text-[#FAF6EE] px-2 py-0.5 font-anton text-xs sm:text-sm uppercase tracking-[0.04em] shadow-sm">
                {matchEnded ? 'Full Highlight Reel' : 'Moments Queued'}
              </span>
            </div>
          </div>

          {/* ── CENTERPIECE: 12-Point Jagged Claret Starburst Seal ── */}
          <button
            type="button"
            onClick={() => (matchEnded && hasPlayable ? onPlayReel() : onWatchLive?.())}
            aria-label={matchEnded && hasPlayable ? 'Play full highlight reel' : 'Open match'}
            className="group hidden sm:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-[250px] h-[250px] md:w-[290px] md:h-[290px] items-center justify-center cursor-pointer transition-transform duration-200 hover:scale-[1.04] active:scale-[0.98]"
          >
            <svg viewBox="0 0 260 260" className="absolute inset-0 w-full h-full drop-shadow-[0_14px_26px_rgba(0,0,0,0.48)]" aria-hidden="true">
              <polygon
                points="130,6 151,44 198,22 189,70 240,76 206,113 250,144 203,162 223,209 175,197 167,244 130,211 93,244 85,197 37,209 57,162 10,144 54,113 20,76 71,70 62,22 109,44"
                fill="#5E162B"
                stroke="#FAF6EE"
                strokeWidth="3.5"
              />
            </svg>
            <div className="relative z-10 flex flex-col items-center justify-center text-center px-6 text-[#FAF6EE]">
              <div className="w-8 h-9 border border-[#FAF6EE]/80 rounded-b-lg flex items-center justify-center mb-1.5 text-[10px] font-black">
                GC
              </div>
              <span className="font-anton text-[28px] md:text-[32px] leading-[0.92] uppercase tracking-[0.02em]">
                {matchEnded ? 'ROAD TO' : 'MATCH'}
                <br />
                {matchEnded ? 'GLORY' : 'VAULT'}
              </span>
              <span className="mt-1.5 text-[9px] font-bold uppercase tracking-[0.16em] text-[#FAF6EE]/85">
                {matchEnded && hasPlayable ? 'Tap to Play Reel' : 'Live Capture'}
              </span>
            </div>
          </button>
        </div>

        {/* Mobile CTA Strip */}
        <div className="sm:hidden mt-3">
          <button
            type="button"
            onClick={() => (matchEnded && hasPlayable ? onPlayReel() : onWatchLive?.())}
            className="w-full min-h-[46px] bg-[#5E162B] text-[#FAF6EE] font-anton text-lg uppercase tracking-[0.06em] inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {matchEnded && hasPlayable ? 'Play Highlight Reel' : 'Watch Live Match'}
          </button>
        </div>
      </div>
    </article>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   DESIGN 3: GRAPH POLAROID (Replica of Spurs v Leicester Matchday Scrapbook)
   Linen cream paper + Teal blueprint graph-paper patch + Taped tilted Polaroids +
   Foreground standing cricketer overlapping Polaroids & stacked bold italic serif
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
    else if (!matchEnded && onWatchLive) onWatchLive();
  };

  return (
    <article
      aria-label="Graph grid polaroid matchday poster"
      className="relative w-full max-w-[820px] mx-auto overflow-hidden bg-[#EFECE2] text-[#122436] shadow-[0_28px_70px_rgba(0,0,0,0.22)] border border-black/10 p-4 sm:p-8"
    >
      {/* Linen texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-60 mix-blend-multiply z-30"
        style={{ backgroundImage: PAPER_NOISE_BG }}
      />

      {/* Teal Drafting Graph-Paper Patch */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-5 sm:inset-x-10 inset-y-6 sm:inset-y-10"
        style={{
          backgroundImage: GRAPH_GRID_BG,
          backgroundSize: '18px 18px',
        }}
      />

      {/* Scattered Hand-Drawn Pen Doodles */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute right-6 top-5 w-14 h-14 text-[#122436]/55"
        viewBox="0 0 64 64"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path d="M22 10l8 8M30 10l-8 8" />
        <circle cx="44" cy="40" r="14" />
        <circle cx="41" cy="42" r="12" opacity="0.55" />
      </svg>

      <div className="relative z-10 flex flex-col gap-5 sm:gap-0">
        {/* ── UPPER ROW: Left Tilted Polaroid + Center Proud Foreground Batter + Right Small Polaroid & Stacked Italic Title ── */}
        <div className="grid grid-cols-12 gap-3 items-start relative">
          {/* Top-Left Tilted Taped Polaroid */}
          <div className="col-span-7 sm:col-span-5 relative pt-3 z-10">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-20 h-6 -rotate-3 bg-[#E3D7BC]/90 border border-black/5 shadow-sm z-20"
            />
            <button
              type="button"
              onClick={() => triggerSlot(slots[0])}
              className="group w-full bg-[#FAF8F2] p-2.5 sm:p-3 pb-7 sm:pb-9 shadow-[0_14px_30px_rgba(18,36,54,0.22)] border border-black/8 -rotate-[4deg] transition-transform duration-200 hover:rotate-0 cursor-pointer text-left"
              aria-label={slots[0]?.label || 'Sixes highlight polaroid'}
            >
              <div className="w-full aspect-[4/4.3] overflow-hidden bg-[#122436]">
                <ArtFrame
                  src={ART.six}
                  alt="Batter launching lofted six"
                  fallbackTitle={`${sixesCount} SIXES`}
                  fallbackBg="#1b3650"
                  imgClassName="object-[55%_32%]"
                />
              </div>
            </button>
            <p
              className="mt-2 ml-4 text-lg sm:text-xl leading-none text-[#122436]/80"
              style={{ fontFamily: 'var(--font-gc-script), cursive' }}
            >
              {shortWord(teamA, 12).toLowerCase()} · {sixesCount} sixes
            </p>
          </div>

          {/* Center Proud Standing Player overlapping both Polaroids & Title */}
          <div className="hidden sm:block sm:col-span-4 sm:-ml-10 sm:mt-10 relative z-20 pointer-events-none">
            <div
              className="w-[116%] aspect-[3/4] mx-auto"
              style={{
                maskImage: 'linear-gradient(to bottom, black 82%, transparent 100%)',
                WebkitMaskImage: 'linear-gradient(to bottom, black 82%, transparent 100%)',
              }}
            >
              <img
                src={ART.stance}
                alt="Star batter standing at the crease"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain object-top mix-blend-multiply contrast-[1.08]"
              />
            </div>
          </div>

          {/* Top-Right Mini Polaroid + Sketchy Loop Circles + Stacked Italic Serif Title */}
          <div className="col-span-5 sm:col-span-3 relative z-30 flex flex-col items-end">
            <div className="relative w-full">
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute -top-5 -left-5 w-20 h-20 z-20 text-[#122436]/80"
                viewBox="0 0 90 90"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <ellipse cx="45" cy="45" rx="34" ry="29" transform="rotate(-14 45 45)" />
                <ellipse cx="44" cy="46" rx="30" ry="34" transform="rotate(16 44 46)" opacity="0.65" />
              </svg>
              <button
                type="button"
                onClick={() => triggerSlot(slots[1])}
                className="group w-full bg-[#FAF8F2] p-2 pb-6 shadow-[0_12px_24px_rgba(18,36,54,0.2)] border border-black/8 rotate-[2deg] transition-transform duration-200 hover:rotate-0 cursor-pointer text-left"
                aria-label={slots[1]?.label || 'Wicket highlight polaroid'}
              >
                <div className="w-full aspect-square overflow-hidden bg-[#122436]">
                  <ArtFrame
                    src={ART.wicket}
                    alt="Fast bowler wicket roar"
                    fallbackTitle={`${wicketsCount}W`}
                    fallbackBg="#1b3650"
                    imgClassName="object-[28%_18%]"
                  />
                </div>
                <p
                  className="mt-1.5 text-sm sm:text-base leading-none text-[#122436] text-center truncate"
                  style={{ fontFamily: 'var(--font-gc-script), cursive' }}
                >
                  {shortWord(teamA, 8)} v {shortWord(teamB, 8)}
                </p>
              </button>
            </div>

            {/* Matchday Cursive + Club Crests + Stacked Italic Playfair Title */}
            <div className="mt-4 sm:mt-6 flex flex-col items-end text-right sm:-ml-28 relative z-30">
              <span
                className="text-lg sm:text-2xl leading-none text-[#122436]"
                style={{ fontFamily: 'var(--font-gc-script), cursive' }}
              >
                Matchday
              </span>
              <div className="flex items-center gap-2 my-1">
                <span className="w-7 h-7 rounded-full border-2 border-[#122436] bg-[#FAF8F2] flex items-center justify-center text-[10px] font-black text-[#122436]">
                  GC
                </span>
                <span className="w-7 h-7 rounded-full border-2 border-[#D97736] bg-[#FAF8F2] flex items-center justify-center text-[10px] font-black text-[#122436]">
                  XI
                </span>
              </div>
              <h1
                className="italic font-black uppercase text-[#122436] tracking-[-0.03em] leading-[0.84]"
                style={{
                  fontFamily: 'var(--font-gc-playfair), Georgia, serif',
                  fontSize: 'clamp(28px, 5vw, 58px)',
                  WebkitTextStroke: '5px #EFECE2',
                  paintOrder: 'stroke fill',
                }}
              >
                {shortWord(teamA, 9)}
              </h1>
              <span
                className="italic font-bold uppercase text-[#122436] tracking-[-0.01em] leading-[1.05] mt-1"
                style={{
                  fontFamily: 'var(--font-gc-playfair), Georgia, serif',
                  fontSize: 'clamp(14px, 2.2vw, 24px)',
                  WebkitTextStroke: '3px #EFECE2',
                  paintOrder: 'stroke fill',
                }}
              >
                {shortWord(teamB, 14)}
              </span>
            </div>
          </div>
        </div>

        {/* ── LOWER ROW: Wide Polaroid + Stamped MATCHDAY Box + Terracotta Ring + Tall Right Polaroid ── */}
        <div className="grid grid-cols-12 gap-4 items-end sm:-mt-20 relative z-20">
          {/* Bottom-Left Wide Polaroid + MATCHDAY Stamp + Cricket Ball Ring */}
          <div className="col-span-12 sm:col-span-6 flex flex-col gap-3">
            <button
              type="button"
              onClick={() => triggerSlot(slots[2])}
              className="group w-[92%] sm:w-[88%] bg-[#FAF8F2] p-2 pb-7 shadow-[0_12px_26px_rgba(18,36,54,0.22)] border border-black/8 -rotate-[1.5deg] transition-transform duration-200 hover:rotate-0 cursor-pointer text-left"
              aria-label={slots[2]?.label || 'Team huddle polaroid'}
            >
              <div className="w-full aspect-[16/9] overflow-hidden bg-[#122436]">
                <ArtFrame
                  src={ART.huddle}
                  alt="Squad celebration huddle"
                  fallbackTitle={`${foursCount} FOURS`}
                  fallbackBg="#1b3650"
                />
              </div>
              <p
                className="mt-1.5 text-base leading-none text-[#122436] text-center"
                style={{ fontFamily: 'var(--font-gc-script), cursive' }}
              >
                {sixesCount} sixes · {foursCount} fours · {wicketsCount} wickets
              </p>
            </button>

            <div className="flex items-center gap-4 flex-wrap pt-1">
              <div className="border-2 border-[#122436] bg-[#EFECE2] px-3 py-1 -rotate-[2deg] shadow-sm">
                <span
                  className="text-sm sm:text-base font-black uppercase tracking-[0.12em] text-[#122436]"
                  style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif' }}
                >
                  Matchday
                </span>
              </div>

              {/* Drawn leather cricket ball inside orange terracotta oval shadow */}
              <button
                type="button"
                onClick={() => (matchEnded && hasPlayable ? onPlayReel() : onWatchLive?.())}
                className="group inline-flex items-center gap-2.5 cursor-pointer"
              >
                <span className="relative w-11 h-11 flex items-center justify-center">
                  <svg viewBox="0 0 60 60" className="w-full h-full" aria-hidden="true">
                    <ellipse cx="30" cy="44" rx="26" ry="11" fill="none" stroke="#D97736" strokeWidth="2.5" transform="rotate(-10 30 44)" />
                    <circle cx="30" cy="27" r="16" fill="#9E2A2B" stroke="#122436" strokeWidth="1.5" />
                    <path d="M19 17c7 8 15 14 22 20" stroke="#FAF8F2" strokeWidth="1.8" strokeDasharray="3 2" fill="none" />
                  </svg>
                </span>
                <span className="text-xs font-extrabold uppercase tracking-[0.06em] px-3.5 py-2 bg-[#122436] group-hover:bg-[#D97736] text-[#FAF8F2] transition-colors">
                  {matchEnded && hasPlayable
                    ? `Play Reel${totalDurationSec > 0 ? ` (${formatDuration(totalDurationSec)})` : ''}`
                    : 'Watch Live'}
                </span>
              </button>
            </div>
          </div>

          {/* Center handwritten doodle note */}
          <div className="hidden sm:flex col-span-2 flex-col items-center justify-end pb-4">
            {venue && (
              <p
                className="text-base text-[#122436]/85 text-center leading-tight"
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
              onClick={() => triggerSlot(slots[3])}
              className="group w-full bg-[#FAF8F2] p-2.5 pb-8 shadow-[0_14px_30px_rgba(18,36,54,0.24)] border border-black/8 rotate-[2deg] transition-transform duration-200 hover:rotate-0 cursor-pointer text-left"
              aria-label={slots[3]?.label || 'Cover portrait polaroid'}
            >
              <div className="w-full aspect-[4/4.6] overflow-hidden bg-[#122436]">
                <ArtFrame
                  src={ART.hero}
                  alt="Cover star cricket portrait"
                  fallbackTitle="HIGHLIGHTS"
                  fallbackBg="#1b3650"
                  imgClassName="object-[50%_20%]"
                />
              </div>
              <p
                className="mt-2 text-lg leading-none text-[#122436] text-center truncate"
                style={{ fontFamily: 'var(--font-gc-script), cursive' }}
              >
                {slots[3]?.label || 'match highlights'}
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

export const POSTER_DESIGNS: { id: PosterDesignId; label: string }[] = [
  { id: 'editorial', label: 'Magazine' },
  { id: 'scrapbook', label: 'Matchday' },
  { id: 'polaroid', label: 'Polaroid' },
];
