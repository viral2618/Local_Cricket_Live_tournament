import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Live Cricket Match Alerts & Score Notifications',
  description:
    'Never miss a match start, big six, or wicket. View real-time local cricket match alerts, starting reminders, and final results on Gullycast.',
  path: '/alerts',
});

export default function AlertsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
