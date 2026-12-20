import { NextRequest, NextResponse } from 'next/server';

const OAUTH_HANDOFF_COOKIE = 'gc_oauth_handoff';

function resolveApiUrl(): string {
  const raw = (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || '').trim();
  if (!raw || /your-api\.up\.railway\.app|yourdomain\.com/i.test(raw)) {
    return 'http://127.0.0.1:3000';
  }
  return raw.replace(/\/+$/, '');
}

function isHttpsRequest(request: NextRequest): boolean {
  const proto = request.headers.get('x-forwarded-proto');
  if (proto) return proto.split(',')[0].trim() === 'https';
  return request.url.startsWith('https://');
}

function clearHandoffCookie(res: NextResponse, secure: boolean) {
  res.cookies.set(OAUTH_HANDOFF_COOKIE, '', {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function GET(request: NextRequest) {
  const secure = isHttpsRequest(request);
  const code = request.cookies.get(OAUTH_HANDOFF_COOKIE)?.value;

  if (!code || !/^[a-f0-9]{32,128}$/i.test(code)) {
    const res = NextResponse.json(
      { error: 'OAuth session expired or already used' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
    clearHandoffCookie(res, secure);
    return res;
  }

  const apiUrl = resolveApiUrl();
  try {
    const upstream = await fetch(`${apiUrl}/api/auth/oauth/session`, {
      method: 'GET',
      headers: {
        Cookie: `${OAUTH_HANDOFF_COOKIE}=${encodeURIComponent(code)}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
    });

    const data = await upstream.json().catch(() => ({
      error: upstream.ok ? 'Invalid session response' : 'OAuth session expired or already used',
    }));

    const res = NextResponse.json(data, {
      status: upstream.status,
      headers: { 'Cache-Control': 'no-store' },
    });
    clearHandoffCookie(res, secure);
    return res;
  } catch {
    const res = NextResponse.json(
      { error: 'Could not reach authentication server. Please try again.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
    clearHandoffCookie(res, secure);
    return res;
  }
}
