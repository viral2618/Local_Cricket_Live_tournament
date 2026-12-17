import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Cricket Turfs Near You – Hourly Prices & Map',
  description:
    'Discover box cricket turfs and local grounds near you on an interactive map. Compare hourly prices, opening hours, floodlights, and directions.',
  path: '/turfs',
  keywords: ['cricket turf near me', 'box cricket booking', 'local cricket ground map', 'turf prices per hour'],
});

export default function TurfsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
