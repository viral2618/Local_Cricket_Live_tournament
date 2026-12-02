'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import { AdminCard, inputCls, selectCls } from '@/components/AdminShared';

interface Tournament { id: string; name: string; sponsor?: string; status: string; match_count: number; created_at: string; }

export default function TournamentsPage() {
  const { token, isAuthenticated, _hasHydrated } = useAuthStore();
  const router = useRouter();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const [name, setName] = useState('');
  const [sponsor, setSponsor] = useState('');
  const [status, setStatus] = useState('upcoming');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) { router.replace('/login'); return; }
    loadTournaments();
  }, [_hasHydrated]);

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

  async function toggleStatus(id: string, current: string) {
    try {
      await apiFetch(`/api/admin/tournaments/${id}`, { method: 'PATCH', body: JSON.stringify({ status: current === 'upcoming' ? 'completed' : 'upcoming' }) }, token || undefined);
      loadTournaments();
    } catch (e: any) { setErr(e.message); }
  }

  if (!_hasHydrated) return null;
  if (!isAuthenticated()) return null;

  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[var(--gc-border)]">
        <div className="min-w-0">
          <h1 className="font-anton text-[clamp(32px,4.8vw,48px)] leading-[0.95] tracking-[0.01em] text-[var(--gc-text)]">Tournaments</h1>
          <p className="text-[14px] text-[var(--gc-text-2)] mt-2 max-w-2xl">Group matches into a tournament with points table, fixtures, sponsor. Ads can be linked to a whole tournament.</p>
        </div>
        <button className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-semibold text-sm transition-all hover:opacity-90" onClick={() => router.push('/admin')}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6"/></svg>
          Back to admin
        </button>
      </header>

      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}

      <div className="flex flex-col gap-5">
        {/* Create tournament */}
        <AdminCard title="Create Tournament">
          <form onSubmit={createTournament} className="flex flex-col gap-3">
            <input className={inputCls} placeholder="Tournament name (e.g. Andheri Premier League)" value={name} onChange={e => setName(e.target.value)} />
            <input className={inputCls} placeholder="Sponsor (optional)" value={sponsor} onChange={e => setSponsor(e.target.value)} />
            <select className={selectCls} value={status} onChange={e => setStatus(e.target.value as any)}>
              <option value="upcoming">Upcoming</option>
              <option value="live">Live</option>
              <option value="completed">Completed</option>
            </select>
            <button type="submit" disabled={creating || !name} className="w-full py-2.5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-85 text-[var(--gc-bg)] font-bold text-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed">
              {creating ? 'Creating...' : '+ Create Tournament'}
            </button>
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
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Tournament</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Sponsor</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Status</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Matches</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {tournaments.map((t, i) => (
                    <tr key={t.id} className="border-b border-[var(--gc-border)]/50 hover:bg-[var(--gc-raised)]/30 transition-colors">
                      <td className="py-3 text-[var(--gc-text)] font-medium">{t.name}</td>
                      <td className="py-3 text-[var(--gc-text-2)] text-sm">{t.sponsor || '—'}</td>
                      <td className="py-3">
                        <button onClick={() => toggleStatus(t.id, t.status)} className={`px-2 py-1 rounded border text-[10px] font-medium transition-all ${t.status === 'live' ? 'bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] border-[var(--gc-green)]/20' : t.status === 'completed' ? 'bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] border-[var(--gc-border)]' : 'bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] border-[var(--gc-ochre)]/20'}`}>
                          {t.status === 'upcoming' ? 'Upcoming' : t.status === 'live' ? 'Live' : 'Completed'}
                        </button>
                      </td>
                      <td className="py-3 text-[var(--gc-text-2)] text-sm tabular-nums">{t.match_count}</td>
                      <td className="py-3 text-right">
                        <button className="text-[var(--gc-text-3)] text-xs hover:text-[var(--gc-ochre-ink)]">Fixtures</button>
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
