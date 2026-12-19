'use client';

import { useEffect, useState, useRef } from 'react';
import { usePathname } from 'next/navigation';

export default function PageLoader() {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(true);
  const [isOut, setIsOut] = useState(false);
  const isFirstMount = useRef(true);

  // Initial site mount — hold for ~1.2s for one complete cricket bowl-out cycle
  useEffect(() => {
    setMounted(true);
    const timer = setTimeout(() => {
      setIsOut(true);
      setTimeout(() => setVisible(false), 420);
    }, 1200);

    return () => clearTimeout(timer);
  }, []);

  // When pathname changes (route navigation), brief ~450ms smooth transition
  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }

    setVisible(true);
    setIsOut(false);

    const timer = setTimeout(() => {
      setIsOut(true);
      setTimeout(() => setVisible(false), 380);
    }, 450);

    return () => clearTimeout(timer);
  }, [pathname]);

  if (!mounted || !visible) return null;

  return (
    <div
      className={`gc-loader ${isOut ? 'is-out' : ''}`}
      aria-hidden={isOut}
      role="status"
      aria-label="Loading Gullycast"
    >
      <div className="gc-load">
        <img
          src="/gullycast-icon.webp"
          alt="Gullycast"
          width={64}
          height={64}
          className="w-16 h-16 rounded-[16px] object-cover ring-1 ring-white/20 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.65)] mb-2"
        />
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
