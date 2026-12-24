'use client';

/* ── 1. VOICES (STRICTLY 2 FREE HINDI NEURAL TTS VOICES) ─────────────────── */
export type CastId = 'kabir' | 'meera';

export interface CastEntry {
  id: CastId;
  name: string;
  monogram: string;
  role: string;
  bug: string;
  tag: string;
  voice: CastId;
  voiceLabel: string;
  accent: string;
  glow: string;
}

export const CAST: Record<CastId, CastEntry> = {
  kabir: {
    id: 'kabir',
    name: 'Kabir',
    monogram: 'KB',
    role: 'Hindi Male',
    bug: 'KABIR',
    tag: 'High energy · Desi comedy',
    voice: 'kabir',
    voiceLabel: 'Free Hindi Male',
    accent: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.42)',
  },
  meera: {
    id: 'meera',
    name: 'Meera',
    monogram: 'MR',
    role: 'Hindi Female',
    bug: 'MEERA',
    tag: 'Crisp Hinglish · Sharp vibes',
    voice: 'meera',
    voiceLabel: 'Free Hindi Female',
    accent: '#f472b6',
    glow: 'rgba(244, 114, 182, 0.42)',
  },
};

export const CAST_IDS: CastId[] = ['kabir', 'meera'];
export const COMMENTATOR_KEY = 'gc-commentator';

const LEGACY_CAST_MAP: Record<string, CastId> = {
  kabir: 'kabir',
  virat: 'kabir',
  dhoni: 'kabir',
  harsha: 'kabir',
  puck: 'kabir',
  fenrir: 'kabir',
  charon: 'kabir',
  meera: 'meera',
  radhika: 'meera',
  maya: 'meera',
  kore: 'meera',
  zephyr: 'meera',
};

export function normalizeCastId(raw?: string | null): CastId {
  const clean = String(raw || '').trim().toLowerCase();
  return LEGACY_CAST_MAP[clean] || 'kabir';
}

export function readCommentatorId(): CastId {
  if (typeof window === 'undefined') return 'kabir';
  try {
    return normalizeCastId(localStorage.getItem(COMMENTATOR_KEY));
  } catch {
    return 'kabir';
  }
}

export function saveCommentatorId(id: CastId): void {
  try {
    localStorage.setItem(COMMENTATOR_KEY, id);
    window.dispatchEvent(new Event('gc-commentator-change'));
  } catch { /* private mode */ }
}

/* ── 2. METEONETS TOON CHARACTERS (ALL 18 FROM THE POSTER) ───────────────── */
export type ToonId =
  | 'wrestler'
  | 'bot'
  | 'fishi'
  | 'mime'
  | 'zombie'
  | 'rorschach'
  | 'patch'
  | 'visor'
  | 'gold'
  | 'bounty'
  | 'neon'
  | 'magma'
  | 'aqua'
  | 'heart'
  | 'crimson'
  | 'halo'
  | 'spider'
  | 'phantom';

export interface ToonEntry {
  id: ToonId;
  name: string;
  image: string;
  accent: string;
  glow: string;
  vibe: string;
}

