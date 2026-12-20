'use client';

import { memo, useId } from 'react';

export type SnowCapVariant = 'navbar' | 'dock' | 'card' | 'wide' | 'player' | 'strip' | 'hero';

interface SnowCapProps {
  variant?: SnowCapVariant;
  className?: string;
  icicles?: boolean;
  sparkles?: boolean;
  drips?: boolean;
}

/**
 * Photorealistic vector melting icicle:
 * - Organic flared melt-collar merging seamlessly into the ice shelf
 * - Asymmetric pinched taper mimicking refrozen meltwater rings
 * - Dual wet specular highlights (bright left edge + faint right caustic)
 * - Glossy rounded tear-bead hanging from the tip with pinpoint glint
 * Zero SVG filters — pure gradients + crisp vector geometry for 60fps.
 */
function MeltIcicle({
  x,
  top,
  w,
  len,
  fillId,
  bead = true,
}: {
  x: number;
  top: number;
  w: number;
  len: number;
  fillId: string;
  bead?: boolean;
}) {
  const hw = w / 2;
  const collar = hw * 1.48;
  const tipX = x + (len > 11 ? 0.3 : -0.15);
  const midY = top + len * 0.46;
  const lowY = top + len * 0.78;
  const tipY = top + len;
  const dBody = [
    `M${(x - collar).toFixed(2)},${top.toFixed(2)}`,
    `C${(x - hw * 1.15).toFixed(2)},${(top + len * 0.14).toFixed(2)} ${(x - hw * 0.88).toFixed(2)},${(top + len * 0.28).toFixed(2)} ${(x - hw * 0.62).toFixed(2)},${midY.toFixed(2)}`,
    `C${(x - hw * 0.46).toFixed(2)},${(top + len * 0.64).toFixed(2)} ${(tipX - hw * 0.24).toFixed(2)},${lowY.toFixed(2)} ${tipX.toFixed(2)},${tipY.toFixed(2)}`,
    `C${(tipX + hw * 0.24).toFixed(2)},${lowY.toFixed(2)} ${(x + hw * 0.5).toFixed(2)},${(top + len * 0.62).toFixed(2)} ${(x + hw * 0.66).toFixed(2)},${(top + len * 0.44).toFixed(2)}`,
    `C${(x + hw * 0.92).toFixed(2)},${(top + len * 0.25).toFixed(2)} ${(x + hw * 1.1).toFixed(2)},${(top + len * 0.13).toFixed(2)} ${(x + collar).toFixed(2)},${top.toFixed(2)}`,
    'Z',
  ].join(' ');

  return (
    <g>
      {/* Faint cool outer contact shadow for glass separation */}
      <path
        d={dBody}
        fill="rgba(20, 56, 98, 0.24)"
        transform="translate(0.35 0.55)"
      />
      {/* Main translucent glacial body */}
      <path d={dBody} fill={`url(#${fillId})`} />
      {/* Subtle wet left refraction edge */}
      <path
        d={`M${(x - hw * 0.62).toFixed(2)},${(top + 0.9).toFixed(2)} Q${(x - hw * 0.34).toFixed(2)},${midY.toFixed(2)} ${(tipX - 0.18).toFixed(2)},${(tipY - 1.1).toFixed(2)}`}
        fill="none"
        stroke="#ffffff"
        strokeWidth={Math.max(0.5, Math.min(0.95, w * 0.16)).toFixed(2)}
        strokeLinecap="round"
        opacity="0.88"
      />
      {/* Secondary faint right caustic sheen */}
      <path
        d={`M${(x + hw * 0.42).toFixed(2)},${(top + 1.4).toFixed(2)} Q${(x + hw * 0.26).toFixed(2)},${(top + len * 0.52).toFixed(2)} ${(tipX + 0.28).toFixed(2)},${(tipY - 2.2).toFixed(2)}`}
        fill="none"
        stroke="#d8f3ff"
        strokeWidth="0.4"
        strokeLinecap="round"
        opacity="0.58"
      />
      {/* Subtle refrozen growth-ring pinch */}
      {len >= 9.5 && (
        <path
          d={`M${(x - hw * 0.54).toFixed(2)},${(top + len * 0.38).toFixed(2)} Q${x.toFixed(2)},${(top + len * 0.42).toFixed(2)} ${(x + hw * 0.54).toFixed(2)},${(top + len * 0.37).toFixed(2)}`}
          fill="none"
          stroke="rgba(255, 255, 255, 0.55)"
          strokeWidth="0.42"
          strokeLinecap="round"
        />
      )}
      {/* Rounded glossy meltwater bead clinging to the tip */}
      {bead && (
        <g>
          <ellipse
            cx={tipX}
            cy={tipY - 0.15}
            rx={Math.max(0.7, Math.min(1.15, w * 0.22))}
            ry={Math.max(0.85, Math.min(1.35, w * 0.27))}
            fill="rgba(214, 243, 255, 0.9)"
          />
          <circle
            cx={tipX - Math.max(0.2, w * 0.06)}
            cy={tipY - 0.45}
            r={Math.max(0.25, Math.min(0.42, w * 0.08))}
            fill="#ffffff"
          />
        </g>
      )}
    </g>
  );
}

