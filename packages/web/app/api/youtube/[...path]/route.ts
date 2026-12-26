import { NextRequest, NextResponse } from 'next/server';

function resolveApiUrl(): string | null {
  const raw = (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || '').trim();
  if (!raw || /your-api\.up\.railway\.app|yourdomain\.com/i.test(raw)) {
    if (process.env.VERCEL === '1') return null;
    return 'http://127.0.0.1:3000';
  }
  return raw.replace(/\/+$/, '');
}

function isHttpsRequest(request: NextRequest): boolean {
  const proto = request.headers.get('x-forwarded-proto');
  if (proto) return proto.split(',')[0].trim() === 'https';
  return request.url.startsWith('https://');
}

function sanitizeUpstreamUrl(apiUrl: string, pathSegments: string[], request: NextRequest): string {
  const safePath = pathSegments.map((s) => encodeURIComponent(s)).join('/');
  const search = request.nextUrl.search || '';
  return `${apiUrl}/api/youtube/${safePath}${search}`;
}

async function proxyYouTube(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  const { path } = await context.params;
  if (!Array.isArray(path) || path.length === 0) {
    return NextResponse.json({ error: 'Invalid YouTube API path' }, { status: 400 });
  }

  const apiUrl = resolveApiUrl();
  if (!apiUrl) {
    return NextResponse.json(
      {
        error:
          'API_URL / NEXT_PUBLIC_API_URL is not configured in Vercel Environment Variables. Set it to your API URL (e.g. https://api.gullycast.dpdns.org) and redeploy.',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const targetUrl = sanitizeUpstreamUrl(apiUrl, path, request);
  const incomingOrigin =
    request.headers.get('origin') ||
    `${isHttpsRequest(request) ? 'https' : 'http'}://${request.headers.get('host') || request.nextUrl.host}`;

  const forwardHeaders = new Headers();
  const cookie = request.headers.get('cookie');
  if (cookie) forwardHeaders.set('cookie', cookie);
  const auth = request.headers.get('authorization');
  if (auth) forwardHeaders.set('authorization', auth);
  const contentType = request.headers.get('content-type');
  if (contentType) forwardHeaders.set('content-type', contentType);
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    forwardHeaders.set('origin', incomingOrigin);
  }
  forwardHeaders.set('accept', request.headers.get('accept') || '*/*');

  const isHttps = isHttpsRequest(request);
  forwardHeaders.set('x-forwarded-proto', isHttps ? 'https' : 'http');

  let body: ArrayBuffer | undefined;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const buf = await request.arrayBuffer();
    if (buf.byteLength > 0) body = buf;
  }

  try {
    const upstream = await fetch(targetUrl, {
      method: request.method,
      headers: forwardHeaders,
      body,
      cache: 'no-store',
      redirect: 'manual',
    });

    const upstreamContentType = upstream.headers.get('content-type') || 'application/json; charset=utf-8';
    const rawBody = await upstream.arrayBuffer();

    const responseHeaders = new Headers({
      'Content-Type': upstreamContentType,
      'Cache-Control': 'no-store',
    });

    const location = upstream.headers.get('location');
    if (location) {
      responseHeaders.set('location', location);
    }

    const setCookies =
      typeof upstream.headers.getSetCookie === 'function'
        ? upstream.headers.getSetCookie()
        : upstream.headers.get('set-cookie')
          ? [upstream.headers.get('set-cookie') as string]
          : [];

    for (const rawCookie of setCookies) {
      if (!rawCookie) continue;
      // Strip any upstream Domain= so the cookie binds to the frontend origin (gullycast.dpdns.org)
      let normalized = rawCookie.replace(/;\s*domain=[^;]+/gi, '');
      if (!isHttps) {
        normalized = normalized.replace(/;\s*secure/gi, '').replace(/;\s*samesite=none/gi, '; SameSite=Lax');
      }
      responseHeaders.append('set-cookie', normalized);
    }

    return new NextResponse(rawBody, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return NextResponse.json(
      { error: `Could not reach YouTube backend API at ${apiUrl}. Check if the API server is online.` },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyYouTube(request, context);
}

export async function POST(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyYouTube(request, context);
}

export async function PUT(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyYouTube(request, context);
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyYouTube(request, context);
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyYouTube(request, context);
}
