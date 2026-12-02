'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import { AdminCard } from '@/components/AdminShared';

interface HighlightClip { id: string; match_id: string; match_title?: string; type: string; label: string; ytVideoId?: string; ytSeconds?: number; batter?: string; pinned: boolean; created_at: string; }

export default function HighlightsLibraryPage() {
  const { token, isAuthenticated, _hasHydrated } = useAuthStore();
  const router = useRouter();
  const [clips, setClips] = useState<HighlightClip[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) { router.replace('/login'); return; }
    loadClips();
  }, [_hasHydrated]);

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
    if (!confirm('Remove this clip?')) return;
    try {
      await apiFetch('/api/admin/highlights/' + id, { method: 'DELETE' }, token || undefined);
      loadClips();
    } catch (e: any) { setErr(e.message); }
  }

  function fmtTime(s?: number) {
    if (s == null) return '-';
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  if (!_hasHydrated) return null;
  if (!isAuthenticated()) return null;

  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[var(--gc-border)]">
        <div className="min-w-0">
          <h1 className="font-anton text-[clamp(32px,4.8vw,48px)] leading-[0.95] tracking-[0.01em] text-[var(--gc-text)]">Highlights Library</h1>
          <p className="text-[14px] text-[var(--gc-text-2)] mt-2 max-w-2xl">Review auto clips from YouTube tracker, trim, pin best ones on home page.</p>
        </div>
        <button className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-semibold text-sm transition-all hover:opacity-90" onClick={() => router.push('/admin')}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6"/></svg>
          Back to admin
        </button>
      </header>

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
                return (
                  <div key={c.id} className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className={c.pinned ? 'w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black border bg-[var(--gc-ochre)] border-transparent text-[var(--gc-bg)]' : 'w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black border bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-3)]'}>{c.type}</span>
                        <span className="text-xs font-semibold text-[var(--gc-text)] truncate max-w-[120px]">{c.label}</span>
                        {c.pinned && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] border border-[var(--gc-green)]/20 ml-1">Pinned</span>}
                      </div>
                      <button onClick={() => togglePin(c.id, c.pinned)} className="w-7 h-7 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-3)] hover:text-[var(--gc-ochre-ink)] flex items-center justify-center transition-colors">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                      </button>
                    </div>
                    <div className="flex flex-col gap-2">
                      <p className="text-[var(--gc-text-2)] text-sm">{labelText}</p>
                      <p className="text-[var(--gc-text-3)] text-[11px]">{c.match_title || 'Match'}</p>
                      <p className="text-[var(--gc-text-3)] text-[10px] tabular-nums">⏱ {fmtTime(c.ytSeconds)}</p>
                    </div>
                    <div className="mt-3 flex gap-2">
                      {c.ytVideoId && (
                        <a href={ytUrl} target="_blank" rel="noreferrer" className="flex-1 py-2 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] text-xs text-center transition-all hover:bg-[var(--gc-raised)]">Open on YouTube</a>
                      )}
                      <button onClick={() => removeClip(c.id)} className="w-8 h-8 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)] flex items-center justify-center transition-colors">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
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
