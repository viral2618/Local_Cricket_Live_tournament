import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/seo';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getSiteUrl();
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: baseUrl, lastModified: now, changeFrequency: 'daily', priority: 1.0 },
    { url: `${baseUrl}/home`, lastModified: now, changeFrequency: 'always', priority: 0.95 },
    { url: `${baseUrl}/matches`, lastModified: now, changeFrequency: 'hourly', priority: 0.95 },
    { url: `${baseUrl}/turfs`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/chat`, lastModified: now, changeFrequency: 'hourly', priority: 0.7 },
    { url: `${baseUrl}/alerts`, lastModified: now, changeFrequency: 'hourly', priority: 0.6 },
  ];

  const apiUrl = process.env.NEXT_PUBLIC_API_URL;
  if (apiUrl) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(`${apiUrl.replace(/\/+$/, '')}/api/matches`, {
        next: { revalidate: 3600 },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const matches: { id: string; match_date?: string; status?: string }[] = await res.json();
        const matchRoutes: MetadataRoute.Sitemap = matches.flatMap((m) => {
          const lastModified = m.match_date ? new Date(m.match_date) : now;
          const isLive = m.status === 'live';
          return [
            {
              url: `${baseUrl}/match/${m.id}/watch`,
              lastModified,
              changeFrequency: isLive ? 'always' : 'daily',
              priority: isLive ? 0.9 : 0.8,
            },
            {
              url: `${baseUrl}/match/${m.id}/highlights`,
              lastModified,
              changeFrequency: 'daily',
              priority: 0.75,
            },
          ];
        });
        return [...staticRoutes, ...matchRoutes];
      }
    } catch {
      // fall through to static routes only
    }
  }

  return staticRoutes;
}
