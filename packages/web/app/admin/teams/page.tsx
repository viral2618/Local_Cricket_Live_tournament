'use client';

import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { AdminCard, AdminSubHeader, inputCls, useAdminGuard } from '@/components/AdminShared';
import PlayerSheet, { MAX_TEAM_PLAYERS } from '@/components/PlayerSheet';

interface Team {
  id: string;
  name: string;
  short_name?: string;
  captain: string;
  logo_url?: string | null;
  squad: string[];
  created_at: string;
}

export default function TeamsPage() {
  const { token, isAdmin } = useAdminGuard();
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');

  // Form state (shared cleanly between Add and Edit modes)
  const formRef = useRef<HTMLDivElement>(null);
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [captain, setCaptain] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState('');
  const [removeLogo, setRemoveLogo] = useState(false);
  const [squad, setSquad] = useState<string[]>(['', '', '']);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    loadTeams();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  useEffect(() => {
    return () => {
      if (logoPreview.startsWith('blob:')) {
        try { URL.revokeObjectURL(logoPreview); } catch {}
      }
    };
  }, [logoPreview]);

  async function loadTeams() {
    setLoading(true);
    try {
      const data = await apiFetch('/api/admin/teams', { cache: 'no-store' }, token || undefined);
      setTeams(Array.isArray(data) ? data : []);
    } catch {
      setErr('Failed to load teams');
    } finally {
      setLoading(false);
    }
  }

  function resetForm() {
    setEditingTeamId(null);
    setName('');
    setCaptain('');
    setLogoFile(null);
    if (logoPreview.startsWith('blob:')) {
      try { URL.revokeObjectURL(logoPreview); } catch {}
    }
    setLogoPreview('');
    setRemoveLogo(false);
    setSquad(['', '', '']);
    setErr('');
  }

  function startEditTeam(t: Team) {
    setErr('');
    setNotice('');
    setConfirmDeleteId(null);
    setEditingTeamId(t.id);
    setName(t.name || '');
    setCaptain(t.captain || '');
    setLogoFile(null);
    if (logoPreview.startsWith('blob:')) {
      try { URL.revokeObjectURL(logoPreview); } catch {}
    }
    setLogoPreview(t.logo_url || '');
    setRemoveLogo(false);
    const existingSquad = Array.isArray(t.squad) ? t.squad.slice(0, MAX_TEAM_PLAYERS) : [];
    setSquad(existingSquad.length > 0 ? existingSquad : ['', '', '']);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function handleSaveTeam(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setNotice('');
    setSaving(true);
    const API = process.env.NEXT_PUBLIC_API_URL || '';
    let tempLogoPublicId = '';
    try {
      if (logoFile) {
        const form = new FormData();
        form.append('logo', logoFile);
        const res = await fetch(`${API}/api/admin/teams/upload-logo`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Logo upload failed');
        tempLogoPublicId = json.temp_public_id || '';
      }

      const cleanedSquad = squad.map((p) => p.trim()).filter(Boolean).slice(0, MAX_TEAM_PLAYERS);
      const effectiveCaptain = captain.trim() || cleanedSquad[0] || '';
      const finalSquad =
        effectiveCaptain &&
        !cleanedSquad.includes(effectiveCaptain) &&
        cleanedSquad.length < MAX_TEAM_PLAYERS
          ? [effectiveCaptain, ...cleanedSquad]
          : cleanedSquad;

      if (editingTeamId) {
        const payload: Record<string, any> = {
          name: name.trim(),
          captain: effectiveCaptain,
          squad: finalSquad,
        };
        if (tempLogoPublicId) payload.temp_logo_public_id = tempLogoPublicId;
        else if (removeLogo) payload.logo_url = null;

        const updated = await apiFetch(
          `/api/admin/teams/${editingTeamId}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload),
          },
          token || undefined
        );
        setTeams((prev) => prev.map((t) => (t.id === editingTeamId ? updated : t)));
        setNotice(`Updated "${updated?.name || name.trim()}".`);
        resetForm();
      } else {
        await apiFetch(
          '/api/admin/teams',
          {
            method: 'POST',
            body: JSON.stringify({
              name: name.trim(),
              captain: effectiveCaptain,
              temp_logo_public_id: tempLogoPublicId || undefined,
              squad: finalSquad,
            }),
          },
          token || undefined
        );
        setNotice(`Saved "${name.trim()}".`);
        resetForm();
        await loadTeams();
      }
    } catch (e: any) {
      if (tempLogoPublicId) {
        void fetch(`${API}/api/admin/teams/discard-temp-logo`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ temp_public_id: tempLogoPublicId }),
        }).catch(() => {});
      }
      setErr(e?.message || 'Could not save team.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteTeam(teamId: string) {
    setErr('');
    setNotice('');
    setDeletingId(teamId);
    try {
      await apiFetch(`/api/admin/teams/${teamId}`, { method: 'DELETE' }, token || undefined);
      setTeams((prev) => prev.filter((t) => t.id !== teamId));
      if (editingTeamId === teamId) resetForm();
      setConfirmDeleteId(null);
      setNotice('Team removed.');
    } catch (e: any) {
      setErr(e?.message || 'Could not delete team.');
    } finally {
      setDeletingId(null);
    }
  }

  if (!isAdmin) return null;

  const editingTeam = editingTeamId ? teams.find((t) => t.id === editingTeamId) || null : null;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-7 flex flex-col gap-5 sm:gap-6">
      <AdminSubHeader
        title="Teams & Players"
        subtitle="Add teams once with logo, captain and up to 11 players. Click any team below to select and edit its name, logo, captain or squad anytime."
      />

      {notice && (
        <div className="px-4 py-3 rounded-xl border border-[var(--gc-green)]/25 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] text-sm">
          {notice}
        </div>
      )}
      {err && (
        <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">
          {err}
        </div>
      )}

      <div className="flex flex-col gap-5">
        {/* Create / Edit team form */}
        <div ref={formRef} className="scroll-mt-20">
          <AdminCard
            title={editingTeam ? `Edit Team · ${editingTeam.name}` : 'Add New Team'}
            action={
              editingTeam ? (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-semibold text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors"
                >
                  Cancel edit
                </button>
              ) : undefined
            }
          >
            <form onSubmit={handleSaveTeam} className="flex flex-col gap-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  className={inputCls}
                  placeholder="Team name (e.g. Royal XI)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <input
                  className={inputCls}
                  placeholder="Captain name (or tap C in sheet)"
                  value={captain}
                  onChange={(e) => setCaptain(e.target.value)}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 cursor-pointer group w-fit">
                  <div className="w-12 h-12 rounded-xl bg-[var(--gc-glass-field)] border border-[var(--gc-border)] group-hover:border-[var(--gc-ochre)]/50 overflow-hidden flex items-center justify-center flex-shrink-0 transition-all">
                    {logoPreview ? (
                      <img src={logoPreview} alt="logo" className="w-full h-full object-contain p-1" />
                    ) : (
                      <span className="text-[10px] text-[var(--gc-text-3)]">Logo</span>
                    )}
                  </div>
                  <span className="text-[var(--gc-text-3)] text-xs group-hover:text-[var(--gc-text)]">
                    {logoPreview ? 'Replace team logo' : 'Upload team logo (optional)'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.currentTarget.value = '';
                      if (!f) return;
                      if (logoPreview.startsWith('blob:')) {
                        try { URL.revokeObjectURL(logoPreview); } catch {}
                      }
                      setRemoveLogo(false);
                      setLogoFile(f);
                      setLogoPreview(URL.createObjectURL(f));
                    }}
                  />
                </label>
                {logoPreview && (
                  <button
                    type="button"
                    onClick={() => {
                      if (logoPreview.startsWith('blob:')) {
                        try { URL.revokeObjectURL(logoPreview); } catch {}
                      }
                      setLogoFile(null);
                      setLogoPreview('');
                      setRemoveLogo(true);
                    }}
                    className="text-xs font-semibold text-[var(--gc-live-ink)] hover:underline"
                  >
                    Remove logo
                  </button>
                )}
              </div>

              <PlayerSheet
                label="Playing Squad (up to 11 players)"
                accent="ochre"
                players={squad}
                onChange={setSquad}
                captain={captain}
                onCaptainChange={setCaptain}
                maxPlayers={MAX_TEAM_PLAYERS}
              />

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="submit"
                  disabled={saving || !name.trim()}
                  className="w-full sm:w-auto min-h-[42px] px-5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-90 text-[var(--gc-bg)] font-semibold text-sm transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {saving
                    ? editingTeam
                      ? 'Saving changes…'
                      : 'Creating…'
                    : editingTeam
                      ? 'Save Changes'
                      : '+ Save Team'}
                </button>
                {editingTeam && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="w-full sm:w-auto min-h-[42px] px-4 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] text-sm font-semibold transition-colors"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          </AdminCard>
        </div>

        {/* Teams list — click row or Edit button to select and edit */}
        <AdminCard title={`All Teams (${teams.length})`}>
          {loading ? (
            <div className="flex justify-center py-12">
              <div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" />
            </div>
          ) : teams.length === 0 ? (
            <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">
              No teams yet. Add one above.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--gc-border)]">
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Logo</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Team</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Captain</th>
                    <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Squad</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {teams.map((t) => {
                    const isSelected = editingTeamId === t.id;
                    const confirming = confirmDeleteId === t.id;
                    return (
                      <tr
                        key={t.id}
                        onClick={() => startEditTeam(t)}
                        className={`border-b border-[var(--gc-border)]/50 cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[var(--gc-ochre-tint)]/60'
                            : 'hover:bg-[var(--gc-raised)]/30'
                        }`}
                      >
                        <td className="py-3 pr-4">
                          <div className="w-10 h-10 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-bg)] grid place-items-center text-[11px] font-bold shrink-0 overflow-hidden">
                            {t.logo_url ? (
                              <img src={t.logo_url} alt="" className="w-full h-full object-contain" />
                            ) : (
                              <span>{t.name[0]?.toUpperCase()}</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-[var(--gc-text)] font-medium whitespace-nowrap">
                          {t.name}
                          {isSelected && (
                            <span className="ml-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--gc-ochre-ink)]">
                              Editing
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm whitespace-nowrap">
                          {t.captain || '—'}
                        </td>
                        <td className="py-3 pr-4 text-[var(--gc-text-2)] text-xs min-w-[180px]">
                          <span>{(t.squad || []).slice(0, 4).join(', ')}</span>
                          {(t.squad || []).length > 4 && (
                            <span className="text-[var(--gc-text-3)] tabular-nums">
                              {' '}+{t.squad.length - 4} more
                            </span>
                          )}
                        </td>
                        <td
                          className="py-3 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => startEditTeam(t)}
                              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                                isSelected
                                  ? 'border-[var(--gc-ochre)] bg-[var(--gc-ochre)] text-[var(--gc-bg)]'
                                  : 'border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text)] hover:border-[var(--gc-ochre)]'
                              }`}
                            >
                              {isSelected ? 'Editing' : 'Edit'}
                            </button>
                            {confirming ? (
                              <>
                                <button
                                  type="button"
                                  disabled={deletingId === t.id}
                                  onClick={() => handleDeleteTeam(t.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-[var(--gc-live)] text-white text-xs font-bold disabled:opacity-50"
                                >
                                  {deletingId === t.id ? 'Deleting…' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1.5 rounded-lg border border-[var(--gc-border)] text-xs text-[var(--gc-text-3)]"
                                >
                                  No
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(t.id)}
                                className="px-2.5 py-1.5 rounded-lg border border-[var(--gc-border)] text-xs font-semibold text-[var(--gc-live-ink)] hover:bg-[var(--gc-live-tint)] transition-colors"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </AdminCard>
      </div>
    </div>
  );
}
