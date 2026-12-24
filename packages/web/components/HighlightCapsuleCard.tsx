'use client';

import React from 'react';
import { formatTime } from '@/lib/highlightClip';

export interface HighlightCapsuleProps {
  type: string;
  label?: string;
  batter?: string;
  ytSeconds?: number;
  durationSec?: number;
  timeLabel?: string;
  matchTitle?: string;
  orderNumber?: number;
  variant?: 'full' | 'mini';
  active?: boolean;
  playable?: boolean;
  className?: string;
}

interface CapsuleTheme {
  key: string;
  displayLabel: string;
  shortTag: string;
  eyebrowDefault: string;
  momentWord: string;
  glowBg: string;
  hoverGlow: string;
  accentHex: string;
  miniLabel: string;
  carouselLeft?: string;
  carouselRight?: string;
}

const CAPSULE_THEMES: Record<string, CapsuleTheme> = {
  // Card 1 — Crimson → Coral → Warm Peach glow (exact replica of top "162°/198°" card)
  W: {
    key: 'W',
    displayLabel: 'OUT',
    shortTag: 'WKT',
    eyebrowDefault: 'WICKET FALL',
    momentWord: 'WICKET',
    glowBg:
      'radial-gradient(ellipse 64% 130% at 96% 24%, #fff0d8 0%, #ffaf7a 22%, #ee4723 50%, #a41016 74%, transparent 96%), linear-gradient(90deg, rgba(16,17,20,0) 24%, rgba(160,18,22,0.52) 52%, rgba(236,72,38,0.88) 78%, rgba(255,214,170,0.92) 100%)',
    hoverGlow: '0 14px 34px -10px rgba(238,71,35,0.52)',
    accentHex: '#ff7a59',
    miniLabel: 'WKT',
  },
  // Card 2 — Dark Obsidian → Golden Sun Orb + Olive Rim (exact replica of "GOOD MORNING" card)
  '6': {
    key: '6',
    displayLabel: 'BIG SIX',
    shortTag: 'SIX',
    eyebrowDefault: 'MAXIMUM HIT',
    momentWord: 'SIX',
    glowBg:
      'radial-gradient(circle at 73% 56%, #ffd166 0%, #f59e0b 26%, #b45309 50%, rgba(44,50,36,0.5) 74%, transparent 92%), linear-gradient(90deg, rgba(16,17,20,0) 28%, rgba(36,30,18,0.45) 56%, rgba(92,98,62,0.68) 100%)',
    hoverGlow: '0 14px 34px -10px rgba(245,158,11,0.48)',
    accentHex: '#fbbf24',
    miniLabel: 'SIX',
  },
  // Card 3 — Slate Mist → Indigo-Periwinkle Glow + Drop (exact replica of "NO WATER" card)
  NB: {
    key: 'NB',
    displayLabel: 'NO BALL',
    shortTag: 'NB',
    eyebrowDefault: 'FREE HIT',
    momentWord: 'NO-BALL',
    glowBg:
      'radial-gradient(ellipse 68% 120% at 72% 72%, rgba(99,102,241,0.72) 0%, rgba(129,140,248,0.45) 38%, rgba(100,116,139,0.28) 68%, transparent 94%), linear-gradient(90deg, rgba(16,17,20,0) 22%, rgba(112,118,128,0.34) 60%, rgba(165,168,176,0.46) 100%)',
    hoverGlow: '0 14px 34px -10px rgba(99,102,241,0.46)',
    accentHex: '#818cf8',
    miniLabel: 'NB',
  },
  // Card 4 — Deep Violet → Lavender Haze + Peach Bokeh Carousel (exact replica of "ESPRESSO" card)
  WD: {
    key: 'WD',
    displayLabel: 'WIDE',
    shortTag: 'WD',
    eyebrowDefault: 'EXTRA RUN',
    momentWord: 'WIDE',
    glowBg:
      'radial-gradient(circle at 75% 24%, rgba(251,146,60,0.48) 0%, transparent 46%), radial-gradient(ellipse 66% 120% at 64% 88%, rgba(168,85,247,0.88) 0%, rgba(126,34,206,0.62) 42%, rgba(71,85,105,0.26) 76%, transparent 96%), linear-gradient(90deg, rgba(16,17,20,0) 24%, rgba(88,68,112,0.35) 58%, rgba(148,142,162,0.42) 100%)',
    hoverGlow: '0 14px 34px -10px rgba(168,85,247,0.46)',
    accentHex: '#c084fc',
    miniLabel: 'WIDE',
    carouselLeft: 'NB',
    carouselRight: '4',
  },
  // Card 5 — Deep Emerald-Teal Glow + Diagonal Mint Ribbon (exact replica of "ALL DONE / ENJOY!" card)
  '4': {
    key: '4',
    displayLabel: 'FOUR!',
    shortTag: 'FOUR',
    eyebrowDefault: 'BOUNDARY',
    momentWord: 'FOUR',
    glowBg:
      'radial-gradient(ellipse 72% 130% at 78% 28%, rgba(52,211,153,0.72) 0%, rgba(16,185,129,0.52) 38%, rgba(6,78,59,0.62) 72%, transparent 96%), linear-gradient(90deg, rgba(16,17,20,0) 26%, rgba(8,58,48,0.42) 55%, rgba(16,118,96,0.68) 100%)',
    hoverGlow: '0 14px 34px -10px rgba(16,185,129,0.46)',
    accentHex: '#34d399',
    miniLabel: 'FOUR',
  },
};

