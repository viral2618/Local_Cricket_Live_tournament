import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Cricket Matches – Live, Upcoming & Results',
  description:
    'Browse all live, upcoming, and completed local cricket tournaments and box cricket matches streaming free with live scores on Gullycast.',
  path: '/matches',
  keywords: ['local cricket matches', 'live cricket fixtures', 'box cricket tournament results', 'cricket match schedule'],
});

export default function MatchesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
