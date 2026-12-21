import Link from 'next/link';
import { Wordmark } from '@/components/Icon';

/* Footer — real routes only. No social profiles or legal pages exist yet,
   so Terms/Privacy render as plain (not clickable) text. */
const PRODUCT: { label: string; href: string }[] = [
  { label: 'Live', href: '/home' },
  { label: 'Matches', href: '/matches' },
  { label: 'Turfs', href: '/turfs' },
  { label: 'Chat', href: '/chat' },
  { label: 'Alerts', href: '/alerts' },
];

const ORGANISER: { label: string; href: string }[] = [
  { label: 'Sign in', href: '/login' },
  { label: 'Organiser showcase', href: '#organisers' },
  { label: 'How broadcasting works', href: '#how' },
];

export default function LandingFooter() {
  return (
    <footer className="gcl-footer">
      <div className="gcl-container gcl-footer__grid">
        <div className="gcl-footer__col">
          <Wordmark size="md" variant="dark" />
          <p className="gcl-body max-w-[36ch]" style={{ fontSize: 14 }}>
            Your local cricket, your own broadcast — from the gully, for the gully.
          </p>
          <p className="gcl-meta">Built in India</p>
        </div>

        <nav className="gcl-footer__col" aria-label="Product">
          <p className="gcl-footer__head">Product</p>
          {PRODUCT.map((l) => (
            <Link key={l.label} href={l.href} className="gcl-footer__link">{l.label}</Link>
          ))}
        </nav>

        <nav className="gcl-footer__col" aria-label="Organisers">
          <p className="gcl-footer__head">Organisers</p>
          {ORGANISER.map((l) => (
            <Link key={l.label} href={l.href} className="gcl-footer__link">{l.label}</Link>
          ))}
        </nav>
      </div>

      <div className="gcl-container gcl-footer__legal">
        <span>© 2026 Gullycast</span>
        <span className="flex items-center gap-6">
          <Link href="/terms" className="gcl-footer__link">Terms</Link>
          <Link href="/privacy" className="gcl-footer__link">Privacy</Link>
        </span>
      </div>
    </footer>
  );
}
