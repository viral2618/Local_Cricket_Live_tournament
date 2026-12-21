'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { AdminCard, AdminSubHeader, inputCls, useAdminGuard } from '@/components/AdminShared';
import { Toggle } from '@/components/Ui';
import { applyFrost, readFrost } from '@/lib/frost';
import { applySplashTheme, readSplashTheme, previewSplashScreen, type SplashTheme } from '@/lib/splashTheme';

interface AuditLog { id: string; actor: string; action: string; target: string; detail?: string; created_at: string; }

export default function SettingsPage() {
  const { token, user, isAdmin } = useAdminGuard();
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
  const [frostOn, setFrostOn] = useState(true);
  const [splashTheme, setSplashTheme] = useState<SplashTheme>('dusk');
  const [splashSaving, setSplashSaving] = useState(false);

  useEffect(() => {
    setFrostOn(readFrost());
    setSplashTheme(readSplashTheme());
    const sync = () => setFrostOn(readFrost());
    const syncSplash = () => setSplashTheme(readSplashTheme());
    window.addEventListener('gc-frost-change', sync);
    window.addEventListener('gc-splash-theme-change', syncSplash);
    return () => {
      window.removeEventListener('gc-frost-change', sync);
      window.removeEventListener('gc-splash-theme-change', syncSplash);
    };
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    loadLogs();
    loadSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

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
      if (s.splash_theme === 'daylight' || s.splash_theme === 'dusk') {
        setSplashTheme(s.splash_theme);
        applySplashTheme(s.splash_theme);
      }
    } catch {}
  }

  async function changeSplashTheme(next: SplashTheme) {
    setSplashTheme(next);
    applySplashTheme(next);
    setSplashSaving(true);
    setErr('');
    setMsg('');
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ splash_theme: next }),
      }, token || undefined);
      setMsg(`Splash screen switched to ${next === 'daylight' ? 'Daylight Cricket' : 'Dusk Cricket'}.`);
    } catch (e: any) {
      setErr(e?.message || 'Failed to save splash theme');
    } finally {
      setSplashSaving(false);
    }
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
      const API = process.env.NEXT_PUBLIC_API_URL || '';
      const res = await fetch(`${API}/api/admin/settings/upi-qr`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd });
      const json = await res.json(); if (!res.ok) throw new Error(json.error || 'Upload failed');
      setUpiQrUrl(json.upi_qr_url || '');
      setMsg('UPI QR updated.');
    } catch (e: any) { setErr(e.message); }
    finally { setQrUploading(false); }
  }

  if (!isAdmin) return null;
  const sponsorShare = Math.max(0, adPrice - Math.round(adPrice * gcCut / 100));

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-7 flex flex-col gap-5 sm:gap-6">
      <AdminSubHeader
        title="Settings & Audit Log"
        subtitle="Branding, ad payment QR, and audit trail."
      />

      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}
      {msg && <div className="px-4 py-3 rounded-xl border border-[var(--gc-green)]/25 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] text-sm">{msg}</div>}

      <div className="flex flex-col gap-5">
        <AdminCard title="Appearance">
          <div className="flex flex-col gap-5">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--gc-text)]">Winter frost &amp; snow caps</p>
                <p className="text-[12.5px] text-[var(--gc-text-3)] mt-0.5">
                  Show detailed snow caps, corner frost and rare crystal flakes on this device.
                </p>
              </div>
              <Toggle
                on={frostOn}
                label="Winter frost"
                onChange={(v) => {
                  setFrostOn(v);
                  applyFrost(v);
                }}
              />
            </div>

            <div className="border-t border-[var(--gc-border)] pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--gc-text)]">PWA splash screen theme</p>
                <p className="text-[12.5px] text-[var(--gc-text-3)] mt-0.5">
                  Switch the animated 3D cricket launch screen shown to users on every open.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap shrink-0">
                <div className="inline-flex items-center p-1 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)]">
                  <button
                    type="button"
                    disabled={splashSaving}
                    onClick={() => changeSplashTheme('dusk')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      splashTheme === 'dusk'
                        ? 'bg-[#1a2140] text-[#f3c53a] shadow-sm'
                        : 'text-[var(--gc-text-3)] hover:text-[var(--gc-text)]'
                    }`}
                  >
                    Dusk Cricket
                  </button>
                  <button
                    type="button"
                    disabled={splashSaving}
                    onClick={() => changeSplashTheme('daylight')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      splashTheme === 'daylight'
                        ? 'bg-[#efece2] text-[#1a2140] shadow-sm'
                        : 'text-[var(--gc-text-3)] hover:text-[var(--gc-text)]'
                    }`}
                  >
                    Daylight Cricket
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => previewSplashScreen(splashTheme)}
                  className="px-3.5 py-2 rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] hover:bg-[var(--gc-glass-lens)] text-[var(--gc-text)] text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  Preview Splash
                </button>
              </div>
            </div>
          </div>
        </AdminCard>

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
                  <p className="text-[12px] text-[var(--gc-text-3)] tabular-nums">Per ad: Gullycast ₹{Math.round(adPrice * gcCut / 100)} · Sponsor ₹{sponsorShare}. Keep price low for local tournaments.</p>
                </div>
              </div>
            </div>
            <button type="submit" disabled={saving} className="w-full sm:w-auto sm:self-start min-h-[42px] px-5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-90 text-[var(--gc-bg)] font-semibold text-sm transition-opacity disabled:opacity-40">{saving ? 'Saving…' : 'Save settings'}</button>
          </form>
        </AdminCard>

        <AdminCard title="Audit Log">
          {loading ? <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" /></div>
          : logs.length === 0 ? <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">No audit entries yet.</div>
          : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead><tr className="border-b border-[var(--gc-border)]"><th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Actor</th><th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Action</th><th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Target</th><th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Detail</th><th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase text-right whitespace-nowrap">When</th></tr></thead>
                <tbody>{logs.map((l) => (
                  <tr key={l.id} className="border-b border-[var(--gc-border)]/50 hover:bg-[var(--gc-raised)]/30 transition-colors">
                    <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm whitespace-nowrap">{l.actor}</td>
                    <td className="py-3 pr-4 text-[var(--gc-text)] font-medium whitespace-nowrap">{l.action}</td>
                    <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm truncate max-w-[160px]">{l.target}</td>
                    <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm min-w-[160px]">{l.detail || '—'}</td>
                    <td className="py-3 text-right text-[var(--gc-text-3)] text-xs tabular-nums whitespace-nowrap">{new Date(l.created_at).toLocaleString()}</td>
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
