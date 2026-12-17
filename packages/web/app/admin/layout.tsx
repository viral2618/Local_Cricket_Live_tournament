import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Organiser Admin Dashboard',
  description: 'Manage local cricket matches, multi-camera streams, live scoring, and sponsor ads on Gullycast.',
  path: '/admin',
  noIndex: true,
});

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
