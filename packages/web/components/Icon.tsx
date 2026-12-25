/* ============================================================================
   GULLYCAST — icon set
   One line family at 1.75px stroke on a 24x24 grid, plus six custom cricket
   marks. Replaces the scattered hand-copied SVGs and every emoji-as-icon.
   ========================================================================= */

import type { SVGProps } from 'react';
import Image from 'next/image';

const P = {
  /* nav — the five primary destinations, refined geometry */
  home: 'M3.8 9.8 12 3.1l8.2 6.7M5.4 8.5V19a2 2 0 0 0 2 2h9.2a2 2 0 0 0 2-2V8.5M9.5 21v-5a2.5 2.5 0 0 1 5 0v5',
  trophy: 'M7.5 4.5h9V10a4.5 4.5 0 0 1-9 0V4.5ZM7.5 6H4.8A2.8 2.8 0 0 0 7.6 10.3M16.5 6h2.7a2.8 2.8 0 0 1-2.8 4.3M12 14.5V18M8.2 21h7.6M12 18v3',
  pin: 'M12 21.3s7.2-5.9 7.2-11.4a7.2 7.2 0 1 0-14.4 0C4.8 15.4 12 21.3 12 21.3ZM14.7 10a2.7 2.7 0 1 1-5.4 0 2.7 2.7 0 0 1 5.4 0Z',
  bell: 'M18.4 9.2a6.4 6.4 0 1 0-12.8 0c0 5.3-2.1 6.2-2.1 6.2h17s-2.1-.9-2.1-6.2M10.2 19.8a2.1 2.1 0 0 0 3.6 0',
  user: 'M12 12.4a4.3 4.3 0 1 0 0-8.6 4.3 4.3 0 0 0 0 8.6ZM4.3 20.7a7.7 7.7 0 0 1 15.4 0',

  /* controls */
  search: 'M11 3.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15ZM20.5 20.5l-4-4',
  chevR: 'm9 5 7 7-7 7',
  chevL: 'm15 5-7 7 7 7',
  chevD: 'm6 9 6 6 6-6',
  x: 'M18 6 6 18M6 6l12 12',
  check: 'm4.5 12.5 5 5 10-11',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  arrowR: 'M4 12h16m-6-6 6 6-6 6',
  arrowL: 'M20 12H4m6-6-6 6 6 6',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  filter: 'M4 6h16M7 12h10M10 18h4',
  refresh: 'M20.5 12a8.5 8.5 0 1 1-2.6-6.1M20.5 4v5h-5',

  /* media */
  play: 'M7 4.8 19 12 7 19.2V4.8Z',
  pause: 'M9 5v14M15 5v14',
  vol: 'M11 5 6.5 9H3v6h3.5L11 19V5ZM15.5 9.2a4 4 0 0 1 0 5.6M18 6.5a7.5 7.5 0 0 1 0 11',
  volX: 'M11 5 6.5 9H3v6h3.5L11 19V5Zm5 5 4 4m0-4-4 4',
  sliders: 'M4 7h10M18 7h2M4 17h4M12 17h8',
  expand: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5',
  pip: 'M3 5.5h18v13H3zM12 11.5h6.5V17H12z',
  goLive: 'M5 12h13m-6-6 6 6-6 6M5 5v14',
  camera: 'M3 8.5A2.5 2.5 0 0 1 5.5 6h1.8l1.2-2h6.9l1.2 2h1.9A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5Z',
  video: 'M3 6.5h12v11H3zM15 11l6-3v8l-6-3',
  radio: 'M12 9.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8ZM8.4 8.4a5 5 0 0 0 0 7.2M15.6 15.6a5 5 0 0 0 0-7.2M5.7 5.7a9 9 0 0 0 0 12.6M18.3 18.3a9 9 0 0 0 0-12.6',
  activity: 'M3.5 12h4l2.5-6.5 4 13L16.5 12h4',
  download: 'M12 4v10.5m-4-4 4 4 4-4M4.5 16.5v1.75a1.75 1.75 0 0 0 1.75 1.75h11.5a1.75 1.75 0 0 0 1.75-1.75V16.5',
  share: 'M12 15V4m-4 3.5L12 3l4 4.5M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6',
  phone: 'M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a1.5 1.5 0 0 1-1.7 1.5A17 17 0 0 1 5 5.2 1.5 1.5 0 0 1 6.5 3.5Z',
  nav: 'M20.5 3.5 3.5 10.8l7 2.9 2.9 7 7.1-17.2Z',
  car: 'M4 16v-3l2-5h12l2 5v3M3 16h18',
  bike: 'M5.5 16.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 0 0-7 0Zm10 0a3.5 3.5 0 1 0 7 0 3.5 3.5 0 0 0-7 0ZM9 16.5 13 8h4M11 8h4',
  walk: 'M13 4.5a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6ZM11 21l2-6-3-3 1-4 3 2 3 1M10 12l-3 3M13 15l3 6',

  /* status */
  alert: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7.5v5M12 16h.01',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 11v5.5M12 7.8h.01',
  checkCircle: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM8 12.4l2.8 2.8L16 9.6',
  star: 'm12 4 2.5 5.4 5.9.7-4.4 4 1.2 5.8L12 17l-5.2 2.9L8 14.1l-4.4-4 5.9-.7L12 4Z',
  sparkle: 'm12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3ZM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v5.3l3.2 2',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0',
  eyeOff: 'M4 4.5 20 19.5M9.5 6.2A9.4 9.4 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3.3 4M6.6 8.1A17 17 0 0 0 2.5 12S6 18.5 12 18.5a9.3 9.3 0 0 0 3.7-.8M10.2 10.4a2.8 2.8 0 0 0 3.6 3.8',
  wifiOff: 'M3 3.5 21 20.5M8.6 15.2a5.6 5.6 0 0 1 3-1.5M5 11.6a10 10 0 0 1 4-2.3M2 8.2A15 15 0 0 1 6.5 5.6M12 5c3.4 0 6.6 1.3 9 3.4M19 11.6a10.6 10.6 0 0 0-2.4-1.7M15.6 15.2a5.6 5.6 0 0 0-1.6-.9M12 19h.01',
  lock: 'M4.5 10.5h15v10h-15zM8 10.5V7.8a4 4 0 0 1 8 0v2.7',
  mail: 'M3 5.5h18v13H3zM3.8 7l7.1 5.3a2 2 0 0 0 2.2 0L20.2 7',
  key: 'M8 14a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM11 11l8-8m-2.5 2.5L19 8M14 8l2 2',
  users: 'M9 8.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM3 19.5a6 6 0 0 1 12 0M16 5.6a3.2 3.2 0 0 1 0 5.9M17.5 14.4a6 6 0 0 1 3.5 5.1',
  image: 'M3.5 4.5h17v15h-17z',
  upload: 'M12 16V5m-4.5 4.5L12 5l4.5 4.5M4.5 20.5h15',
  extLink: 'M14 5h5v5M19 5l-7.5 7.5M18 13.5v5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6h5',
  send: 'M20.5 3.5 3.5 10.2l6.9 2.6 2.6 6.9 7.5-16.2ZM10.4 12.8l4.3-4.3',
  undo: 'M3.5 10.5h11a5 5 0 0 1 0 10h-4M7.5 6.5l-4 4 4 4',
  pencil: 'M16.4 4.6 19.4 7.6 8.6 18.4l-3.9.9.9-3.9L16.4 4.6ZM14.4 6.6l3 3',
  trash: 'M4.5 6.5h15M9.5 6.5V4.8a1.3 1.3 0 0 1 1.3-1.3h2.4a1.3 1.3 0 0 1 1.3 1.3v1.7M6.5 6.5 7.4 19a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4l.9-12.5',
  copy: 'M8.5 8.5h11v11h-11zM15.5 8.5v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2',
  shield: 'M12 3.2 19.5 6v6.2c0 4-3.1 7.4-7.5 8.6-4.4-1.2-7.5-4.6-7.5-8.6V6L12 3.2ZM9 12l2.2 2.2L15.3 10',
  settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM19.4 14.5a1.7 1.7 0 0 0 .3 1.9 2 2 0 1 1-2.8 2.8 1.7 1.7 0 0 0-2.9 1.2 2 2 0 1 1-4 0 1.7 1.7 0 0 0-3-1.3 2 2 0 1 1-2.8-2.8 1.7 1.7 0 0 0-1.2-2.9 2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.3-3 2 2 0 1 1 2.8-2.8 1.7 1.7 0 0 0 2.9-1.2 2 2 0 1 1 4 0 1.7 1.7 0 0 0 3 1.3 2 2 0 1 1 2.8 2.8 1.7 1.7 0 0 0 1.2 2.9 2 2 0 1 1 0 4 1.7 1.7 0 0 0-1.6 1Z',
  logout: 'M14 8V5.5A1.5 1.5 0 0 0 12.5 4h-6A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 0 6.5 20h6a1.5 1.5 0 0 0 1.5-1.5V16M10 12h10m-3-3 3 3-3 3',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2-2.4 3.6M12 17h.01',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4',
  moon: 'M20 14.2A8.4 8.4 0 0 1 9.8 4 8.4 8.4 0 1 0 20 14.2Z',
  install: 'M6 2.5h12v19H6zM10.5 18.5h3M12 7v6m-3-3 3 3 3-3',
  mic: 'M9 3h6v11a3 3 0 0 1-6 0zM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3',
  scoreboard: 'M3.5 4.5h17v13h-17zM8 4.5v13M8 11h12.5M12 8v6M16 8v6M7 20.5h10M12 17.5v3',
  bats: 'M6.4 3.9c1.4-1.4 3.7-1.4 5.1 0l1.2 1.2-3.4 3.4-1.2-1.2M4.2 6.1 9 10.9M17.6 3.9c-1.4-1.4-3.7-1.4-5.1 0l-1.2 1.2 3.4 3.4 1.2-1.2M6.5 15.5 19.1 2.9M8.6 21.4l2.1-2.1',
  flag: 'M6 3.5V21M6 4.5h11l-2 3.5 2 3.5H6',
  bolt: 'M13.5 3 5.5 13.5h5L10 21l8-10.5h-5L13.5 3Z',
  building: 'M4.5 20.5V5.5A1.5 1.5 0 0 1 6 4h7a1.5 1.5 0 0 1 1.5 1.5v15M14.5 10h4a1 1 0 0 1 1 1v9.5M3 20.5h18M7.5 8h3M7.5 12h3M7.5 16h3',
  grid: 'M3.5 3.5h7v7h-7zM13.5 3.5h7v7h-7zM3.5 13.5h7v7h-7zM13.5 13.5h7v7h-7z',
  compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm3.5 5.5-2 5-5 2 2-5 5-2Z',
  door: 'M5 20.5V4.5h9v16M14 12h.01M3.5 20.5h17',
  whistle: 'M14 8.5h6.5v4H13L8.5 17v-5',

  /* ---- custom cricket marks ---- */
  ball: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM7.4 6.2c1.9 2.5 1.9 9.1 0 11.6M16.6 6.2c-1.9 2.5-1.9 9.1 0 11.6M8.2 8.6 6.6 7.4M7.2 12H5.2M8.2 15.4l-1.6 1.2M15.8 8.6l1.6-1.2M16.8 12h2M15.8 15.4l1.6 1.2',
  bat: 'M17.6 3.9c1.5 1.5 1.5 3.9 0 5.4l-8 8-5.4-5.4 8-8c1.5-1.5 3.9-1.5 5.4 0ZM6.6 14.6l-3 3M2.6 18.6l2.8 2.8',
  stumps: 'M6 20V6M12 20V6M18 20V6M3.5 5h17M3.5 8.5h17',
  helmet: 'M4 15a8 8 0 0 1 16 0v3.5h-6V15M4 15v2a1.5 1.5 0 0 0 1.5 1.5H6M14 8.5 9.5 15',
  cap: 'M4 13a8 8 0 0 1 16 0M20 13c0 3-2 4.5-5 4.5H9M4 13v2.5h3',
  boundary: 'M3 20.5h18M4 20.5V9M20 20.5V9M4 9c2.5-2 5-2 8-2s5.5 0 8 2M8 9v11.5M12 9v11.5M16 9v11.5',
} as const;

