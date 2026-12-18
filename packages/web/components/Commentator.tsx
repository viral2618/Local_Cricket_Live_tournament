'use client';
import { useEffect, useState } from 'react';
import { CAST, CommentatorBust, type CastId } from '@/components/CommentatorCast';

type Reaction = 'talk' | 'celebrate' | 'big' | 'shock';

interface Props {
  visible: boolean;
  text: string;
  speaking: boolean;
  charId?: string;
}

function detectReaction(text: string): Reaction {
  if (/\bwicket|out\b|caught|bowled|lbw|stumped|review|appeal|रन आउट|विकेट|आउट|बोल्ड|ख़त्म/i.test(text)) {
    return 'shock';
  }
  if (/\bsix|chhakka|maximum|over the ropes|massive|cleared|छक्का|बाउंड्री के पार|स्टैंड्स/i.test(text)) {
    return 'big';
  }
  if (/\bfour|chauka|boundary|cracks|pierces|चौका/i.test(text)) {
    return 'celebrate';
  }
  return 'talk';
}

const MOMENT_BADGE: Record<Exclude<Reaction, 'talk'>, { label: string; bg: string; fg: string }> = {
  big:       { label: '6!', bg: 'var(--gc-live)',  fg: '#ffffff' },
  celebrate: { label: '4!', bg: 'var(--gc-brand)', fg: '#1a2140' },
  shock:     { label: 'W!', bg: 'var(--gc-ochre)', fg: '#1a2140' },
};

/* Sleek, zero-JS-loop 2D broadcast badge floating cleanly above the ticker.
   Uses pure CSS compositor animations driven by audio playback state. */
export default function Commentator({ visible, text, speaking, charId = 'virat' }: Props) {
  const c = CAST[(charId as CastId)] ?? CAST.virat;
  const [reaction, setReaction] = useState<Reaction>('talk');

  useEffect(() => {
    if (!text) { setReaction('talk'); return; }
    const r = detectReaction(text);
    setReaction(r);
    if (r === 'talk') return;
    const t = setTimeout(() => setReaction('talk'), r === 'big' ? 2200 : 1500);
    return () => clearTimeout(t);
  }, [text]);

  const badge = reaction !== 'talk' ? MOMENT_BADGE[reaction] : null;

  return (
    <div
      aria-hidden="true"
      className={`fixed z-[45] bottom-[56px] left-2 sm:left-4 pointer-events-none select-none transition-all duration-200 max-w-[calc(100vw-1rem)] ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
      }`}
    >
      <div className="relative inline-flex items-center gap-2.5 rounded-[14px] border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] px-2.5 py-2 shadow-lg">
        <div className="relative">
          <CommentatorBust id={c.id} size={42} speaking={speaking && visible} />
          {speaking && visible && (
            <span
              className="cmt-pulse-ring"
              style={{ borderColor: c.accent }}
            />
          )}
        </div>

        <div className="min-w-0 pr-1">
          <div className="flex items-center gap-1.5">
            <span
              className="text-[12px] font-bold tracking-[0.04em] uppercase text-[var(--gc-text)] leading-none"
              style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}
            >
              {c.name}
            </span>
            <span className="text-[10px] text-[var(--gc-text-3)] leading-none">· {c.role}</span>
          </div>

          <div className={`cmt-eq mt-1.5 ${speaking && visible ? 'is-on' : ''}`}>
            <i style={{ background: c.accent }} />
            <i style={{ background: c.accent }} />
            <i style={{ background: c.accent }} />
            <i style={{ background: c.accent }} />
          </div>
        </div>

        {badge && (
          <span
            className="cmt-badge-pop ml-0.5 px-2 py-0.5 rounded-md text-[12px] font-black leading-none"
            style={{
              background: badge.bg,
              color: badge.fg,
              fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
            }}
          >
            {badge.label}
          </span>
        )}
      </div>
    </div>
  );
}
