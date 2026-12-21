'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { CornerFrost, SnowCap, SnowFlurries } from '@/components/WinterFrost';
import { IcedGullycastWordmark, WetCardSurface } from '@/components/SantaFestive';
import { PWAInstallButton } from '@/components/PWAInstallButton';

interface ShowcaseCard {
  id: string;
  num: string;
  tag: string;
  title: string;
  subtitle: string;
  img: string;
  imgPosition?: string;
  tiltClass: string;
  lgOffsetClass: string;
  href: string;
}

const SHOWCASE_CARDS: ShowcaseCard[] = [
  {
    id: 'broadcast',
    num: '#01',
    tag: 'LIVE · BROADCAST',
    title: 'Live Scoreboard',
    subtitle: 'Real-Time Match Center',
    img: '/assets/aistudio/image_f2e27023.png',
    tiltClass: 'lg:-rotate-[2.2deg]',
    lgOffsetClass: 'lg:mt-[4px]',
    href: '/home',
  },
  {
    id: 'turfs',
    num: '#02',
    tag: 'MAP · DISCOVERY',
    title: 'Nearby Turfs',
    subtitle: '3D Globe Arena Finder',
    img: '/assets/aistudio/image_6565ea25.png',
    tiltClass: 'lg:rotate-[1.6deg]',
    lgOffsetClass: 'lg:mt-[40px]',
    href: '/turfs',
  },
  {
    id: 'commentator',
    num: '#03',
    tag: 'VOICE · COMMENTARY',
    title: 'AI Commentator',
    subtitle: 'Live Match Voices',
    img: '/assets/aistudio/image_d478b0c9.png',
    tiltClass: 'lg:-rotate-[1.2deg]',
    lgOffsetClass: 'lg:mt-[16px]',
    href: '/profile',
  },
  {
    id: 'arena',
    num: '#04',
    tag: 'CLUB · ARENA',
    title: 'Champions Hub',
    subtitle: 'Play Like Champions',
    img: '/assets/aistudio/image_3bbee0bd.png',
    tiltClass: 'lg:rotate-[1.8deg]',
    lgOffsetClass: 'lg:mt-[30px]',
    href: '/matches',
  },
];

const LANDING_SANS: React.CSSProperties = {
  fontFamily: 'var(--font-landing-sans), "Helvetica Neue", Helvetica, Arial, sans-serif',
};

