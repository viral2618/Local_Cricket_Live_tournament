import type { NextConfig } from "next";

const IMMUTABLE_CDN_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  {
    key: 'Cache-Control',
    value: 'public, max-age=31536000, s-maxage=31536000, stale-while-revalidate=86400, immutable',
  },
  { key: 'CDN-Cache-Control', value: 'public, max-age=31536000, immutable' },
  { key: 'Cloudflare-CDN-Cache-Control', value: 'public, max-age=31536000, immutable' },
  { key: 'Vary', value: 'Accept' },
];

const cleanPublicEnv = (val?: string) => {
  if (!val) return '';
  if (
    /your-api\.up\.railway\.app|your-project\.supabase\.co|yourdomain\.com|your-app\.vercel\.app/i.test(val) ||
    /^g-x+$/i.test(val.trim()) ||
    /^ca-pub-x+$/i.test(val.trim())
  ) {
    return '';
  }
  return val;
};

const nextConfig: NextConfig = {
  experimental: {
    reactDebugChannel: false,
  },
  env: {
    NEXT_PUBLIC_API_URL: cleanPublicEnv(process.env.NEXT_PUBLIC_API_URL),
    NEXT_PUBLIC_WEB_URL: cleanPublicEnv(process.env.NEXT_PUBLIC_WEB_URL),
    NEXT_PUBLIC_SITE_URL: cleanPublicEnv(process.env.NEXT_PUBLIC_SITE_URL),
    NEXT_PUBLIC_SUPABASE_URL: cleanPublicEnv(process.env.NEXT_PUBLIC_SUPABASE_URL),
    NEXT_PUBLIC_GA_ID: cleanPublicEnv(process.env.NEXT_PUBLIC_GA_ID),
    NEXT_PUBLIC_ADSENSE_ID: cleanPublicEnv(process.env.NEXT_PUBLIC_ADSENSE_ID),
  },
  compress: true,
  poweredByHeader: false,
  images: {
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 31536000,
    deviceSizes: [640, 750, 828, 1080, 1200, 1600],
    imageSizes: [128, 256, 384, 512],
    remotePatterns: [
      { protocol: 'https', hostname: 'res.cloudinary.com' },
    ],
  },
  allowedDevOrigins: [
    '*.run.app',
    'ais-dev-gvngotzeaiwvu7fslcoo56-230779955647.asia-northeast1.run.app',
    'ais-pre-gvngotzeaiwvu7fslcoo56-230779955647.asia-northeast1.run.app',
  ],
  async headers() {
    return [
      {
        // Pre-optimized images and static media — 1-year immutable CDN + browser cache
        source: '/assets/:path*',
        headers: IMMUTABLE_CDN_HEADERS,
      },
      {
        source: '/logos/:path*',
        headers: IMMUTABLE_CDN_HEADERS,
      },
      {
        source: '/:file(icon-[^/]+\\.png|apple-touch-icon\\.png|favicon\\.ico|gullycast-logo\\.svg|cricket-logo\\.png)',
        headers: IMMUTABLE_CDN_HEADERS,
      },
      {
        // Dynamic HTML pages — no-store so live match content stays fresh
        // Excludes /_next/* and static media/assets so CDN & browser caching works properly
        source:
          '/((?!_next/|assets/|logos/|fonts/|favicon\\.ico|icon-|apple-touch-icon|gullycast-logo|cricket-logo|manifest\\.json|sw\\.js|robots\\.txt|sitemap\\.xml|opengraph-image).*)',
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
