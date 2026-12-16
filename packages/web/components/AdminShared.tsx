'use client';

import { useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';

type Tab = 'matches' | 'streams' | 'score' | 'setup' | 'advertise';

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

export const TABS: { key: Tab; label: string; hint: string; icon: ReactNode }[] = [
  {
    key: 'matches', label: 'Matches', hint: 'Create & manage matches',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>,
  },
  {
    key: 'streams', label: 'Streams', hint: 'YouTube / HLS camera URLs',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M15 10l4.553-2.276A1 1 0 0 1 21 8.618v6.764a1 1 0 0 1-1.447.894L15 14"/><rect x="3" y="6" width="12" height="12" rx="2"/></svg>,
  },
  {
    key: 'score', label: 'Score', hint: 'Ball-by-ball scorer console',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 3v18h18"/><path d="M7 16l4-4 4 4 5-6"/></svg>,
  },
  {
    key: 'setup', label: 'Setup', hint: 'Go-live guide',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .3 1.7 1.7 0 0 0-.82 1.46V21a2 2 0 0 1-4 0v-.09a1.7 1.7 0 0 0-.67-1.31 1.7 1.7 0 0 0-1-.3 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-.3-1 1.7 1.7 0 0 0-1.46-.82H2.75a2 2 0 0 1 0-4h.09a1.7 1.7 0 0 0 1.31-.67 1.7 1.7 0 0 0 .3-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-.3 1.7 1.7 0 0 0 .82-1.46V2.75a2 2 0 0 1 4 0v.09a1.7 1.7 0 0 0 .67 1.31 1.7 1.7 0 0 0 1 .3 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.14.31.22.65.22 1s-.08.69-.22 1z"/></svg>,
  },
  {
    key: 'advertise', label: 'Ads', hint: 'Sponsors & ad breaks',
    icon: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>,
  },
];

export const PAGE_LINKS: { href: string; label: string }[] = [
  { href: '/admin/teams', label: 'Teams & Players' },
  { href: '/admin/scorers', label: 'Scorers & Roles' },
  { href: '/admin/tournaments', label: 'Tournaments' },
  { href: '/admin/notifications', label: 'Push Notifications' },
  { href: '/admin/notify', label: 'Test Alert' },
  { href: '/admin/turfs', label: 'Turfs & Bookings' },
  { href: '/admin/highlights', label: 'Highlights Library' },
  { href: '/admin/reports', label: 'Reports & Numbers' },
  { href: '/admin/moderation', label: 'Moderation' },
  { href: '/admin/settings', label: 'Settings & Audit Log' },
];

export const inputCls = "w-full bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--gc-text)] placeholder-[var(--gc-text-3)] outline-none focus:border-[var(--gc-ochre)]/60 focus:ring-2 focus:ring-[var(--gc-ochre)]/15 transition-all min-w-0";
export const selectCls = "w-full bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]/60 transition-all min-w-0";
export const btnPrimary = "flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-semibold text-sm transition-all hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed";
export const btnGhost = "flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text)] text-sm transition-all hover:bg-[var(--gc-glass-lens)] hover:text-[var(--gc-text-2)]";

interface SidebarProps { active: Tab; onChange: (t: Tab) => void; email: string; onHelp: () => void; liveCount: number; onHome: () => void; }
export function AdminSidebar({ active, onChange, email, onHelp, liveCount, onHome }: SidebarProps) {
  return (
    <aside className="hidden lg:flex lg:flex-col lg:w-[252px] shrink-0 sticky top-0 h-screen border-r border-[var(--gc-border)] bg-[color-mix(in_oklab,var(--gc-bg)_92%,var(--gc-surface))]">
      <div className="px-5 py-5 border-b border-[var(--gc-border)]">
        <button onClick={onHome} className="flex items-center gap-3 text-left group">
          <span className="w-9 h-9 rounded-xl bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/25 grid place-items-center text-[var(--gc-ochre-ink)] font-black">G</span>
          <div>
            <div className="flex items-center gap-2"><span className="font-anton text-[20px] leading-none tracking-[0.01em] text-[var(--gc-text)]">gullycast</span><span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--gc-ochre)] text-[var(--gc-bg)]">admin</span></div>
            <p className="text-[11px] text-[var(--gc-text-3)] mt-0.5">Organiser desk</p>
          </div>
        </button>
      </div>
      <nav className="p-3 flex-1 overflow-y-auto flex flex-col gap-1" aria-label="Admin sections">
        {TABS.map(t => {
          const on = active === t.key;
          return (
            <button key={t.key} onClick={() => onChange(t.key)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all border ${on ? 'bg-[var(--gc-raised)] border-[var(--gc-border-strong)] text-[var(--gc-text)]' : 'border-transparent text-[var(--gc-text-2)] hover:bg-[var(--gc-glass-field)] hover:text-[var(--gc-text)]'}`}>
              <span className={`${on ? 'text-[var(--gc-ochre-ink)]' : 'text-[var(--gc-text-3)]'}`}>{t.icon}</span>
              <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold leading-tight">{t.label}</span><span className="block text-[11px] text-[var(--gc-text-3)]">{t.hint}</span></span>
              {t.key === 'matches' && liveCount > 0 && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] border border-[var(--gc-live)]/20">{liveCount} live</span>}
              {on && <span className="w-1.5 h-1.5 rounded-full bg-[var(--gc-ochre)]" aria-hidden="true" />}
            </button>
          );
        })}
        <div className="mt-3 mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--gc-text-3)]">Organiser pages</div>
        {PAGE_LINKS.map(p => (
          <Link key={p.href} href={p.href}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left transition-all border border-transparent text-[var(--gc-text-2)] hover:bg-[var(--gc-glass-field)] hover:text-[var(--gc-text)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--gc-ochre)]/60 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 text-[13px] font-medium leading-tight truncate">{p.label}</span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-[var(--gc-text-3)] shrink-0"><path d="m9 18 6-6-6-6"/></svg>
          </Link>
        ))}
      </nav>
      <div className="mt-auto p-4 border-t border-[var(--gc-border)] flex flex-col gap-3">
        <button onClick={onHelp} className="w-full text-left px-3 py-2.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] hover:bg-[var(--gc-glass-lens)] transition-colors">
          <div className="text-[13px] font-semibold text-[var(--gc-text)]">Admin guide</div>
          <div className="text-[11px] text-[var(--gc-text-3)]">Broadcast flow, tips</div>
        </button>
        <div className="px-1">
          <div className="text-[12px] text-[var(--gc-text-3)]">Signed in as</div>
          <div className="text-[13px] font-medium text-[var(--gc-text)] truncate" title={email}>{email}</div>
        </div>
      </div>
    </aside>
  );
}

export function AdminMobileNav({ active, onChange, onHelp }: { active: Tab; onChange: (t: Tab) => void; onHelp: () => void }) {
  return (
    <div className="lg:hidden sticky top-0 z-30 bg-[var(--gc-surface)] border-b border-[var(--gc-border)]">
      <div className="px-4 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2"><span className="font-anton text-[22px] leading-none text-[var(--gc-text)]">gullycast</span><span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--gc-ochre)] text-[var(--gc-bg)]">admin</span></div>
        <button onClick={onHelp} aria-label="Admin guide" className="min-w-[44px] min-h-[44px] rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] font-bold">?</button>
      </div>
      <div className="px-3 pb-2.5 flex gap-1.5 overflow-x-auto no-scrollbar">
        {TABS.map(t => {
          const on = active === t.key;
          return <button key={t.key} onClick={() => onChange(t.key)} className={`shrink-0 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${on ? 'bg-[var(--gc-ochre)] text-[var(--gc-bg)] border-transparent' : 'bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] border-[var(--gc-border)]'}`}>{t.label}</button>;
        })}
      </div>
      <div className="px-3 pb-2.5 -mt-0.5 flex gap-1.5 overflow-x-auto no-scrollbar">
        {PAGE_LINKS.map(p => (
          <Link key={p.href} href={p.href} className="shrink-0 min-h-[36px] inline-flex items-center px-3 py-1.5 rounded-xl text-[11px] font-medium border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-colors">{p.label}</Link>
        ))}
      </div>
    </div>
  );
}

export function AdminSubHeader({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="flex flex-col gap-3">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[var(--gc-border)]">
        <div className="min-w-0">
          <h1 className="font-anton text-[clamp(30px,4.8vw,46px)] leading-[0.95] tracking-[0.01em] text-[var(--gc-text)]">{title}</h1>
          <p className="text-[14px] text-[var(--gc-text-2)] mt-2 max-w-2xl">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {action}
          <Link
            href="/admin"
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-semibold text-sm transition-opacity hover:opacity-90"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6"/></svg>
            Back to admin
          </Link>
        </div>
      </header>
      <nav aria-label="Organiser pages" className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {PAGE_LINKS.map(p => {
          const active = pathname === p.href;
          return (
            <Link
              key={p.href}
              href={p.href}
              className={`shrink-0 min-h-[36px] inline-flex items-center px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                active
                  ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)]/40 text-[var(--gc-ochre-ink)] font-semibold'
                  : 'bg-[var(--gc-surface)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
              }`}
            >
              {p.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function AdminNavbar({ email, onHelp }: { email: string; onHelp?: () => void }) {
  return <div className="hidden" data-email={email} data-help={!!onHelp} />;
}
export function AdminTabs({ active, onChange }: { active: Tab; onChange: (t: Tab) => void }) {
  return <AdminMobileNav active={active} onChange={onChange} onHelp={() => {}} />;
}

interface AlertsProps { msg: string; err: string; onClearMsg: () => void; onClearErr: () => void; }
export function AdminAlerts({ msg, err, onClearMsg, onClearErr }: AlertsProps) {
  if (!msg && !err) return null;
  return (
    <div className="flex flex-col gap-2">
      {msg && <div className="flex items-start justify-between gap-3 px-4 py-3 rounded-xl border border-[var(--gc-green)]/25 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] text-sm"><span className="break-all min-w-0">{msg}</span><button onClick={onClearMsg} className="shrink-0 opacity-70 hover:opacity-100">×</button></div>}
      {err && <div className="flex items-start justify-between gap-3 px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm"><span className="break-all min-w-0">{err}</span><button onClick={onClearErr} className="shrink-0 opacity-70 hover:opacity-100">×</button></div>}
    </div>
  );
}

export function AdminCard({ title, action, delay, children, className = '' }: { title?: string; action?: ReactNode; delay?: number; children: ReactNode; className?: string }) {
  return (
    <section className={`bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 sm:p-5 flex flex-col gap-4 ${className}`} style={delay ? { animationDelay: `${delay}ms` } : undefined}>
      {(title || action) && <div className="flex items-center justify-between gap-3 flex-wrap"><div>{title && <h2 className="text-[15px] font-semibold text-[var(--gc-text)] tracking-[-0.01em]">{title}</h2>}</div>{action}</div>}
      {children}
    </section>
  );
}

export function statusBadge(status: string) {
  const style: Record<string, string> = {
    live: 'border-[var(--gc-live)]/30 text-[var(--gc-live-ink)] bg-[var(--gc-live-tint)]',
    upcoming: 'border-[var(--gc-ochre)]/30 text-[var(--gc-ochre-ink)] bg-[var(--gc-ochre-tint)]',
    completed: 'border-[var(--gc-border)] text-[var(--gc-text-2)] bg-[var(--gc-glass-field)]',
  };
  const label = { live: 'Live', upcoming: 'Upcoming', completed: 'Completed' }[status] || status;
  return <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${style[status] || style.upcoming}`}>{label}</span>;
}
