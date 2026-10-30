'use client';
import { useRouter } from 'next/navigation';
import CricketLogo from '@/components/CricketLogo';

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
  <nav className="gc-glass flex items-center justify-between px-4 md:px-5 h-14 border-b border-[var(--gc-glass-line)] sticky top-0 z-30 flex-shrink-0">

  {/* Left — back */}
  <button
  onClick={() => router.push(`/match/${matchId}/watch`)}
  className="flex items-center gap-2 text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors group"
  >
  <div className="w-8 h-8 rounded-lg bg-[var(--gc-glass-field)] group-hover:bg-[var(--gc-glass-lens)] border border-[var(--gc-glass-line)] flex items-center justify-center transition-all">
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
  <path d="m15 18-6-6 6-6"/>
  </svg>
  </div>
  <span className="text-sm font-medium hidden sm:block">
  {mounted && matchEnded ? 'Watch Replay' : 'Watch Live'}
  </span>
  </button>

  {/* Center */}
  <div className="flex items-center gap-2.5 absolute left-1/2 -translate-x-1/2 max-w-[42%] sm:max-w-none">
  <div className="w-8 h-8 rounded-xl bg-[var(--gc-ochre-tint)] border border-[var(--gc-border)] flex items-center justify-center flex-shrink-0">
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-[var(--gc-ochre-ink)]">
  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
  </svg>
  </div>
  <span
  className="text-[var(--gc-text)] text-[17px] leading-none hidden sm:block truncate max-w-[200px]"
  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 600, letterSpacing: '.01em' }}
  >
  {mounted ? (matchTitle || 'Highlights') : 'Highlights'}
  </span>
  </div>

  {/* Right */}
  <div className="flex items-center gap-2">
  {isLive && !matchEnded && (
  <div className="flex items-center gap-1.5 bg-[var(--gc-live-tint)] border border-[var(--gc-border)] px-2.5 py-1.5 rounded-full">
  <span className="relative flex h-1.5 w-1.5">
  <span className=" absolute inline-flex h-full w-full rounded-full bg-[var(--gc-live)] opacity-75" />
  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-[var(--gc-live)]" />
  </span>
  <span className="text-[var(--gc-live-ink)] text-[10px] tracking-[.08em]" style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}>LIVE</span>
  </div>
  )}
  {mounted && matchEnded && (
  <button
  onClick={() => router.push(`/match/${matchId}/summary`)}
  className="flex items-center gap-1.5 bg-[var(--gc-green-tint)] hover:bg-[var(--gc-green-tint)] border border-[var(--gc-border)] hover:border-[var(--gc-green)] px-2.5 py-1.5 rounded-full transition-all group/sum"
  >
  <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" className="text-[var(--gc-green-ink)]">
  <polygon points="5 3 19 12 5 21 5 3"/>
  </svg>
  <span className="text-[var(--gc-green-ink)] text-xs font-bold group-hover/sum:text-[var(--gc-text)] transition-colors">Summary</span>
  </button>
  )}
  </div>
  </nav>
  );
}