export const TOONS: Record<ToonId, ToonEntry> = {
  wrestler: {
    id: 'wrestler',
    name: 'Wrestler',
    image: '/assets/meteonets/wrestler.webp',
    accent: '#22ff88',
    glow: 'rgba(34, 255, 136, 0.45)',
    vibe: 'Katana · Neon',
  },
  bot: {
    id: 'bot',
    name: 'Bot',
    image: '/assets/meteonets/bot.webp',
    accent: '#cbd5e1',
    glow: 'rgba(203, 213, 225, 0.40)',
    vibe: 'Mecha · Flower',
  },
  fishi: {
    id: 'fishi',
    name: 'Fishi',
    image: '/assets/meteonets/fishi.webp',
    accent: '#ff4d94',
    glow: 'rgba(255, 77, 148, 0.45)',
    vibe: 'Scales · Pink',
  },
  mime: {
    id: 'mime',
    name: 'Mime',
    image: '/assets/meteonets/mime.webp',
    accent: '#e2e8f0',
    glow: 'rgba(226, 232, 240, 0.36)',
    vibe: 'Minimal · White',
  },
  zombie: {
    id: 'zombie',
    name: 'Zombie',
    image: '/assets/meteonets/zombie.webp',
    accent: '#94a3b8',
    glow: 'rgba(148, 163, 184, 0.38)',
    vibe: 'Stone · Grunge',
  },
  rorschach: {
    id: 'rorschach',
    name: 'Rorschach',
    image: '/assets/meteonets/rorschach.webp',
    accent: '#a78bfa',
    glow: 'rgba(167, 139, 250, 0.42)',
    vibe: 'Ink · Katana',
  },
  patch: {
    id: 'patch',
    name: 'Patch',
    image: '/assets/meteonets/patch.webp',
    accent: '#f4a28c',
    glow: 'rgba(244, 162, 140, 0.42)',
    vibe: 'Craft · Ninja',
  },
  visor: {
    id: 'visor',
    name: 'Visor',
    image: '/assets/meteonets/visor.webp',
    accent: '#c026d3',
    glow: 'rgba(192, 38, 211, 0.48)',
    vibe: 'Chrome · Violet',
  },
  gold: {
    id: 'gold',
    name: 'Gold',
    image: '/assets/meteonets/gold.webp',
    accent: '#f5b041',
    glow: 'rgba(245, 176, 65, 0.46)',
    vibe: 'Horns · Skull',
  },
  bounty: {
    id: 'bounty',
    name: 'Bounty',
    image: '/assets/meteonets/bounty.webp',
    accent: '#fb923c',
    glow: 'rgba(251, 146, 60, 0.46)',
    vibe: 'T-Visor · Fire',
  },
  neon: {
    id: 'neon',
    name: 'Neon',
    image: '/assets/meteonets/neon.webp',
    accent: '#10f5a0',
    glow: 'rgba(16, 245, 160, 0.46)',
    vibe: 'X-Eyes · Glow',
  },
  magma: {
    id: 'magma',
    name: 'Magma',
    image: '/assets/meteonets/magma.webp',
    accent: '#f97316',
    glow: 'rgba(249, 115, 22, 0.50)',
    vibe: 'Crown · Lava',
  },
  aqua: {
    id: 'aqua',
    name: 'Aqua',
    image: '/assets/meteonets/aqua.webp',
    accent: '#22c55e',
    glow: 'rgba(34, 197, 94, 0.44)',
    vibe: 'Fin · Emerald',
  },
  heart: {
    id: 'heart',
    name: 'Heart',
    image: '/assets/meteonets/heart.webp',
    accent: '#f472b6',
    glow: 'rgba(244, 114, 182, 0.48)',
    vibe: 'Studs · Pink',
  },
  crimson: {
    id: 'crimson',
    name: 'Crimson',
    image: '/assets/meteonets/crimson.webp',
    accent: '#ef4444',
    glow: 'rgba(239, 68, 68, 0.48)',
    vibe: 'Glitter · Red',
  },
  halo: {
    id: 'halo',
    name: 'Halo',
    image: '/assets/meteonets/halo.webp',
    accent: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.48)',
    vibe: 'Angel · Cyan',
  },
  spider: {
    id: 'spider',
    name: 'Spider',
    image: '/assets/meteonets/spider.webp',
    accent: '#f87171',
    glow: 'rgba(248, 113, 113, 0.46)',
    vibe: '4-Eye · Chrome',
  },
  phantom: {
    id: 'phantom',
    name: 'Phantom',
    image: '/assets/meteonets/phantom.webp',
    accent: '#9ca3af',
    glow: 'rgba(156, 163, 175, 0.40)',
    vibe: 'Halo · Steel',
  },
};

