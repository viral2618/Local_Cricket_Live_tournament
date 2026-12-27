import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';

function resolveApiUrl(): string {
  const raw = (process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || '').trim();
  if (!raw || /your-api\.up\.railway\.app|yourdomain\.com/i.test(raw)) {
    return 'http://127.0.0.1:3000';
  }
  return raw.replace(/\/+$/, '');
}
const OAUTH_HANDOFF_COOKIE = 'gc_oauth_handoff';

function renderPopupHtml(
  payload: { type: 'OAUTH_AUTH_SUCCESS' } | { type: 'OAUTH_AUTH_ERROR'; error: string },
  fallbackPath: string
): string {
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const safeFallback = JSON.stringify(fallbackPath).replace(/</g, '\\u003c');
  const statusText =
    payload.type === 'OAUTH_AUTH_SUCCESS'
      ? 'Signed in! This window will close automatically.'
      : 'Sign-in could not be completed. Returning to GullyCast...';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>GullyCast Sign In</title></head>
  <body style="font-family:system-ui,-apple-system,sans-serif;background:#141210;color:#f4efe6;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
    <script>
      (function () {
        var msg = ${safeJson};
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(msg, window.location.origin);
            window.close();
            return;
          }
        } catch (e) {}
        window.location.replace(${safeFallback});
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}

function errorResponse(webUrl: string, message: string, status = 400): NextResponse {
  const fallbackPath = `${webUrl}/login?oauth_error=${encodeURIComponent(message)}`;
  return new NextResponse(
    renderPopupHtml({ type: 'OAUTH_AUTH_ERROR', error: message }, fallbackPath),
    {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    }
  );
}

export async function GET(request: NextRequest) {
  const origin = new URL(request.url).origin;
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0].trim();
  const webUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_WEB_URL || origin).replace(/\/+$/, '');
  const isHttps = webUrl.startsWith('https://') || forwardedProto === 'https';
  const { searchParams } = new URL(request.url);

  // Supabase server-side error
  const error = searchParams.get('error');
  const errorDesc = searchParams.get('error_description');
  if (error) {
    return errorResponse(webUrl, errorDesc || error, 400);
  }

  const code = searchParams.get('code');
  if (!code) {
    return errorResponse(webUrl, 'No authorization code received', 400);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return errorResponse(webUrl, 'Supabase is not configured', 500);
  }

  const cookieStore = await cookies();

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) =>
          cookieStore.set(name, value, {
            ...options,
            path: '/',
            sameSite: isHttps ? 'none' : 'lax',
            secure: isHttps,
          })
        );
      },
    },
  });

  const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

  if (exchangeError || !data.session?.access_token) {
    return errorResponse(webUrl, exchangeError?.message || 'Session exchange failed', 400);
  }

  // Exchange Supabase token for our app JWT + single-use handoff code
  try {
    const apiRes = await fetch(`${resolveApiUrl()}/api/auth/oauth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ access_token: data.session.access_token }),
    });

    if (!apiRes.ok) {
      const body = await apiRes.json().catch(() => ({}));
      return errorResponse(webUrl, body.error || 'API login failed', 400);
    }

    const { handoffCode } = await apiRes.json();
    if (!handoffCode || typeof handoffCode !== 'string') {
      return errorResponse(webUrl, 'Failed to create sign-in session', 500);
    }

    const rawNext = searchParams.get('next') || '';
    const safeNext = /^\/(claim\/[A-Za-z0-9_-]{8,128}|profile|dev)$/.test(rawNext) ? rawNext : '';
    const completeUrl = safeNext
      ? `${webUrl}/auth/complete?next=${encodeURIComponent(safeNext)}`
      : `${webUrl}/auth/complete`;

    const res = new NextResponse(
      renderPopupHtml({ type: 'OAUTH_AUTH_SUCCESS' }, completeUrl),
      {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      }
    );

    res.cookies.set(OAUTH_HANDOFF_COOKIE, handoffCode, {
      httpOnly: true,
      secure: isHttps,
      sameSite: isHttps ? 'none' : 'lax',
      path: '/',
      maxAge: 120,
    });

    return res;
  } catch {
    return errorResponse(webUrl, 'Server error during Google sign-in', 500);
  }
}
