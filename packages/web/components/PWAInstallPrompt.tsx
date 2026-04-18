'use client';
import { useEffect, useState } from 'react';

const SESSION_KEY = 'pwa_prompt_dismissed';

function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isInStandaloneMode() {
  return ('standalone' in window.navigator && (window.navigator as any).standalone) ||
    window.matchMedia('(display-mode: standalone)').matches;
}

export default function PWAInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [show, setShow] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    // Already installed or dismissed this session
    if (sessionStorage.getItem(SESSION_KEY)) return;
    if (isInStandaloneMode()) return;

    const ios = isIOS();
    setIos(ios);

    if (ios) {
      // Safari iOS — no beforeinstallprompt, show manual instructions
      setShow(true);
      return;
    }

    // Chrome / Android / Edge — wait for browser event
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShow(true);
    };
    window.addEventListener('beforeinstallprompt', handler);

    // Fallback: if event doesn't fire in 3s, show anyway (some browsers delay it)
    const timer = setTimeout(() => {
      if (!sessionStorage.getItem(SESSION_KEY)) setShow(true);
    }, 3000);

    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      clearTimeout(timer);
    };
  }, []);

  function dismiss() {
    sessionStorage.setItem(SESSION_KEY, '1');
    setShow(false);
  }

  async function install() {
    if (!deferredPrompt) { dismiss(); return; }
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') sessionStorage.setItem(SESSION_KEY, '1');
    setShow(false);
    setDeferredPrompt(null);
  }

  if (!show) return null;

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[9999] w-[calc(100%-2rem)] max-w-sm">
      <div className="relative flex flex-col gap-3 bg-[#0f1a0f] border border-green-500/30 rounded-2xl px-4 py-4 shadow-2xl shadow-black/60 backdrop-blur-xl">
        <div className="absolute inset-0 rounded-2xl bg-green-500/5 pointer-events-none" />

        {/* Header row */}
        <div className="relative flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-green-500/15 border border-green-500/20 flex items-center justify-center flex-shrink-0">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2">
              <path d="M12 2L2 7l10 5 10-5-10-5z" /><path d="M2 17l10 5 10-5" /><path d="M2 12l10 5 10-5" />
            </svg>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-white font-semibold text-sm leading-tight">CricketLive Install Karo</p>
            <p className="text-zinc-400 text-xs mt-0.5 leading-tight">Home screen pe add karo — faster access</p>
          </div>
          <button onClick={dismiss} className="flex-shrink-0 w-6 h-6 flex items-center justify-center text-zinc-600 hover:text-zinc-300 transition-colors" aria-label="Close">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        </div>

        {/* iOS Safari instructions */}
        {ios ? (
          <div className="relative flex flex-col gap-2 bg-white/[0.04] border border-white/[0.08] rounded-xl px-3 py-2.5">
            <p className="text-zinc-300 text-xs font-semibold">Safari mein install karne ke liye:</p>
            <div className="flex items-center gap-2 text-zinc-400 text-xs">
              <span className="text-green-400 font-bold">1.</span>
              <span>Neeche Share button tap karo</span>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
            </div>
            <div className="flex items-center gap-2 text-zinc-400 text-xs">
              <span className="text-green-400 font-bold">2.</span>
              <span>"Add to Home Screen" select karo</span>
            </div>
          </div>
        ) : (
          <button
            onClick={install}
            className="relative w-full bg-green-500 hover:bg-green-400 active:bg-green-600 text-white text-sm font-bold py-2.5 rounded-xl transition-colors"
          >
            📲 Install App
          </button>
        )}
      </div>
    </div>
  );
}
