'use client';

import { useEffect, useState, useRef } from 'react';
import { usePathname } from 'next/navigation';

export default function PageLoader() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const [isOut, setIsOut] = useState(false);
  const isFirstMount = useRef(true);

  // Never show a loading screen on initial app launch — go straight to the splash screen.
  // Only show a brief transition loader during subsequent in-app route changes.
  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }

    if (
      typeof document !== 'undefined' &&
      (document.documentElement.dataset.gcSplashBoot || document.querySelector('.gc-sp'))
    ) {
      return;
    }

    setVisible(true);
    setIsOut(false);

    const timer = setTimeout(() => {
      setIsOut(true);
      setTimeout(() => setVisible(false), 320);
    }, 320);

    return () => clearTimeout(timer);
  }, [pathname]);

  if (!visible) return null;

  return (
    <div
      className={`gc-loader ${isOut ? 'is-out' : ''}`}
      aria-hidden={isOut}
      role="status"
      aria-label="Loading Gullycast"
    >
      <div className="gc-load">
        <div className="gc-load__pitch" aria-hidden="true">
          <span className="gc-load__ball" />
          <span className="gc-load__stumps">
            <i /><i /><i /><b /><b />
          </span>
        </div>
        <p className="gc-load__text">Gullycast</p>
        <small className="gc-load__sub">Live local cricket</small>
      </div>
    </div>
  );
}
