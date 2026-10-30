'use client';
import AppShell from '@/components/AppShell';
import ChallengeChat from '@/components/ChallengeChat';

export default function ChatPage() {
  return (
  <AppShell>
  <div className="h-[calc(100vh-56px)] bg-[var(--gc-bg)] text-[var(--gc-text)] flex flex-col overflow-hidden">

  {/* Page header */}
  <div className="flex-shrink-0 flex items-center gap-3 px-4 sm:px-6 h-14 border-b border-[var(--gc-glass-line)] bg-[var(--gc-bg)]/90">
  <div className="flex-1 min-w-0">
  <p className="text-[var(--gc-text)] font-bold text-sm leading-none">Challenge Arena</p>
  <p className="text-[var(--gc-text-3)] text-[11px] mt-0.5">Challenge a team playing near you</p>
  </div>
  <div className="flex items-center gap-1.5 bg-[var(--gc-brand-tint)] border border-[var(--gc-brand)]/25 rounded-full px-3 py-1 flex-shrink-0">
  <span className="w-1.5 h-1.5 rounded-full bg-[var(--gc-live)] animate-pulse" />
  <span className="text-[var(--gc-live-ink)] text-[11px] font-semibold">Live</span>
  </div>
  </div>

  {/* Chat — centered max-width on desktop */}
  <div className="flex-1 overflow-hidden min-h-0 flex justify-center">
  <div className="w-full max-w-2xl flex flex-col min-h-0">
  <ChallengeChat fullPage />
  </div>
  </div>
  </div>
  </AppShell>
  );
}
