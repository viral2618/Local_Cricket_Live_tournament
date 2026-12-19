'use client';

import { useState } from 'react';
import { usePWAInstall } from '@/hooks/usePWAInstall';

/**
 * Compact in-app PWA Install button suitable for headers, footers, or settings rows.
 * Hides automatically when already running as an installed standalone PWA.
 */
export function PWAInstallButton({
  className = '',
  variant = 'light',
}: {
  className?: string;
  variant?: 'light' | 'dark';
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) return null;

  const btnStyle =
    variant === 'dark'
      ? 'bg-white text-[#141f39] hover:bg-neutral-100 border border-white/20'
      : 'bg-[#141f39] text-white hover:bg-[#1e2d52] border border-black/10';

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11.5px] font-medium shadow-sm active:scale-95 transition-all whitespace-nowrap cursor-pointer ${btnStyle} ${className}`}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
        </svg>
        <span>Install App</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[9500] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install Gullycast on iOS"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-[340px] rounded-2xl bg-[#141f39] text-white border border-white/15 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <img
                src="/gullycast-icon.webp"
                alt="Gullycast"
                width={42}
                height={42}
                className="w-[42px] h-[42px] rounded-xl shrink-0 object-cover ring-1 ring-white/20 shadow-md"
              />
              <div>
                <h3 className="text-[15px] font-semibold leading-tight">Install Gullycast</h3>
                <p className="text-[12px] text-slate-300 mt-0.5">Add to your iPhone / iPad home screen</p>
              </div>
            </div>

            <ol className="mt-4 space-y-2.5 text-[12.5px] text-slate-200 leading-snug">
              <li className="flex gap-2.5">
                <span className="w-5 h-5 rounded-full bg-white/10 text-white text-[11px] font-semibold flex items-center justify-center shrink-0">1</span>
                <span>Tap the <strong>Share</strong> button in Safari&rsquo;s toolbar.</span>
              </li>
              <li className="flex gap-2.5">
                <span className="w-5 h-5 rounded-full bg-white/10 text-white text-[11px] font-semibold flex items-center justify-center shrink-0">2</span>
                <span>Scroll down and tap <strong>Add to Home Screen</strong>.</span>
              </li>
              <li className="flex gap-2.5">
                <span className="w-5 h-5 rounded-full bg-white/10 text-white text-[11px] font-semibold flex items-center justify-center shrink-0">3</span>
                <span>Tap <strong>Add</strong> to launch Gullycast full-screen.</span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full rounded-full bg-white text-[#141f39] py-2 text-[12.5px] font-semibold hover:bg-neutral-100 transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
