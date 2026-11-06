'use client';
/* Landing navigation — sticky graphite bar, in-page anchors scroll smoothly,
   mobile opens a full-screen sheet. Every href is an existing route. */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, Wordmark } from '@/components/Icon';

type NavItem = { label: string; href: string };

const LINKS: NavItem[] = [
  { label: 'Live', href: '/home' },
  { label: 'Matches', href: '/matches' },
  { label: 'Turfs', href: '/turfs' },
  { label: 'Highlights', href: '#highlights' },
];

const closeSheet = (open: boolean) => {
  if (typeof document === 'undefined') return;
  document.body.style.overflow = open ? 'hidden' : '';
};

export default function LandingNav() {
  const [open, setOpen] = useState(false);
  const closeBtn = useRef<HTMLButtonElement>(null);

  /* body scroll lock while the sheet is up */
  useEffect(() => {
    closeSheet(open);
    return () => closeSheet(false);
  }, [open]);

  /* focus the close button on open, Escape closes */
  useEffect(() => {
    if (!open) return;
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const onAnchor = useCallback((href: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!href.startsWith('#')) return;
    e.preventDefault();
    setOpen(false);
    const reduced = typeof window !== 'undefined'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(href.slice(1))?.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    });
  }, []);

  const renderLinks = (sheet: boolean) =>
    LINKS.map((l) => {
      const cls = sheet ? 'gcl-sheet__link' : 'gcl-nav__link';
      if (l.href.startsWith('#')) {
        return (
          <a key={l.label} href={l.href} className={cls} onClick={onAnchor(l.href)}>
            {l.label}
            {sheet && <Icon name="chevR" size={18} />}
          </a>
        );
      }
      return (
        <Link key={l.label} href={l.href} className={cls} onClick={() => setOpen(false)}>
          {l.label}
          {sheet && <Icon name="chevR" size={18} />}
        </Link>
      );
    });

  return (
    <header className="gcl-nav">
      <div className="gcl-container gcl-nav__inner">
        <Link href="/" aria-label="GullyCast home">
          {/* landing is dusk at every turn of the theme dial, so pin the chalk file */}
          <Wordmark size="md" variant="dark" priority />
        </Link>

        <nav className="hidden lg:flex items-center gap-7" aria-label="Primary">
          {renderLinks(false)}
        </nav>

        <span className="grow" />

        <Link href="/login" className="gcl-nav__signin">
          Sign in
        </Link>
        <Link href="/home" className="gcl-btn gcl-btn--primary gcl-btn--sm">
          Watch live
        </Link>

        <button
          type="button"
          className="gcl-burger"
          aria-expanded={open}
          aria-controls="gcl-sheet"
          aria-label="Open menu"
          onClick={() => setOpen(true)}
        >
          <span aria-hidden="true" className="relative block w-[18px] h-[12px]">
            <i className="absolute left-0 top-0 w-full h-[1.5px] bg-current" />
            <i className="absolute left-0 bottom-0 w-full h-[1.5px] bg-current" />
          </span>
        </button>
      </div>

      {open && (
        <div
          id="gcl-sheet"
          className="gcl-sheet lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
        >
          <div className="gcl-sheet__head">
            <Wordmark size="md" />
            <button
              type="button"
              ref={closeBtn}
              onClick={() => setOpen(false)}
              aria-label="Close menu"
              className="gcl-burger"
              style={{ display: 'inline-flex' }}
            >
              <Icon name="x" size={18} />
            </button>
          </div>
          <nav aria-label="Primary mobile">
            {renderLinks(true)}
            <a href="#features" className="gcl-sheet__link" onClick={onAnchor('#features')}>
              Features
              <Icon name="chevR" size={18} />
            </a>
            <a href="#how" className="gcl-sheet__link" onClick={onAnchor('#how')}>
              How it works
              <Icon name="chevR" size={18} />
            </a>
            <a href="#faq" className="gcl-sheet__link" onClick={onAnchor('#faq')}>
              FAQ
              <Icon name="chevR" size={18} />
            </a>
          </nav>
          <div className="gcl-sheet__foot">
            <Link href="/login" className="gcl-btn gcl-btn--ghost" onClick={() => setOpen(false)}>
              Sign in
            </Link>
            <Link href="/home" className="gcl-btn gcl-btn--primary" onClick={() => setOpen(false)}>
              Watch live
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