export const TOON_IDS: ToonId[] = [
  'wrestler',
  'bot',
  'fishi',
  'mime',
  'zombie',
  'rorschach',
  'patch',
  'visor',
  'gold',
  'bounty',
  'neon',
  'magma',
  'aqua',
  'heart',
  'crimson',
  'halo',
  'spider',
  'phantom',
];

export const TOON_KEY = 'gc-toon';

export function normalizeToonId(raw?: string | null): ToonId {
  const clean = String(raw || '').trim().toLowerCase() as ToonId;
  return clean in TOONS ? clean : 'wrestler';
}

export function readToonId(): ToonId {
  if (typeof window === 'undefined') return 'wrestler';
  try {
    return normalizeToonId(localStorage.getItem(TOON_KEY));
  } catch {
    return 'wrestler';
  }
}

export function saveToonId(id: ToonId): void {
  try {
    localStorage.setItem(TOON_KEY, id);
    window.dispatchEvent(new Event('gc-toon-change'));
  } catch { /* private mode */ }
}

/**
 * Renders a realistic 3D-lit Meteonets vinyl figurine with:
 *   - True perspective pitch/yaw rig (supports interactive pointer tilt!)
 *   - Alpha-masked glossy studio specular sheen sweep molded to the exact toy silhouette
 *   - Grounded contact shadow + colored bounce glow synchronized to jump/talk gravity
 *   - Optional mirrored pedestal floor reflection for showcase/spotlight stages
 */
