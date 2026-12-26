'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { AdminCard, AdminSubHeader, useAdminGuard } from '@/components/AdminShared';
import HighlightCapsuleCard from '@/components/HighlightCapsuleCard';

interface HighlightClip { id: string; match_id: string; match_title?: string; type: string; label: string; ytVideoId?: string; ytSeconds?: number; batter?: string; pinned: boolean; created_at: string; }

interface InfraSummary {
  cloudinaryEnabled: boolean;
  clipperMode: string;
  usage: {
    available: boolean;
    source: string;
    storageBytes: number | null;
    bandwidthBytes: number | null;
    transformations: number | null;
    creditsUsed: number | null;
    creditsLimit: number | null;
    alerts: string[];
    error?: string;
  };
  assets: { total: number; ready: number; fallback: number; published: number };
  jobs: { pending: number; processing: number; ready: number; failed: number; fallback: number; uploadFailures: number };
  monetization: { activeCreators: number; paidSubscriptions: number; revenueInr: number; creditTxCount: number };
  moderation: { openReports: number };
}

function fmtBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return 'N/A';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function HighlightsLibraryPage() {
  const { token, isAdmin } = useAdminGuard();
  const [tab, setTab] = useState<'library' | 'infra'>('library');
  const [clips, setClips] = useState<HighlightClip[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmId, setConfirmId] = useState('');

  const [infra, setInfra] = useState<InfraSummary | null>(null);
  const [jobs, setJobs] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [orphans, setOrphans] = useState<Array<{ publicId: string; bytes: number; createdAt: string }> | null>(null);
  const [infraLoading, setInfraLoading] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    loadClips();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin || tab !== 'infra') return;
    void loadInfra();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, tab]);

  async function loadClips() {
    setLoading(true);
    try {
      const data = await apiFetch('/api/admin/highlights', {}, token || undefined);
      setClips(Array.isArray(data) ? data : []);
    } catch { setErr('Failed to load clips'); }
    finally { setLoading(false); }
  }

  async function loadInfra() {
    setInfraLoading(true);
    setErr('');
    try {
      const [infraRes, jobsRes, repRes] = await Promise.all([
        apiFetch('/api/admin/highlights/infrastructure', {}, token || undefined),
        apiFetch('/api/admin/highlights/jobs?limit=30', {}, token || undefined),
        apiFetch('/api/admin/highlights/reports', {}, token || undefined),
      ]);
      setInfra(infraRes || null);
      setJobs(Array.isArray(jobsRes?.jobs) ? jobsRes.jobs : []);
      setReports(Array.isArray(repRes?.reports) ? repRes.reports : []);
    } catch (e: any) {
      setErr(e?.message || 'Failed to load video infrastructure status');
    } finally {
      setInfraLoading(false);
    }
  }

  async function retryJob(jobId: string) {
    setErr('');
    setNotice('');
    try {
      await apiFetch(`/api/admin/highlights/jobs/${encodeURIComponent(jobId)}/retry`, { method: 'POST' }, token || undefined);
      setNotice('Job queued for retry.');
      void loadInfra();
    } catch (e: any) {
      setErr(e?.message || 'Failed to retry job.');
    }
  }

  async function scanOrphans() {
    setErr('');
    setNotice('');
    try {
      const res = await apiFetch('/api/admin/highlights/orphans', {}, token || undefined);
      setOrphans(Array.isArray(res?.orphans) ? res.orphans : []);
    } catch (e: any) {
      setErr(e?.message || 'Orphan scan unavailable (check Cloudinary configuration).');
    }
  }

  async function moderateReport(id: string, status: 'dismissed' | 'removed') {
    setErr('');
    setNotice('');
    try {
      await apiFetch(`/api/admin/highlights/reports/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }, token || undefined);
      setNotice(status === 'removed' ? 'Content hidden and report resolved.' : 'Report dismissed.');
      void loadInfra();
    } catch (e: any) {
      setErr(e?.message || 'Could not update report.');
    }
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
        subtitle="Review clips, monitor Cloudinary video storage, retry jobs, and moderate reported reels."
      />

      <div className="flex items-center gap-2 border-b border-[var(--gc-border)] pb-3">
        <button
          type="button"
          onClick={() => setTab('library')}
          className={`min-h-[36px] px-4 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${tab === 'library' ? 'bg-[var(--gc-ochre)] text-[#111524]' : 'bg-[var(--gc-surface)] border border-[var(--gc-border)] text-[var(--gc-text-2)]'}`}
        >
          Clips Library
        </button>
        <button
          type="button"
          onClick={() => setTab('infra')}
          className={`min-h-[36px] px-4 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${tab === 'infra' ? 'bg-[var(--gc-ochre)] text-[#111524]' : 'bg-[var(--gc-surface)] border border-[var(--gc-border)] text-[var(--gc-text-2)]'}`}
        >
          Video Infrastructure
        </button>
      </div>

      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}
      {notice && <div className="px-4 py-3 rounded-xl border border-[var(--gc-green)]/25 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] text-sm">{notice}</div>}

      {tab === 'library' ? (
        <div className="flex flex-col gap-5">
          <AdminCard title="All Highlight Clips">
            {loading ? (
              <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" /></div>
            ) : clips.length === 0 ? (
              <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">No clips yet. Record highlights from the Score tab first.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {clips.map((c) => {
                  const ytUrl = c.ytVideoId ? 'https://www.youtube.com/watch?v=' + c.ytVideoId + '&t=' + String(c.ytSeconds ?? 0) : '';
                  const confirming = confirmId === c.id;
                  return (
                    <div key={c.id} className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-3.5 flex flex-col gap-3">
                      <HighlightCapsuleCard
                        type={c.type}
                        label={c.label}
                        batter={c.batter}
                        ytSeconds={c.ytSeconds}
                        matchTitle={c.match_title}
                        playable={Boolean(c.ytVideoId)}
                      />
                      <div className="flex items-center justify-between gap-3 px-1">
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <p className="text-[var(--gc-text)] text-xs font-semibold truncate">{c.label}</p>
                          <p className="text-[var(--gc-text-3)] text-xs truncate">
                            {c.match_title || 'Match'} · {fmtTime(c.ytSeconds)}{c.pinned ? ' · Pinned' : ''}
                          </p>
                        </div>
                        <button onClick={() => togglePin(c.id, c.pinned)} title={c.pinned ? 'Unpin clip' : 'Pin clip'} className={`min-w-[36px] min-h-[36px] rounded-lg border flex items-center justify-center transition-colors shrink-0 ${c.pinned ? 'border-[var(--gc-ochre)]/50 bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)]' : 'border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-3)] hover:text-[var(--gc-ochre-ink)]'}`}>
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>
                        </button>
                      </div>
                      <div className="mt-auto pt-1 flex gap-2">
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
      ) : (
        <div className="flex flex-col gap-5">
          <AdminCard title="Cloudinary & Pipeline Status">
            {infraLoading && !infra ? (
              <p className="text-xs text-[var(--gc-text-3)] py-6 text-center">Loading infrastructure metrics…</p>
            ) : infra ? (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-3">
                    <p className="text-[11px] text-[var(--gc-text-3)]">Cloudinary Storage (provider)</p>
                    <p className="text-base font-bold text-[var(--gc-text)] mt-1">{infra.usage.available ? fmtBytes(infra.usage.storageBytes) : 'Not configured'}</p>
                  </div>
                  <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-3">
                    <p className="text-[11px] text-[var(--gc-text-3)]">Bandwidth (provider)</p>
                    <p className="text-base font-bold text-[var(--gc-text)] mt-1">{infra.usage.available ? fmtBytes(infra.usage.bandwidthBytes) : 'Not configured'}</p>
                  </div>
                  <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-3">
                    <p className="text-[11px] text-[var(--gc-text-3)]">Assets (Ready / Total)</p>
                    <p className="text-base font-bold text-[var(--gc-text)] mt-1">{infra.assets.ready} / {infra.assets.total}</p>
                  </div>
                  <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-3">
                    <p className="text-[11px] text-[var(--gc-text-3)]">Revenue (Verified INR)</p>
                    <p className="text-base font-bold text-[var(--gc-text)] mt-1">₹{infra.monetization.revenueInr}</p>
                  </div>
                  <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-3">
                    <p className="text-[11px] text-[var(--gc-text-3)]">Pending / Failed Jobs</p>
                    <p className="text-base font-bold text-[var(--gc-text)] mt-1">{infra.jobs.pending} / {infra.jobs.failed}</p>
                  </div>
                  <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-3">
                    <p className="text-[11px] text-[var(--gc-text-3)]">Fallback / Upload Fails</p>
                    <p className="text-base font-bold text-[var(--gc-text)] mt-1">{infra.jobs.fallback} / {infra.jobs.uploadFailures}</p>
                  </div>
                  <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-3">
                    <p className="text-[11px] text-[var(--gc-text-3)]">Active Creators / Paid</p>
                    <p className="text-base font-bold text-[var(--gc-text)] mt-1">{infra.monetization.activeCreators} / {infra.monetization.paidSubscriptions}</p>
                  </div>
                  <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-3">
                    <p className="text-[11px] text-[var(--gc-text-3)]">Open Reports / Clipper Mode</p>
                    <p className="text-base font-bold text-[var(--gc-text)] mt-1">{infra.moderation.openReports} · {infra.clipperMode}</p>
                  </div>
                </div>
                {infra.usage.alerts.length > 0 && (
                  <div className="rounded-xl border border-[var(--gc-ochre)]/40 bg-[var(--gc-ochre-tint)] px-3 py-2 text-xs text-[var(--gc-ochre-ink)]">
                    {infra.usage.alerts.join(' · ')}
                  </div>
                )}
                {!infra.usage.available && infra.usage.error && (
                  <p className="text-xs text-[var(--gc-text-3)]">{infra.usage.error}</p>
                )}
                <div className="flex items-center gap-2">
                  <button type="button" onClick={loadInfra} className="min-h-[34px] px-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] text-xs font-medium cursor-pointer">
                    Refresh metrics
                  </button>
                  <button type="button" onClick={scanOrphans} className="min-h-[34px] px-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-surface)] text-xs font-medium cursor-pointer">
                    Scan orphaned assets
                  </button>
                </div>
                {orphans !== null && (
                  <p className="text-xs text-[var(--gc-text-2)]">
                    {orphans.length === 0 ? 'No orphaned Cloudinary assets found.' : `Found ${orphans.length} orphaned asset(s) missing DB references.`}
                  </p>
                )}
              </div>
            ) : null}
          </AdminCard>

          <AdminCard title="Processing Jobs">
            {jobs.length === 0 ? (
              <p className="text-xs text-[var(--gc-text-3)] py-4">No background clip jobs recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--gc-border)] text-[var(--gc-text-3)]">
                      <th className="py-2 pr-3">Clip</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Error</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--gc-border)]">
                    {jobs.map((j) => (
                      <tr key={j.id}>
                        <td className="py-2 pr-3 font-mono text-[11px] truncate max-w-[160px]">{j.clip_id}</td>
                        <td className="py-2 pr-3 font-semibold">{j.status}</td>
                        <td className="py-2 pr-3 text-[var(--gc-text-3)] truncate max-w-[200px]">{j.error_code || '-'}</td>
                        <td className="py-2 text-right">
                          {(j.status === 'FAILED' || j.status === 'FALLBACK') && (
                            <button type="button" onClick={() => retryJob(j.id)} className="px-2.5 py-1 rounded-lg border border-[var(--gc-border)] hover:bg-[var(--gc-raised)] text-[11px] cursor-pointer">
                              Retry
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </AdminCard>

          <AdminCard title="Reported Reels & Comments">
            {reports.length === 0 ? (
              <p className="text-xs text-[var(--gc-text-3)] py-4">No content reports in queue.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {reports.map((rep) => (
                  <div key={rep.id} className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--gc-text)]">{rep.target_type} · {rep.status}</p>
                      <p className="text-xs text-[var(--gc-text-2)] truncate">{rep.reason}</p>
                    </div>
                    {rep.status === 'open' && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button type="button" onClick={() => moderateReport(rep.id, 'dismissed')} className="px-2.5 py-1 rounded-lg border border-[var(--gc-border)] text-[11px] cursor-pointer">
                          Dismiss
                        </button>
                        <button type="button" onClick={() => moderateReport(rep.id, 'removed')} className="px-2.5 py-1 rounded-lg bg-[var(--gc-live)] text-white text-[11px] cursor-pointer">
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </AdminCard>
        </div>
      )}
    </div>
  );
}
