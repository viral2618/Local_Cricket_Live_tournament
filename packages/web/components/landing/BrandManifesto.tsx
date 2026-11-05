import { Reveal } from '@/components/Reveal';

/* Brand manifesto — typography only. One idea per line, staggered off the
   left edge, then a quiet hand-off into the feature section. */
export default function BrandManifesto() {
  return (
    <section className="gcl-section gcl-section--deep gcl-manifesto__stagger" aria-label="GullyCast manifesto">
      <div className="gcl-container">
        <h2 className="gcl-h1">
          <Reveal>
            <span className="gcl-manifesto__line">No stadium.</span>
          </Reveal>
          <Reveal delay={120}>
            <span className="gcl-manifesto__line gcl-manifesto__line--outline">No big budget.</span>
          </Reveal>
          <Reveal delay={240}>
            <span className="gcl-manifesto__line gcl-manifesto__line--brand">Just your game.</span>
          </Reveal>
        </h2>
        <Reveal delay={380}>
          <p className="gcl-body mt-10 max-w-[52ch]">
            GullyCast gives a neighbourhood ground the scoreboard, cameras and
            commentary desk a big stadium gets — for the price of the phones
            already there.
          </p>
        </Reveal>
      </div>
    </section>
  );
}
