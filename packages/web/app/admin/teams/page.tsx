'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { AdminAlerts, AdminCard, AdminSubHeader, inputCls, useAdminGuard } from '@/components/AdminShared';
import SquadEditor from '@/components/SquadEditor';

interface Team {
  id: string;
  name: string;
  captain: string;
  logo_url?: string;
  squad: string[];
  created_at: string;
}

export default function TeamsPage() {
  const { token, isAdmin } = useAdminGuard();
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Create form
  const [name, setName] = useState('');
  const [captain, setCaptain] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState('');
  const [squad, setSquad] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  // Edit state
  const [editingId, setEditingId] = useState('');
  const [editName, setEditName] = useState('');
  const [editCaptain, setEditCaptain] = useState('');
  const [editSquad, setEditSquad] = useState<string[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete confirm
  const [confirmDelId, setConfirmDelId] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    loadTeams();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  async function loadTeams() {
    setLoading(true);
    try {
      const data = await apiFetch('/api/admin/teams', { cache: 'no-store' }, token || undefined);
      setTeams(Array.isArray(data) ? data : []);
    } catch { setErr('Failed to load teams'); }
    finally { setLoading(false); }
  }

  async function createTeam(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg(''); setCreating(true);
    try {
      const API = process.env.NEXT_PUBLIC_API_URL || '';
      let logoUrl = '';
      if (logoFile) {
        const form = new FormData();
        form.append('logo', logoFile);
        const res = await fetch(`${API}/api/admin/teams/upload-logo`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
        const json = await res.json();
        if (res.ok) logoUrl = json.logo_url || '';
      }
      await apiFetch('/api/admin/teams', {
        method: 'POST',
        body: JSON.stringify({ name, captain, logo_url: logoUrl || undefined, squad: squad.filter(Boolean) }),
      }, token || undefined);
      setName(''); setCaptain(''); setLogoFile(null); setLogoPreview(''); setSquad([]);
      setMsg('Team saved! Pick it directly in Match-Day Studio to auto-fill logos and Playing XI.');
      loadTeams();
    } catch (e: any) { setErr(e.message); }
    finally { setCreating(false); }
  }

  function startEdit(t: Team) {
    setEditingId(t.id);
    setEditName(t.name);
    setEditCaptain(t.captain || '');
    setEditSquad(Array.isArray(t.squad) ? [...t.squad] : []);
  }

  async function saveEdit(id: string) {
    setSavingEdit(true); setErr(''); setMsg('');
    try {
      await apiFetch(`/api/admin/teams/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editName, captain: editCaptain, squad: editSquad.filter(Boolean) }),
      }, token || undefined);
      setEditingId('');
      setMsg('Team updated. Past matches keep their original snapshot.');
      loadTeams();
    } catch (e: any) { setErr(e.message); }
    finally { setSavingEdit(false); }
  }

  async function deleteTeam(id: string) {
    if (confirmDelId !== id) { setConfirmDelId(id); return; }
    setConfirmDelId('');
    setErr(''); setMsg('');
    try {
      await apiFetch(`/api/admin/teams/${id}`, { method: 'DELETE' }, token || undefined);
      setMsg('Team deleted.');
      loadTeams();
    } catch (e: any) { setErr(e.message); }
  }

  if (!isAdmin) return null;

  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 flex flex-col gap-5">
      <AdminSubHeader
        title="Teams & Squads"
        subtitle="Save teams once with logo, captain, and Playing XI. Pick them while creating a match to snapshot squads in one click."
      />

      <AdminAlerts msg={msg} err={err} onClearMsg={() => setMsg('')} onClearErr={() => setErr('')} />

      <div className="flex flex-col gap-5">
        <AdminCard title="Add New Team">
          <form onSubmit={createTeam} className="flex flex-col gap-3.5">
            <div className="grid sm:grid-cols-2 gap-3">
              <input className={inputCls} placeholder="Team name (e.g. Andheri Strikers)" value={name} onChange={(e) => setName(e.target.value)} required />
              <input className={inputCls} placeholder="Captain name" value={captain} onChange={(e) => setCaptain(e.target.value)} />
            </div>

            <label className="flex items-center gap-3 cursor-pointer group w-fit">
              <div className="w-12 h-12 rounded-xl bg-[var(--gc-glass-field)] border border-[var(--gc-border)] group-hover:border-[var(--gc-ochre)]/50 overflow-hidden flex items-center justify-center shrink-0">
                {logoPreview ? <img src={logoPreview} alt="logo" className="w-full h-full object-contain p-1" /> : <span className="text-[10px] font-bold text-[var(--gc-text-3)]">Logo</span>}
              </div>
              <span className="text-[var(--gc-text-2)] text-xs group-hover:text-[var(--gc-text)]">Upload team logo (optional)</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setLogoFile(f);
                  setLogoPreview(URL.createObjectURL(f));
                }}
              />
            </label>

            <SquadEditor
              label="Playing XI / Squad"
              accent="green"
              players={squad}
              onChange={setSquad}
            />

            <button
              type="submit"
              disabled={creating || !name.trim()}
              className="w-full py-2.5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-90 text-[var(--gc-bg)] font-bold text-sm transition-all disabled:opacity-40"
            >
              {creating ? 'Saving Team…' : '+ Save Team'}
            </button>
          </form>
        </AdminCard>

        <AdminCard title={`Saved Teams (${teams.length})`}>
          {loading ? (
            <div className="flex justify-center py-12"><div className="w-7 h-7 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" /></div>
          ) : teams.length === 0 ? (
            <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">No teams yet. Add your first team above.</div>
          ) : (
            <div className="flex flex-col gap-3">
              {teams.map((t) => {
                const isEditing = editingId === t.id;
                const confirming = confirmDelId === t.id;
                return (
                  <div key={t.id} className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)]/40 p-4 flex flex-col gap-3">
                    {isEditing ? (
                      <div className="flex flex-col gap-3">
                        <div className="grid sm:grid-cols-2 gap-3">
                          <input className={inputCls} value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Team name" />
                          <input className={inputCls} value={editCaptain} onChange={(e) => setEditCaptain(e.target.value)} placeholder="Captain" />
                        </div>
                        <SquadEditor label={`Edit ${editName || 'Team'} Squad`} accent="ochre" players={editSquad} onChange={setEditSquad} />
                        <div className="flex items-center gap-2 justify-end">
                          <button type="button" onClick={() => setEditingId('')} className="px-3.5 py-2 rounded-xl border border-[var(--gc-border)] text-xs font-semibold text-[var(--gc-text-2)]">Cancel</button>
                          <button type="button" disabled={savingEdit || !editName.trim()} onClick={() => saveEdit(t.id)} className="px-4 py-2 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] text-xs font-bold disabled:opacity-40">
                            {savingEdit ? 'Saving…' : 'Save Changes'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-bg)] grid place-items-center text-xs font-black shrink-0 overflow-hidden">
                            {t.logo_url ? <img src={t.logo_url} alt="" className="w-full h-full object-contain p-1" /> : <span>{t.name.slice(0, 2).toUpperCase()}</span>}
                          </div>
                          <div className="min-w-0">
                            <p className="text-[var(--gc-text)] font-semibold text-sm truncate">{t.name}</p>
                            <p className="text-[var(--gc-text-3)] text-xs">
                              {t.captain ? `Captain: ${t.captain} · ` : ''}{t.squad?.length || 0} players
                            </p>
                            {t.squad?.length > 0 && (
                              <p className="text-[11.5px] text-[var(--gc-text-2)] mt-1 line-clamp-2">
                                {t.squad.join(', ')}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEdit(t)}
                            className="px-3 py-1.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-surface)] text-xs font-semibold text-[var(--gc-text)] hover:bg-[var(--gc-raised)]"
                          >
                            Edit Squad
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteTeam(t.id)}
                            onBlur={() => setConfirmDelId('')}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                              confirming
                                ? 'bg-[var(--gc-live-tint)] border-[var(--gc-live)]/40 text-[var(--gc-live-ink)]'
                                : 'border-[var(--gc-border)] bg-[var(--gc-surface)] text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)]'
                            }`}
                          >
                            {confirming ? 'Confirm?' : 'Delete'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </AdminCard>
      </div>
    </div>
  );
}
