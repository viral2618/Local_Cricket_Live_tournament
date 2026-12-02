'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import { AdminCard, inputCls, selectCls } from '@/components/AdminShared';

interface Team { id: string; name: string; captain: string; logo_url?: string; squad: string[]; created_at: string; }

export default function TeamsPage() {
  const { token, isAuthenticated, _hasHydrated } = useAuthStore();
  const router = useRouter();
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  // Create team form
  const [name, setName] = useState('');
  const [captain, setCaptain] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState('');
  const [squad, setSquad] = useState<string[]>([]);
  const [squadInput, setSquadInput] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) { router.replace('/login'); return; }
    loadTeams();
  }, [_hasHydrated]);

  async function loadTeams() {
    setLoading(true);
    try {
      const data = await apiFetch('/api/admin/teams', {}, token || undefined);
      setTeams(Array.isArray(data) ? data : []);
    } catch { setErr('Failed to load teams'); }
    finally { setLoading(false); }
  }

  async function createTeam(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setCreating(true);
    try {
      const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
      let logoUrl = '';
      if (logoFile) {
        const form = new FormData(); form.append('logo', logoFile);
        const res = await fetch(`${API}/api/admin/teams/upload-logo`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
        const json = await res.json(); if (res.ok) logoUrl = json.logo_url || '';
      }
      await apiFetch('/api/admin/teams', { method: 'POST', body: JSON.stringify({ name, captain, logo_url: logoUrl || undefined, squad: squad.filter(Boolean) }) }, token || undefined);
      setName(''); setCaptain(''); setLogoFile(null); setLogoPreview(''); setSquad([]); setSquadInput('');
      setCreating(false);
      loadTeams();
    } catch (e: any) { setErr(e.message); setCreating(false); }
  }

  function addSquadPlayer() {
    const p = squadInput.trim();
    if (!p || squad.includes(p)) return;
    setSquad([...squad, p]);
    setSquadInput('');
  }
  function removeSquadPlayer(p: string) { setSquad(squad.filter(x => x !== p)); }

  if (!_hasHydrated) return null;
  if (!isAuthenticated()) return null;

  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[var(--gc-border)]">
        <div className="min-w-0">
          <h1 className="font-anton text-[clamp(32px,4.8vw,48px)] leading-[0.95] tracking-[0.01em] text-[var(--gc-text)]">Teams & Players</h1>
          <p className="text-[14px] text-[var(--gc-text-2)] mt-2 max-w-2xl">Add teams once with logo, captain and squad. Pick them while creating a match instead of typing names every time.</p>
        </div>
        <button className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-semibold text-sm transition-all hover:opacity-90" onClick={() => router.push('/admin')}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6"/></svg>
          Back to admin
        </button>
      </header>

      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}

      <div className="flex flex-col gap-5">
        {/* Create team */}
        <AdminCard title="Add New Team">
          <form onSubmit={createTeam} className="flex flex-col gap-3">
            <input className={inputCls} placeholder="Team name" value={name} onChange={e => setName(e.target.value)} />
            <input className={inputCls} placeholder="Captain name" value={captain} onChange={e => setCaptain(e.target.value)} />
            <label className="flex items-center gap-2 cursor-pointer group">
              <div className="w-12 h-12 rounded-xl bg-[var(--gc-glass-field)] border border-[var(--gc-border)] group-hover:border-[var(--gc-ochre)]/50 overflow-hidden flex items-center justify-center flex-shrink-0 transition-all">
                {logoPreview ? <img src={logoPreview} alt="logo" className="w-full h-full object-contain p-1" /> : <span className="text-[10px] text-[var(--gc-text-3)]">🏏</span>}
              </div>
              <span className="text-[var(--gc-text-3)] text-xs group-hover:text-[var(--gc-text)]">Team logo</span>
              <input type="file" accept="image/*" className="hidden" onChange={e => {
                const f = e.target.files?.[0];
                if (!f) return;
                setLogoFile(f);
                setLogoPreview(URL.createObjectURL(f));
              }} />
            </label>

            <div className="flex flex-col gap-2">
              <label className="text-[var(--gc-text-3)] text-[10px] uppercase tracking-wider">Squad players</label>
              <div className="flex gap-2">
                <input className={inputCls} placeholder="Player name" value={squadInput} onChange={e => setSquadInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && addSquadPlayer()} />
                <button type="button" onClick={addSquadPlayer} className="px-3 py-2.5 rounded-xl border border-[var(--gc-border)] text-[var(--gc-text)] text-xs font-medium transition-all hover:bg-[var(--gc-raised)]">Add</button>
              </div>
              <div className="flex flex-wrap gap-2">
                {squad.map((p, i) => (
                  <span key={i} className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] text-xs flex-shrink-0">
                    {p}
                    <button type="button" onClick={() => removeSquadPlayer(p)} className="ml-1 text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)]">×</button>
                  </span>
                ))}
                {squad.length === 0 && <span className="text-[var(--gc-text-3)] text-xs">No players added yet</span>}
              </div>
            </div>
            <button type="submit" disabled={creating || !name} className="w-full py-2.5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-85 text-[var(--gc-bg)] font-bold text-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed">
              {creating ? 'Creating...' : '+ Create Team'}
            </button>
          </form>
        </AdminCard>

        {/* Teams list */}
        <AdminCard title="All Teams">
          {loading ? (
            <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" /></div>
          ) : teams.length === 0 ? (
            <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">No teams yet. Add one above.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--gc-border)]">
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Logo</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Team</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Captain</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Squad</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {teams.map((t, i) => (
                    <tr key={t.id} className="border-b border-[var(--gc-border)]/50 hover:bg-[var(--gc-raised)]/30 transition-colors">
                      <td className="py-3">
                        <div className="w-10 h-10 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-bg)] grid place-items-center text-[9px] font-black flex-shrink-0 overflow-hidden">
                          {t.logo_url ? <img src={t.logo_url} alt="" className="w-full h-full object-contain" /> : <span>{t.name[0]?.toUpperCase()}</span>}
                        </div>
                      </td>
                      <td className="py-3 text-[var(--gc-text)] font-medium">{t.name}</td>
                      <td className="py-3 text-[var(--gc-text-2)] text-sm">{t.captain}</td>
                      <td className="py-3 text-[var(--gc-text-2)] text-sm">
                        <div className="flex flex-wrap gap-1">
                          {t.squad.slice(0, 4).map((p, j) => (
                            <span key={j} className="text-[10px] text-[var(--gc-text-3)] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded px-1.5 py-0.5">{p}</span>
                          ))}
                          {t.squad.length > 4 && <span className="text-[10px] text-[var(--gc-text-3)]">+{t.squad.length - 4} more</span>}
                        </div>
                      </td>
                      <td className="py-3 text-[var(--gc-text-3)] text-[11px]">{new Date(t.created_at).toLocaleDateString()}</td>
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
