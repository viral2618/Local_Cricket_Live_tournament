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
      setMsg('Saved. Sponsor UPI and pricing updated for all matches.');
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
    <div className="max-w-3xl mx-auto">
      <DevPanel
        title="Payment configuration"
        subtitle="Developer-only UPI ID, QR scanner image, and ad pricing (admins receive 403)"
        meta="Restricted"
        metaTone="rose"
      >
        {loading ? (
          <div className="h-[220px] rounded-lg bg-[#0e141e] animate-pulse" />
        ) : (
          <form onSubmit={saveDetails} className="space-y-5">
            {!dbConfigured && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[12px] text-amber-200">
                Supabase DB is not configured in this environment. Set <span className="font-mono">SUPABASE_URL</span> and <span className="font-mono">SUPABASE_SERVICE_KEY</span> on your server to persist changes.
              </div>
            )}
            {err && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-[12px] text-rose-300">
                {err}
              </div>
            )}
            {msg && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-[12px] text-emerald-300">
                {msg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5">
                <span className="block text-[12px] font-medium text-slate-300">UPI ID (VPA)</span>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="yourname@okicici"
                  className="w-full rounded-lg border border-[#263244] bg-[#0c111a] px-3 py-2 font-mono text-[13px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </label>
              <label className="space-y-1.5">
                <span className="block text-[12px] font-medium text-slate-300">Payee name</span>
                <input
                  type="text"
                  value={payeeName}
                  onChange={(e) => setPayeeName(e.target.value)}
                  placeholder="Gullycast"
                  maxLength={60}
                  className="w-full rounded-lg border border-[#263244] bg-[#0c111a] px-3 py-2 text-[13px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </label>
              <label className="space-y-1.5">
                <span className="block text-[12px] font-medium text-slate-300">Ad price (₹)</span>
                <input
                  type="number"
                  min={49}
                  max={9999}
                  value={adPrice}
                  onChange={(e) => setAdPrice(Number(e.target.value) || 199)}
                  className="w-full rounded-lg border border-[#263244] bg-[#0c111a] px-3 py-2 font-mono text-[13px] text-slate-100 focus:outline-none focus:border-cyan-500 tabular-nums"
                />
              </label>
              <label className="space-y-1.5">
                <span className="block text-[12px] font-medium text-slate-300">Gullycast cut (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={gcCut}
                  onChange={(e) => setGcCut(Number(e.target.value) || 50)}
                  className="w-full rounded-lg border border-[#263244] bg-[#0c111a] px-3 py-2 font-mono text-[13px] text-slate-100 focus:outline-none focus:border-cyan-500 tabular-nums"
                />
              </label>
            </div>

            <div className="rounded-lg border border-[#1d2736] bg-[#0c111a] p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt="UPI QR Scanner"
                  referrerPolicy="no-referrer"
                  className="h-28 w-28 rounded-lg bg-white p-2 object-contain shrink-0"
                />
              ) : (
                <div className="h-28 w-28 rounded-lg border border-dashed border-[#2c3a4f] bg-[#111722] flex items-center justify-center text-[11px] text-slate-500 text-center p-2 shrink-0">
                  No QR uploaded
                </div>
              )}
              <div className="space-y-2 flex-1 min-w-0">
                <div className="text-[13px] font-medium text-slate-100">UPI scanner image</div>
                <p className="text-[12px] text-slate-400 leading-relaxed">
                  PNG, JPG, or WebP up to 2MB. Re-encoded cleanly on the server ({cloudinaryReady ? 'Cloudinary CDN' : 'inline WebP'}).
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <label className="inline-flex items-center px-3.5 py-2 rounded-lg border border-[#2a384d] bg-[#111722] hover:bg-[#182231] text-[12px] font-medium text-slate-100 cursor-pointer transition-colors">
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
                    {uploading ? 'Uploading...' : 'Upload image'}
                  </label>
                  {qrUrl && (
                    <button
                      type="button"
                      onClick={() => setQrUrl('')}
                      className="px-3 py-2 rounded-lg text-[12px] text-slate-400 hover:text-rose-400 cursor-pointer transition-colors"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#1b2432]">
              <div className="text-[12px] text-slate-400 tabular-nums">
                Split: <span className="font-mono text-emerald-400">Gullycast ₹{gcShare}</span>
                <span aria-hidden="true" className="mx-2 text-slate-600">·</span>
                <span className="font-mono text-cyan-400">Host ₹{sponsorShare}</span>
                {updatedAt && (
                  <span className="block font-mono text-[10px] text-slate-500 mt-1">
                    Last saved {new Date(updatedAt).toLocaleString('en-IN')}
                  </span>
                )}
              </div>
              <button
                type="submit"
                disabled={saving || !dbConfigured}
                className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-[#041016] text-[13px] font-semibold cursor-pointer transition-colors"
              >
                {saving ? 'Saving...' : 'Save settings'}
              </button>
            </div>
          </form>
        )}
      </DevPanel>
    </div>
  );
}
