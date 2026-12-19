'use client';

import { useId } from 'react';

export type SnowCapVariant = 'navbar' | 'dock' | 'card' | 'wide' | 'player' | 'strip' | 'hero';

interface SnowCapProps {
  variant?: SnowCapVariant;
  className?: string;
  icicles?: boolean;
  sparkles?: boolean;
}

/**
 * Faceted translucent icicle with inner bright refraction spine so it reads
 * like real frozen glass instead of a flat white triangle.
 */
function Icicle({
  x,
  top,
  w,
  len,
  fillId,
}: {
  x: number;
  top: number;
  w: number;
  len: number;
  fillId: string;
}) {
  const hw = w / 2;
  const bend = hw * 0.22;
  return (
    <g>
      <path
        d={`M${x - hw},${top} Q${x - bend},${top + len * 0.56} ${x},${top + len} Q${x + bend * 0.8},${top + len * 0.52} ${x + hw},${top} Z`}
        fill={`url(#${fillId})`}
      />
      {/* Left specular light refraction line */}
      <path
        d={`M${x - hw * 0.36},${top + 0.8} L${x - 0.1},${top + len * 0.8}`}
        stroke="#ffffff"
        strokeWidth="0.65"
        strokeLinecap="round"
        opacity="0.82"
      />
      {/* Tiny droplet bead at tip */}
      <circle cx={x} cy={top + len} r="0.65" fill="var(--gc-snow-top)" opacity="0.88" />
    </g>
  );
}

/**
 * Realistic multi-layered SVG snow-cap ledge with ambient contact shadow,
 * cool glacial base drift, soft mid-tone mound, sunlit crest highlight, fine
 * frost-dust grains, and optional faceted icicles.
 * Zero SVG blur filters — pure gradients + crisp vector paths for 60fps.
 */
