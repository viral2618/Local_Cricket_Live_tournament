import type { Metadata } from 'next';
import ChampionsLanding from '@/components/landing/ChampionsLanding';
import {
  DEFAULT_TITLE,
  DEFAULT_DESCRIPTION,
  buildPageMetadata,
  buildLandingFaqJsonLd,
} from '@/lib/seo';
import { cdnUrl } from '@/lib/cdn';
import { LANDING_ASSETS } from '@/lib/landingAssets';

export const metadata: Metadata = buildPageMetadata({
  title: DEFAULT_TITLE,
  description: DEFAULT_DESCRIPTION,
  path: '/',
});

const faqJsonLd = buildLandingFaqJsonLd();
const heroDesktopAvif = cdnUrl(LANDING_ASSETS.heroDesktop.avif, {
  width: LANDING_ASSETS.heroDesktop.width,
  format: 'avif',
});
const heroMobileAvif = cdnUrl(LANDING_ASSETS.heroMobile.avif, {
  width: LANDING_ASSETS.heroMobile.width,
  format: 'avif',
});

export default function LandingPage() {
  return (
    <>
      <link
        rel="preload"
        as="image"
        href={heroDesktopAvif}
        type="image/avif"
        media="(min-width: 768px)"
        fetchPriority="high"
      />
      <link
        rel="preload"
        as="image"
        href={heroMobileAvif}
        type="image/avif"
        media="(max-width: 767px)"
        fetchPriority="high"
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <ChampionsLanding />
    </>
  );
}
