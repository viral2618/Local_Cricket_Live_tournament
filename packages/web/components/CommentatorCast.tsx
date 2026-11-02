'use client';
/**
 * Commentator cast — 5 selectable broadcast caricatures for the AI
 * commentary overlay. Character bhi personality bhi, aur har kiradaar
 * ka apna Edge-TTS voice (server TTS_VOICES me hona chahiye).
 *
 * The art is drawn once here as layered vector portraits: hair silhouette,
 * jaw shape, brows and accessories carry the likeness; the palette carries
 * the team identity. The same head is reused by the full-body mascot so the
 * picker and the live overlay always match.
 */

export type CastId = 'virat' | 'dhoni' | 'harsha' | 'radhika' | 'maya';

export type HairStyle = 'quiff' | 'side' | 'receding' | 'long' | 'bob';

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
  accent: string;
  /* hair colour + silhouette */
  hair: string;
  hairStyle: HairStyle;
  /* face features */
  beard?: boolean;
  mustache?: boolean;
  glasses?: boolean;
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
    skin: '#cf9468', skinShade: '#b97d54',
    jersey: '#2f4fb3', jerseyAlt: '#1b2f73',
    dark: '#221a15', accent: '#5b93ff',
    hair: '#241b16', hairStyle: 'quiff',
    beard: true,
  },
  dhoni: {
    id: 'dhoni',
    name: 'Dhoni',
    bug: 'DHONI',
    tag: 'Shant, sab ke bharose',
    voice: 'hi-IN-MadhurNeural',
    skin: '#cf9468', skinShade: '#b97d54',
    jersey: '#e8bd2a', jerseyAlt: '#3a2f14',
    dark: '#221a15', accent: '#ffc53d',
    hair: '#241b16', hairStyle: 'side',
    mustache: true,
  },
  harsha: {
    id: 'harsha',
    name: 'Harsha Bhai',
    bug: 'HARSHA',
    tag: 'Stats aur class',
    voice: 'en-GB-RyanNeural',
    skin: '#c08658', skinShade: '#a86f46',
    jersey: '#8a4032', jerseyAlt: '#f0e6da',
    dark: '#2c2521', accent: '#ff8a5c',
    hair: '#4a4642', hairStyle: 'receding',
    glasses: true,
  },
  radhika: {
    id: 'radhika',
    name: 'Radhika',
    bug: 'RADHIKA',
    tag: 'Hindi field desk',
    voice: 'hi-IN-SwaraNeural',
    skin: '#d29a6c', skinShade: '#b98058',
    jersey: '#b93a6b', jerseyAlt: '#f3d8e2',
    dark: '#251a1e', accent: '#ff5c8a',
    hair: '#2a1b1e', hairStyle: 'long',
    bindi: true, earrings: true,
  },
  maya: {
    id: 'maya',
    name: 'Maya',
    bug: 'MAYA',
    tag: 'Prime-time anchor',
    voice: 'en-IN-NeerjaNeural',
    skin: '#d9a072', skinShade: '#c0865c',
    jersey: '#2e6e6a', jerseyAlt: '#d9f0ee',
    dark: '#1d2320', accent: '#2fd3c4',
    hair: '#211a18', hairStyle: 'bob',
    earrings: true,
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

/* ── shared art pieces ─────────────────────────────────────────── */

/** Hair mass that sits behind the head + shoulders (long styles only). */
export function HairBack({ c }: { c: CastEntry }) {
  if (c.hairStyle === 'long') {
    return (
      <g>
        <path
          d="M30 46 C28 20 92 20 90 46 L95 92 C93 103 80 105 76 92 L79 60 L41 60 L44 92 C40 105 27 103 25 92 Z"
          fill={c.hair}
        />
        <path d="M33 40 C36 26 47 21 60 21" stroke="#fff" strokeOpacity="0.10" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </g>
    );
  }
  if (c.hairStyle === 'bob') {
    return (
      <g>
        <path
          d="M31 48 C29 23 91 23 89 48 L91 78 C91 87 82 89 80 80 L80 56 L40 56 L40 80 C38 89 29 87 29 78 Z"
          fill={c.hair}
        />
        <path d="M34 42 C37 27 48 22 60 22" stroke="#fff" strokeOpacity="0.09" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </g>
    );
  }
  return null;
}

function HairTop({ c }: { c: CastEntry }) {
  if (c.hairStyle === 'quiff') {
    return (
      <g>
        <path d="M37 50 C35 29 46 19 60 19 C74 19 85 29 83 50 C80 40 75 35 69 33 C62 29 54 30 48 35 C43 38 40 44 37 50 Z" fill={c.hair} />
        <path d="M37 50 C37 43 38 38 41 34 L42 53 Z" fill={c.hair} />
        <path d="M83 50 C83 43 82 38 79 34 L78 53 Z" fill={c.hair} />
        <path d="M48 35 C54 30 67 29 73 35" stroke="#fff" strokeOpacity="0.13" strokeWidth="2" fill="none" strokeLinecap="round" />
      </g>
    );
  }
  if (c.hairStyle === 'side') {
    return (
      <g>
        <path d="M37 50 C36 28 48 19 61 19 C76 20 85 30 83 50 C80 41 74 36 65 34 C56 32 48 36 44 42 C41 45 39 47 37 50 Z" fill={c.hair} />
        <path d="M44 42 C50 36 60 33 71 36" stroke="#fff" strokeOpacity="0.11" strokeWidth="2" fill="none" strokeLinecap="round" />
      </g>
    );
  }
  if (c.hairStyle === 'receding') {
    return (
      <g>
        <path d="M37 52 C35 38 41 30 50 26 C47 33 46 42 46 52 Z" fill={c.hair} />
        <path d="M83 52 C85 38 79 30 70 26 C73 33 74 42 74 52 Z" fill={c.hair} />
        <path d="M46 28 C54 23 66 23 74 28 C67 26 53 26 46 28 Z" fill={c.hair} opacity="0.9" />
      </g>
    );
  }
  if (c.hairStyle === 'long') {
    return (
      <g>
        <path d="M37 50 C35 28 47 19 60 19 C73 19 85 28 83 50 C79 39 71 34 60 34 C49 34 41 39 37 50 Z" fill={c.hair} />
        <path d="M42 44 C42 34 50 30 60 30" stroke="#fff" strokeOpacity="0.10" strokeWidth="2" fill="none" strokeLinecap="round" />
      </g>
    );
  }
  return (
    <g>
      <path d="M37 50 C35 27 47 19 60 19 C73 19 85 27 83 50 C80 40 74 35 66 34 C57 33 50 36 46 41 C43 44 40 47 37 50 Z" fill={c.hair} />
      <path d="M44 42 C50 35 58 33 66 35" stroke="#fff" strokeOpacity="0.10" strokeWidth="2" fill="none" strokeLinecap="round" />
    </g>
  );
}

interface HeadArtProps {
  c: CastEntry;
  /** when supplied the mouth becomes the live lip-sync ellipse */
  mouthRef?: React.RefObject<SVGEllipseElement | null>;
  /** adds the blink class + brow hooks used by the mascot animations */
  animated?: boolean;
}

/** Head + neck + face, shared by the picker bust and the live mascot. */
export function HeadArt({ c, mouthRef, animated = false }: HeadArtProps) {
  const female = c.hairStyle === 'long' || c.hairStyle === 'bob';
  const lips = female ? '#9c4b56' : '#8c4a44';

  return (
    <g>
      {/* neck */}
      <rect x="51" y="71" width="18" height="24" rx="8" fill={c.skinShade} />
      <ellipse cx="60" cy="76" rx="10" ry="4.2" fill="#000" opacity="0.16" />

      {/* ears */}
      <circle cx="37.5" cy="57" r="5" fill={c.skin} />
      <circle cx="82.5" cy="57" r="5" fill={c.skin} />
      <path d="M36 55 Q38.5 55 38.5 58" stroke={c.skinShade} strokeWidth="1.4" fill="none" strokeLinecap="round" />
      <path d="M84 55 Q81.5 55 81.5 58" stroke={c.skinShade} strokeWidth="1.4" fill="none" strokeLinecap="round" />

      {/* jaw + cheeks */}
      <path d="M37 51 C37 28 83 28 83 51 C83 67 74 80 60 85 C46 80 37 67 37 51 Z" fill={c.skin} />
      <path d="M37.5 55 C39 69 47 79 60 84 C73 79 81 69 82.5 55 C80 66 73 73 60 76 C47 73 40 66 37.5 55 Z" fill={c.skinShade} opacity="0.22" />
      <ellipse cx="54" cy="36" rx="11" ry="5.5" fill="#fff" opacity="0.10" />

      <HairTop c={c} />

      {/* brows */}
      <g
        className={animated ? 'cmt-brow' : undefined}
        style={animated ? { transformOrigin: '60px 44px' } : undefined}
      >
        {female ? (
          <g stroke={c.dark} strokeWidth="2.1" fill="none" strokeLinecap="round">
            <path d="M43.5 45 Q48.5 42 54 43.8" />
            <path d="M76.5 45 Q71.5 42 66 43.8" />
          </g>
        ) : (
          <g fill={c.dark}>
            <path d="M43 45.2 L54 42.4 L54 44.7 L44 47.1 Z" />
            <path d="M77 45.2 L66 42.4 L66 44.7 L76 47.1 Z" />
          </g>
        )}
      </g>

      {/* eyes — almond sclera, brown iris, catchlight */}
      <g
        className={animated ? 'cmt-eyes' : undefined}
        style={animated ? { transformOrigin: '60px 54px' } : undefined}
      >
        <path d="M44.5 54 Q50 49.4 55.5 54 Q50 58.6 44.5 54 Z" fill="#fff" />
        <path d="M64.5 54 Q70 49.4 75.5 54 Q70 58.6 64.5 54 Z" fill="#fff" />
        <circle cx="50" cy="54" r="2.8" fill="#2a1c15" />
        <circle cx="70" cy="54" r="2.8" fill="#2a1c15" />
        <circle cx="50" cy="54" r="1.35" fill="#6b432b" />
        <circle cx="70" cy="54" r="1.35" fill="#6b432b" />
        <circle cx="51" cy="52.9" r="0.95" fill="#fff" />
        <circle cx="71" cy="52.9" r="0.95" fill="#fff" />
        <g stroke={c.dark} strokeWidth="1.15" fill="none" strokeLinecap="round" opacity="0.6">
          <path d="M44.5 54 Q50 49.4 55.5 54" />
          <path d="M64.5 54 Q70 49.4 75.5 54" />
        </g>
        {female && (
          <g stroke={c.dark} strokeWidth="1.1" fill="none" strokeLinecap="round" opacity="0.7">
            <path d="M44.8 52.4 L42.6 51" />
            <path d="M75.2 52.4 L77.4 51" />
          </g>
        )}
      </g>

      {/* nose */}
      <path d="M60 55 L57.4 63 Q60 65 62.6 63 Z" fill={c.skinShade} opacity="0.5" />
      <ellipse cx="57.7" cy="63.2" rx="1.5" ry="0.95" fill={c.skinShade} opacity="0.85" />
      <ellipse cx="62.3" cy="63.2" rx="1.5" ry="0.95" fill={c.skinShade} opacity="0.85" />

      {/* cheek warmth */}
      <ellipse cx="44.5" cy="62" rx="4.4" ry="2.7" fill={female ? '#e8695a' : c.skinShade} opacity={female ? 0.18 : 0.3} />
      <ellipse cx="75.5" cy="62" rx="4.4" ry="2.7" fill={female ? '#e8695a' : c.skinShade} opacity={female ? 0.18 : 0.3} />

      {/* beard base sits under the lips */}
      {c.beard && (
        <g fill={c.hair}>
          <path d="M38.5 59 C38.5 74 47 82.5 60 86.5 C73 82.5 81.5 74 81.5 59 C79.5 69 73 75 60 77.5 C47 75 40.5 69 38.5 59 Z" />
          <rect x="36.8" y="54" width="3.4" height="12" rx="1.7" />
          <rect x="79.8" y="54" width="3.4" height="12" rx="1.7" />
        </g>
      )}

      {/* mouth — live ellipse for the mascot, smile for the picker */}
      {mouthRef ? (
        <g>
          <ellipse ref={mouthRef} cx="60" cy="69" rx="7.4" ry="2.2" fill="#3a2320" />
          <path d="M52.6 68.4 Q60 65.5 67.4 68.4" stroke={lips} strokeWidth="1.5" fill="none" strokeLinecap="round" />
        </g>
      ) : (
        <g>
          <path d="M52 68.4 Q60 74.6 68 68.4 Q60 71.8 52 68.4 Z" fill={lips} />
          <path d="M52 68.4 Q60 74.6 68 68.4" stroke="#3a2320" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        </g>
      )}

      {/* moustache rides over the lip */}
      {c.mustache && (
        <path d="M51.5 66.8 Q60 70.6 68.5 66.8 Q60 73.4 51.5 66.8 Z" fill={c.hair} />
      )}

      {/* glasses */}
      {c.glasses && (
        <g>
          <g fill="rgba(190,220,255,0.12)" stroke={c.dark} strokeWidth="1.5">
            <rect x="43" y="48.5" width="14" height="11" rx="5.5" />
            <rect x="63" y="48.5" width="14" height="11" rx="5.5" />
            <path d="M57 54 Q60 52.4 63 54" fill="none" />
            <line x1="43" y1="53" x2="38" y2="52" />
            <line x1="77" y1="53" x2="82" y2="52" />
          </g>
          <path d="M46 51 L49 51" stroke="#fff" strokeOpacity="0.55" strokeWidth="1.2" strokeLinecap="round" />
        </g>
      )}

      {/* bindi + earrings */}
      {c.bindi && (
        <g>
          <circle cx="60" cy="47.4" r="1.7" fill="#b0234f" />
          <circle cx="60.4" cy="47" r="0.5" fill="#ff9ab4" />
        </g>
      )}
      {c.earrings && (
        <g fill="#ffcf5c">
          <circle cx="36.6" cy="61.5" r="1.8" />
          <circle cx="36.6" cy="65" r="1.2" opacity="0.85" />
          <circle cx="83.4" cy="61.5" r="1.8" />
          <circle cx="83.4" cy="65" r="1.2" opacity="0.85" />
        </g>
      )}
    </g>
  );
}

/* ── head-only avatar for the picker cards ── */

export function CommentatorBust({ id, size = 72 }: { id: CastId; size?: number }) {
  const c = CAST[id] ?? CAST.virat;
  const uid = `gc-${id}`;
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" style={{ display: 'block' }} aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c.accent} stopOpacity="0.34" />
          <stop offset="0.58" stopColor="#111827" />
          <stop offset="1" stopColor="#080c14" />
        </linearGradient>
        <radialGradient id={`${uid}-glow`}>
          <stop offset="0" stopColor={c.accent} stopOpacity="0.5" />
          <stop offset="1" stopColor={c.accent} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}-jersey`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={c.jersey} />
          <stop offset="1" stopColor={c.jerseyAlt} />
        </linearGradient>
        <clipPath id={`${uid}-clip`}>
          <circle cx="60" cy="60" r="57" />
        </clipPath>
      </defs>

      <g clipPath={`url(#${uid}-clip)`}>
        <rect width="120" height="120" fill={`url(#${uid}-bg)`} />
        <circle cx="60" cy="46" r="46" fill={`url(#${uid}-glow)`} />

        <HairBack c={c} />

        {/* shoulders + jersey collar */}
        <path d="M12 122 C13 101 32 92 60 92 C88 92 107 101 108 122 Z" fill={`url(#${uid}-jersey)`} />
        <path d="M12 122 C13 112 20 106 30 102 L30 122 Z" fill="#000" opacity="0.18" />
        <path d="M108 122 C107 112 100 106 90 102 L90 122 Z" fill="#fff" opacity="0.07" />
        <path d="M48.5 92 L60 107 L71.5 92 L66.5 91 L60 100 L53.5 91 Z" fill={c.jerseyAlt} />
        <path d="M48.5 92 L60 107 L71.5 92" stroke={c.accent} strokeOpacity="0.55" strokeWidth="1.2" fill="none" />
        <circle cx="73" cy="108" r="3.2" fill={c.accent} opacity="0.9" />

        <HeadArt c={c} />
      </g>

      <circle cx="60" cy="60" r="57" fill="none" stroke={c.accent} strokeOpacity="0.45" strokeWidth="1.4" />
    </svg>
  );
}
