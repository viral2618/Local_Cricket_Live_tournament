'use client';

import { useEffect, useRef, useState, useCallback, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { SnowCap } from './WinterFrost';

export type AdminTabKey = 'matches' | 'streams' | 'score' | 'advertise' | 'setup';

export function useAdminGuard() {
  const { user, token, isAuthenticated, _hasHydrated } = useAuthStore();
  const router = useRouter();
  const authed = _hasHydrated && isAuthenticated();
  const isAdmin = authed && user?.role === 'admin';

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) {
      router.replace('/login');
      return;
    }
    if (user?.role !== 'admin') {
      router.replace('/home');
    }
  }, [_hasHydrated, user?.role, isAuthenticated, router]);

  return { user, token, _hasHydrated, isAdmin };
}

export const TABS: { key: AdminTabKey; label: string; hint: string; icon: ReactNode }[] = [
  {
    key: 'matches',
    label: 'Matches',
    hint: 'Create & manage matches',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </svg>
    ),
  },
  {
    key: 'streams',
    label: 'Streams',
    hint: 'YouTube / HLS camera URLs',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M15 10l4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14" />
        <rect x="3" y="6" width="12" height="12" rx="2" />
      </svg>
    ),
  },
  {
    key: 'score',
    label: 'Score',
    hint: 'Ball-by-ball scorer console',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M3 3v18h18" />
        <path d="M7 16l4-4 4 4 5-6" />
      </svg>
    ),
  },
  {
    key: 'advertise',
    label: 'Ads',
    hint: 'Sponsors & ad breaks',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <rect x="2" y="7" width="20" height="14" rx="2" />
        <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
      </svg>
    ),
  },
  {
    key: 'setup',
    label: 'Setup',
    hint: 'Go-live guide',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .3 1.7 1.7 0 0 0-.82 1.46V21a2 2 0 0 1-4 0v-.09a1.7 1.7 0 0 0-.67-1.31 1.7 1.7 0 0 0-1-.3 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-.3-1 1.7 1.7 0 0 0-1.46-.82H2.75a2 2 0 0 1 0-4h.09a1.7 1.7 0 0 0 1.31-.67 1.7 1.7 0 0 0 .3-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-.3 1.7 1.7 0 0 0 .82-1.46V2.75a2 2 0 0 1 4 0v.09a1.7 1.7 0 0 0 .67 1.31 1.7 1.7 0 0 0 1 .3 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.14.31.22.65.22 1s-.08.69-.22 1z" />
      </svg>
    ),
  },
];

export const PAGE_LINKS: { href: string; label: string; group: 'matchday' | 'desk' }[] = [
  { href: '/admin/auction', label: 'Live Auction', group: 'matchday' },
  { href: '/admin/live', label: 'Live Studio', group: 'matchday' },
  { href: '/admin/teams', label: 'Teams & Players', group: 'matchday' },
  { href: '/admin/tournaments', label: 'Tournaments', group: 'matchday' },
  { href: '/admin/scorers', label: 'Scorers & Roles', group: 'matchday' },
  { href: '/admin/highlights', label: 'Highlights Library', group: 'matchday' },
  { href: '/admin/turfs', label: 'Turfs & Bookings', group: 'matchday' },
  { href: '/admin/notifications', label: 'Push Notifications', group: 'desk' },
  { href: '/admin/reports', label: 'Reports & Numbers', group: 'desk' },
  { href: '/admin/moderation', label: 'Moderation', group: 'desk' },
  { href: '/admin/settings', label: 'Settings & Audit Log', group: 'desk' },
];

export const inputCls =
  'w-full min-h-[42px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--gc-text)] placeholder-[var(--gc-text-3)] outline-none focus:border-[var(--gc-ochre)]/70 focus-visible:ring-2 focus-visible:ring-[var(--gc-ochre)]/20 transition-colors min-w-0';
export const selectCls =
  'w-full min-h-[42px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]/70 focus-visible:ring-2 focus-visible:ring-[var(--gc-ochre)]/20 transition-colors min-w-0';
export const btnPrimary =
  'inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-semibold text-sm whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-ochre)]/50';
