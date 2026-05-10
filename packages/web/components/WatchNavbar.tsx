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

export default function WatchNavbar({ matchId, matchTitle, hasRealStream, viewerCount, isAdmin }: Props) {
  const router = useRouter();

  return (
    <nav
      className="flex items-center justify-between px-3 sm:px-5 border-b border-white/[0.06] sticky top-0 z-40 flex-shrink-0"
      style={{
        height: '54px',
        background: 'linear-gradient(180deg, rgba(10,10,20,0.98) 0%, rgba(8,8,16,0.95) 100%)',
        backdropFilter: 'blur(24px)',
        WebkitBackdropFilter: 'blur(24px)',
        boxShadow: '0 1px 0 rgba(255,255,255,0.04), 0 4px 24px rgba(0,0,0,0.4)',
      }}
    >
      {/* Left — back */}
      <button
        onClick={() => router.push('/')}
        className="flex items-center gap-2 text-zinc-400 hover:text-white transition-all duration-200 group flex-shrink-0"
      >
        <div className="w-8 h-8 rounded-xl bg-white/[0.05] group-hover:bg-white/[0.1] border border-white/[0.07] flex items-center justify-center transition-all duration-200 group-hover:border-white/[0.15]">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="m15 18-6-6 6-6"/>
          </svg>
        </div>
        <span className="text-sm font-medium hidden sm:block">Back</span>
      </button>

      {/* Center — logo + title */}
      <div className="flex items-center gap-3 absolute left-1/2 -translate-x-1/2 max-w-[52%] sm:max-w-none">
        <Image src="/gullycast-logo.svg" alt="Gullycast" width={105} height={32} priority className="flex-shrink-0" />
        {matchTitle && (
          <div className="hidden md:flex items-center gap-2.5 border-l border-white/[0.08] pl-3">
            {hasRealStream && (
              <span
                className="flex items-center gap-1 text-white text-[9px] font-black px-2 py-0.5 rounded-md tracking-widest flex-shrink-0"
                style={{ background: 'linear-gradient(135deg, #ef4444, #dc2626)', boxShadow: '0 0 10px rgba(239,68,68,0.5)' }}
              >
                <span className="w-1 h-1 rounded-full bg-white animate-pulse" />LIVE
              </span>
            )}
            <span className="text-white/90 font-semibold text-sm leading-none truncate max-w-[220px]">{matchTitle}</span>
          </div>
        )}
      </div>

      {/* Right — actions */}
      <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">

        {/* Viewer count */}
        {viewerCount !== null && (
          <div className="hidden sm:flex items-center gap-1.5 bg-white/[0.05] border border-white/[0.07] px-2.5 py-1 rounded-full">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#6b7280" strokeWidth="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
              <path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
            </svg>
            <span className="text-zinc-400 text-xs tabular-nums font-medium">{viewerCount.toLocaleString()}</span>
          </div>
        )}

        {/* LIVE badge mobile */}
        {hasRealStream && (
          <span
            className="flex md:hidden items-center gap-1 text-white text-[9px] font-black px-2 py-0.5 rounded-md tracking-widest"
            style={{ background: 'linear-gradient(135deg, #ef4444, #dc2626)', boxShadow: '0 0 8px rgba(239,68,68,0.5)' }}
          >
            <span className="w-1 h-1 rounded-full bg-white animate-pulse" />LIVE
          </span>
        )}

        <NotificationBell matchId={matchId} />

        {/* Highlights */}
        <button
          onClick={() => router.push(`/match/${matchId}/highlights`)}
          className="flex items-center gap-1.5 bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.07] hover:border-yellow-500/30 px-2.5 py-1 rounded-full transition-all duration-200 group"
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#eab308" strokeWidth="2" className="group-hover:drop-shadow-[0_0_4px_rgba(234,179,8,0.8)] transition-all">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
          </svg>
          <span className="text-zinc-300 text-xs font-medium hidden sm:block group-hover:text-white transition-colors">Highlights</span>
        </button>

        {/* Admin */}
        {isAdmin && (
          <button
            onClick={() => router.push('/admin')}
            className="w-8 h-8 rounded-xl bg-yellow-500/10 hover:bg-yellow-500/20 border border-yellow-500/20 hover:border-yellow-500/40 flex items-center justify-center transition-all duration-200"
            title="Admin"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#eab308" strokeWidth="2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
            </svg>
          </button>
        )}
      </div>
    </nav>
  );
}