function PlayStationChampBadge() {
  return (
    <svg
      viewBox="0 0 360 116"
      className="w-[152px] sm:w-[196px] lg:w-[222px] h-auto drop-shadow-[0_12px_28px_rgba(0,0,0,0.48)]"
      role="img"
      aria-label="Let's Go Champ"
    >
      {/* Single Cream-Bordered Rounded Black Badge */}
      <rect
        x="3"
        y="3"
        width="354"
        height="110"
        rx="14"
        fill="#080808"
        stroke="#f3edd3"
        strokeWidth="3.2"
      />

      {/* ── TOP ROW: "LET'S" in cream modular blocks ── */}
      <g fill="#f3edd3">
        <path d="M20 15 H34 V43 H56 V53 H20 Z" />
        <path d="M63 15 H100 V24 H77 V29 H94 V38 H77 V44 H100 V53 H63 Z" />
        <path d="M107 15 H147 V24 H107 Z M120 27 H134 V53 H120 Z" />
        <path d="M153 15 H161 L157 26 H151 Z" />
        <path d="M167 15 H205 V24 H181 V29 H205 V53 H167 V44 H191 V38 H167 Z" />
      </g>

      {/* ── TOP-RIGHT: "GO" IN COLORFUL PLAYSTATION RAINBOW BANDS ── */}
      <g>
        <path d="M222 15 H276 V25 H222 Z" fill="#e61e2a" />
        <path d="M222 25 H237 V43 H222 Z" fill="#0070d1" />
        <path d="M250 30 H276 V43 H262 V38 H250 Z" fill="#00a651" />
        <path d="M222 43 H276 V53 H222 Z" fill="#f7b500" />
        <path d="M222 25 H276 M222 43 H276" stroke="#080808" strokeWidth="1.4" />

        <path d="M286 15 H340 V25 H286 Z" fill="#e61e2a" />
        <path d="M286 25 H302 V43 H286 Z" fill="#0070d1" />
        <path d="M324 25 H340 V43 H324 Z" fill="#00a651" />
        <path d="M286 43 H340 V53 H286 Z" fill="#f7b500" />
        <path d="M286 25 H340 M286 43 H340" stroke="#080808" strokeWidth="1.4" />
      </g>

      {/* ── BOTTOM ROW: "CHAMP" spanning full width ── */}
      <g fill="#f3edd3">
        <path d="M20 62 H76 V73 H35 V90 H76 V101 H20 Z" />
        <path d="M84 62 H99 V76 H127 V62 H142 V101 H127 V87 H99 V101 H84 Z" />
        <path
          fillRule="evenodd"
          d="M150 62 H208 V101 H193 V87 H168 L164 101 H150 Z M168 72 V78 H193 V72 Z"
        />
        <path d="M167 78 L160 101" stroke="#080808" strokeWidth="2.5" />
        <path d="M216 62 H276 V101 H262 V74 H253 V101 H239 V74 H230 V101 H216 Z" />
        <path
          fillRule="evenodd"
          d="M284 62 H340 V88 H299 V101 H284 Z M299 72 V78 H326 V72 Z"
        />
      </g>
    </svg>
  );
}