export const btnGhost =
  'inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text)] text-sm font-medium whitespace-nowrap shrink-0 transition-colors hover:bg-[var(--gc-glass-lens)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-ochre)]/40';

/**
 * Compact portal-mounted popover listing all organiser subpages + Admin guide.
 * Rendered directly into document.body so parent stacking/overflow contexts never clip it.
 */
function AdminPagesMenu({
  email,
  onHelp,
  label = 'More Tools',
}: {
  email?: string;
  onHelp?: () => void;
  label?: string;
}) {
  const pathname = usePathname();
  const { user } = useAuthStore();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; isMobile: boolean }>({
    top: 72,
    left: 12,
    width: 420,
    isMobile: false,
  });
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const displayEmail = email || user?.email || '';

  useEffect(() => {
    setMounted(true);
  }, []);

  const updatePosition = useCallback(() => {
    if (!btnRef.current || typeof window === 'undefined') return;
    const rect = btnRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isMobile = vw < 640;
    if (isMobile) {
      setPos({ top: Math.max(64, Math.min(rect.bottom + 8, vh - 260)), left: 12, width: vw - 24, isMobile: true });
      return;
    }
    const width = Math.min(420, vw - 24);
    const left = Math.max(12, Math.min(rect.right - width, vw - width - 12));
    const top = Math.max(12, Math.min(rect.bottom + 8, vh - 120));
    setPos({ top, left, width, isMobile: false });
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    function onPointerDown(e: MouseEvent) {
      const target = e.target as Node;
      if (btnRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    }
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open, updatePosition]);

  function handleHelp() {
    setOpen(false);
    if (onHelp) onHelp();
    else window.dispatchEvent(new Event('gc-admin-guide-open'));
  }

  return (
    <div className="relative shrink-0" data-tour="admin-pages-menu">
      <button
        ref={btnRef}
        type="button"
        onClick={() => {
          if (!open) updatePosition();
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex items-center justify-center gap-2 min-h-[38px] px-3.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] hover:bg-[var(--gc-raised)] text-[var(--gc-text)] text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gc-ochre)]/50"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <rect x="14" y="14" width="7" height="7" rx="1" />
        </svg>
        <span>{label}</span>
      </button>

      {mounted && open && createPortal(
        <>
          <div
            className="fixed inset-0 bg-black/45 z-[9998]"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            ref={panelRef}
            role="menu"
            style={{
              top: pos.top,
              left: pos.left,
              width: pos.width,
              maxHeight: pos.isMobile ? 'calc(100dvh - 110px)' : 'calc(100vh - 100px)',
            }}
            className="fixed overflow-y-auto rounded-2xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] shadow-2xl p-4 flex flex-col gap-4 z-[9999]"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--gc-border)] sm:hidden">
              <span className="text-[13px] font-semibold text-[var(--gc-text)]">More Admin Tools</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close pages menu"
                className="w-8 h-8 rounded-lg grid place-items-center text-[var(--gc-text-2)] hover:bg-[var(--gc-raised)]"
              >
                ×
              </button>
            </div>
            <div className="flex flex-col gap-3">
              <div>
                <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--gc-text-3)]">
                  Matchday
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-0.5">
                  {PAGE_LINKS.filter((p) => p.group === 'matchday').map((p) => {
                    const on = pathname === p.href;
                    return (
                      <Link
                        key={p.href}
                        href={p.href}
                        onClick={() => setOpen(false)}
                        className={`min-h-[38px] px-2.5 rounded-lg flex items-center text-[13px] transition-colors ${
                          on
                            ? 'bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] font-semibold'
                            : 'text-[var(--gc-text-2)] hover:bg-[var(--gc-raised)] hover:text-[var(--gc-text)]'
                        }`}
                      >
                        {p.label}
                      </Link>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--gc-border)]">
                <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--gc-text-3)]">
                  Operations
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-0.5">
                  {PAGE_LINKS.filter((p) => p.group === 'desk').map((p) => {
                    const on = pathname === p.href;
                    return (
                      <Link
                        key={p.href}
                        href={p.href}
                        onClick={() => setOpen(false)}
                        className={`min-h-[38px] px-2.5 rounded-lg flex items-center text-[13px] transition-colors ${
                          on
                            ? 'bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] font-semibold'
                            : 'text-[var(--gc-text-2)] hover:bg-[var(--gc-raised)] hover:text-[var(--gc-text)]'
                        }`}
                      >
                        {p.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--gc-border)] flex flex-col gap-2">
              <button
                type="button"
                onClick={handleHelp}
                className="w-full min-h-[40px] px-3 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-glass-field)] hover:bg-[var(--gc-raised)] text-[13px] font-medium text-[var(--gc-text)] transition-colors cursor-pointer"
              >
                Admin guide
              </button>
              {displayEmail && (
                <p className="px-1 text-[12px] text-[var(--gc-text-3)] truncate" title={displayEmail}>
                  Signed in as {displayEmail}
                </p>
              )}
            </div>
          </div>
        </>,
        document.body
      )}
    </div>
  );
}

