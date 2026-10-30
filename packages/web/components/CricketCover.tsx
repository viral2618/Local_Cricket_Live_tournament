/* ============================================================================
   GULLYCAST — generated match covers

   Stock photos of professional cricket never match a local match like
   "Colony XI vs Lane 7 Boys", and they are the heaviest thing on a discovery
   feed. So match covers are generated instead: a warm plate built from the two
   team colours, a cricket watermark, and the teams' own logos.

   Everything here is CSS and inline SVG, so a cover costs no network at all,
   always looks on-brand, and can never show the wrong sport.
   ========================================================================= */

'use client';

import { teamColor, teamInitials } from './Photo';
import { Icon, type IconName } from './Icon';

/* Four cover compositions, picked deterministically per match so a grid has
   rhythm instead of repeating one layout. */
type Variant = 'stumps' | 'arc' | 'crease' | 'dugout';

const VARIANTS: Variant[] = ['stumps', 'arc', 'crease', 'dugout'];

function variantFor(seed: string): Variant {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return VARIANTS[h % VARIANTS.length];
}

function Watermark({ variant, colour }: { variant: Variant; colour: string }) {
  const c = colour;
  const soft = `${c}1f`;
  const line = `${c}33`;

  if (variant === 'stumps') {
    return (
      <svg viewBox="0 0 120 120" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <g stroke={soft} strokeWidth="4" strokeLinecap="round">
          <path d="M46 104V44" /><path d="M60 104V44" /><path d="M74 104V44" />
          <path d="M40 40h40" strokeWidth="3" /><path d="M40 50h40" strokeWidth="2.5" />
        </g>
        <circle cx="92" cy="86" r="13" fill="none" stroke={line} strokeWidth="2.5" />
        <path d="M85 78c4 4 4 12 0 16M99 78c-4 4-4 12 0 16" stroke={line} strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  if (variant === 'arc') {
    return (
      <svg viewBox="0 0 120 120" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <circle cx="60" cy="66" r="34" fill="none" stroke={soft} strokeWidth="2" />
        <circle cx="60" cy="66" r="24" fill="none" stroke={line} strokeWidth="1.5" />
        <path d="M60 18v8M18 66h8M94 66h8" stroke={line} strokeWidth="2" strokeLinecap="round" />
        <path d="M28 96h64" stroke={soft} strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }

  if (variant === 'crease') {
    return (
      <svg viewBox="0 0 120 120" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <path d="M26 96h68" stroke={soft} strokeWidth="3" strokeLinecap="round" />
        <path d="M34 96V54M50 96V54" stroke={line} strokeWidth="2.5" strokeLinecap="round" />
        <path d="M28 50h28" stroke={line} strokeWidth="2" strokeLinecap="round" />
        <circle cx="86" cy="70" r="12" fill="none" stroke={soft} strokeWidth="2.5" />
        <path d="M80 63c3 3.5 3 11 0 14M92 63c-3 3.5-3 11 0 14" stroke={line} strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 120 120" className="absolute inset-0 h-full w-full" aria-hidden="true">
      <path d="M22 34h76M22 46h76M22 58h76M22 70h76M22 82h76" stroke={soft} strokeWidth="2" strokeLinecap="round" />
      <circle cx="84" cy="72" r="11" fill="none" stroke={line} strokeWidth="2.5" />
      <path d="M79 66c2.5 3 2.5 9 0 12M89 66c-2.5 3-2.5 9 0 12" stroke={line} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/* A soft flat plate from the two team colours. No gradient text, no glow. */
function Plate({ seed, status }: { seed: string; status: string }) {
  const variant = variantFor(seed);

  const bg =
    status === 'live'     ? 'linear-gradient(135deg,#241e19 0%,#1c2620 100%)'
    : status === 'done'   ? 'linear-gradient(135deg,#1f1b18 0%,#262119 100%)'
    :                      'linear-gradient(135deg,#221d18 0%,#2a2318 100%)';

  const accent = status === 'live' ? '#d2432e' : status === 'done' ? '#4f8a5b' : '#d9a441';

  return (
    <div
      className="absolute inset-0 grain"
      style={{ background: bg }}
      aria-hidden="true"
    >
      {/* chalk arc, one per variant, so the four covers read differently */}
      <svg viewBox="0 0 200 120" className="absolute inset-0 h-full w-full" preserveAspectRatio="none">
        <path
          d={variant === 'arc' ? 'M-10 96C40 26 120 8 210 44'
            : variant === 'crease' ? 'M-10 70C50 34 130 30 210 66'
            : variant === 'dugout' ? 'M-10 40C60 74 130 78 210 40'
            : 'M-10 110L210 10'}
          fill="none"
          stroke={accent}
          strokeOpacity="0.12"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

export function CricketCover({
  seed, home, away, status = 'upcoming', className = '', ratio = '16/9', children,
}: {
  seed: string;
  home: string;
  away: string;
  status?: string;
  className?: string;
  ratio?: string;
  children?: React.ReactNode;
}) {
  const variant = variantFor(seed);
  const ch = teamColor(home);
  const ca = teamColor(away);
  const accent = status === 'live' ? '#d2432e' : status === 'done' ? '#4f8a5b' : '#d9a441';

  return (
    <div className={`relative overflow-hidden ${className}`} style={{ aspectRatio: ratio }}>
      <Plate seed={seed} status={status} />
      <Watermark variant={variant} colour={accent} />

      {/* the two team colours, as a simple split rule */}
      <span className="absolute left-0 right-0 bottom-0 flex h-[3px]" aria-hidden="true">
        <span className="flex-1" style={{ background: ch }} />
        <span className="w-3" style={{ background: 'var(--gc-border)' }} />
        <span className="flex-1" style={{ background: ca }} />
      </span>

      {children}
    </div>
  );
}

/* Initials disc used inside covers when a team has no logo */
export function TeamDisc({ name, size = 44, logo, overlap, className = '' }: {
  name: string; size?: number; logo?: string | null; overlap?: boolean; className?: string;
}) {
  const c = teamColor(name);
  const dim = { width: size, height: size, border: `2px solid ${c}` };

  if (logo && /^https?:\/\//i.test(logo)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logo}
        alt=""
        className={`rounded-full object-cover shrink-0 ${overlap ? '-ml-3' : ''} ${className}`}
        style={dim}
        onError={(e) => { e.currentTarget.style.display = 'none'; }}
      />
    );
  }

  return (
    <span
      className={`grid place-items-center rounded-full font-bold shrink-0 ${overlap ? '-ml-3' : ''} ${className}`}
      style={{
        ...dim,
        background: `${c}33`,
        color: '#FFF8F2',
        fontSize: Math.round(size * 0.36),
        fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
      }}
      aria-hidden="true"
    >
      {teamInitials(name)}
    </span>
  );
}

/* Empty-state and offline art: warm, hand-drawn, never a stock photo */
export function CricketArt({ kind = 'ball', size = 120, className = '' }: {
  kind?: 'ball' | 'stumps' | 'bat' | 'net';
  size?: number;
  className?: string;
}) {
  const stroke = 'var(--gc-text-3)';
  const soft = 'var(--gc-border-strong)';

  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 160 128" fill="none" className={className}
      role="img" aria-label="Cricket illustration">
      <ellipse cx="80" cy="116" rx="56" ry="6" fill={soft} opacity=".5" />

      {kind === 'ball' && (
        <>
          <circle cx="58" cy="82" r="22" fill="var(--gc-brand)" opacity=".85" />
          <path d="M50 62c5 7 5 33 0 40M66 62c-5 7-5 33 0 40" stroke="var(--gc-bg)" strokeWidth="2" strokeLinecap="round" opacity=".7" />
          <g stroke={stroke} strokeWidth="5" strokeLinecap="round">
            <path d="M104 114V60" /><path d="M118 114V60" /><path d="M132 114V60" />
            <path d="M99 56h38" strokeWidth="3.5" /><path d="M99 66h38" strokeWidth="3" />
          </g>
        </>
      )}

      {kind === 'stumps' && (
        <>
          <g stroke={stroke} strokeWidth="6" strokeLinecap="round">
            <path d="M40 112V44" /><path d="M58 112V44" /><path d="M76 112V44" />
            <path d="M33 39h50" strokeWidth="4" /><path d="M33 50h50" strokeWidth="3.5" />
          </g>
          <circle cx="116" cy="84" r="16" fill="var(--gc-brand)" opacity=".7" />
          <path d="M108 73c4 5 4 20 0 25M124 73c-4 5-4 20 0 25" stroke="var(--gc-bg)" strokeWidth="2.5" strokeLinecap="round" opacity=".7" />
        </>
      )}

      {kind === 'bat' && (
        <>
          <g transform="rotate(-32 80 66)">
            <path d="M72 22h22a6 6 0 0 1 6 6v46a6 6 0 0 1-6 6H72z" fill={soft} />
            <path d="M76 86h14v22a7 7 0 0 1-14 0z" fill={stroke} opacity=".55" />
          </g>
          <circle cx="124" cy="98" r="13" fill="var(--gc-brand)" opacity=".75" />
          <path d="M24 116h40" stroke={soft} strokeWidth="4" strokeLinecap="round" />
        </>
      )}

      {kind === 'net' && (
        <>
          <g stroke={soft} strokeWidth="1.5">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <path key={`v${i}`} d={`M${22 + i * 14} 34v82`} />
            ))}
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <path key={`h${i}`} d={`M22 ${38 + i * 16}h112`} />
            ))}
          </g>
          <circle cx="80" cy="70" r="18" fill="var(--gc-brand)" opacity=".65" />
        </>
      )}
    </svg>
  );
}

export { variantFor as coverVariant, Icon };
