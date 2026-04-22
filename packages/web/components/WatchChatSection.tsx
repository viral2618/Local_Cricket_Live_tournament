'use client';
import LiveChat from '@/components/LiveChat';

interface Props {
  matchId: string;
  show: boolean;
  chatReady: boolean;
  onViewerCount: (n: number) => void;
}

export default function WatchChatSection({ matchId, show, chatReady, onViewerCount }: Props) {
  return (
    <>
      {/* Visible chat panel */}
      <div className={`w-full lg:w-[340px] xl:w-[360px] flex-shrink-0 border-t lg:border-t-0 lg:border-l border-white/[0.06] flex-col bg-[#09090f] ${show ? 'flex' : 'hidden lg:flex'}`}>

        {/* Chat header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.05] flex-shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-green-500/10 border border-green-500/15 flex items-center justify-center">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
              </svg>
            </div>
            <span className="text-white text-sm font-bold">Live Chat</span>
          </div>
          <div className="flex items-center gap-1.5 bg-green-500/10 border border-green-500/15 rounded-full px-2 py-0.5">
            <span className="w-1 h-1 bg-green-400 rounded-full animate-pulse" />
            <span className="text-green-400 text-[10px] font-bold">LIVE</span>
          </div>
        </div>

        {/* Chat body */}
        <div className="flex-1 h-[360px] sm:h-[420px] lg:h-auto overflow-hidden p-3">
          {chatReady && <LiveChat matchId={matchId} onViewerCount={onViewerCount} />}
        </div>
      </div>

      {/* Hidden chat — tracks viewer count on mobile when panel is closed */}
      {chatReady && !show && (
        <div className="hidden">
          <LiveChat matchId={matchId} onViewerCount={onViewerCount} />
        </div>
      )}
    </>
  );
}
