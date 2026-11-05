import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { Reveal } from '@/components/Reveal';

/* Final CTA — one quiet band, one crimson accent, two exits. */
export default function FinalCta() {
  return (
    <section className="gcl-section gcl-section--deep gcl-cta__ambience">
      <div className="gcl-container">
        <Reveal>
          <div className="flex flex-col items-center text-center gap-6">
            <span className="gcl-cta__rule" aria-hidden="true" />
            <h2 className="gcl-h1 gcl-cta__title">
              <span className="block">Put your gully</span>
              <span className="block gcl-manifesto__line--live">on air.</span>
            </h2>
            <p className="gcl-body max-w-[48ch]">
              A couple of phones, one organiser and a match worth watching —
              GullyCast does the broadcast. Free on matchday, one sign-in after.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/login" className="gcl-btn gcl-btn--primary group">
                <span>Create your broadcast</span>
                <span className="inline-flex transition-transform duration-200 group-hover:translate-x-1">
                  <Icon name="arrowR" size={17} strokeWidth={2.25} />
                </span>
              </Link>
              <Link href="/home" className="gcl-btn gcl-btn--ghost">
                Explore live matches
              </Link>
            </div>
            <p className="gcl-meta">Made for the ground, not the boardroom</p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
