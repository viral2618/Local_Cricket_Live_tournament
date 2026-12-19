'use client';

import { useEffect, useState, type ReactNode } from 'react';
import AppShell from '@/components/AppShell';
import AdminGuide from '@/components/AdminGuide';
import { apiFetch } from '@/lib/api';

/**
 * Wraps /admin and all /admin/* subpages in the exact same AppShell navbar
 * (floating gc-notch capsule on desktop, bottom gc-dock on mobile) used across
 * /home, /matches, /turfs, /alerts, and /profile.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const [liveCount, setLiveCount] = useState(0);

  useEffect(() => {
    let active = true;
    apiFetch('/api/matches')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : (res as { matches?: unknown[] })?.matches || [];
        const live = list.filter((m) => (m as { status?: string })?.status === 'live').length;
        setLiveCount(live);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <AppShell liveCount={liveCount}>
      <AdminGuide />
      {children}
    </AppShell>
  );
}
