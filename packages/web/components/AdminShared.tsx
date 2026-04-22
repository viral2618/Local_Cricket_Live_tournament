'use client';
import { useRouter } from 'next/navigation';
import CricketLogo from '@/components/CricketLogo';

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

interface NavProps { email: string; }
export function AdminNavbar({ email }: NavProps) {
  const router = useRouter();
  return (
    <nav className="sticky top-0 z-30 flex items-center justify-between px-4 sm:px-6 h-14 border-b border-white/[0.06] bg-[#09090f]/95 backdrop-blur-xl flex-shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button onClick={() => router.push('/')}
          className="w-8 h-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] flex items-center justify-center transition-all text-zinc-500 hover:text-white flex-shrink-0">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m15 18-6-6 6-6"/></svg>
        </button>
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-yellow-500/10 border border-yellow-500/15 flex items-center justify-center flex-shrink-0">
            <CricketLogo size={28} />
          </div>
          <span className="text-white font-bold text-sm tracking-tight">CricketLive</span>
          <span className="text-[10px] font-black bg-yellow-500/15 text-yellow-400 border border-yellow-500/25 px-2 py-0.5 rounded-full tracking-wider">ADMIN</span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <div className="hidden sm:flex items-center gap-2 bg-white/[0.04] border border-white/[0.06] rounded-xl px-2.5 py-1.5">
          <div className="w-5 h-5 rounded-md bg-gradient-to-br from-yellow-500 to-amber-600 flex items-center justify-center text-[10px] font-black text-black flex-shrink-0">
            {email[0]?.toUpperCase()}
          </div>
          <span className="text-zinc-400 text-xs truncate max-w-[120px]">{email.split('@')[0]}</span>
        </div>
      </div>
    </nav>
  );
}

interface TabsProps { active: Tab; onChange: (t: Tab) => void; }
export function AdminTabs({ active, onChange }: TabsProps) {
  return (
    <div className="flex bg-white/[0.03] border border-white/[0.06] rounded-2xl p-1.5 gap-1">
      {TABS.map(({ key, label, icon }) => (
        <button key={key} onClick={() => onChange(key)}
          className={`flex-1 flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 py-2.5 sm:py-2 px-1 rounded-xl text-[10px] sm:text-xs font-bold transition-all duration-200 ${
            active === key
              ? 'bg-gradient-to-r from-yellow-500 to-amber-500 text-black shadow-lg shadow-yellow-500/20'
              : 'text-zinc-600 hover:text-zinc-300 hover:bg-white/[0.04]'
          }`}>
          {icon}
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

interface AlertsProps { msg: string; err: string; onClearMsg: () => void; onClearErr: () => void; }
export function AdminAlerts({ msg, err, onClearMsg, onClearErr }: AlertsProps) {
  return (
    <>
      {msg && (
        <div className="flex items-center justify-between bg-green-500/[0.08] border border-green-500/20 rounded-xl px-4 py-3 animate-scale-in">
          <div className="flex items-center gap-2.5">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2.5"><polyline points="20 6 9 17 4 12"/></svg>
            <span className="text-green-400 text-sm">{msg}</span>
          </div>
          <button onClick={onClearMsg} className="text-green-700 hover:text-green-400 transition-colors ml-3">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      )}
      {err && (
        <div className="flex items-center justify-between bg-red-500/[0.08] border border-red-500/20 rounded-xl px-4 py-3 animate-scale-in">
          <div className="flex items-center gap-2.5">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            <span className="text-red-400 text-sm">{err}</span>
          </div>
          <button onClick={onClearErr} className="text-red-700 hover:text-red-400 transition-colors ml-3">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      )}
    </>
  );
}

// Shared input style
export const inputCls = "w-full bg-white/[0.04] border border-white/[0.08] rounded-xl px-4 py-2.5 text-sm text-white placeholder-zinc-600 outline-none focus:border-yellow-500/40 focus:ring-1 focus:ring-yellow-500/10 transition-all";
export const selectCls = "bg-white/[0.04] border border-white/[0.08] rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-yellow-500/40 transition-all";

// Section card wrapper
export function AdminCard({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="bg-white/[0.02] border border-white/[0.06] rounded-2xl p-5 flex flex-col gap-4">
      {title && <h2 className="text-white font-bold text-sm">{title}</h2>}
      {children}
    </div>
  );
}
