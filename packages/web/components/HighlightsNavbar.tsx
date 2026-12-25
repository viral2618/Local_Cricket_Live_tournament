'use client';

import { useRouter } from 'next/navigation';
import { Wordmark } from '@/components/Icon';
import { SnowCap } from '@/components/WinterFrost';

interface Props {
  matchId: string;
  matchTitle: string | null;
  matchEnded: boolean;
  isLive: boolean;
  mounted: boolean;
}

export default function HighlightsNavbar({ matchId, matchTitle, matchEnded, isLive, mounted }: Props) {
  const router = useRouter();

  return (
    <nav className="gc-glass sticky top-0 z-30 h-14 flex items-center justify-between gap-4 px-4 sm:px-6 border-b border-[var(--gc-glass-line)] flex-shrink-0">
      <SnowCap variant="strip" icicles drips />

      <button
        type="button"
        onClick={() => router.push(`/match/${matchId}/watch`)}
        className="min-h-[40px] flex items-center gap-2 text-sm font-medium text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="m15 18-6-6 6-6" />
        </svg>
        <span className="hidden sm:inline">
          {mounted && matchEnded ? 'Watch Replay' : 'Watch Live'}
        </span>
      </button>

      <div className="flex items-center gap-2.5 min-w-0 max-w-[52%]">
        <Wordmark height={22} priority />
        {mounted && matchTitle && (
          <span className="hidden md:inline text-sm font-semibold text-[var(--gc-text-2)] truncate">
            {matchTitle}
          </span>
        )}
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {isLive && !matchEnded && (
          <span className="flex items-center gap-1.5 text-xs font-bold tracking-[0.06em] text-[var(--gc-live-ink)] whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--gc-live)]" />
            LIVE
          </span>
        )}
        {mounted && matchEnded && (
          <button
            type="button"
            onClick={() => router.push(`/match/${matchId}/watch?tab=report`)}
            className="min-h-[40px] px-2 text-sm font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:underline underline-offset-4 transition-colors whitespace-nowrap cursor-pointer"
          >
            Match Report
          </button>
        )}
      </div>
    </nav>
  );
}
