'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { AdminCard, AdminSubHeader, inputCls, useAdminGuard } from '@/components/AdminShared';

interface Turf { id: string; name: string; address: string; price_per_hour: number | null; opening_time: string; closing_time: string; lat?: number; lng?: number; created_at: string; }

export default function TurfsPage() {
  const { token, isAdmin } = useAdminGuard();
  const [turfs, setTurfs] = useState<Turf[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [confirmId, setConfirmId] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 50;

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [price, setPrice] = useState('');
  const [open, setOpen] = useState('09:00');
  const [close, setClose] = useState('22:00');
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
      const data = await apiFetch('/api/turfs', {}, token || undefined);
      setTurfs(Array.isArray(data) ? data : Array.isArray(data?.turfs) ? data.turfs : []);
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
    if (confirmId !== id) { setConfirmId(id); return; }
    setConfirmId('');
    try {
      await apiFetch(`/api/turfs/${id}`, { method: 'DELETE' }, token || undefined);
      loadTurfs();
    } catch (e: any) { setErr(e.message); }
  }

  if (!isAdmin) return null;

  const now = new Date();
  const curMin = now.getHours() * 60 + now.getMinutes();
  const q = search.trim().toLowerCase();
  const filteredTurfs = q
    ? turfs.filter((t) => `${t.name || ''} ${t.address || ''}`.toLowerCase().includes(q))
    : turfs;
  const totalPages = Math.max(1, Math.ceil(filteredTurfs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const visibleTurfs = filteredTurfs.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-7 flex flex-col gap-5 sm:gap-6">
      <AdminSubHeader
        title="Turfs & Bookings"
        subtitle="List turfs with price per hour, photos and opening hours. Later, take bookings and show free slots."
      />

      {err && <div className="px-4 py-3 rounded-xl border border-[var(--gc-live)]/25 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)] text-sm">{err}</div>}

      <div className="flex flex-col gap-5">
        {/* Add turf */}
        <AdminCard title="Add Turf">
          <form onSubmit={createTurf} className="flex flex-col gap-3">
            <input className={inputCls} placeholder="Turf name (e.g. MBA Road Turf, Andheri)" value={name} onChange={e => setName(e.target.value)} />
            <input className={inputCls} placeholder="Address" value={address} onChange={e => setAddress(e.target.value)} />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input className={inputCls} type="number" placeholder="Price per hour (INR)" value={price} onChange={e => setPrice(e.target.value)} />
              <input className={inputCls} type="time" placeholder="Open" value={open} onChange={e => setOpen(e.target.value)} />
              <input className={inputCls} type="time" placeholder="Close" value={close} onChange={e => setClose(e.target.value)} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input className={inputCls} type="number" step="any" placeholder="Latitude (e.g. 19.0760)" value={lat} onChange={e => setLat(e.target.value)} />
              <input className={inputCls} type="number" step="any" placeholder="Longitude (e.g. 72.8777)" value={lng} onChange={e => setLng(e.target.value)} />
            </div>
            <button type="submit" disabled={creating || !name || !address || !price || !lat || !lng} className="w-full sm:w-auto sm:self-start min-h-[42px] px-5 rounded-xl bg-[var(--gc-ochre)] hover:opacity-90 text-[var(--gc-bg)] font-semibold text-sm transition-opacity disabled:opacity-40 disabled:cursor-not-allowed">
              {creating ? 'Adding…' : '+ Add Turf'}
            </button>
          </form>
        </AdminCard>

        {/* Turfs list */}
        <AdminCard title={`All Turfs (${filteredTurfs.length})`}>
          {loading ? (
            <div className="flex justify-center py-12"><div className="w-8 h-8 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" /></div>
          ) : turfs.length === 0 ? (
            <div className="text-center py-12 text-[var(--gc-text-3)] text-sm">No turfs yet. Add one above.</div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  className={`${inputCls} sm:max-w-xs`}
                  placeholder="Search turf name or city…"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(0); }}
                />
                {totalPages > 1 && (
                  <div className="flex items-center gap-2 text-xs text-[var(--gc-text-2)]">
                    <button
                      type="button"
                      disabled={safePage === 0}
                      onClick={() => setPage((p) => Math.max(0, p - 1))}
                      className="px-3 py-1.5 rounded-lg border border-[var(--gc-border)] disabled:opacity-40"
                    >
                      Prev
                    </button>
                    <span className="tabular-nums">{safePage + 1} / {totalPages}</span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages - 1}
                      onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                      className="px-3 py-1.5 rounded-lg border border-[var(--gc-border)] disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--gc-border)]">
                      <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Turf</th>
                      <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Address</th>
                      <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Price/hr</th>
                      <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Hours</th>
                      <th className="pb-3 pr-4 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase whitespace-nowrap">Status</th>
                      <th className="pb-3 text-[var(--gc-text-3)] text-[11px] font-semibold uppercase text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleTurfs.map((t) => {
                      const o = toMin(t.opening_time);
                      const c = toMin(t.closing_time);
                      const openNow = o != null && c != null ? (c > o ? curMin >= o && curMin < c : curMin >= o || curMin < c) : null;
                      return (
                        <tr key={t.id} className="border-b border-[var(--gc-border)]/50 hover:bg-[var(--gc-raised)]/30 transition-colors">
                          <td className="py-3 pr-4 text-[var(--gc-text)] font-medium whitespace-nowrap">{t.name}</td>
                          <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm min-w-[180px]">{t.address}</td>
                          <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm tabular-nums whitespace-nowrap">{t.price_per_hour != null ? `₹${t.price_per_hour}` : '—'}</td>
                          <td className="py-3 pr-4 text-[var(--gc-text-2)] text-sm tabular-nums whitespace-nowrap">
                            {t.opening_time && t.closing_time ? `${t.opening_time} – ${t.closing_time}` : '—'}
                          </td>
                          <td className="py-3 pr-4 whitespace-nowrap">
                            <span className={`text-[11px] font-semibold uppercase tracking-[0.04em] ${openNow ? 'text-[var(--gc-green-ink)]' : 'text-[var(--gc-text-3)]'}`}>
                              {openNow === null ? 'Hours N/A' : openNow ? 'Open' : 'Closed'}
                            </span>
                          </td>
                          <td className="py-3 text-right whitespace-nowrap">
                            <button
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
