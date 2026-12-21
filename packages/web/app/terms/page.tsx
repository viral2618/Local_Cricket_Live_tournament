import type { Metadata } from 'next';
import Link from 'next/link';
import { Wordmark } from '@/components/Icon';

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'Terms and community guidelines for using Gullycast live cricket streaming and scoring.',
};

const TERMS = [
  {
    title: '1. Acceptance of Terms',
    body: 'By accessing or using Gullycast, you agree to these Terms of Service and our Privacy Policy. If you use organiser tools to stream or score matches, you also represent that you have permission from participating teams and venue owners.',
  },
  {
    title: '2. Accounts & Access',
    body: 'You are responsible for keeping your account credentials secure and for activity carried out under your account. Organiser and scorer privileges may only be used for authorised matches and grounds.',
  },
  {
    title: '3. Streams, Highlights & Community Conduct',
    body: 'Users and organisers must not upload abusive, unlawful, or copyright-infringing video streams, chat messages, or sponsor banners. We reserve the right to remove violating content or suspend offending accounts.',
  },
  {
    title: '4. Service Availability',
    body: 'Gullycast is provided on an "as available" basis for local cricket communities. While we work to keep live scoring, streams, and push alerts reliable, third-party networks and stream feeds may occasionally experience downtime.',
  },
  {
    title: '5. Contact',
    body: 'Questions about these Terms can be sent to viralmak32@gmail.com.',
  },
];

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-[var(--gc-ground)] text-[var(--gc-text)]">
      <header className="border-b border-[var(--gc-border)] bg-[var(--gc-surface)]">
        <div className="mx-auto max-w-[880px] px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="shrink-0" aria-label="Gullycast home">
            <Wordmark size="md" priority />
          </Link>
          <div className="flex items-center gap-4 text-[13px] font-medium">
            <Link href="/privacy" className="text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-colors">
              Privacy
            </Link>
            <Link
              href="/home"
              className="px-3.5 py-1.5 rounded-[10px] text-[12.5px] font-semibold bg-[var(--gc-brand)] text-[var(--gc-brand-on)]"
            >
              Open app
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[880px] px-4 sm:px-6 py-10 sm:py-14">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--gc-brand)]">
          Legal
        </p>
        <h1
          className="mt-2 text-[32px] sm:text-[42px] font-bold tracking-[-0.02em] leading-[1.08]"
          style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}
        >
          Terms of Service
        </h1>
        <p className="mt-2 text-[13px] text-[var(--gc-text-3)]">
          Last updated: December 20, 2026
        </p>

        <div className="mt-8 space-y-5">
          {TERMS.map((item) => (
            <section
              key={item.title}
              className="rounded-[18px] border border-[var(--gc-border)] bg-[var(--gc-surface)] p-5 sm:p-6"
            >
              <h2 className="text-[17px] font-semibold text-[var(--gc-text)]">{item.title}</h2>
              <p className="mt-2.5 text-[13.5px] leading-[1.65] text-[var(--gc-text-2)]">{item.body}</p>
            </section>
          ))}
        </div>
      </main>

      <footer className="border-t border-[var(--gc-border)] py-6 text-center text-[12px] text-[var(--gc-text-3)]">
        <div className="mx-auto max-w-[880px] px-4 flex flex-wrap items-center justify-center gap-5">
          <span>© 2026 Gullycast</span>
          <Link href="/" className="hover:text-[var(--gc-text)] transition-colors">Home</Link>
          <Link href="/privacy" className="hover:text-[var(--gc-text)] transition-colors">Privacy Policy</Link>
          <Link href="/terms" className="text-[var(--gc-text)] font-medium">Terms of Service</Link>
        </div>
      </footer>
    </div>
  );
}
