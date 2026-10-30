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
  className="gc-glass flex items-center justify-between px-3 sm:px-5 border-b border-[var(--gc-glass-line)] sticky top-0 z-40 flex-shrink-0"
  style={{ height: '54px', boxShadow: '0 4px 24px rgba(0,0,0,0.35)' }}
  >
  {/* Left — back */}
  <button
  onClick={() => router.push('/home')}
  className="flex items-center gap-2 text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-all duration-200 group flex-shrink-0"
  >
  <div className="w-8 h-8 rounded-xl bg-[var(--gc-glass-field)] group-hover:bg-[var(--gc-glass-lens)] border border-[var(--gc-glass-line)] flex items-center justify-center transition-all duration-200">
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
  <div className="hidden md:flex items-center gap-2.5 border-l border-[var(--gc-glass-line)] pl-3">
  {hasRealStream && (
  <span
  className="flex items-center gap-1 text-[var(--gc-text)] text-[10px] px-2 py-0.5 rounded-[4px] tracking-[.08em] flex-shrink-0"
  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700, background: 'var(--gc-live)', boxShadow: '0 0 10px rgba(210,67,46,0.4)' }}
  >
  <span className="w-1 h-1 rounded-full bg-[var(--gc-text)] animate-pulse" />LIVE
  </span>
  )}
  <span
  className="text-[var(--gc-text)] text-[17px] leading-none truncate max-w-[220px]"
  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 600, letterSpacing: '.01em' }}
  >
  {matchTitle}
  </span>
  </div>
  )}
  </div>

  {/* Right — actions */}
  <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">

  {/* Viewer count */}
  {viewerCount !== null && (
  <div className="hidden sm:flex items-center gap-1.5 bg-[var(--gc-glass-pill)] border border-[var(--gc-glass-line)] px-2.5 py-1 rounded-full">
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-[var(--gc-text-3)]">
  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
  <path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
  </svg>
  <span className="text-[var(--gc-text-2)] text-xs tabular-nums font-medium">{viewerCount.toLocaleString()}</span>
  </div>
  )}

  {/* LIVE badge mobile */}
  {hasRealStream && (
  <span
  className="flex md:hidden items-center gap-1 text-[var(--gc-text)] text-[10px] px-2 py-0.5 rounded-[4px] tracking-[.08em]"
  style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700, background: 'var(--gc-live)', boxShadow: '0 0 8px rgba(210,67,46,0.4)' }}
  >
  <span className="w-1 h-1 rounded-full bg-[var(--gc-text)] animate-pulse" />LIVE
  </span>
  )}

  <NotificationBell matchId={matchId} />

  {/* Highlights */}
  <button
  onClick={() => router.push(`/match/${matchId}/highlights`)}
  className="flex items-center gap-1.5 bg-[var(--gc-glass-pill)] hover:bg-[var(--gc-glass-lens)] border border-[var(--gc-glass-line)] hover:border-[var(--gc-ochre)] px-2.5 py-1 rounded-full transition-all duration-200 group"
  >
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-[var(--gc-ochre-ink)]">
  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
  </svg>
  <span className="text-[var(--gc-text-2)] text-xs font-medium hidden sm:block group-hover:text-[var(--gc-text)] transition-colors">Highlights</span>
  </button>

  {/* Admin */}
  {isAdmin && (
  <button
  onClick={() => router.push('/admin')}
  className="w-8 h-8 rounded-xl bg-[var(--gc-ochre-tint)] hover:bg-[var(--gc-ochre-tint)] border border-[var(--gc-border)] hover:border-[var(--gc-ochre)] flex items-center justify-center transition-all duration-200 group"
  title="Admin"
  >
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-[var(--gc-ochre-ink)] group-hover:text-[var(--gc-ochre)] transition-colors">
  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
  </svg>
  </button>
  )}
  </div>
  </nav>
  );
}
