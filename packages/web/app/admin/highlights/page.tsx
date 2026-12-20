'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { AdminCard, AdminSubHeader, useAdminGuard } from '@/components/AdminShared';

interface HighlightClip { id: string; match_id: string; match_title?: string; type: string; label: string; ytVideoId?: string; ytSeconds?: number; batter?: string; pinned: boolean; created_at: string; }

export default function HighlightsLibraryPage() {
  const { token, isAdmin } = useAdminGuard();
  const [clips, setClips] = useState<HighlightClip[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [confirmId, setConfirmId] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    loadClips();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  async function loadClips() {
    setLoading(true);
    try {
      const data = await apiFetch('/api/admin/highlights', {}, token || undefined);
      setClips(Array.isArray(data) ? data : []);
    } catch { setErr('Failed to load clips'); }
    finally { setLoading(false); }
  }

  async function togglePin(id: string, current: boolean) {
    try {
      await apiFetch('/api/admin/highlights/' + id, { method: 'PATCH', body: JSON.stringify({ pinned: !current }) }, token || undefined);
      loadClips();
    } catch (e: any) { setErr(e.message); }
  }

  async function removeClip(id: string) {
    if (confirmId !== id) { setConfirmId(id); return; }
    setConfirmId('');
    try {
      await apiFetch('/api/admin/highlights/' + id, { method: 'DELETE' }, token || undefined);
      loadClips();
    } catch (e: any) { setErr(e.message); }
  }

  function fmtTime(s?: number) {
    if (s == null) return '-';
    const safe = Math.max(0, Math.floor(s));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const sec = safe % 60;
    return (h > 0 ? `${h}:` : '') + `${String(m).padStart(h > 0 ? 2 : 1, '0')}:${String(sec).padStart(2, '0')}`;
  }

  if (!isAdmin) return null;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-7 flex flex-col gap-5 sm:gap-6">
      <AdminSubHeader
        title="Highlights Library"
        subtitle="Review auto clips from YouTube tracker, trim, pin best ones on home page."
      />

      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}

      <div className="flex flex-col gap-5">
        <AdminCard title="All Highlight Clips">
          {loading ? (
            <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" /></div>
          ) : clips.length === 0 ? (
            <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">No clips yet. Record highlights from the Score tab first.</div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {clips.map((c) => {
                const typeCfg: Record<string, { color: string; label: string }> = {
                  '4': { color: 'var(--gc-green-ink)', label: 'FOUR' },
                  '6': { color: 'var(--gc-ochre-ink)', label: 'SIX' },
                  'W': { color: 'var(--gc-live-ink)', label: 'WICKET' },
                  'NB': { color: 'var(--gc-maroon-ink)', label: 'NO-BALL' },
                  'WD': { color: 'var(--gc-text-2)', label: 'WIDE' },
                };
                const cfg = typeCfg[c.type] || { color: 'var(--gc-text-2)', label: c.type };
                const labelText = c.batter ? c.batter + ' • ' + cfg.label : cfg.label;
                const ytUrl = c.ytVideoId ? 'https://www.youtube.com/watch?v=' + c.ytVideoId + '&t=' + String(c.ytSeconds ?? 0) : '';
                const confirming = confirmId === c.id;
                return (
                  <div key={c.id} className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className={c.pinned ? 'w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black border bg-[var(--gc-ochre)] border-transparent text-[var(--gc-bg)] shrink-0' : 'w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black border bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-3)] shrink-0'}>{c.type}</span>
                        <span className="text-xs font-semibold text-[var(--gc-text)] truncate max-w-[120px]">{c.label}</span>
                        {c.pinned && <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--gc-green-ink)]">Pinned</span>}
                      </div>
                      <button onClick={() => togglePin(c.id, c.pinned)} title={c.pinned ? 'Unpin clip' : 'Pin clip'} className="min-w-[36px] min-h-[36px] rounded-lg border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-3)] hover:text-[var(--gc-ochre-ink)] flex items-center justify-center transition-colors shrink-0">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>
                      </button>
                    </div>
                    <div className="flex flex-col gap-1">
                      <p className="text-[var(--gc-text-2)] text-sm font-medium">{labelText}</p>
                      <p className="text-[var(--gc-text-3)] text-xs truncate">{c.match_title || 'Match'}</p>
                      <p className="text-[var(--gc-text-3)] text-xs tabular-nums">{fmtTime(c.ytSeconds)}</p>
                    </div>
                    <div className="mt-auto pt-2 flex gap-2">
                      {c.ytVideoId && (
                        <a href={ytUrl} target="_blank" rel="noreferrer" className="flex-1 min-h-[38px] inline-flex items-center justify-center rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] text-xs text-center transition-all hover:bg-[var(--gc-raised)]">Open on YouTube</a>
                      )}
                      <button
                        onClick={() => removeClip(c.id)}
                        onBlur={() => setConfirmId('')}
                        className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-medium flex items-center justify-center transition-colors ${confirming ? 'border-[var(--gc-live)]/40 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)]' : 'border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)]'}`}
                      >
                        {confirming ? 'Confirm?' : (
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
                        )}
                      </button>
                    </div>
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