export function getCapsuleTheme(type: string): CapsuleTheme {
  return CAPSULE_THEMES[type] || CAPSULE_THEMES['4'];
}

/** Compact ambient backdrop used on the Highlights page hero (replaces raw YT thumbnail). */
export function HighlightHeroAtmosphere({ type }: { type?: string }) {
  const theme = getCapsuleTheme(type || '6');
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div
        className="absolute inset-0 opacity-45"
        style={{ background: theme.glowBg }}
      />
      <div
        className="absolute inset-0 opacity-35"
        style={{
          backgroundImage: 'radial-gradient(rgba(255,255,255,0.08) 0.75px, transparent 0.75px)',
          backgroundSize: '4px 4px',
        }}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-[var(--gc-surface)] via-[var(--gc-surface)]/80 to-[var(--gc-surface)]/35" />
    </div>
  );
}

/** Tiny inline geometric icon matching the reference card's top-left green status bar. */
function BatteryBarIcon() {
  return (
    <span className="relative inline-flex flex-col items-center shrink-0" aria-hidden="true">
      <span className="w-[3px] h-[1.5px] rounded-t-[1px] bg-[#6ee7b7]/80" />
      <span
        className="w-[5.5px] h-[10px] rounded-[1.5px] bg-[#34d399]"
        style={{ boxShadow: '0 0 8px rgba(52,211,153,0.65)' }}
      />
    </span>
  );
}

/** Tiny 4-dot diamond icon (reference "GRIND LEVEL" icon). */
function MomentGridIcon() {
  return (
    <svg
      width="10"
      height="10"
      viewBox="0 0 12 12"
      fill="none"
      className="shrink-0 text-[#fb923c]"
      aria-hidden="true"
    >
      <circle cx="3" cy="3" r="1.45" fill="currentColor" />
      <circle cx="9" cy="3" r="1.45" fill="currentColor" />
      <circle cx="6" cy="6" r="1.2" fill="currentColor" fillOpacity="0.85" />
      <circle cx="3" cy="9" r="1.45" fill="currentColor" />
      <circle cx="9" cy="9" r="1.45" fill="currentColor" />
    </svg>
  );
}

