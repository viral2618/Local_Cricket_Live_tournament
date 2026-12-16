'use client';

export type CastId = 'virat' | 'dhoni' | 'harsha' | 'radhika' | 'maya';

export interface CastEntry {
  id: CastId;
  name: string;
  monogram: string;
  role: string;
  bug: string;
  tag: string;
  voice: string;
  jersey: string;
  jerseyAlt: string;
  accent: string;
}

export const CAST: Record<CastId, CastEntry> = {
  virat: {
    id: 'virat',
    name: 'Virat',
    monogram: 'VK',
    role: 'Match Caller',
    bug: 'VIRAT',
    tag: 'Aggro aur josh',
    voice: 'en-IN-PrabhatNeural',
    jersey: '#2f4fb3',
    jerseyAlt: '#1b2f73',
    accent: '#5b93ff',
  },
  dhoni: {
    id: 'dhoni',
    name: 'Dhoni',
    monogram: 'MS',
    role: 'Tactical Desk',
    bug: 'DHONI',
    tag: 'Shant, sab ke bharose',
    voice: 'hi-IN-MadhurNeural',
    jersey: '#d9a929',
    jerseyAlt: '#3a2f14',
    accent: '#f3c53a',
  },
  harsha: {
    id: 'harsha',
    name: 'Harsha Bhai',
    monogram: 'HB',
    role: 'Analyst',
    bug: 'HARSHA',
    tag: 'Stats aur class',
    voice: 'en-GB-RyanNeural',
    jersey: '#8a4032',
    jerseyAlt: '#432019',
    accent: '#ff8a5c',
  },
  radhika: {
    id: 'radhika',
    name: 'Radhika',
    monogram: 'RD',
    role: 'Hindi Desk',
    bug: 'RADHIKA',
    tag: 'Hindi field desk',
    voice: 'hi-IN-SwaraNeural',
    jersey: '#b93a6b',
    jerseyAlt: '#4d192f',
    accent: '#ff5c8a',
  },
  maya: {
    id: 'maya',
    name: 'Maya',
    monogram: 'MY',
    role: 'Broadcast Host',
    bug: 'MAYA',
    tag: 'Prime-time anchor',
    voice: 'en-IN-NeerjaNeural',
    jersey: '#2e6e6a',
    jerseyAlt: '#163836',
    accent: '#2fd3c4',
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

/* Sleek 2D broadcast avatar emblem — zero cartoon clutter, zero heavy paths */
export function CommentatorBust({
  id,
  size = 64,
  speaking = false,
}: {
  id: CastId;
  size?: number;
  speaking?: boolean;
}) {
  const c = CAST[id] ?? CAST.virat;
  const uid = `gc-av-${id}`;

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 80 80"
        className={`block ${speaking ? 'cmt-av--live' : ''}`}
      >
        <defs>
          <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={c.jersey} />
            <stop offset="1" stopColor={c.jerseyAlt} />
          </linearGradient>
        </defs>
        <circle cx="40" cy="40" r="37" fill={`url(#${uid}-bg)`} />
        <circle cx="40" cy="40" r="37" fill="none" stroke={c.accent} strokeWidth="2" strokeOpacity="0.7" />
        {/* subtle broadcast ring */}
        <circle cx="40" cy="40" r="31" fill="none" stroke="#fff" strokeWidth="1" strokeOpacity="0.14" />
        {/* sleek stylized broadcaster bust silhouette */}
        <circle cx="40" cy="29" r="10.5" fill="#f1eee4" fillOpacity="0.92" />
        <path
          d="M21 63 C22 49 30 43 40 43 C50 43 58 49 59 63"
          fill="#f1eee4"
          fillOpacity="0.92"
        />
        {/* headset + boom mic */}
        <path
          d="M27.5 29 C27.5 20.5 33 16 40 16 C47 16 52.5 20.5 52.5 29"
          fill="none"
          stroke={c.accent}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <rect x="25" y="25.5" width="4.2" height="8" rx="2.1" fill={c.accent} />
        <path d="M27.5 33.5 Q31 38 38.5 37.5" fill="none" stroke={c.accent} strokeWidth="1.8" strokeLinecap="round" />
        {/* jersey crest badge */}
        <rect x="31" y="51.5" width="18" height="10" rx="5" fill={c.jerseyAlt} />
        <text
          x="40"
          y="58.5"
          textAnchor="middle"
          fontSize="7"
          fontWeight="800"
          letterSpacing="0.06em"
          fill={c.accent}
          style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}
        >
          {c.monogram}
        </text>
      </svg>
    </div>
  );
}
