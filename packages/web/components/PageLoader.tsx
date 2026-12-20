'use client';

import { useEffect, useState, useRef } from 'react';
import { usePathname } from 'next/navigation';

export default function PageLoader() {
  const pathname = usePathname();
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(true);
  const [isOut, setIsOut] = useState(false);
  const isFirstMount = useRef(true);

  // Initial site mount — quick crisp reveal so preview and first load never stall
  useEffect(() => {
    setMounted(true);
    const timer = setTimeout(() => {
      setIsOut(true);
      setTimeout(() => setVisible(false), 320);
    }, 350);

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
