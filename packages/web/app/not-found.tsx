import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#07070e] text-white flex flex-col items-center justify-center gap-6 px-4 text-center">
      <div className="w-20 h-20 rounded-3xl bg-green-500/10 border border-green-500/20 flex items-center justify-center">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="1.5">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="8" x2="12" y2="12" />
          <line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
      </div>

      <div className="flex flex-col gap-2">
        <h1 className="text-5xl font-black text-white">404</h1>
        <p className="text-zinc-400 text-lg font-medium">Page not found</p>
        <p className="text-zinc-600 text-sm max-w-xs">
          Yeh page exist nahi karta. Shayad link galat hai ya page delete ho gaya.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-3">
        <Link
          href="/"
          className="flex items-center gap-2 bg-green-500/10 hover:bg-green-500/20 border border-green-500/20 text-green-400 font-semibold px-5 py-2.5 rounded-xl transition-colors text-sm"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            <polyline points="9 22 9 12 15 12 15 22" />
          </svg>
          Home pe jao
        </Link>
        <Link
          href="/login"
          className="flex items-center gap-2 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-zinc-400 font-semibold px-5 py-2.5 rounded-xl transition-colors text-sm"
        >
          Login
        </Link>
      </div>
    </div>
  );
}
