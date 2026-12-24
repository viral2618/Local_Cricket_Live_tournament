import type { Metadata } from 'next';
import DevDashboard from '@/components/dev/DevDashboard';

export const metadata: Metadata = {
  title: 'Developer Command Center',
  description: 'Private read-only observability and telemetry console.',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default function DevPage() {
  return <DevDashboard />;
}
