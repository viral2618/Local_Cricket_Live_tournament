import type { MetadataRoute } from 'next';

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://cricketlive.com';
const API_BASE = (() => {
  const raw = (process.env.NEXT_PUBLIC_API_URL || '').trim();
  if (!raw || /your-api\.up\.railway\.app|yourdomain\.com/i.test(raw)) {
    return 'http://127.0.0.1:3000';
  }
  return raw.replace(/\/+$/, '');
})();

const SEO_CITIES = ['mumbai', 'pune', 'bengaluru', 'hyderabad', 'delhi', 'ahmedabad', 'surat', 'chennai'];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: BASE_URL, lastModified: new Date(), changeFrequency: 'hourly', priority: 1 },
    { url: `${BASE_URL}/matches`, lastModified: new Date(), changeFrequency: 'hourly', priority: 0.9 },
    { url: `${BASE_URL}/leaderboard`, lastModified: new Date(), changeFrequency: 'daily', priority: 0.85 },
    { url: `${BASE_URL}/turfs`, lastModified: new Date(), changeFrequency: 'daily', priority: 0.85 },
    ...SEO_CITIES.map((c) => ({
      url: `${BASE_URL}/turfs/${c}`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.75,
    })),
    { url: `${BASE_URL}/privacy`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.4 },
    { url: `${BASE_URL}/terms`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.4 },
    { url: `${BASE_URL}/login`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.3 },
  ];

  try {
    const res = await fetch(`${API_BASE}/api/matches`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(2000),
    });
    if (res.ok) {
      const matches: { id: string; match_date?: string }[] = await res.json();
      const matchRoutes: MetadataRoute.Sitemap = matches.map((m) => ({
        url: `${BASE_URL}/match/${m.id}/watch`,
        lastModified: m.match_date ? new Date(m.match_date) : new Date(),
        changeFrequency: 'hourly',
        priority: 0.8,
      }));
      return [...staticRoutes, ...matchRoutes];
    }
  } catch {
    // fall through to static + city SEO routes
  }

  return staticRoutes;
}
