'use client';
import LiveChat from '@/components/LiveChat';

interface Props {
  matchId: string;
  show: boolean;
  chatReady: boolean;
  onViewerCount: (n: number) => void;
}

export default function WatchChatSection({ matchId, chatReady, onViewerCount }: Props) {
  return (
    <div className="flex flex-col h-full" style={{ background: 'rgba(10,10,20,1)' }}>

      {/* Chat header — premium gradient */}
      <div
        className="flex items-center justify-between px-4 py-3.5 flex-shrink-0 border-b border-white/[0.06]"
        style={{ background: 'linear-gradient(180deg, rgba(16,16,30,1) 0%, rgba(12,12,22,1) 100%)' }}
      >
        <div className="flex items-center gap-2.5">
          <div
            className="w-7 h-7 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ background: 'linear-gradient(135deg, rgba(99,102,241,0.2), rgba(139,92,246,0.1))', border: '1px solid rgba(99,102,241,0.25)' }}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#818cf8" strokeWidth="2">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
            </svg>
          </div>
          <div>
            <p className="text-white text-sm font-bold leading-none">Live Chat</p>
            <p className="text-zinc-600 text-[10px] mt-0.5">Join the conversation</p>
          </div>
        </div>

        {/* Animated LIVE badge */}
        <div
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-full"
          style={{ background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.25)' }}
        >
          <span className="relative flex h-1.5 w-1.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-red-500" />
          </span>
          <span className="text-red-400 text-[9px] font-black tracking-widest">LIVE</span>
        </div>
      </div>

      {/* Subtle gradient divider */}
      <div className="h-[1px] flex-shrink-0" style={{ background: 'linear-gradient(90deg, transparent, rgba(99,102,241,0.3), transparent)' }} />

      {/* Chat body */}
      <div className="flex-1 overflow-hidden">
        {chatReady && <LiveChat matchId={matchId} onViewerCount={onViewerCount} />}
      </div>
    </div>
  );
}
