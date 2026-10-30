/* ============================================================================
   GULLYCAST — photography
   Every image below was downloaded and eyeballed: all of them are cricket.
   No football, no basketball, no tennis. One warm grade is applied to all of
   them in CSS so mixed sources read as one brand.

   To use your own photos later, replace the IDs below with full URLs and they
   will be used as-is (see `url()`).
   ========================================================================= */

'use client';
import { useState } from 'react';

/* Pexels photo ids. Every id below was opened on pexels.com and confirmed to
   be cricket — no football, no baseball. One warm grade is applied to all of
   them in CSS so mixed sources read as one brand.

   To use your own photos later, replace the ids with full URLs and they will
   be used as-is (see `url()`). */
const C = {
  /* batting action */
  batDust:    17628651,  /* batter mid-swing in a lush park */
  batLoft:    27594252,  /* batter in green kit, mid-swing */
  batShot:    13509631,  /* young batter in action, Gahunje */
  batDeliver: 30497263,  /* batter in yellow, sets up to face */
  batDive:    29047136,  /* fielder leaping for a catch under lights */
  batDrive:   3657154,   /* young batter, sweep shot */
  batPull:    28697945,  /* batter hitting through the line */
  batCrowd:   30671897,  /* batter facing the bowler, keeper behind */
  batRun:     35887613,  /* runner turning for the second run */
  batGloves:  33503569,  /* batter in pads playing a shot */
  batHelmet:  33851049,  /* young batter in a sunny match */
  batCrease:  13509965,  /* batter on a grass field, Gahunje */
  batKick:    3602833,   /* full-gear batter, sweep shot */
  batNets:    13067379,  /* young batter in Pune, helmet on, ready */
  batGully:   30719566,  /* young batter mid-shot on a dusty gully field */
  batWide:    35887612,  /* amateur match in full swing, sunny ground */
  batReady:   13470171,  /* batter in full gear, ready to face */
  batStrike:  35887624,  /* batter in yellow middling one */
  batKeeper:  30671899,  /* batter with the keeper crouched behind */
  batDuo:     30671910,  /* two batters, intense afternoon match */
  batImpact:  30229973,  /* two young cricketers, batting drill */
  batStroke:  29099295,  /* forward stroke, daytime match */
  batFocus:   3628912,   /* young cricketers, sunny outfield */
  batPair:    3718433,   /* batting and keeping, sunny day */
  batGreen:   10469894,  /* whites on a lush green square */
  batSweep:   3601184,   /* classic sweep, full gear */

  /* bowling */
  bowlLine:   28697897,  /* fast bowler at dusk under stadium lights */

  /* results and mood */
  batVictory: 11204757,  /* batter raises the bat to the sky */
  batKiss:    11204756,  /* batter kisses the bat, sunny day */
  batSunset:  31096662,  /* batter practising at sunset */
} as const;

export type PhotoKey = string;

const PEXELS = 'https://images.pexels.com/photos/';

/* Full overrides win, so a match can carry its own uploaded photo URL. */
const OVERRIDES: Record<string, string> = {};

const url = (key: PhotoKey, w: number, h?: number) => {
  const custom = OVERRIDES[key];
  if (custom && /^https?:\/\//i.test(custom)) {
    return h ? `${custom}?w=${w}&h=${h}&fit=crop&auto=compress` : `${custom}?w=${w}&auto=compress`;
  }

  /* a raw URL passed straight through */
  if (/^https?:\/\//i.test(key)) return key;

  const id = (C as Record<string, number>)[key];
  const crop = h ? `&h=${h}&fit=crop` : '';
  return id
    ? `${PEXELS}${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${w}${crop}`
    : `${PEXELS}${C.batDust}/pexels-photo-${C.batDust}.jpeg?auto=compress&cs=tinysrgb&w=${w}${crop}`;
};

/* Pick a photo for a match. Deterministic, so a match always looks the same,
   and status-aware, so a live match gets action and a finished one gets a
   ground or a crowd. Pools are wide enough that neighbours rarely collide. */
const BY_STATUS: Record<string, string[]> = {
  live: [
    'batDust', 'batLoft', 'batShot', 'batDeliver', 'batDive', 'batDrive',
    'batPull', 'batCrowd', 'batRun', 'batGloves', 'bowlLine', 'batHelmet',
    'batGully', 'batWide', 'batReady', 'batStrike', 'batKeeper', 'batDuo',
    'batImpact', 'batStroke', 'batFocus', 'batPair', 'batGreen', 'batSweep',
  ],
  upcoming: ['batNets', 'batStroke', 'batSweep', 'batKeeper', 'batKick', 'batReady', 'batFocus', 'batGreen'],
  done: ['batVictory', 'batKiss', 'batSunset', 'batWide', 'batCrease', 'batImpact', 'batGreen'],
};

export function photoFor(seed: string, status: string): string {
  const pool = BY_STATUS[status] ?? BY_STATUS.upcoming;
  /* FNV-1a, so the whole id is used, not just its last few characters */
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return pool[h % pool.length];
}

export { C as PHOTO_IDS };

/* Stitched cricket ball, used as the failed-image mark */
export function BallMark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className}
      stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"
      role="img" aria-label="Cricket ball">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M7.4 6.2c1.9 2.5 1.9 9.1 0 11.6" />
      <path d="M16.6 6.2c-1.9 2.5-1.9 9.1 0 11.6" />
      <path d="m8.2 8.6-1.6-1.2M7.2 12H5.2M8.2 15.4l-1.6 1.2" />
      <path d="m15.8 8.6 1.6-1.2M16.8 12h2M15.8 15.4l1.6 1.2" />
    </svg>
  );
}

