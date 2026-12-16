'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/Icon';

export default function ChampionsLanding() {
  const router = useRouter();
  const [searchVal, setSearchVal] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchVal.trim()) {
      router.push(`/home?q=${encodeURIComponent(searchVal.trim())}`);
    } else {
      router.push('/home');
    }
  };

  return (
    <div className="min-h-screen bg-[#eaebed] text-[#0f1424] font-sans antialiased selection:bg-[#0f1424] selection:text-white pb-16">
      {/* ── Main Canvas Wrapper ── */}
      <div className="max-w-[1400px] mx-auto px-2.5 sm:px-5 lg:px-7 pt-2.5 sm:pt-4">

        {/* ── HERO CONTAINER ("Train Like Champions") ── */}
        <section className="relative rounded-[28px] sm:rounded-[40px] lg:rounded-[48px] overflow-hidden bg-[#0c101a] text-white shadow-2xl border border-black/15 min-h-[640px] sm:min-h-[720px] lg:min-h-[780px] flex flex-col justify-between">
          
          {/* Background Image: The pink image requested by the user */}
          <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
            <img
              src="/assets/aistudio/hero_pink_upright.png"
              alt="Train Like Champions"
              className="w-full h-full object-cover object-center scale-[1.03]"
            />
            {/* Cinematic Scrims & Vignettes for razor-sharp typography */}
            <div className="absolute inset-0 bg-gradient-to-r from-[#0a0d16]/95 via-[#0a0d16]/75 to-transparent sm:w-[70%]" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0a0d16]/90 via-transparent to-[#0a0d16]/40" />
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(255,20,147,0.18),transparent_60%)]" />
          </div>

          {/* ── TOP NAVIGATION ROW (inside the hero header) ── */}
          <header className="relative z-30 px-4 sm:px-8 lg:px-10 pt-4 sm:pt-6 flex items-center justify-between gap-4">
            {/* Left Nav Menu Links */}
            <nav className="hidden lg:flex items-center gap-6 xl:gap-8 text-[11.5px] xl:text-[12.5px] font-bold tracking-[0.14em] uppercase text-white/80" aria-label="Primary">
              <Link href="/matches" className="flex items-center gap-1.5 text-white hover:text-white transition-colors group">
                <span className="text-[#f43f5e] font-black group-hover:scale-110 transition-transform">PRODUCTS</span>
                <span className="text-[10px] text-white/60">▼</span>
              </Link>
              <Link href="/turfs" className="hover:text-white transition-colors">DELIVERY</Link>
              <Link href="/matches" className="hover:text-white transition-colors">PROMO</Link>
              <Link href="/chat" className="hover:text-white transition-colors">MEN</Link>
              <Link href="/home" className="hover:text-white transition-colors">WOMEN</Link>
            </nav>

            {/* Mobile Menu Toggle Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden w-10 h-10 rounded-full bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-white"
              aria-label="Toggle menu"
            >
              <span className="flex flex-col gap-1 w-4">
                <span className="w-full h-0.5 bg-white rounded-full" />
                <span className="w-full h-0.5 bg-white rounded-full" />
              </span>
            </button>

            {/* Center Circular Monogram Emblem */}
            <Link
              href="/"
              aria-label="Gullycast Monogram Home"
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-full border border-white/50 bg-white/10 backdrop-blur-md flex items-center justify-center shadow-lg hover:border-white transition-all group shrink-0"
            >
              <span className="font-anton text-base sm:text-lg tracking-wider text-white group-hover:scale-105 transition-transform flex items-center">
                GC
              </span>
            </Link>

            {/* Right Search Input + Action Icons */}
            <div className="flex items-center gap-2.5 sm:gap-3.5">
              <form onSubmit={handleSearchSubmit} className="relative hidden sm:block">
                <input
                  type="text"
                  placeholder="Search For All Items Here"
                  value={searchVal}
                  onChange={(e) => setSearchVal(e.target.value)}
                  className="w-[190px] md:w-[230px] xl:w-[260px] h-[38px] pl-4 pr-9 rounded-full bg-white/10 backdrop-blur-md border border-white/25 text-xs text-white placeholder-white/50 focus:outline-none focus:border-white/70 transition-all"
                />
                <button type="submit" aria-label="Search" className="absolute right-3 top-1/2 -translate-y-1/2 text-white/60 hover:text-white transition-colors">
                  <Icon name="search" size={14} />
                </button>
              </form>

              {/* Action Icons */}
              <Link
                href="/matches"
                aria-label="Live cameras"
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-white/80 hover:text-white transition-colors"
              >
                <Icon name="camera" size={16} />
              </Link>
              <Link
                href="/home"
                aria-label="Notifications & highlights"
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-white/80 hover:text-white transition-colors"
              >
                <Icon name="bell" size={16} />
              </Link>
            </div>
          </header>

          {/* Mobile Dropdown Nav Menu */}
          {mobileMenuOpen && (
            <div className="relative z-30 mx-4 mt-3 p-4 rounded-2xl bg-black/80 backdrop-blur-xl border border-white/15 lg:hidden flex flex-col gap-3">
              <Link href="/matches" className="text-white text-sm font-semibold py-1 border-b border-white/10" onClick={() => setMobileMenuOpen(false)}>PRODUCTS / MATCHES</Link>
              <Link href="/turfs" className="text-white text-sm font-semibold py-1 border-b border-white/10" onClick={() => setMobileMenuOpen(false)}>DELIVERY / TURFS</Link>
              <Link href="/home" className="text-white text-sm font-semibold py-1 border-b border-white/10" onClick={() => setMobileMenuOpen(false)}>PROMO / LIVE NOW</Link>
              <Link href="/chat" className="text-white text-sm font-semibold py-1 border-b border-white/10" onClick={() => setMobileMenuOpen(false)}>MEN / ARENA</Link>
              <Link href="/login" className="text-white text-sm font-semibold py-1" onClick={() => setMobileMenuOpen(false)}>SIGN IN / SIGN UP</Link>
            </div>
          )}

          {/* ── TOP-RIGHT FLOATING VIDEO CARD (lifestyle card from reference) ── */}
          <div className="absolute top-20 sm:top-24 right-4 sm:right-10 z-20 hidden md:flex items-center gap-3 p-2.5 sm:p-3 rounded-2xl backdrop-blur-xl bg-black/45 border border-white/20 max-w-[290px] shadow-2xl pointer-events-auto hover:bg-black/60 transition-colors">
            <Link href="/matches" className="relative w-16 h-12 rounded-xl overflow-hidden shrink-0 group block">
              <img
                src="/assets/aistudio/batting_upright.png"
                alt="Broadcast preview"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
              />
              <span className="absolute inset-0 flex items-center justify-center bg-black/40">
                <span className="w-6 h-6 rounded-full bg-white text-black flex items-center justify-center pl-0.5 shadow-md">
                  <Icon name="play" size={10} />
                </span>
              </span>
            </Link>
            <div className="min-w-0">
              <p className="text-[11px] leading-tight font-medium text-white/95 line-clamp-2">
                Tenvibe Offers More Than Just A Game &mdash; It&rsquo;s A Lifestyle.
              </p>
            </div>
          </div>

          {/* ── HERO CENTER/BOTTOM CONTENT ── */}
          <div className="relative z-20 px-4 sm:px-10 lg:px-14 pt-8 sm:pt-16 pb-16 sm:pb-24 flex-1 flex flex-col justify-end">
            <div className="max-w-2xl">
              {/* Massive Bold Headline: Exactly "Train Like Champions" */}
              <h1 className="text-[clamp(44px,7.8vw,100px)] font-bold tracking-tight text-white leading-[0.93] select-none">
                Train Like<br />
                Champions
              </h1>

              {/* Subheading from reference */}
              <p className="text-white/85 text-[14px] sm:text-[16px] max-w-lg leading-relaxed mt-4 sm:mt-6 font-normal">
                With world-class coaching, cutting-edge facilities, and a relentless spirit, Strikely pushes limits, sharpens skills, and ignites passion in every player.
              </p>

              {/* Button Pair: "Join Our Club Today" pill + companion circular "↗" button */}
              <div className="mt-7 sm:mt-9 flex items-center gap-3.5">
                <Link
                  href="/home"
                  className="inline-flex items-center justify-center bg-white text-black font-semibold text-[13.5px] sm:text-[14.5px] px-6 sm:px-7 py-3 sm:py-3.5 rounded-full hover:bg-slate-100 shadow-xl active:scale-95 transition-all"
                >
                  Join Our Club Today
                </Link>

                <Link
                  href="/matches"
                  aria-label="Go to club"
                  className="w-12 h-12 rounded-full bg-white text-black flex items-center justify-center font-bold text-lg hover:bg-slate-100 shadow-xl active:scale-95 transition-all shrink-0"
                >
                  ↗
                </Link>
              </div>
            </div>

            {/* Floating Pill Tags on the Right */}
            <div className="absolute right-4 sm:right-10 bottom-24 sm:bottom-28 hidden lg:flex flex-col items-end gap-2.5 z-20">
              <div className="flex items-center gap-2">
                <span className="px-3.5 py-1.5 rounded-full backdrop-blur-md bg-white/10 border border-white/20 text-[11px] font-semibold text-white/90 hover:bg-white/20 transition-colors">
                  Player Development
                </span>
                <span className="px-3.5 py-1.5 rounded-full backdrop-blur-md bg-white/10 border border-white/20 text-[11px] font-semibold text-white/90 hover:bg-white/20 transition-colors">
                  Hockey Camps
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-3.5 py-1.5 rounded-full backdrop-blur-md bg-white/10 border border-white/20 text-[11px] font-semibold text-white/90 hover:bg-white/20 transition-colors">
                  Specific Training
                </span>
                <span className="px-3.5 py-1.5 rounded-full backdrop-blur-md bg-white/10 border border-white/20 text-[11px] font-semibold text-white/90 hover:bg-white/20 transition-colors">
                  Private Coaching
                </span>
                <span className="px-3.5 py-1.5 rounded-full backdrop-blur-md bg-white/10 border border-white/20 text-[11px] font-semibold text-white/90 hover:bg-white/20 transition-colors">
                  Academy
                </span>
              </div>
            </div>

            {/* "Registered Trademark" Tag sitting right above watermark on right */}
            <div className="absolute right-6 sm:right-12 bottom-12 sm:bottom-14 text-white/60 text-[10px] sm:text-[11px] tracking-wider uppercase hidden sm:block">
              Registered Trademark ®
            </div>

            {/* Giant Watermark word across the bottom: exact replica of "strikely" */}
            <div
              aria-hidden="true"
              className="absolute bottom-0 left-4 sm:left-10 z-10 pointer-events-none select-none text-[clamp(75px,17vw,240px)] font-black tracking-tighter text-white/20 leading-none"
              style={{
                WebkitTextStroke: '1px rgba(255,255,255,0.3)',
                color: 'transparent',
              }}
            >
              strikely
            </div>
          </div>
        </section>


        {/* ── SECTION 2: "FOMO" SECTION (with Left Dock, Beveled Dashed Card & Arena Card) ── */}
        <section className="mt-12 sm:mt-16 px-2 sm:px-4">
          
          {/* Header Row: Left Dock + Giant FOMO + Subheading */}
          <div className="flex flex-col md:flex-row items-start md:items-end justify-between gap-6 pb-6">
            
            {/* Left side: Floating vertical dock + note */}
            <div className="flex items-center md:items-start gap-4">
              {/* Vertical 4-Button Floating Capsule */}
              <div className="inline-flex flex-col gap-2 p-1.5 rounded-full bg-white shadow-md border border-black/10">
                <button
                  onClick={() => router.push('/matches')}
                  aria-label="Matches tab"
                  className="w-8 h-8 rounded-full bg-[#1b56dc] text-white flex items-center justify-center shadow-sm hover:scale-105 active:scale-95 transition-transform"
                >
                  <span className="flex flex-col gap-0.5 w-3">
                    <span className="w-full h-0.5 bg-white rounded-full" />
                    <span className="w-full h-0.5 bg-white rounded-full" />
                    <span className="w-full h-0.5 bg-white rounded-full" />
                  </span>
                </button>
                <button
                  onClick={() => router.push('/chat')}
                  aria-label="Phone/Chat"
                  className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center hover:bg-slate-200 transition-colors"
                >
                  <Icon name="phone" size={13} />
                </button>
                <button
                  onClick={() => router.push('/turfs')}
                  aria-label="Schedule/Clock"
                  className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center hover:bg-slate-200 transition-colors"
                >
                  <Icon name="clock" size={13} />
                </button>
                <button
                  onClick={() => router.push('/home')}
                  aria-label="Forward arrow"
                  className="w-8 h-8 rounded-full bg-[#ea580c] text-white flex items-center justify-center shadow-sm hover:scale-105 active:scale-95 transition-transform font-bold text-xs"
                >
                  »
                </button>
              </div>

              {/* Note underneath */}
              <div className="pt-2">
                <p className="text-[12.5px] sm:text-[13px] font-semibold text-[#0f1424]/75 font-mono">
                  // You&rsquo;re missing out if you don&rsquo;t know this.
                </p>
              </div>
            </div>

            {/* Right side: Giant FOMO title + Subtitle */}
            <div className="flex flex-col items-start md:items-end w-full md:w-auto">
              <h2 className="text-[clamp(68px,11vw,140px)] font-black text-[#0f1424] leading-none tracking-tight select-none">
                FOMO
              </h2>
              <Link
                href="/turfs"
                className="text-[13.5px] sm:text-[14.5px] font-semibold text-[#0f1424] hover:text-[#1b56dc] flex items-center gap-2 transition-colors mt-2"
              >
                Fresh facilities, brand-new vibes →
              </Link>
            </div>
          </div>


          {/* ── ASYMMETRIC DUAL CARDS (Dashed Chamfered Card + Stadium Card) ── */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mt-4">
            
            {/* Card 1 (Left - Beveled/Cut-corner Dashed Border Card) */}
            <div className="lg:col-span-5 relative flex flex-col justify-between p-6 sm:p-8 bg-white/60 backdrop-blur-sm min-h-[220px] rounded-2xl shadow-sm">
              {/* SVG Custom Dashed Chamfered Border */}
              <svg className="absolute inset-0 w-full h-full pointer-events-none" preserveAspectRatio="none">
                <path
                  d="M 28 2 L calc(100% - 2) 2 L calc(100% - 2) calc(100% - 28) L calc(100% - 28) calc(100% - 2) L 2 calc(100% - 2) L 2 28 Z"
                  fill="none"
                  stroke="#0f1424"
                  strokeWidth="1.5"
                  strokeDasharray="6 6"
                  strokeOpacity="0.25"
                />
              </svg>

              {/* Text inside dashed card: EXACT replica of reference typography */}
              <div className="relative z-10 max-w-sm pt-2">
                <p className="font-anton text-[13px] sm:text-[14px] uppercase tracking-[0.06em] text-[#0f1424] leading-snug">
                  AT OLGA, WE LEVEL UP. EVERY VISIT FEELS NEW, AS WE ADD FRESH UPGRADES. DON&rsquo;T LET OTHERS TRY THEM BEFORE YOU.
                </p>
              </div>

              {/* Bottom tags */}
              <div className="relative z-10 pt-8 flex items-center justify-between text-xs">
                <Link
                  href="/turfs"
                  className="font-bold tracking-wider uppercase text-[#0f1424] hover:text-[#1b56dc] flex items-center gap-1.5 transition-colors"
                >
                  BAKETBALL →
                </Link>
                <span className="flex items-center gap-1.5 font-bold tracking-wider uppercase text-[#0f1424]/75 text-[11px]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#0f1424]/70" />
                  NEW ARENA
                </span>
              </div>
            </div>

            {/* Card 2 (Right - Stadium / Comfy Rest Area Card) */}
            <div className="lg:col-span-7 relative rounded-2xl overflow-hidden shadow-sm min-h-[240px] flex flex-col justify-between p-5 sm:p-7 group">
              {/* Background Stadium Photo */}
              <img
                src="/assets/aistudio/stadium_upright.png"
                alt="Comfy Rest Area"
                className="absolute inset-0 w-full h-full object-cover object-center group-hover:scale-[1.02] transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/40" />

              {/* Top Label */}
              <div className="relative z-10">
                <span className="font-anton text-xs sm:text-sm tracking-[0.14em] uppercase text-white/90 bg-black/30 backdrop-blur-md px-3 py-1.5 rounded-lg border border-white/20">
                  COMFY REST AREA
                </span>
              </div>

              {/* Bottom Controls Strip */}
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-6 text-white text-xs">
                <div className="flex items-center gap-4 sm:gap-6 font-bold tracking-wider uppercase">
                  <Link href="/turfs" className="hover:underline flex items-center gap-1">
                    SWIMMMING POOL →
                  </Link>
                  <span className="flex items-center gap-1.5 text-white/80 text-[11px]">
                    <span className="w-2.5 h-2.5 rounded-full bg-white/70" />
                    NEW ARENA
                  </span>
                </div>

                <Link
                  href="/turfs"
                  className="bg-[#1463e8] hover:bg-[#1255c7] text-white font-bold text-xs uppercase tracking-wider px-5 py-2.5 rounded-full shadow-lg flex items-center gap-2 active:scale-95 transition-all"
                >
                  BOOKING NOW »
                </Link>
              </div>
            </div>
          </div>


          {/* ── SECTION 3: BOTTOM CATEGORY CARDS GRID ── */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 mt-5">
            
            {/* Category Card 1: Basketball / Cricket Action */}
            <Link
              href="/matches"
              className="relative rounded-2xl overflow-hidden aspect-[4/3] group shadow-sm bg-black block"
            >
              <img
                src="/assets/aistudio/batting_upright.png"
                alt="Matches"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-white">
                <span className="font-bold text-xs uppercase tracking-wider">CRICKET MATCHES →</span>
                <span className="w-7 h-7 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center text-xs group-hover:bg-white group-hover:text-black transition-colors">↗</span>
              </div>
            </Link>

            {/* Category Card 2: Swimming Pool / Stadium */}
            <Link
              href="/turfs"
              className="relative rounded-2xl overflow-hidden aspect-[4/3] group shadow-sm bg-black block"
            >
              <img
                src="/assets/aistudio/stadium_upright.png"
                alt="Swimming pool and arena"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-white">
                <span className="font-bold text-xs uppercase tracking-wider">BOX TURFS & ARENAS →</span>
                <span className="w-7 h-7 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center text-xs group-hover:bg-white group-hover:text-black transition-colors">↗</span>
              </div>
            </Link>

            {/* Category Card 3: Champions Celebration (Rohit & Virat) */}
            <Link
              href="/chat"
              className="relative rounded-2xl overflow-hidden aspect-[4/3] group shadow-sm bg-black block sm:col-span-2 lg:col-span-1"
            >
              <img
                src="/assets/aistudio/champions_upright.png"
                alt="Champions Arena"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between text-white">
                <span className="font-bold text-xs uppercase tracking-wider">CHALLENGE ARENA →</span>
                <span className="w-7 h-7 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center text-xs group-hover:bg-white group-hover:text-black transition-colors">↗</span>
              </div>
            </Link>
          </div>
        </section>


        {/* ── FOOTER ── */}
        <footer className="mt-16 pt-10 pb-6 border-t border-black/10 px-4 sm:px-8 flex flex-col md:flex-row items-center justify-between gap-6 text-xs text-[#0f1424]/60">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full border border-black/20 flex items-center justify-center font-bold text-black text-xs">
              GC
            </div>
            <span className="font-semibold text-[#0f1424]">Gullycast Champions Edition</span>
          </div>

          <div className="flex items-center gap-6 font-semibold">
            <Link href="/matches" className="hover:text-black transition-colors">Matches</Link>
            <Link href="/turfs" className="hover:text-black transition-colors">Turfs</Link>
            <Link href="/chat" className="hover:text-black transition-colors">Arena</Link>
            <Link href="/login" className="hover:text-black transition-colors">Sign in</Link>
          </div>

          <p>© 2026 Gullycast. All rights reserved.</p>
        </footer>

      </div>
    </div>
  );
}
