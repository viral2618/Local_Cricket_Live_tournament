'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { AdminAlerts, AdminCard, AdminSubHeader, inputCls, useAdminGuard } from '@/components/AdminShared';

interface Turf {
  id: string;
  name: string;
  address: string;
  price_per_hour: number;
  opening_time: string;
  closing_time: string;
  lat?: number | null;
  lng?: number | null;
  created_at: string;
}

export default function TurfsPage() {
  const { token, isAdmin } = useAdminGuard();
  const [turfs, setTurfs] = useState<Turf[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [confirmId, setConfirmId] = useState('');

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [price, setPrice] = useState('');
  const [open, setOpen] = useState('07:00');
  const [close, setClose] = useState('23:00');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    loadTurfs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  async function loadTurfs() {
    setLoading(true);
    try {
      const data = await apiFetch('/api/turfs', { cache: 'no-store' }, token || undefined);
      setTurfs(Array.isArray(data) ? data : []);
    } catch { setErr('Failed to load turfs'); }
    finally { setLoading(false); }
  }

  async function createTurf(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setMsg(''); setCreating(true);
    try {
      const payload: Record<string, any> = {
        name: name.trim(),
        address: address.trim(),
        price_per_hour: Number(price),
        opening_time: open,
        closing_time: close,
      };
      if (lat.trim() && !Number.isNaN(Number(lat))) payload.lat = Number(lat);
      if (lng.trim() && !Number.isNaN(Number(lng))) payload.lng = Number(lng);

      await apiFetch('/api/turfs', { method: 'POST', body: JSON.stringify(payload) }, token || undefined);
      setName(''); setAddress(''); setPrice(''); setOpen('07:00'); setClose('23:00'); setLat(''); setLng('');
      setMsg('Turf added! It now appears in the Match-Day Studio venue picker.');
      loadTurfs();
    } catch (e: any) { setErr(e.message); }
    finally { setCreating(false); }
  }

  async function deleteTurf(id: string) {
    if (confirmId !== id) { setConfirmId(id); return; }
    setConfirmId('');
    try {
      await apiFetch(`/api/turfs/${id}`, { method: 'DELETE' }, token || undefined);
      setMsg('Turf removed.');
      loadTurfs();
    } catch (e: any) { setErr(e.message); }
  }

  function copyTurfLink(t: Turf) {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const url = `${origin}/turfs`;
    navigator.clipboard.writeText(`${t.name} (${t.address}) — ₹${t.price_per_hour}/hr · ${url}`).catch(() => {});
    setMsg(`Copied share details for ${t.name}.`);
  }

  if (!isAdmin) return null;

  const now = new Date();
  const curMin = now.getHours() * 60 + now.getMinutes();

  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 flex flex-col gap-5">
      <AdminSubHeader
        title="Turfs & Grounds"
        subtitle="Add local box cricket turfs with hourly rates and timings. Saved grounds appear directly in the Match-Day Studio venue picker."
      />

      <AdminAlerts msg={msg} err={err} onClearMsg={() => setMsg('')} onClearErr={() => setErr('')} />

      <div className="flex flex-col gap-5">
        <AdminCard title="Add Turf">
          <form onSubmit={createTurf} className="flex flex-col gap-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <input className={inputCls} placeholder="Turf name (e.g. MBA Road Turf, Andheri)" value={name} onChange={(e) => setName(e.target.value)} required />
              <input className={inputCls} placeholder="Address / Landmark" value={address} onChange={(e) => setAddress(e.target.value)} required />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input className={inputCls} type="number" min={0} placeholder="Price per hour (₹)" value={price} onChange={(e) => setPrice(e.target.value)} required />
              <input className={inputCls} type="time" value={open} onChange={(e) => setOpen(e.target.value)} />
              <input className={inputCls} type="time" value={close} onChange={(e) => setClose(e.target.value)} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input className={inputCls} type="number" step="any" placeholder="Latitude (optional, e.g. 19.0760)" value={lat} onChange={(e) => setLat(e.target.value)} />
              <input className={inputCls} type="number" step="any" placeholder="Longitude (optional, e.g. 72.8777)" value={lng} onChange={(e) => setLng(e.target.value)} />
            </div>
            <button
              type="submit"
              disabled={creating || !name.trim() || !address.trim() || !price}
              className="w-full py-2.5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-90 text-[var(--gc-bg)] font-bold text-sm transition-all disabled:opacity-40"
            >
              {creating ? 'Adding Turf…' : '+ Add Turf'}
            </button>
          </form>
        </AdminCard>

        <AdminCard title={`Saved Turfs (${turfs.length})`}>
          {loading ? (
            <div className="flex justify-center py-12"><div className="w-7 h-7 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" /></div>
          ) : turfs.length === 0 ? (
            <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">No turfs yet. Add one above.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--gc-border)]">
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Turf</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Address</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Price/hr</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Hours</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase">Status</th>
                    <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {turfs.map((t) => {
                    const o = toMin(t.opening_time);
                    const c = toMin(t.closing_time);
                    const openNow = o != null && c != null ? (c > o ? curMin >= o && curMin < c : curMin >= o || curMin < c) : null;
                    return (
                      <tr key={t.id} className="border-b border-[var(--gc-border)]/50 hover:bg-[var(--gc-raised)]/30 transition-colors">
                        <td className="py-3 text-[var(--gc-text)] font-medium">{t.name}</td>
                        <td className="py-3 text-[var(--gc-text-2)] text-sm">{t.address}</td>
                        <td className="py-3 text-[var(--gc-text-2)] text-sm tabular-nums">₹{t.price_per_hour}</td>
                        <td className="py-3 text-[var(--gc-text-2)] text-sm tabular-nums">{t.opening_time} - {t.closing_time}</td>
                        <td className="py-3">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${openNow ? 'bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] border-[var(--gc-green)]/20' : 'bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] border-[var(--gc-border)]'}`}>
                            {openNow ? 'Open' : 'Closed'}
                          </span>
                        </td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => copyTurfLink(t)}
                            className="text-xs font-medium text-[var(--gc-text-2)] hover:text-[var(--gc-ochre-ink)] mr-3"
                          >
                            Share
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteTurf(t.id)}
                            onBlur={() => setConfirmId('')}
                            className={`text-xs font-medium transition-colors ${confirmId === t.id ? 'text-[var(--gc-live-ink)] underline' : 'text-[var(--gc-text-3)] hover:text-[var(--gc-live-ink)]'}`}
                          >
                            {confirmId === t.id ? 'Confirm?' : 'Delete'}
                          </button>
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

function toMin(s?: string) {
  if (!s) return null;
  const [h, m] = s.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}
