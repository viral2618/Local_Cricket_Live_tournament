'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { AdminCard, AdminSubHeader, inputCls, selectCls, useAdminGuard } from '@/components/AdminShared';

interface Tournament { id: string; name: string; sponsor?: string; status: string; match_count: number; created_at: string; }

export default function TournamentsPage() {
  const { token, isAdmin } = useAdminGuard();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const [name, setName] = useState('');
  const [sponsor, setSponsor] = useState('');
  const [status, setStatus] = useState('upcoming');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    loadTournaments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  async function loadTournaments() {
    setLoading(true);
    try {
      const data = await apiFetch('/api/admin/tournaments', {}, token || undefined);
      setTournaments(Array.isArray(data) ? data : []);
    } catch { setErr('Failed to load tournaments'); }
    finally { setLoading(false); }
  }

  async function createTournament(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setCreating(true);
    try {
      await apiFetch('/api/admin/tournaments', { method: 'POST', body: JSON.stringify({ name, sponsor: sponsor || undefined, status }) }, token || undefined);
      setName(''); setSponsor(''); setStatus('upcoming');
      setCreating(false);
      loadTournaments();
    } catch (e: any) { setErr(e.message); setCreating(false); }
  }

  async function updateStatus(id: string, nextStatus: string) {
    try {
      await apiFetch(`/api/admin/tournaments/${id}`, { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) }, token || undefined);
      loadTournaments();
    } catch (e: any) { setErr(e.message); }
  }

  if (!isAdmin) return null;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-7 flex flex-col gap-5 sm:gap-6">
      <AdminSubHeader
        title="Tournaments"
        subtitle="Group matches into a tournament with points table, fixtures, sponsor. Ads can be linked to a whole tournament."
      />

      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}

      <div className="flex flex-col gap-5">
        {/* Create tournament */}
        <AdminCard title="Create Tournament">
          <form onSubmit={createTournament} className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input className={inputCls} placeholder="Tournament name (e.g. Andheri Premier League)" value={name} onChange={e => setName(e.target.value)} />
            <input className={inputCls} placeholder="Sponsor (optional)" value={sponsor} onChange={e => setSponsor(e.target.value)} />
            <select className={selectCls} value={status} onChange={e => setStatus(e.target.value as any)}>
              <option value="upcoming">Upcoming</option>
              <option value="live">Live</option>
              <option value="completed">Completed</option>
            </select>
            <div className="md:col-span-3">
              <button type="submit" disabled={creating || !name.trim()} className="w-full sm:w-auto min-h-[42px] px-5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-90 text-[var(--gc-bg)] font-semibold text-sm transition-opacity disabled:opacity-40 disabled:cursor-not-allowed">
                {creating ? 'Creating…' : '+ Create Tournament'}
              </button>
            </div>
          </form>
        </AdminCard>

        {/* Tournaments list */}
        <AdminCard title="All Tournaments">
          {loading ? (
            <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" /></div>
          ) : tournaments.length === 0 ? (
            <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">No tournaments yet. Create one above.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--gc-border)]">
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Tournament</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Sponsor</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Status</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Matches</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {tournaments.map((t) => (
                    <tr key={t.id} className="border-b border-[var(--gc-border)]/50 hover:bg-[var(--gc-raised)]/30 transition-colors">
                      <td className="py-3 pr-4 text-[var(--gc-text)] font-medium whitespace-nowrap">{t.name}</td>
                      <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm whitespace-nowrap">{t.sponsor || '—'}</td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <select
                          aria-label={`Status for ${t.name}`}
                          value={t.status}
                          onChange={e => updateStatus(t.id, e.target.value)}
                          className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-medium outline-none transition-colors ${t.status === 'live' ? 'bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] border-[var(--gc-live)]/25' : t.status === 'completed' ? 'bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] border-[var(--gc-border)]' : 'bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] border-[var(--gc-ochre)]/25'}`}
                        >
                          <option value="upcoming">Upcoming</option>
                          <option value="live">Live</option>
                          <option value="completed">Completed</option>
                        </select>
                      </td>
                      <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm tabular-nums">{t.match_count}</td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <Link href="/matches" className="text-[var(--gc-text-2)] text-xs font-medium hover:text-[var(--gc-ochre-ink)] transition-colors">Fixtures</Link>
                      </td>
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
