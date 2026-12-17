import type { Metadata } from 'next';
import ChampionsLanding from '@/components/landing/ChampionsLanding';
import {
  DEFAULT_TITLE,
  DEFAULT_DESCRIPTION,
  buildPageMetadata,
  buildLandingFaqJsonLd,
} from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: DEFAULT_TITLE,
  description: DEFAULT_DESCRIPTION,
  path: '/',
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
