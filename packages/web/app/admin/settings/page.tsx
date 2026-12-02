'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import { AdminCard, inputCls } from '@/components/AdminShared';

interface AuditLog { id: string; actor: string; action: string; target: string; detail?: string; created_at: string; }

export default function SettingsPage() {
  const { token, user, isAuthenticated, _hasHydrated } = useAuthStore();
  const router = useRouter();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const [brand, setBrand] = useState('Gullycast');
  const [defaultFormat, setDefaultFormat] = useState('T20');
  const [upiId, setUpiId] = useState('');
  const [upiPayee, setUpiPayee] = useState('Gullycast');
  const [upiQrUrl, setUpiQrUrl] = useState('');
  const [adPrice, setAdPrice] = useState(199);
  const [gcCut, setGcCut] = useState(50);
  const [saving, setSaving] = useState(false);
  const [qrUploading, setQrUploading] = useState(false);

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) { router.replace('/login'); return; }
    loadLogs();
    loadSettings();
  }, [_hasHydrated]);

  async function loadSettings() {
    try {
      const s = await apiFetch('/api/admin/settings', {}, token || undefined);
      if (!s) return;
      setBrand(s.brand || 'Gullycast');
      setDefaultFormat(s.default_format || 'T20');
      setUpiId(s.upi_id || '');
      setUpiPayee(s.upi_payee_name || 'Gullycast');
      setUpiQrUrl(s.upi_qr_url || '');
      setAdPrice(Number(s.ad_price_inr) || 199);
      setGcCut(Number(s.gullycast_cut_percent) || 50);
    } catch {}
  }

  async function loadLogs() {
    setLoading(true);
    try {
      const data = await apiFetch('/api/admin/audit-logs', {}, token || undefined);
      setLogs(Array.isArray(data) ? data : []);
    } catch { setErr('Failed to load audit log'); }
    finally { setLoading(false); }
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg(''); setSaving(true);
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          brand, default_format: defaultFormat, upi_id: upiId,
          upi_payee_name: upiPayee, ad_price_inr: adPrice, gullycast_cut_percent: gcCut,
        }),
      }, token || undefined);
      setMsg('Settings saved.');
    } catch (e: any) { setErr(e.message); }
    finally { setSaving(false); }
  }

  async function uploadQr(file: File) {
    setQrUploading(true); setErr(''); setMsg('');
    try {
      const fd = new FormData(); fd.append('qr', file);
      const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
      const res = await fetch(`${API}/api/admin/settings/upi-qr`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
      const json = await res.json(); if (!res.ok) throw new Error(json.error || 'Upload failed');
      setUpiQrUrl(json.upi_qr_url || '');
      setMsg('UPI QR updated.');
    } catch (e: any) { setErr(e.message); }
    finally { setQrUploading(false); }
  }

  if (!_hasHydrated) return null;
  if (!isAuthenticated()) return null;
  const sponsorShare = Math.max(0, adPrice - Math.round(adPrice * gcCut / 100));

  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[var(--gc-border)]">
        <div className="min-w-0">
          <h1 className="font-anton text-[clamp(32px,4.8vw,48px)] leading-[0.95] tracking-[0.01em] text-[var(--gc-text)]">Settings & Audit Log</h1>
          <p className="text-[14px] text-[var(--gc-text-2)] mt-2 max-w-2xl">Branding, ad payment QR, and audit trail.</p>
        </div>
        <button className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-semibold text-sm transition-all hover:opacity-90" onClick={() => router.push('/admin')}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6"/></svg>
          Back to admin
        </button>
      </header>

      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}
      {msg && <div className="px-4 py-3 rounded-xl border border-[var(--gc-green)]/25 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] text-sm">{msg}</div>}

      <div className="flex flex-col gap-5">
        <AdminCard title="App & Ad Payment Settings">
          <form onSubmit={saveSettings} className="flex flex-col gap-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5"><span className="text-[12px] text-[var(--gc-text-3)]">Brand name</span><input className={inputCls} value={brand} onChange={e => setBrand(e.target.value)} /></label>
              <label className="flex flex-col gap-1.5"><span className="text-[12px] text-[var(--gc-text-3)]">Default format</span>
                <select className={inputCls} value={defaultFormat} onChange={e => setDefaultFormat(e.target.value)}>
                  <option value="T20">T20 (20 overs)</option><option value="Box Cricket">Box Cricket</option><option value="Test">Test</option>
                </select>
              </label>
            </div>
            <div className="border-t border-[var(--gc-border)] pt-4">
              <p className="text-[13px] font-semibold text-[var(--gc-text)] mb-3">Sponsor ad payment (UPI QR)</p>
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5"><span className="text-[12px] text-[var(--gc-text-3)]">UPI ID</span><input className={inputCls} value={upiId} onChange={e => setUpiId(e.target.value)} placeholder="yourname@upi" /></label>
                <label className="flex flex-col gap-1.5"><span className="text-[12px] text-[var(--gc-text-3)]">Payee name</span><input className={inputCls} value={upiPayee} onChange={e => setUpiPayee(e.target.value)} placeholder="Gullycast" /></label>
                <label className="flex flex-col gap-1.5"><span className="text-[12px] text-[var(--gc-text-3)]">Ad price (₹)</span><input className={inputCls} type="number" min={49} max={9999} value={adPrice} onChange={e => setAdPrice(Number(e.target.value || 199))} /></label>
                <label className="flex flex-col gap-1.5"><span className="text-[12px] text-[var(--gc-text-3)]">Gullycast cut (%)</span><input className={inputCls} type="number" min={0} max={100} value={gcCut} onChange={e => setGcCut(Number(e.target.value || 50))} /></label>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-4">
                {upiQrUrl ? <img src={upiQrUrl} alt="UPI QR" className="w-28 h-28 rounded-xl border border-[var(--gc-border)] bg-white object-contain p-2" /> : <div className="w-28 h-28 rounded-xl border border-dashed border-[var(--gc-border)] grid place-items-center text-[11px] text-[var(--gc-text-3)]">No QR</div>}
                <div className="flex flex-col gap-2">
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[13px] cursor-pointer hover:bg-[var(--gc-raised)]">
                    <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) uploadQr(f); e.currentTarget.value=''; }} />
                    {qrUploading ? 'Uploading...' : 'Upload UPI QR'}
                  </label>
                  <p className="text-[12px] text-[var(--gc-text-3)]">Per ad: Gullycast ₹{Math.round(adPrice * gcCut / 100)} · Sponsor ₹{sponsorShare}. Keep price low for local tournaments.</p>
                </div>
              </div>
            </div>
            <button type="submit" disabled={saving} className="self-start px-4 py-2.5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-85 text-[var(--gc-bg)] font-bold text-sm transition-all disabled:opacity-40">{saving ? 'Saving...' : 'Save settings'}</button>
          </form>
        </AdminCard>

        <AdminCard title="Audit Log">
          {loading ? <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" /></div>
          : logs.length === 0 ? <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">No audit entries yet.</div>
          : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead><tr className="border-b border-[var(--gc-border)]"><th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Actor</th><th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Action</th><th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Target</th><th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Detail</th><th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">When</th></tr></thead>
                <tbody>{logs.map((l) => (
                  <tr key={l.id} className="border-b border-[var(--gc-border)]/50 hover:bg-[var(--gc-raised)]/30 transition-colors">
                    <td className="py-3 text-[var(--gc-text-2)] text-sm">{l.actor}</td>
                    <td className="py-3 text-[var(--gc-text)] font-medium">{l.action}</td>
                    <td className="py-3 text-[var(--gc-text-2)] text-sm truncate max-w-[120px]">{l.target}</td>
                    <td className="py-3 text-[var(--gc-text-2)] text-sm">{l.detail || '-'}</td>
                    <td className="py-3 text-[var(--gc-text-3)] text-[11px]">{new Date(l.created_at).toLocaleString()}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </AdminCard>

        <AdminCard title="Your Account">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/25 grid place-items-center text-[var(--gc-ochre-ink)] font-black">{user?.email?.[0]?.toUpperCase() || 'U'}</div>
            <div><div className="text-[var(--gc-text)] font-medium">{user?.email}</div><div className="text-[var(--gc-text-3)] text-xs">Organiser</div></div>
          </div>
        </AdminCard>
      </div>
    </div>
  );
}
