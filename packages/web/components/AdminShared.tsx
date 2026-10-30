'use client';
import { useRouter } from 'next/navigation';
import Image from 'next/image';

type Tab = 'matches' | 'streams' | 'score' | 'setup' | 'advertise';

const TABS: { key: Tab; label: string; icon: React.ReactNode }[] = [
  {
  key: 'matches', label: 'Matches',
  icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path d="M8 12l2 2 4-4"/></svg>,
  },
  {
  key: 'streams', label: 'Streams',
  icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><circle cx="12" cy="20" r="1"/></svg>,
  },
  {
  key: 'score', label: 'Score',
  icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>,
  },
  {
  key: 'setup', label: 'Setup',
  icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 4.93a10 10 0 0 0 0 14.14"/></svg>,
  },
  {
  key: 'advertise', label: 'Ads',
  icon: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-4 0v2"/></svg>,
  },
];

interface NavProps { email: string; onHelp?: () => void; }
export function AdminNavbar({ email, onHelp }: NavProps) {
  const router = useRouter();
  return (
  <nav className="gc-glass sticky top-0 z-30 flex items-center justify-between px-4 sm:px-6 h-14 border-b border-[var(--gc-glass-line)] flex-shrink-0">
  <div className="flex items-center gap-3 min-w-0">
  <button onClick={() => router.push('/home')}
  className="w-8 h-8 rounded-lg bg-[var(--gc-glass-field)] hover:bg-[var(--gc-glass-lens)] border border-[var(--gc-glass-line)] flex items-center justify-center transition-all text-[var(--gc-text-3)] hover:text-[var(--gc-text)] flex-shrink-0">
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m15 18-6-6 6-6"/></svg>
  </button>
  <div className="flex items-center gap-2.5">
  <Image src="/gullycast-logo-admin.svg" alt="Gullycast" width={110} height={33} priority className="flex-shrink-0" />
  <span className="text-[10px] font-black bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] border border-[var(--gc-ochre)]/30 px-2 py-0.5 rounded-full tracking-wider">ADMIN</span>
  </div>
  </div>
  <div className="flex items-center gap-2">
  {onHelp && (
  <button
  onClick={onHelp}
  title="Admin Guide — match kaise broadcast karein"
  aria-label="Open admin guide"
  className="w-8 h-8 rounded-lg bg-[var(--gc-glass-field)] hover:bg-[var(--gc-glass-lens)] border border-[var(--gc-glass-line)] flex items-center justify-center transition-all text-[var(--gc-text-3)] hover:text-[var(--gc-ochre-ink)] flex-shrink-0 font-black text-sm"
  >
  ?
  </button>
  )}
  <div className="hidden sm:flex items-center gap-2 bg-[var(--gc-glass-field)] border border-[var(--gc-glass-line)] rounded-xl px-2.5 py-1.5">
  <div className="w-5 h-5 rounded-md bg-[var(--gc-ochre)] flex items-center justify-center text-[10px] font-black text-[var(--gc-bg)] flex-shrink-0">
  {email[0]?.toUpperCase()}
  </div>
  <span className="text-[var(--gc-text-2)] text-xs truncate max-w-[120px]">{email.split('@')[0]}</span>
  </div>
  </div>
  </nav>
  );
}

interface TabsProps { active: Tab; onChange: (t: Tab) => void; }
export function AdminTabs({ active, onChange }: TabsProps) {
  return (
  <div className="sticky top-14 z-30 -mx-4 sm:-mx-5 px-4 sm:px-5 py-2.5 gc-glass border-b border-[var(--gc-border)]">
  <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
  {TABS.map(({ key, label, icon }) => (
  <button key={key} onClick={() => onChange(key)}
  className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap flex-shrink-0 transition-all duration-200 border ${
  active === key
  ? 'bg-[var(--gc-ochre)] border-transparent text-[var(--gc-bg)]'
  : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] hover:border-[var(--gc-ochre)]/50'
  }`}>
  {icon}
  <span>{label}</span>
  </button>
  ))}
  </div>
  </div>
  );
}

interface AlertsProps { msg: string; err: string; onClearMsg: () => void; onClearErr: () => void; }
export function AdminAlerts({ msg, err, onClearMsg, onClearErr }: AlertsProps) {
  return (
  <>
  {msg && (
  <div className="flex flex-wrap items-start justify-between gap-2 bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/25 rounded-xl px-4 py-3 animate-scale-in max-w-full">
  <div className="flex items-start gap-2.5 min-w-0 flex-1">
  <svg className="mt-1 flex-shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--gc-green-ink)" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>
  {/* long invite URLs / JWTs yahan aate hain — break-all zaroori hai warna mobile UI faat jaata hai */}
  <span className="text-[var(--gc-green-ink)] text-sm break-all min-w-0">{msg}</span>
  </div>
  <button onClick={onClearMsg} className="text-[var(--gc-text-3)] hover:text-[var(--gc-green-ink)] transition-colors ml-auto flex-shrink-0">
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
  </button>
  </div>
  )}
  {err && (
  <div className="flex flex-wrap items-start justify-between gap-2 bg-[var(--gc-live-tint)] border border-[var(--gc-live)]/25 rounded-xl px-4 py-3 animate-scale-in max-w-full">
  <div className="flex items-start gap-2.5 min-w-0 flex-1">
  <svg className="mt-1 flex-shrink-0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--gc-maroon-ink)" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
  <span className="text-[var(--gc-maroon-ink)] text-sm break-all min-w-0">{err}</span>
  </div>
  <button onClick={onClearErr} className="text-[var(--gc-text-3)] hover:text-[var(--gc-maroon-ink)] transition-colors ml-auto flex-shrink-0">
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
  </button>
  </div>
  )}
  </>
  );
}

// Shared input style
export const inputCls = "w-full bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 sm:px-4 py-2.5 text-sm text-[var(--gc-text)] placeholder-[var(--gc-text-3)] outline-none focus:border-[var(--gc-green)] transition-all min-w-0";
export const selectCls = "w-full sm:w-auto bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)] transition-all min-w-0";

// Section card wrapper
export function AdminCard({ title, action, delay, children }: { title?: string; action?: React.ReactNode; delay?: number; children: React.ReactNode }) {
  return (
  <div
  className="opacity-0 animate-float-up bg-[var(--gc-surface)] border border-[var(--gc-glass-line)] hover:border-[var(--gc-border)] rounded-2xl p-4 sm:p-5 flex flex-col gap-4 transition-colors max-w-full"
  style={{ animationDelay: `${delay ?? 0}ms`, animationFillMode: 'forwards' }}
  >
  {(title || action) && (
  <div className="flex items-center justify-between gap-3">
  {title && <h2 className="text-[var(--gc-text)] gc-h3">{title}</h2>}
  {action}
  </div>
  )}
  {children}
  </div>
  );
}
