'use client';
import { useEffect, useState } from 'react';

interface Ad { id: string; title: string; image_url: string; link_url: string | null; }

export default function AdSliderPreview({ ads }: { ads: Ad[] }) {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (ads.length <= 1) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % ads.length), 4000);
    return () => clearInterval(t);
  }, [ads.length]);

  if (!ads.length) return null;
  const ad = ads[idx];

  return (
    <div className="relative w-full bg-black rounded-2xl overflow-hidden" style={{ aspectRatio: '16/9' }}>

      {/* Slides */}
      {ads.map((a, i) => (
        <div
          key={a.id}
          className={`absolute inset-0 flex items-center justify-center transition-opacity duration-700 ${i === idx ? 'opacity-100' : 'opacity-0'}`}
        >
          <img
            src={a.image_url}
            alt={a.title}
            className="w-full h-full object-contain"
          />
        </div>
      ))}

      {/* Top badge */}
      <div className="absolute top-2 left-3 flex items-center gap-1.5 bg-black/60 px-2 py-1 rounded-full">
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--gc-ochre)] animate-pulse" />
        <span
          className="text-[var(--gc-text)] text-[11px] uppercase tracking-[.06em]"
          style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 600 }}
        >
          Ad Break
        </span>
        {ads.length > 1 && (
          <span className="text-[var(--gc-text-3)] text-[10px] ml-1">{idx + 1}/{ads.length}</span>
        )}
      </div>

      {/* Bottom overlay */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent px-3 py-3">
        <p className="text-[var(--gc-text)] text-xs font-semibold truncate">{ad.title}</p>
        {ads.length > 1 && (
          <div className="flex gap-1.5 mt-1.5">
            {ads.map((_, i) => (
              <button
                key={i}
                onClick={() => setIdx(i)}
                className={`h-1 rounded-full transition-all duration-300 ${i === idx ? 'bg-[var(--gc-ochre)] w-6' : 'bg-white/30 w-1.5'}`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Arrows */}
      {ads.length > 1 && (
        <>
          <button
            onClick={() => setIdx((i) => (i - 1 + ads.length) % ads.length)}
            className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/60 hover:bg-black/90 flex items-center justify-center transition-colors"
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><path d="m15 18-6-6 6-6"/></svg>
          </button>
          <button
            onClick={() => setIdx((i) => (i + 1) % ads.length)}
            className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/60 hover:bg-black/90 flex items-center justify-center transition-colors"
          >
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><path d="m9 18 6-6-6-6"/></svg>
          </button>
        </>
      )}
    </div>
  );
}
