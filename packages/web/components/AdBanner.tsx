'use client';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';

interface Ad { id: string; title: string; image_url: string; link_url: string | null; }

export default function AdSlider({ ads }: { ads: Ad[] }) {
  const [idx, setIdx] = useState(0);
  const [timer, setTimer] = useState(8);
  const trackedImpressions = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (ads.length <= 1) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % ads.length), 8000);
    return () => clearInterval(t);
  }, [ads.length]);

  useEffect(() => {
    setTimer(8);
    const t = setInterval(() => setTimer((s) => (s > 1 ? s - 1 : 8)), 1000);
    return () => clearInterval(t);
  }, [idx]);

  const activeAd = ads[idx];

  useEffect(() => {
    if (!activeAd?.id || trackedImpressions.current.has(activeAd.id)) return;
    trackedImpressions.current.add(activeAd.id);
    apiFetch(`/api/advertisements/${activeAd.id}/track`, {
      method: 'POST',
      body: JSON.stringify({ event: 'impression' }),
    }).catch(() => {});
  }, [activeAd?.id]);

  function trackClick(adId: string) {
    if (!adId) return;
    apiFetch(`/api/advertisements/${adId}/track`, {
      method: 'POST',
      keepalive: true,
      body: JSON.stringify({ event: 'click' }),
    }).catch(() => {});
  }

  if (!ads.length) return null;
  const ad = activeAd;

  return (
    <div className="w-full bg-black rounded-2xl overflow-hidden" style={{ aspectRatio: '16/9' }}>
      <div className="relative w-full h-full flex flex-col">

        {/* Top bar */}
        <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between px-3 py-2 bg-gradient-to-b from-black/80 to-transparent">
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--gc-ochre)] animate-pulse" />
            <span
              className="text-[var(--gc-text)] text-[11px] uppercase tracking-[.06em]"
              style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 600 }}
            >
              Ad Break
            </span>
          </div>
          <div className="flex items-center gap-2">
            {ads.length > 1 && <span className="text-[var(--gc-text-3)] text-[10px]">{idx + 1}/{ads.length}</span>}
            <div className="flex items-center gap-1 bg-black/50 px-2 py-0.5 rounded-full">
              <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-[var(--gc-text-3)]"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              <span className="text-[var(--gc-text-2)] text-[10px] font-mono w-3 text-center">{timer}s</span>
            </div>
          </div>
        </div>

        {/* Images */}
        {ads.map((a, i) => {
          const img = (
            <img
              src={a.image_url}
              alt={a.title}
              className="relative z-10 max-w-full max-h-full object-contain"
              style={{ width: 'auto', height: 'auto', maxWidth: '100%', maxHeight: '100%' }}
            />
          );
          return (
            <div
              key={a.id}
              className={`absolute inset-0 flex items-center justify-center transition-opacity duration-700 ${i === idx ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
            >
              {/* Blurred bg */}
              <img src={a.image_url} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover scale-110 opacity-60" style={{ filter: 'blur(28px)' }} />
              {/* Shimmer sweep */}
              <div className="absolute inset-0 z-[1]" style={{ background: 'linear-gradient(110deg, transparent 30%, rgba(255,255,255,0.06) 50%, transparent 70%)', backgroundSize: '200% 100%', animation: 'adShimmer 3s linear infinite' }} />
              {/* Corner glow blobs */}
              <div className="absolute -top-8 -left-8 w-40 h-40 rounded-full z-[1]" style={{ background: 'radial-gradient(circle, rgba(217,164,65,0.16) 0%, transparent 70%)', animation: 'adPulseBlob 4s ease-in-out infinite' }} />
              <div className="absolute -bottom-8 -right-8 w-40 h-40 rounded-full z-[1]" style={{ background: 'radial-gradient(circle, rgba(194,70,47,0.14) 0%, transparent 70%)', animation: 'adPulseBlob 4s ease-in-out infinite 2s' }} />
              {/* Dark overlay */}
              <div className="absolute inset-0 bg-black/30 z-[2]" />
              {/* Actual image */}
              {a.link_url ? (
                <a
                  href={a.link_url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => trackClick(a.id)}
                  className="relative z-10 w-full h-full flex items-center justify-center"
                >
                  {img}
                </a>
              ) : img}
            </div>
          );
        })}

        <style>{`
          @keyframes adShimmer {
            0%   { background-position: 200% 0; }
            100% { background-position: -200% 0; }
          }
          @keyframes adPulseBlob {
            0%, 100% { transform: scale(1);   opacity: 0.7; }
            50%       { transform: scale(1.3); opacity: 1;   }
          }
        `}</style>

        {/* Prev / Next */}
        {ads.length > 1 && (
          <>
            <button
              onClick={() => setIdx((i) => (i - 1 + ads.length) % ads.length)}
              className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/90 flex items-center justify-center transition-colors z-10"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><path d="m15 18-6-6 6-6"/></svg>
            </button>
            <button
              onClick={() => setIdx((i) => (i + 1) % ads.length)}
              className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/90 flex items-center justify-center transition-colors z-10"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><path d="m9 18 6-6-6-6"/></svg>
            </button>
          </>
        )}

        {/* Bottom bar */}
        <div className="absolute bottom-0 left-0 right-0 z-10 bg-gradient-to-t from-black/80 to-transparent px-3 py-3 flex flex-col items-center gap-1.5">
          {ads.length > 1 && (
            <div className="flex gap-1.5">
              {ads.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setIdx(i)}
                  className={`h-1 rounded-full transition-all duration-300 ${i === idx ? 'bg-[var(--gc-ochre)] w-6' : 'bg-white/30 w-1.5'}`}
                />
              ))}
            </div>
          )}
          <p className="text-[var(--gc-text)] text-xs font-semibold">{ad.title}</p>
          <p className="text-[var(--gc-text-3)] text-[10px]">Match will resume shortly...</p>
        </div>

      </div>
    </div>
  );
}