/**
 * Pure-CSS GPU-composited meltwater drops aligned under icicle tips.
 * Uses transform: translate3d() + scale() + opacity only.
 */
function MeltDroplets({
  points,
  size = 'md',
}: {
  points: { left: string; top: string; variant: 1 | 2 | 3 | 4 }[];
  size?: 'sm' | 'md';
}) {
  return (
    <span aria-hidden="true" className="gc-nav-melt-layer pointer-events-none select-none">
      {points.map((p, idx) => (
        <i
          key={idx}
          className={`gc-nav-drop gc-nav-drop--${p.variant} ${size === 'sm' ? 'gc-nav-drop--sm' : ''}`}
          style={{ left: p.left, top: p.top }}
        />
      ))}
    </span>
  );
}

/**
 * Shared 4-stop glacial ice defs (frost shelf, ambient shadow, translucent icicle glass).
 */
function IceDefs({
  snowGrad,
  subGrad,
  bellyGrad,
  iceGrad,
}: {
  snowGrad: string;
  subGrad: string;
  bellyGrad: string;
  iceGrad: string;
}) {
  return (
    <defs>
      {/* Frosted sunlit top ice crust */}
      <linearGradient id={snowGrad} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="var(--gc-snow-top)" stopOpacity="0.98" />
        <stop offset="38%" stopColor="var(--gc-snow-mid)" stopOpacity="0.94" />
        <stop offset="76%" stopColor="#cce8ff" stopOpacity="0.86" />
        <stop offset="100%" stopColor="var(--gc-snow-shade)" stopOpacity="0.78" />
      </linearGradient>
      {/* Wet translucent lower melt fringe */}
      <linearGradient id={subGrad} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="rgba(196, 232, 255, 0.72)" />
        <stop offset="55%" stopColor="rgba(130, 192, 240, 0.44)" />
        <stop offset="100%" stopColor="rgba(96, 164, 224, 0.16)" />
      </linearGradient>
      {/* Soft ambient contact shadow grounding ice onto glass */}
      <linearGradient id={bellyGrad} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="var(--gc-snow-belly)" stopOpacity="0.58" />
        <stop offset="100%" stopColor="var(--gc-snow-rim)" stopOpacity="0.06" />
      </linearGradient>
      {/* Clear frozen-glass icicle gradient */}
      <linearGradient id={iceGrad} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="rgba(255, 255, 255, 0.96)" />
        <stop offset="28%" stopColor="var(--gc-icicle-top)" />
        <stop offset="68%" stopColor="var(--gc-icicle-mid)" />
        <stop offset="100%" stopColor="var(--gc-icicle-bot)" />
      </linearGradient>
    </defs>
  );
}

/**
 * Realistic multi-layered SVG melting-ice ledge & icicles.
 * Optimized for mobile, tablet, and desktop (zero filters, memoized).
 */
