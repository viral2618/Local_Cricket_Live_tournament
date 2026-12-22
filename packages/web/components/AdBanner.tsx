'use client';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';

interface Ad { id: string; title: string; image_url: string; link_url: string | null; sponsor_name?: string; }

export function LiveAdOverlayStrip({ ads }: { ads: Ad[] }) {
  const [idx, setIdx] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const trackedImpressions = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (idx >= ads.length) setIdx(0);
  }, [ads.length, idx]);

  useEffect(() => {
    if (ads.length <= 1 || dismissed) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % ads.length), 12000);
    return () => clearInterval(t);
  }, [ads.length, dismissed]);

  const activeAd = ads[idx < ads.length ? idx : 0];

  useEffect(() => {
    if (dismissed || !activeAd?.id || trackedImpressions.current.has(activeAd.id)) return;
    trackedImpressions.current.add(activeAd.id);
    apiFetch(`/api/advertisements/${activeAd.id}/track`, {
      method: 'POST',
      body: JSON.stringify({ event: 'impression' }),
    }).catch(() => {});
  }, [activeAd?.id, dismissed]);

  if (dismissed || !ads.length || !activeAd) return null;

  function trackClick(adId: string) {
    if (!adId) return;
    apiFetch(`/api/advertisements/${adId}/track`, {
      method: 'POST',
      keepalive: true,
      body: JSON.stringify({ event: 'click' }),
    }).catch(() => {});
  }

  const inner = (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="w-14 h-9 sm:w-16 sm:h-10 rounded-lg overflow-hidden bg-black/70 border border-white/15 shrink-0 flex items-center justify-center">
        <img src={activeAd.image_url} alt={activeAd.title} className="w-full h-full object-cover" />
      </div>
      <div className="min-w-0 flex-1 pr-1">
        <div className="flex items-center gap-1.5">
          <span className="text-[9px] font-bold uppercase tracking-[0.09em] text-[var(--gc-ochre-ink)]">Sponsored</span>
          {ads.length > 1 && (
            <span className="text-[9px] text-white/55 tabular-nums">{(idx % ads.length) + 1}/{ads.length}</span>
          )}
        </div>
        <p className="text-[11.5px] sm:text-[12px] font-semibold text-white truncate leading-tight">
          {activeAd.sponsor_name || activeAd.title}
        </p>
      </div>
    </div>
  );

  return (
    <div className="absolute top-2.5 right-2.5 z-20 max-w-[230px] sm:max-w-[270px] rounded-xl border border-white/15 bg-[#070b16]/88 backdrop-blur-md shadow-xl p-1.5 pr-7 transition-opacity duration-300">
      {activeAd.link_url ? (
        <a
          href={activeAd.link_url}
          target="_blank"
          rel="noreferrer"
          onClick={() => trackClick(activeAd.id)}
          className="block hover:opacity-95 transition-opacity"
        >
          {inner}
        </a>
      ) : (
        inner
      )}
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Hide sponsor banner"
        className="absolute top-1 right-1 w-5 h-5 rounded-md flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
      >
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
    </div>
  );
}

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

  const activeAd = ads[idx < ads.length ? idx : 0];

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

  if (!ads.length || !activeAd) return null;
  const ad = activeAd;
  const safeIdx = idx < ads.length ? idx : 0;

  return (
    <div className="w-full h-full bg-black overflow-hidden" style={{ minHeight: '100%' }}>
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
            {ads.length > 1 && <span className="text-[var(--gc-text-3)] text-[10px]">{safeIdx + 1}/{ads.length}</span>}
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
              className={`absolute inset-0 flex items-center justify-center transition-opacity duration-700 ${i === safeIdx ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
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
              className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/90 flex items-center justify-center transition-colors z-10 cursor-pointer"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><path d="m15 18-6-6 6-6"/></svg>
            </button>
            <button
              onClick={() => setIdx((i) => (i + 1) % ads.length)}
              className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/90 flex items-center justify-center transition-colors z-10 cursor-pointer"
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
                  className={`h-1 rounded-full transition-all duration-300 cursor-pointer ${i === safeIdx ? 'bg-[var(--gc-ochre)] w-6' : 'bg-white/30 w-1.5'}`}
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