export type IconName = keyof typeof P;

type Props = SVGProps<SVGSVGElement> & {
  name: IconName;
  size?: number;
  /** accessible label. Omit for decorative icons next to visible text. */
  label?: string;
};

export function Icon({ name, size = 20, label, className = '', strokeWidth, ...rest }: Props) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth ?? 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      {...rest}
    >
      <path d={P[name]} />
    </svg>
  );
}

/* Wordmark — the official brand SVGs from /public/logos. Each comes in two
   colour-ways: the light file (dusk ink) sits on paper, the dark file (chalk)
   sits on dusk. variant 'auto' flips on the html data-theme attribute that is
   set before first paint; --dark/--light pin one file regardless of theme.
   admin selects the organiser lockup that carries the tape "Admin" pill. */
const WORDMARK_RATIOS = { user: 3622 / 920, admin: 4291 / 920 } as const;
const WORDMARK_SRC = {
  user: {
    dark: '/logos/gullycast-wordmark-user-dark.svg',
    light: '/logos/gullycast-wordmark-user-light.svg',
  },
  admin: {
    dark: '/logos/gullycast-wordmark-admin-dark.svg',
    light: '/logos/gullycast-wordmark-admin-light.svg',
  },
} as const;
const WORDMARK_PX = { sm: 20, md: 28, lg: 42 } as const;

export function Wordmark({
  size = 'md',
  height,
  admin = false,
  variant = 'auto',
  priority = false,
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg';
  height?: number;
  admin?: boolean;
  variant?: 'auto' | 'dark' | 'light';
  priority?: boolean;
  className?: string;
}) {
  const kind = admin ? 'admin' : 'user';
  const h = height ?? WORDMARK_PX[size];
  const w = Math.round(h * WORDMARK_RATIOS[kind]);
  const alt = admin ? 'Gullycast Admin' : 'Gullycast';
  return (
    <span
      className={`gc-logo${variant !== 'auto' ? ` gc-logo--${variant}` : ''} ${className}`}
      style={{ width: w, height: h }}
    >
      <Image
        className="gc-logo__dark"
        src={WORDMARK_SRC[kind].dark}
        alt={alt}
        width={w}
        height={h}
        priority={priority}
        loading={priority ? undefined : 'eager'}
        draggable={false}
      />
      <Image
        className="gc-logo__light"
        src={WORDMARK_SRC[kind].light}
        alt={alt}
        width={w}
        height={h}
        priority={priority}
        loading={priority ? undefined : 'eager'}
        draggable={false}
      />
    </span>
  );
}

