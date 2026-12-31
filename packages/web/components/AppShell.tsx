'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Wordmark, type IconName } from './Icon';
import { TeamAvatar } from './Photo';
import TrialBanner from './TrialBanner';
import { CornerFrost, SnowCap } from './WinterFrost';
import { SantaDockRider } from './SantaFestive';
import { useAuthStore } from '@/store/authStore';
import { useIsDeveloper } from '@/hooks/useIsDeveloper';
import { apiFetch } from '@/lib/api';

type NavItem = { key: string; label: string; href: string; icon: IconName; badge?: 'live' | 'count' };

/* One row of the spotlight dropdown under the search field */
type SearchHit = {
  kind: 'match' | 'turf';
  id: string;
  title: string;
  sub: string;
  live?: boolean;
};

/* The same five destinations as the mobile tab bar, plus the organiser
   workspace, which only appears for admins. */
const NAV: NavItem[] = [
  { key: 'home',    label: 'Home',    href: '/home',    icon: 'home' },
  { key: 'matches', label: 'Matches', href: '/matches', icon: 'trophy', badge: 'live' },
  { key: 'reels',   label: 'Reels',   href: '/reels',   icon: 'play' },
  { key: 'turfs',   label: 'Turfs',   href: '/turfs',   icon: 'pin' },
  { key: 'profile', label: 'Profile', href: '/profile', icon: 'user' },
];

const ADMIN_NAV: NavItem[] = [
  { key: 'admin', label: 'Admin', href: '/admin', icon: 'shield' },
];

const DEV_NAV: NavItem[] = [
  { key: 'dev', label: 'Dev', href: '/dev', icon: 'sliders' },
];

/* A tiny local index for the spotlight search: teams, venue, turf names.
   Kept here so the dropdown works on every page, not just /home. */
const pairOf = (m: Record<string, unknown>): [string, string] => {
  const home = m.team_home as string | undefined;
  const away = m.team_away as string | undefined;
  if (home && away) return [home, away];
  const parts = String(m.title || '').split(/\s+vs\.?\s+/i);
  return [parts[0] || 'Team A', parts[1] || 'Team B'];
};

