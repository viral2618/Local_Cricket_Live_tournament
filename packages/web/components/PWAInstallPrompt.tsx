'use client';

import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { Button } from './Ui';

const DISMISS_KEY = 'pwa_prompt_dismissed';

export default function PWAInstallPrompt() {
  const [deferred, setDeferred] = useState<{ prompt: () => void } | null>(null);
  const [ios, setIos] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(DISMISS_KEY)) return;
    } catch { /* ignore */ }

    const isApple =
      typeof navigator !== 'undefined' &&
      /iphone|ipad|ipod/i.test(navigator.userAgent) &&
      !('MSStream' in window);

    if (isApple) { setIos(true); setShow(true); return; }

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as unknown as { prompt: () => void });
      setShow(true);
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    const t = setTimeout(() => setShow((s) => s), 6000); // Android banner fallback
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); clearTimeout(t); };
  }, []);

  function close() {
    try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch { /* ignore */ }
    setShow(false);
  }

  if (!show) return null;

  if (ios) {
    return (
      <div
        className="fixed bottom-4 left-4 right-4 z-[9000] sm:left-auto sm:w-[380px] rounded-[12px] border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] p-4"
        style={{ boxShadow: '0 8px 24px rgba(0,0,0,.42)' }}
        role="dialog"
        aria-label="Install Gullycast on iPhone"
      >
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 shrink-0 rounded-[10px] grid place-items-center bg-[var(--gc-brand-tint)] text-[var(--gc-brand)] border border-[var(--gc-brand)]">
            <Icon name="install" size={18} />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-[14px] font-bold">Install Gullycast</p>
            <p className="text-[13px] text-[var(--gc-text-2)] mt-0.5 leading-[1.4]">
              Add it to your home screen for quicker access.
            </p>

            <ol className="mt-3 flex flex-col gap-2">
              {['Tap the Share button at the bottom', 'Choose "Add to Home Screen"', 'Tap Add. Gullycast opens like an app.'].map((step, i) => (
                <li key={step} className="flex gap-2.5 text-[13px] text-[var(--gc-text-2)]">
                  <span className="gc-label shrink-0 w-[18px] h-[18px] grid place-items-center rounded-full border border-[var(--gc-border-strong)] text-[var(--gc-text-3)]">{i + 1}</span>
                  <span className="leading-[1.4]">{step}</span>
                </li>
              ))}
            </ol>

            <div className="mt-4 flex gap-2">
              <Button size="sm" variant="secondary" onClick={close}>Not now</Button>
            </div>
          </div>
          <button onClick={close} aria-label="Close" className="shrink-0 w-8 h-8 grid place-items-center rounded-[8px] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] hover:bg-[var(--gc-sunken)]">
            <Icon name="x" size={16} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed bottom-4 left-4 right-4 z-[9000] sm:left-auto sm:w-[380px] rounded-[12px] border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] p-4"
      style={{ boxShadow: '0 8px 24px rgba(0,0,0,.42)' }}
      role="dialog"
      aria-label="Install Gullycast"
    >
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 shrink-0 rounded-[10px] grid place-items-center bg-[var(--gc-brand-tint)] text-[var(--gc-brand)] border border-[var(--gc-brand)]">
          <Icon name="install" size={18} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[14px] font-bold">Install Gullycast</p>
          <p className="text-[13px] text-[var(--gc-text-2)] mt-0.5 leading-[1.4]">
            Add it to your home screen. Faster launch, no browser bar, and it works on a slow connection.
          </p>
          <div className="mt-3 flex gap-2">
            {deferred && (
              <Button size="sm" onClick={() => { deferred.prompt(); close(); }}>Install app</Button>
            )}
            <Button size="sm" variant="secondary" onClick={close}>Not now</Button>
          </div>
        </div>
        <button onClick={close} aria-label="Close" className="shrink-0 w-8 h-8 grid place-items-center rounded-[8px] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] hover:bg-[var(--gc-sunken)]">
          <Icon name="x" size={16} />
        </button>
      </div>
    </div>
  );
}
