import type { Metadata } from 'next';

const API_BASE = (() => {
  const raw = (process.env.NEXT_PUBLIC_API_URL || '').trim();
  if (!raw || /your-api\.up\.railway\.app|yourdomain\.com/i.test(raw)) {
    return 'http://127.0.0.1:3000';
  }
  return raw.replace(/\/+$/, '');
})();

async function fetchMatchSummary(id: string) {
  try {
    const res = await fetch(`${API_BASE}/api/matches/${encodeURIComponent(id)}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(1800),
    });
    if (!res.ok) return null;
    return await res.json();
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
  const match = await fetchMatchSummary(id);

  const titleRaw = match?.title ? String(match.title) : 'Live Cricket Match';
  const venue = match?.venue ? String(match.venue) : 'Local Turf';
  const score = match?.live_score;
  const scoreSnippet =
    score && typeof score.runs === 'number' && (score.runs > 0 || score.battingTeam)
      ? `${score.battingTeam ? `${score.battingTeam} ` : ''}${score.runs}/${score.wickets ?? 0} (${score.overs ?? 0} ov) · `
      : '';
  const statusPrefix =
    match?.status === 'live'
      ? 'LIVE: '
      : match?.status === 'completed'
        ? 'FINAL: '
        : '';

  const pageTitle = `${statusPrefix}${titleRaw}`;
  const description = `${scoreSnippet}${venue} — Watch free live broadcast, ball-by-ball scoreboard, auto highlights & match chat on Gullycast.`;

  return {
    title: pageTitle,
    description,
    openGraph: {
      type: 'website',
      title: `${pageTitle} | Gullycast`,
      description,
      url: `/match/${id}/watch`,
      siteName: 'Gullycast',
    },
    twitter: {
      card: 'summary_large_image',
      title: `${pageTitle} | Gullycast`,
      description,
    },
    alternates: {
      canonical: `/match/${id}/watch`,
    },
  };
}

export default function WatchLayout({ children }: { children: React.ReactNode }) {
  return children;
}
