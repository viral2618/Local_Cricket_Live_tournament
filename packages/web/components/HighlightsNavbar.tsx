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
    <nav className="flex items-center justify-between px-4 md:px-5 h-14 border-b border-white/[0.06] bg-[#08080f]/95 backdrop-blur-xl sticky top-0 z-30 flex-shrink-0">

      {/* Left — back */}
      <button
        onClick={() => router.push(`/match/${matchId}/watch`)}
        className="flex items-center gap-2 text-zinc-500 hover:text-white transition-colors group"
      >
        <div className="w-8 h-8 rounded-lg bg-white/[0.04] group-hover:bg-white/[0.08] border border-white/[0.06] flex items-center justify-center transition-all">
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
        <div className="w-8 h-8 rounded-xl bg-yellow-500/10 border border-yellow-500/15 flex items-center justify-center flex-shrink-0">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#eab308" strokeWidth="2">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
          </svg>
        </div>
        <span className="text-white font-bold text-sm hidden sm:block truncate max-w-[200px]">
          {mounted ? (matchTitle || 'Highlights') : 'Highlights'}
        </span>
      </div>

      {/* Right */}
      <div className="flex items-center gap-2">
        {isLive && !matchEnded && (
          <div className="flex items-center gap-1.5 bg-red-500/10 border border-red-500/20 px-2.5 py-1.5 rounded-full">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-red-500" />
            </span>
            <span className="text-red-400 text-[10px] font-black tracking-widest">LIVE</span>
          </div>
        )}
        {mounted && matchEnded && (
          <button
            onClick={() => router.push(`/match/${matchId}/summary`)}
            className="flex items-center gap-1.5 bg-green-500/10 hover:bg-green-500/20 border border-green-500/20 px-2.5 py-1.5 rounded-full transition-all group/sum"
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" className="text-green-400">
              <polygon points="5 3 19 12 5 21 5 3"/>
            </svg>
            <span className="text-green-400 text-xs font-bold group-hover/sum:text-green-300 transition-colors">Summary</span>
          </button>
        )}
      </div>
    </nav>
  );
}