/** Tiny cyan droplet icon (reference "WATER TEMP" icon). */
function ClipDropIcon() {
  return (
    <svg
      width="10"
      height="10"
      viewBox="0 0 14 14"
      fill="none"
      className="shrink-0 text-[#5eead4]"
      aria-hidden="true"
    >
      <path
        d="M7 1.6C7 1.6 2.8 6.4 2.8 9a4.2 4.2 0 1 0 8.4 0C11.2 6.4 7 1.6 7 1.6Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Subtle geometric emblem rendered behind the right headline, matching the reference cards. */
function ThemeBackdropShape({ type }: { type: string }) {
  if (type === '6') {
    // Glowing solar orb rising behind "BIG SIX"
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-[10%] top-1/2 -translate-y-1/2 w-[92px] h-[92px] sm:w-[114px] sm:h-[114px] rounded-full"
        style={{
          background:
            'radial-gradient(circle at 46% 42%, rgba(255,232,148,0.82) 0%, rgba(245,158,11,0.52) 48%, rgba(234,88,12,0.18) 76%, transparent 100%)',
          boxShadow: 'inset 0 2px 12px rgba(255,244,200,0.45)',
        }}
      />
    );
  }

  if (type === '4') {
    // Translucent angled mint ribbon/check behind "FOUR!"
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-[15%] top-1/2 -translate-y-1/2 w-[26px] h-[118px] rotate-[28deg] rounded-sm"
        style={{
          background: 'linear-gradient(180deg, rgba(167,243,208,0.42) 0%, rgba(52,211,153,0.14) 70%, transparent 100%)',
        }}
      />
    );
  }

  if (type === 'NB') {
    // Translucent glowing water-drop / ball silhouette behind "NO BALL"
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 80 96"
        className="pointer-events-none absolute right-[15%] top-1/2 -translate-y-1/2 w-[66px] h-[78px] sm:w-[78px] sm:h-[92px] opacity-65"
      >
        <defs>
          <linearGradient id="gc-nb-drop" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(199,210,254,0.68)" />
            <stop offset="55%" stopColor="rgba(99,102,241,0.58)" />
            <stop offset="100%" stopColor="rgba(79,70,229,0.28)" />
          </linearGradient>
        </defs>
        <path
          d="M40 6C40 6 10 42 10 62a30 30 0 0 0 60 0C70 42 40 6 40 6Z"
          fill="url(#gc-nb-drop)"
        />
      </svg>
    );
  }

  if (type === 'WD') {
    // Soft warm bokeh spheres behind "WIDE"
    return (
      <>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-[20%] top-[10%] w-[52px] h-[52px] rounded-full blur-[2px]"
          style={{ background: 'rgba(253,186,116,0.28)' }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-[11%] top-[28%] w-[36px] h-[36px] rounded-full blur-[2px]"
          style={{ background: 'rgba(233,213,255,0.26)' }}
        />
      </>
    );
  }

  return null;
}

