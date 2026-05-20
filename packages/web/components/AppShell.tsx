'use client';
import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, usePathname } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import NotificationBell from './NotificationBell';

const NAV_ITEMS = [
  {
    key: 'home',
    label: 'Home',
    href: '/',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <polyline points="9 22 9 12 15 12 15 22" />
      </svg>
    ),
  },
  {
    key: 'live',
    label: 'Live',
    href: '/#live-matches',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="10" />
        <polygon points="10 8 16 12 10 16 10 8" fill="currentColor" stroke="none" />
      </svg>
    ),
    badge: 'LIVE',
  },
  {
    key: 'scores',
    label: 'Scores',
    href: '/#completed-matches',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <line x1="18" y1="20" x2="18" y2="10" />
        <line x1="12" y1="20" x2="12" y2="4" />
        <line x1="6" y1="20" x2="6" y2="14" />
      </svg>
    ),
  },
  {
    key: 'highlights',
    label: 'Highlights',
    href: '/',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
      </svg>
    ),
  },
  {
    key: 'turfs',
    label: 'Nearby Turfs',
    href: '/turfs',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
        <circle cx="12" cy="10" r="3"/>
      </svg>
    ),
  },
  {
    key: 'chat',
    label: 'Chat',
    href: '/chat',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
];

interface AppShellProps {
  children: React.ReactNode;
  liveCount?: number;
  onSearch?: (query: string) => void;
}

