export default function CricketLogo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="218 36 234 268" role="img" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <clipPath id="hexClip">
          <polygon points="340,40 460,105 460,235 340,300 220,235 220,105"/>
        </clipPath>
      </defs>

      <polygon points="340,46 458,109 458,235 340,298 222,235 222,109" fill="#1a0a00" opacity="0.18"/>
      <polygon points="340,40 455,103 455,229 340,292 225,229 225,103" fill="#0D1B2A"/>
      <polygon points="340,52 444,110 444,226 340,284 236,226 236,110" fill="#0F2A44"/>
      <polygon points="340,40 455,103 455,229 340,292 225,229 225,103" fill="none" stroke="#D4AF37" strokeWidth="3.5"/>
      <polygon points="340,48 449,108 449,224 340,284 231,224 231,108" fill="none" stroke="#D4AF37" strokeWidth="1" opacity="0.5"/>

      {/* Left bat */}
      <g transform="rotate(-30, 270, 170)">
        <rect x="262" y="68" width="16" height="58" rx="6" fill="#8B6410"/>
        <rect x="265" y="72" width="10" height="50" rx="3" fill="#C49020" opacity="0.5"/>
        <line x1="264" y1="80" x2="276" y2="80" stroke="#5a3e10" strokeWidth="2"/>
        <line x1="264" y1="90" x2="276" y2="90" stroke="#5a3e10" strokeWidth="2"/>
        <line x1="264" y1="100" x2="276" y2="100" stroke="#5a3e10" strokeWidth="2"/>
        <rect x="253" y="124" width="34" height="118" rx="8" fill="#C8922A"/>
        <rect x="257" y="128" width="26" height="110" rx="5" fill="#E8C060" opacity="0.4"/>
        <line x1="270" y1="132" x2="270" y2="238" stroke="#A87020" strokeWidth="2.5"/>
        <ellipse cx="270" cy="242" rx="17" ry="8" fill="#B07828"/>
      </g>

      {/* Right bat */}
      <g transform="rotate(30, 410, 170)">
        <rect x="402" y="68" width="16" height="58" rx="6" fill="#8B6410"/>
        <rect x="405" y="72" width="10" height="50" rx="3" fill="#C49020" opacity="0.5"/>
        <line x1="404" y1="80" x2="416" y2="80" stroke="#5a3e10" strokeWidth="2"/>
        <line x1="404" y1="90" x2="416" y2="90" stroke="#5a3e10" strokeWidth="2"/>
        <line x1="404" y1="100" x2="416" y2="100" stroke="#5a3e10" strokeWidth="2"/>
        <rect x="393" y="124" width="34" height="118" rx="8" fill="#C8922A"/>
        <rect x="397" y="128" width="26" height="110" rx="5" fill="#E8C060" opacity="0.4"/>
        <line x1="410" y1="132" x2="410" y2="238" stroke="#A87020" strokeWidth="2.5"/>
        <ellipse cx="410" cy="242" rx="17" ry="8" fill="#B07828"/>
      </g>

      {/* Ball */}
      <circle cx="340" cy="180" r="52" fill="#CC1A00"/>
      <circle cx="340" cy="180" r="52" fill="none" stroke="#991100" strokeWidth="2"/>
      <path d="M 296 165 Q 318 148 340 180 Q 362 212 384 195" fill="none" stroke="#FFD700" strokeWidth="2.5" strokeLinecap="round"/>
      <path d="M 296 195 Q 318 212 340 180 Q 362 148 384 165" fill="none" stroke="#FFD700" strokeWidth="2.5" strokeLinecap="round"/>

      {/* Seam dots top */}
      <circle cx="305" cy="165" r="1.8" fill="#FFD700"/>
      <circle cx="315" cy="158" r="1.8" fill="#FFD700"/>
      <circle cx="325" cy="154" r="1.8" fill="#FFD700"/>
      <circle cx="335" cy="155" r="1.8" fill="#FFD700"/>
      <circle cx="345" cy="165" r="1.8" fill="#FFD700"/>
      <circle cx="355" cy="175" r="1.8" fill="#FFD700"/>
      <circle cx="365" cy="182" r="1.8" fill="#FFD700"/>
      <circle cx="375" cy="186" r="1.8" fill="#FFD700"/>

      {/* Seam dots bottom */}
      <circle cx="305" cy="195" r="1.8" fill="#FFD700"/>
      <circle cx="315" cy="202" r="1.8" fill="#FFD700"/>
      <circle cx="325" cy="206" r="1.8" fill="#FFD700"/>
      <circle cx="335" cy="205" r="1.8" fill="#FFD700"/>
      <circle cx="345" cy="195" r="1.8" fill="#FFD700"/>
      <circle cx="355" cy="185" r="1.8" fill="#FFD700"/>
      <circle cx="365" cy="178" r="1.8" fill="#FFD700"/>
      <circle cx="375" cy="174" r="1.8" fill="#FFD700"/>

      <ellipse cx="322" cy="157" rx="14" ry="9" fill="white" opacity="0.20" transform="rotate(-15 322 157)"/>

      {/* Stars */}
      <polygon points="260,72 263,82 273,82 265,88 268,98 260,92 252,98 255,88 247,82 257,82" fill="#D4AF37" opacity="0.85"/>
      <polygon points="420,72 423,82 433,82 425,88 428,98 420,92 412,98 415,88 407,82 417,82" fill="#D4AF37" opacity="0.85"/>

      <line x1="160" y1="316" x2="520" y2="316" stroke="#D4AF37" strokeWidth="1.5" opacity="0.6"/>

      {/* Stumps */}
      <rect x="316" y="260" width="7" height="44" rx="2" fill="#F0ECD8" stroke="#C8A830" strokeWidth="1"/>
      <rect x="329" y="260" width="7" height="44" rx="2" fill="#F0ECD8" stroke="#C8A830" strokeWidth="1"/>
      <rect x="342" y="260" width="7" height="44" rx="2" fill="#F0ECD8" stroke="#C8A830" strokeWidth="1"/>
      <rect x="313" y="256" width="14" height="6" rx="3" fill="#F5C030"/>
      <rect x="326" y="256" width="16" height="6" rx="3" fill="#F5C030"/>

      {/* Text */}
      <text x="340" y="368" fontFamily="'Arial Black', Impact, sans-serif" fontWeight="900" fontSize="68" fill="#FFFFFF" textAnchor="middle">PITCH</text>
      <rect x="222" y="376" width="236" height="5" rx="2.5" fill="#D4AF37"/>
      <text x="340" y="408" fontFamily="Arial, sans-serif" fontWeight="700" fontSize="16" fill="#D4AF37" textAnchor="middle" letterSpacing="8">CRICKET</text>
      <text x="340" y="435" fontFamily="Arial, sans-serif" fontWeight="400" fontSize="11" fill="#8AACCC" textAnchor="middle" letterSpacing="3">LIVE  ·  SCORES  ·  STATS</text>

      {/* Decorative dots */}
      <circle cx="205" cy="390" r="4" fill="#D4AF37"/>
      <circle cx="196" cy="390" r="2.5" fill="#D4AF37" opacity="0.5"/>
      <circle cx="475" cy="390" r="4" fill="#D4AF37"/>
      <circle cx="484" cy="390" r="2.5" fill="#D4AF37" opacity="0.5"/>
    </svg>
  );
}
