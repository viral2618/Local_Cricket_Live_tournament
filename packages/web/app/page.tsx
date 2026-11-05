import LandingNav from '@/components/landing/LandingNav';
import Hero from '@/components/landing/Hero';
import BrandManifesto from '@/components/landing/BrandManifesto';
import FeatureExperience from '@/components/landing/FeatureExperience';
import HowItWorks from '@/components/landing/HowItWorks';
import HighlightsSection from '@/components/landing/HighlightsSection';
import FanExperience from '@/components/landing/FanExperience';
import OrganiserExperience from '@/components/landing/OrganiserExperience';
import TurfDiscovery from '@/components/landing/TurfDiscovery';
import SocialProof from '@/components/landing/SocialProof';
import FaqSection from '@/components/landing/FaqSection';
import FinalCta from '@/components/landing/FinalCta';
import LandingFooter from '@/components/landing/LandingFooter';

/* The landing page — a composition layer. All design lives in the
   components under components/landing/ and the scoped .gc-landing styles
   in globals.css. Metadata/SEO/PWA stay in app/layout.tsx. */
export default function LandingPage() {
  return (
    <div className="gc-landing overflow-x-clip">
      <LandingNav />
      <main>
        <Hero />
        <BrandManifesto />
        <FeatureExperience />
        <HowItWorks />
        <HighlightsSection />
        <FanExperience />
        <OrganiserExperience />
        <TurfDiscovery />
        <SocialProof />
        <FaqSection />
        <FinalCta />
      </main>
      <LandingFooter />
    </div>
  );
}
