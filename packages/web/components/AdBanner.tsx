'use client';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/api';

interface Ad { id: string; title: string; image_url: string; link_url: string | null; sponsor_name?: string; }

function safeHref(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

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
        <img src={activeAd.image_url} alt={activeAd.title} decoding="async" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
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

  const activeHref = safeHref(activeAd.link_url);

  return (
    <div className="gc-low-chip-surface absolute top-2.5 right-2.5 sm:top-[64px] sm:right-3 z-20 max-w-[210px] sm:max-w-[250px] rounded-xl border border-white/15 bg-[#070b16]/88 backdrop-blur-md shadow-xl p-1.5 pr-7 transition-opacity duration-300">
      {activeHref ? (
        <a
          href={activeHref}
          target="_blank"
          rel="noopener noreferrer"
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
  const DURATION_SEC = 8;
  const [idx, setIdx] = useState(0);
  const [timer, setTimer] = useState(DURATION_SEC);
  const trackedImpressions = useRef<Set<string>>(new Set());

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
  const hasSponsor = Boolean(ad.sponsor_name && ad.sponsor_name.trim());
  const progressPct = Math.min(100, Math.max(0, ((DURATION_SEC - timer + 1) / DURATION_SEC) * 100));

  return (
    <div className="w-full h-full bg-[#05070e] overflow-hidden select-none" style={{ minHeight: '100%' }}>
      <div className="relative w-full h-full flex flex-col">

        {/* Top segmented progress bar (TV commercial cue) */}
        <div className="absolute top-0 left-0 right-0 z-30 flex gap-1 px-2.5 pt-2">
          {ads.map((a, i) => (
            <div key={a.id} className="h-[3px] flex-1 rounded-full bg-white/20 overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--gc-ochre)] transition-all duration-1000 ease-linear"
                style={{
                  width: i < safeIdx ? '100%' : i === safeIdx ? `${progressPct}%` : '0%',
                }}
              />
            </div>
          ))}
        </div>

        {/* Broadcast header bar */}
        <div className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between gap-2 px-3 sm:px-4 pt-4 pb-6 bg-gradient-to-b from-black/85 via-black/45 to-transparent pointer-events-none">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--gc-ochre)] text-[#0d111f] px-2 py-0.5 text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.1em] shadow">
              <span className="w-1.5 h-1.5 rounded-full bg-[#0d111f] animate-pulse" />
              Ad Break
            </span>
            <span className="text-[10.5px] sm:text-[11.5px] font-semibold uppercase tracking-[0.1em] text-white/80">
              Sponsored
            </span>
          </div>
          <div className="gc-low-chip-surface flex items-center gap-2 bg-black/65 backdrop-blur-md border border-white/15 px-2.5 py-1 rounded-md">
            <span className="text-white/90 text-[10.5px] sm:text-[11px] font-semibold tabular-nums">
              {ads.length > 1 ? `Ad ${safeIdx + 1} of ${ads.length} · ` : ''}{timer}s
            </span>
          </div>
        </div>

        {/* Creative Stage */}
        {ads.map((a, i) => {
          const isCurrent = i === safeIdx;
          const adHref = safeHref(a.link_url);
          const creative = (
            <img
              src={a.image_url}
              alt={a.title}
              loading={isCurrent ? 'eager' : 'lazy'}
              decoding="async"
              referrerPolicy="no-referrer"
              className="relative z-10 max-w-[92%] max-h-[78%] sm:max-h-[82%] object-contain rounded-lg shadow-[0_24px_64px_rgba(0,0,0,0.75)] ring-1 ring-white/15"
              style={{
                animation: isCurrent ? 'gcAdKenBurns 8s ease-out forwards' : undefined,
              }}
            />
          );
          return (
            <div
              key={a.id}
              className={`absolute inset-0 flex items-center justify-center transition-opacity duration-700 ${isCurrent ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
            >
              {/* Ambient studio backdrop — mount only for active slide to save GPU/RAM on mobile */}
              {isCurrent && (
                <img
                  src={a.image_url}
                  alt=""
                  aria-hidden
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="gc-ad-ambient-blur absolute inset-0 w-full h-full object-cover scale-125 opacity-50"
                />
              )}
              {/* Studio vignette */}
              <div
                className="absolute inset-0 z-[1]"
                style={{
                  background: 'radial-gradient(ellipse at center, rgba(5,7,14,0.18) 0%, rgba(5,7,14,0.68) 78%, rgba(5,7,14,0.92) 100%)',
                }}
              />
              {/* Diagonal glass sheen */}
              <div
                className="absolute inset-0 z-[2] pointer-events-none"
                style={{
                  background: 'linear-gradient(115deg, transparent 32%, rgba(255,255,255,0.06) 50%, transparent 68%)',
                  backgroundSize: '220% 100%',
                  animation: 'adShimmer 4s linear infinite',
                }}
              />
              {adHref ? (
                <a
                  href={adHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackClick(a.id)}
                  className="relative z-10 w-full h-full flex items-center justify-center cursor-pointer"
                >
                  {creative}
                </a>
              ) : (
                <div className="relative z-10 w-full h-full flex items-center justify-center">
                  {creative}
                </div>
              )}
            </div>
          );
        })}

        <style>{`
          @keyframes adShimmer {
            0%   { background-position: 220% 0; }
            100% { background-position: -220% 0; }
          }
          @keyframes gcAdKenBurns {
            0%   { transform: scale(0.985); }
            100% { transform: scale(1.015); }
          }
        `}</style>

        {/* Prev / Next arrows */}
        {ads.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous sponsor"
              onClick={() => setIdx((i) => (i - 1 + ads.length) % ads.length)}
              className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/65 hover:bg-black/90 border border-white/15 flex items-center justify-center transition-colors z-20 cursor-pointer"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.4"><path d="m15 18-6-6 6-6"/></svg>
            </button>
            <button
              type="button"
              aria-label="Next sponsor"
              onClick={() => setIdx((i) => (i + 1) % ads.length)}
              className="absolute right-2.5 sm:right-3 top-1/2 -translate-y-1/2 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/65 hover:bg-black/90 border border-white/15 flex items-center justify-center transition-colors z-20 cursor-pointer"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.4"><path d="m9 18 6-6-6-6"/></svg>
            </button>
          </>
        )}

        {/* Broadcast lower-third sponsor bar */}
        <div className="absolute bottom-0 left-0 right-0 z-20 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-3 sm:px-5 pt-8 pb-3 sm:pb-4">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="w-[3px] h-4 rounded-full bg-[var(--gc-ochre)] shrink-0" />
                <p className="text-white text-sm sm:text-base font-bold truncate leading-tight">
                  {hasSponsor ? ad.sponsor_name : ad.title}
                </p>
              </div>
              <p className="text-white/70 text-[11px] sm:text-xs truncate pl-3 mt-0.5">
                {hasSponsor ? `${ad.title} · ` : ''}Live match resumes shortly
              </p>
            </div>

            {(() => {
              const lowerHref = safeHref(ad.link_url);
              if (!lowerHref) return null;
              return (
                <a
                  href={lowerHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackClick(ad.id)}
                  className="shrink-0 inline-flex items-center gap-1.5 min-h-[34px] sm:min-h-[38px] px-3 sm:px-4 rounded-lg bg-[var(--gc-ochre)] hover:brightness-110 text-[#0d111f] text-[11.5px] sm:text-xs font-bold transition-all shadow-lg"
                >
                  <span>Visit Sponsor</span>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M7 17 17 7" />
                    <path d="M8 7h9v9" />
                  </svg>
                </a>
              );
            })()}
          </div>
        </div>

      </div>
    </div>
  );
}