export default function AppShell({
  liveCount = 0,
  unreadCount = 0,
  onSearch,
  className = '',
  children,
}: {
  liveCount?: number;
  unreadCount?: number;
  onSearch?: (q: string) => void;
  /* optional scope class on the shell root — lets a route theme the whole
     shell (bar, tab bar and content) without touching the other routes */
  className?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isAdmin } = useAuthStore();
  const isDev = useIsDeveloper();
  const [q, setQ] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const indexRef = useRef<{ matches: Record<string, unknown>[]; turfs: Record<string, unknown>[] } | null>(null);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [dropOpen, setDropOpen] = useState(false);
  const [cursor, setCursor] = useState(-1);
  /* the admin link depends on localStorage, so it can only join the nav
     after mount — otherwise server and client disagree on hydration */
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  /* ⌘K / Ctrl+K jumps straight into the search field, spotlight-style */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* load the search index once per session, then filter locally — no network
     on keystrokes, so the dropdown feels instant */
  useEffect(() => {
    const query = q.trim().toLowerCase();
    if (query.length < 2) { setHits([]); setDropOpen(false); setCursor(-1); return; }
    const t = setTimeout(async () => {
      try {
        if (!indexRef.current) {
          const safe = (j: unknown, key: string) =>
            Array.isArray(j) ? j : (j as Record<string, unknown>)?.[key] || [];
          const [m, tf] = await Promise.all([
            apiFetch('/api/matches').catch(() => null),
            apiFetch('/api/turfs').catch(() => null),
          ]);
          indexRef.current = {
            matches: safe(m, 'matches') as Record<string, unknown>[],
            turfs: safe(tf, 'turfs') as Record<string, unknown>[],
          };
        }
        const { matches, turfs } = indexRef.current;
        const found: SearchHit[] = [];
        for (const m of matches) {
          const [home, away] = pairOf(m);
          const hay = `${String(m.title || '')} ${home} ${away} ${String(m.venue || '')}`.toLowerCase();
          if (hay.includes(query)) {
            found.push({
              kind: 'match', id: String(m.id),
              title: `${home} vs ${away}`,
              sub: String(m.venue || 'Gully match'),
              live: m.status === 'live',
            });
          }
          if (found.length >= 5) break;
        }
        for (const tf of turfs) {
          const hay = `${String(tf.name || '')} ${String(tf.address || '')}`.toLowerCase();
          if (hay.includes(query)) {
            found.push({ kind: 'turf', id: String(tf.id), title: String(tf.name), sub: String(tf.address || 'Turf') });
          }
          if (found.length >= 8) break;
        }
        setHits(found);
        setCursor(found.length ? 0 : -1);
        setDropOpen(true);
      } catch { setHits([]); setDropOpen(true); }
    }, 140);
    return () => clearTimeout(t);
  }, [q]);

  /* click anywhere outside closes the dropdown */
  useEffect(() => {
    if (!dropOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!searchBoxRef.current?.contains(e.target as Node)) setDropOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [dropOpen]);

  const go = (h: SearchHit) => {
    setDropOpen(false);
    setQ('');
    searchRef.current?.blur();
    router.push(
      h.kind === 'match'
        ? (h.live ? `/match/${h.id}/watch` : `/match/${h.id}`)
        : '/turfs'
    );
  };

  useEffect(() => { onSearch?.(q); }, [q, onSearch]);

  const activeKey = useMemo(() => {
    if (pathname.startsWith('/dev')) return 'dev';
    if (pathname.startsWith('/admin')) return 'admin';
    if (pathname.startsWith('/match')) return 'matches';
    const hit = NAV.find((n) => n.href !== '/home' && pathname.startsWith(n.href));
    return hit?.key ?? 'home';
  }, [pathname]);

  const adminVisible = mounted && isAdmin();
  const devVisible = mounted && isDev;
  const nav = [
    ...NAV,
    ...(adminVisible ? ADMIN_NAV : []),
    ...(devVisible ? DEV_NAV : []),
  ];
  /* the desktop bar keeps the four destinations; the avatar stands in for
     Profile so nothing in the bar says the same thing twice */
  const desktopNav = nav.filter((n) => n.key !== 'profile');

  /* Mobile dock keeps the exact 5 primary destinations:
     Home · Matches · Reels · Turfs · Profile.
     Admin gets its own frosted-ice button on /home & /profile so the dock never crowds. */

  /* ── scroll: after a few pixels the notch detaches from the top edge and
     tucks itself into a slim floating capsule, apple-style ── */
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 6);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  /* Pause ambient infinite animations (snow, drips, santa, live pulse) when backgrounded to save battery */
  useEffect(() => {
    const syncVisibility = () => {
      document.documentElement.dataset.tabHidden = document.hidden ? '1' : '';
    };
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility);
      delete document.documentElement.dataset.tabHidden;
    };
  }, []);

  /* ── desktop sliding pill only (mobile dock uses instant CSS indicator) ── */
  const deskSliderRef = useRef<HTMLSpanElement>(null);
  const linkNodes = useRef(new Map<string, HTMLAnchorElement>());
  const [sliderReady, setSliderReady] = useState(false);
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  useEffect(() => { setPendingKey(null); }, [pathname]);

  const place = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) return;
    const slider = deskSliderRef.current;
    if (!slider) return;
    const keys = desktopNav.map((n) => n.key);
    const i = keys.indexOf(activeKey);
    const link = i >= 0 ? linkNodes.current.get(`desk:${keys[i]}`) : null;
    if (!link) { slider.style.opacity = '0'; return; }
    slider.style.opacity = '';
    slider.style.width = `${link.offsetWidth}px`;
    slider.style.transform = `translateX(${link.offsetLeft}px)`;
  }, [activeKey, desktopNav]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => { place(); setSliderReady(true); });
    return () => cancelAnimationFrame(raf);
  }, [place, mounted]);

  /* label widths move with the faces once webfonts settle, and on resizes */
  useEffect(() => {
    const onFonts = () => place();
    document.fonts?.ready.then(onFonts);
    window.addEventListener('resize', onFonts);
    return () => window.removeEventListener('resize', onFonts);
  }, [place]);

  const setLinkRef = (group: string, key: string) => (el: HTMLAnchorElement | null) => {
    if (el) linkNodes.current.set(`${group}:${key}`, el);
    else linkNodes.current.delete(`${group}:${key}`);
  };

  return (
    <>
      <div className={`min-h-[100dvh] bg-[var(--gc-bg)] text-[var(--gc-text)] ${className}`}>
      {/* ── desktop: notch capsule hugging the top edge — on scroll it tucks
         into a floating pill ── */}
      <header className={`gc-notch ${scrolled ? 'is-compact' : ''}`} data-ready={sliderReady ? '1' : '0'} data-tour="top-nav">
        <SnowCap variant="navbar" sparkles />
        <Link href="/home" aria-label="GullyCast home" className="shrink-0 pl-2"><Wordmark size="sm" /></Link>

        <nav aria-label="Main" className="gc-linkrow">
          <span className="gc-islider" ref={deskSliderRef} aria-hidden="true" />
          {desktopNav.map((item) => {
            const on = item.key === activeKey;
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={on ? 'page' : undefined}
                className="gc-notch__link"
                ref={setLinkRef('desk', item.key)}
              >
                {item.label}
                {item.badge === 'live' && liveCount > 0 && (
                  <span aria-hidden="true" className="absolute -top-0.5 right-1 w-2 h-2 rounded-full" style={{ background: 'var(--gc-live)' }} />
                )}
                {item.badge === 'count' && unreadCount > 0 && (
                  <span
                    className="absolute -top-1.5 -right-1 min-w-[16px] h-4 px-1 grid place-items-center rounded-full text-[9.5px] font-bold text-[#f2f6ff]"
                    style={{ background: 'var(--gc-live)' }}
                  >
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {liveCount > 0 && (
          <Link href="/matches" className="gc-notch__live">
            <i className="gc-live-dot" aria-hidden="true" />
            <b>{liveCount}</b>
            {' '}live<span className="sr-only"> matches right now</span>
          </Link>
        )}

        {/* search stays in the capsule; ⌘K / Ctrl+K lands here */}
        <div ref={searchBoxRef} data-tour="search" className="relative flex items-center min-w-0">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--gc-text-3)] pointer-events-none">
            <Icon name="search" size={16} />
          </span>
          <input
            ref={searchRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (!dropOpen || hits.length === 0) return;
              if (e.key === 'ArrowDown') { e.preventDefault(); setCursor((c) => (c + 1) % hits.length); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor((c) => (c - 1 + hits.length) % hits.length); }
              else if (e.key === 'Enter' && cursor >= 0) { e.preventDefault(); go(hits[cursor]); }
              else if (e.key === 'Escape') { setDropOpen(false); searchRef.current?.blur(); }
            }}
            onFocus={() => { if (q.trim().length >= 2) setDropOpen(true); }}
            placeholder="Search matches"
            aria-label="Search matches, teams and venues"
            className="peer w-[150px] xl:w-[200px] h-[34px] pl-9 pr-9 rounded-full bg-[var(--gc-glass-field)] border border-[var(--gc-glass-line)] text-[13px] text-[var(--gc-text)] placeholder:text-[var(--gc-text-3)] focus:outline-none focus:border-[var(--gc-border-strong)] focus:bg-[var(--gc-glass-pill)] focus:w-[210px] xl:focus:w-[280px] transition-all duration-200"
          />
          <kbd className="absolute right-2.5 pointer-events-none peer-focus:opacity-0 transition-opacity h-[19px] px-1.5 grid place-items-center rounded-[6px] border border-[var(--gc-glass-line)] bg-[var(--gc-glass-pill)] text-[10px] font-semibold tracking-wide text-[var(--gc-text-3)]">
            Ctrl K
          </kbd>

          {/* spotlight dropdown: live results under the field */}
          {dropOpen && (
            <div className="gc-glass absolute left-0 right-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-[16px] border border-[var(--gc-glass-line)] shadow-[0_18px_50px_rgba(0,0,0,0.35)] opacity-0 animate-fade-in">
              {hits.length > 0 ? (
                <div className="max-h-[320px] overflow-y-auto p-1.5">
                  {hits.map((h, i) => (
                    <button
                      key={`${h.kind}-${h.id}`}
                      onMouseDown={() => go(h)}
                      onMouseEnter={() => setCursor(i)}
                      className={`w-full flex items-center gap-2.5 px-3 min-h-[44px] rounded-[10px] text-left transition-colors ${i === cursor ? 'bg-[var(--gc-glass-pill)]' : ''}`}
                    >
                      <span className={`grid place-items-center w-7 h-7 rounded-[8px] shrink-0 ${h.kind === 'match' ? 'bg-[var(--gc-brand-tint)] text-[var(--gc-live-ink)]' : 'bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)]'}`}>
                        <Icon name={h.kind === 'match' ? 'trophy' : 'pin'} size={14} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-semibold text-[var(--gc-text)] gc-truncate">{h.title}</span>
                        <span className="block text-[11px] text-[var(--gc-text-3)] gc-truncate">{h.sub}</span>
                      </span>
                      {h.live && (
                        <span className="gc-badge gc-badge--live shrink-0"><i className="gc-live-dot" />Live</span>
                      )}
                      <Icon name="chevR" size={13} className="text-[var(--gc-text-3)] shrink-0" />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="px-4 py-3.5 text-[12.5px] text-[var(--gc-text-3)]">
                  No matches for &ldquo;{q.trim()}&rdquo;
                </div>
              )}
            </div>
          )}
        </div>

        <Link
          href="/alerts"
          aria-label={unreadCount > 0 ? `Alerts (${unreadCount} unread)` : 'Alerts'}
          title="Alerts"
          className="relative shrink-0 grid place-items-center w-[34px] h-[34px] rounded-full border border-[var(--gc-glass-line)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:bg-[var(--gc-glass-pill)] transition-colors"
        >
          <Icon name="bell" size={16} />
          {unreadCount > 0 && (
            <span
              className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 grid place-items-center rounded-full text-[9.5px] font-bold text-[#f2f6ff]"
              style={{ background: 'var(--gc-live)' }}
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </Link>

        <Link
          href={user?.email ? '/profile' : '/login'}
          aria-label={user?.email ? 'Your profile' : 'Sign in'}
          data-tour="profile"
          className="shrink-0 transition-transform active:scale-95 mr-0.5"
        >
          <span aria-hidden="true" className="inline-flex">
            {user?.email ? (
              <TeamAvatar team={user.email} size="sm" ring />
            ) : (
              <span className="grid place-items-center w-[34px] h-[34px] rounded-full border border-[var(--gc-glass-line)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:bg-[var(--gc-glass-pill)] transition-colors">
                <Icon name="user" size={16} />
              </span>
            )}
          </span>
        </Link>
      </header>

      {/* the notch floats free of the flow, so desktop content starts below it */}
      <div aria-hidden="true" className="hidden lg:block h-[64px]" />

      <TrialBanner />

        {/* room for the solid speed dock on phones; clip horizontal overflow here instead of html/body */}
        <div className="min-w-0 overflow-x-clip pt-5 pb-[calc(74px+env(safe-area-inset-bottom))] lg:pt-0 lg:pb-0">
          {children}
        </div>
      </div>

      {/* ── mobile: realistic melting frosted-ice bottom dock (kept outside page wrapper for rock-solid fixed pinning) ── */}
      <nav aria-label="Main" className="gc-dock" data-tour="dock">
        <span aria-hidden="true" className="gc-dock__ice">
          <span className="gc-dock__sheen" />
          <span className="gc-dock__frost-glow" />
          <span className="gc-dock__refract" />
          {/* Lightweight static internal ice fracture hairlines (zero filters) */}
          <svg
            viewBox="0 0 360 66"
            preserveAspectRatio="none"
            className="gc-dock__cracks"
            fill="none"
          >
            <path d="M22,12 L40,26 L34,42 L52,56" stroke="rgba(232,248,255,0.42)" strokeWidth="0.85" />
            <path d="M40,26 L62,22" stroke="rgba(210,240,255,0.28)" strokeWidth="0.65" />
            <path d="M142,8 L134,24 L148,34" stroke="rgba(232,248,255,0.34)" strokeWidth="0.7" />
            <path d="M244,58 L256,42 L250,24 L268,14" stroke="rgba(232,248,255,0.32)" strokeWidth="0.7" />
            <path d="M328,10 L314,28 L322,48 L308,60" stroke="rgba(232,248,255,0.44)" strokeWidth="0.85" />
            <path d="M314,28 L294,25" stroke="rgba(210,240,255,0.26)" strokeWidth="0.6" />
          </svg>
          <CornerFrost corner="bl" size={38} tone="light" className="gc-dock__corner" />
          <CornerFrost corner="br" size={38} tone="light" className="gc-dock__corner" />
          <i className="gc-ice-bead gc-dock-bead--1" />
          <i className="gc-ice-bead gc-dock-bead--2" />
          <i className="gc-ice-bead gc-dock-bead--3" />
          <i className="gc-ice-bead gc-dock-bead--4" />
          <i className="gc-ice-bead gc-dock-bead--5" />
          <i className="gc-ice-bead gc-dock-bead--6" />
          <i className="gc-ice-bead gc-dock-bead--7" />
          <span className="gc-dock__melt-rim" />
        </span>
        {/* Delicate translucent hanging bottom melt droplets along the capsule underside */}
        <span aria-hidden="true" className="gc-dock__bottom-melt">
          <i className="gc-dock__drip-nub" style={{ left: '16%', width: '10px', height: '5px' }} />
          <i className="gc-dock__drip-nub" style={{ left: '38%', width: '7px', height: '4px' }} />
          <i className="gc-dock__drip-nub" style={{ left: '66%', width: '12px', height: '6px' }} />
          <i className="gc-dock__drip-nub" style={{ left: '84%', width: '8px', height: '4px' }} />
        </span>
        <SnowCap variant="dock" icicles drips />
        <SantaDockRider />

        <div className="gc-linkrow">
          {NAV.map((item) => {
            const on = item.key === activeKey;
            const pending = pendingKey === item.key;
            return (
              <Link
                key={item.key}
                href={item.href}
                prefetch={true}
                onPointerDown={() => setPendingKey(item.key)}
                aria-current={on ? 'page' : undefined}
                data-pending={pending ? '1' : undefined}
                className="gc-dock__link"
              >
                <span className="relative">
                  <Icon name={item.icon} size={22} strokeWidth={2} />
                  {item.badge === 'live' && liveCount > 0 && <i className="gc-dock__dot" aria-hidden="true" />}
                  {item.key === 'profile' && unreadCount > 0 && <i className="gc-dock__dot" aria-hidden="true" />}
                </span>
                <span className="whitespace-nowrap truncate max-w-full">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
