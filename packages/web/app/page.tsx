import type { Metadata } from 'next';
import ChampionsLanding from '@/components/landing/ChampionsLanding';
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  buildLandingFaqJsonLd,
  buildPageMetadata,
} from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: DEFAULT_TITLE,
  description: DEFAULT_DESCRIPTION,
  path: '/',
  keywords: [
    'gullycast',
    'gully cricket live',
    'live local cricket streaming',
    'box cricket turfs near me',
    'ball by ball live cricket score',
  ],
});

const faqJsonLd = buildLandingFaqJsonLd();

export default function LandingPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <ChampionsLanding />
    </>
  );
}