export function SnowCap({
  variant = 'card',
  className = '',
  icicles = true,
  sparkles = false,
}: SnowCapProps) {
  const uid = useId().replace(/:/g, '');
  const snowGrad = `gc-sn-${uid}`;
  const bellyGrad = `gc-bl-${uid}`;
  const iceGrad = `gc-ic-${uid}`;

  if (variant === 'navbar') {
    return (
      <span
        aria-hidden="true"
        className={`gc-snow-cap gc-snow-cap--navbar pointer-events-none select-none ${className}`}
      >
        <svg viewBox="0 0 640 28" preserveAspectRatio="none" className="gc-snow-cap__svg">
          <defs>
            <linearGradient id={snowGrad} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--gc-snow-top)" />
              <stop offset="58%" stopColor="var(--gc-snow-mid)" />
              <stop offset="100%" stopColor="var(--gc-snow-shade)" />
            </linearGradient>
            <linearGradient id={bellyGrad} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--gc-snow-belly)" stopOpacity="0.86" />
              <stop offset="100%" stopColor="var(--gc-snow-rim)" stopOpacity="0.18" />
            </linearGradient>
            <linearGradient id={iceGrad} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--gc-icicle-top)" />
              <stop offset="58%" stopColor="var(--gc-icicle-mid)" />
              <stop offset="100%" stopColor="var(--gc-icicle-bot)" />
            </linearGradient>
          </defs>
          {/* Ambient underside shadow */}
          <path
            d="M4,12.5 C34,6.5 68,15 108,10.5 C154,5.5 200,14 252,8.5 C300,4 348,13 402,8.5 C454,4 500,14 552,9.5 C588,6.5 616,10.5 636,12.5 L636,16 C612,14 584,11.5 548,14 C496,18 450,8.5 398,13 C344,17.5 296,8.5 248,13 C198,18 152,9.5 104,14.5 C66,18.5 32,11 4,16 Z"
            fill={`url(#${bellyGrad})`}
          />
          {/* Main sculpted snowpack */}
          <path
            d="M0,11.5 C24,2 56,0.6 88,6 C116,10.6 142,1.8 186,3 C224,4.2 250,11.4 288,5 C330,-0.4 370,2.8 406,7 C442,11.2 480,1.8 520,3 C560,4.2 586,0.8 614,4.2 C627,5.8 634,8.2 640,11.5 L640,12.6 C608,9.2 576,12.8 542,9.4 C492,5.2 446,13.6 398,9.4 C346,5.2 298,13.6 250,9.4 C202,5.2 154,14.4 106,10.4 C66,7.2 34,13.4 0,12.4 Z"
            fill={`url(#${snowGrad})`}
          />
          {/* Inner cool-blue curvature shading along lower drift lip */}
          <path
            d="M12,11 C40,7.5 72,11 106,9.5 C154,13.5 202,5.5 250,8.8 C298,12.6 346,5.5 398,8.8 C446,12.6 492,5.5 542,8.8 C576,11.8 606,8.8 630,11.2"
            fill="none"
            stroke="var(--gc-snow-belly)"
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.65"
          />
          {/* Crisp sunlit top ridge */}
          <path
            d="M14,8.6 C34,2.4 58,1.8 84,6.4 M134,5 C154,2.4 182,3 206,6.2 M296,4 C330,0.8 366,2.8 394,6.8 M468,5 C500,2.2 526,3 552,5.6 M578,3.4 C598,2.2 614,3.2 626,6.6"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.35"
            strokeLinecap="round"
            opacity="0.96"
          />
          {/* Delicate frost dust specks */}
          <g fill="#ffffff" opacity="0.8">
            <circle cx="46" cy="5.5" r="0.85" />
            <circle cx="164" cy="6.2" r="0.7" />
            <circle cx="322" cy="4.8" r="0.9" />
            <circle cx="486" cy="6.4" r="0.7" />
            <circle cx="598" cy="5.2" r="0.8" />
          </g>
          {icicles && (
            <g>
              <Icicle x={58} top={11} w={4.4} len={12} fillId={iceGrad} />
              <Icicle x={66} top={11.2} w={2.6} len={7} fillId={iceGrad} />
              <Icicle x={240} top={10} w={3.6} len={9} fillId={iceGrad} />
              <Icicle x={414} top={10.4} w={4.6} len={13} fillId={iceGrad} />
              <Icicle x={422} top={10.8} w={2.4} len={6.5} fillId={iceGrad} />
              <Icicle x={586} top={10.4} w={4} len={10.5} fillId={iceGrad} />
            </g>
          )}
        </svg>
        {sparkles && (
          <FrostSparkles
            points={[
              { left: '11%', top: '1px', size: 8, delay: '0s' },
              { left: '53%', top: '-1px', size: 9, delay: '2.2s' },
              { left: '89%', top: '1px', size: 7, delay: '4.1s' },
            ]}
          />
        )}
      </span>
    );
  }

  if (variant === 'dock') {
    return (
      <span
        aria-hidden="true"
        className={`gc-snow-cap gc-snow-cap--dock pointer-events-none select-none ${className}`}
      >
        <svg viewBox="0 0 360 16" preserveAspectRatio="none" className="gc-snow-cap__svg">
          <defs>
            <linearGradient id={snowGrad} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--gc-snow-top)" />
              <stop offset="66%" stopColor="var(--gc-snow-mid)" />
              <stop offset="100%" stopColor="var(--gc-snow-shade)" />
            </linearGradient>
          </defs>
          <path
            d="M14,10 C32,2 62,1 92,6 C126,11 158,2 192,4 C228,6 264,1 302,4 C326,6 340,8 346,10 L346,12.5 C320,10 288,12.5 254,9.2 C216,6 178,12.5 142,9.2 C104,6 68,12.5 36,10.2 L14,12.5 Z"
            fill="var(--gc-snow-rim)"
            opacity="0.62"
          />
          <path
            d="M12,9 C32,1.5 64,1.2 94,5.5 C124,9.8 156,1.8 192,3.5 C230,5.2 264,1 302,3.8 C326,5.6 342,7.5 348,9.5 C322,8.5 290,10.6 256,8 C218,5.2 178,11 140,8.2 C102,5.6 66,11 34,9.2 Z"
            fill={`url(#${snowGrad})`}
          />
          <path
            d="M28,6.5 C50,2.2 72,2.2 90,5.2 M148,4.4 C172,2.2 196,2.6 218,5 M268,3.6 C290,2 310,3 326,5.4"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.1"
            strokeLinecap="round"
            opacity="0.94"
          />
        </svg>
      </span>
    );
  }

  if (variant === 'player' || variant === 'hero') {
    const isHero = variant === 'hero';
    return (
      <span
        aria-hidden="true"
        className={`gc-snow-cap ${isHero ? 'gc-snow-cap--hero' : 'gc-snow-cap--player'} pointer-events-none select-none ${className}`}
      >
        <svg viewBox="0 0 900 34" preserveAspectRatio="none" className="gc-snow-cap__svg">
          <defs>
            <linearGradient id={snowGrad} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--gc-snow-top)" />
              <stop offset="56%" stopColor="var(--gc-snow-mid)" />
              <stop offset="100%" stopColor="var(--gc-snow-shade)" />
            </linearGradient>
            <linearGradient id={bellyGrad} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--gc-snow-belly)" stopOpacity="0.88" />
              <stop offset="100%" stopColor="var(--gc-snow-rim)" stopOpacity="0.1" />
            </linearGradient>
            <linearGradient id={iceGrad} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--gc-icicle-top)" />
              <stop offset="52%" stopColor="var(--gc-icicle-mid)" />
              <stop offset="100%" stopColor="var(--gc-icicle-bot)" />
            </linearGradient>
          </defs>
          {/* Ambient underside shadow */}
          <path
            d="M0,12.5 C48,8 92,16 144,11.5 C198,7 254,17 312,11.5 C372,6 426,15 486,10.5 C548,6 608,16 668,10.5 C724,6 782,14 842,9.5 C868,7.5 886,9.5 900,11.5 L900,16.5 C848,14 786,17.5 726,13 C666,18 606,10.5 546,15 C486,19.5 426,10.5 368,15 C308,19.5 250,11.5 192,16 C132,20.5 64,12.5 0,17 Z"
            fill={`url(#${bellyGrad})`}
          />
          {/* Deep sculpted drift */}
          <path
            d="M0,10.5 C32,2 72,0.5 112,5.5 C154,10.8 196,1.2 244,2.6 C294,4 332,11.4 384,5 C438,-1 490,2.4 538,6.8 C584,11 632,1.2 686,2.8 C742,4.4 786,10.2 832,4.8 C858,1.8 882,3.4 900,9.5 L900,12.4 C846,9 784,14.4 726,9.8 C664,5 604,14 544,9.8 C484,5.6 426,14 366,9.4 C306,5 248,14 188,9.8 C128,5.6 64,13.4 0,11.8 Z"
            fill={`url(#${snowGrad})`}
          />
          {/* Sunlit ridge highlights */}
          <path
            d="M22,7 C58,1.6 92,1.6 118,5.2 M176,4.8 C210,1.8 246,2.4 276,6 M398,4.4 C444,0.6 492,2.2 528,6.2 M618,4.6 C658,1.4 696,2 732,5.2 M808,6.4 C838,3 864,3 884,6.4"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.96"
          />
          {/* Fine wind-blown snow sparkles on crest */}
          <g fill="#ffffff" opacity="0.85">
            <circle cx="84" cy="4.2" r="1" />
            <circle cx="222" cy="5.4" r="0.85" />
            <circle cx="446" cy="3.6" r="1.1" />
            <circle cx="672" cy="5" r="0.9" />
            <circle cx="834" cy="5.6" r="0.9" />
          </g>
          {icicles && (
            <g>
              <Icicle x={70} top={10.8} w={5} len={18} fillId={iceGrad} />
              <Icicle x={80} top={11.2} w={3} len={10.5} fillId={iceGrad} />
              <Icicle x={294} top={10.4} w={4.4} len={14} fillId={iceGrad} />
              <Icicle x={520} top={10.4} w={5.4} len={20} fillId={iceGrad} />
              <Icicle x={530} top={10.8} w={3} len={11} fillId={iceGrad} />
              <Icicle x={746} top={10.4} w={4.6} len={15.5} fillId={iceGrad} />
              <Icicle x={850} top={10.4} w={4} len={12} fillId={iceGrad} />
            </g>
          )}
        </svg>
        {sparkles && (
          <FrostSparkles
            points={[
              { left: '9%', top: '0px', size: 9, delay: '0.4s' },
              { left: '47%', top: '-1px', size: 10, delay: '3.2s' },
              { left: '78%', top: '1px', size: 8, delay: '5.5s' },
            ]}
          />
        )}
      </span>
    );
  }

  if (variant === 'wide') {
    return (
      <span
        aria-hidden="true"
        className={`gc-snow-cap gc-snow-cap--wide pointer-events-none select-none ${className}`}
      >
        <svg viewBox="0 0 520 26" preserveAspectRatio="none" className="gc-snow-cap__svg">
          <defs>
            <linearGradient id={snowGrad} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--gc-snow-top)" />
              <stop offset="60%" stopColor="var(--gc-snow-mid)" />
              <stop offset="100%" stopColor="var(--gc-snow-shade)" />
            </linearGradient>
            <linearGradient id={iceGrad} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--gc-icicle-top)" />
              <stop offset="56%" stopColor="var(--gc-icicle-mid)" />
              <stop offset="100%" stopColor="var(--gc-icicle-bot)" />
            </linearGradient>
          </defs>
          <path
            d="M4,11.5 C46,6 92,13.5 142,9.2 C198,5 256,14.5 316,9.2 C376,5 436,12.5 486,8.2 C502,7 510,9 516,11.5 L516,14.5 C484,11.5 436,15 376,11.5 C316,16 256,8 198,12.5 C142,16 92,9 46,14.5 L4,14.5 Z"
            fill="var(--gc-snow-rim)"
            opacity="0.68"
          />
          <path
            d="M0,10 C22,2 56,0.8 88,5.5 C122,10.2 158,1.8 204,3.4 C248,5 282,10.8 328,5 C372,-0.6 418,2.4 456,6 C482,8.4 502,3 520,10 L520,11.8 C478,8.8 430,13.2 380,9.4 C328,5.5 274,13.2 222,9.2 C168,5.2 114,12.6 62,9 C36,7.2 16,9.6 0,11.6 Z"
            fill={`url(#${snowGrad})`}
          />
          <path
            d="M18,7.2 C44,2.2 70,2 92,5.6 M152,4.8 C180,2.4 208,2.8 232,5.8 M336,4.4 C370,1.2 406,2.2 434,5.4"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.35"
            strokeLinecap="round"
            opacity="0.94"
          />
          {icicles && (
            <g>
              <Icicle x={86} top={10.4} w={4} len={12} fillId={iceGrad} />
              <Icicle x={354} top={10.2} w={4.4} len={14} fillId={iceGrad} />
              <Icicle x={362} top={10.6} w={2.4} len={7} fillId={iceGrad} />
              <Icicle x={468} top={10.2} w={3.6} len={10} fillId={iceGrad} />
            </g>
          )}
        </svg>
        {sparkles && (
          <FrostSparkles
            points={[
              { left: '16%', top: '0px', size: 8, delay: '1.2s' },
              { left: '72%', top: '-1px', size: 9, delay: '4.4s' },
            ]}
          />
        )}
      </span>
    );
  }

  if (variant === 'strip') {
    return (
      <span
        aria-hidden="true"
        className={`gc-snow-cap gc-snow-cap--strip pointer-events-none select-none ${className}`}
      >
        <svg viewBox="0 0 600 12" preserveAspectRatio="none" className="gc-snow-cap__svg">
          <defs>
            <linearGradient id={snowGrad} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--gc-snow-top)" />
              <stop offset="100%" stopColor="var(--gc-snow-shade)" />
            </linearGradient>
          </defs>
          <path
            d="M0,0 L600,0 L600,4.5 C556,10 508,3 456,7.5 C404,12 356,3.5 304,8 C252,12 204,4 152,7.5 C100,11 52,3 0,6 Z"
            fill={`url(#${snowGrad})`}
            opacity="0.92"
          />
        </svg>
      </span>
    );
  }

  // Default: 'card' — clean sculpted asymmetric drift
  return (
    <span
      aria-hidden="true"
      className={`gc-snow-cap gc-snow-cap--card pointer-events-none select-none ${className}`}
    >
      <svg viewBox="0 0 320 20" preserveAspectRatio="none" className="gc-snow-cap__svg">
        <defs>
          <linearGradient id={snowGrad} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--gc-snow-top)" />
            <stop offset="62%" stopColor="var(--gc-snow-mid)" />
            <stop offset="100%" stopColor="var(--gc-snow-shade)" />
          </linearGradient>
          <linearGradient id={bellyGrad} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--gc-snow-belly)" stopOpacity="0.82" />
            <stop offset="100%" stopColor="transparent" />
          </linearGradient>
          <linearGradient id={iceGrad} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--gc-icicle-top)" />
            <stop offset="60%" stopColor="var(--gc-icicle-mid)" />
            <stop offset="100%" stopColor="var(--gc-icicle-bot)" />
          </linearGradient>
        </defs>
        <path
          d="M2,9 C28,5 58,11.5 92,7.8 C128,4 166,11.5 206,7.8 C244,4 280,10.5 318,8.8 L318,12 C280,13 244,7.5 206,11 C166,14.5 128,7.5 92,11 C58,14.5 28,8.5 2,12 Z"
          fill={`url(#${bellyGrad})`}
        />
        <path
          d="M0,8.5 C18,1.8 46,0.8 74,4.8 C100,8.6 132,1.6 168,2.8 C202,4 228,8.8 262,4.4 C286,1.4 306,2.8 320,8 L320,9.8 C284,7.4 244,11.4 204,8 C164,4.6 122,11 82,7.6 C50,5 24,8.8 0,10 Z"
          fill={`url(#${snowGrad})`}
        />
        <path
          d="M16,5.8 C36,1.8 56,1.8 72,4.6 M124,4 C146,2 168,2.4 186,4.6 M258,4.4 C276,2 294,2.2 308,5"
          fill="none"
          stroke="#ffffff"
          strokeWidth="1.2"
          strokeLinecap="round"
          opacity="0.95"
        />
        <circle cx="52" cy="4.4" r="0.65" fill="#ffffff" opacity="0.8" />
        <circle cx="272" cy="4.6" r="0.7" fill="#ffffff" opacity="0.8" />
        {icicles && (
          <g>
            <Icicle x={268} top={9} w={3.6} len={9.5} fillId={iceGrad} />
            <Icicle x={63} top={8.4} w={2.8} len={6.5} fillId={iceGrad} />
          </g>
        )}
      </svg>
    </span>
  );
}

