'use client';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import NotificationBell from './NotificationBell';

interface Props {
  matchId: string;
  matchTitle: string | null;
  hasRealStream: boolean;
  viewerCount: number | null;
  showChat: boolean;
  isAdmin: boolean;
  onToggleChat: () => void;
}

export default function WatchNavbar({ matchId, matchTitle, hasRealStream, viewerCount, showChat, isAdmin, onToggleChat }: Props) {
  const router = useRouter();

  return (
    <nav className="flex items-center justify-between px-4 md:px-5 h-14 border-b border-white/[0.06] bg-[#08080f]/95 backdrop-blur-xl sticky top-0 z-30 flex-shrink-0">

      {/* Left — back button */}
      <button
        onClick={() => router.push('/')}
        className="flex items-center gap-2 text-zinc-500 hover:text-white transition-colors group"
      >
        <div className="w-8 h-8 rounded-lg bg-white/[0.04] group-hover:bg-white/[0.08] border border-white/[0.06] flex items-center justify-center transition-all">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="m15 18-6-6 6-6"/>
          </svg>
        </div>
        <span className="text-sm font-medium hidden sm:block">Back</span>
      </button>

      {/* Center — logo + match title */}
      <div className="flex items-center gap-2.5 absolute left-1/2 -translate-x-1/2 max-w-[42%] sm:max-w-none">
        <Image src="/gullycast-logo.svg" alt="Gullycast" width={110} height={33} priority className="flex-shrink-0" />
        <div className="hidden sm:flex flex-col border-l border-white/[0.08] pl-2.5">
          <span className="text-white font-bold text-sm leading-none truncate max-w-[220px]">
            {matchTitle || ''}
          </span>
          {hasRealStream && (
            <span className="text-zinc-600 text-[10px] mt-0.5">Live Match</span>
          )}
        </div>
      </div>

      {/* Right — badges + actions */}
      <div className="flex items-center gap-1.5 sm:gap-2">

        {/* Viewer count */}
        {viewerCount !== null && (
          <div className="hidden sm:flex items-center gap-1.5 bg-white/[0.04] border border-white/[0.06] px-2.5 py-1.5 rounded-full">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#71717a" strokeWidth="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
              <circle cx="9" cy="7" r="4"/>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
            </svg>
            <span className="text-zinc-400 text-xs font-medium tabular-nums">{viewerCount.toLocaleString()}</span>
          </div>
        )}

        {/* LIVE badge */}
        {hasRealStream && (
          <div className="flex items-center gap-1.5 bg-red-500/10 border border-red-500/20 px-2.5 py-1.5 rounded-full">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-red-500" />
            </span>
            <span className="text-red-400 text-[10px] font-black tracking-widest">LIVE</span>
          </div>
        )}

        {/* Notification bell — subscribe to this match */}
        <NotificationBell matchId={matchId} />

        {/* Highlights */}
        <button
          onClick={() => router.push(`/match/${matchId}/highlights`)}
          className="flex items-center gap-1.5 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] hover:border-white/[0.1] px-2.5 py-1.5 rounded-full transition-all group/hl"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#eab308" strokeWidth="2">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
          </svg>
          <span className="text-zinc-300 text-xs font-semibold hidden sm:block group-hover/hl:text-white transition-colors">Highlights</span>
        </button>

        {/* Admin button */}
        {isAdmin && (
          <button
            onClick={() => router.push('/admin')}
            className="w-8 h-8 rounded-lg bg-yellow-500/10 hover:bg-yellow-500/20 border border-yellow-500/20 flex items-center justify-center transition-all"
            title="Admin"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#eab308" strokeWidth="2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
            </svg>
          </button>
        )}

        {/* Chat toggle — mobile only */}
        <button
          onClick={onToggleChat}
          className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-all lg:hidden ${
            showChat
              ? 'bg-green-500/15 border-green-500/25 text-green-400'
              : 'bg-white/[0.04] border-white/[0.06] text-zinc-500 hover:text-white'
          }`}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
          </svg>
        </button>
      </div>
    </nav>
  );
}
