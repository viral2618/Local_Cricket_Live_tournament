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

/* Pexels photo ids, grouped by what they actually show. */
const C = {
  /* batting action */
  batStreet:  28758998,  /* batter running on a dusty ground */
  batDust:    17628651,  /* batter playing a shot, tape-ball feel */
  batReach:   37080042,  /* batter celebrating on a local ground */
  batDive:    39423346,  /* fielder diving on a dusty ground, kids watching */
  batCrowd:   38297526,  /* bowler and batter in frame, crowd behind */
  batDeliver: 30497263,  /* bowler in delivery stride */
  batHelmet:  12732254,  /* batter close-up, helmet and bat */
  batGloves:  12732864,  /* batter mid-shot, green gloves */
  batNets:    13067379,  /* batter in front of practice nets */
  batShot:    13509631,  /* batter playing a shot, container ground */
  batLoft:    27594252,  /* batter swinging hard */
  batBands:   37145652,  /* batter with batting gloves */
  batDust2:   4747325,   /* batter hitting, dust in the air */
  batCrease:  13509965,  /* batter playing a shot */
  batStumps:  15347613,  /* batter at the crease */
  batTrees:   30387494,  /* batter hitting with trees behind, village feel */
  batDrive:   3657154,   /* batter lofted drive */
  batPull:    35330493,  /* batter pulling, crowd behind */
  batRun:     13509805,  /* batter running between the wickets */
  batKick:    3602833,   /* batter at the crease with stumps */

  /* bowling */
  bowlLine:   32157745,  /* bowler standing over the ball */
  bowlFeet:   9559761,   /* bowler's feet at the crease */
  bowlKid:    17628708,  /* young bowler in blue, street match */

  /* the ball */
  ballClose:  30401064,  /* red leather ball in hand */

  /* night and floodlights */
  nightFull:  36230651,  /* floodlit stadium, full house */
  nightFlag:  15862398,  /* flag in a floodlit stadium */

  /* people */
  celebrate:  17628624,  /* team celebrating, backs to camera */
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
    'batDust', 'batLoft', 'batShot', 'bowlDeliver', 'batDive', 'batDrive',
    'batPull', 'batCrowd', 'batRun', 'batGloves', 'nightFull', 'batHelmet',
  ],
  upcoming: ['batNets', 'batTrees', 'batStumps', 'bowlFeet', 'batKick', 'batBands'],
  done: ['celebrate', 'nightFlag', 'nightFull', 'batStreet', 'batCrease', 'batDust2'],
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
  team, size = 'md', ring = false, overlap = false, className = '',
}: {
  team: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  ring?: boolean;
  overlap?: boolean;
  className?: string;
}) {
  const isUrl = /^https?:\/\//i.test(team || '');
  const [failed, setFailed] = useState(false);
  const c = teamColor(isUrl ? '' : team);
  const px = { xs: 26, sm: 32, md: 40, lg: 56 }[size];

  const inner = isUrl && !failed ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={team}
      alt=""
      onError={() => setFailed(true)}
      className="absolute inset-0 h-full w-full object-cover"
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
      className={`gc-avatar gc-avatar--${size} ${overlap ? 'gc-avatar--overlap' : ''} ${className}`}
      style={{ width: px, height: px }}
      title={isUrl ? undefined : team}
    >
      {inner}
    </span>
  );

  if (!ring) return avatar;

  return (
    <span className="gc-avatar-ring" style={{ borderColor: c }}>
      {avatar}
    </span>
  );
}