/**
 * Detailed dendritic window-frost filigree tucked into a corner.
 * Multi-level crystalline branches mimic real hoarfrost without heavy filters.
 */
export function CornerFrost({
  corner = 'tl',
  size = 64,
  className = '',
  tone = 'auto',
}: {
  corner?: 'tl' | 'tr' | 'bl' | 'br';
  size?: number;
  className?: string;
  tone?: 'auto' | 'light';
}) {
  const flip =
    corner === 'tr' ? 'scale(-1, 1)' :
    corner === 'bl' ? 'scale(1, -1)' :
    corner === 'br' ? 'scale(-1, -1)' :
    undefined;

  const pos =
    corner === 'tl' ? 'top-0 left-0' :
    corner === 'tr' ? 'top-0 right-0' :
    corner === 'bl' ? 'bottom-0 left-0' :
    'bottom-0 right-0';

  const stroke = tone === 'light' ? 'rgba(224, 242, 255, 0.72)' : 'var(--gc-frost-line)';
  const fillDot = tone === 'light' ? '#ffffff' : 'var(--gc-snow-top)';

  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 80 80"
      fill="none"
      className={`gc-frost-corner pointer-events-none select-none absolute ${pos} ${className}`}
      style={{ transform: flip, opacity: tone === 'light' ? 0.62 : 'var(--gc-frost-corner-op, 0.5)' }}
    >
      <g stroke={stroke} strokeLinecap="round" strokeLinejoin="round">
        {/* Main diagonal dendritic crystal spine */}
        <path d="M2,2 L44,44" strokeWidth="1.2" />
        {/* Primary fern branches */}
        <path d="M12,12 L25,7 M12,12 L7,25" strokeWidth="1" />
        <path d="M22,22 L38,16 M22,22 L16,38" strokeWidth="1" />
        <path d="M33,33 L46,29 M33,33 L29,46" strokeWidth="0.9" opacity="0.88" />
        {/* Secondary micro-needles */}
        <path d="M18,9.5 L21,4 M9.5,18 L4,21" strokeWidth="0.7" opacity="0.75" />
        <path d="M30,19 L34,13 M19,30 L13,34" strokeWidth="0.7" opacity="0.75" />
        <path d="M38,16 L43,19 M16,38 L19,43" strokeWidth="0.65" opacity="0.65" />
        {/* Horizontal rim frost fan */}
        <path d="M2,2 L62,2" strokeWidth="1.1" opacity="0.85" />
        <path d="M18,2 L26,10 M24,8 L31,6" strokeWidth="0.85" opacity="0.78" />
        <path d="M36,2 L43,9 M50,2 L55,7" strokeWidth="0.8" opacity="0.62" />
        {/* Vertical rim frost fan */}
        <path d="M2,2 L2,62" strokeWidth="1.1" opacity="0.85" />
        <path d="M2,18 L10,26 M8,24 L6,31" strokeWidth="0.85" opacity="0.78" />
        <path d="M2,36 L9,43 M2,50 L7,55" strokeWidth="0.8" opacity="0.62" />
        {/* Delicate hexagonal ice prism at spine end */}
        <path d="M44,39.5 L48,41.8 L48,46.2 L44,48.5 L40,46.2 L40,41.8 Z" strokeWidth="0.85" opacity="0.75" />
      </g>
      <circle cx="12" cy="12" r="1.4" fill={fillDot} opacity="0.9" />
      <circle cx="22" cy="22" r="1.2" fill={fillDot} opacity="0.8" />
      <circle cx="44" cy="44" r="1.3" fill={fillDot} opacity="0.85" />
      <circle cx="38" cy="16" r="0.9" fill={fillDot} opacity="0.7" />
      <circle cx="16" cy="38" r="0.9" fill={fillDot} opacity="0.7" />
    </svg>
  );
}

