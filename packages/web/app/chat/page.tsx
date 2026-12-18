'use client';
import AppShell from '@/components/AppShell';
import ChallengeChat from '@/components/ChallengeChat';

export default function ChatPage() {
  return (
    <AppShell>
      <div className="-mt-5 lg:mt-0 h-[calc(100dvh-100px-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-64px)] bg-[var(--gc-bg)] text-[var(--gc-text)] flex flex-col overflow-hidden">

        {/* Page header — the deck: editorial title, no decorative pulse */}
        <div className="flex-shrink-0 flex items-center gap-3 px-4 sm:px-6 h-14 border-b border-[var(--gc-border)] bg-[var(--gc-bg)]/90">
          <div className="w-px h-7 bg-[var(--gc-ochre)]" aria-hidden="true" />
          <div className="flex-1 min-w-0">
            <p className="font-anton text-[19px] leading-none tracking-[0.01em] truncate">Challenge Arena</p>
            <p className="text-[var(--gc-text-3)] text-[12px] mt-1 truncate">Challenge a team playing near you</p>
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