export const SnowCap = memo(function SnowCap({
  variant = 'card',
  className = '',
  icicles = true,
  sparkles = false,
  drips,
}: SnowCapProps) {
  const uid = useId().replace(/:/g, '');
  const snowGrad = `gc-sn-${uid}`;
  const subGrad = `gc-sb-${uid}`;
  const bellyGrad = `gc-bl-${uid}`;
  const iceGrad = `gc-ic-${uid}`;

  if (variant === 'navbar') {
    const showDrips = drips ?? true;
    return (
      <span
        aria-hidden="true"
        className={`gc-snow-cap gc-snow-cap--navbar pointer-events-none select-none ${className}`}
      >
        <svg viewBox="0 0 640 28" preserveAspectRatio="none" className="gc-snow-cap__svg">
          <IceDefs snowGrad={snowGrad} subGrad={subGrad} bellyGrad={bellyGrad} iceGrad={iceGrad} />
          {/* Ambient soft underside shadow right along glass seam */}
          <path
            d="M0,0 L640,0 L640,4.5 C612,7.2 586,3.8 552,6.8 C500,11.2 454,3.4 402,7.2 C348,11.4 302,3.4 252,7.4 C202,11.2 156,3.8 108,7.6 C68,10.6 32,4.4 0,6.2 Z"
            fill={`url(#${bellyGrad})`}
          />
          {/* Wet translucent glacial melt skirt hanging off the bottom edge */}
          <path
            d="M0,0 L640,0 L640,3.8 C608,6.8 576,2.8 542,5.6 C492,9.6 446,2.4 398,5.8 C346,9.4 298,2.2 250,5.8 C202,9.6 154,2.8 106,6.2 C66,9 34,3.2 0,4.8 Z"
            fill={`url(#${subGrad})`}
          />
          {/* Crisp frozen upper shelf fused flush to the glass capsule bottom rim */}
          <path
            d="M0,0 L640,0 L640,2.4 C606,4.8 574,1.6 540,3.8 C490,6.8 444,1.4 396,4 C344,6.6 296,1.4 248,4 C200,6.8 152,1.6 104,4.2 C64,6.4 32,1.8 0,3.2 Z"
            fill={`url(#${snowGrad})`}
          />
          {/* Glossy liquid specular highlight along the wet melt lip */}
          <path
            d="M14,2.8 C46,1.2 76,5.2 110,4.2 M162,2.8 C204,1.2 246,5.2 292,3.4 M344,4 C394,1.4 442,5.4 490,3.6 M540,3.4 C576,1.4 606,4.2 632,2.6"
            fill="none"
            stroke="rgba(255, 255, 255, 0.84)"
            strokeWidth="0.85"
            strokeLinecap="round"
          />
          {/* Micro air-bubble glints trapped inside translucent ice rim */}
          <g fill="#ffffff" opacity="0.72">
            <circle cx="44" cy="2.6" r="0.65" />
            <circle cx="176" cy="2.4" r="0.6" />
            <circle cx="322" cy="2.8" r="0.7" />
            <circle cx="472" cy="2.5" r="0.65" />
            <circle cx="596" cy="2.3" r="0.6" />
          </g>
          {icicles && (
            <g>
              {/* Left cluster */}
              <MeltIcicle x={54} top={3.6} w={4.4} len={13} fillId={iceGrad} />
              <MeltIcicle x={62} top={4.0} w={2.7} len={7.8} fillId={iceGrad} />
              <MeltIcicle x={148} top={3.2} w={3.6} len={10.8} fillId={iceGrad} />
              {/* Center-left */}
              <MeltIcicle x={238} top={3.8} w={4.6} len={14.5} fillId={iceGrad} />
              <MeltIcicle x={246} top={4.2} w={2.5} len={7.2} fillId={iceGrad} bead={false} />
              {/* Center-right */}
              <MeltIcicle x={392} top={3.4} w={3.6} len={11} fillId={iceGrad} />
              <MeltIcicle x={412} top={3.8} w={5} len={16} fillId={iceGrad} />
              <MeltIcicle x={421} top={4.2} w={2.7} len={8.2} fillId={iceGrad} />
              {/* Right cluster */}
              <MeltIcicle x={522} top={3.2} w={3.4} len={9.8} fillId={iceGrad} />
              <MeltIcicle x={582} top={3.6} w={4.4} len={13.5} fillId={iceGrad} />
              <MeltIcicle x={590} top={4.0} w={2.4} len={6.8} fillId={iceGrad} bead={false} />
            </g>
          )}
        </svg>
        {showDrips && icicles && (
          <MeltDroplets
            points={[
              { left: '8.4%', top: '13px', variant: 1 },
              { left: '37.2%', top: '15px', variant: 2 },
              { left: '64.4%', top: '16px', variant: 3 },
              { left: '91%', top: '14px', variant: 4 },
            ]}
          />
        )}
        {sparkles && (
          <FrostSparkles
            points={[
              { left: '12%', top: '-2px', size: 8, delay: '0s' },
              { left: '53%', top: '-1px', size: 9, delay: '2.4s' },
              { left: '88%', top: '-2px', size: 7, delay: '4.2s' },
            ]}
          />
        )}
      </span>
    );
  }

  if (variant === 'dock') {
    const showDrips = drips ?? true;
    return (
      <span
        aria-hidden="true"
        className={`gc-snow-cap gc-snow-cap--dock pointer-events-none select-none ${className}`}
      >
        <svg viewBox="0 0 400 30" preserveAspectRatio="none" className="gc-snow-cap__svg">
          <IceDefs snowGrad={snowGrad} subGrad={subGrad} bellyGrad={bellyGrad} iceGrad={iceGrad} />
          {/* Ambient cool refraction shadow seating the frozen shelf firmly onto the glass slab */}
          <path
            d="M8,12.2 C30,2.8 66,1.2 102,6.6 C138,11.6 172,1.6 210,3.8 C252,6.2 292,0.8 334,4.2 C364,6.4 384,8.6 392,12 L392,17.4 C360,13.2 322,16.8 282,12.6 C240,8.2 198,16.8 156,12.4 C114,8.4 74,16.4 36,13.4 L8,16.4 Z"
            fill={`url(#${bellyGrad})`}
          />
          {/* Thick translucent wet glacial meltwater skirt spilling down the front lip */}
          <path
            d="M6,11.2 C32,1.8 68,0.8 106,5.8 C140,10.6 174,1.2 212,3.4 C254,5.4 292,0.8 334,3.8 C364,5.8 384,8.2 394,11.6 C362,10.4 324,14.8 284,10.8 C242,6.8 198,15 156,10.8 C114,6.8 74,14.8 34,11.8 Z"
            fill={`url(#${subGrad})`}
          />
          {/* Sculpted frozen glacier crust with subtle irregular crystalline ridges */}
          <path
            d="M10,9.8 C34,1.4 68,0.8 102,4.8 C136,8.8 170,1 208,2.4 C250,4 290,0.6 332,3 C360,4.6 380,6.8 390,9.8 C358,8 322,11.4 282,8.2 C240,5 196,11.6 154,8.4 C112,5.2 72,11.6 34,9.2 Z"
            fill={`url(#${snowGrad})`}
          />
          {/* Internal crystalline frost fracture lines inside the frozen slab */}
          <g fill="none" stroke="rgba(255, 255, 255, 0.56)" strokeWidth="0.55" strokeLinecap="round">
            <path d="M46,6.8 L54,4.2 L62,5.6" />
            <path d="M126,7.2 L134,5.1 L142,6.4" />
            <path d="M214,6.2 L222,3.8 L231,5.4 L238,4.6" />
            <path d="M312,6.4 L320,3.9 L329,5.5" />
          </g>
          {/* Crisp sunlit specular edge highlights along top ridges */}
          <path
            d="M22,6.8 C48,1.6 74,1.4 98,4.6 M156,3.4 C184,1.2 214,1.8 244,4.2 M294,3 C322,1 348,2.2 368,5.4"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.3"
            strokeLinecap="round"
            opacity="0.98"
          />
          {/* Glossy wet meltwater meniscus glint hugging the lower edge of the shelf */}
          <path
            d="M36,10.8 C60,9.4 86,11.8 114,9.2 M162,10.4 C194,12.8 226,9.2 258,10.6 M302,10.2 C332,12.2 358,9.2 380,10.4"
            fill="none"
            stroke="rgba(226, 248, 255, 0.86)"
            strokeWidth="0.82"
            strokeLinecap="round"
          />
          {/* Micro trapped air bubbles frozen inside translucent ice */}
          <g fill="#ffffff" opacity="0.88">
            <circle cx="48" cy="5.2" r="0.9" />
            <circle cx="60" cy="6.6" r="0.55" />
            <circle cx="90" cy="6.0" r="0.48" />
            <circle cx="130" cy="6.8" r="0.65" />
            <circle cx="194" cy="4.4" r="0.85" />
            <circle cx="240" cy="6.0" r="0.52" />
            <circle cx="270" cy="5.6" r="0.78" />
            <circle cx="328" cy="4.6" r="0.82" />
            <circle cx="360" cy="6.6" r="0.58" />
          </g>
          {/* Realistic varied melting icicles hanging along the wet upper lip */}
          {icicles && (
            <g>
              <MeltIcicle x={44} top={10.2} w={4.2} len={11.2} fillId={iceGrad} />
              <MeltIcicle x={53} top={10.8} w={2.4} len={6.4} fillId={iceGrad} bead={false} />
              <MeltIcicle x={118} top={9.6} w={3.4} len={8.4} fillId={iceGrad} />
              <MeltIcicle x={178} top={9.8} w={3.9} len={9.8} fillId={iceGrad} />
              <MeltIcicle x={236} top={9.6} w={4.5} len={12.4} fillId={iceGrad} />
              <MeltIcicle x={245} top={10.0} w={2.5} len={6.8} fillId={iceGrad} bead={false} />
              <MeltIcicle x={294} top={9.4} w={2.8} len={7.2} fillId={iceGrad} />
              <MeltIcicle x={338} top={9.8} w={4.0} len={10.8} fillId={iceGrad} />
            </g>
          )}
        </svg>
        {showDrips && icicles && (
          <MeltDroplets
            size="sm"
            points={[
              { left: '11%', top: '18px', variant: 1 },
              { left: '59%', top: '19px', variant: 3 },
              { left: '84.5%', top: '18px', variant: 2 },
            ]}
          />
        )}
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
        <svg viewBox="0 0 900 38" preserveAspectRatio="none" className="gc-snow-cap__svg">
          <IceDefs snowGrad={snowGrad} subGrad={subGrad} bellyGrad={bellyGrad} iceGrad={iceGrad} />
          <path
            d="M0,12.5 C48,8 92,16 144,11.5 C198,7 254,17 312,11.5 C372,6 426,15 486,10.5 C548,6 608,16 668,10.5 C724,6 782,14 842,9.5 C868,7.5 886,9.5 900,11.5 L900,16.5 C848,14 786,17.5 726,13 C666,18 606,10.5 546,15 C486,19.5 426,10.5 368,15 C308,19.5 250,11.5 192,16 C132,20.5 64,12.5 0,17 Z"
            fill={`url(#${bellyGrad})`}
          />
          <path
            d="M0,10.5 C32,2 72,0.5 112,5.5 C154,10.8 196,1.2 244,2.6 C294,4 332,11.4 384,5 C438,-1 490,2.4 538,6.8 C584,11 632,1.2 686,2.8 C742,4.4 786,10.2 832,4.8 C858,1.8 882,3.4 900,9.5 L900,12.4 C846,9 784,14.4 726,9.8 C664,5 604,14 544,9.8 C484,5.6 426,14 366,9.4 C306,5 248,14 188,9.8 C128,5.6 64,13.4 0,11.8 Z"
            fill={`url(#${snowGrad})`}
          />
          <path
            d="M22,7 C58,1.6 92,1.6 118,5.2 M176,4.8 C210,1.8 246,2.4 276,6 M398,4.4 C444,0.6 492,2.2 528,6.2 M618,4.6 C658,1.4 696,2 732,5.2 M808,6.4 C838,3 864,3 884,6.4"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.96"
          />
          <g fill="#ffffff" opacity="0.85">
            <circle cx="84" cy="4.2" r="1" />
            <circle cx="222" cy="5.4" r="0.85" />
            <circle cx="446" cy="3.6" r="1.1" />
            <circle cx="672" cy="5" r="0.9" />
            <circle cx="834" cy="5.6" r="0.9" />
          </g>
          {icicles && (
            <g>
              <MeltIcicle x={70} top={10.8} w={5.2} len={19} fillId={iceGrad} />
              <MeltIcicle x={80} top={11.2} w={3.2} len={11} fillId={iceGrad} />
              <MeltIcicle x={294} top={10.4} w={4.6} len={15} fillId={iceGrad} />
              <MeltIcicle x={520} top={10.4} w={5.6} len={22} fillId={iceGrad} />
              <MeltIcicle x={530} top={10.8} w={3.2} len={12} fillId={iceGrad} />
              <MeltIcicle x={746} top={10.4} w={4.8} len={16.5} fillId={iceGrad} />
              <MeltIcicle x={850} top={10.4} w={4.2} len={13} fillId={iceGrad} />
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
        <svg viewBox="0 0 520 34" preserveAspectRatio="none" className="gc-snow-cap__svg">
          <IceDefs snowGrad={snowGrad} subGrad={subGrad} bellyGrad={bellyGrad} iceGrad={iceGrad} />
          {/* Wet contact shadow grounding ice shelf onto frosted glass edge */}
          <path
            d="M2,11 C42,6 88,13.5 140,9.5 C196,5.2 254,14.8 314,9.6 C374,4.8 434,13 488,8.5 C504,7.2 512,9 518,11.8 L518,16.5 C484,12.5 436,16.5 376,12.4 C316,17.2 256,8.8 198,13.8 C142,17.2 92,9.8 46,15.2 L2,15.5 Z"
            fill={`url(#${bellyGrad})`}
          />
          {/* Translucent wet meltwater skirt dripping slightly down onto the glass */}
          <path
            d="M0,10.2 C24,3.2 58,2 92,6.2 C126,10.4 162,2.6 206,4 C250,5.4 284,11.6 330,5.8 C374,0.6 420,3.4 458,7 C484,9.4 502,4.4 520,10.4 L520,14.4 C478,10.6 430,15.6 380,11.4 C328,7.2 274,15.6 222,11.2 C168,7.2 114,14.8 62,10.8 C36,9 16,11.4 0,13.6 Z"
            fill={`url(#${subGrad})`}
          />
          {/* Thick sculpted frosted glacier crust */}
          <path
            d="M0,10 C22,1.8 56,0.6 88,5.5 C122,10.2 158,1.6 204,3.2 C248,4.8 282,10.8 328,4.8 C372,-0.8 418,2.2 456,5.8 C482,8.4 502,2.8 520,10 L520,12 C478,9 430,13.5 380,9.6 C328,5.6 274,13.5 222,9.4 C168,5.2 114,12.8 62,9 C36,7.2 16,9.8 0,11.8 Z"
            fill={`url(#${snowGrad})`}
          />
          {/* Dual glossy wet refraction streaks */}
          <path
            d="M16,7.2 C44,2 70,1.8 92,5.6 M150,4.6 C180,2.1 208,2.5 232,5.8 M334,4.2 C368,1 406,2 434,5.4 M466,6.8 C486,4.2 500,5 510,7.4"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.55"
            strokeLinecap="round"
            opacity="0.96"
          />
          <path
            d="M28,9.4 C62,6.4 96,10.2 136,7.2 M214,8.6 C262,5.8 304,10.8 352,6.8 M404,8.2 C442,5.6 472,9.2 504,7.8"
            fill="none"
            stroke="rgba(224, 246, 255, 0.72)"
            strokeWidth="0.9"
            strokeLinecap="round"
          />
          {/* Micro trapped air bubbles inside ice crust */}
          <g fill="#ffffff" opacity="0.82">
            <circle cx="42" cy="5.4" r="0.9" />
            <circle cx="116" cy="7.2" r="0.7" />
            <circle cx="198" cy="5.8" r="1.05" />
            <circle cx="294" cy="7.4" r="0.75" />
            <circle cx="386" cy="4.8" r="1" />
            <circle cx="468" cy="6.6" r="0.8" />
          </g>
          {icicles && (
            <g>
              <MeltIcicle x={54} top={10.2} w={4.4} len={13.5} fillId={iceGrad} />
              <MeltIcicle x={62} top={10.8} w={2.5} len={7.8} fillId={iceGrad} bead={false} />
              <MeltIcicle x={148} top={10.4} w={3.6} len={11.5} fillId={iceGrad} />
              <MeltIcicle x={252} top={10.8} w={4.2} len={14} fillId={iceGrad} />
              <MeltIcicle x={354} top={10.2} w={5.2} len={18.5} fillId={iceGrad} />
              <MeltIcicle x={364} top={10.8} w={2.9} len={9.5} fillId={iceGrad} />
              <MeltIcicle x={464} top={10.4} w={4.2} len={12.8} fillId={iceGrad} />
            </g>
          )}
        </svg>
        <MeltDroplets
          size="sm"
          points={[
            { left: '10.4%', top: '19px', variant: 1 },
            { left: '68.1%', top: '24px', variant: 3 },
          ]}
        />
        {sparkles && (
          <FrostSparkles
            points={[
              { left: '14%', top: '-1px', size: 9, delay: '1.1s' },
              { left: '48%', top: '0px', size: 8, delay: '3.4s' },
              { left: '72%', top: '-2px', size: 10, delay: '4.8s' },
            ]}
          />
        )}
      </span>
    );
  }

  if (variant === 'strip') {
    const showDrips = drips ?? false;
    return (
      <span
        aria-hidden="true"
        className={`gc-snow-cap gc-snow-cap--strip pointer-events-none select-none ${className}`}
      >
        <svg viewBox="0 0 600 20" preserveAspectRatio="none" className="gc-snow-cap__svg">
          <IceDefs snowGrad={snowGrad} subGrad={subGrad} bellyGrad={bellyGrad} iceGrad={iceGrad} />
          {/* Wet translucent glacial drip overhang */}
          <path
            d="M0,0 L600,0 L600,4.2 C560,9.5 524,2.8 476,6.8 C426,10.8 380,3 332,7.2 C282,11.4 234,3.4 186,6.8 C136,10.4 88,2.6 42,6 C18,7.8 8,4.6 0,5.2 Z"
            fill={`url(#${subGrad})`}
          />
          {/* Crisp frozen upper rim */}
          <path
            d="M0,0 L600,0 L600,2.8 C558,6.2 518,1.8 472,4.6 C424,7.4 378,2 330,4.8 C280,7.6 232,2.2 184,4.6 C134,7 86,1.8 40,4.2 C18,5.4 8,3.2 0,3.6 Z"
            fill={`url(#${snowGrad})`}
            opacity="0.92"
          />
          {/* Glossy liquid specular highlight along the melt lip */}
          <path
            d="M16,3.4 C54,1.8 92,5.6 134,4.8 M208,3.6 C248,2 288,6.2 332,4.4 M412,3.4 C456,1.8 498,5.6 544,4.2"
            fill="none"
            stroke="rgba(255, 255, 255, 0.78)"
            strokeWidth="0.7"
            strokeLinecap="round"
          />
          {icicles && (
            <g>
              <MeltIcicle x={62} top={3.8} w={3.4} len={10.5} fillId={iceGrad} />
              <MeltIcicle x={70} top={4.2} w={2.1} len={5.8} fillId={iceGrad} bead={false} />
              <MeltIcicle x={188} top={4.4} w={3.8} len={12} fillId={iceGrad} />
              <MeltIcicle x={338} top={4.2} w={3.2} len={9.5} fillId={iceGrad} />
              <MeltIcicle x={478} top={4.4} w={4.0} len={13} fillId={iceGrad} />
              <MeltIcicle x={556} top={4.0} w={3.0} len={8.5} fillId={iceGrad} />
            </g>
          )}
        </svg>
        {showDrips && icicles && (
          <MeltDroplets
            size="sm"
            points={[
              { left: '10.3%', top: '12px', variant: 1 },
              { left: '79.6%', top: '14px', variant: 3 },
            ]}
          />
        )}
      </span>
    );
  }

  // Default: 'card' — realistic sculpted melting-ice drift with wet melt skirt & glass icicles
  return (
    <span
      aria-hidden="true"
      className={`gc-snow-cap gc-snow-cap--card pointer-events-none select-none ${className}`}
    >
      <svg viewBox="0 0 320 26" preserveAspectRatio="none" className="gc-snow-cap__svg">
        <IceDefs snowGrad={snowGrad} subGrad={subGrad} bellyGrad={bellyGrad} iceGrad={iceGrad} />
        {/* Soft ambient shadow on top glass bezel */}
        <path
          d="M2,9.2 C28,5 58,11.8 92,8 C128,4 166,11.8 206,8 C244,4 280,10.8 318,9 L318,13.5 C280,14.5 244,8.6 206,12.2 C166,15.8 128,8.6 92,12.2 C58,15.8 28,9.6 2,13.2 Z"
          fill={`url(#${bellyGrad})`}
        />
        {/* Translucent wet meltwater lip */}
        <path
          d="M0,8.8 C20,2.8 48,1.8 76,5.8 C102,9.6 134,2.8 170,4 C204,5.2 230,9.8 264,5.6 C288,2.6 306,4 320,8.8 L320,11.8 C284,8.8 244,13.2 204,9.6 C164,6.2 122,12.8 82,9.2 C50,6.6 24,10.4 0,11.8 Z"
          fill={`url(#${subGrad})`}
        />
        {/* Frosted sculpted ice crest */}
        <path
          d="M0,8.4 C18,1.6 46,0.6 74,4.8 C100,8.6 132,1.5 168,2.7 C202,3.9 228,8.8 262,4.3 C286,1.3 306,2.7 320,8 L320,9.9 C284,7.4 244,11.4 204,8 C164,4.6 122,11 82,7.6 C50,5 24,8.8 0,10 Z"
          fill={`url(#${snowGrad})`}
        />
        {/* Glossy liquid specular highlight */}
        <path
          d="M16,5.6 C36,1.6 56,1.6 72,4.6 M124,3.8 C146,1.8 168,2.2 186,4.6 M258,4.2 C276,1.8 294,2 308,5"
          fill="none"
          stroke="#ffffff"
          strokeWidth="1.35"
          strokeLinecap="round"
          opacity="0.96"
        />
        <g fill="#ffffff" opacity="0.84">
          <circle cx="52" cy="4.4" r="0.75" />
          <circle cx="154" cy="4.2" r="0.8" />
          <circle cx="272" cy="4.6" r="0.85" />
        </g>
        {icicles && (
          <g>
            <MeltIcicle x={58} top={8.6} w={3.4} len={9.2} fillId={iceGrad} />
            <MeltIcicle x={162} top={8.8} w={2.8} len={7.6} fillId={iceGrad} bead={false} />
            <MeltIcicle x={264} top={9} w={4.2} len={13} fillId={iceGrad} />
            <MeltIcicle x={272} top={9.4} w={2.4} len={6.8} fillId={iceGrad} bead={false} />
          </g>
        )}
      </svg>
      {drips && icicles && (
        <MeltDroplets
          size="sm"
          points={[{ left: '82.5%', top: '18px', variant: 2 }]}
        />
      )}
    </span>
  );
});

/**
 * Detailed dendritic window-frost filigree tucked into a corner.
 * Multi-level crystalline branches mimic real hoarfrost without heavy filters.
 */
export const CornerFrost = memo(function CornerFrost({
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
      style={{ transform: flip, opacity: tone === 'light' ? 0.56 : 'var(--gc-frost-corner-op, 0.5)' }}
    >
      <g stroke={stroke} strokeLinecap="round" strokeLinejoin="round">
        <path d="M2,2 L44,44" strokeWidth="1.2" />
        <path d="M12,12 L25,7 M12,12 L7,25" strokeWidth="1" />
        <path d="M22,22 L38,16 M22,22 L16,38" strokeWidth="1" />
        <path d="M33,33 L46,29 M33,33 L29,46" strokeWidth="0.9" opacity="0.88" />
        <path d="M18,9.5 L21,4 M9.5,18 L4,21" strokeWidth="0.7" opacity="0.75" />
        <path d="M30,19 L34,13 M19,30 L13,34" strokeWidth="0.7" opacity="0.75" />
        <path d="M38,16 L43,19 M16,38 L19,43" strokeWidth="0.65" opacity="0.65" />
        <path d="M2,2 L62,2" strokeWidth="1.1" opacity="0.85" />
        <path d="M18,2 L26,10 M24,8 L31,6" strokeWidth="0.85" opacity="0.78" />
        <path d="M36,2 L43,9 M50,2 L55,7" strokeWidth="0.8" opacity="0.62" />
        <path d="M2,2 L2,62" strokeWidth="1.1" opacity="0.85" />
        <path d="M2,18 L10,26 M8,24 L6,31" strokeWidth="0.85" opacity="0.78" />
        <path d="M2,36 L9,43 M2,50 L7,55" strokeWidth="0.8" opacity="0.62" />
        <path d="M44,39.5 L48,41.8 L48,46.2 L44,48.5 L40,46.2 L40,41.8 Z" strokeWidth="0.85" opacity="0.75" />
      </g>
      <circle cx="12" cy="12" r="1.4" fill={fillDot} opacity="0.9" />
      <circle cx="22" cy="22" r="1.2" fill={fillDot} opacity="0.8" />
      <circle cx="44" cy="44" r="1.3" fill={fillDot} opacity="0.85" />
      <circle cx="38" cy="16" r="0.9" fill={fillDot} opacity="0.7" />
      <circle cx="16" cy="38" r="0.9" fill={fillDot} opacity="0.7" />
    </svg>
  );
});

/** Authentic 6-point dendritic crystal snowflake SVG. */
export const SnowflakeCrystal = memo(function SnowflakeCrystal({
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
        <polygon points="0,-4 3.5,-2 3.5,2 0,4 -3.5,2 -3.5,-2" strokeWidth="1.05" opacity="0.9" />
        {arms.map((deg) => (
          <g key={deg} transform={`rotate(${deg})`}>
            <line x1="0" y1="-4" x2="0" y2="-17.5" strokeWidth="1.25" />
            <path d="M-3.2,-9.8 L0,-7.2 L3.2,-9.8" strokeWidth="0.95" opacity="0.9" />
            <path d="M-4.6,-14.6 L0,-11.4 L4.6,-14.6" strokeWidth="0.9" opacity="0.85" />
            <circle cx="0" cy="-17.8" r="0.9" fill={color} stroke="none" opacity="0.92" />
          </g>
        ))}
      </g>
    </svg>
  );
});

/** Tiny 4-point diamond glints positioned along an ice ridge. */
export const FrostSparkles = memo(function FrostSparkles({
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
});

type CrystalSpec = {
  left: string;
  size: number;
  dur: string;
  delay: string;
  op: number;
  color?: string;
};

const WATCH_CRYSTALS: CrystalSpec[] = [
  { left: '6%',  size: 14, dur: '28s', delay: '-3s',  op: 0.36 },
  { left: '29%', size: 12, dur: '34s', delay: '-15s', op: 0.28 },
  { left: '56%', size: 15, dur: '31s', delay: '-21s', op: 0.32 },
  { left: '81%', size: 12, dur: '36s', delay: '-8s',  op: 0.26 },
  { left: '94%', size: 14, dur: '30s', delay: '-26s', op: 0.34 },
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
export const SnowFlurries = memo(function SnowFlurries({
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
});