/** Authentic 6-point dendritic crystal snowflake SVG. */
export function SnowflakeCrystal({
  size = 18,
  color = 'var(--gc-snow-top)',
  className = '',
}: {
  size?: number;
  color?: string;
  className?: string;
}) {
  const arms = [0, 60, 120, 180, 240, 300];
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      className={className}
    >
      <g transform="translate(20 20)" stroke={color} strokeLinecap="round" strokeLinejoin="round">
        {/* Hexagonal core prism */}
        <polygon points="0,-4 3.5,-2 3.5,2 0,4 -3.5,2 -3.5,-2" strokeWidth="1.05" opacity="0.9" />
        {arms.map((deg) => (
          <g key={deg} transform={`rotate(${deg})`}>
            {/* Primary arm */}
            <line x1="0" y1="-4" x2="0" y2="-17.5" strokeWidth="1.25" />
            {/* Inner chevron */}
            <path d="M-3.2,-9.8 L0,-7.2 L3.2,-9.8" strokeWidth="0.95" opacity="0.9" />
            {/* Outer dendritic chevron */}
            <path d="M-4.6,-14.6 L0,-11.4 L4.6,-14.6" strokeWidth="0.9" opacity="0.85" />
            {/* Tip crystal diamond */}
            <circle cx="0" cy="-17.8" r="0.9" fill={color} stroke="none" opacity="0.92" />
          </g>
        ))}
      </g>
    </svg>
  );
}