export default function HighlightCapsuleCard({
  type,
  label,
  batter,
  ytSeconds,
  durationSec,
  timeLabel,
  matchTitle,
  orderNumber,
  variant = 'full',
  active = false,
  playable = true,
  className = '',
}: HighlightCapsuleProps) {
  const theme = getCapsuleTheme(type);
  const clipDuration = durationSec && durationSec > 0
    ? formatTime(durationSec)
    : (type === '6' || type === 'W' ? '0:10' : type === '4' ? '0:08' : '0:06');
  const displayClock =
    timeLabel || (typeof ytSeconds === 'number' && Number.isFinite(ytSeconds) ? formatTime(ytSeconds) : clipDuration);
  const batterShort = (batter || '').trim().split(/\s+/).slice(0, 2).join(' ');
  const secondaryMeta = batterShort || (matchTitle ? matchTitle.split(' vs ')[0] : theme.eyebrowDefault);
  const rightEyebrow = batterShort ? batterShort : (orderNumber ? `MOMENT #${String(orderNumber).padStart(2, '0')}` : theme.eyebrowDefault);

  if (variant === 'mini') {
    return (
      <div
        className={`relative rounded-full p-[2.5px] bg-[#090a0d] transition-all duration-200 ${
          active ? 'scale-[1.03] opacity-100' : 'opacity-70 hover:opacity-95'
        } ${className}`}
        style={{
          boxShadow: active
            ? `0 0 0 1.5px ${theme.accentHex}, 0 8px 18px -6px rgba(0,0,0,0.65)`
            : '0 4px 12px -4px rgba(0,0,0,0.5)',
        }}
      >
        <div
          className="relative h-[46px] w-full rounded-full overflow-hidden flex items-center justify-between px-3 bg-[#111316]"
          style={{
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16), inset 0 -1px 2px rgba(0,0,0,0.7)',
          }}
        >
          <div className="pointer-events-none absolute inset-0" style={{ background: theme.glowBg }} />
          <div
            className="pointer-events-none absolute inset-0 opacity-50"
            style={{
              backgroundImage: 'radial-gradient(rgba(255,255,255,0.08) 0.65px, transparent 0.65px)',
              backgroundSize: '2.5px 2.5px',
            }}
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#111316] via-[#111316]/65 to-transparent" />

          <div className="relative z-[2] flex items-center gap-1.5 min-w-0">
            <span
              className="w-[4px] h-[9px] rounded-[1px] bg-[#34d399] shrink-0"
              style={{ boxShadow: '0 0 6px rgba(52,211,153,0.65)' }}
              aria-hidden="true"
            />
            <span className="text-[9.5px] font-semibold text-white/90 tabular-nums whitespace-nowrap">
              {clipDuration}
            </span>
          </div>

          <span
            className="relative z-[2] text-[15px] leading-none tracking-[0.04em] text-white font-extrabold drop-shadow-[0_1px_6px_rgba(0,0,0,0.45)] whitespace-nowrap"
            style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}
          >
            {theme.miniLabel}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`group/capsule relative w-full rounded-full p-[3.5px] sm:p-[4.5px] bg-[#0a0b0e] transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        playable ? 'hover:-translate-y-0.5' : 'opacity-80'
      } ${className}`}
      style={{
        boxShadow:
          '0 10px 26px -10px rgba(0,0,0,0.58), 0 0 0 1px rgba(255,255,255,0.06), inset 0 1px 0 rgba(255,255,255,0.08)',
      }}
    >
      {/* Subtle colored ambient glow on hover */}
      {playable && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[1px] rounded-full opacity-0 group-hover/capsule:opacity-100 transition-opacity duration-200"
          style={{ boxShadow: theme.hoverGlow }}
        />
      )}

      {/* Inner OLED Glass Display */}
      <div
        className="relative w-full h-[84px] sm:h-[96px] rounded-full overflow-hidden flex items-center justify-between bg-[#121317]"
        style={{
          boxShadow: 'inset 0 1px 1.5px rgba(255,255,255,0.18), inset 0 -2px 4px rgba(0,0,0,0.72)',
        }}
      >
        {/* Atmospheric gradient bloom on the right side */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ background: theme.glowBg }}
        />

        {/* Subtle OLED dot-matrix pixel mesh */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-65"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.075) 0.7px, transparent 0.7px)',
            backgroundSize: '3px 3px',
          }}
        />

        {/* Dark left fade so telemetry stack always reads with crisp contrast */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(16,17,20,0.96) 0%, rgba(16,17,20,0.88) 32%, rgba(16,17,20,0.38) 54%, rgba(16,17,20,0) 72%)',
          }}
        />

        {/* Theme geometric backdrop emblem (sun orb / ribbon / teardrop / bokeh) */}
        <ThemeBackdropShape type={theme.key} />

        {/* Subtle top curved glass reflection sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[44%]"
          style={{
            background: 'linear-gradient(180deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.02) 60%, transparent 100%)',
          }}
        />

        {/* LEFT TELEMETRY STACK */}
        <div className="relative z-[2] h-full flex flex-col justify-between py-[12px] sm:py-[14px] pl-[18px] sm:pl-[26px] pr-2 min-w-0 max-w-[52%]">
          {/* Top status bar + time */}
          <div className="flex items-center gap-2 min-w-0">
            <BatteryBarIcon />
            <span className="text-[11px] sm:text-[12.5px] leading-none font-semibold text-white/95 tabular-nums tracking-[0.02em] truncate">
              {displayClock}
            </span>
          </div>

          {/* Bottom two micro-metadata lines */}
          <div className="flex flex-col gap-[3px] min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <MomentGridIcon />
              <span className="text-[8.5px] sm:text-[9.5px] leading-none uppercase tracking-[0.05em] text-white/60 whitespace-nowrap">
                Moment
              </span>
              <span className="text-[9px] sm:text-[10px] leading-none uppercase font-bold tracking-[0.04em] text-white/95 truncate">
                {theme.momentWord}
              </span>
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              <ClipDropIcon />
              <span className="text-[8.5px] sm:text-[9.5px] leading-none uppercase tracking-[0.05em] text-white/60 whitespace-nowrap">
                Clip
              </span>
              <span className="text-[9px] sm:text-[10px] leading-none uppercase font-bold tracking-[0.04em] text-white/95 truncate tabular-nums">
                {clipDuration}
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT DISPLAY FOCAL ZONE */}
        <div className="relative z-[2] h-full flex-1 flex flex-col items-end sm:items-center justify-center pr-[18px] sm:pr-[28px] pl-1 min-w-0">
          {theme.key === 'W' ? (
            /* Exact replica of Card 1: huge condensed readout + slash duration ("OUT /0:10") */
            <div className="flex items-baseline justify-end sm:justify-center gap-0.5 min-w-0">
              <span
                className="text-[36px] sm:text-[46px] leading-[0.88] font-bold tracking-[-0.02em] text-[#fff6f2] drop-shadow-[0_2px_14px_rgba(140,12,12,0.45)]"
                style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}
              >
                {theme.displayLabel}
              </span>
              <span
                className="text-[14px] sm:text-[17px] leading-none font-semibold text-white/65 tabular-nums tracking-[0.01em] whitespace-nowrap"
                style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}
              >
                /{clipDuration}
              </span>
            </div>
          ) : theme.key === 'WD' ? (
            /* Exact replica of Card 4: eyebrow + flanking faded carousel choices */
            <div className="flex flex-col items-center justify-center gap-0.5 min-w-0 max-w-full">
              <span className="text-[8px] sm:text-[9px] leading-none uppercase tracking-[0.12em] font-semibold text-white/75 truncate max-w-full">
                {rightEyebrow}
              </span>
              <div
                className="flex items-baseline justify-center gap-2 sm:gap-2.5 leading-none min-w-0"
                style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}
              >
                <span className="hidden sm:inline text-[17px] font-bold uppercase tracking-[0.04em] text-white/25">
                  {theme.carouselLeft}
                </span>
                <span className="text-[26px] sm:text-[31px] font-extrabold uppercase tracking-[0.04em] text-white drop-shadow-[0_2px_12px_rgba(88,28,135,0.5)] whitespace-nowrap">
                  {theme.displayLabel}
                </span>
                <span className="hidden sm:inline text-[17px] font-bold uppercase tracking-[0.04em] text-white/25">
                  {theme.carouselRight}
                </span>
              </div>
            </div>
          ) : (
            /* Exact replica of Cards 2, 3, 5: crisp micro eyebrow + bold condensed headline */
            <div className="flex flex-col items-end sm:items-center justify-center gap-[3px] min-w-0 max-w-full">
              <span className="text-[8px] sm:text-[9.5px] leading-none uppercase tracking-[0.12em] font-semibold text-[#fff7e6]/85 truncate max-w-[140px] sm:max-w-[200px]">
                {rightEyebrow}
              </span>
              <span
                className="text-[27px] sm:text-[36px] leading-[0.9] font-extrabold uppercase tracking-[0.03em] text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.35)] whitespace-nowrap"
                style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}
              >
                {theme.displayLabel}
              </span>
            </div>
          )}
        </div>

        {/* Subtle interactive play indicator appearing smoothly on hover (never clutters idle state) */}
        {playable && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-[12px] top-[10px] z-[3] w-5 h-5 rounded-full bg-black/55 border border-white/25 flex items-center justify-center opacity-0 scale-90 group-hover/capsule:opacity-100 group-hover/capsule:scale-100 transition-all duration-150"
          >
            <svg width="8" height="8" viewBox="0 0 24 24" fill="currentColor" className="text-white ml-0.5">
              <polygon points="5 3 19 12 5 21 5 3" />
            </svg>
          </div>
        )}
      </div>
    </div>
  );
}
