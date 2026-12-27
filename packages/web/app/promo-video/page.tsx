'use client';

import { useState } from 'react';
import Link from 'next/link';

const VIDEO_SRC = '/gullycast-promo-reel.mp4?v=2';

export default function PromoVideoPage() {
  const [downloading, setDownloading] = useState(false);
  const [status, setStatus] = useState('');

  async function handleDownload() {
    setDownloading(true);
    setStatus('');
    try {
      const res = await fetch(VIDEO_SRC, { cache: 'no-store' });
      if (!res.ok) throw new Error('Could not load video file');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'gullycast-promo-reel-v2.mp4';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setStatus('Download started!');
    } catch {
      setStatus('Use the 3-dot menu on the video player below and tap Download.');
    } finally {
      setDownloading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#1a2140] text-[#f1eee4] flex flex-col items-center px-4 py-8">
      <div className="w-full max-w-md flex flex-col gap-5">
        <div className="flex items-center justify-between border-b border-[#f1eee4]/15 pb-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/gullycast-icon.png"
              alt="GullyCast"
              className="w-7 h-7 rounded-lg border border-[#f3c53a]/40"
            />
            <span className="font-mono text-sm font-bold tracking-widest text-[#f1eee4]">
              GULLYCAST
            </span>
          </div>
          <Link
            href="/"
            className="text-xs font-semibold text-[#c3c6d8] hover:text-[#f3c53a] transition-colors"
          >
            ← Back to app
          </Link>
        </div>

        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#e8452c]/20 border border-[#ff9c8a]/35 text-[10.5px] font-mono font-bold tracking-wider text-[#ff9c8a]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#e8452c]" />
            REAL APP UI EDITION
          </span>
          <h1 className="text-2xl font-bold tracking-tight mt-2.5 text-[#f1eee4]">
            GullyCast Promo Reel (9:16)
          </h1>
          <p className="text-sm text-[#c3c6d8] mt-1">
            28s · 720×1280 · H.264 MP4 with audio (2.6 MB)
          </p>
        </div>

        <div className="rounded-2xl overflow-hidden border border-[#f1eee4]/20 bg-[#10152b] shadow-[0_24px_60px_rgba(0,0,0,0.55)]">
          <video
            src={VIDEO_SRC}
            controls
            playsInline
            preload="metadata"
            className="w-full aspect-[9/16] bg-[#10152b] block"
          />
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            className="w-full min-h-[48px] rounded-xl bg-[#f3c53a] hover:bg-[#f7d45f] text-[#151b34] font-bold text-sm tracking-wide transition-colors disabled:opacity-50 cursor-pointer"
          >
            {downloading ? 'Preparing download…' : 'Download MP4'}
          </button>
          <a
            href={VIDEO_SRC}
            download="gullycast-promo-reel-v2.mp4"
            className="w-full min-h-[44px] rounded-xl border border-[#f1eee4]/20 bg-[#232c52] hover:bg-[#2d3865] text-[#f1eee4] font-semibold text-xs flex items-center justify-center transition-colors"
          >
            Direct MP4 Link
          </a>
          {status && (
            <p className="text-xs text-center text-[#c3c6d8]">{status}</p>
          )}
        </div>
      </div>
    </main>
  );
}
