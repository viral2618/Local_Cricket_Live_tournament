import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Challenge Arena – Local Cricket Team Challenges',
  description:
    'Challenge local cricket teams near your ground, find weekend opponents, and connect with gully cricket captains in real time on Gullycast.',
  path: '/chat',
  keywords: ['cricket team challenge', 'local cricket match finder', 'gully cricket community', 'box cricket opponents'],
});

export default function ChatLayout({ children }: { children: React.ReactNode }) {
  return children;
}