/** Tiny 4-point diamond glints positioned along a snow ridge. */
export function FrostSparkles({
  points,
}: {
  points: { left: string; top: string; size: number; delay: string }[];
}) {
  return (
    <>
      {points.map((p, i) => (
        <svg
          key={i}
          aria-hidden="true"
          width={p.size}
          height={p.size}
          viewBox="0 0 12 12"
          fill="var(--gc-snow-top)"
          className="gc-frost-glint pointer-events-none absolute"
          style={{ left: p.left, top: p.top, animationDelay: p.delay }}
        >
          <path d="M6 0 L7.3 4.7 L12 6 L7.3 7.3 L6 12 L4.7 7.3 L0 6 L4.7 4.7 Z" />
        </svg>
      ))}
    </>
  );
}

type CrystalSpec = {
  left: string;
  size: number;
  dur: string;
  delay: string;
  op: number;
  color?: string;
};

/* Intentionally sparse & slow — only 5 rare detailed crystal flakes so it feels
   calm, crafted, and never distracting. */
const WATCH_CRYSTALS: CrystalSpec[] = [
  { left: '7%',  size: 16, dur: '26s', delay: '-2s',  op: 0.56 },
  { left: '28%', size: 13, dur: '31s', delay: '-14s', op: 0.42 },
  { left: '54%', size: 18, dur: '28s', delay: '-20s', op: 0.48 },
  { left: '79%', size: 14, dur: '34s', delay: '-7s',  op: 0.4 },
  { left: '93%', size: 15, dur: '29s', delay: '-25s', op: 0.5 },
];

