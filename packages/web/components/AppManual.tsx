'use client';
import { useEffect, useState } from 'react';

const SESSION_KEY = 'app_manual_seen';

const FEATURES = [
  { icon: <IconStream />, title: 'Live Streaming', badge: 'LIVE', color: '#ef4444', desc: 'Multi-camera live match streaming with score overlay' },
  { icon: <IconScore />, title: 'Ball-by-Ball Score', badge: 'REAL-TIME', color: '#22c55e', desc: 'Har ball ke baad live score — WebSocket powered' },
  { icon: <IconChat />, title: 'Live Chat', badge: 'CHAT', color: '#3b82f6', desc: 'Match dekhte waqt fans ke saath real-time baat karo' },
  { icon: <IconHighlight />, title: 'Highlights & Reels', badge: 'VIDEO', color: '#a855f7', desc: 'Sixes, wickets aur best moments ke clips' },
  { icon: <IconSummary />, title: 'Match Summary', badge: 'STATS', color: '#f59e0b', desc: 'Full scorecard, playing 11 aur match report' },
  { icon: <IconMap />, title: 'Nearby Turfs', badge: 'MAP', color: '#f97316', desc: 'Aas paas ke cricket turfs map pe dhundo' },
  { icon: <IconBell />, title: 'Live Alerts', badge: 'ALERTS', color: '#ec4899', desc: 'Match start hone pe instant notifications' },
  { icon: <IconShield />, title: 'Admin Panel', badge: 'ADMIN', color: '#eab308', desc: 'Matches, scores, streams aur ads manage karo' },
  { icon: <IconInstall />, title: 'App Install (PWA)', badge: 'PWA', color: '#06b6d4', desc: 'Home screen pe install karo — native app feel' },
  { icon: <IconLock />, title: 'Login & Account', badge: 'AUTH', color: '#8b5cf6', desc: 'Secure login with email verification' },
];

function IconStream() { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8" fill="currentColor" stroke="none"/></svg>; }
function IconScore() { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>; }
function IconChat() { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>; }
function IconHighlight() { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>; }
function IconSummary() { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>; }
function IconMap() { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>; }
function IconBell() { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>; }
function IconShield() { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>; }
function IconInstall() { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>; }
function IconLock() { return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>; }

export default function AppManual() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!sessionStorage.getItem(SESSION_KEY)) setShow(true);
  }, []);

  function close() {
    sessionStorage.setItem(SESSION_KEY, '1');
    setShow(false);
  }

  if (!show) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center"
      style={{ backgroundColor: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(8px)' }}
      onClick={close}
    >
      {/* Modal */}
      <div
        className="relative w-full sm:max-w-lg bg-[#0d0e1a] border border-white/10 sm:rounded-3xl rounded-t-3xl shadow-2xl flex flex-col overflow-hidden"
        style={{ maxHeight: '88vh' }}
        onClick={e => e.stopPropagation()}
      >
        {/* Top accent line */}
        <div className="h-1 w-full bg-gradient-to-r from-green-500 via-emerald-400 to-cyan-500 flex-shrink-0" />

        {/* Header */}
        <div className="px-5 pt-5 pb-4 flex items-start justify-between gap-4 flex-shrink-0">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-green-500/30 to-emerald-600/20 border border-green-500/20 flex items-center justify-center">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2.5"><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8" fill="#22c55e" stroke="none"/></svg>
              </div>
              <h2 className="text-white font-bold text-lg tracking-tight">CricketLive</h2>
            </div>
            <p className="text-zinc-500 text-xs">Sab features ek jagah — tap karke explore karo</p>
          </div>
          <button
            onClick={close}
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white transition-all flex-shrink-0"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        {/* Feature list */}
        <div className="overflow-y-auto flex-1 px-4 pb-4 flex flex-col gap-2">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="flex items-center gap-3.5 px-4 py-3.5 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] hover:border-white/[0.1] transition-all cursor-default group"
            >
              {/* Icon */}
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 transition-transform group-hover:scale-110"
                style={{ background: f.color + '18', color: f.color, border: `1px solid ${f.color}30` }}
              >
                {f.icon}
              </div>

              {/* Text */}
              <div className="flex-1 min-w-0">
                <p className="text-white text-sm font-semibold leading-none mb-1">{f.title}</p>
                <p className="text-zinc-500 text-xs leading-snug truncate">{f.desc}</p>
              </div>

              {/* Badge */}
              <span
                className="text-[9px] font-black px-2 py-1 rounded-full flex-shrink-0 tracking-wide"
                style={{ background: f.color + '18', color: f.color, border: `1px solid ${f.color}30` }}
              >
                {f.badge}
              </span>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-4 pb-5 pt-3 border-t border-white/[0.06] flex-shrink-0">
          <button
            onClick={close}
            className="w-full py-3.5 rounded-2xl text-white text-sm font-bold transition-all flex items-center justify-center gap-2"
            style={{ background: 'linear-gradient(135deg, #22c55e, #10b981)', boxShadow: '0 8px 24px rgba(34,197,94,0.25)' }}
          >
            Shuru Karo
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
          </button>
        </div>
      </div>
    </div>
  );
}
