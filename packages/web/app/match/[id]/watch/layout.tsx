import type { Metadata } from 'next';
import { buildPageMetadata, getApiBaseUrl, getSiteUrl, SITE_NAME } from '@/lib/seo';

interface MatchMeta {
  id: string;
  title?: string;
  venue?: string;
  status?: string;
  match_date?: string;
  team_home?: string;
  team_away?: string;
}

async function fetchMatchMeta(id: string): Promise<MatchMeta | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const res = await fetch(`${getApiBaseUrl()}/api/matches/${encodeURIComponent(id)}`, {
      next: { revalidate: 60 },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const match = await fetchMatchMeta(id);
  const title = match?.title
    ? `${match.title} – Watch Live Cricket Stream & Score`
    : 'Watch Live Cricket Match & Real-Time Score';
  const venuePart = match?.venue ? ` at ${match.venue}` : '';
  const description = match?.title
    ? `Watch ${match.title} live${venuePart} on Gullycast. Follow ball-by-ball scores, multi-camera video streams, AI commentary, and fan chat.`
    : 'Watch live local cricket streaming with real-time ball-by-ball scores, multi-camera angles, AI commentary, and fan chat on Gullycast.';

  return buildPageMetadata({
    title,
    description,
    path: `/match/${id}/watch`,
  });
}

export default async function WatchMatchLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const match = await fetchMatchMeta(id);
  const siteUrl = getSiteUrl();

  const eventJsonLd = match?.title
    ? {
        '@context': 'https://schema.org',
        '@type': 'SportsEvent',
        name: match.title,
        sport: 'Cricket',
        url: `${siteUrl}/match/${id}/watch`,
        ...(match.match_date ? { startDate: match.match_date } : {}),
        eventStatus:
          match.status === 'completed'
            ? 'https://schema.org/EventCompleted'
            : 'https://schema.org/EventScheduled',
        eventAttendanceMode: 'https://schema.org/MixedEventAttendanceMode',
        location: {
          '@type': 'Place',
          name: match.venue || 'Local Cricket Ground',
        },
        ...(match.team_home ? { homeTeam: { '@type': 'SportsTeam', name: match.team_home } } : {}),
        ...(match.team_away ? { awayTeam: { '@type': 'SportsTeam', name: match.team_away } } : {}),
        organizer: {
          '@type': 'Organization',
          name: SITE_NAME,
          url: siteUrl,
        },
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'INR',
          availability: 'https://schema.org/InStock',
          url: `${siteUrl}/match/${id}/watch`,
        },
      }
    : null;

  return (
    <>
      {eventJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(eventJsonLd) }}
        />
      )}
      {children}
    </>
  );
}
