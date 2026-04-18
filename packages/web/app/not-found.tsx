'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';

export default function NotFound() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  return (
    <div className="min-h-screen bg-[#07070e] text-white flex flex-col items-center justify-center px-4 overflow-hidden relative">

      {/* ── Ambient blobs ── */}
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute -top-40 -left-40 w-[600px] h-[600px] rounded-full bg-green-600/[0.07] blur-[140px]" />
        <div className="absolute -bottom-40 -right-40 w-[500px] h-[500px] rounded-full bg-emerald-500/[0.05] blur-[120px]" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] rounded-full bg-green-900/[0.12] blur-[100px]" />
      </div>

      {/* ── Grid pattern ── */}
      <div
        className="fixed inset-0 opacity-[0.025] pointer-events-none"
        style={{ backgroundImage: 'linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)', backgroundSize: '40px 40px' }}
      />

      <div
        className={`relative z-10 flex flex-col items-center gap-8 text-center transition-all duration-700 ${mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'}`}
      >
        {/* ── Cricket Ball ── */}
        <div className="relative flex items-center justify-center">
          {/* Outer glow ring */}
          <div className="absolute w-40 h-40 rounded-full bg-green-500/10 animate-ping" style={{ animationDuration: '2.5s' }} />
          <div className="absolute w-32 h-32 rounded-full bg-green-500/10 blur-xl" />

          {/* Ball */}
          <div className="relative w-28 h-28 rounded-full bg-gradient-to-br from-red-600 via-red-700 to-red-900 shadow-2xl shadow-red-900/60 flex items-center justify-center animate-[float_3s_ease-in-out_infinite]">
            {/* Seam lines */}
            <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100" fill="none">
              <path d="M 20 50 Q 35 20 50 50 Q 65 80 80 50" stroke="white" strokeWidth="2.5" strokeOpacity="0.35" fill="none" />
              <path d="M 20 50 Q 35 80 50 50 Q 65 20 80 50" stroke="white" strokeWidth="2.5" strokeOpacity="0.35" fill="none" />
              {/* Stitch dots */}
              {[28,34,40,60,66,72].map((x, i) => (
                <circle key={i} cx={x} cy={i < 3 ? 50 - (i === 1 ? 12 : 6) : 50 + (i === 4 ? 12 : 6)} r="1.5" fill="white" fillOpacity="0.4" />
              ))}
            </svg>
            {/* Shine */}
            <div className="absolute top-3 left-4 w-6 h-3 rounded-full bg-white/20 blur-sm rotate-[-30deg]" />
          </div>
        </div>

        {/* ── 404 Number ── */}
        <div className="flex flex-col items-center gap-1">
          <div className="relative">
            <span className="text-[120px] sm:text-[160px] font-black leading-none tracking-tighter text-transparent bg-clip-text bg-gradient-to-b from-white/90 via-white/40 to-white/5 select-none">
              404
            </span>
            {/* Green underline glow */}
            <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-3/4 h-1 bg-gradient-to-r from-transparent via-green-500 to-transparent rounded-full blur-sm" />
          </div>
        </div>

        {/* ── Message ── */}
        <div className="flex flex-col gap-2 -mt-4">
          <h1 className="text-2xl sm:text-3xl font-black text-white">Yeh page toh out ho gaya! 🏏</h1>
          <p className="text-zinc-500 text-sm sm:text-base max-w-sm leading-relaxed">
            Jis page ko dhundh rahe ho woh exist nahi karta.<br />
            Shayad link galat hai ya page delete ho gaya.
          </p>
        </div>

        {/* ── Quick Links ── */}
        <div className="flex flex-col sm:flex-row items-center gap-3 w-full max-w-sm">
          <Link
            href="/"
            className="group w-full sm:w-auto flex items-center justify-center gap-2 bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-400 hover:to-emerald-400 text-white font-bold px-6 py-3 rounded-2xl shadow-xl shadow-green-500/25 hover:shadow-green-500/40 transition-all duration-200 hover:scale-[1.02] active:scale-[0.98] text-sm"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
            Home
            <svg className="group-hover:translate-x-0.5 transition-transform" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="m9 18 6-6-6-6" />
            </svg>
          </Link>

          <Link
            href="/login"
            className="w-full sm:w-auto flex items-center justify-center gap-2 bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] hover:border-white/[0.15] text-zinc-300 font-semibold px-6 py-3 rounded-2xl transition-all duration-200 text-sm"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
              <polyline points="10 17 15 12 10 7" />
              <line x1="15" y1="12" x2="3" y2="12" />
            </svg>
            Login
          </Link>
        </div>

        {/* ── Fun cricket stat ── */}
        <div className="flex items-center gap-2 text-zinc-700 text-xs border border-white/[0.05] rounded-full px-4 py-2 bg-white/[0.02]">
          <span className="text-green-600">●</span>
          Error 404 — Umpire ne out diya, koi review nahi milega 😄
        </div>
      </div>

      <style jsx global>{`
        @keyframes float {
          0%, 100% { transform: translateY(0px) rotate(-5deg); }
          50% { transform: translateY(-14px) rotate(5deg); }
        }
      `}</style>
    </div>
  );
}
