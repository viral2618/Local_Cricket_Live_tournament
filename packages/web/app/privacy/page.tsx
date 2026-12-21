import type { Metadata } from 'next';
import Link from 'next/link';
import { Wordmark } from '@/components/Icon';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'How Gullycast collects, uses, and protects your account, match, and notification data.',
};

const SECTIONS = [
  {
    title: '1. Information We Collect',
    items: [
      'Account details: when you sign up or sign in with email or Google OAuth, we receive your name, email address, and profile avatar.',
      'Cricket & community activity: matches, scores, highlight clips, team challenge messages, and live match chat you post.',
      'Device & push notification tokens: if you enable alerts on /alerts, we store your Firebase Cloud Messaging (FCM) browser token solely to deliver live score and match start alerts.',
      'Location (optional): only when you use Nearby turfs or team discovery and grant browser permission, to sort nearby grounds by distance.',
    ],
  },
  {
    title: '2. How We Use Your Data',
    items: [
      'Authenticate your Gullycast account and keep your session signed in securely.',
      'Deliver live cricket scores, multi-camera streams, highlight clips, and push alerts you opted into.',
      'Send essential account emails such as email verification and password reset links.',
      'Maintain community safety, prevent spam, and keep match scoring accurate.',
    ],
  },
  {
    title: '3. Google OAuth & Limited Use',
    items: [
      'When you sign in with Google, Gullycast only requests basic profile information (email address, display name, and profile photo) to create or access your account.',
      'We do not sell your personal information, rent email lists, or share your Google data with third-party advertisers.',
    ],
  },
  {
    title: '4. Data Storage & Security',
    items: [
      'Account records and match data are stored securely using encrypted connections (HTTPS/TLS) and industry-standard access controls.',
      'Authentication tokens and passwords are never stored in plain text.',
    ],
  },
  {
    title: '5. Your Choices & Deletion',
    items: [
      'You can disable push notifications anytime from browser settings or the Alerts tab.',
      'You may request access to, correction of, or deletion of your account and personal data by emailing us below.',
    ],
  },
];

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-[var(--gc-ground)] text-[var(--gc-text)]">
      <header className="border-b border-[var(--gc-border)] bg-[var(--gc-surface)]">
        <div className="mx-auto max-w-[880px] px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="shrink-0" aria-label="Gullycast home">
            <Wordmark size="md" priority />
          </Link>
          <div className="flex items-center gap-4 text-[13px] font-medium">
            <Link href="/terms" className="text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-colors">
              Terms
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
          Legal &amp; Privacy
        </p>
        <h1
          className="mt-2 text-[32px] sm:text-[42px] font-bold tracking-[-0.02em] leading-[1.08]"
          style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif' }}
        >
          Privacy Policy
        </h1>
        <p className="mt-2 text-[13px] text-[var(--gc-text-3)]">
          Last updated: December 20, 2026
        </p>
        <p className="mt-5 text-[14.5px] leading-[1.65] text-[var(--gc-text-2)] max-w-[68ch]">
          Gullycast (&ldquo;we&rdquo;, &ldquo;our&rdquo;, &ldquo;us&rdquo;) respects your privacy. This Privacy Policy explains how we collect, use, and protect information when you use the Gullycast web application, live streaming, scoring tools, and notifications.
        </p>

        <div className="mt-8 space-y-6">
          {SECTIONS.map((sec) => (
            <section
              key={sec.title}
              className="rounded-[18px] border border-[var(--gc-border)] bg-[var(--gc-surface)] p-5 sm:p-6"
            >
              <h2 className="text-[17px] font-semibold text-[var(--gc-text)]">{sec.title}</h2>
              <ul className="mt-3 space-y-2.5 text-[13.5px] leading-[1.6] text-[var(--gc-text-2)] list-disc pl-5">
                {sec.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ))}

          <section className="rounded-[18px] border border-[var(--gc-border)] bg-[var(--gc-surface)] p-5 sm:p-6">
            <h2 className="text-[17px] font-semibold text-[var(--gc-text)]">6. Contact Us</h2>
            <p className="mt-2.5 text-[13.5px] leading-[1.6] text-[var(--gc-text-2)]">
              For privacy questions, Google OAuth inquiries, or account deletion requests, reach out at{' '}
              <a
                href="mailto:viralmak32@gmail.com"
                className="font-semibold underline underline-offset-2 text-[var(--gc-brand)]"
              >
                viralmak32@gmail.com
              </a>
              .
            </p>
          </section>
        </div>
      </main>

      <footer className="border-t border-[var(--gc-border)] py-6 text-center text-[12px] text-[var(--gc-text-3)]">
        <div className="mx-auto max-w-[880px] px-4 flex flex-wrap items-center justify-center gap-5">
          <span>© 2026 Gullycast</span>
          <Link href="/" className="hover:text-[var(--gc-text)] transition-colors">Home</Link>
          <Link href="/privacy" className="text-[var(--gc-text)] font-medium">Privacy Policy</Link>
          <Link href="/terms" className="hover:text-[var(--gc-text)] transition-colors">Terms of Service</Link>
        </div>
      </footer>
    </div>
  );
}
