'use client';

import React, { useEffect, useState } from 'react';
import { DevPanel } from './DevPanel';

interface DevPaymentSettingsProps {
  apiBase: string;
  authToken: string;
  devToken: string;
  onAuthExpired: (reason?: string) => void;
}

export function DevPaymentSettings({
  apiBase,
  authToken,
  devToken,
  onAuthExpired,
}: DevPaymentSettingsProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [upiId, setUpiId] = useState('');
  const [payeeName, setPayeeName] = useState('Gullycast');
  const [qrUrl, setQrUrl] = useState('');
  const [adPrice, setAdPrice] = useState(199);
  const [gcCut, setGcCut] = useState(50);
  const [cloudinaryReady, setCloudinaryReady] = useState(false);
  const [dbConfigured, setDbConfigured] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setErr('');
      try {
        const res = await fetch(`${apiBase}/api/dev/payment-settings`, {
          method: 'GET',
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'X-Dev-Token': devToken,
          },
        });
        if (res.status === 401 || res.status === 403) {
          onAuthExpired('Developer session expired. Please unlock again.');
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || 'Could not load payment settings');
        if (cancelled) return;
        setUpiId(data.upi_id || '');
        setPayeeName(data.upi_payee_name || 'Gullycast');
        setQrUrl(data.upi_qr_url || '');
        setAdPrice(Number(data.ad_price_inr) || 199);
        setGcCut(Number(data.gullycast_cut_percent) || 50);
        setCloudinaryReady(Boolean(data.cloudinaryReady));
        setDbConfigured(Boolean(data.dbConfigured));
        setUpdatedAt(data.updated_at || null);
      } catch (e: any) {
        if (!cancelled) setErr(e?.message || 'Load failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apiBase, authToken, devToken, onAuthExpired]);

  async function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      const res = await fetch(`${apiBase}/api/dev/payment-settings`, {
        method: 'PATCH',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          'X-Dev-Token': devToken,
        },
        body: JSON.stringify({
          upi_id: upiId.trim(),
          upi_payee_name: payeeName.trim() || 'Gullycast',
          ad_price_inr: Number(adPrice) || 199,
          gullycast_cut_percent: Number(gcCut) || 50,
          upi_qr_url: qrUrl.trim(),
        }),
      });
      if (res.status === 401 || res.status === 403) {
        onAuthExpired('Session expired or unauthorized.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not save payment settings');
      setUpdatedAt(data.updated_at || new Date().toISOString());
      setMsg('Saved! Sponsor payment UPI & pricing updated for all matches.');
    } catch (e: any) {
      setErr(e?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleQrUpload(file: File) {
    setUploading(true);
    setMsg('');
    setErr('');
    try {
      const fd = new FormData();
      fd.append('qr', file);
      const res = await fetch(`${apiBase}/api/dev/payment-settings/qr`, {
        method: 'POST',
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'X-Dev-Token': devToken,
        },
        body: fd,
      });
      if (res.status === 401 || res.status === 403) {
        onAuthExpired('Session expired or unauthorized.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'QR upload failed');
      setQrUrl(data.upi_qr_url || '');
      setUpdatedAt(data.updated_at || new Date().toISOString());
      setMsg(`QR scanner image updated (${data.storage === 'cloudinary' ? 'CDN' : 'compressed inline'}).`);
    } catch (e: any) {
      setErr(e?.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  const gcShare = Math.round((adPrice * gcCut) / 100);
  const sponsorShare = Math.max(0, adPrice - gcShare);

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <DevPanel
        kicker="RESTRICTED CONFIG"
        title="Developer-Only Payment Setup (UPI ID & QR Scanner)"
        subtitle="Admins cannot edit these fields (403 locked). Every change is logged to audit & Issues timeline."
        meta="DEV ONLY"
        metaTone="rose"
      >
        {loading ? (
          <div className="h-[180px] rounded-lg bg-[#07080b] border border-white/[0.06] animate-pulse" />
        ) : (
          <form onSubmit={saveDetails} className="space-y-4">
            {!dbConfigured && (
              <div className="rounded-lg border border-amber-400/35 bg-amber-400/10 p-3 font-mono text-[11px] text-amber-200">
                Supabase DB is not configured in this preview environment. Configure SUPABASE_URL & SUPABASE_SERVICE_KEY on EC2 to persist changes.
              </div>
            )}
            {err && (
              <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 font-mono text-[11px] text-rose-300">
                {err}
              </div>
            )}
            {msg && (
              <div className="rounded-lg border border-emerald-400/35 bg-emerald-400/10 px-3 py-2 font-mono text-[11px] text-emerald-200">
                {msg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="space-y-1.5">
                <span className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400">UPI ID (VPA)</span>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="yourname@okicici"
                  className="w-full rounded-lg border border-white/[0.1] bg-[#06070a] px-3 py-2 font-mono text-[12px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-400/60"
                />
              </label>
              <label className="space-y-1.5">
                <span className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400">Payee Name</span>
                <input
                  type="text"
                  value={payeeName}
                  onChange={(e) => setPayeeName(e.target.value)}
                  placeholder="Gullycast"
                  maxLength={60}
                  className="w-full rounded-lg border border-white/[0.1] bg-[#06070a] px-3 py-2 font-mono text-[12px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-400/60"
                />
              </label>
              <label className="space-y-1.5">
                <span className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400">Ad Price (₹)</span>
                <input
                  type="number"
                  min={49}
                  max={9999}
                  value={adPrice}
                  onChange={(e) => setAdPrice(Number(e.target.value) || 199)}
                  className="w-full rounded-lg border border-white/[0.1] bg-[#06070a] px-3 py-2 font-mono text-[12px] text-zinc-100 focus:outline-none focus:border-amber-400/60"
                />
              </label>
              <label className="space-y-1.5">
                <span className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400">Gullycast Cut (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={gcCut}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '') { setGcCut(0); return; }
                    const n = Number(raw);
                    setGcCut(Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 50);
                  }}
                  className="w-full rounded-lg border border-white/[0.1] bg-[#06070a] px-3 py-2 font-mono text-[12px] text-zinc-100 focus:outline-none focus:border-amber-400/60"
                />
              </label>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#06070a] p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt="UPI QR Scanner"
                  className="h-32 w-32 rounded-lg bg-white p-2 object-contain border border-white/[0.16] shrink-0"
                />
              ) : (
                <div className="h-32 w-32 rounded-lg border border-dashed border-white/[0.14] bg-[#0b0c10] flex items-center justify-center font-mono text-[10px] text-zinc-500 text-center p-2 shrink-0">
                  No QR Uploaded
                </div>
              )}
              <div className="space-y-2 flex-1 min-w-0">
                <div className="font-mono text-[11px] text-zinc-200">UPI Scanner Image (PNG / JPG / WebP, max 2MB)</div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Uploaded image is strictly re-encoded to safe WebP on the server ({cloudinaryReady ? 'stored on Cloudinary CDN' : 'stored compressed safely'}).
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center px-3 py-1.5 rounded-lg border border-amber-400/40 bg-amber-400/15 hover:bg-amber-400/25 font-mono text-[11px] text-amber-200 cursor-pointer transition-colors">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      disabled={uploading || !dbConfigured}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleQrUpload(f);
                        e.currentTarget.value = '';
                      }}
                    />
                    {uploading ? 'Uploading...' : 'Upload Scanner Image'}
                  </label>
                  {qrUrl && (
                    <button
                      type="button"
                      onClick={() => setQrUrl('')}
                      className="px-2.5 py-1.5 rounded-lg border border-white/[0.1] bg-[#0d0e13] font-mono text-[10px] text-zinc-300 hover:text-rose-300 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.07]">
              <div className="font-mono text-[11px] text-zinc-400 tabular-nums">
                Split: <span className="text-emerald-400">Gullycast ₹{gcShare}</span> · <span className="text-amber-300">Sponsor ₹{sponsorShare}</span>
                {updatedAt && <span className="block text-[10px] text-zinc-500 mt-0.5">Last saved: {new Date(updatedAt).toLocaleString('en-IN')}</span>}
              </div>
              <button
                type="submit"
                disabled={saving || !dbConfigured}
                className="w-full sm:w-auto px-5 py-2.5 rounded-lg border border-emerald-400/45 bg-emerald-400/15 hover:bg-emerald-400/25 disabled:opacity-40 font-mono text-[12px] font-semibold text-emerald-200 cursor-pointer transition-colors"
              >
                {saving ? 'Saving...' : 'Save Payment Settings'}
              </button>
            </div>
          </form>
        )}
      </DevPanel>
    </div>
  );
}
