/* Social proof — no verified usage metrics exist for launch, so instead of
   invented numbers this is a plain-benefit strip in the product's own voice. */
const ITEMS = [
  'Live from a phone',
  'Scores after every ball',
  'Free on matchday',
  'Reels in minutes',
];

export default function SocialProof() {
  return (
    <section className="gcl-proof" aria-label="Why GullyCast">
      <div className="gcl-container gcl-proof__grid">
        {ITEMS.map((t) => (
          <span key={t} className="gcl-proof__item">{t}</span>
        ))}
      </div>
    </section>
  );
}