type PhotoProps = {
  photo: PhotoKey;
  alt?: string;
  /** width hint for the CDN, in px */
  w?: number;
  /** height hint, for crops that are not 16:9 */
  h?: number;
  className?: string;
  ratio?: string;
  scrim?: 'none' | 'soft' | 'hard' | 'bottom';
  lazy?: boolean;
};

export function Photo({
  photo, alt = '', w = 900, h, className = '', ratio, scrim = 'none', lazy = true,
}: PhotoProps) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  return (
    <div
      className={`gc-ph ${className}`}
      style={ratio ? { aspectRatio: ratio } : undefined}
      data-state={state}
    >
      {/* one warm grade on every image in the product */}
      <span className="gc-ph__grade" aria-hidden="true" />

      {state !== 'error' && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url(photo, w, h)}
          alt={alt}
          loading={lazy ? 'lazy' : 'eager'}
          decoding="async"
          onLoad={() => setState('ready')}
          onError={() => setState('error')}
        />
      )}

      {state === 'loading' && <span className="gc-ph__skeleton" aria-hidden="true" />}

      {state === 'error' && (
        <span className="gc-ph__fallback" role="img" aria-label={alt || 'Image unavailable'}>
          <BallMark size={30} />
        </span>
      )}

      {scrim !== 'none' && <span className={`gc-ph__scrim gc-ph__scrim--${scrim}`} aria-hidden="true" />}
    </div>
  );
}

/* Team logo: circular with a coloured ring, falls back to initials */
const TEAM_COLORS: Record<string, string> = {
  clay: '#C07A4E', sage: '#7E9B6E', mustard: '#C9A227', dustyblue: '#6B8BA8',
  plum: '#8A6A96', teal: '#4E8C86', rust: '#A34A3A', olive: '#7A7A45',
};
const TEAM_ORDER = Object.keys(TEAM_COLORS);

/* The same team name always gets the same colour. */
export function teamColor(name: string): string {
  let h = 0;
  const s = (name || '?').toLowerCase();
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return TEAM_COLORS[TEAM_ORDER[h % TEAM_ORDER.length]];
}

export function teamInitials(name: string): string {
  return (name || '?')
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

export function TeamAvatar({
  team, name, size = 'md', ring = false, overlap = false, className = '',
}: {
  team: string;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  ring?: boolean;
  overlap?: boolean;
  className?: string;
}) {
  const isUrl = /^https?:\/\//i.test(team || '');
  const [failed, setFailed] = useState(false);
  const c = teamColor(isUrl ? (name || '') : team);
  const px = { xs: 26, sm: 32, md: 40, lg: 56 }[size];

  const inner = isUrl && !failed ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={team}
      alt=""
      onError={() => setFailed(true)}
      className="absolute inset-0 h-full w-full object-contain p-1.5"
      style={{ background: '#f3ece0' }}
    />
  ) : (
    <span
      className="absolute inset-0 grid place-items-center font-bold"
      style={{
        background: `${c}4d`,
        color: '#FFF8F2',
        fontSize: Math.round(px * 0.38),
        fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
      }}
    >
      {teamInitials(team)}
    </span>
  );

  const avatar = (
    <span
      className={`gc-avatar gc-avatar--${size} ${overlap && !ring ? 'gc-avatar--overlap' : ''} ${className}`}
      style={{ width: px, height: px }}
      title={isUrl ? undefined : team}
    >
      {inner}
    </span>
  );

  if (!ring) return avatar;

  return (
    <span className={`gc-avatar-ring ${overlap ? 'gc-avatar-ring--overlap' : ''}`} style={{ borderColor: c }}>
      {avatar}
    </span>
  );
}