const LANDING_CRYSTALS: CrystalSpec[] = [
  { left: '9%',  size: 20, dur: '30s', delay: '-4s',  op: 0.55, color: '#f2f9ff' },
  { left: '36%', size: 14, dur: '36s', delay: '-18s', op: 0.38, color: '#e5f3ff' },
  { left: '63%', size: 22, dur: '32s', delay: '-11s', op: 0.46, color: '#f2f9ff' },
  { left: '84%', size: 16, dur: '38s', delay: '-27s', op: 0.42, color: '#e5f3ff' },
  { left: '94%', size: 15, dur: '34s', delay: '-22s', op: 0.48, color: '#f2f9ff' },
];

/**
 * Ultra-rare, slow-drifting detailed 6-point SVG crystal snowflakes.
 * Compositor-only transform + opacity, zero layout work, and completely
 * hidden when Winter Frost is switched off or prefers-reduced-motion is set.
 */
export function SnowFlurries({
  className = '',
  variant = 'watch',
}: {
  className?: string;
  variant?: 'watch' | 'landing';
}) {
  const list = variant === 'landing' ? LANDING_CRYSTALS : WATCH_CRYSTALS;
  const cls = variant === 'landing' ? 'gc-landing-snow' : 'gc-snow-flurries';

  return (
    <div
      aria-hidden="true"
      className={`${cls} pointer-events-none select-none overflow-hidden absolute inset-0 ${className}`}
    >
      {list.map((f, i) => (
        <span
          key={i}
          className={variant === 'landing' ? 'gc-crystal-flake gc-crystal-flake--tall' : 'gc-crystal-flake'}
          style={{
            left: f.left,
            opacity: f.op,
            animationDuration: f.dur,
            animationDelay: f.delay,
          }}
        >
          <SnowflakeCrystal size={f.size} color={f.color} />
        </span>
      ))}
    </div>
  );
}
