'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';

type Step = {
  title: string;
  detail: string;
  accents: string;
};

const STEPS: Step[] = [
  {
    title: 'Matches — match banao',
    detail: 'Team names + logo, venue/date set karo. Match "Upcoming" banega — abhi viewersko live nahi dikhega.',
    accents: '#d9a441',
  },
  {
    title: 'Streams — camera jodo',
    detail: 'Match select → camera naam → YouTube/HLS link paste. Yehi link watch page pe viewersko chalta hai.',
    accents: '#5b7c99',
  },
  {
    title: 'Score — go live + score karo',
    detail: 'Score tab pe match pick karo → toss wizard → Playing XI → openers → ball buttons se score. Yahi first activity match ko LIVE kar deti hai aur sabko push jaata hai.',
    accents: '#4f8a5b',
  },
  {
    title: 'Highlights — 4/6/W auto-capture',
    detail: 'YT tracker card me "Mark stream start" ek daba do — uske baad har 4/6/W wale button pe clip automatic save hot hai.',
    accents: '#a34a3a',
  },
  {
    title: 'End match — summary + reel',
    detail: 'End Match dabate ho: summary snapshot save hota hai, highlights reel clips bante hain, match "Completed" ho jaata hai — live banner bhi khatam.',
    accents: '#8a5c9c',
  },
];

const KEY = 'gc_admin_guide_seen_v1';

export default function AdminGuide() {
  const [open, setOpen] = useState(false);

  // once-ever: check on mount (client only)
  useEffect(() => {
    if (!localStorage.getItem(KEY)) setOpen(true);
    // reopenable from the navbar "?" button
    const onOpen = () => setOpen(true);
    window.addEventListener('gc-admin-guide-open', onOpen);
    return () => window.removeEventListener('gc-admin-guide-open', onOpen);
  }, []);

  function close() {
    try { localStorage.setItem(KEY, '1'); } catch {}
    setOpen(false);
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-[2px]"
      onClick={close}
      role="dialog"
      aria-modal="true"
      aria-label="Admin Guide"
    >
      <div
        className="relative w-full sm:max-w-lg bg-[var(--gc-surface)] border border-[var(--gc-border-strong)]
                   rounded-t-[16px] sm:rounded-[16px] flex flex-col overflow-hidden animate-float-up"
        style={{ maxHeight: '88vh', boxShadow: '0 16px 48px rgba(0,0,0,.5)', animationFillMode: 'forwards' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-[3px] w-full flex-shrink-0" style={{ background: 'var(--gc-ochre)' }} />

        <div className="px-5 pt-5 pb-4 flex items-start justify-between gap-4 flex-shrink-0">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <Image src="/gullycast-logo-admin.svg" alt="Gullycast Admin" width={92} height={28} priority />
              <span className="text-[10px] font-black bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] border border-[var(--gc-ochre)]/30 px-2 py-0.5 rounded-full tracking-wider">GUIDE</span>
            </div>
            <h2 className="font-anton text-[22px] leading-none tracking-[0.01em] text-[var(--gc-text)]">
              Match kaise broadcast karein — 1 min guide
            </h2>
          </div>
          <button
            onClick={close}
            aria-label="Close guide"
            className="w-9 h-9 rounded-[8px] bg-[var(--gc-raised)] hover:bg-[var(--gc-sunken)] border border-[var(--gc-border)] flex items-center justify-center text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-colors flex-shrink-0"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        <div className="overflow-y-auto flex-1 px-4 pb-4 flex flex-col gap-2">
          {STEPS.map((s, i) => (
            <div
              key={s.title}
              className="flex items-start gap-3 px-4 py-3.5 rounded-[12px] bg-[var(--gc-sunken)] border border-[var(--gc-border)] hover:border-[var(--gc-border-strong)] transition-colors"
            >
              <span
                className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 text-[13px] font-black tabular-nums mt-0.5"
                style={{ background: `${s.accents}1f`, color: s.accents, border: `1px solid ${s.accents}3d` }}
              >
                {i + 1}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-[14px] font-bold text-[var(--gc-text)] leading-tight mb-1">{s.title}</p>
                <p className="text-[12.5px] text-[var(--gc-text-3)] leading-relaxed">{s.detail}</p>
              </div>
            </div>
          ))}

          <p className="text-[11.5px] text-[var(--gc-text-3)] px-2 pt-1 leading-relaxed">
            Tip: AI Commentary Score tab ke andar on/off hota hai, ad breaks Advertise tab se chalte hain, aur
            Setup tab pe sirf 2 tareeka hain — <b>WebRTC</b> (apna mobile camera Go Live) ya <b>YouTube URL</b>
            paste. Iss guide ko wapas
            kholne ke liye navbar ke <span className="text-[var(--gc-ochre-ink)] font-bold">?</span> button use karo.
          </p>
        </div>

        <div className="px-4 pb-5 pt-3 border-t border-[var(--gc-border)] flex-shrink-0">
          <button
            onClick={close}
            className="w-full py-3 rounded-xl bg-[var(--gc-ochre)] hover:opacity-85 text-[var(--gc-bg)] font-bold text-sm transition-all"
          >
            Samajh gaya — chalo panel pe
          </button>
        </div>
      </div>
    </div>
  );
}
