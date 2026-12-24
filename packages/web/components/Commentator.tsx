'use client';
import { useEffect, useState } from 'react';
import {
  CAST,
  MeteonetsToon,
  TOONS,
  normalizeCastId,
  normalizeToonId,
  type CastId,
  type ToonId,
} from '@/components/CommentatorCast';

type Reaction = 'talk' | 'celebrate' | 'big' | 'shock';

interface Props {
  visible: boolean;
  text: string;
  speaking: boolean;
  charId?: string;
  toonId?: ToonId;
  momentTag?: string;
}

function detectReaction(text: string, momentTag?: string): Reaction {
  const tag = String(momentTag || '').toUpperCase();
  if (tag === 'WICKET' || tag === 'HAT-TRICK' || tag === 'TWIST') return 'shock';
  if (tag === 'SIX' || tag === 'STREAK' || tag === 'CLUTCH') return 'big';
  if (tag === 'FOUR' || tag === 'FREE HIT') return 'celebrate';
  if (/\bwicket|out |caught|bowled|lbw|stumped|hat-trick|gilli/i.test(text)) return 'shock';
  if (/\bsix|chhakka|maximum|over the ropes|massive|gallery/i.test(text)) return 'big';
  if (/\bfour|chauka|boundary|free hit|cracks/i.test(text)) return 'celebrate';
  return 'talk';
}

const MOMENT_BADGE: Record<Exclude<Reaction, 'talk'>, { label: string; bg: string; fg: string }> = {
  big:       { label: '6!', bg: '#ef4444', fg: '#ffffff' },
  celebrate: { label: '4!', bg: '#22ff88', fg: '#041a10' },
  shock:     { label: 'W!', bg: '#fbbf24', fg: '#1a1202' },
};

/* Floating Meteonets 3D vinyl toon standing above the Watch page commentary ticker */
export default function Commentator({ visible, text, speaking, charId = 'kabir', toonId = 'wrestler', momentTag }: Props) {
  const resolvedVoice: CastId = normalizeCastId(charId);
  const resolvedToon: ToonId = normalizeToonId(toonId);
  const voiceEntry = CAST[resolvedVoice];
  const toonEntry = TOONS[resolvedToon];
  const [reaction, setReaction] = useState<Reaction>('talk');

  useEffect(() => {
    if (!text) {
      setReaction('talk');
      return;
    }
    const r = detectReaction(text, momentTag);
    setReaction(r);
    if (r === 'talk') return;
    const t = setTimeout(() => setReaction('talk'), r === 'big' ? 2800 : 1900);
    return () => clearTimeout(t);
  }, [text, momentTag]);

  const badge = reaction !== 'talk' ? MOMENT_BADGE[reaction] : null;
  const tagLabel =
    momentTag && ['HAT-TRICK', 'STREAK', 'CLUTCH', 'TWIST', 'FREE HIT'].includes(momentTag.toUpperCase())
      ? momentTag.toUpperCase()
      : badge?.label;

  return (
    <div
      aria-hidden="true"
      className={`fixed z-[45] bottom-[54px] sm:bottom-[58px] left-2 sm:left-4 max-w-[calc(100vw-16px)] pointer-events-none select-none transition-all duration-200 ${
        visible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-4 scale-95'
      }`}
    >
      <div className="relative flex items-end gap-2 sm:gap-2.5">
        {/* Poster-style corner-bracket stage matched to Gullycast palette */}
        <div
          className="relative w-[68px] h-[68px] sm:w-[92px] sm:h-[92px] shrink-0 grid place-items-center bg-[var(--gc-sunken)]/90 backdrop-blur-md rounded-xl meteo-brackets transition-shadow duration-200 p-1"
          style={{
            color: speaking && visible ? toonEntry.accent : 'var(--gc-border-strong)',
            boxShadow: speaking && visible
              ? `0 16px 36px rgba(0,0,0,0.52), 0 0 24px ${toonEntry.glow}`
              : '0 12px 26px rgba(0,0,0,0.42)',
          }}
        >
          <MeteonetsToon
            id={resolvedToon}
            size={80}
            speaking={speaking && visible}
            mood={reaction}
            idle={visible && !speaking}
            className="w-full h-full -mt-1 sm:-mt-2"
          />
          {tagLabel && (
            <span
              className="cmt-badge-pop absolute -top-2 -right-2 px-1.5 sm:px-2 py-0.5 rounded-md text-[10px] sm:text-[11px] font-black tracking-[0.04em] leading-none shadow-lg whitespace-nowrap"
              style={{
                background: badge?.bg || toonEntry.accent,
                color: badge?.fg || '#051018',
                fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
              }}
            >
              {tagLabel}
            </span>
          )}
        </div>

        {/* Compact readout tucked right beside the toon */}
        <div className="mb-1 sm:mb-1.5 min-w-0 max-w-[160px] sm:max-w-none rounded-lg bg-[var(--gc-sunken)]/92 backdrop-blur-md border border-[var(--gc-border-strong)] px-2 sm:px-2.5 py-1.5 shadow-[0_10px_24px_rgba(0,0,0,0.42)]">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="text-[12px] sm:text-[12.5px] font-bold tracking-[0.03em] text-[var(--gc-text)] leading-none truncate"
              style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}
            >
              {toonEntry.name}
            </span>
            <span className="text-[10px] sm:text-[10.5px] text-[var(--gc-text-3)] leading-none shrink-0">
              · {voiceEntry.name}
            </span>
          </div>
          <div className="flex items-center gap-1.5 mt-1">
            <div className={`cmt-eq ${speaking && visible ? 'is-on' : ''}`}>
              <i style={{ background: toonEntry.accent }} />
              <i style={{ background: toonEntry.accent }} />
              <i style={{ background: toonEntry.accent }} />
              <i style={{ background: toonEntry.accent }} />
            </div>
            <span className="text-[10px] text-[var(--gc-text-2)] leading-none truncate">
              {speaking ? 'Speaking' : voiceEntry.role}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
