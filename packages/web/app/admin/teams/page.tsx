'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { AdminCard, AdminSubHeader, inputCls, useAdminGuard } from '@/components/AdminShared';
import PlayerSheet, { MAX_TEAM_PLAYERS } from '@/components/PlayerSheet';

interface Team { id: string; name: string; captain: string; logo_url?: string; squad: string[]; created_at: string; }

export default function TeamsPage() {
  const { token, isAdmin } = useAdminGuard();
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const [name, setName] = useState('');
  const [captain, setCaptain] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState('');
  const [squad, setSquad] = useState<string[]>(['', '', '']);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    loadTeams();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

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
    const API = process.env.NEXT_PUBLIC_API_URL || '';
    let tempLogoPublicId = '';
    try {
      if (logoFile) {
        const form = new FormData(); form.append('logo', logoFile);
        const res = await fetch(`${API}/api/admin/teams/upload-logo`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Logo upload failed');
        tempLogoPublicId = json.temp_public_id || '';
      }
      const cleanedSquad = squad.map(p => p.trim()).filter(Boolean).slice(0, MAX_TEAM_PLAYERS);
      const effectiveCaptain = captain.trim() || cleanedSquad[0] || '';
      const finalSquad = effectiveCaptain && !cleanedSquad.includes(effectiveCaptain) && cleanedSquad.length < MAX_TEAM_PLAYERS
        ? [effectiveCaptain, ...cleanedSquad]
        : cleanedSquad;
      await apiFetch('/api/admin/teams', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          captain: effectiveCaptain,
          temp_logo_public_id: tempLogoPublicId || undefined,
          squad: finalSquad,
        }),
      }, token || undefined);
      setName(''); setCaptain(''); setLogoFile(null);
      if (logoPreview.startsWith('blob:')) { try { URL.revokeObjectURL(logoPreview); } catch {} }
      setLogoPreview(''); setSquad(['', '', '']);
      setCreating(false);
      loadTeams();
    } catch (e: any) {
      if (tempLogoPublicId) {
        void fetch(`${API}/api/admin/teams/discard-temp-logo`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ temp_public_id: tempLogoPublicId }),
        }).catch(() => {});
      }
      setErr(e.message);
      setCreating(false);
    }
  }

  if (!isAdmin) return null;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-7 flex flex-col gap-5 sm:gap-6">
      <AdminSubHeader
        title="Teams & Players"
        subtitle="Add teams once with logo, captain and up to 11 players in a clean sheet. Selecting a captain when creating a match auto-assigns their entire squad."
      />

      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}

      <div className="flex flex-col gap-5">
        {/* Create team */}
        <AdminCard title="Add New Team">
          <form onSubmit={createTeam} className="flex flex-col gap-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <input className={inputCls} placeholder="Team name (e.g. Royal XI)" value={name} onChange={e => setName(e.target.value)} />
              <input className={inputCls} placeholder="Captain name (or tap C in sheet)" value={captain} onChange={e => setCaptain(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 cursor-pointer group w-fit">
              <div className="w-12 h-12 rounded-xl bg-[var(--gc-glass-field)] border border-[var(--gc-border)] group-hover:border-[var(--gc-ochre)]/50 overflow-hidden flex items-center justify-center flex-shrink-0 transition-all">
                {logoPreview ? <img src={logoPreview} alt="logo" className="w-full h-full object-contain p-1" /> : <span className="text-[10px] text-[var(--gc-text-3)]">Logo</span>}
              </div>
              <span className="text-[var(--gc-text-3)] text-xs group-hover:text-[var(--gc-text)]">Upload team logo (optional)</span>
              <input type="file" accept="image/*" className="hidden" onChange={e => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (logoPreview.startsWith('blob:')) { try { URL.revokeObjectURL(logoPreview); } catch {} }
                setLogoFile(f);
                setLogoPreview(URL.createObjectURL(f));
              }} />
            </label>

            <PlayerSheet
              label="Playing Squad (up to 11 players)"
              accent="ochre"
              players={squad}
              onChange={setSquad}
              captain={captain}
              onCaptainChange={setCaptain}
              maxPlayers={MAX_TEAM_PLAYERS}
            />

            <button type="submit" disabled={creating || !name.trim()} className="w-full sm:w-auto sm:self-start min-h-[42px] px-5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-90 text-[var(--gc-bg)] font-semibold text-sm transition-opacity disabled:opacity-40 disabled:cursor-not-allowed">
              {creating ? 'Creating…' : '+ Save Team'}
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
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Logo</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Team</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Captain</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Squad</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase text-right whitespace-nowrap">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {teams.map((t) => (
                    <tr key={t.id} className="border-b border-[var(--gc-border)]/50 hover:bg-[var(--gc-raised)]/30 transition-colors">
                      <td className="py-3 pr-4">
                        <div className="w-10 h-10 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-bg)] grid place-items-center text-[11px] font-bold shrink-0 overflow-hidden">
                          {t.logo_url ? <img src={t.logo_url} alt="" className="w-full h-full object-contain" /> : <span>{t.name[0]?.toUpperCase()}</span>}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-[var(--gc-text)] font-medium whitespace-nowrap">{t.name}</td>
                      <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm whitespace-nowrap">{t.captain || '—'}</td>
                      <td className="py-3 pr-4 text-[var(--gc-text-2)] text-xs min-w-[180px]">
                        <span>{t.squad.slice(0, 4).join(', ')}</span>
                        {t.squad.length > 4 && <span className="text-[var(--gc-text-3)] tabular-nums"> +{t.squad.length - 4} more</span>}
                      </td>
                      <td className="py-3 text-right text-[var(--gc-text-3)] text-xs tabular-nums whitespace-nowrap">{new Date(t.created_at).toLocaleDateString()}</td>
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
