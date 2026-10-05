'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Icon, Wordmark, type IconName } from './Icon';
import NotificationBell from './NotificationBell';
import { TeamAvatar } from './Photo';
import { Button } from './Ui';
import { useAuthStore } from '@/store/authStore';

type NavItem = { key: string; label: string; href: string; icon: IconName; badge?: 'live' | 'count' };

/* The same five destinations as the mobile tab bar, plus the organiser
   workspace, which only appears for admins. */
const NAV: NavItem[] = [
  { key: 'home',    label: 'Home',    href: '/',      icon: 'home' },
  { key: 'matches', label: 'Matches', href: '/matches', icon: 'trophy', badge: 'live' },
  { key: 'nearby',  label: 'Nearby',  href: '/turfs',  icon: 'pin' },
  { key: 'alerts',  label: 'Alerts',  href: '/alerts',  icon: 'bell', badge: 'count' },
  { key: 'profile', label: 'Profile', href: '/profile', icon: 'user' },
];

const ADMIN_NAV: NavItem[] = [
  { key: 'admin', label: 'Organiser', href: '/admin', icon: 'shield' },
];

export default function AppShell({
  liveCount = 0,
  unreadCount = 3,
  onSearch,
  children,
}: {
  liveCount?: number;
  unreadCount?: number;
  onSearch?: (q: string) => void;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAdmin } = useAuthStore();
  const [q, setQ] = useState('');

  useEffect(() => { onSearch?.(q); }, [q, onSearch]);

  const activeKey = useMemo(() => {
    if (pathname.startsWith('/admin')) return 'admin';
    if (pathname.startsWith('/match')) return 'matches';
    const hit = NAV.find((n) => n.href !== '/' && pathname.startsWith(n.href));
    return hit?.key ?? 'home';
  }, [pathname]);

  const nav = isAdmin() ? [...NAV, ...ADMIN_NAV] : NAV;

  return (
    <div className="min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)] lg:grid lg:grid-cols-[200px_1fr]">

      {/* â”€â”€ sidebar: 200px, solid surface, 1px border â”€â”€ */}
      <aside className="hidden lg:flex flex-col sticky top-0 h-screen border-r border-[var(--gc-border)] bg-[var(--gc-surface)] px-3 py-4">

        <a href="/" className="flex items-center px-2 pb-4 mb-3 border-b border-[var(--gc-border)]">
          <Wordmark size="md" />
        </a>

        <nav aria-label="Main" className="flex flex-col gap-0.5">
          {nav.map((item) => {
            const on = item.key === activeKey;
            return (
              <a
                key={item.key}
                href={item.href}
                aria-current={on ? 'page' : undefined}
                className={`relative flex items-center gap-3 min-h-[42px] px-2.5 rounded-[10px] text-[14px] font-semibold transition-colors ${
                  on
                    ? 'bg-[var(--gc-brand-tint)] text-[var(--gc-text)]'
                    : 'text-[var(--gc-text-2)] hover:bg-[var(--gc-raised)] hover:text-[var(--gc-text)]'
                }`}
              >
                {on && <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-[2px]" style={{ background: 'var(--gc-brand)' }} />}
                <Icon name={item.icon} size={19} />
                <span className="flex-1">{item.label}</span>
                {item.badge === 'live' && liveCount > 0 && (
                  <span className="gc-badge gc-badge--live">
                    <i className="gc-live-dot" />{liveCount}
                  </span>
                )}
                {item.badge === 'count' && unreadCount > 0 && (
                  <span className="gc-badge gc-badge--ghost">{unreadCount > 99 ? '99+' : unreadCount}</span>
                )}
              </a>
            );
          })}
        </nav>

        <div className="mt-auto pt-4 border-t border-[var(--gc-border)] px-2">
          <p className="text-[12px] leading-[1.45] text-[var(--gc-text-3)]">
            Your local cricket,<br />your own broadcast.
          </p>
        </div>
      </aside>

      {/* â”€â”€ main column â”€â”€ */}
      <div className="flex flex-col min-w-0">

        <header className="sticky top-0 z-30 h-14 flex items-center gap-3 px-4 sm:px-5 border-b border-[var(--gc-border)] bg-[var(--gc-bg)]">
          {/* wordmark on small screens, where the sidebar is gone */}
          <a href="/" className="lg:hidden mr-1"><Wordmark size="sm" /></a>

          <div className="relative hidden sm:block flex-1 max-w-[320px]">
            <span className="absolute left-3 top-0 h-full grid place-items-center text-[var(--gc-text-3)] pointer-events-none">
              <Icon name="search" size={17} />
            </span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search matches, teams, venues"
              aria-label="Search matches, teams and venues"
              className="w-full min-h-[38px] pl-9 pr-3 rounded-[10px] bg-[var(--gc-surface)] border border-[var(--gc-border)] text-[14px] text-[var(--gc-text)] placeholder:text-[var(--gc-text-3)] focus:outline-none focus:border-[var(--gc-brand)]"
            />
          </div>

          {/* small screens: wordmark, search icon, bell, avatar — no input */}
          <button
            onClick={() => router.push('/matches')}
            aria-label="Search matches"
            className="sm:hidden shrink-0 w-11 h-11 grid place-items-center rounded-[10px] text-[var(--gc-text)]"
          >
            <Icon name="search" size={20} />
          </button>

          <span className="grow" />

          <button
            onClick={() => router.push('/nearby')}
            className="hidden sm:inline-flex items-center gap-1.5 h-[34px] px-3 rounded-[999px] border border-[var(--gc-border-strong)] text-[13px] font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-colors"
          >
            <Icon name="pin" size={14} />Gulmohar Park
          </button>

          <NotificationBell />

          <button
            onClick={() => router.push('/profile')}
            aria-label="Your profile"
            className="shrink-0"
          >
            <TeamAvatar team={user?.email || 'Ravi Patil'} size="sm" ring />
          </button>
        </header>

        {children}
      </div>

      {/* â”€â”€ mobile tab bar: same five destinations, solid surface, no blur â”€â”€ */}
      <nav
        aria-label="Main"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 flex border-t border-[var(--gc-border)] bg-[var(--gc-surface)] pb-[env(safe-area-inset-bottom)]"
      >
        {NAV.map((item) => {
          const on = item.key === activeKey;
          return (
            <a
              key={item.key}
              href={item.href}
              aria-current={on ? 'page' : undefined}
              className={`relative flex-1 min-h-[58px] flex flex-col items-center justify-center gap-1 transition-colors ${
                on ? 'text-[var(--gc-brand)]' : 'text-[var(--gc-text-3)]'
              }`}
            >
              {on && <span className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2px] rounded-b-[2px]" style={{ background: 'var(--gc-brand)' }} />}
              <span className="relative">
                <Icon name={item.icon} size={21} />
                {item.badge === 'live' && liveCount > 0 && (
                  <span className="absolute -top-1 -right-2 gc-badge gc-badge--live" style={{ height: 16, fontSize: 9 }}>{liveCount}</span>
                )}
                {item.badge === 'count' && unreadCount > 0 && (
                  <span className="absolute -top-1 -right-2 gc-badge gc-badge--solid" style={{ height: 16, fontSize: 9 }}>
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </span>
              <span className="gc-label" style={{ fontSize: 10.5, letterSpacing: '.05em' }}>{item.label}</span>
            </a>
          );
        })}
      </nav>
    </div>
  );
}
