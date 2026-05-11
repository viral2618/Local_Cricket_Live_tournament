'use client';
import AppShell from '@/components/AppShell';
import ChallengeChat from '@/components/ChallengeChat';

export default function ChatPage() {
  return (
    <AppShell>
      <div className="h-[calc(100vh-56px)] bg-[#09090f] text-white flex flex-col overflow-hidden">

        {/* Page header */}
        <div className="flex-shrink-0 flex items-center gap-3 px-4 sm:px-6 h-14 border-b border-white/[0.06] bg-[#09090f]/90 backdrop-blur-xl">
          <div className="flex-1 min-w-0">
            <p className="text-white font-bold text-sm leading-none">Challenge Arena</p>
            <p className="text-zinc-500 text-[11px] mt-0.5">Nearby teams ko challenge karo</p>
          </div>
          <div className="flex items-center gap-1.5 bg-orange-500/10 border border-orange-500/20 rounded-full px-3 py-1 flex-shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-orange-400 animate-pulse" />
            <span className="text-orange-400 text-[11px] font-semibold">Live</span>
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