export default function AppShell({ children, liveCount = 0, onSearch }: AppShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, logout } = useAuthStore();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const activeKey = pathname === '/' ? 'home' : NAV_ITEMS.find(n => pathname.startsWith(n.href.split('#')[0]) && n.href !== '/')?.key || 'home';

  return (
    <div className="min-h-screen bg-[#0b0c14] text-white flex overflow-hidden">

      {/* ── Mobile overlay ── */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* ══════════════════════════════════════
          SIDEBAR
      ══════════════════════════════════════ */}
      <aside className={`
        fixed top-0 left-0 h-full z-50 flex flex-col
        w-[220px] lg:w-[200px]
        bg-[#0e0f1a] border-r border-white/[0.06]
        transition-transform duration-300 ease-out
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
      `}>

        {/* Logo */}
        <div className="flex items-center gap-2 px-4 py-4 border-b border-white/[0.05]">
          <div className="relative flex-shrink-0">
            <Image src="/gullycast-logo.svg" alt="Gullycast" width={150} height={45} priority />
            {liveCount > 0 && (
              <span className="absolute -top-1 -right-1 w-3 h-3 bg-red-500 rounded-full border-2 border-[#0e0f1a] animate-pulse" />
            )}
          </div>
        </div>

        {/* Nav Items */}
        <nav className="flex-1 px-3 py-4 flex flex-col gap-1 overflow-y-auto">
          {NAV_ITEMS.map((item, i) => {
            const isActive = activeKey === item.key;
            return (
              <Link
                key={item.key}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={`
                  group relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium
                  transition-all duration-200 text-left w-full
                  opacity-0 animate-slide-left
                  ${isActive
                    ? 'bg-gradient-to-r from-green-500/20 to-emerald-500/5 text-white border border-green-500/20'
                    : 'text-zinc-500 hover:text-white hover:bg-white/[0.05]'
                  }
                `}
                style={{ animationDelay: `${i * 60}ms`, animationFillMode: 'forwards' }}
              >
                {/* Active indicator bar */}
                {isActive && (
                  <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-gradient-to-b from-green-400 to-emerald-500 rounded-r-full" />
                )}

                {/* Icon */}
                <span className={`flex-shrink-0 transition-colors ${isActive ? 'text-green-400' : 'text-zinc-600 group-hover:text-zinc-300'}`}>
                  {item.icon}
                </span>

                <span className="flex-1">{item.label}</span>

                {/* Live badge */}
                {item.badge && liveCount > 0 && (
                  <span className="flex items-center gap-1 text-[9px] font-black bg-red-500/20 text-red-400 border border-red-500/30 px-1.5 py-0.5 rounded-full">
                    <span className="w-1 h-1 bg-red-400 rounded-full animate-pulse" />
                    {liveCount}
                  </span>
                )}
              </Link>
            );
          })}

          {/* Admin link */}
          {user?.role === 'admin' && (
            <Link
              href="/admin"
              onClick={() => setSidebarOpen(false)}
              className="group flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-zinc-500 hover:text-yellow-400 hover:bg-yellow-500/[0.06] transition-all duration-200 mt-2 border border-transparent hover:border-yellow-500/20"
            >
              <span className="text-zinc-600 group-hover:text-yellow-400 transition-colors">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
              </span>
              Admin Panel
              <span className="ml-auto text-[9px] bg-yellow-500/20 text-yellow-400 border border-yellow-500/30 px-1.5 py-0.5 rounded-full font-bold">ADMIN</span>
            </Link>
          )}
        </nav>

        {/* Bottom user card */}
        <div className="px-3 py-4 border-t border-white/[0.05]">
          <div className="flex items-center gap-2.5 bg-white/[0.03] border border-green-500/[0.12] rounded-xl px-3 py-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-green-500 to-emerald-600 flex items-center justify-center text-xs font-black text-white flex-shrink-0">
              {user?.email?.[0]?.toUpperCase() || 'U'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white text-xs font-semibold truncate">{user?.email?.split('@')[0] || 'User'}</p>
              <p className="text-zinc-600 text-[10px] truncate">{user?.role || 'viewer'}</p>
            </div>
            <button
              onClick={() => { logout(); router.replace('/login'); }}
              className="text-zinc-700 hover:text-red-400 transition-colors flex-shrink-0"
              title="Logout"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </button>
          </div>
          <p className="text-center text-zinc-800 text-[10px] mt-3">© 2025 Gullycast</p>
        </div>
      </aside>

      {/* ══════════════════════════════════════
          MAIN AREA (Navbar + Content)
      ══════════════════════════════════════ */}
      <div className="flex-1 flex flex-col lg:ml-[200px] min-w-0">

        {/* ── Top Navbar ── */}
        <header className="sticky top-0 z-30 h-14 flex items-center justify-between px-4 sm:px-6 border-b border-white/[0.05] bg-[#0b0c14]/80 backdrop-blur-xl flex-shrink-0">

          {/* Left — hamburger (mobile) + title */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden w-8 h-8 flex items-center justify-center rounded-lg bg-white/[0.05] text-zinc-400 hover:text-white transition-colors"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>

            {/* Logo — only on mobile (sidebar hidden) */}
            <div className="lg:hidden">
              <Image src="/gullycast-logo.svg" alt="Gullycast" width={110} height={33} priority />
            </div>

            {/* Live ticker badge */}
            {liveCount > 0 && (
              <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/20 rounded-full px-3 py-1">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
                </span>
                <span className="text-red-400 text-xs font-bold tracking-wide">{liveCount} LIVE NOW</span>
              </div>
            )}
          </div>

          {/* Right — search + notifications + user */}
          <div className="flex items-center gap-2">

            {/* Search bar */}
            <div className="hidden sm:flex items-center gap-2 bg-white/[0.04] border border-white/[0.07] rounded-xl px-3 py-1.5 w-44 group focus-within:border-green-500/30 transition-colors">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#52525b" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.35-4.35" />
              </svg>
              <input
                placeholder="Search matches..."
                className="bg-transparent text-xs text-white placeholder-zinc-600 outline-none w-full"
                value={searchQuery}
                onChange={e => {
                  setSearchQuery(e.target.value);
                  onSearch?.(e.target.value);
                }}
              />
              {searchQuery && (
                <button
                  onClick={() => { setSearchQuery(''); onSearch?.(''); }}
                  className="text-zinc-600 hover:text-zinc-300 transition-colors flex-shrink-0"
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>

            {/* Notification bell */}
            <NotificationBell />

            {/* User avatar */}
            <div className="flex items-center gap-2 bg-white/[0.04] border border-white/[0.06] rounded-xl px-2 py-1.5">
              <div className="w-6 h-6 rounded-md bg-gradient-to-br from-green-500 to-emerald-600 flex items-center justify-center text-[10px] font-black text-white">
                {user?.email?.[0]?.toUpperCase() || 'U'}
              </div>
              <span className="text-zinc-400 text-xs hidden sm:block max-w-[80px] truncate">
                {user?.email?.split('@')[0] || 'User'}
              </span>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#52525b" strokeWidth="2">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </div>
          </div>
        </header>

        {/* ── Page Content ── */}
        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
