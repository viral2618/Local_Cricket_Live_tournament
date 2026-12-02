'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import { AdminCard, inputCls } from '@/components/AdminShared';

interface Report { id: string; type: 'comment' | 'chat' | 'user'; content: string; reported_by: string; match_id?: string; created_at: string; status: 'open' | 'resolved' | 'dismissed'; }

export default function ModerationPage() {
  const { token, isAuthenticated, _hasHydrated } = useAuthStore();
  const router = useRouter();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) { router.replace('/login'); return; }
    loadReports();
  }, [_hasHydrated]);

  async function loadReports() {
    setLoading(true);
    try {
      const data = await apiFetch('/api/admin/moderation/reports', {}, token || undefined);
      setReports(Array.isArray(data) ? data : []);
    } catch { setErr('Failed to load reports'); }
    finally { setLoading(false); }
  }

  async function resolveReport(id: string) {
    try {
      await apiFetch(`/api/admin/moderation/reports/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'resolved' }) }, token || undefined);
      loadReports();
    } catch (e: any) { setErr(e.message); }
  }

  async function dismissReport(id: string) {
    try {
      await apiFetch(`/api/admin/moderation/reports/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'dismissed' }) }, token || undefined);
      loadReports();
    } catch (e: any) { setErr(e.message); }
  }

  async function banUser(userId: string) {
    if (!confirm('Ban this user?')) return;
    try {
      await apiFetch(`/api/admin/moderation/users/${userId}/ban`, { method: 'POST' }, token || undefined);
      loadReports();
    } catch (e: any) { setErr(e.message); }
  }

  if (!_hasHydrated) return null;
  if (!isAuthenticated()) return null;

  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[var(--gc-border)]">
        <div className="min-w-0">
          <h1 className="font-anton text-[clamp(32px,4.8vw,48px)] leading-[0.95] tracking-[0.01em] text-[var(--gc-text)]">Moderation</h1>
          <p className="text-[14px] text-[var(--gc-text-2)] mt-2 max-w-2xl">Report button on comments and chat. A single queue where you hide a comment or ban a user.</p>
        </div>
        <button className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-semibold text-sm transition-all hover:opacity-90" onClick={() => router.push('/admin')}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6"/></svg>
          Back to admin
        </button>
      </header>

      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}

      <div className="flex flex-col gap-5">
        <AdminCard title="Report Queue">
          {loading ? (
            <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" /></div>
          ) : reports.length === 0 ? (
            <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">No reports yet. Keep it friendly.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--gc-border)]">
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Type</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Content</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Reported By</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Status</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((r, i) => (
                    <tr key={r.id} className="border-b border-[var(--gc-border)]/50 hover:bg-[var(--gc-raised)]/30 transition-colors">
                      <td className="py-3">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${r.type === 'comment' ? 'bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] border-[var(--gc-ochre)]/20' : r.type === 'chat' ? 'bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] border-[var(--gc-green)]/20' : 'bg-[var(--gc-glass-field)] text-[var(--gc-text-3)] border-[var(--gc-border)]'}`}>
                          {r.type === 'comment' ? 'Comment' : r.type === 'chat' ? 'Chat' : 'User'}
                        </span>
                      </td>
                      <td className="py-3 text-[var(--gc-text-2)] text-sm truncate max-w-[200px]">{r.content}</td>
                      <td className="py-3 text-[var(--gc-text-2)] text-sm">{r.reported_by}</td>
                      <td className="py-3">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${r.status === 'open' ? 'bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] border-[var(--gc-live)]/20' : r.status === 'resolved' ? 'bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] border-[var(--gc-green)]/20' : 'bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] border-[var(--gc-border)]'}`}>
                          {r.status === 'open' ? 'Open' : r.status === 'resolved' ? 'Resolved' : 'Dismissed'}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        {r.status === 'open' && (
                          <div className="flex gap-1">
                            <button onClick={() => resolveReport(r.id)} className="w-7 h-7 rounded-lg border border-[var(--gc-green)]/25 text-[var(--gc-green-ink)] bg-[var(--gc-green-tint)]/10 hover:bg-[var(--gc-green-tint)] transition-colors flex items-center justify-center" title="Resolve">
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="20 6 9 17 4 12"/></svg>
                            </button>
                            <button onClick={() => dismissReport(r.id)} className="w-7 h-7 rounded-lg border border-[var(--gc-border)] text-[var(--gc-text-3)] bg-[var(--gc-glass-field)] hover:text-[var(--gc-text-2)] transition-colors flex items-center justify-center" title="Dismiss">
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>
                            </button>
                          </div>
                        )}
                        {r.status !== 'open' && (
                          <span className="text-[10px] text-[var(--gc-text-3)]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>

        <AdminCard title="User Actions">
          <div className="p-4">
            <p className="text-[var(--gc-text-2)] text-xs mb-3">Ban a user from the app (serious violations only).</p>
            <input className={inputCls} placeholder="User ID or email to ban" />
            <button className="w-full py-2.5 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] font-bold text-sm transition-all hover:bg-[var(--gc-live-tint)]/50">
              Ban User
            </button>
          </div>
        </AdminCard>
      </div>
    </div>
  );
}
