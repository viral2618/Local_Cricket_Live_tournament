import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Scorer & Camera Assignments',
  description: 'View your assigned local cricket matches as a scorer or camera operator on Gullycast.',
  path: '/assignments',
  noIndex: true,
});

export default function AssignmentsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
