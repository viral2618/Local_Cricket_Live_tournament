'use client';

import { memo } from 'react';
import LiveChat from '@/components/LiveChat';
import { Icon } from '@/components/Icon';
import { SnowCap } from '@/components/WinterFrost';
import type { ChatMessage } from '@/hooks/useChatMessages';
import type { MatchScore } from '@/hooks/useLiveScore';

interface Props {
  chatMessages: ChatMessage[];
  chatConnected: boolean;
  onChatSend: (message: string, username: string) => void;
  score?: MatchScore | null;
  breakLabel?: string | null;
  teamA?: string;
  teamB?: string;
  matchId?: string;
  matchEnded?: boolean;
}

const DISPLAY_FONT = 'var(--font-gc-display), "Barlow Condensed", "Arial Narrow", sans-serif';

function WatchChatSectionInner({
  chatMessages,
  chatConnected,
  onChatSend,
  score,
  breakLabel = null,
  teamA,
  teamB,
  matchId,
  matchEnded = false,
}: Props) {
  return (
    <aside
      aria-label="Match chat"
      className="flex flex-col h-full min-h-0 bg-[var(--gc-surface)]"
    >
      <header className="relative z-10 gc-ice-rim-glow flex items-center justify-between gap-3 px-4 h-[60px] border-b border-[var(--gc-border)] shrink-0 bg-[var(--gc-surface)]">
        <SnowCap variant="strip" icicles />
        <div className="flex items-center gap-2 min-w-0">
          <Icon name="users" size={16} className="text-[var(--gc-text-2)] shrink-0" />
          <h2
            className="text-[var(--gc-text)] text-[15px] font-bold tracking-[0.04em] leading-none whitespace-nowrap"
            style={{ fontFamily: DISPLAY_FONT }}
          >
            Match chat
          </h2>
          {chatMessages.length > 0 && (
            <span className="text-[12px] font-medium text-[var(--gc-text-3)] tabular-nums">
              · {chatMessages.length}
            </span>
          )}
        </div>

        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--gc-text-3)] shrink-0 whitespace-nowrap">
          <i
            className={`w-[7px] h-[7px] rounded-full ${
              chatConnected ? 'bg-[var(--gc-green)]' : 'bg-[var(--gc-ochre)]'
            }`}
            aria-hidden="true"
          />
          {chatConnected ? 'Connected' : 'Connecting'}
        </span>
      </header>

      {score && (
        <div className="px-4 py-2.5 border-b border-[var(--gc-border)] bg-[var(--gc-sunken)]/70 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[12px] font-semibold text-[var(--gc-text-2)] truncate">
            {score.battingTeam || 'Innings'}
          </span>
          <span className="text-[13px] font-bold text-[var(--gc-text)] tabular-nums shrink-0 whitespace-nowrap">
            {score.runs}/{score.wickets}
            <span className="font-normal text-[var(--gc-text-3)] ml-1.5">
              ({score.overs}) · CRR {score.crr.toFixed(2)}
            </span>
          </span>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-hidden">
        <LiveChat
          messages={chatMessages}
          connected={chatConnected}
          onSend={onChatSend}
          showHeader={false}
          breakLabel={breakLabel}
          teamA={teamA}
          teamB={teamB}
          matchId={matchId}
          showPredict={Boolean(matchId && !matchEnded && !breakLabel)}
        />
      </div>
    </aside>
  );
}

const WatchChatSection = memo(WatchChatSectionInner);
export default WatchChatSection;
