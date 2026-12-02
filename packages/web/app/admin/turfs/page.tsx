'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import { AdminCard, inputCls, selectCls } from '@/components/AdminShared';

interface Turf { id: string; name: string; address: string; price_per_hour: number; opening_time: string; closing_time: string; lat?: number; lng?: number; created_at: string; }

export default function TurfsPage() {
  const { token, isAuthenticated, _hasHydrated } = useAuthStore();
  const router = useRouter();
  const [turfs, setTurfs] = useState<Turf[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [price, setPrice] = useState('');
  const [open, setOpen] = useState('09:00');
  const [close, setClose] = useState('22:00');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) { router.replace('/login'); return; }
    loadTurfs();
  }, [_hasHydrated]);

  async function loadTurfs() {
    setLoading(true);
    try {
      const data = await apiFetch('/api/turfs', {}, token || undefined);
      setTurfs(Array.isArray(data) ? data : []);
    } catch { setErr('Failed to load turfs'); }
    finally { setLoading(false); }
  }

  async function createTurf(e: React.FormEvent) {
    e.preventDefault(); setErr(''); setCreating(true);
    try {
      await apiFetch('/api/turfs', { method: 'POST', body: JSON.stringify({ name, address, price_per_hour: Number(price), opening_time: open, closing_time: close, lat: Number(lat), lng: Number(lng) }) }, token || undefined);
      setName(''); setAddress(''); setPrice(''); setOpen('09:00'); setClose('22:00'); setLat(''); setLng('');
      setCreating(false);
      loadTurfs();
    } catch (e: any) { setErr(e.message); setCreating(false); }
  }

  async function deleteTurf(id: string) {
    if (!confirm('Delete this turf?')) return;
    try {
      await apiFetch(`/api/turfs/${id}`, { method: 'DELETE' }, token || undefined);
      loadTurfs();
    } catch (e: any) { setErr(e.message); }
  }

  if (!_hasHydrated) return null;
  if (!isAuthenticated()) return null;

  const now = new Date();
  const curMin = now.getHours() * 60 + now.getMinutes();

  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[var(--gc-border)]">
        <div className="min-w-0">
          <h1 className="font-anton text-[clamp(32px,4.8vw,48px)] leading-[0.95] tracking-[0.01em] text-[var(--gc-text)]">Turfs & Bookings</h1>
          <p className="text-[14px] text-[var(--gc-text-2)] mt-2 max-w-2xl">List turfs with price per hour, photos and opening hours. Later, take bookings and show free slots.</p>
        </div>
        <button className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-semibold text-sm transition-all hover:opacity-90" onClick={() => router.push('/admin')}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 18-6-6 6-6"/></svg>
          Back to admin
        </button>
      </header>

      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}

      <div className="flex flex-col gap-5">
        {/* Add turf */}
        <AdminCard title="Add Turf">
          <form onSubmit={createTurf} className="flex flex-col gap-3">
            <input className={inputCls} placeholder="Turf name (e.g. MBA Road Turf, Andheri)" value={name} onChange={e => setName(e.target.value)} />
            <input className={inputCls} placeholder="Address" value={address} onChange={e => setAddress(e.target.value)} />
            <div className="grid grid-cols-3 gap-3">
              <input className={inputCls} type="number" placeholder="₹ per hour" value={price} onChange={e => setPrice(e.target.value)} />
              <input className={inputCls} type="time" placeholder="Open" value={open} onChange={e => setOpen(e.target.value)} />
              <input className={inputCls} type="time" placeholder="Close" value={close} onChange={e => setClose(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input className={inputCls} type="number" step="any" placeholder="Latitude (e.g. 19.0760)" value={lat} onChange={e => setLat(e.target.value)} />
              <input className={inputCls} type="number" step="any" placeholder="Longitude (e.g. 72.8777)" value={lng} onChange={e => setLng(e.target.value)} />
            </div>
            <button type="submit" disabled={creating || !name || !address || !price || !lat || !lng} className="w-full py-2.5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-85 text-[var(--gc-bg)] font-bold text-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed">
              {creating ? 'Adding...' : '+ Add Turf'}
            </button>
          </form>
        </AdminCard>

        {/* Turfs list */}
        <AdminCard title="All Turfs">
          {loading ? (
            <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" /></div>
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
                  {turfs.map((t, i) => {
                    const o = toMin(t.opening_time);
                    const c = toMin(t.closing_time);
                    const openNow = o != null && c != null ? (c > o ? curMin >= o && curMin < c : curMin >= o || curMin < c) : null;
                    return (
                      <tr key={t.id} className="border-b border-[var(--gc-border)]/50 hover:bg-[var(--gc-raised)]/30 transition-colors">
                        <td className="py-3 text-[var(--gc-text)] font-medium">{t.name}</td>
                        <td className="py-3 text-[var(--gc-text-2)] text-sm">{t.address}</td>
                        <td className="py-3 text-[var(--gc-text-2)] text-sm tabular-nums">₹{t.price_per_hour}</td>
                        <td className="py-3 text-[var(--gc-text-2)] text-sm">{t.opening_time} - {t.closing_time}</td>
                        <td className="py-3">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${openNow ? 'bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] border-[var(--gc-green)]/20' : 'bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] border-[var(--gc-border)]'}`}>
                            {openNow ? 'Open' : 'Closed'}
                          </span>
                        </td>
                        <td className="py-3 text-right">
                          <button onClick={() => deleteTurf(t.id)} className="text-[var(--gc-text-3)] text-xs hover:text-[var(--gc-live-ink)]">Delete</button>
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
