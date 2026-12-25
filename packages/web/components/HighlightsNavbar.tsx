'use client';

import { useRouter } from 'next/navigation';
import { SnowCap } from '@/components/WinterFrost';
import type { PosterDesignId } from '@/components/HighlightsPosters';

interface Props {
  matchId: string;
  matchTitle: string | null;
  matchEnded: boolean;
  isLive: boolean;
  mounted: boolean;
  design: PosterDesignId;
  hasReel: boolean;
  onPlayReel: () => void;
}

const NAV_THEME: Record<
  PosterDesignId,
  { bg: string; border: string; ink: string; muted: string; accentBg: string; accentInk: string }
> = {
  editorial: {
    bg: 'rgba(231, 226, 214, 0.92)',
    border: 'rgba(23, 23, 22, 0.14)',
    ink: '#171716',
    muted: 'rgba(23, 23, 22, 0.65)',
    accentBg: '#171716',
    accentInk: '#F4EFE6',
  },
  scrapbook: {
    bg: 'rgba(237, 230, 219, 0.94)',
    border: 'rgba(94, 22, 43, 0.2)',
    ink: '#5E162B',
    muted: 'rgba(94, 22, 43, 0.68)',
    accentBg: '#5E162B',
    accentInk: '#FAF6EE',
  },
  polaroid: {
    bg: 'rgba(239, 236, 226, 0.94)',
    border: 'rgba(18, 36, 54, 0.16)',
    ink: '#122436',
    muted: 'rgba(18, 36, 54, 0.65)',
    accentBg: '#122436',
    accentInk: '#FAF8F3',
  },
};

export default function HighlightsNavbar({
  matchId,
  matchTitle,
  matchEnded,
  isLive,
  mounted,
  design,
  hasReel,
  onPlayReel,
}: Props) {
  const router = useRouter();
  const t = NAV_THEME[design];

  return (
    <nav
      className="sticky top-0 z-30 h-14 flex items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6 border-b backdrop-blur-md flex-shrink-0 transition-colors duration-200"
      style={{
        backgroundColor: t.bg,
        borderColor: t.border,
        color: t.ink,
      }}
    >
      <SnowCap variant="strip" icicles drips />

      {/* Zone 1: Back link */}
      <button
        type="button"
        onClick={() => router.push(`/match/${matchId}/watch`)}
        className="min-h-[40px] flex items-center gap-1.5 text-xs sm:text-sm font-semibold hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
        style={{ color: t.muted }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="m15 18-6-6 6-6" />
        </svg>
        <span className="hidden sm:inline">
          {mounted && matchEnded ? 'Watch Replay' : 'Watch Live'}
        </span>
      </button>

      {/* Zone 2: Clean single-line brand wordmark + match title */}
      <div className="flex items-center justify-center gap-2.5 min-w-0">
        <span
          className="text-lg sm:text-xl font-black tracking-[-0.03em] whitespace-nowrap shrink-0"
          style={{ fontFamily: 'var(--font-gc-playfair), Georgia, serif', color: t.ink }}
        >
          The Gullycast
        </span>
        {mounted && matchTitle && (
          <span
            className="hidden md:inline text-xs font-semibold truncate max-w-[260px]"
            style={{ color: t.muted }}
          >
            · {matchTitle}
          </span>
        )}
      </div>

      {/* Zone 3: Single primary action */}
      <div className="flex items-center gap-2 shrink-0">
        {isLive && !matchEnded && (
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.06em] text-[#B91C1C] whitespace-nowrap mr-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#DC2626]" />
            LIVE
          </span>
        )}
        {mounted && matchEnded && hasReel ? (
          <button
            type="button"
            onClick={onPlayReel}
            className="min-h-[38px] px-3.5 text-xs font-bold tracking-[0.02em] whitespace-nowrap shrink-0 cursor-pointer transition-opacity hover:opacity-90"
            style={{ backgroundColor: t.accentBg, color: t.accentInk }}
          >
            Play Reel
          </button>
        ) : (
          <button
            type="button"
            onClick={() => router.push(`/match/${matchId}/watch?tab=report`)}
            className="min-h-[38px] px-3 text-xs font-semibold hover:underline underline-offset-4 whitespace-nowrap shrink-0 cursor-pointer"
            style={{ color: t.ink }}
          >
            Match Report
          </button>
        )}
      </div>
    </nav>
  );
}
