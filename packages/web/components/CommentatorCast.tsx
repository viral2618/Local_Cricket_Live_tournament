'use client';
/**
 * Commentator cast — 5 selectable cartoon personalities for the AI
 * commentary overlay. Character bhi personality bhi, aur har kiradaar
 * ka apna Edge-TTS voice (server TTS_VOICES me hona chahiye).
 */

export type CastId = 'virat' | 'dhoni' | 'harsha' | 'radhika' | 'maya';

export interface CastEntry {
  id: CastId;
  name: string;
  /** broadcast bug text on the commentary bar */
  bug: string;
  tag: string;
  voice: string;
  /* palette */
  skin: string;
  skinShade: string;
  jersey: string;
  jerseyAlt: string;
  dark: string;
  /* cap pe cap, warna baalon ka shape — 'none' matarab khaali sar */
  cap: string;
  capKind: 'cap' | 'hair' | 'none';
  /* face features */
  beard?: boolean;
  mustache?: boolean;
  glasses?: boolean;
  longHair?: boolean;
  bindi?: boolean;
  earrings?: boolean;
}

export const CAST: Record<CastId, CastEntry> = {
  virat: {
    id: 'virat',
    name: 'Virat',
    bug: 'VIRAT',
    tag: 'Aggro aur josh',
    voice: 'en-IN-PrabhatNeural',
    skin: '#c68a5f', skinShade: '#b87e52',
    jersey: '#2f4fb3', jerseyAlt: '#1f3a8a',
    dark: '#26201c',
    cap: '#2b2320', capKind: 'hair',
    beard: true,
  },
  dhoni: {
    id: 'dhoni',
    name: 'Dhoni',
    bug: 'DHONI',
    tag: 'Shant, sab ke bharose',
    voice: 'hi-IN-MadhurNeural',
    skin: '#c68a5f', skinShade: '#b87e52',
    jersey: '#e8bd2a', jerseyAlt: '#43371c',
    dark: '#211d1a',
    cap: '#211d1a', capKind: 'hair',
    mustache: true,
  },
  harsha: {
    id: 'harsha',
    name: 'Harsha Bhai',
    bug: 'HARSHA',
    tag: 'Stats aur class',
    voice: 'en-GB-RyanNeural',
    skin: '#b98354', skinShade: '#a5734c',
    jersey: '#7b3b2e', jerseyAlt: '#efe6da',
    dark: '#38312c',
    cap: '#38312c', capKind: 'hair',
    glasses: true,
  },
  radhika: {
    id: 'radhika',
    name: 'Radhika',
    bug: 'RADHIKA',
    tag: 'Hindi field desk',
    voice: 'hi-IN-SwaraNeural',
    skin: '#c98d63', skinShade: '#b57e57',
    jersey: '#b93a6b', jerseyAlt: '#f0d9e1',
    dark: '#22191c',
    cap: '#22191c', capKind: 'hair',
    longHair: true, bindi: true, earrings: true,
  },
  maya: {
    id: 'maya',
    name: 'Maya',
    bug: 'MAYA',
    tag: 'Prime-time anchor',
    voice: 'en-IN-NeerjaNeural',
    skin: '#d19a6b', skinShade: '#bc8760',
    jersey: '#2e6e6a', jerseyAlt: '#d9f0ee',
    dark: '#1f2420',
    cap: '#1f2420', capKind: 'hair',
    longHair: true, earrings: true,
  },
};

export const CAST_IDS: CastId[] = ['virat', 'dhoni', 'harsha', 'radhika', 'maya'];

export const COMMENTATOR_KEY = 'gc-commentator';

export function readCommentatorId(): CastId {
  if (typeof window === 'undefined') return 'virat';
  try {
    const v = localStorage.getItem(COMMENTATOR_KEY);
    if (v && v in CAST) return v as CastId;
  } catch { /* private mode */ }
  return 'virat';
}

/* ── head-only avatar for the picker cards ── */

