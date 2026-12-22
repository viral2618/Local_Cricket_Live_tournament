'use client';

import { useEffect, useState } from 'react';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { Icon } from './Icon';
import { Button } from './Ui';

const DISMISS_KEY = 'pwa_prompt_dismissed';

export default function PWAInstallPrompt() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(DISMISS_KEY)) return;
    } catch { /* ignore */ }
    setDismissed(false);
  }, []);

  function close() {
    try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch { /* ignore */ }
    setDismissed(true);
  }

  if (isInstalled || dismissed || (!isInstallable && !isIOS)) return null;

  return (
    <div
      className="fixed bottom-[92px] lg:bottom-5 left-4 right-4 z-[9000] sm:left-auto sm:right-5 sm:w-[370px] rounded-[16px] border border-[var(--gc-border-strong)] bg-[var(--gc-raised)] p-4"
      style={{ boxShadow: '0 12px 30px rgba(0,0,0,.45)' }}
      role="dialog"
      aria-label="Install Gullycast"
    >
      <div className="flex items-start gap-3">
        <img
          src="/gullycast-icon.webp"
          alt="Gullycast"
          width={42}
          height={42}
          className="w-[42px] h-[42px] shrink-0 rounded-[11px] object-cover ring-1 ring-white/20 shadow-md"
        />
        <div className="flex-1 min-w-0">
          <p className="text-[14px] font-bold">Install Gullycast</p>
          {isIOS ? (
            <>
              <p className="text-[12.5px] text-[var(--gc-text-2)] mt-0.5 leading-[1.4]">
                Add it to your home screen for full-screen live cricket.
              </p>
              <ol className="mt-2.5 flex flex-col gap-1.5">
                {['Tap Share in Safari toolbar', 'Choose "Add to Home Screen"', 'Tap Add to launch like an app'].map((step, i) => (
                  <li key={step} className="flex gap-2 text-[12px] text-[var(--gc-text-2)]">
                    <span className="shrink-0 w-[17px] h-[17px] grid place-items-center rounded-full border border-[var(--gc-border-strong)] text-[10px] text-[var(--gc-text-3)]">{i + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
              <div className="mt-3">
                <Button size="sm" variant="secondary" onClick={close}>Not now</Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-[12.5px] text-[var(--gc-text-2)] mt-0.5 leading-[1.4]">
                Faster launch, no browser bar, and quick access to live matches &amp; turfs.
              </p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={() => { void install(); close(); }}>Install app</Button>
                <Button size="sm" variant="secondary" onClick={close}>Not now</Button>
              </div>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="shrink-0 w-7 h-7 grid place-items-center rounded-[8px] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] hover:bg-[var(--gc-sunken)]"
        >
          <Icon name="x" size={15} />
        </button>
      </div>
    </div>
  );
}