export function MeteonetsToon({
  id,
  size = 84,
  speaking = false,
  mood = 'talk',
  idle = false,
  reflective = false,
  tiltX = 0,
  tiltY = 0,
  className = '',
}: {
  id: ToonId;
  size?: number;
  speaking?: boolean;
  mood?: 'talk' | 'celebrate' | 'big' | 'shock';
  idle?: boolean;
  reflective?: boolean;
  tiltX?: number;
  tiltY?: number;
  className?: string;
}) {
  const entry = TOONS[normalizeToonId(id)];
  const isHype = mood === 'big' || mood === 'celebrate';
  const isShock = mood === 'shock';
  const animClass = isHype
    ? 'meteo-anim-hype'
    : isShock
      ? 'meteo-anim-shock'
      : speaking
        ? 'meteo-anim-talk'
        : idle
          ? 'meteo-anim-idle'
          : '';
  const shadowAnim = isHype || isShock
    ? 'meteo-shadow-hype'
    : speaking
      ? 'meteo-shadow-talk'
      : idle
        ? 'meteo-shadow-idle'
        : '';

  const showFx = reflective || speaking || isHype || isShock || idle;
  const lightX = Math.max(10, Math.min(90, 32 + tiltY * 2.2));
  const lightY = Math.max(8, Math.min(72, 24 - tiltX * 1.8));
  const maskStyle = {
    WebkitMaskImage: `url(${entry.image})`,
    maskImage: `url(${entry.image})`,
    WebkitMaskSize: 'contain',
    maskSize: 'contain',
    WebkitMaskRepeat: 'no-repeat',
    maskRepeat: 'no-repeat',
    WebkitMaskPosition: 'center',
    maskPosition: 'center',
  } as const;

  return (
    <span
      className={`meteo-rig relative inline-flex items-center justify-center shrink-0 select-none max-w-full aspect-square ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {/* Mirrored pedestal reflection (shown on spotlight stage) */}
      {reflective && (
        <img
          src={entry.image}
          alt=""
          draggable={false}
          className="pointer-events-none absolute inset-x-[6%] bottom-[-24%] w-[88%] h-[42%] object-contain object-bottom opacity-25 blur-[2px]"
          style={{
            transform: 'scaleY(-1)',
            WebkitMaskImage: 'linear-gradient(to top, rgba(0,0,0,0.68) 0%, transparent 74%)',
            maskImage: 'linear-gradient(to top, rgba(0,0,0,0.68) 0%, transparent 74%)',
          }}
        />
      )}

      {/* Grounded contact shadow + glowing leg bounce light */}
      <span
        className={`pointer-events-none absolute inset-x-[16%] bottom-[3%] h-[12%] rounded-full transition-transform duration-150 ${shadowAnim}`}
        style={{
          transform: `translateX(${(-tiltY * 0.45).toFixed(1)}px)`,
          background: `radial-gradient(ellipse at center, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.28) 54%, transparent 78%)`,
        }}
      />
      <span
        className="pointer-events-none absolute inset-x-[20%] bottom-[2%] h-[16%] rounded-full blur-md transition-opacity duration-200"
        style={{
          background: entry.accent,
          opacity: speaking || isHype || isShock ? 0.58 : reflective ? 0.38 : 0.22,
        }}
      />

      {/* Pointer/touch tilt wrapper around the animated 3D figurine */}
      <span
        className="relative z-10 w-full h-full flex items-center justify-center transition-transform duration-150 ease-out"
        style={{
          transform:
            tiltX !== 0 || tiltY !== 0
              ? `perspective(680px) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg) translateZ(8px)`
              : undefined,
          transformStyle: 'preserve-3d',
        }}
      >
        <span className={`relative w-full h-full block ${animClass}`}>
          <img
            src={entry.image}
            alt={entry.name}
            width={size}
            height={size}
            draggable={false}
            className="w-full h-full object-contain block"
            style={{
              filter: speaking || isHype || isShock
                ? `drop-shadow(0 12px 18px rgba(0,0,0,0.58)) drop-shadow(0 0 12px ${entry.glow}) contrast(1.04) saturate(1.06)`
                : reflective
                  ? `drop-shadow(0 14px 22px rgba(0,0,0,0.62)) contrast(1.03) saturate(1.05)`
                  : 'drop-shadow(0 6px 10px rgba(0,0,0,0.48))',
            }}
          />

          {/* Alpha-masked vinyl specular highlight + rim reflection matching the toy's exact 3D shape */}
          {showFx && (
            <span
              className="pointer-events-none absolute inset-0 overflow-hidden"
              style={maskStyle}
            >
              {/* Softbox directional gloss following pointer/tilt */}
              <span
                className="absolute inset-0 transition-opacity duration-200"
                style={{
                  mixBlendMode: 'screen',
                  opacity: reflective ? 0.5 : 0.32,
                  background: `radial-gradient(62% 52% at ${lightX}% ${lightY}%, rgba(255,255,255,0.52) 0%, rgba(255,255,255,0.08) 45%, transparent 72%)`,
                }}
              />
              {/* Subtle ambient rim glow rising from the toy's glowing translucent legs */}
              <span
                className="absolute inset-0"
                style={{
                  mixBlendMode: 'screen',
                  opacity: speaking || isHype ? 0.42 : 0.22,
                  background: `linear-gradient(to top, ${entry.accent} 0%, transparent 42%)`,
                }}
              />
              {/* Periodic studio softbox light sweep across glossy vinyl surface */}
              {reflective && (
                <span
                  className="meteo-sheen-sweep absolute inset-y-[-10%] -left-1/3 w-[52%]"
                  style={{
                    mixBlendMode: 'screen',
                    background: 'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.42) 50%, transparent 100%)',
                  }}
                />
              )}
            </span>
          )}
        </span>
      </span>
    </span>
  );
}

/**
 * Backward-compatible alias for any caller rendering CommentatorBust by voice id.
 * Maps Kabir -> Wrestler, Meera -> Fishi (or respects custom selected toon).
 */
export function CommentatorBust({
  id,
  size = 64,
  speaking = false,
  mood = 'talk',
  toonId,
}: {
  id: CastId;
  size?: number;
  speaking?: boolean;
  mood?: 'talk' | 'celebrate' | 'big' | 'shock';
  toonId?: ToonId;
}) {
  const resolvedToon: ToonId = toonId ? normalizeToonId(toonId) : id === 'meera' ? 'fishi' : 'wrestler';
  return <MeteonetsToon id={resolvedToon} size={size} speaking={speaking} mood={mood} />;
}
