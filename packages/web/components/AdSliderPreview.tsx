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
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (idx >= ads.length) setIdx(0);
  }, [ads.length, idx]);

  useEffect(() => {
    if (ads.length <= 1) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % ads.length), 4000);
    return () => clearInterval(t);
  }, [ads.length]);

  if (!ads.length) return null;
  const safeIdx = idx < ads.length ? idx : 0;
  const ad = ads[safeIdx];
  const meta = getAdStatusMeta(ad);

  return (
    <div className="relative w-full bg-black rounded-2xl overflow-hidden border border-[var(--gc-border)]" style={{ aspectRatio: '16/9' }}>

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
            className="absolute inset-0 w-full h-full object-cover scale-110 opacity-45"
            style={{ filter: 'blur(22px)' }}
          />
          <img
            src={a.image_url}
            alt={a.title}
            className="relative z-10 w-full h-full object-contain"
          />
        </div>
      ))}

      {/* Top badges */}
      <div className="absolute top-2.5 left-3 right-3 z-20 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 bg-black/70 border border-white/15 px-2.5 py-1 rounded-full">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--gc-ochre)]" />
          <span
            className="text-[var(--gc-text)] text-[11px] uppercase tracking-[.06em]"
            style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 600 }}
          >
            Preview
          </span>
          {ads.length > 1 && (
            <span className="text-[var(--gc-text-3)] text-[10px] ml-1 tabular-nums">{safeIdx + 1}/{ads.length}</span>
          )}
        </div>
        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-semibold ${meta.cls}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
          <span>{meta.label}</span>
        </div>
      </div>

      {/* Bottom overlay */}
      <div className="absolute bottom-0 left-0 right-0 z-20 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-3.5 py-3">
        <p className="text-white text-xs sm:text-sm font-semibold truncate">{ad.title}</p>
        {ad.sponsor_name && <p className="text-white/70 text-[11px] truncate">{ad.sponsor_name}</p>}
        {ads.length > 1 && (
          <div className="flex gap-1.5 mt-2">
            {ads.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-label={`Preview ad ${i + 1}`}
                onClick={() => setIdx(i)}
                className={`h-1 rounded-full transition-all duration-300 cursor-pointer ${i === safeIdx ? 'bg-[var(--gc-ochre)] w-6' : 'bg-white/30 w-1.5'}`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Arrows */}
      {ads.length > 1 && (
        <>
          <button
            type="button"
            aria-label="Previous ad"
            onClick={() => setIdx((i) => (i - 1 + ads.length) % ads.length)}
            className="absolute left-2 top-1/2 -translate-y-1/2 z-20 w-7 h-7 rounded-full bg-black/65 hover:bg-black/90 flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><path d="m15 18-6-6 6-6"/></svg>
          </button>
          <button
            type="button"
            aria-label="Next ad"
            onClick={() => setIdx((i) => (i + 1) % ads.length)}
            className="absolute right-2 top-1/2 -translate-y-1/2 z-20 w-7 h-7 rounded-full bg-black/65 hover:bg-black/90 flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><path d="m9 18 6-6-6-6"/></svg>
          </button>
        </>
      )}
    </div>
  );
}
