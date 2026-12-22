import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/seo';

const BASE_URL = getSiteUrl();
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
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) {
      const payload = await res.json();
      const matches: { id: string; match_date?: string }[] = Array.isArray(payload) ? payload : [];
      const matchRoutes: MetadataRoute.Sitemap = matches
        .filter((m) => m && m.id)
        .map((m) => {
          const parsed = m.match_date ? new Date(m.match_date) : null;
          const lastModified = parsed && !Number.isNaN(parsed.getTime()) ? parsed : new Date();
          return {
            url: `${BASE_URL}/match/${encodeURIComponent(m.id)}/watch`,
            lastModified,
            changeFrequency: 'hourly',
            priority: 0.8,
          };
        });
      return [...staticRoutes, ...matchRoutes];
    }
  } catch {
    // fall through to static + city SEO routes
  }

  return staticRoutes;
}
