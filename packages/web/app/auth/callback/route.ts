import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:3000';

export async function GET(request: NextRequest) {
  const origin = new URL(request.url).origin;
  const WEB_URL = process.env.NEXT_PUBLIC_WEB_URL || origin;
  const { searchParams } = new URL(request.url);

  // Supabase server-side error
  const error = searchParams.get('error');
  const errorDesc = searchParams.get('error_description');
  if (error) {
    const msg = encodeURIComponent(errorDesc || error);
    return NextResponse.redirect(`${WEB_URL}/login?oauth_error=${msg}`);
  }

  const code = searchParams.get('code');
  if (!code) {
    return NextResponse.redirect(`${WEB_URL}/login?oauth_error=No+code+received`);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.redirect(`${WEB_URL}/login?oauth_error=Supabase+not+configured`);
  }

  const cookieStore = await cookies();

  const supabase = createServerClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        },
      },
    }
  );

  const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

  if (exchangeError || !data.session?.access_token) {
    const msg = encodeURIComponent(exchangeError?.message || 'Session exchange failed');
    return NextResponse.redirect(`${WEB_URL}/login?oauth_error=${msg}`);
  }

  // Exchange Supabase token for our app JWT
  try {
    const apiRes = await fetch(`${API_URL}/api/auth/oauth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ access_token: data.session.access_token }),
    });

    if (!apiRes.ok) {
      const body = await apiRes.json().catch(() => ({}));
      const msg = encodeURIComponent(body.error || 'API login failed');
      return NextResponse.redirect(`${WEB_URL}/login?oauth_error=${msg}`);
    }

    const { token, user } = await apiRes.json();

    // Pass token to client via query param — client will store in zustand
    const redirectUrl = new URL('/auth/complete', WEB_URL);
    redirectUrl.searchParams.set('token', token);
    redirectUrl.searchParams.set('user', encodeURIComponent(JSON.stringify(user)));
    return NextResponse.redirect(redirectUrl.toString());

  } catch {
    return NextResponse.redirect(`${WEB_URL}/login?oauth_error=Server+error`);
  }
}