export default function ChampionsLanding() {
  return (
    <div
      className="min-h-screen bg-[#e5e5e7] text-[#111318] antialiased selection:bg-[#111318] selection:text-white pb-10 sm:pb-14"
      style={LANDING_SANS}
    >
      {/* ── Main Canvas Container ── */}
      <div className="max-w-[1380px] mx-auto px-2.5 sm:px-5 lg:px-7 pt-2.5 sm:pt-4">

        {/* ════════════════════════════════════════════════════════════════════
            SECTION 1: HERO ("Play Like Champions" / Full-Width "gullycast")
           ════════════════════════════════════════════════════════════════════ */}
        <div className="relative z-20">
          <SnowCap variant="hero" sparkles />
          <section className="relative rounded-[24px] sm:rounded-[34px] lg:rounded-[40px] overflow-hidden bg-[#0c0e14] text-white shadow-[0_24px_60px_-15px_rgba(0,0,0,0.35)] min-h-[550px] sm:min-h-[670px] lg:min-h-[750px] flex flex-col justify-between">
            <SnowFlurries variant="landing" className="z-20" />
            <CornerFrost corner="tr" size={74} tone="light" className="z-20 hidden sm:block" />
            <CornerFrost corner="bl" size={58} tone="light" className="z-20 hidden sm:block" />

          {/* Desktop / Tablet Hero Image: Pink Virat Kohli halftone (face positioned right) */}
          <div className="hidden md:block absolute inset-0 z-0 overflow-hidden pointer-events-none">
            <Image
              src="/assets/aistudio/hero_pink_clean.png"
              alt="Play Like Champions"
              fill
              priority
              quality={82}
              sizes="(max-width: 767px) 1px, (max-width: 1380px) 100vw, 1380px"
              className="object-cover md:object-[25%_18%] lg:object-[16%_18%] xl:object-[0%_18%] scale-[1.02]"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#090b10]/85 via-[#090b10]/38 to-transparent w-[72%]" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090b10]/85 via-transparent to-[#090b10]/35" />
          </div>

          {/* Mobile Hero Image: Portrait B&W Virat Kohli with Oakley shades */}
          <div className="block md:hidden absolute inset-0 z-0 overflow-hidden pointer-events-none">
            <Image
              src="/assets/aistudio/image_de5c5bc1.png"
              alt="Play Like Champions Mobile"
              fill
              priority
              quality={82}
              sizes="(max-width: 767px) 100vw, 1px"
              className="object-cover object-[center_12%]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/50 to-black/30" />
            <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/25 to-transparent" />
          </div>

          {/* ── TOP HEADER ROW (PlayStation-style "LET'S GO CHAMP" Badge) ── */}
          <div className="relative z-30 px-4 sm:px-9 lg:px-12 pt-4 sm:pt-7 flex items-start justify-between gap-4">
            <Link
              href="/home"
              aria-label="Let's Go Champ — Enter Live Arena"
              className="inline-block hover:scale-[1.03] active:scale-[0.97] transition-transform duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-[14px]"
            >
              <PlayStationChampBadge />
            </Link>
          </div>

          {/* ── HERO CENTER CONTENT ── */}
          <div className="relative z-20 px-4 sm:px-9 lg:px-12 pt-8 sm:pt-10 pb-[112px] sm:pb-[195px] lg:pb-[240px] flex-1 flex flex-col justify-end md:justify-center">
            <div className="max-w-[600px] relative z-20">
              <h1
                className="text-[40px] sm:text-[64px] lg:text-[80px] text-white select-none"
                style={{
                  ...LANDING_SANS,
                  fontWeight: 500,
                  letterSpacing: '-0.045em',
                  lineHeight: 0.94,
                }}
              >
                Play Like
                <br />
                Champions
              </h1>

              <p
                className="text-white/90 text-[13px] sm:text-[15px] max-w-[445px] mt-3.5 sm:mt-5"
                style={{
                  ...LANDING_SANS,
                  fontWeight: 400,
                  lineHeight: 1.48,
                  letterSpacing: '-0.01em',
                }}
              >
                With real-time ball-by-ball scoring, multi-camera live streams, and seamless turf booking, Gullycast brings every local cricket match to life like a pro broadcast.
              </p>

              {/* Action Pair: White Pill "Start Streaming" + Circle "↗" */}
              <div className="mt-5 sm:mt-7 flex items-center gap-2.5">
                <Link
                  href="/home"
                  className="inline-flex items-center justify-center bg-white text-[#111318] text-[12.5px] sm:text-[13.5px] px-5 sm:px-6 py-2.5 sm:py-3 rounded-full hover:bg-neutral-100 shadow-lg active:scale-95 transition-all whitespace-nowrap"
                  style={{ ...LANDING_SANS, fontWeight: 500, letterSpacing: '-0.015em' }}
                >
                  Start Streaming
                </Link>
                <Link
                  href="/matches"
                  aria-label="Explore live matches"
                  className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-white text-[#111318] flex items-center justify-center hover:bg-neutral-100 shadow-lg active:scale-95 transition-all shrink-0"
                >
                  <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                    <path
                      d="M3.5 10.5L10.5 3.5M10.5 3.5H4.5M10.5 3.5V9.5"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </Link>
              </div>
            </div>

            {/* Registered Trademark label */}
            <div
              className="hidden sm:flex items-center gap-1 absolute left-[52%] bottom-[172px] lg:bottom-[224px] z-20 text-white/90 text-[11px]"
              style={{ ...LANDING_SANS, fontWeight: 400, letterSpacing: '-0.01em' }}
            >
              <span className="text-[10px]">®</span>
              <span>Local Cricket Broadcast</span>
            </div>
          </div>
          </section>

          {/* Full-Width Melting-Ice "gullycast" Bottom Wordmark — icicles overhang onto card below */}
          <IcedGullycastWordmark fontStyle={LANDING_SANS} />
        </div>


        {/* ════════════════════════════════════════════════════════════════════
            SECTION 2: USER'S SCREENSHOT UIs IN HANGING CARDS
           ════════════════════════════════════════════════════════════════════ */}
        <section className="relative z-10 mt-4 sm:mt-6 lg:mt-7 rounded-[24px] sm:rounded-[34px] lg:rounded-[40px] bg-white text-[#111318] border border-black/[0.05] shadow-[0_14px_40px_-24px_rgba(0,0,0,0.12)] px-4 sm:px-10 lg:px-14 pt-12 sm:pt-20 lg:pt-[108px] pb-7 sm:pb-8 overflow-hidden">
          {/* Realistic wet sheen, meltwater puddles, beads & synced splash ripples */}
          <WetCardSurface />

          {/* Header Row */}
          <div className="relative z-[3] flex flex-col md:flex-row md:items-start justify-between gap-4 sm:gap-6">
            <div>
              <div className="flex items-center gap-2 text-[9.5px] tracking-[0.16em] uppercase text-slate-400 font-medium mb-2.5 sm:mb-3">
                <span className="w-1.5 h-1.5 rounded-full bg-[#a78bfa]" />
                <span>GULLYCAST · INSIDE THE ARENA</span>
              </div>

              <h2
                className="text-[30px] sm:text-[46px] lg:text-[54px] text-[#111318]"
                style={{
                  ...LANDING_SANS,
                  fontWeight: 400,
                  letterSpacing: '-0.04em',
                  lineHeight: 1.03,
                }}
              >
                Explore the features
                <br />
                <span className="text-[#b8b4ef]">behind the broadcast.</span>
              </h2>
            </div>

            <div className="md:pt-4 max-w-[290px]">
              <p
                className="text-[12px] sm:text-[12.5px] leading-[1.55] text-slate-500"
                style={{ ...LANDING_SANS, fontWeight: 400, letterSpacing: '-0.01em' }}
              >
                Live multi-cam streaming, ball-by-ball scoring, smart turf slots, and AI commentary unified in one app.
              </p>
              <div className="mt-2.5 sm:mt-3 flex items-center gap-2 text-[9.5px] tracking-[0.16em] uppercase text-slate-400 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-[#34d399]" />
                <span>04 CORE SCREENS, ONE ARENA</span>
              </div>
            </div>
          </div>

          {/* Clothesline Suspension Wire & Hanging UI Showcase Cards */}
          <div className="relative mt-6 sm:mt-10 pb-4 sm:pb-8">
            {/* Desktop Curved Suspension Wire + Vertical Strings */}
            <svg
              viewBox="0 0 1200 125"
              fill="none"
              preserveAspectRatio="none"
              className="hidden lg:block w-full h-[96px] pointer-events-none select-none"
              aria-hidden="true"
            >
              <path
                d="M 40 28 Q 600 62 1160 28"
                stroke="#cbd5e1"
                strokeWidth="1.4"
              />
              <line x1="150" y1="36" x2="150" y2="80" stroke="#cbd5e1" strokeWidth="1.3" />
              <circle cx="150" cy="36" r="3" fill="#ffffff" stroke="#94a3b8" strokeWidth="1.2" />

              <line x1="450" y1="44" x2="450" y2="120" stroke="#cbd5e1" strokeWidth="1.3" />
              <circle cx="450" cy="44" r="3" fill="#ffffff" stroke="#94a3b8" strokeWidth="1.2" />

              <line x1="750" y1="44" x2="750" y2="92" stroke="#cbd5e1" strokeWidth="1.3" />
              <circle cx="750" cy="44" r="3" fill="#ffffff" stroke="#94a3b8" strokeWidth="1.2" />

              <line x1="1050" y1="36" x2="1050" y2="110" stroke="#cbd5e1" strokeWidth="1.3" />
              <circle cx="1050" cy="36" r="3" fill="#ffffff" stroke="#94a3b8" strokeWidth="1.2" />
            </svg>

            {/* 4 Consistent Interactive Screenshot Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-5 lg:-mt-[22px] items-stretch">
              {SHOWCASE_CARDS.map((card) => (
                <div
                  key={card.id}
                  className={`relative flex flex-col items-center ${card.lgOffsetClass}`}
                >
                  <Link
                    href={card.href}
                    aria-label={`${card.title} — ${card.subtitle}. Open screen.`}
                    className={`group relative w-full max-w-[420px] sm:max-w-none mx-auto select-none transition-transform duration-200 hover:rotate-0 hover:-translate-y-1.5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111318] rounded-[16px] block ${card.tiltClass}`}
                  >
                    {/* Top Silver Clip Tab */}
                    <div
                      className="hidden lg:flex absolute -top-3 left-1/2 -translate-x-1/2 z-20 w-7 h-3.5 rounded-t-md bg-slate-100 border border-slate-300/90 items-center justify-center shadow-xs"
                      aria-hidden="true"
                    >
                      <span className="w-2 h-2 rounded-full border border-slate-400 bg-white" />
                    </div>

                    <div className="gc-landing-light-card gc-wet-mini-card relative rounded-[16px] bg-white p-3.5 shadow-[0_14px_34px_-14px_rgba(15,23,42,0.12)] border border-slate-200/80 transition-shadow group-hover:shadow-[0_20px_42px_-14px_rgba(15,23,42,0.18)] flex flex-col">
                      {(card.id === 'broadcast' || card.id === 'arena') && (
                        <SnowCap variant="card" icicles={false} />
                      )}
                      {/* Card Lanyard Punch Slot */}
                      <div className="mx-auto w-7 h-1 rounded-full bg-slate-200 mb-2.5" aria-hidden="true" />

                      {/* Top Meta */}
                      <div className="flex items-center justify-between text-[8.5px] tracking-[0.14em] uppercase text-slate-400 font-medium">
                        <span>{card.tag}</span>
                        <span className="font-mono">{card.num}</span>
                      </div>

                      {/* Full Uncropped App UI Screenshot Preview */}
                      <div className="relative mt-2 rounded-[10px] overflow-hidden aspect-[16/10] bg-[#161c36] border border-slate-200/60 flex items-center justify-center">
                        <Image
                          src={card.img}
                          alt={`${card.title} UI Preview`}
                          fill
                          quality={82}
                          sizes="(max-width: 639px) 92vw, (max-width: 1023px) 46vw, 310px"
                          className="object-contain group-hover:scale-[1.02] transition-transform duration-300"
                        />
                      </div>

                      {/* Feature Title & Subtitle */}
                      <div className="mt-3">
                        <h3
                          className="text-[16px] text-[#111318] leading-snug"
                          style={{ ...LANDING_SANS, fontWeight: 500, letterSpacing: '-0.025em' }}
                        >
                          {card.title}
                        </h3>
                        <p
                          className="text-[11px] text-slate-500 mt-0.5"
                          style={{ ...LANDING_SANS, fontWeight: 400, letterSpacing: '-0.01em' }}
                        >
                          {card.subtitle}
                        </p>
                      </div>

                      {/* Hairline Divider & Footer Row */}
                      <div className="mt-3.5 pt-2.5 border-t border-slate-100 flex items-center justify-between">
                        <span className="text-[8.5px] font-semibold tracking-[0.14em] uppercase text-slate-500 group-hover:text-[#111318] transition-colors">
                          OPEN SCREEN
                        </span>
                        <span className="w-[22px] h-[22px] rounded-full bg-[#111318] text-white flex items-center justify-center group-hover:scale-105 transition-transform">
                          <svg width="9" height="9" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                            <path
                              d="M3.5 10.5L10.5 3.5M10.5 3.5H4.5M10.5 3.5V9.5"
                              stroke="currentColor"
                              strokeWidth="1.9"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </span>
                      </div>
                    </div>
                  </Link>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom Micro Caption */}
          <div className="mt-5 sm:mt-6 pt-4 border-t border-black/[0.04] flex flex-col sm:flex-row items-center justify-between gap-2 text-[9px] tracking-[0.16em] uppercase text-slate-400 font-medium text-center sm:text-left">
            <span>BUILT FOR LOCAL CRICKET BROADCASTING.</span>
            <span>CLICK OR TAP ANY CARD TO EXPLORE</span>
          </div>
        </section>


        {/* ════════════════════════════════════════════════════════════════════
            SECTION 3: ORIGINAL EDITORIAL BENTO — "FROM GULLY TO BROADCAST"
           ════════════════════════════════════════════════════════════════════ */}
        <section className="relative z-10 mt-4 sm:mt-7 rounded-[24px] sm:rounded-[34px] lg:rounded-[40px] bg-white text-[#111318] border border-black/[0.05] shadow-[0_14px_40px_-24px_rgba(0,0,0,0.12)] px-4 sm:px-10 lg:px-14 py-8 sm:py-12">

          {/* Editorial Intro Row */}
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 sm:pb-9 border-b border-slate-100">
            <div className="max-w-[560px]">
              <p className="text-[10px] tracking-[0.18em] uppercase text-slate-400 font-medium mb-2.5">
                GULLYCAST · MATCHDAY CULTURE
              </p>
              <h2
                className="text-[30px] sm:text-[44px] lg:text-[50px] text-[#111318]"
                style={{
                  ...LANDING_SANS,
                  fontWeight: 400,
                  letterSpacing: '-0.04em',
                  lineHeight: 1.03,
                }}
              >
                Every ball deserves
                <br />
                <span className="text-slate-400">a real broadcast.</span>
              </h2>
            </div>

            <div className="flex flex-col items-start lg:items-end gap-3.5 max-w-[360px]">
              <p
                className="text-[12.5px] sm:text-[13.5px] leading-[1.55] text-slate-500 lg:text-right"
                style={{ ...LANDING_SANS, letterSpacing: '-0.01em' }}
              >
                From floodlit box-cricket turfs to full-ground tournaments, run your match with live scoring, multi-angle streams, and instant squad highlights.
              </p>
              <div className="flex items-center gap-2.5">
                <Link
                  href="/home"
                  className="inline-flex items-center gap-1.5 bg-[#111318] text-white text-[12px] px-4 py-2 rounded-full hover:bg-neutral-800 active:scale-95 transition-all whitespace-nowrap"
                  style={{ ...LANDING_SANS, fontWeight: 500, letterSpacing: '-0.01em' }}
                >
                  Watch Live
                  <span aria-hidden="true">→</span>
                </Link>
                <Link
                  href="/turfs"
                  className="inline-flex items-center gap-1.5 border border-slate-200 text-[#111318] text-[12px] px-4 py-2 rounded-full hover:bg-slate-50 active:scale-95 transition-all whitespace-nowrap"
                  style={{ ...LANDING_SANS, fontWeight: 500, letterSpacing: '-0.01em' }}
                >
                  Book a Turf
                </Link>
              </div>
            </div>
          </div>

          {/* Original Asymmetric Cricket Bento Grid */}
          <div className="mt-6 sm:mt-8 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">

            {/* Left Feature Tile (7 cols): Mountain Stadium Panorama */}
            <Link
              href="/matches"
              className="group relative lg:col-span-7 min-h-[260px] sm:min-h-[340px] lg:min-h-[420px] rounded-[22px] sm:rounded-[28px] overflow-hidden bg-[#0e131d] block shadow-sm"
            >
              <Image
                src="/assets/aistudio/stadium_upright.png"
                alt="Matchday Stadium Atmosphere"
                fill
                quality={82}
                sizes="(max-width: 1023px) 95vw, 760px"
                className="object-cover object-center group-hover:scale-[1.035] transition-transform duration-700 ease-out"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#080b12]/90 via-[#080b12]/25 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 p-5 sm:p-7 flex items-end justify-between gap-4">
                <div>
                  <p className="text-[10px] tracking-[0.16em] uppercase text-white/70 font-medium">
                    01 · LIVE MATCH CENTER
                  </p>
                  <h3
                    className="mt-1.5 text-[22px] sm:text-[28px] text-white leading-tight"
                    style={{ ...LANDING_SANS, fontWeight: 500, letterSpacing: '-0.03em' }}
                  >
                    Big-ground energy for every squad.
                  </h3>
                  <p className="mt-1.5 text-[12.5px] sm:text-[13px] text-white/80 max-w-[420px] leading-snug">
                    Real-time score overlays, live crowd chat, and effortless sharing right from your phone.
                  </p>
                </div>
                <span className="shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white text-[#111318] flex items-center justify-center group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform">
                  <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                    <path d="M3.5 10.5L10.5 3.5M10.5 3.5H4.5M10.5 3.5V9.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </div>
            </Link>

            {/* Right Column Stack (5 cols) */}
            <div className="lg:col-span-5 flex flex-col gap-4 sm:gap-5">
              {/* Top Right: Victory Highlights */}
              <Link
                href="/home"
                className="group relative flex-1 min-h-[190px] sm:min-h-[210px] rounded-[22px] sm:rounded-[26px] overflow-hidden bg-[#0e131d] block shadow-sm"
              >
                <Image
                  src="/assets/aistudio/champions_upright.png"
                  alt="Champions Victory Moments"
                  fill
                  quality={82}
                  sizes="(max-width: 1023px) 95vw, 540px"
                  className="object-cover object-top group-hover:scale-[1.04] transition-transform duration-700 ease-out"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#080b12]/88 via-[#080b12]/20 to-transparent" />
                <div className="absolute bottom-0 inset-x-0 p-4 sm:p-5">
                  <p className="text-[9.5px] tracking-[0.16em] uppercase text-white/70 font-medium">
                    02 · HIGHLIGHTS
                  </p>
                  <h3
                    className="mt-1 text-[18px] sm:text-[20px] text-white leading-tight"
                    style={{ ...LANDING_SANS, fontWeight: 500, letterSpacing: '-0.025em' }}
                  >
                    Capture every winning moment.
                  </h3>
                </div>
              </Link>

              {/* Bottom Right Split: Crease Action + Brand-New Floodlit Turf */}
              <div className="grid grid-cols-2 gap-3.5 sm:gap-4">
                <Link
                  href="/matches"
                  className="group relative aspect-[4/3] sm:aspect-[1.22/1] rounded-[18px] sm:rounded-[22px] overflow-hidden bg-[#0e131d] block shadow-sm"
                >
                  <Image
                    src="/assets/aistudio/batting_clean.png"
                    alt="Live Batting Action"
                    fill
                    quality={82}
                    sizes="(max-width: 1023px) 48vw, 260px"
                    className="object-cover object-top group-hover:scale-[1.05] transition-transform duration-700 ease-out"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#080b12]/88 via-transparent to-transparent" />
                  <div className="absolute bottom-0 inset-x-0 p-3 sm:p-3.5">
                    <p className="text-[9px] tracking-[0.14em] uppercase text-white/70 font-medium">
                      03 · SCORING
                    </p>
                    <p
                      className="text-[13px] sm:text-[14px] text-white leading-tight mt-0.5"
                      style={{ ...LANDING_SANS, fontWeight: 500, letterSpacing: '-0.02em' }}
                    >
                      Ball-by-ball
                    </p>
                  </div>
                </Link>

                <Link
                  href="/turfs"
                  className="group relative aspect-[4/3] sm:aspect-[1.22/1] rounded-[18px] sm:rounded-[22px] overflow-hidden bg-[#0e131d] block shadow-sm"
                >
                  <Image
                    src="/assets/aistudio/night_box_cricket_turf.webp"
                    alt="Floodlit Box Cricket Turf"
                    fill
                    quality={82}
                    sizes="(max-width: 1023px) 48vw, 260px"
                    className="object-cover object-center group-hover:scale-[1.05] transition-transform duration-700 ease-out"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#080b12]/88 via-transparent to-transparent" />
                  <div className="absolute bottom-0 inset-x-0 p-3 sm:p-3.5">
                    <p className="text-[9px] tracking-[0.14em] uppercase text-white/70 font-medium">
                      04 · TURFS
                    </p>
                    <p
                      className="text-[13px] sm:text-[14px] text-white leading-tight mt-0.5"
                      style={{ ...LANDING_SANS, fontWeight: 500, letterSpacing: '-0.02em' }}
                    >
                      Night arenas
                    </p>
                  </div>
                </Link>
              </div>
            </div>
          </div>

          {/* Original Dark Broadcast Finale Strip */}
          <div className="mt-6 sm:mt-8 rounded-[22px] sm:rounded-[28px] bg-[#0b0e14] text-white px-5 sm:px-9 py-6 sm:py-8 flex flex-col md:flex-row md:items-center justify-between gap-5 overflow-hidden relative">
            <div className="relative z-10 max-w-[540px]">
              <p className="text-[9.5px] tracking-[0.18em] uppercase text-white/55 font-medium">
                GULLYCAST ARENA
              </p>
              <h3
                className="mt-1.5 text-[24px] sm:text-[32px] leading-tight text-white"
                style={{ ...LANDING_SANS, fontWeight: 500, letterSpacing: '-0.035em' }}
              >
                Ready for your next innings?
              </h3>
              <p className="mt-1.5 text-[12.5px] sm:text-[13.5px] text-white/70 leading-relaxed">
                Create your teams, launch live ball-by-ball scoring in seconds, and stream directly to your crowd.
              </p>
            </div>
            <div className="relative z-10 flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                href="/home"
                className="inline-flex items-center justify-center bg-white text-[#111318] text-[12.5px] sm:text-[13px] px-5 sm:px-6 py-2.5 sm:py-3 rounded-full hover:bg-neutral-100 active:scale-95 transition-all whitespace-nowrap"
                style={{ ...LANDING_SANS, fontWeight: 500, letterSpacing: '-0.015em' }}
              >
                Start Streaming
              </Link>
              <Link
                href="/turfs"
                className="inline-flex items-center justify-center border border-white/25 text-white text-[12.5px] sm:text-[13px] px-5 py-2.5 sm:py-3 rounded-full hover:bg-white/10 active:scale-95 transition-all whitespace-nowrap"
                style={{ ...LANDING_SANS, fontWeight: 500, letterSpacing: '-0.015em' }}
              >
                Explore Turfs
              </Link>
              <PWAInstallButton variant="dark" className="!px-5 !py-2.5 sm:!py-3 !text-[12.5px] sm:!text-[13px]" />
            </div>
          </div>
        </section>


        {/* ── MINIMAL CLEAN FOOTER ── */}
        <footer className="mt-7 sm:mt-9 px-3 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-[12px] text-[#111318]/60">
          <div className="flex items-center gap-2.5 text-center sm:text-left">
            <span className="font-semibold text-[#111318] tracking-[-0.02em]">gullycast</span>
            <span className="hidden sm:inline" aria-hidden="true">·</span>
            <span className="hidden sm:inline">Local cricket, broadcast like the pros.</span>
          </div>

          <nav className="flex flex-wrap items-center justify-center gap-4 sm:gap-6 font-medium" aria-label="Footer links">
            <Link href="/home" className="hover:text-[#111318] transition-colors">Live Arena</Link>
            <Link href="/matches" className="hover:text-[#111318] transition-colors">Matches</Link>
            <Link href="/turfs" className="hover:text-[#111318] transition-colors">Turfs</Link>
            <Link href="/chat" className="hover:text-[#111318] transition-colors">Community</Link>
            <Link href="/privacy" className="hover:text-[#111318] transition-colors">Privacy</Link>
            <Link href="/terms" className="hover:text-[#111318] transition-colors">Terms</Link>
            <Link href="/login" className="hover:text-[#111318] transition-colors">Sign in</Link>
          </nav>
        </footer>

      </div>
    </div>
  );
}
