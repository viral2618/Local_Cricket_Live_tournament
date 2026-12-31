import type { NextConfig } from "next";

const rawApiUrl = (process.env.NEXT_PUBLIC_API_URL || '').trim();
const safeApiUrl = /your-api\.up\.railway\.app|yourdomain\.com/i.test(rawApiUrl) ? '' : rawApiUrl;

const nextConfig: NextConfig = {
  compress: true,
  poweredByHeader: false,
  // Disable Next.js DevTools floating badge (fixes WebKit NotFoundError in next-devtools releasePointerCapture)
  devIndicators: false,
  images: {
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 2678400,
  },
  experimental: {
    turbopackFileSystemCacheForDev: false,
  },
  env: {
    NEXT_PUBLIC_API_URL: safeApiUrl,
  },
  allowedDevOrigins: [
    '127.0.0.1',
    'localhost',
    'ais-dev-ptymepognv5guza4mgl5nd-59179244837.asia-southeast1.run.app',
    'ais-pre-ptymepognv5guza4mgl5nd-59179244837.asia-southeast1.run.app',
    'ais-dev-4uqdq5nhntmuudkg4r6xnz-389206883088.asia-southeast1.run.app',
    'ais-pre-4uqdq5nhntmuudkg4r6xnz-389206883088.asia-southeast1.run.app',
    'ais-dev-epw2q7xi2cohwf2q3h6zr2-389206883088.asia-southeast1.run.app',
    'ais-pre-epw2q7xi2cohwf2q3h6zr2-389206883088.asia-southeast1.run.app',
    'ais-dev-osyzhruc64inolyl3slbkv-230779955647.asia-northeast1.run.app',
    'ais-pre-osyzhruc64inolyl3slbkv-230779955647.asia-northeast1.run.app',
  ],
  async headers() {
    return [
      {
        // Static images & artwork cached aggressively on Vercel Edge CDN + browser
        source: '/assets/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        // Static public artwork used across splash, posters, and notifications
        source: '/(posters|splash|notifications|logos)/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
        ],
      },
      {
        // Root public icons, favicons, and PWA manifest — safe to cache with SWR
        source: '/:file(favicon\\.ico|favicon\\.svg|icon-.*\\.png|apple-touch-icon\\.png|gullycast-.*|cricket-logo\\.svg|splash-.*\\.png|manifest\\.json)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
        ],
      },
      {
        // Dynamic pages — no cache taaki fresh content mile
        // Excludes /_next/* and static media/icon assets to preserve browser & CDN caching
        source: '/((?!_next/|assets/|posters/|splash/|notifications/|logos/|favicon\\.ico|favicon\\.svg|icon-.*\\.png|apple-touch-icon\\.png|gullycast-.*|cricket-logo\\.svg|splash-.*\\.png|manifest\\.json).*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate, proxy-revalidate' },
          { key: 'Pragma', value: 'no-cache' },
          { key: 'Expires', value: '0' },
        ],
      },
    ];
  },
};

export default nextConfig;
