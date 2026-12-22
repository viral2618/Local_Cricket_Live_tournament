'use client';
import { useEffect, useState } from 'react';

interface Ad {
  id: string;
  title: string;
  image_url: string;
  link_url: string | null;
  sponsor_name?: string;
  payment_status?: 'unpaid' | 'pending' | 'paid' | 'rejected' | string;
  is_active?: boolean;
}

function getAdStatusMeta(ad: Ad): { label: string; cls: string; dot: string } {
  if (ad.payment_status === 'paid' && ad.is_active) {
    return { label: 'Live', cls: 'bg-emerald-950/85 border-emerald-400/40 text-emerald-200', dot: 'bg-emerald-400 animate-pulse' };
  }
  if (ad.payment_status === 'paid' && !ad.is_active) {
    return { label: 'Paid · Off', cls: 'bg-slate-900/85 border-white/20 text-slate-200', dot: 'bg-slate-400' };
  }
  if (ad.payment_status === 'pending') {
    return { label: 'Pending Approval', cls: 'bg-amber-950/85 border-amber-400/40 text-amber-200', dot: 'bg-amber-400' };
  }
  if (ad.payment_status === 'rejected') {
    return { label: 'Rejected', cls: 'bg-rose-950/85 border-rose-400/40 text-rose-200', dot: 'bg-rose-400' };
  }
  return { label: 'Unpaid Draft', cls: 'bg-slate-900/85 border-white/20 text-slate-300', dot: 'bg-slate-400' };
}

export default function AdSliderPreview({ ads }: { ads: Ad[] }) {
  const DURATION_SEC = 5;
  const [idx, setIdx] = useState(0);
  const [timer, setTimer] = useState(DURATION_SEC);

  useEffect(() => {
    if (idx >= ads.length) setIdx(0);
  }, [ads.length, idx]);

  useEffect(() => {
    if (ads.length <= 1) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % ads.length), DURATION_SEC * 1000);
    return () => clearInterval(t);
  }, [ads.length]);

  useEffect(() => {
    setTimer(DURATION_SEC);
    const t = setInterval(() => setTimer((s) => (s > 1 ? s - 1 : DURATION_SEC)), 1000);
    return () => clearInterval(t);
  }, [idx, ads.length]);

  if (!ads.length) return null;
  const safeIdx = idx < ads.length ? idx : 0;
  const ad = ads[safeIdx];
  const meta = getAdStatusMeta(ad);
  const hasSponsor = Boolean(ad.sponsor_name && ad.sponsor_name.trim());
  const progressPct = Math.min(100, Math.max(0, ((DURATION_SEC - timer + 1) / DURATION_SEC) * 100));

  return (
    <div className="relative w-full bg-[#05070e] rounded-2xl overflow-hidden border border-[var(--gc-border-strong)] shadow-xl select-none" style={{ aspectRatio: '16/9' }}>

      {/* Top segmented progress bar */}
      <div className="absolute top-0 left-0 right-0 z-30 flex gap-1 px-2.5 pt-2">
        {ads.map((a, i) => (
          <div key={a.id} className="h-[3px] flex-1 rounded-full bg-white/20 overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--gc-ochre)] transition-all duration-1000 ease-linear"
              style={{ width: i < safeIdx ? '100%' : i === safeIdx ? `${progressPct}%` : '0%' }}
            />
          </div>
        ))}
      </div>

      {/* Slides */}
      {ads.map((a, i) => (
        <div
          key={a.id}
          className={`absolute inset-0 flex items-center justify-center transition-opacity duration-700 ${i === safeIdx ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        >
          <img
            src={a.image_url}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover scale-125 opacity-50"
            style={{ filter: 'blur(30px) saturate(1.2)' }}
          />
          <div
            className="absolute inset-0 z-[1]"
            style={{
              background: 'radial-gradient(ellipse at center, rgba(5,7,14,0.16) 0%, rgba(5,7,14,0.72) 80%, rgba(5,7,14,0.92) 100%)',
            }}
          />
          <img
            src={a.image_url}
            alt={a.title}
            className="relative z-10 max-w-[92%] max-h-[76%] object-contain rounded-lg shadow-[0_18px_48px_rgba(0,0,0,0.75)] ring-1 ring-white/15"
          />
        </div>
      ))}

      {/* Top badges */}
      <div className="absolute top-4 left-3 right-3 z-20 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 bg-[var(--gc-ochre)] text-[#0d111f] px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-[0.09em]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0d111f]" />
            Ad Break
          </span>
          {ads.length > 1 && (
            <span className="text-white/80 text-[10.5px] font-semibold bg-black/55 px-2 py-0.5 rounded-md tabular-nums">
              {safeIdx + 1}/{ads.length}
            </span>
          )}
        </div>
        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-semibold backdrop-blur-sm ${meta.cls}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
          <span>{meta.label}</span>
        </div>
      </div>

      {/* Lower-third broadcast preview */}
      <div className="absolute bottom-0 left-0 right-0 z-20 bg-gradient-to-t from-black/95 via-black/72 to-transparent px-3.5 pt-7 pb-3">
        <div className="flex items-end justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="w-[3px] h-3.5 rounded-full bg-[var(--gc-ochre)] shrink-0" />
              <p className="text-white text-xs sm:text-sm font-bold truncate leading-tight">
                {hasSponsor ? ad.sponsor_name : ad.title}
              </p>
            </div>
            <p className="text-white/70 text-[10.5px] truncate pl-3 mt-0.5">
              {hasSponsor ? `${ad.title} · ` : ''}Live match resumes shortly
            </p>
          </div>
          {ad.link_url && (
            <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--gc-ochre)] text-[#0d111f] text-[10.5px] font-bold">
              Visit Sponsor
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M7 17 17 7" />
                <path d="M8 7h9v9" />
              </svg>
            </span>
          )}
        </div>
      </div>

      {/* Arrows */}
      {ads.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Previous ad"
            onClick={() => setIdx((i) => (i - 1 + ads.length) % ads.length)}
            className="absolute left-2 top-1/2 -translate-y-1/2 z-20 w-7 h-7 rounded-full bg-black/65 hover:bg-black/90 border border-white/15 flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><path d="m15 18-6-6 6-6"/></svg>
          </button>
          <button
            type="button"
            aria-label="Next ad"
            onClick={() => setIdx((i) => (i + 1) % ads.length)}
            className="absolute right-2 top-1/2 -translate-y-1/2 z-20 w-7 h-7 rounded-full bg-black/65 hover:bg-black/90 border border-white/15 flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><path d="m9 18 6-6-6-6"/></svg>
          </button>
        </>
      )}
    </div>
  );
}
