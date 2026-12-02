'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import { AdminCard, inputCls } from '@/components/AdminShared';

interface ReportStats { total_matches: number; live_matches: number; total_viewers: number; ad_views: number; ad_taps: number; new_users: number; }

interface RecentMatch { id: string; title: string; viewers: number; peak_minute: number; ad_views: number; ad_taps: number; }

export default function ReportsPage() {
  const { token, isAuthenticated, _hasHydrated } = useAuthStore();
  const router = useRouter();
  const [stats, setStats] = useState<ReportStats | null>(null);
  const [recent, setRecent] = useState<RecentMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) { router.replace('/login'); return; }
    loadData();
  }, [_hasHydrated]);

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

  if (!_hasHydrated) return null;
  if (!isAuthenticated()) return null;

  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[var(--gc-border)]">
        <div className="min-w-0">
          <h1 className="font-anton text-[clamp(32px,4.8vw,48px)] leading-[0.95] tracking-[0.01em] text-[var(--gc-text)]">Reports & Numbers</h1>
          <p className="text-[14px] text-[var(--gc-text-2)] mt-2 max-w-2xl">Viewers per match, peak minute, ad views and taps, new users per day. One page, no charts you do not need.</p>
        </div>
        <button className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-semibold text-sm transition-all hover:opacity-90" onClick={() => router.push('/admin')}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6"/></svg>
          Back to admin
        </button>
      </header>

      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}

      <div className="flex flex-col gap-5">
        {/* Stats cards */}
        <AdminCard title="Overview">
          <div className="grid sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {[
              { label: 'Total Matches', value: stats?.total_matches ?? 0, color: 'var(--gc-ochre-ink)' },
              { label: 'Live Matches', value: stats?.live_matches ?? 0, color: 'var(--gc-live-ink)' },
              { label: 'Total Viewers', value: stats?.total_viewers ?? 0, color: 'var(--gc-green-ink)' },
              { label: 'New Users', value: stats?.new_users ?? 0, color: 'var(--gc-green-ink)' },
              { label: 'Ad Views', value: stats?.ad_views ?? 0, color: 'var(--gc-ochre-ink)' },
              { label: 'Ad Taps', value: stats?.ad_taps ?? 0, color: 'var(--gc-live-ink)' },
            ].map((s, i) => (
              <div key={i} className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] p-4">
                <div className="text-[11px] text-[var(--gc-text-3)] uppercase tracking-wider font-semibold">{s.label}</div>
                <div className="text-[32px] font-anton font-bold tracking-[-0.02em] text-[var(--gc-text)] leading-none">{s.value}</div>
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
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Match</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Viewers</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Peak Minute</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Ad Views</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase text-right">Ad Taps</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((m, i) => (
                    <tr key={m.id} className="border-b border-[var(--gc-border)]/50 hover:bg-[var(--gc-raised)]/30 transition-colors">
                      <td className="py-3 text-[var(--gc-text)] font-medium">{m.title}</td>
                      <td className="py-3 text-[var(--gc-text-2)] text-sm tabular-nums">{m.viewers}</td>
                      <td className="py-3 text-[var(--gc-text-2)] text-sm">{m.peak_minute}</td>
                      <td className="py-3 text-[var(--gc-text-2)] text-sm tabular-nums">{m.ad_views}</td>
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
