'use client';
import { useEffect, useRef, useState } from 'react';

/* IntersectionObserver hook — fires once, then lets go */
export function useInView<T extends HTMLElement = HTMLDivElement>(threshold = 0.2) {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setInView(true); return; }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) { setInView(true); io.disconnect(); }
      },
      { threshold, rootMargin: '0px 0px -36px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);

  return { ref, inView };
}

/* Scroll reveal wrapper — children rise 20px into place the first time
   the block enters the viewport. Delay staggers siblings. */
export function Reveal({ children, delay = 0, className = '' }: {
  children: React.ReactNode; delay?: number; className?: string;
}) {
  const { ref, inView } = useInView(0.12);
  return (
    <div
      ref={ref}
      className={`gc-reveal ${inView ? 'is-in' : ''} ${className}`}
      style={{ '--gc-reveal-d': `${delay}ms` } as React.CSSProperties}
    >
      {children}
    </div>
  );
}
