'use client';

import { useId } from 'react';

/**
 * Detailed GPU-composited Santa sleigh & galloping reindeer gliding calmly
 * across the top snow ridge of the mobile navigation dock.
 * Pure SVG gradients + transform/opacity animations — zero blur filters, zero JS timers,
 * low-end mobile GPU friendly.
 */
export function SantaDockRider() {
  const uid = useId().replace(/:/g, '');
  const sleighGrad = `gc-sl-${uid}`;
  const goldGrad = `gc-gd-${uid}`;
  const deerGrad = `gc-dr-${uid}`;
  const deerLight = `gc-dl-${uid}`;
  const sackGrad = `gc-sk-${uid}`;
  const lampGrad = `gc-lp-${uid}`;
  const wakeGrad = `gc-wk-${uid}`;
  const furGrad = `gc-fr-${uid}`;
  const rudolphGrad = `gc-rd-${uid}`;

  return (
    <div aria-hidden="true" className="gc-santa-dock-track pointer-events-none select-none">
      <div className="gc-santa-dock-runner">
        <div className="gc-santa-dock-bob">
          <svg
            viewBox="0 0 212 62"
            width="152"
            height="44"
            fill="none"
            className="gc-santa-dock-svg"
          >
            <defs>
              <linearGradient id={sleighGrad} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ff3b47" />
                <stop offset="48%" stopColor="#c9182b" />
                <stop offset="100%" stopColor="#6f0a17" />
              </linearGradient>
              <linearGradient id={goldGrad} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#fff2b8" />
                <stop offset="45%" stopColor="#f4c44e" />
                <stop offset="100%" stopColor="#a87018" />
              </linearGradient>
              <linearGradient id={deerGrad} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#b97b4c" />
                <stop offset="55%" stopColor="#8a5229" />
                <stop offset="100%" stopColor="#563016" />
              </linearGradient>
              <linearGradient id={deerLight} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#a1683e" />
                <stop offset="100%" stopColor="#4f2c14" />
              </linearGradient>
              <linearGradient id={sackGrad} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#2fa86f" />
                <stop offset="60%" stopColor="#1b744b" />
                <stop offset="100%" stopColor="#0f472d" />
              </linearGradient>
              <radialGradient id={lampGrad} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#fff8d6" stopOpacity="0.95" />
                <stop offset="45%" stopColor="#ffd166" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#ffd166" stopOpacity="0" />
              </radialGradient>
              <linearGradient id={wakeGrad} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#d8f1ff" stopOpacity="0" />
                <stop offset="62%" stopColor="#d8f1ff" stopOpacity="0.38" />
                <stop offset="100%" stopColor="#ffe599" stopOpacity="0.88" />
              </linearGradient>
              <linearGradient id={furGrad} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ffffff" />
                <stop offset="100%" stopColor="#d7e8f7" />
              </linearGradient>
              <radialGradient id={rudolphGrad} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ff4252" stopOpacity="0.95" />
                <stop offset="50%" stopColor="#ff4252" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#ff4252" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Trailing Stardust & Ice-Spray Wake */}
            <path d="M2,52 C18,52 34,51 54,48.5" stroke={`url(#${wakeGrad})`} strokeWidth="2.4" strokeLinecap="round" />
            <path d="M12,47 C26,46 39,44 53,40" stroke={`url(#${wakeGrad})`} strokeWidth="1.2" strokeLinecap="round" strokeDasharray="2 4" />
            <g className="gc-santa-sparkle">
              <path d="M18 42 L19 44.5 L21.5 45.5 L19 46.5 L18 49 L17 46.5 L14.5 45.5 L17 44.5 Z" fill="#fff6d0" opacity="0.9" />
              <path d="M31 49 L31.7 50.8 L33.5 51.5 L31.7 52.2 L31 54 L30.3 52.2 L28.5 51.5 L30.3 50.8 Z" fill="#dff4ff" opacity="0.9" />
              <circle cx="9" cy="48" r="1.1" fill="#ffffff" opacity="0.65" />
              <circle cx="26" cy="39" r="0.9" fill="#ffe799" opacity="0.75" />
              <circle cx="42" cy="54" r="0.95" fill="#e0f4ff" opacity="0.8" />
            </g>

            {/* Soft Snow Contact Glint */}
            <ellipse cx="78" cy="56" rx="34" ry="2.2" fill="#e3f4ff" opacity="0.45" />
            <ellipse cx="152" cy="56" rx="28" ry="1.8" fill="#e3f4ff" opacity="0.28" />

            {/* Reindeer Back Pair */}
            <g className="gc-deer-stride-b">
              <path d="M138 41 L133 49 L129 53" stroke="#4c2a13" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M153 40 L160 46 L165 44" stroke="#4c2a13" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
              <ellipse cx="146" cy="37" rx="11.5" ry="5.6" transform="rotate(-6 146 37)" fill={`url(#${deerLight})`} />
              <path d="M154 35 L159 24 L164 23" stroke={`url(#${deerLight})`} strokeWidth="5.4" strokeLinecap="round" strokeLinejoin="round" />
              <ellipse cx="163" cy="23.5" rx="4.2" ry="2.5" transform="rotate(8 163 23.5)" fill="#8c5630" />
              <path d="M161 21 L159 12 M160 16 L155 13 M160 15 L163 11" stroke="#5b3b23" strokeWidth="1.25" strokeLinecap="round" />
              <path d="M151 31 L155 39" stroke="#d49e38" strokeWidth="1.4" strokeLinecap="round" />
              <circle cx="153.5" cy="35" r="1.4" fill="#ffe18c" />
            </g>

            {/* Golden Braided Reins */}
            <path d="M84 31 C104 37 121 36 141 33 C152 31.5 164 29 175 26" stroke={`url(#${goldGrad})`} strokeWidth="1.35" strokeLinecap="round" />
            <path d="M86 35 C106 41 124 39 144 35 C156 32.5 168 29 180 25" stroke="#ffe9a6" strokeWidth="0.95" strokeLinecap="round" opacity="0.82" />

            {/* Lead Reindeer: Rudolph */}
            <g className="gc-deer-stride-a">
              <path d="M160 35 L155 32.5" stroke="#fff4e4" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M164 41 L158 49 L154 54" stroke="#613619" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M153.5 54.5 L151.5 54.5" stroke="#241309" strokeWidth="2.6" strokeLinecap="round" />
              <path d="M166 42 L162 51 L159 55" stroke="#4a2710" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M180 39 L188 45 L195 43" stroke="#613619" strokeWidth="2.9" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M195.2 43 L197 44" stroke="#241309" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M179 41 L185 49 L190 52" stroke="#7d4822" strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M160 37 C160 31.5 169 29.5 178 30.8 C184 31.6 187 35 184 39.5 C180 43.2 169 44.2 163 41.2 C160.8 40 160 38.6 160 37 Z" fill={`url(#${deerGrad})`} />
              <path d="M166 41.2 C173 42.6 179 41.5 182.5 38" stroke="#f0d7b8" strokeWidth="2" strokeLinecap="round" opacity="0.72" />
              <path d="M179 34 L184 22 L191 20.5" stroke={`url(#${deerGrad})`} strokeWidth="6.4" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M183.5 31 L187.5 23.5" stroke="#f2dec4" strokeWidth="2.2" strokeLinecap="round" opacity="0.78" />
              <path d="M185.5 20.5 C188 18 193.5 18.2 197.5 20.2 C199.5 21.2 199.2 23.5 196.8 24.4 C193 25.6 188 25.5 185.5 23.5 Z" fill="#9e6437" />
              <path d="M186.5 19.2 L183 15.6 L186.2 17.5 Z" fill="#824c25" />
              <circle cx="191.2" cy="20.8" r="0.95" fill="#1b0e06" />
              <circle cx="191.5" cy="20.5" r="0.32" fill="#ffffff" />
              <g stroke="#5a3820" strokeLinecap="round" strokeLinejoin="round">
                <path d="M187.5 18.2 C186 13.5 183 10.5 178.5 8.5" strokeWidth="1.5" />
                <path d="M184.5 13 L184 8" strokeWidth="1.15" />
                <path d="M182 10.8 L178.2 11.6" strokeWidth="1.1" />
                <path d="M189.2 18 C189.8 13.2 191.2 9.8 194.2 7" strokeWidth="1.35" />
                <path d="M190.8 12.2 L187.8 9.2" strokeWidth="1" />
                <path d="M191.8 10.5 L195 10.2" strokeWidth="1" />
              </g>
              <circle cx="199" cy="21.6" r="5.6" fill={`url(#${rudolphGrad})`} opacity="0.85" />
              <circle cx="199" cy="21.6" r="2.2" fill="#ff2c3f" />
              <circle cx="199.6" cy="21" r="0.65" fill="#ffd9dc" />
              <path d="M179.5 28.5 L186.5 34.5" stroke="#c9182b" strokeWidth="2.6" strokeLinecap="round" />
              <circle cx="180.5" cy="31.5" r="1.65" fill="#ffd86b" />
              <circle cx="183.4" cy="34.2" r="1.8" fill="#ffe99b" />
              <circle cx="185.8" cy="36.2" r="1.45" fill="#ffd86b" />
              <path d="M170.5 30.8 L171.5 41.2" stroke="#c9182b" strokeWidth="2.1" strokeLinecap="round" />
              <path d="M171.2 31.2 L172 40.6" stroke="#ffd86b" strokeWidth="0.7" strokeDasharray="1.8 2" />
            </g>

            {/* Overflowing Gift Sack with miniature willow cricket bat */}
            <g>
              <g transform="translate(55, 11) rotate(-26)">
                <rect x="0" y="7" width="5.2" height="14" rx="1.2" fill="#e8c38d" stroke="#8a6232" strokeWidth="0.7" />
                <rect x="1.8" y="0" width="1.6" height="8" rx="0.6" fill="#222b3a" />
                <line x1="1.8" y1="2.2" x2="3.4" y2="2.2" stroke="#f3c53a" strokeWidth="0.7" />
              </g>
              <path d="M68 23 L70 12 C70.5 9.2 74.5 9.4 74.6 12.2" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" fill="none" />
              <path d="M68.5 21 L70.2 12 C70.6 9.5 74.3 9.7 74.4 12" stroke="#e32234" strokeWidth="1.2" strokeDasharray="2.2 2.4" strokeLinecap="round" fill="none" />
              <g transform="translate(56, 18) rotate(-14)">
                <rect x="0" y="0" width="10" height="9" rx="1.2" fill="#3b82f6" />
                <rect x="4.1" y="0" width="1.8" height="9" fill="#ffe485" />
                <rect x="0" y="3.6" width="10" height="1.8" fill="#ffe485" />
              </g>
              <g transform="translate(62, 16) rotate(12)">
                <rect x="0" y="0" width="9" height="9" rx="1.2" fill="#ffcf48" />
                <rect x="3.6" y="0" width="1.8" height="9" fill="#c9182b" />
                <rect x="0" y="3.6" width="9" height="1.8" fill="#c9182b" />
              </g>
              <path d="M52 29 C50 22 57 19 65 21 C72 22.8 76 28 74 35 L54 36 C51.5 34.5 52.5 31 52 29 Z" fill={`url(#${sackGrad})`} />
              <path d="M56 23 C60 25 65 24 68 22" stroke="#ffd86b" strokeWidth="1.3" strokeLinecap="round" />
            </g>

            {/* Santa Claus */}
            <g>
              <path d="M68 38 C68 29 73 23 80 23.5 C86 24 90 29 89 38 Z" fill={`url(#${sleighGrad})`} />
              <path d="M69 32.5 L88.5 32.5" stroke="#181214" strokeWidth="2.8" />
              <rect x="78.5" y="30.6" width="4.5" height="3.8" rx="0.8" fill="#ffd966" stroke="#9d6d14" strokeWidth="0.6" />
              <path d="M80 24.5 L80 37" stroke={`url(#${furGrad})`} strokeWidth="2.3" strokeLinecap="round" />
              <path d="M82 26.5 L92 31" stroke="#d91d2e" strokeWidth="4.6" strokeLinecap="round" />
              <circle cx="91.5" cy="31" r="2.2" fill="#ffffff" />
              <circle cx="93.5" cy="31.3" r="2.3" fill="#231618" />
              <circle cx="80.5" cy="18.2" r="5.3" fill="#f7cbb0" />
              <circle cx="83.4" cy="19.1" r="1.4" fill="#f08080" opacity="0.65" />
              <circle cx="82.6" cy="17.5" r="1.45" fill="none" stroke="#ffd966" strokeWidth="0.7" />
              <circle cx="82.7" cy="17.5" r="0.55" fill="#1e1918" />
              <path d="M75.5 19.2 C75.2 24.5 78.6 28.4 82.8 27.6 C85.8 27 87.6 23.8 86.2 20.6 C84.2 19.8 82.2 20 80.5 21 C78.8 19.8 76.8 19 75.5 19.2 Z" fill={`url(#${furGrad})`} />
              <path d="M75 15.6 C76 9.5 82 8.2 84.8 13.5 C81.5 11.2 76.5 10.6 69.5 11.8 C71.5 13 73.2 14.4 75 15.6 Z" fill="#d91d2e" />
              <rect x="74" y="13.8" width="12.2" height="3.2" rx="1.6" fill={`url(#${furGrad})`} />
              <circle cx="68.5" cy="12" r="2.6" fill="#ffffff" />
            </g>

            {/* Ornate Crimson & Gold Sleigh */}
            <g>
              <circle cx="107" cy="30.5" r="11" fill={`url(#${lampGrad})`} />
              <polygon points="108,28 132,20 132,37 108,33" fill={`url(#${lampGrad})`} opacity="0.42" />
              <rect x="104.5" y="27.5" width="4.4" height="5.4" rx="1" fill="#fff3b5" stroke="#a67217" strokeWidth="1" />
              <path d="M104 27.5 L106.7 25 L109.4 27.5" stroke="#a67217" strokeWidth="1.2" strokeLinejoin="round" />
              <path d="M42 46 C44 52.5 51 54.5 58 54.5 L99 54.5 C109 54.5 114.5 48.5 114.5 41 C114.5 36.5 110.8 34.5 108 36.5" stroke={`url(#${goldGrad})`} strokeWidth="3" strokeLinecap="round" fill="none" />
              <path d="M48 52 L102 52" stroke="#b98624" strokeWidth="1.4" strokeLinecap="round" opacity="0.72" />
              <path d="M62 46 L60 54 M82 46 L81 54 M99 44 L100 54" stroke={`url(#${goldGrad})`} strokeWidth="2.1" strokeLinecap="round" />
              <path d="M47 28 C53 26.5 57.5 31 61 36.5 C64 41.2 71 42.5 78 41.5 C88 40 94 34 99 30.5 C103 27.6 109.5 29.8 108 35.5 C105.5 43.2 98.2 47.8 87.5 48.2 L59 48.2 C50.5 48.2 45.2 41.8 45.2 34 C45.2 30.8 45.8 28.4 47 28 Z" fill={`url(#${sleighGrad})`} stroke={`url(#${goldGrad})`} strokeWidth="1.8" />
              <path d="M52 38.5 C57 44.5 66 44.5 74 44.5 L88 44.5 C95 44.5 100.5 40.5 103 35.2" stroke={`url(#${goldGrad})`} strokeWidth="1.35" strokeLinecap="round" fill="none" />
              <path d="M53.5 33.8 C56.2 31.8 57.8 36 55.5 37.8 M93.5 36.8 C96.2 34.5 99.5 36 97.5 38.8" stroke="#ffe9a3" strokeWidth="1" strokeLinecap="round" fill="none" opacity="0.88" />
              <path d="M48 29 C52 28.2 55 31 58.2 35.2" stroke="#fff4cb" strokeWidth="1.15" strokeLinecap="round" opacity="0.85" />
              <circle cx="48.5" cy="27.5" r="2" fill="#f3f9ff" opacity="0.92" />
              <circle cx="51.2" cy="28" r="1.4" fill="#d9eeff" opacity="0.88" />
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
}

/**
 * Landing Page Hero Festive Diorama:
 * 1) Sweeping golden-ice Santa flight trail arcing across Virat Kohli's hero image
 * 2) Larger, detailed Santa sleigh & twin reindeer caravan gliding along the trail
 * 3) Parachuting wrapped gifts drifting downward toward the kids
 * 4) Realistic illustrated winter kids (natural proportions, quilted jackets, knit beanies,
 *    warm skin tones, cricket bat, glowing presents & grounded snow shadows) collecting gifts.
 * Zero blur filters, minimal GPU layers — built to stay silky on low-end phones.
 */
export function HeroSantaScene() {
  const uid = useId().replace(/:/g, '');
  const trailGrad = `gc-tr-${uid}`;
  const glowGrad = `gc-hg-${uid}`;
  const heroSleighGrad = `gc-hs-${uid}`;
  const heroGoldGrad = `gc-hgd-${uid}`;
  const heroDeerGrad = `gc-hd-${uid}`;

  return (
    <div
      aria-hidden="true"
      className="gc-hero-santa pointer-events-none select-none absolute inset-0 overflow-hidden z-[14]"
    >
      {/* ── Arcing Santa Flight Trail & Larger Detailed Caravan ── */}
      <svg
        viewBox="0 0 1200 720"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full"
        fill="none"
      >
        <defs>
          <linearGradient id={trailGrad} x1="8%" y1="36%" x2="96%" y2="8%">
            <stop offset="0%" stopColor="#ffe599" stopOpacity="0" />
            <stop offset="18%" stopColor="#ffe9a6" stopOpacity="0.45" />
            <stop offset="56%" stopColor="#dff3ff" stopOpacity="0.88" />
            <stop offset="86%" stopColor="#fff0ba" stopOpacity="0.94" />
            <stop offset="100%" stopColor="#dff3ff" stopOpacity="0.25" />
          </linearGradient>
          <radialGradient id={glowGrad} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff5c8" stopOpacity="0.92" />
            <stop offset="45%" stopColor="#ffd873" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#ffd873" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={heroSleighGrad} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ff424e" />
            <stop offset="52%" stopColor="#c8162a" />
            <stop offset="100%" stopColor="#690814" />
          </linearGradient>
          <linearGradient id={heroGoldGrad} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fff6c7" />
            <stop offset="50%" stopColor="#f5c348" />
            <stop offset="100%" stopColor="#9f6814" />
          </linearGradient>
          <linearGradient id={heroDeerGrad} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#c68652" />
            <stop offset="58%" stopColor="#8d5329" />
            <stop offset="100%" stopColor="#522c13" />
          </linearGradient>
        </defs>

        {/* Soft luminous ribbon halo behind dashed stardust arc */}
        <path
          d="M 110 265 C 340 165, 620 96, 860 112 C 985 120, 1090 92, 1180 56"
          stroke={`url(#${trailGrad})`}
          strokeWidth="12"
          strokeLinecap="round"
          opacity="0.18"
        />
        {/* Crisp sweeping dashed stardust arc */}
        <path
          d="M 110 265 C 340 165, 620 96, 860 112 C 985 120, 1090 92, 1180 56"
          stroke={`url(#${trailGrad})`}
          strokeWidth="2.4"
          strokeDasharray="3.5 11"
          strokeLinecap="round"
          className="gc-hero-trail-dash"
        />
        {/* Companion fine ice-silver trail */}
        <path
          d="M 140 284 C 365 188, 635 120, 868 130 C 992 136, 1096 110, 1185 76"
          stroke={`url(#${trailGrad})`}
          strokeWidth="1.25"
          strokeDasharray="2 16"
          strokeLinecap="round"
          opacity="0.72"
        />

        {/* Twinkling trail stardust glints */}
        <g className="gc-hero-trail-stars">
          <path d="M290 198 L292 203.5 L297.5 205.5 L292 207.5 L290 213 L288 207.5 L282.5 205.5 L288 203.5 Z" fill="#fff6d1" opacity="0.88" />
          <path d="M475 142 L477.2 148 L483 150 L477.2 152 L475 158 L472.8 152 L467 150 L472.8 148 Z" fill="#dff4ff" opacity="0.9" />
          <path d="M685 104 L687.5 111 L694.5 113.5 L687.5 116 L685 123 L682.5 116 L675.5 113.5 L682.5 111 Z" fill="#ffeaa2" opacity="0.95" />
          <path d="M895 108 L897 113.5 L902.5 115.5 L897 117.5 L895 123 L893 117.5 L887.5 115.5 L893 113.5 Z" fill="#dff4ff" opacity="0.88" />
          <path d="M1045 92 L1046.8 96.5 L1051.5 98.2 L1046.8 100 L1045 104.5 L1043.2 100 L1038.5 98.2 L1043.2 96.5 Z" fill="#fff7d8" opacity="0.86" />
          <circle cx="385" cy="172" r="2.2" fill="#ffffff" opacity="0.72" />
          <circle cx="578" cy="126" r="2.5" fill="#fff2be" opacity="0.8" />
          <circle cx="792" cy="116" r="2" fill="#e0f3ff" opacity="0.78" />
        </g>

        {/* Larger, Richly Detailed Flying Santa Sleigh & Twin Reindeer Caravan (~1.85x scale) */}
        <g className="gc-hero-santa-glider">
          <g transform="translate(-96, -34) scale(1.06)">
            {/* Warm golden carriage lantern & Rudolph halo */}
            <circle cx="88" cy="24" r="24" fill={`url(#${glowGrad})`} opacity="0.6" />
            <circle cx="170" cy="14" r="22" fill={`url(#${glowGrad})`} opacity="0.78" />
            {/* Sparkle stardust tail */}
            <path d="M-12 36 C8 37 22 35 34 32" stroke="#ffe9a6" strokeWidth="2.4" strokeLinecap="round" opacity="0.65" />
            <circle cx="-4" cy="31" r="1.6" fill="#fff7d6" opacity="0.82" />
            <circle cx="10" cy="40" r="1.3" fill="#dff4ff" opacity="0.8" />

            {/* Golden braided reins */}
            <path d="M68 24 C92 31 118 28 158 17" stroke={`url(#${heroGoldGrad})`} strokeWidth="1.6" strokeLinecap="round" opacity="0.92" />
            <path d="M70 28 C94 34 120 30 162 19" stroke="#fff0b8" strokeWidth="0.95" strokeLinecap="round" opacity="0.78" />

            {/* Mid Reindeer (Depth Layer) */}
            <g>
              <path d="M111 28 L104 37 M125 26 L133 32" stroke="#5d3519" strokeWidth="2.6" strokeLinecap="round" />
              <ellipse cx="118" cy="24" rx="10.5" ry="5.2" transform="rotate(-10 118 24)" fill="#8a5229" />
              <path d="M126 21 L132 11.5" stroke="#8a5229" strokeWidth="5.2" strokeLinecap="round" />
              <ellipse cx="135" cy="11.5" rx="4.2" ry="2.4" transform="rotate(6 135 11.5)" fill="#a2663a" />
              <path d="M132 9.5 L129 2 M131 5 L126.5 3.5 M133.5 9.2 L136.5 2.5" stroke="#e4c39a" strokeWidth="1.15" strokeLinecap="round" />
              <path d="M122 19 L126 26" stroke="#d91d2e" strokeWidth="2" strokeLinecap="round" />
              <circle cx="124.5" cy="23" r="1.35" fill="#ffe188" />
            </g>

            {/* Lead Reindeer: Rudolph (Foreground Hero) */}
            <g>
              <path d="M139 22 L134 19.5" stroke="#fff3e2" strokeWidth="2.2" strokeLinecap="round" />
              {/* Bounding legs */}
              <path d="M143 26 L136 35 L131 39" stroke="#5b3216" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M146 27 L141 36" stroke="#45230d" strokeWidth="2.3" strokeLinecap="round" />
              <path d="M158 23 L166 28.5 L173 26" stroke="#5b3216" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M157 25 L163 32.5" stroke="#784420" strokeWidth="2.4" strokeLinecap="round" />
              {/* Muscular chestnut torso */}
              <path
                d="M139 23 C139 17.5 148 15.5 157 16.6 C163 17.5 166 21 162.5 25 C158.5 28.5 148 29.2 142 26.5 Z"
                fill={`url(#${heroDeerGrad})`}
              />
              <path d="M145 26.2 C152 27.6 158 26.5 161 23.2" stroke="#f2dab9" strokeWidth="1.9" strokeLinecap="round" opacity="0.72" />
              {/* Neck & Head */}
              <path d="M158 19.5 L163.5 9.5 L169.5 8.5" stroke={`url(#${heroDeerGrad})`} strokeWidth="5.8" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M164.5 8.5 C167 6.2 172.5 6.4 176 8.6 C177.8 9.8 177.2 12 174.8 12.8 C171.2 13.8 166.5 13.5 164.5 11.4 Z" fill="#a96d3d" />
              <circle cx="169.8" cy="9.2" r="0.95" fill="#180d05" />
              {/* Branching antlers */}
              <path d="M166.2 6.8 C164.6 2.5 161.6 -0.2 157.8 -1.8 M163.6 2.4 L163.2 -2 M168 6.6 C168.8 2.2 170.5 -0.8 173.4 -3 M169.8 1.4 L173 1" stroke="#f0d5b2" strokeWidth="1.3" strokeLinecap="round" />
              {/* Glowing crimson Rudolph nose */}
              <circle cx="177.2" cy="10" r="2.4" fill="#ff2c3f" />
              <circle cx="177.8" cy="9.4" r="0.75" fill="#ffdde0" />
              {/* Crimson collar & brass bells */}
              <path d="M158.5 14.5 L165 20.5" stroke="#d91c2e" strokeWidth="2.4" strokeLinecap="round" />
              <circle cx="160" cy="17.5" r="1.5" fill="#ffe180" />
              <circle cx="163" cy="20" r="1.5" fill="#fff0b3" />
            </g>

            {/* Overflowing Emerald Gift Sack & Cricket Bat */}
            <g>
              <g transform="translate(30, 1) rotate(-28)">
                <rect x="0" y="6" width="5" height="14" rx="1.2" fill="#e8c28b" stroke="#7c5627" strokeWidth="0.75" />
                <rect x="1.7" y="0" width="1.6" height="7" rx="0.5" fill="#1d2433" />
              </g>
              <rect x="33" y="8" width="9.5" height="8.5" rx="1.2" fill="#3b82f6" transform="rotate(-14 33 8)" />
              <rect x="40" y="7" width="9" height="8.5" rx="1.2" fill="#ffd24c" transform="rotate(11 40 7)" />
              <path d="M28 21 C26 14 33 11 41 13 C48 15 51 20 49 27 L30 28 C27.5 26 28.5 23 28 21 Z" fill="#1b7a4f" stroke="#2fb476" strokeWidth="0.9" />
              <path d="M32 15 C36 17 41 16 44 14" stroke="#ffe180" strokeWidth="1.3" strokeLinecap="round" />
            </g>

            {/* Santa Claus Seated in Sleigh */}
            <g>
              <path d="M46 29 C46 20 51 15 58 15.5 C64 16 68 21 67 29 Z" fill={`url(#${heroSleighGrad})`} />
              <path d="M47 24 L66 24" stroke="#181214" strokeWidth="2.8" />
              <rect x="56" y="22.1" width="4.5" height="3.8" rx="0.7" fill="#ffe074" />
              <path d="M58 16.5 L58 28.5" stroke="#f5f9ff" strokeWidth="2.2" strokeLinecap="round" />
              {/* Arm gripping reins */}
              <path d="M60 18.5 L71 23" stroke="#d91d2e" strokeWidth="4.4" strokeLinecap="round" />
              <circle cx="71.5" cy="23.2" r="2.2" fill="#231618" />
              {/* Head, beard & hat */}
              <circle cx="58.5" cy="10.4" r="5.1" fill="#f7cbb0" />
              <circle cx="61.2" cy="11.2" r="1.3" fill="#ee7c7c" opacity="0.65" />
              <path d="M53.8 11.4 C53.5 16.5 56.8 20.2 61 19.5 C63.8 18.8 65.4 15.8 64.2 12.6 C62.2 12 60.2 12 58.6 13 C57 11.8 55 11.2 53.8 11.4 Z" fill="#ffffff" />
              <path d="M53.2 8 C54.2 2 60 0.8 62.6 6 C59.4 3.8 54.6 3.2 47.6 4.4 C49.6 5.6 51.4 6.8 53.2 8 Z" fill="#e12234" />
              <rect x="52.4" y="6.2" width="11.6" height="3" rx="1.5" fill="#ffffff" />
              <circle cx="46.8" cy="4.6" r="2.5" fill="#ffffff" />
            </g>

            {/* Ornate Crimson & Gold Victorian Sleigh */}
            <g>
              {/* Front carriage lantern */}
              <rect x="83" y="19" width="4.6" height="5.6" rx="1" fill="#fff5be" stroke="#a67016" strokeWidth="1" />
              {/* Runners */}
              <path
                d="M19 37 C21 43.5 28 45.5 35 45.5 L76 45.5 C86 45.5 92 39.5 92 32 C92 27.5 88.4 25.5 85.5 27.5"
                stroke={`url(#${heroGoldGrad})`}
                strokeWidth="3.2"
                strokeLinecap="round"
                fill="none"
              />
              <path d="M39 37 L37 45 M59 37 L58 45 M76 35 L77 45" stroke={`url(#${heroGoldGrad})`} strokeWidth="2.1" strokeLinecap="round" />
              {/* Sculpted Sleigh Body */}
              <path
                d="M24 19.5 C30 18 34.5 22.5 38 28 C41 32.8 48 34 55 33 C65 31.5 71 25.5 76 22 C80 19.2 86.5 21.4 85 27 C82.5 34.8 75.2 39.4 64.5 39.8 L36 39.8 C27.5 39.8 22.2 33.4 22.2 25.6 C22.2 22.4 22.8 20 24 19.5 Z"
                fill={`url(#${heroSleighGrad})`}
                stroke={`url(#${heroGoldGrad})`}
                strokeWidth="1.9"
              />
              {/* Gold filigree */}
              <path
                d="M29 30 C34 36 43 36 51 36 L65 36 C72 36 77.5 32 80 26.8"
                stroke={`url(#${heroGoldGrad})`}
                strokeWidth="1.4"
                strokeLinecap="round"
                fill="none"
              />
              <path d="M25 20.5 C29 19.8 32 22.5 35.2 26.8" stroke="#fff6cf" strokeWidth="1.15" strokeLinecap="round" opacity="0.88" />
            </g>
          </g>
        </g>

        {/* ── Realistic Gifts Dropped Directly from Santa's Sleigh Sack (Desktop & Tablet Only) ── */}
        {SLEIGH_GIFT_DROPS.map((gift) => (
          <SleighDropGift key={gift.id} gift={gift} />
        ))}
      </svg>
    </div>
  );
}

interface SleighGiftSpec {
  id: number;
  rx: number;       // Exact sleigh-sack X at release moment
  ry: number;       // Exact sleigh-sack Y at release moment
  dx: number;       // Horizontal drift arc to landing spot
  dy: number;       // Vertical drop distance to top of gullycast
  delay: string;    // Synced to exact second Santa passes (rx, ry) in 10.6s loop
  box: string;
  ribbon: string;
  scale?: number;
}

const SLEIGH_GIFT_DROPS: SleighGiftSpec[] = [
  { id: 1, rx: 261, ry: 187, dx: 64, dy: 378, delay: '2.54s', box: '#e12d39', ribbon: '#ffe484', scale: 1.05 }, // drops onto u/l
  { id: 2, rx: 441, ry: 131, dx: 52, dy: 392, delay: '4.45s', box: '#2ca56d', ribbon: '#f4fbff', scale: 0.94 }, // drops onto tall l snow cap
  { id: 3, rx: 623, ry: 100, dx: 56, dy: 468, delay: '6.25s', box: '#2d74da', ribbon: '#ffe484', scale: 1.02 }, // drops onto c
  { id: 4, rx: 808, ry: 98,  dx: 58, dy: 470, delay: '7.95s', box: '#f3b63a', ribbon: '#c9182b', scale: 0.96 }, // drops onto a/s
];

/**
 * Synchronized gift released right out of Santa's passing sleigh sack:
 * - Pops forward with sleigh momentum, opens ice-white parachute & sways downward
 * - Lands gently on the icy wordmark edge with soft bounce + snow puff + contact shadow
 * - Parachute fades on touchdown; gift sits for ~2 seconds then softly disappears
 */
function SleighDropGift({ gift }: { gift: SleighGiftSpec }) {
  const s = gift.scale ?? 1;
  const styleVars = {
    '--gift-dx': `${gift.dx}px`,
    '--gift-dy': `${gift.dy}px`,
    animationDelay: gift.delay,
  } as React.CSSProperties;

  return (
    <g
      className={`gc-gift-drop gc-sleigh-gift gc-sleigh-gift--${gift.id}`}
      transform={`translate(${gift.rx}, ${gift.ry})`}
    >
      {/* Contact shadow & tiny snow puff anchored cleanly at the landing spot */}
      <g transform={`translate(${gift.dx}, ${gift.dy})`}>
        <ellipse
          cx="0"
          cy="1.5"
          rx={16 * s}
          ry={3.8 * s}
          fill="rgba(22, 46, 74, 0.34)"
          className="gc-gift-shadow"
          style={styleVars}
        />
        <ellipse
          cx="0"
          cy="0"
          rx={22 * s}
          ry={6 * s}
          fill="rgba(235, 248, 255, 0.85)"
          className="gc-gift-puff"
          style={styleVars}
        />
      </g>

      {/* Falling & landing gift body (origin = bottom center of gift box) */}
      <g className="gc-gift-fall-body" style={styleVars}>
        <g transform={`scale(${s})`}>
          {/* Parachute canopy + fine silk lines (blooms after drop, collapses on landing) */}
          <g className="gc-gift-chute" style={styleVars}>
            <line x1="-13" y1="-44" x2="-6" y2="-22" stroke="rgba(235, 248, 255, 0.78)" strokeWidth="1" />
            <line x1="13" y1="-44" x2="6" y2="-22" stroke="rgba(235, 248, 255, 0.78)" strokeWidth="1" />
            <line x1="0" y1="-43" x2="0" y2="-22" stroke="rgba(235, 248, 255, 0.72)" strokeWidth="0.9" />
            <path
              d="M-18 -43 C-17 -59 17 -59 18 -43 C12 -46 6 -46 0 -43 C-6 -46 -12 -46 -18 -43 Z"
              fill="rgba(244, 250, 255, 0.92)"
              stroke="rgba(176, 220, 252, 0.95)"
              strokeWidth="1.1"
            />
            <path
              d="M0 -56 C-3 -51 -3 -47 0 -43 M0 -56 C3 -51 3 -47 0 -43"
              stroke="rgba(148, 200, 242, 0.7)"
              strokeWidth="0.95"
            />
          </g>

          {/* Crisp wrapped gift box with lid lip, metallic ribbon & bow */}
          <rect x="-12" y="-18" width="24" height="18" rx="2.6" fill={gift.box} stroke="rgba(255,255,255,0.62)" strokeWidth="1" />
          {/* Lid overhang highlight */}
          <rect x="-13.5" y="-22" width="27" height="5.5" rx="1.8" fill={gift.box} stroke="rgba(255,255,255,0.72)" strokeWidth="0.9" />
          <rect x="-2.4" y="-22" width="4.8" height="22" fill={gift.ribbon} />
          <rect x="-12" y="-11.5" width="24" height="3.8" fill={gift.ribbon} />
          {/* Top specular ribbon bow */}
          <path
            d="M0 -22 C-5.5 -28.5 -10.5 -26 -4.8 -22 M0 -22 C5.5 -28.5 10.5 -26 4.8 -22"
            stroke={gift.ribbon}
            strokeWidth="2.2"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="0" cy="-22" r="1.9" fill={gift.ribbon} />
        </g>
      </g>
    </g>
  );
}

/** Exact pixel-measured icicle tip anchors on gullycast_melting_ice.webp (1207×410) */
const MELTING_ICE_DROPS: {
  left: string;
  top: string;
  cls: string;
  rippleCls: string;
  puddleW: string;
}[] = [
  { left: '11.7%', top: '91.5%', cls: 'gc-melt-drop gc-melt-drop--1', rippleCls: 'gc-wet-ripple gc-wet-ripple--1', puddleW: 'w-[78px] sm:w-[116px] lg:w-[144px]' }, // g tip
  { left: '32.9%', top: '79.5%', cls: 'gc-melt-drop gc-melt-drop--2', rippleCls: 'gc-wet-ripple gc-wet-ripple--2', puddleW: 'w-[54px] sm:w-[80px] lg:w-[98px]' },   // l tip
  { left: '44.6%', top: '93.8%', cls: 'gc-melt-drop gc-melt-drop--3', rippleCls: 'gc-wet-ripple gc-wet-ripple--3', puddleW: 'w-[86px] sm:w-[128px] lg:w-[158px]' }, // y tip
  { left: '76.2%', top: '80.5%', cls: 'gc-melt-drop gc-melt-drop--4', rippleCls: 'gc-wet-ripple gc-wet-ripple--4', puddleW: 'w-[58px] sm:w-[86px] lg:w-[106px]' },  // a tip
  { left: '96.7%', top: '81.6%', cls: 'gc-melt-drop gc-melt-drop--5', rippleCls: 'gc-wet-ripple gc-wet-ripple--5', puddleW: 'w-[50px] sm:w-[74px] lg:w-[92px]' },   // t tip
];

/** Realistic resting water beads along the wet top surface of the white card */
const WET_BEADS: { left: string; top: string; size: number; mobileHidden?: boolean }[] = [
  { left: '6.8%', top: '12px', size: 4 },
  { left: '14.5%', top: '26px', size: 5 },
  { left: '18.2%', top: '16px', size: 3.5, mobileHidden: true },
  { left: '29.4%', top: '10px', size: 4, mobileHidden: true },
  { left: '35.8%', top: '21px', size: 4.5 },
  { left: '41.6%', top: '18px', size: 5 },
  { left: '47.9%', top: '32px', size: 4.5 },
  { left: '53.2%', top: '14px', size: 3.5, mobileHidden: true },
  { left: '72.8%', top: '15px', size: 4, mobileHidden: true },
  { left: '79.1%', top: '23px', size: 4.5 },
  { left: '84.4%', top: '11px', size: 3.5, mobileHidden: true },
  { left: '93.5%', top: '19px', size: 4.5 },
];

/**
 * Photorealistic Melting-Ice "gullycast" Bottom Wordmark.
 * Anchored flush to the bottom edge of the hero card (matching the sleek wide proportions
 * of the original hero wordmark) while letting the bottom melting icicles & drips overhang
 * down across the gap onto the wet top edge of the white card below.
 */
export function IcedGullycastWordmark({
  fontStyle,
}: {
  fontStyle: React.CSSProperties;
}) {
  return (
    <div
      aria-hidden="true"
      className="gc-iced-wordmark absolute bottom-0 translate-y-[32%] inset-x-0 z-30 pointer-events-none select-none px-2.5 sm:px-5 lg:px-7 flex items-end justify-center"
      style={fontStyle}
    >
      <div className="relative w-full max-w-[1160px] aspect-[1207/328]">
        <img
          src="/assets/aistudio/gullycast_melting_ice.webp"
          alt="gullycast"
          decoding="async"
          loading="eager"
          draggable={false}
          referrerPolicy="no-referrer"
          className="gc-iced-wordmark-img w-full h-full object-fill block opacity-[0.96]"
        />

        {/* Pure CSS GPU meltwater droplets locked to exact measured icicle tips */}
        <div className="gc-ice-melt-drops absolute inset-0 overflow-visible">
          {MELTING_ICE_DROPS.map((drop, i) => (
            <span
              key={i}
              className={`gc-ice-drip-dot ${drop.cls}`}
              style={{ left: drop.left, top: drop.top }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Realistic Damp/Wet Top Surface for the white card directly below the overhanging melting ice.
 * Aligns translucent meltwater puddles, glossy water beads, faint drip streaks, and
 * synchronized expanding splash ripples directly under each dripping icicle tip.
 * Pure CSS gradients + transform/opacity animations — zero blur filters, low-end mobile friendly.
 */
export function WetCardSurface() {
  return (
    <div
      aria-hidden="true"
      className="gc-wet-surface absolute inset-x-0 top-0 h-[120px] sm:h-[140px] lg:h-[160px] pointer-events-none select-none z-[2] overflow-hidden"
    >
      {/* Subtle glossy damp edge hugging the full top border */}
      <div className="gc-wet-rim absolute inset-x-0 top-0 h-[30px] sm:h-[42px] lg:h-[54px]" />

      {/* Horizontally locked to the exact same max-w-[1160px] frame as IcedGullycastWordmark */}
      <div className="relative h-full w-full px-2.5 sm:px-5 lg:px-7 flex justify-center">
        <div className="relative w-full max-w-[1160px] h-full">
          {/* Puddles + subtle vertical damp streaks + synced impact ripples */}
          {MELTING_ICE_DROPS.map((drop, i) => (
            <div
              key={i}
              className="gc-wet-zone absolute top-0"
              style={{ left: drop.left }}
            >
              {/* Soft wet water pool glistening on the white card surface */}
              <div className={`gc-wet-puddle ${drop.puddleW}`} />
              {/* Faint damp water rivulet trickling slowly downward */}
              {(i === 0 || i === 2 || i === 3) && (
                <div className={`gc-wet-streak gc-wet-streak--${i + 1}`} />
              )}
              {/* Concentric icy ripple timed right as the falling drop hits */}
              <span className={drop.rippleCls} />
            </div>
          ))}

          {/* Micro glassy water beads resting on the damp surface */}
          {WET_BEADS.map((b, i) => (
            <span
              key={i}
              className={`gc-wet-bead ${b.mobileHidden ? 'hidden sm:block' : 'block'}`}
              style={{
                left: b.left,
                top: b.top,
                width: `${b.size}px`,
                height: `${b.size}px`,
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
