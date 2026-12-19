'use client';

import LiveChat from '@/components/LiveChat';
import { Icon } from '@/components/Icon';
import { CornerFrost } from '@/components/WinterFrost';
import type { ChatMessage } from '@/hooks/useChatMessages';

interface Props {
  chatMessages: ChatMessage[];
  chatConnected: boolean;
  onChatSend: (message: string, username: string) => void;
}

/* The right-rail chat on the watch page. Solid surface, 1px border,
   a header that tells you who is here, and the chat filling the rest. */
export default function WatchChatSection({ chatMessages, chatConnected, onChatSend }: Props) {
  return (
    <div className="flex flex-col h-full min-h-0 bg-[var(--gc-bg)]">

      <header className="relative gc-frost-rim flex items-center gap-2 px-4 h-[52px] border-b border-[var(--gc-border)] shrink-0 overflow-hidden">
        <CornerFrost corner="tr" size={34} />
        <Icon name="users" size={17} className="text-[var(--gc-text-2)]" />
        <h2
          className="text-[var(--gc-text)]"
          style={{
            fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
            fontWeight: 600, fontSize: 15, letterSpacing: '.06em', textTransform: 'uppercase',
          }}
        >
          Chat
        </h2>
        <span className="gc-badge gc-badge--ghost">{chatMessages.length}</span>

        <span className="ml-auto inline-flex items-center gap-1.5 text-[12px] text-[var(--gc-text-3)]">
          <i
            className={`w-[7px] h-[7px] rounded-full ${
              chatConnected ? 'bg-[var(--gc-green)]' : 'bg-[var(--gc-ochre)]'
            }`}
          />
          {chatConnected ? 'Connected' : 'Connecting'}
        </span>
      </header>

      <div className="flex-1 min-h-0 overflow-hidden">
        <LiveChat messages={chatMessages} connected={chatConnected} onSend={onChatSend} showHeader={false} />
      </div>
    </div>
  );
}