/**
 * Clean inline workspace switcher rendered BELOW the shared AppShell navbar on /admin.
 * Keeps the main site navbar identical ("same to same") across every route.
 */
export function AdminSubNav({
  active,
  onChange,
  email,
  onHelp,
  liveCount = 0,
}: {
  active: AdminTabKey;
  onChange: (t: AdminTabKey) => void;
  email?: string;
  onHelp?: () => void;
  liveCount?: number;
}) {
  return (
    <div className="flex items-center justify-between gap-2 sm:gap-4 border-b border-[var(--gc-border)]">
      <nav
        aria-label="Admin sections"
        className="flex items-center gap-4 sm:gap-7 overflow-x-auto no-scrollbar min-w-0 flex-1"
      >
        {TABS.map((t) => {
          const on = active === t.key;
          return (
            <button
              key={t.key}
              type="button"
              data-tour={`admin-tab-${t.key}`}
              onClick={() => onChange(t.key)}
              className={`relative shrink-0 min-h-[44px] inline-flex items-center gap-1.5 text-[13.5px] whitespace-nowrap transition-colors focus-visible:outline-none ${
                on
                  ? 'text-[var(--gc-text)] font-semibold'
                  : 'text-[var(--gc-text-2)] font-medium hover:text-[var(--gc-text)]'
              }`}
            >
              <span>{t.label}</span>
              {t.key === 'matches' && liveCount > 0 && (
                <span className="text-[11px] font-semibold tabular-nums text-[var(--gc-live-ink)]">
                  {liveCount}
                </span>
              )}
              {on && (
                <span
                  className="absolute bottom-0 inset-x-0 h-[2px] bg-[var(--gc-ochre)]"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </nav>

      <div className="pb-1.5 flex items-center gap-2 shrink-0">
        <Link
          href="/admin/auction"
          className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-[var(--gc-brand)]/45 bg-[var(--gc-brand-tint)] hover:opacity-90 text-[var(--gc-brand)] text-[13px] font-semibold whitespace-nowrap shrink-0 transition-opacity"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 10l4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14" />
            <rect x="3" y="6" width="12" height="12" rx="2" />
          </svg>
          <span>Auction</span>
        </Link>
        <AdminPagesMenu email={email} onHelp={onHelp} />
      </div>
    </div>
  );
}

/**
 * Subpage header used across all 10 /admin/* pages.
 * The site-wide AppShell navbar comes from /admin/layout.tsx automatically.
 */
export function AdminSubHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[var(--gc-border)]">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[12px] text-[var(--gc-text-3)] mb-2">
          <Link href="/admin" className="hover:text-[var(--gc-text)] transition-colors">
            Organiser
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-[var(--gc-text-2)] truncate">{title}</span>
        </div>
        <h1
          className="font-anton text-[clamp(28px,4.4vw,42px)] leading-[0.98] tracking-[0.01em] text-[var(--gc-text)]"
          style={{ textWrap: 'balance' }}
        >
          {title}
        </h1>
        <p className="text-[14px] text-[var(--gc-text-2)] mt-2 max-w-2xl leading-relaxed">
          {subtitle}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {action}
        <AdminPagesMenu label="More Tools" />
        <Link href="/admin" className={btnGhost}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="m15 18-6-6 6-6" />
          </svg>
          Admin desk
        </Link>
      </div>
    </header>
  );
}

/* Compatibility aliases */
export function AdminTopBar(props: {
  active?: AdminTabKey;
  onChange?: (t: AdminTabKey) => void;
  email?: string;
  onHelp?: () => void;
  liveCount?: number;
  onHome?: () => void;
  fixed?: boolean;
}) {
  if (!props.active || !props.onChange) return null;
  return (
    <AdminSubNav
      active={props.active}
      onChange={props.onChange}
      email={props.email}
      onHelp={props.onHelp}
      liveCount={props.liveCount}
    />
  );
}

export function AdminMobileTabStrip(props: {
  active: AdminTabKey;
  onChange: (t: AdminTabKey) => void;
  liveCount?: number;
}) {
  return <AdminSubNav {...props} />;
}

export function AdminSidebar(props: {
  active: AdminTabKey;
  onChange: (t: AdminTabKey) => void;
  email: string;
  onHelp: () => void;
  liveCount: number;
  onHome: () => void;
}) {
  return <AdminSubNav {...props} />;
}

export function AdminMobileNav(props: {
  active: AdminTabKey;
  onChange: (t: AdminTabKey) => void;
  onHelp: () => void;
}) {
  return <AdminSubNav {...props} />;
}

export function AdminNavbar({ email, onHelp }: { email: string; onHelp?: () => void }) {
  return <div className="hidden" data-email={email} data-help={!!onHelp} />;
}

export function AdminTabs({
  active,
  onChange,
}: {
  active: AdminTabKey;
  onChange: (t: AdminTabKey) => void;
}) {
  return <AdminSubNav active={active} onChange={onChange} />;
}

interface AlertsProps {
  msg: string;
  err: string;
  onClearMsg: () => void;
  onClearErr: () => void;
}
export function AdminAlerts({ msg, err, onClearMsg, onClearErr }: AlertsProps) {
  if (!msg && !err) return null;
  return (
    <div className="flex flex-col gap-2">
      {msg && (
        <div className="flex items-start justify-between gap-3 px-4 py-3 rounded-xl border border-[var(--gc-green)]/25 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] text-sm">
          <span className="break-words min-w-0">{msg}</span>
          <button
            type="button"
            onClick={onClearMsg}
            aria-label="Dismiss notice"
            className="shrink-0 w-6 h-6 flex items-center justify-center opacity-70 hover:opacity-100"
          >
            ×
          </button>
        </div>
      )}
      {err && (
        <div className="flex items-start justify-between gap-3 px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">
          <span className="break-words min-w-0">{err}</span>
          <button
            type="button"
            onClick={onClearErr}
            aria-label="Dismiss error"
            className="shrink-0 w-6 h-6 flex items-center justify-center opacity-70 hover:opacity-100"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}

export function AdminCard({
  title,
  action,
  delay,
  children,
  className = '',
}: {
  title?: string;
  action?: ReactNode;
  delay?: number;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`gc-frost-card bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 sm:p-6 flex flex-col gap-4 ${className}`}
      style={delay ? { animationDelay: `${delay}ms` } : undefined}
    >
      <SnowCap variant="card" icicles={false} />
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          {title && (
            <h2 className="text-[15.5px] font-semibold text-[var(--gc-text)] tracking-[-0.01em]">
              {title}
            </h2>
          )}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function statusBadge(status: string) {
  const color: Record<string, string> = {
    live: 'text-[var(--gc-live-ink)]',
    upcoming: 'text-[var(--gc-ochre-ink)]',
    completed: 'text-[var(--gc-text-3)]',
  };
  const label = { live: 'Live', upcoming: 'Upcoming', completed: 'Completed' }[status] || status;
  return (
    <span className={`text-[11px] font-semibold uppercase tracking-[0.05em] ${color[status] || color.upcoming}`}>
      {label}
    </span>
  );
}
