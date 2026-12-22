import type { Metadata } from 'next';

export const SITE_NAME = 'Gullycast';
export const DEFAULT_TITLE = 'Gullycast – Live Local Cricket Streaming, Scores & Turfs';
export const DEFAULT_DESCRIPTION =
  'Watch local & gully cricket live free on Gullycast. Get ball-by-ball scores, multi-camera streams, AI commentary, highlights, and nearby turf booking.';

const PLACEHOLDER_HOSTS = ['yourdomain.com', 'example.com', 'your-domain.com', 'localhost'];

function isValidPublicUrl(raw?: string): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    return !PLACEHOLDER_HOSTS.some(
      (h) => parsed.hostname === h || parsed.hostname.endsWith(`.${h}`)
    );
  } catch {
    return false;
  }
}

export function getSiteUrl(): string {
  const candidates = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.NEXT_PUBLIC_WEB_URL,
    process.env.APP_URL,
  ];
  const chosen = candidates.find(isValidPublicUrl) || 'https://gullycast.dpdns.org';
  return chosen.replace(/\/+$/, '');
}

export function getApiBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.API_URL ||
    'http://127.0.0.1:3000'
  ).replace(/\/+$/, '');
}

export function buildPageMetadata(opts: {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  noIndex?: boolean;
}): Metadata {
  const siteUrl = getSiteUrl();
  const canonicalUrl = `${siteUrl}${opts.path.startsWith('/') ? opts.path : `/${opts.path}`}`;
  const fullTitle = opts.title.includes(SITE_NAME) ? opts.title : `${opts.title} | ${SITE_NAME}`;

  return {
    title: opts.title,
    description: opts.description,
    ...(opts.keywords ? { keywords: opts.keywords } : {}),
    alternates: { canonical: canonicalUrl },
    robots: opts.noIndex
      ? { index: false, follow: false }
      : {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            'max-video-preview': -1,
            'max-image-preview': 'large',
            'max-snippet': -1,
          },
        },
    openGraph: {
      type: 'website',
      url: canonicalUrl,
      siteName: SITE_NAME,
      title: fullTitle,
      description: opts.description,
      locale: 'en_IN',
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description: opts.description,
    },
  };
}

export function buildRootJsonLd() {
  const siteUrl = getSiteUrl();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${siteUrl}/#organization`,
        name: SITE_NAME,
        url: siteUrl,
        logo: {
          '@type': 'ImageObject',
          url: `${siteUrl}/icon-512.png`,
          width: 512,
          height: 512,
        },
        description: DEFAULT_DESCRIPTION,
      },
      {
        '@type': 'WebSite',
        '@id': `${siteUrl}/#website`,
        name: SITE_NAME,
        url: siteUrl,
        description: DEFAULT_DESCRIPTION,
        publisher: { '@id': `${siteUrl}/#organization` },
        inLanguage: 'en-IN',
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${siteUrl}/matches?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'WebApplication',
        '@id': `${siteUrl}/#webapp`,
        name: SITE_NAME,
        url: siteUrl,
        applicationCategory: 'SportsApplication',
        operatingSystem: 'All',
        browserRequirements: 'Requires JavaScript. Modern mobile or desktop browser.',
        description: DEFAULT_DESCRIPTION,
        publisher: { '@id': `${siteUrl}/#organization` },
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'INR',
        },
        featureList: [
          'Live multi-camera local cricket streaming',
          'Real-time ball-by-ball cricket scoreboard',
          'AI live cricket commentary',
          'Auto-generated match highlights and reels',
          'Nearby box cricket and turf finder with pricing',
          'Live fan chat and local team challenges',
        ],
      },
    ],
  };
}

export function buildLandingFaqJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: 'Is Gullycast free for watching local cricket live?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Yes. You can watch live local cricket streams, ball-by-ball scores, fan chat, and match highlights free on Gullycast with no card required.',
        },
      },
      {
        '@type': 'Question',
        name: 'How do local cricket matches stream live on Gullycast?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Tournament organisers stream directly from smartphones using multi-camera HLS or YouTube Live feeds while scorers update ball-by-ball scores in real time.',
        },
      },
      {
        '@type': 'Question',
        name: 'Can I find and book box cricket turfs near me on Gullycast?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Yes. Gullycast includes an interactive nearby turf map listing local box cricket turfs, hourly prices, opening hours, and directions.',
        },
      },
      {
        '@type': 'Question',
        name: 'Does Gullycast support ball-by-ball scoring and match highlights?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Yes. Scorers track every delivery, boundary, and wicket live, generating real-time scoreboards, AI commentary, match reports, and shareable highlight reels.',
        },
      },
    ],
  };
}
