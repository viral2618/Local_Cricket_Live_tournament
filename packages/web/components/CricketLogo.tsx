'use client';

export default function CricketLogo({ size = 40 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Background circle */}
      <circle cx="32" cy="32" r="30" fill="url(#bgGrad)" />
      
      {/* Motion lines - colorful streaks */}
      <path d="M 8 20 Q 15 18 22 20" stroke="url(#streak1)" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
      <path d="M 10 28 Q 18 26 26 28" stroke="url(#streak2)" strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
      <path d="M 6 36 Q 16 34 26 36" stroke="url(#streak3)" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
      <path d="M 38 18 Q 46 16 54 18" stroke="url(#streak4)" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
      <path d="M 40 26 Q 48 24 56 26" stroke="url(#streak5)" strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
      <path d="M 42 34 Q 50 32 58 34" stroke="url(#streak6)" strokeWidth="2" strokeLinecap="round" opacity="0.7" />

      {/* Stumps */}
      <rect x="14" y="44" width="3" height="12" rx="1.5" fill="url(#stumpGrad)" />
      <rect x="18" y="44" width="3" height="12" rx="1.5" fill="url(#stumpGrad)" />
      <rect x="22" y="44" width="3" height="12" rx="1.5" fill="url(#stumpGrad)" />
      {/* Bails */}
      <rect x="13" y="42" width="6" height="2" rx="1" fill="#e8bc6a" />
      <rect x="19" y="42" width="7" height="2" rx="1" fill="#e8bc6a" />

      {/* Player silhouette - batting stance */}
      <g transform="translate(28, 20)">
        {/* Head - helmet */}
        <ellipse cx="0" cy="0" rx="4.5" ry="5" fill="url(#helmetGrad)" />
        <path d="M -3 -1 L 3 -1" stroke="#3a332d" strokeWidth="1.5" strokeLinecap="round" />
        
        {/* Body */}
        <ellipse cx="0" cy="10" rx="5" ry="8" fill="url(#jerseyGrad)" />
        
        {/* Bat - raised */}
        <rect x="-2" y="-8" width="3" height="18" rx="1.5" fill="url(#batGrad)" transform="rotate(-35 -2 -8)" />
        <rect x="-1.5" y="-7" width="2" height="15" rx="1" fill="#e8c46a" opacity="0.4" transform="rotate(-35 -1.5 -7)" />
        
        {/* Arms */}
        <path d="M -4 6 Q -8 2 -6 -2" stroke="url(#armGrad)" strokeWidth="3" strokeLinecap="round" />
        <path d="M 4 8 Q 8 4 6 0" stroke="url(#armGrad)" strokeWidth="3" strokeLinecap="round" />
        
        {/* Legs - dynamic stance */}
        <path d="M -2 18 L -6 28 L -8 32" stroke="url(#legGrad)" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M 2 18 L 4 26 L 2 32" stroke="url(#legGrad)" strokeWidth="3.5" strokeLinecap="round" />
        
        {/* Pads */}
        <rect x="-10" y="26" width="4" height="8" rx="2" fill="#f3ece0" opacity="0.9" />
        <rect x="0" y="24" width="4" height="8" rx="2" fill="#f3ece0" opacity="0.9" />
      </g>

      {/* Ball - in motion */}
      <circle cx="48" cy="38" r="4" fill="url(#ballGrad)" />
      <path d="M 45 36 Q 48 34 51 36" stroke="white" strokeWidth="0.8" opacity="0.9" />
      <path d="M 45 40 Q 48 42 51 40" stroke="white" strokeWidth="0.8" opacity="0.9" />
      
      {/* Ball motion trail */}
      <circle cx="44" cy="36" r="2" fill="#d2432e" opacity="0.3" />
      <circle cx="40" cy="34" r="1.5" fill="#d2432e" opacity="0.2" />

      {/* Energy dots */}
      <circle cx="12" cy="24" r="1.5" fill="#e8bc6a" opacity="0.8" />
      <circle cx="52" cy="22" r="1.5" fill="#c2703c" opacity="0.8" />
      <circle cx="16" cy="40" r="1" fill="#4f8a5b" opacity="0.7" />
      <circle cx="50" cy="42" r="1" fill="#5b7c99" opacity="0.7" />

      {/* Gradients */}
      <defs>
        <radialGradient id="bgGrad" cx="50%" cy="40%">
          <stop offset="0%" stopColor="#3a332d" />
          <stop offset="100%" stopColor="#1f1b18" />
        </radialGradient>
        
        <linearGradient id="streak1" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#5b7c99" stopOpacity="0" />
          <stop offset="50%" stopColor="#5b7c99" />
          <stop offset="100%" stopColor="#5b7c99" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="streak2" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#c2703c" stopOpacity="0" />
          <stop offset="50%" stopColor="#c2703c" />
          <stop offset="100%" stopColor="#c2703c" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="streak3" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#4f8a5b" stopOpacity="0" />
          <stop offset="50%" stopColor="#4f8a5b" />
          <stop offset="100%" stopColor="#4f8a5b" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="streak4" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#a85f82" stopOpacity="0" />
          <stop offset="50%" stopColor="#a85f82" />
          <stop offset="100%" stopColor="#a85f82" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="streak5" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#e8bc6a" stopOpacity="0" />
          <stop offset="50%" stopColor="#e8bc6a" />
          <stop offset="100%" stopColor="#e8bc6a" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="streak6" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#7a4e8c" stopOpacity="0" />
          <stop offset="50%" stopColor="#7a4e8c" />
          <stop offset="100%" stopColor="#7a4e8c" stopOpacity="0" />
        </linearGradient>

        <linearGradient id="helmetGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3c5c77" />
          <stop offset="100%" stopColor="#3a332d" />
        </linearGradient>
        <linearGradient id="jerseyGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#5b7c99" />
          <stop offset="50%" stopColor="#4a6a85" />
          <stop offset="100%" stopColor="#3c5c77" />
        </linearGradient>
        <linearGradient id="batGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#e8bc6a" />
          <stop offset="50%" stopColor="#d4a84b" />
          <stop offset="100%" stopColor="#6d4d1c" />
        </linearGradient>
        <linearGradient id="armGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8fb0c9" />
          <stop offset="100%" stopColor="#5b7c99" />
        </linearGradient>
        <linearGradient id="legGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3c5c77" />
          <stop offset="100%" stopColor="#3a332d" />
        </linearGradient>
        <radialGradient id="ballGrad">
          <stop offset="0%" stopColor="#d2432e" />
          <stop offset="100%" stopColor="#7a2422" />
        </radialGradient>
        <linearGradient id="stumpGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fef3c7" />
          <stop offset="100%" stopColor="#d4a373" />
        </linearGradient>
      </defs>
    </svg>
  );
}
