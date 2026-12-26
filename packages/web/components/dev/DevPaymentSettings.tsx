'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DevPanel } from './DevPanel';

interface DevPaymentSettingsProps {
  apiBase: string;
  authToken: string;
  devToken: string;
  onAuthExpired: (reason?: string) => void;
}

const UPI_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z]{2,32}$/;

export function DevPaymentSettings({
  apiBase,
  authToken,
  devToken,
  onAuthExpired,
}: DevPaymentSettingsProps) {
  const [loading, setLoading] = useState(true);
  const [reloading, setReloading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [upiId, setUpiId] = useState('');
  const [payeeName, setPayeeName] = useState('Gullycast');
  const [qrUrl, setQrUrl] = useState('');
  const [adPriceText, setAdPriceText] = useState('199');
  const [gcCutText, setGcCutText] = useState('50');
  const [cloudinaryReady, setCloudinaryReady] = useState(false);
  const [dbConfigured, setDbConfigured] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  const onAuthExpiredRef = useRef(onAuthExpired);
  onAuthExpiredRef.current = onAuthExpired;

  const fetchSettings = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) setReloading(true);
      else setLoading(true);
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
          onAuthExpiredRef.current('Developer session expired. Please unlock again.');
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || 'Could not load payment settings');

        setUpiId(String(data.upi_id || ''));
        setPayeeName(String(data.upi_payee_name || 'Gullycast'));
        setQrUrl(String(data.upi_qr_url || ''));
        setAdPriceText(String(Number(data.ad_price_inr) || 199));
        const rawCut = data.gullycast_cut_percent;
        const parsedCut =
          rawCut !== null && rawCut !== undefined && Number.isFinite(Number(rawCut))
            ? Math.max(0, Math.min(100, Math.round(Number(rawCut))))
            : 50;
        setGcCutText(String(parsedCut));
        setCloudinaryReady(Boolean(data.cloudinaryReady));
        setDbConfigured(Boolean(data.dbConfigured));
        setUpdatedAt(data.updated_at || null);
      } catch (e: any) {
        setErr(e?.message || 'Failed to load payment settings');
      } finally {
        setLoading(false);
        setReloading(false);
      }
    },
    [apiBase, authToken, devToken],
  );

  // Only load when tokens change (stable dependency list — immune to Socket.IO background re-renders)
  useEffect(() => {
    void fetchSettings(false);
  }, [fetchSettings]);

  const parsedPrice = Number(adPriceText);
  const effectivePrice = Number.isFinite(parsedPrice)
    ? Math.max(49, Math.min(9999, Math.round(parsedPrice)))
    : 199;

  const parsedCut = gcCutText.trim() === '' ? NaN : Number(gcCutText);
  const effectiveCut = Number.isFinite(parsedCut)
    ? Math.max(0, Math.min(100, Math.round(parsedCut)))
    : 50;

  const trimmedUpi = upiId.trim();
  const upiValid = trimmedUpi === '' || UPI_RE.test(trimmedUpi);

  async function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    if (!upiValid) {
      setErr('Please enter a valid UPI ID (for example: name@okicici or name@upi).');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 49 || parsedPrice > 9999) {
      setErr('Ad price must be between ₹49 and ₹9,999.');
      return;
    }
    if (!Number.isFinite(parsedCut) || parsedCut < 0 || parsedCut > 100) {
      setErr('Gullycast cut percentage must be between 0 and 100.');
      return;
    }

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
          upi_id: trimmedUpi,
          upi_payee_name: payeeName.trim() || 'Gullycast',
          ad_price_inr: effectivePrice,
          gullycast_cut_percent: effectiveCut,
          upi_qr_url: qrUrl.trim(),
        }),
      });
      if (res.status === 401 || res.status === 403) {
        onAuthExpiredRef.current('Session expired or unauthorized.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not save payment settings');
      setAdPriceText(String(effectivePrice));
      setGcCutText(String(effectiveCut));
      setUpdatedAt(data.updated_at || new Date().toISOString());
      setMsg('Saved. Sponsor UPI ID, QR scanner, and pricing have been updated.');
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
        onAuthExpiredRef.current('Session expired or unauthorized.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'QR upload failed');
      setQrUrl(String(data.upi_qr_url || ''));
      setUpdatedAt(data.updated_at || new Date().toISOString());
      setMsg(`QR scanner image updated (${data.storage === 'cloudinary' ? 'CDN' : 'compressed inline'}).`);
    } catch (e: any) {
      setErr(e?.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  const gcShare = Math.round((effectivePrice * effectiveCut) / 100);
  const sponsorShare = Math.max(0, effectivePrice - gcShare);

  return (
    <div className="max-w-3xl mx-auto w-full space-y-4">
      <DevPanel
        kicker="RESTRICTED CONFIG"
        title="Developer Payment Setup (UPI ID & QR Scanner)"
        subtitle="Locked to developer session only (403 for admins). Changes are written to audit & issue timeline."
        meta="DEV ONLY"
        metaTone="rose"
        rightSlot={
          <button
            type="button"
            onClick={() => void fetchSettings(true)}
            disabled={loading || reloading}
            className="px-2.5 py-1.5 rounded-lg border border-white/[0.1] bg-[#07080b] hover:bg-white/[0.06] font-mono text-[11px] text-zinc-200 cursor-pointer disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {reloading ? 'Reloading...' : 'Reload'}
          </button>
        }
      >
        {loading ? (
          <div className="space-y-3 py-2">
            <div className="h-[58px] rounded-lg bg-[#07080b] border border-white/[0.06] animate-pulse" />
            <div className="h-[58px] rounded-lg bg-[#07080b] border border-white/[0.06] animate-pulse" />
            <div className="h-[130px] rounded-lg bg-[#07080b] border border-white/[0.06] animate-pulse" />
          </div>
        ) : (
          <form onSubmit={saveDetails} className="space-y-5">
            {!dbConfigured && (
              <div className="rounded-lg border border-amber-400/35 bg-amber-400/10 p-3 font-mono text-[11px] text-amber-200">
                Database is not configured in this environment. Configure SUPABASE_URL and SUPABASE_SERVICE_KEY on the API server to save settings.
              </div>
            )}
            {err && (
              <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2.5 text-[12px] text-rose-300">
                {err}
              </div>
            )}
            {msg && (
              <div className="rounded-lg border border-emerald-400/35 bg-emerald-400/10 px-3 py-2.5 text-[12px] text-emerald-200">
                {msg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5">
                <span className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  <span>UPI ID (VPA)</span>
                  {trimmedUpi && (
                    <span className={upiValid ? 'text-emerald-400' : 'text-rose-400'}>
                      {upiValid ? 'Valid format' : 'Invalid format'}
                    </span>
                  )}
                </span>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="yourname@okicici"
                  className={`w-full rounded-lg border bg-[#06070a] px-3 py-2.5 font-mono text-[12px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none ${
                    upiValid
                      ? 'border-white/[0.1] focus:border-amber-400/60'
                      : 'border-rose-500/60 focus:border-rose-400'
                  }`}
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
                  className="w-full rounded-lg border border-white/[0.1] bg-[#06070a] px-3 py-2.5 font-mono text-[12px] text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-400/60"
                />
              </label>

              <label className="space-y-1.5">
                <span className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  <span>Ad Price (₹)</span>
                  <span className="text-zinc-500">₹49 – ₹9,999</span>
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={49}
                  max={9999}
                  value={adPriceText}
                  onChange={(e) => setAdPriceText(e.target.value)}
                  onBlur={() => setAdPriceText(String(effectivePrice))}
                  className="w-full rounded-lg border border-white/[0.1] bg-[#06070a] px-3 py-2.5 font-mono text-[12px] text-zinc-100 focus:outline-none focus:border-amber-400/60"
                />
              </label>

              <label className="space-y-1.5">
                <span className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                  <span>Gullycast Cut (%)</span>
                  <span className="text-zinc-500">0 – 100%</span>
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  value={gcCutText}
                  onChange={(e) => setGcCutText(e.target.value)}
                  onBlur={() => setGcCutText(String(effectiveCut))}
                  className="w-full rounded-lg border border-white/[0.1] bg-[#06070a] px-3 py-2.5 font-mono text-[12px] text-zinc-100 focus:outline-none focus:border-amber-400/60"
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

              <div className="space-y-2.5 flex-1 min-w-0 w-full">
                <div className="font-mono text-[11px] text-zinc-200">
                  UPI Scanner Image (PNG / JPG / WebP, max 2MB)
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Uploaded image is strictly re-encoded to safe WebP on the server ({cloudinaryReady ? 'stored on Cloudinary CDN' : 'stored compressed safely'}).
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <label
                    className={`inline-flex items-center px-3 py-1.5 rounded-lg border font-mono text-[11px] transition-colors ${
                      uploading || !dbConfigured
                        ? 'border-white/[0.08] bg-[#0b0c10] text-zinc-500 opacity-60 cursor-not-allowed'
                        : 'border-amber-400/40 bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 cursor-pointer'
                    }`}
                  >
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
                    {uploading ? 'Uploading...' : qrUrl ? 'Replace QR Image' : 'Upload QR Image'}
                  </label>
                  {qrUrl && (
                    <button
                      type="button"
                      onClick={() => setQrUrl('')}
                      className="px-2.5 py-1.5 rounded-lg border border-white/[0.1] bg-[#0d0e13] font-mono text-[10px] text-zinc-300 hover:text-rose-300 cursor-pointer transition-colors"
                    >
                      Clear QR
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-white/[0.07]">
              <div className="font-mono text-[11px] text-zinc-400 tabular-nums space-y-0.5">
                <div>
                  Revenue Split: <span className="text-emerald-400">Gullycast ₹{gcShare}</span> ·{' '}
                  <span className="text-amber-300">Organiser/Sponsor ₹{sponsorShare}</span>
                </div>
                {updatedAt && (
                  <div className="text-[10px] text-zinc-500">
                    Last saved: {new Date(updatedAt).toLocaleString('en-IN')}
                  </div>
                )}
              </div>
              <button
                type="submit"
                disabled={saving || uploading || !dbConfigured}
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
