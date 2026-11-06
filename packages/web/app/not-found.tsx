'use client';
import Link from 'next/link';
import { Wordmark } from '@/components/Icon';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#151210] text-[#f3ece0] flex flex-col items-center justify-center px-5 py-12 overflow-hidden">

      {/* grid texture, 2.5% */}
      <div
        className="fixed inset-0 opacity-[0.025] pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      <div className="relative z-10 flex flex-col items-center gap-7 text-center max-w-md">

        {/* brand mark — pinned to the chalk file, this ground never changes theme */}
        <Wordmark height={26} variant="dark" />

        {/* cricket ball, flat Leather Red with a stitched seam */}
        <svg width="112" height="112" viewBox="0 0 100 100" fill="none" role="img"
          aria-label="A cricket ball resting beside the stumps">
          <ellipse cx="50" cy="92" rx="34" ry="5" fill="#3a332d" opacity=".5" />
          <circle cx="50" cy="48" r="26" fill="#c2462f" stroke="#8e2a22" strokeWidth="2" />
          <path d="M40 26c5 6 5 38 0 44" stroke="#f8f4ec" strokeWidth="2" strokeLinecap="round" opacity=".85" />
          <path d="M60 26c-5 6-5 38 0 44" stroke="#f8f4ec" strokeWidth="2" strokeLinecap="round" opacity=".85" />
          <path d="M41.5 32l-3-2.5M38.5 40H35M41.5 48l-3 2.5M58.5 32l3-2.5M61.5 40H65M58.5 48l3 2.5"
            stroke="#f8f4ec" strokeWidth="1.8" strokeLinecap="round" opacity=".7" />
          {/* stumps behind */}
          <g stroke="#8b8073" strokeWidth="4" strokeLinecap="round">
            <path d="M78 90V62" />
            <path d="M88 90V62" />
            <path d="M98 90V62" />
            <path d="M74 59h28" strokeWidth="3" />
          </g>
          <path d="M6 90h62" stroke="#3a332d" strokeWidth="2.5" strokeLinecap="round" />
        </svg>

        {/* 404 numeral — condensed display, cream, chalk underline */}
        <div className="gc-chalk">
          <span className="font-black leading-none tracking-tight text-[#f3ece0] select-none"
            style={{ fontSize: 'clamp(88px, 18vw, 140px)', fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}>
            404
          </span>
        </div>

        <div className="flex flex-col gap-2 -mt-3">
          <h1 className="text-2xl sm:text-3xl font-bold text-[#f3ece0]">This page is out of the ground</h1>
          <p className="text-[#8b8073] text-sm sm:text-base max-w-sm leading-relaxed">
            The page you were looking for is not here.
            The link may be wrong, or the page may have been moved.
          </p>
        </div>

        <div className="gc-stitch" style={{ maxWidth: 180 }} />

        <div className="flex flex-col sm:flex-row items-center gap-3 w-full max-w-sm">
          <Link
            href="/"
            className="w-full sm:w-auto flex items-center justify-center gap-2 bg-[#a93a26] hover:bg-[#8e2a22] text-[#fff8f2] font-bold px-6 min-h-[44px] rounded-[10px] transition-colors duration-200 text-sm"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 10.5 12 3l9 7.5" />
              <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
            </svg>
            Go to home
          </Link>

          <Link
            href="/login"
            className="w-full sm:w-auto flex items-center justify-center gap-2 bg-[#1f1b18] hover:bg-[#28231f] border border-[#4c4239] text-[#b8ac9c] font-semibold px-6 min-h-[44px] rounded-[10px] transition-colors duration-200 text-sm"
          >
            Browse matches
          </Link>
        </div>

        <div className="flex items-center gap-2 text-[#8b8073] text-xs border border-[#3a332d] rounded-full px-4 py-2 bg-[#191512]">
          <span className="text-[#4f8a5b]">&#9679;</span>
          The umpire has given him out and there is no review.
        </div>
      </div>
    </div>
  );
}
