import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  compress: true,
  poweredByHeader: false,
  allowedDevOrigins: [
    '*.run.app',
    'ais-dev-gvngotzeaiwvu7fslcoo56-230779955647.asia-northeast1.run.app',
    'ais-pre-gvngotzeaiwvu7fslcoo56-230779955647.asia-northeast1.run.app',
  ],
  async headers() {
    return [
      {
        // Dynamic pages — no cache taaki fresh content mile
        // Excludes ALL /_next/* paths to avoid breaking Next.js internal caching
        source: '/((?!_next/).*)',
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
