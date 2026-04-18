'use client';
import { useEffect, useState } from 'react';

const SESSION_KEY = 'pwa_prompt_dismissed';

export default function PWAInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem(SESSION_KEY)) return;

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShow(true);
    };

    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  function dismiss() {
    sessionStorage.setItem(SESSION_KEY, '1');
    setShow(false);
  }

  async function install() {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') sessionStorage.setItem(SESSION_KEY, '1');
    setShow(false);
    setDeferredPrompt(null);
  }

  if (!show) return null;

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[9999] w-[calc(100%-2rem)] max-w-sm">
      <div className="relative flex items-center gap-3 bg-[#0f1a0f] border border-green-500/30 rounded-2xl px-4 py-3.5 shadow-2xl shadow-black/60 backdrop-blur-xl">
        <div className="absolute inset-0 rounded-2xl bg-green-500/5 pointer-events-none" />

        <div className="w-10 h-10 rounded-xl bg-green-500/15 border border-green-500/20 flex items-center justify-center flex-shrink-0">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2">
            <path d="M12 2L2 7l10 5 10-5-10-5z" /><path d="M2 17l10 5 10-5" /><path d="M2 12l10 5 10-5" />
          </svg>
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-white font-semibold text-sm leading-tight">App Install Karo</p>
          <p className="text-zinc-400 text-xs mt-0.5 leading-tight">Home screen pe add karo — faster access</p>
        </div>

        <button
          onClick={install}
          className="flex-shrink-0 bg-green-500 hover:bg-green-400 text-white text-xs font-bold px-3 py-1.5 rounded-xl transition-colors"
        >
          Install
        </button>

        <button
          onClick={dismiss}
          className="flex-shrink-0 w-6 h-6 flex items-center justify-center text-zinc-600 hover:text-zinc-300 transition-colors"
          aria-label="Close"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}
