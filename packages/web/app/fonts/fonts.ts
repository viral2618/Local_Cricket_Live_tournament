import localFont from 'next/font/local';
import { Bricolage_Grotesque, Caveat, Figtree, Fraunces, Playfair_Display, Plus_Jakarta_Sans } from 'next/font/google';

/* Editorial serif display face for the interactive tour gallery headline */
export const gcSerif = Fraunces({
  subsets: ['latin'],
  axes: ['opsz'],
  variable: '--font-gc-serif',
  display: 'swap',
  preload: false,
});

/* High-contrast editorial serif (bold/italic) for Magazine & Matchday poster replicas */
export const gcPlayfair = Playfair_Display({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  variable: '--font-gc-playfair',
  display: 'swap',
  preload: false,
});

/* Handwritten scrapbook note face for Graph Polaroid poster replica */
export const gcScript = Caveat({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-gc-script',
  display: 'swap',
  preload: false,
});

/* Active app-wide fonts — "dusk cricket": Bricolage Grotesque display + Figtree body
   (remapped onto --font-gc-display / --font-gc-body in globals.css). */
export const gclDisplay = Bricolage_Grotesque({
  subsets: ['latin'],
  axes: ['opsz', 'wdth'],
  variable: '--font-gcl-display',
  display: 'swap',
});

export const gclBody = Figtree({
  subsets: ['latin'],
  variable: '--font-gcl-body',
  display: 'swap',
});

export const landingSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-landing-sans',
  display: 'swap',
  preload: false,
});

export const gcDisplay = localFont({
  src: [
    { path: './barlow-condensed-500.woff2', weight: '500', style: 'normal' },
    { path: './barlow-condensed-600.woff2', weight: '600', style: 'normal' },
    { path: './barlow-condensed-700.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-gc-display',
  display: 'swap',
  preload: false,
});

export const gcBody = localFont({
  src: [{ path: './dm-sans-latin.woff2', weight: '400 700', style: 'normal' }],
  variable: '--font-gc-body',
  display: 'swap',
  preload: false,
});

export const geistMono = localFont({
  src: [{ path: './geist-mono-latin.woff2', weight: '100 900', style: 'normal' }],
  variable: '--font-gc-mono',
  display: 'swap',
  preload: false,
});

export const gcAnton = localFont({
  src: [{ path: './anton-400.woff2', weight: '400', style: 'normal' }],
  variable: '--font-gc-anton',
  display: 'swap',
  preload: false,
});
