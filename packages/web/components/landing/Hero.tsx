'use client';
/* Hero — the one orchestrated entrance on the landing page. Left: editorial
   headline and CTAs. Right: the live broadcast preview built on the existing
   demo functionality (camera cuts, REC bug, DemoScoreboard). */
import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { Photo, type PhotoKey } from '@/components/Photo';
import DemoScoreboard from '@/components/DemoScoreboard';
import { anim } from '@/lib/motion';

/* the demo feed's cameras — real ground footage, cut between live */
const CAMS: { photo: PhotoKey; label: string }[] = [
  { photo: 'batGully', label: 'MAIN' },
  { photo: 'batCrowd', label: 'STRIKER' },
  { photo: 'batWide', label: 'BOUNDARY' },
];

export default function Hero() {
  const [cam, setCam] = useState(0);

  return (
    <section className="gcl-hero">
      <div className="gcl-container gcl-hero__grid">

        {/* left — edition label, headline, copy, CTAs */}
        <div className="flex flex-col items-start gap-7">
          <p className="gcl-eyebrow gcl-rise" style={anim(0)}>
            Made in India · Matchday coverage
          </p>

          <h1 className="gcl-hero__title gcl-h1">
            <span className="block gcl-rise" style={anim(90)}>Your local cricket.</span>
            <span className="block gcl-rise" style={anim(170)}>
              Your own <span className="gcl-manifesto__line--brand">broadcast.</span>
            </span>
          </h1>

          <p className="gcl-body gcl-hero__copy gcl-rise" style={anim(250)}>
            A local match, streamed like the big league. Ball-by-ball scores,
            cameras from every phone at the ground and live chat from the gully.
          </p>

          <div className="flex flex-wrap gap-3 gcl-rise" style={anim(330)}>
            <Link href="/home" className="gcl-btn gcl-btn--primary group">
              <span>Watch live matches</span>
              <span className="inline-flex transition-transform duration-200 group-hover:translate-x-1">
                <Icon name="arrowR" size={18} strokeWidth={2.25} />
              </span>
            </Link>
            <Link href="/login" className="gcl-btn gcl-btn--ghost">
              <Icon name="camera" size={17} />
              Start broadcasting
            </Link>
          </div>

          <p className="gcl-meta gcl-rise" style={anim(410)}>
            Free on matchday · No card · One sign-in after
          </p>
        </div>

        {/* right — the broadcast preview, layered plate + frame + caption */}
        <div className="gcl-frame-wrap gcl-rise" style={anim(470)}>
          <span aria-hidden="true" className="gcl-frame-plate" />

          <div className="gcl-frame">
            <span aria-hidden="true" className="gcl-frame__tick gcl-frame__tick--tl" />
            <span aria-hidden="true" className="gcl-frame__tick gcl-frame__tick--br" />

            <div className="gcl-frame__chrome">
              <span className="gcl-rec"><i />REC</span>
              <div className="gcl-cams" role="group" aria-label="Switch camera">
                {CAMS.map((c, i) => (
                  <button
                    key={c.photo}
                    type="button"
                    className="gcl-camera-btn"
                    aria-pressed={i === cam}
                    aria-label={`Camera ${i + 1}: ${c.label.toLowerCase()} feed`}
                    onClick={() => setCam(i)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            {/* one camera switch = one keyed mount, so the fade reads as a cut */}
            <div key={cam} className="animate-fade-in relative" style={{ aspectRatio: '16 / 11' }}>
              <Photo
                photo={CAMS[cam].photo}
                alt={`Gully cricket from the ${CAMS[cam].label.toLowerCase()} camera`}
                w={1280} ratio="16/11" scrim="soft" lazy={false}
              />
            </div>

            {/* the score bug lives outside the cut, so the over keeps ticking */}
            <div className="animate-fade-in" style={anim(700)}>
              <DemoScoreboard />
            </div>
          </div>

          <p className="gcl-frame__caption">
            <span>
              CAM {cam + 1}/03 — <b>{CAMS[cam].label}</b> FEED
            </span>
            <span>LIVE · ~2S DELAY</span>
          </p>
        </div>
      </div>
    </section>
  );
}
