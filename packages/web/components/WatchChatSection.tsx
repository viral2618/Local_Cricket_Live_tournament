'use client';
import LiveChat from '@/components/LiveChat';
import type { ChatMessage } from '@/hooks/useChatMessages';

interface Props {
  chatMessages: ChatMessage[];
  chatConnected: boolean;
  onChatSend: (message: string, username: string) => void;
}

export default function WatchChatSection({ chatMessages, chatConnected, onChatSend }: Props) {
  return (
    <div className="flex flex-col h-full" style={{ background: 'rgba(10,10,20,1)' }}>
      <div className="flex-1 overflow-hidden">
        <LiveChat messages={chatMessages} connected={chatConnected} onSend={onChatSend} />
      </div>
    </div>
  );
}
