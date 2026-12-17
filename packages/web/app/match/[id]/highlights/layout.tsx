import type { Metadata } from 'next';
import { buildPageMetadata, getApiBaseUrl } from '@/lib/seo';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  let matchTitle = '';
  let venue = '';

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const res = await fetch(`${getApiBaseUrl()}/api/matches/${encodeURIComponent(id)}`, {
      next: { revalidate: 60 },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      matchTitle = data?.title || '';
      venue = data?.venue || '';
    }
  } catch {
    // fallback to generic highlights metadata
  }

  const title = matchTitle
    ? `${matchTitle} – Cricket Highlights, 4s, 6s & Wickets`
    : 'Cricket Match Highlights & Video Reel';
  const venuePart = venue ? ` from ${venue}` : '';
  const description = matchTitle
    ? `Watch ${matchTitle} highlights${venuePart} on Gullycast. Replay every boundary, six, wicket, and full match summary reel.`
    : 'Watch local cricket match highlights, boundaries, sixes, wickets, and full match summary reels free on Gullycast.';

  return buildPageMetadata({
    title,
    description,
    path: `/match/${id}/highlights`,
  });
}

export default function MatchHighlightsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
