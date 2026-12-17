import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Live Cricket Arena – Real-Time Scores & Streams',
  description:
    'Follow live local cricket matches with ball-by-ball scoreboards, multi-camera streams, instant highlights, and nearby turf listings on Gullycast.',
  path: '/home',
  keywords: ['live cricket arena', 'gully cricket live score', 'local cricket stream', 'real time cricket scoreboard'],
});

export default function HomeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
