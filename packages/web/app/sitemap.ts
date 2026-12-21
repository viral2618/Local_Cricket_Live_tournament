import type { MetadataRoute } from 'next';

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://cricketlive.com';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: BASE_URL, lastModified: new Date(), changeFrequency: 'hourly', priority: 1 },
    { url: `${BASE_URL}/privacy`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.4 },
    { url: `${BASE_URL}/terms`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.4 },
    { url: `${BASE_URL}/login`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.3 },
  ];

  if (process.env.NEXT_PUBLIC_API_URL) {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/matches`, {
        next: { revalidate: 3600 },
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
      // fall through to static only
    }
  }

  return staticRoutes;
}
