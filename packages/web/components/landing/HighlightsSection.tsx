import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { Photo } from '@/components/Photo';
import { Reveal } from '@/components/Reveal';

/* Highlights & reels — asymmetric poster grid. The featured poster is the
   one real artifact from the existing highlights feed; overlays are mono
   bug chips, matching the watch experience. */
const FEATURED = {
  photo: 'batLoft' as const,
  type: '6',
  over: '16.4 overs',
  label: 'Six, over deep square leg',
  dur: '0:04',
};

const SUPPORTING: { photo: string; over: string; label: string; dur: string }[] = [
  { photo: 'batDeliver', over: '15.3 overs', label: 'Wicket, bowled', dur: '0:09' },
  { photo: 'batNets', over: '15.1 overs', label: 'Four, off the pads', dur: '0:04' },
  { photo: 'batDrive', over: '13.2 overs', label: 'Six, straight', dur: '0:04' },
];

export default function HighlightsSection() {
  return (
    <section id="highlights" className="gcl-section gcl-section--deep">
      <div className="gcl-container">
        <Reveal>
          <div className="flex items-baseline justify-between gap-4 flex-wrap">
            <div>
              <p className="gcl-eyebrow gcl-eyebrow--ochre">After every match</p>
              <h2 className="gcl-h2 mt-5" style={{ fontSize: 'clamp(30px, 4.2vw, 48px)' }}>
                Moments worth replaying.
              </h2>
            </div>
            <Link href="/home" className="gcl-btn gcl-btn--ghost gcl-btn--sm hidden sm:inline-flex">
              Open the reel
              <Icon name="chevR" size={15} />
            </Link>
          </div>
        </Reveal>

        <div className="mt-12 grid gap-4 lg:grid-cols-3 lg:grid-rows-[1fr_1fr]">
          {/* featured — spans the left column, full height */}
          <Reveal className="lg:row-span-2">
            <article className="gcl-poster h-full flex flex-col cursor-default">
              <div className="relative grow min-h-[260px]">
                <Photo photo={FEATURED.photo} w={1000} ratio="4/3" scrim="soft" className="absolute inset-0" />
                <span className="gcl-poster__tag">
                  <Icon name="play" size={10} />{FEATURED.type}
                </span>
                <span className="gcl-poster__dur">{FEATURED.dur}</span>
              </div>
              <div className="gcl-poster__caption">
                <span className="gcl-poster__label" style={{ fontSize: 15 }}>{FEATURED.label}</span>
                <span className="gcl-poster__over">{FEATURED.over}</span>
              </div>
            </article>
          </Reveal>

          {SUPPORTING.map((h, i) => (
            <Reveal key={h.over + h.label} delay={(i + 1) * 120}>
              <article className="gcl-poster flex flex-col cursor-default">
                <div className="relative" style={{ aspectRatio: '16 / 8' }}>
                  <Photo photo={h.photo} w={640} ratio="16/8" scrim="soft" />
                  <span className="gcl-poster__dur">{h.dur}</span>
                </div>
                <div className="gcl-poster__caption">
                  <span className="gcl-poster__label">{h.label}</span>
                  <span className="gcl-poster__over">{h.over}</span>
                </div>
              </article>
            </Reveal>
          ))}
        </div>

        <Reveal>
          <p className="gcl-meta mt-8">
            Captured in one tap from the live feed · Playable after the match on every match page
          </p>
        </Reveal>
      </div>
    </section>
  );
}
