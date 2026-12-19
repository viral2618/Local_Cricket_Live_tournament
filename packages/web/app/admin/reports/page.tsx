'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { AdminCard, AdminSubHeader, useAdminGuard } from '@/components/AdminShared';

interface ReportStats { total_matches: number; live_matches: number; total_viewers: number; ad_views: number; ad_taps: number; new_users: number; }

interface RecentMatch { id: string; title: string; viewers: number; peak_minute: number; ad_views: number; ad_taps: number; }

export default function ReportsPage() {
  const { token, isAdmin } = useAdminGuard();
  const [stats, setStats] = useState<ReportStats | null>(null);
  const [recent, setRecent] = useState<RecentMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  async function loadData() {
    setLoading(true);
    try {
      const [s, r] = await Promise.all([
        apiFetch('/api/admin/reports/stats', {}, token || undefined),
        apiFetch('/api/admin/reports/recent', {}, token || undefined),
      ]);
      setStats(s || null);
      setRecent(Array.isArray(r) ? r : []);
    } catch { setErr('Failed to load reports'); }
    finally { setLoading(false); }
  }

  if (!isAdmin) return null;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-7 flex flex-col gap-5 sm:gap-6">
      <AdminSubHeader
        title="Reports & Numbers"
        subtitle="Viewers per match, peak minute, ad views and taps, new users per day. One page, no charts you do not need."
      />

      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}

      <div className="flex flex-col gap-5">
        {/* Stats grid — flat single-elevation row */}
        <AdminCard title="Overview">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 sm:gap-6 pt-1">
            {[
              { label: 'Total Matches', value: stats?.total_matches ?? 0 },
              { label: 'Live Matches', value: stats?.live_matches ?? 0 },
              { label: 'Total Viewers', value: stats?.total_viewers ?? 0 },
              { label: 'New Users', value: stats?.new_users ?? 0 },
              { label: 'Ad Views', value: stats?.ad_views ?? 0 },
              { label: 'Ad Taps', value: stats?.ad_taps ?? 0 },
            ].map((s, i) => (
              <div key={i} className="border-t border-[var(--gc-border)] pt-3">
                <div className="text-[11px] text-[var(--gc-text-3)] uppercase tracking-[0.06em] font-semibold">{s.label}</div>
                <div className="text-[32px] font-anton tabular-nums text-[var(--gc-text)] leading-none mt-1.5">{s.value}</div>
              </div>
            ))}
          </div>
        </AdminCard>

        {/* Recent matches */}
        <AdminCard title="Recent Matches">
          {loading ? (
            <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" /></div>
          ) : recent.length === 0 ? (
            <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">No match data yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--gc-border)]">
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Match</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Viewers</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Peak Minute</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Ad Views</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase text-right whitespace-nowrap">Ad Taps</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((m) => (
                    <tr key={m.id} className="border-b border-[var(--gc-border)]/50 hover:bg-[var(--gc-raised)]/30 transition-colors">
                      <td className="py-3 pr-4 text-[var(--gc-text)] font-medium whitespace-nowrap">{m.title}</td>
                      <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm tabular-nums">{m.viewers}</td>
                      <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm tabular-nums">{m.peak_minute}</td>
                      <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm tabular-nums">{m.ad_views}</td>
                      <td className="py-3 text-right text-[var(--gc-text-2)] text-sm tabular-nums">{m.ad_taps}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>
      </div>
    </div>
  );
}
