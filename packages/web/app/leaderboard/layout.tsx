import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'City Cricket Leaderboard – Top Batters & Bowlers',
  description:
    'Check live local & gully cricket player rankings on Gullycast. View top run scorers, wicket takers, strike rates, and weekly city champions.',
  path: '/leaderboard',
  keywords: [
    'gully cricket leaderboard',
    'local cricket player rankings',
    'top cricket scorers city',
    'box cricket stats India',
    'gullycast rankings',
  ],
});

export default function LeaderboardLayout({ children }: { children: React.ReactNode }) {
  return children;
}