export function CommentatorBust({ id, size = 72 }: { id: CastId; size?: number }) {
  const c = CAST[id] ?? CAST.virat;
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" style={{ display: 'block' }} aria-hidden="true">
      {c.longHair && (
        <path d="M28 44 C 26 10 70 10 68 44 L 68 58 L 28 58 Z" fill={c.dark} />
      )}
      {/* shoulders */}
      <path d="M16 96 C 16 74 34 68 48 68 C 62 68 80 74 80 96 Z" fill={c.jersey} />
      <path d="M40 70 L 48 80 L 56 70 L 52 68 L 48 74 L 44 68 Z" fill={c.jerseyAlt} />
      {/* neck + ears */}
      <rect x="42" y="54" width="12" height="16" rx="5" fill={c.skinShade} />
      <circle cx="29" cy="38" r="4" fill={c.skinShade} />
      <circle cx="67" cy="38" r="4" fill={c.skinShade} />
      {c.earrings && (
        <>
          <circle cx="28.6" cy="42.6" r="1.5" fill="#e6b23c" />
          <circle cx="67.4" cy="42.6" r="1.5" fill="#e6b23c" />
        </>
      )}
      {/* head */}
      <rect x="30" y="14" width="36" height="44" rx="16" fill={c.skin} />
      {/* cap / hair top */}
      {c.capKind !== 'none' && (
        <path d="M30 30 C 30 12 66 12 66 30 L 66 32 L 30 32 Z" fill={c.cap} />
      )}
      {/* brows */}
      <rect x="36" y="33" width="9" height="2.6" rx="1.3" fill={c.dark} transform="rotate(-5 40.5 34)" />
      <rect x="51" y="33" width="9" height="2.6" rx="1.3" fill={c.dark} transform="rotate(5 55.5 34)" />
      {c.bindi && <circle cx="48" cy="36.6" r="1.4" fill="#8e2f4f" />}
      {/* cheek blush */}
      <ellipse cx="35.5" cy="45" rx="2.8" ry="1.7" fill="#d4744f" opacity="0.22" />
      <ellipse cx="60.5" cy="45" rx="2.8" ry="1.7" fill="#d4744f" opacity="0.22" />
      {/* eyes — sclera ke saath */}
      <ellipse cx="41" cy="40" rx="3.2" ry="3.4" fill="#fff" />
      <ellipse cx="55" cy="40" rx="3.2" ry="3.4" fill="#fff" />
      <circle cx="41" cy="40" r="2.6" fill="#221b18" />
      <circle cx="55" cy="40" r="2.6" fill="#221b18" />
      <circle cx="41.9" cy="39.1" r="0.8" fill="#fff" />
      <circle cx="55.9" cy="39.1" r="0.8" fill="#fff" />
      {/* nose */}
      <ellipse cx="48" cy="44.4" rx="1.6" ry="2.4" fill={c.skinShade} opacity="0.55" />
      {c.glasses && (
        <g fill="rgba(255,255,255,0.10)" stroke={c.dark} strokeWidth="1.6">
          <circle cx="41" cy="40" r="5.2" />
          <circle cx="55" cy="40" r="5.2" />
          <line x1="46.2" y1="40" x2="49.8" y2="40" />
          <line x1="35.8" y1="39" x2="31.4" y2="38" />
          <line x1="60.2" y1="39" x2="64.6" y2="38" />
        </g>
      )}
      {/* mustache + mouth */}
      {c.mustache && (
        <path d="M41 48 Q 48 52.4 55 48 Q 48 55 41 48 Z" fill={c.dark} />
      )}
      <path d="M41 51.4 Q 48 57.6 55 51.4" stroke={c.dark} strokeWidth="2.6" strokeLinecap="round" fill="none" />
      {/* beard */}
      {c.beard && (
        <>
          <path d="M31.5 45 L 31.5 52 Q 33 62 41.5 63.5 L 41.5 67 Q 28 65.5 28 52 Z" fill={c.dark} />
          <path d="M64.5 45 L 64.5 52 Q 63 62 54.5 63.5 L 54.5 67 Q 68 65.5 68 52 Z" fill={c.dark} />
          <path d="M36 61.5 Q 48 70.5 60 61.5 L 60 66 Q 48 74.5 36 66 Z" fill={c.dark} />
          <path d="M48 55 L 44.5 55.6 L 48 57.4 L 51.5 55.6 Z" fill={c.skinShade} />
        </>
      )}
    </svg>
  );
}
