const PLACEHOLDER_HOSTS = new Set([
  'yourdomain.com',
  'www.yourdomain.com',
  'example.com',
  'www.example.com',
  'your-cdn.com',
  'cdn.yourdomain.com',
]);

function normalizeOrigin(raw?: string): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProto);
    if (PLACEHOLDER_HOSTS.has(url.hostname.toLowerCase())) return null;
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return null;
    return url.origin + url.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/**
 * Optional custom CDN origin (Cloudflare, CloudFront, BunnyCDN, R2, etc.)
 * e.g. NEXT_PUBLIC_CDN_URL=https://cdn.gullycast.com
 */
export function getCdnBaseUrl(): string | null {
  return normalizeOrigin(process.env.NEXT_PUBLIC_CDN_URL);
}

/**
 * Optional Cloudinary cloud name for zero-upload Fetch CDN delivery
 * (requires NEXT_PUBLIC_SITE_URL to point to your public origin).
 */
function getCloudinaryCloudName(): string | null {
  const raw = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim();
  if (!raw || raw === 'your_cloud_name') return null;
  return raw;
}

function getPublicSiteOrigin(): string | null {
  return normalizeOrigin(process.env.NEXT_PUBLIC_SITE_URL);
}

export interface CdnImageOptions {
  width?: number;
  quality?: number | 'auto';
  format?: 'auto' | 'avif' | 'webp';
}

/**
 * Resolves a local public asset path (e.g. "/assets/optimized/hero_pink_clean.avif")
 * through the configured CDN, or returns the origin-relative immutable cached path.
 */
export function cdnUrl(assetPath: string, opts?: CdnImageOptions): string {
  if (!assetPath) return assetPath;
  if (/^(https?:)?\/\//i.test(assetPath) || assetPath.startsWith('data:')) {
    return assetPath;
  }

  const normalizedPath = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;

  // 1. Direct Edge CDN origin (Cloudflare / CloudFront / Bunny / R2 / jsDelivr)
  const cdnBase = getCdnBaseUrl();
  if (cdnBase) {
    return `${cdnBase}${normalizedPath}`;
  }

  // 2. Cloudinary Fetch CDN (when cloud name + public site URL are configured)
  const cloudName = getCloudinaryCloudName();
  const siteOrigin = getPublicSiteOrigin();
  if (cloudName && siteOrigin) {
    const transforms = [
      `f_${opts?.format ?? 'auto'}`,
      `q_${opts?.quality ?? 'auto'}`,
      ...(opts?.width ? [`w_${opts.width}`, 'c_limit'] : []),
    ].join(',');
    return `https://res.cloudinary.com/${encodeURIComponent(cloudName)}/image/fetch/${transforms}/${siteOrigin}${normalizedPath}`;
  }

  // 3. Same-origin pre-optimized AVIF/WebP asset served with 1-year immutable CDN cache headers
  return normalizedPath;
}

/**
 * Returns the origin to preconnect/dns-prefetch in <head> when an external CDN is active.
 */
export function getCdnPreconnectOrigin(): string | null {
  const cdnBase = getCdnBaseUrl();
  if (cdnBase) {
    try {
      return new URL(cdnBase).origin;
    } catch {
      return null;
    }
  }
  if (getCloudinaryCloudName() && getPublicSiteOrigin()) {
    return 'https://res.cloudinary.com';
  }
  return null;
}
