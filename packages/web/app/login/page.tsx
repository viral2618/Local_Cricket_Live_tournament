'use client';
import { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { Icon, Wordmark } from '@/components/Icon';
import { Notice, PasswordStrength, Segmented } from '@/components/Ui';
import { useAuthStore } from '@/store/authStore';
import { supabase } from '@/lib/supabase';
import { requestNotificationPermission } from '@/lib/firebase-messaging';
import { anim, useCountUp } from '@/lib/motion';

type Tab = 'user' | 'admin';
type Mode = 'login' | 'signup' | 'forgot';

function StatVal({ val, label, delay }: { val: string; label: string; delay: number }) {
  const shown = useCountUp(val);
  return (
    <div className="opacity-0 animate-fade-in" style={anim(delay)}>
      <p className="gc-score text-[22px]" style={{ color: 'var(--gc-text)' }}>{shown}</p>
      <p className="text-[11.5px] uppercase tracking-[.1em] text-[var(--gc-text-3)] mt-0.5">{label}</p>
    </div>
  );
}

/* ── Left panel: the product story, told flat — no glow, no glass ── */
function LeftPanel({ isAdmin }: { isAdmin: boolean }) {
  const features = isAdmin
    ? ['Create & schedule matches', 'Run multi-camera streams', 'Control live scores', 'Manage advertisements']
    : ['Ball-by-ball live scores', 'Multi-camera streams', 'Live chat with fans', 'Highlight reels & clips'];

/* product truths, not inflated numbers — what the app does, in three words */
  const stats = isAdmin
    ? [{ val: 'Matches', label: 'Create' }, { val: 'Streams', label: 'Manage' }, { val: 'Scores', label: 'Control' }]
    : [{ val: 'Live', label: 'Streaming' }, { val: 'Free', label: 'To watch' }, { val: 'Gully', label: 'Not boardroom' }];

  const accent = isAdmin ? 'var(--gc-ochre)' : 'var(--gc-brand)';
  const accentInk = isAdmin ? 'var(--gc-ochre-ink)' : 'var(--gc-brand)';
  const accentTint = isAdmin ? 'var(--gc-ochre-tint)' : 'var(--gc-brand-tint)';

  return (
    <aside className="hidden lg:flex flex-col justify-between w-[44%] max-w-[560px] p-10 xl:p-14 border-r border-[var(--gc-border)] bg-[var(--gc-surface)]">
      {/* logo — the organiser lockup carries the admin pill, so only one mark shows */}
      <div className="flex items-center gap-3">
        <Wordmark size="lg" admin={isAdmin} priority />
      </div>

      {/* story — elements enter 60ms apart, then the check marks draw in */}
      <div className="flex flex-col gap-7">
        <span
          className={`gc-badge w-fit opacity-0 animate-float-up ${isAdmin ? 'gc-badge--ochre' : 'gc-badge--live'}`}
          style={anim(0)}
        >
          {!isAdmin && <i className="gc-live-dot" />}
          {isAdmin ? 'Organiser access' : 'Live this weekend'}
        </span>

        <h2
          key={isAdmin ? 'h2-admin' : 'h2-user'}
          className="leading-[1.04] opacity-0 animate-float-up"
          style={{
            ...anim(60),
            fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif',
            fontWeight: 700, fontSize: 'clamp(34px, 3.4vw, 50px)', color: 'var(--gc-text)',
          }}
        >
          {isAdmin ? <>Run the show.<br /><span className="gc-chalk">Every ball.</span></> : <>Your gully.<br /><span className="gc-chalk">Your broadcast.</span></>}
        </h2>

        <p className="text-[14.5px] leading-relaxed text-[var(--gc-text-2)] max-w-[38ch] opacity-0 animate-float-up" style={anim(120)}>
          {isAdmin
            ? 'Full control over matches, streams, scores and ads — all from one desk.'
            : 'Ball-by-ball scores, multi-camera streams and live commentary, straight from your local ground.'}
        </p>

        <ul className="flex flex-col gap-2.5">
          {features.map((f, i) => (
            <li key={f} className="flex items-center gap-3 opacity-0 animate-slide-left" style={anim(170 + i * 70)}>
              <span
                className="w-[22px] h-[22px] grid place-items-center rounded-full border shrink-0"
                style={{ background: accentTint, borderColor: accent, color: accentInk }}
              >
                {/* stroke draws itself once the row has landed */}
                <svg
                  className="gc-draw" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"
                  style={{ animationDelay: `${250 + i * 70}ms` }}
                >
                  <path d="M2 6.2 5 9l5-6" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <span className="text-[14px] text-[var(--gc-text-2)]">{f}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* stats + footer */}
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-3 gap-4 pt-5 border-t border-[var(--gc-border)]">
          {stats.map(({ val, label }, i) => (
            <StatVal key={label} val={val} label={label} delay={340 + i * 90} />
          ))}
        </div>
        <p className="text-[12px] text-[var(--gc-text-3)] opacity-0 animate-fade-in" style={anim(560)}>
          &copy; 2025 Gullycast. All rights reserved.
        </p>
      </div>
    </aside>
  );
}

/* ── Main page ── */
function AuthPageInner() {
  const router = useRouter();
  const setAuth = useAuthStore(s => s.setAuth);
  const [tab, setTab] = useState<Tab>('user');
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const [shaking, setShaking] = useState(false);

  const searchParams = useSearchParams();
  const isAdmin = tab === 'admin';
  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);
  const oauthConsumedRef = useRef(false);

  const stopPopupPoll = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const consumeOAuthSession = useCallback(async (silent = false) => {
    if (oauthConsumedRef.current) return false;
    oauthConsumedRef.current = true;
    try {
      const res = await fetch('/api/auth/oauth/session', { credentials: 'include', cache: 'no-store' });
      if (!res.ok) {
        if (!silent) {
          const body = await res.json().catch(() => ({}));
          setError(body.error || 'Google sign-in could not be completed. Please try again.');
          setShaking(true);
        }
        return false;
      }
      const { token, user } = await res.json();
      if (token && user) {
        setAuth(token, user);
        void requestNotificationPermission(undefined, token).catch(() => {});
        router.push('/home');
        return true;
      }
      return false;
    } catch {
      if (!silent) {
        setError('Could not complete Google sign-in. Please try again.');
        setShaking(true);
      }
      return false;
    } finally {
      setLoading(false);
    }
  }, [router, setAuth]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'OAUTH_AUTH_SUCCESS') {
        stopPopupPoll();
        popupRef.current = null;
        void consumeOAuthSession(false);
      } else if (msg.type === 'OAUTH_AUTH_ERROR') {
        stopPopupPoll();
        popupRef.current = null;
        setError(typeof msg.error === 'string' && msg.error ? msg.error : 'Google sign-in failed.');
        setShaking(true);
        setLoading(false);
      }
    }
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      stopPopupPoll();
    };
  }, [consumeOAuthSession, stopPopupPoll]);

  // Show OAuth error if redirected back from failed OAuth
  useEffect(() => {
    const oauthErr = searchParams.get('oauth_error');
    if (oauthErr) {
      setError(oauthErr.slice(0, 220));
    }
    if (searchParams.get('forgot') === '1') {
      setMode('forgot');
    } else if (searchParams.get('mode') === 'signup') {
      setMode('signup');
    }
  }, [searchParams]);

  // Scorer invite emails carry ?email= so the right address is already typed.
  useEffect(() => {
    const invited = searchParams.get('email');
    if (invited) setEmail(invited);
  }, [searchParams]);

  const pwStrength = [password.length >= 8, /[A-Z]/.test(password), /[0-9]/.test(password)];
  const pwCount = pwStrength.filter(Boolean).length;
  const pwLabel = pwCount <= 1 ? 'Weak — add uppercase & number' : pwCount === 2 ? 'Medium — almost there' : 'Strong password';

  function switchTab(t: Tab) { setTab(t); setMode('login'); setError(''); setInfo(''); setEmail(''); setPassword(''); setInviteCode(''); }
  function switchMode(m: Mode) { setMode(m); setError(''); setInfo(''); setEmail(''); setPassword(''); setInviteCode(''); }

  function fail(msg: string) { setError(msg); setShaking(true); }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setInfo(''); setLoading(true);
    try {
      if (mode === 'forgot') {
        const res = await apiFetch('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim().toLowerCase() }),
        });
        setInfo(res?.message || 'If an account exists for that email, we sent a password reset link.');
      } else if (mode === 'signup') {
        await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            password,
            role: isAdmin ? 'admin' : 'viewer',
            ...(isAdmin ? { inviteCode: inviteCode.trim() } : {}),
          }),
        });
        setInfo('Account created! Check your email to verify.');
      } else {
        const { token, user } = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
        });
        setAuth(token, user);
        void requestNotificationPermission(undefined, token).catch(() => {});
        if (isAdmin) {
          if (user.role !== 'admin') { fail('You are not an admin.'); setLoading(false); return; }
          router.push('/admin');
        } else {
          router.push('/home');
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Something went wrong';
      if (msg.includes('verify your email') || msg.includes('EMAIL_NOT_VERIFIED')) {
        router.push(`/verify-email?email=${encodeURIComponent(email)}`);
      } else {
        fail(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogle() {
    setError('');
    setInfo('');
    setLoading(true);
    oauthConsumedRef.current = false;
    stopPopupPoll();

    let inIframe = false;
    try {
      inIframe = window.self !== window.top;
    } catch {
      inIframe = true;
    }

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        skipBrowserRedirect: true,
      },
    });
    if (error || !data?.url) {
      fail(
        error?.message?.includes('not enabled')
          ? 'Google sign-in not configured yet.'
          : error?.message || 'Could not start Google sign-in.'
      );
      setLoading(false);
      return;
    }

    // Outside iframes (installed PWA, mobile browsers, standalone desktop),
    // redirect directly inside the app so no OS/browser popup permission is requested.
    if (!inIframe) {
      window.location.assign(data.url);
      return;
    }

    const popup = window.open(data.url, 'gc_google_login', 'width=600,height=700');
    if (!popup) {
      window.location.assign(data.url);
      return;
    }
    popupRef.current = popup;

    pollRef.current = window.setInterval(() => {
      if (!popupRef.current || popupRef.current.closed) {
        stopPopupPoll();
        popupRef.current = null;
        // Handle COOP severing window.opener or user closing popup after success
        void consumeOAuthSession(true);
      }
    }, 500);
  }

  const ctaClass = isAdmin ? 'gc-btn gc-btn--ochre' : 'gc-btn gc-btn--primary';

  return (
    <div className="min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)] flex">

      <LeftPanel isAdmin={isAdmin} />

      {/* ── form column ── */}
      <main className="flex-1 flex items-center justify-center p-5 sm:p-8 overflow-y-auto">
        <div className="gc-card w-full max-w-[432px] p-6 sm:p-8 flex flex-col gap-5 my-4">

          {/* mobile logo — flips to the organiser lockup on the admin tab */}
          <div className="flex lg:hidden items-center justify-center mb-1 opacity-0 animate-float-up" style={anim(0)}>
            <Wordmark size="md" admin={isAdmin} />
          </div>

          {/* role toggle — the thumb slides between the two roles */}
          <div className="opacity-0 animate-float-up" style={anim(60)}>
            <Segmented<Tab>
              label="Account type"
              value={tab}
              onChange={switchTab}
              items={[
                { value: 'user', label: 'Player / Fan', icon: 'user' },
                { value: 'admin', label: 'Organiser', icon: 'shield' },
              ]}
            />
          </div>

          {/* heading — remounts (and floats up again) on every tab/mode change */}
          <div
            key={`${tab}-${mode}`}
            className="flex flex-col gap-1.5 opacity-0 animate-float-up"
            style={anim(120)}
          >
            <h1 className="gc-h1">
              {mode === 'forgot'
                ? 'Reset password'
                : isAdmin
                  ? mode === 'login' ? 'Organiser sign in' : 'Create organiser account'
                  : mode === 'login' ? 'Welcome back' : 'Create your account'}
            </h1>
            <p className="text-[13.5px] text-[var(--gc-text-2)]">
              {mode === 'forgot'
                ? 'Enter your email and we\u2019ll send you a secure reset link.'
                : isAdmin
                  ? mode === 'login' ? 'Sign in to run today\u2019s broadcast.' : 'Register as an organiser to run matches.'
                  : mode === 'login' ? 'Sign in to watch your local cricket, live.' : 'Free forever. Made for the ground.'}
            </p>
          </div>

          {/* admin notice */}
          {isAdmin && mode !== 'forgot' && (
            <Notice tone="ochre" icon="shield">Restricted area — organiser credentials only.</Notice>
          )}

          {/* Google */}
          {!isAdmin && mode !== 'forgot' && (
            <div className="flex flex-col gap-5 opacity-0 animate-float-up" style={anim(180)}>
              <button
                onClick={handleGoogle} disabled={loading}
                className="gc-btn gc-btn--secondary w-full min-h-[46px]"
              >
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                </svg>
                <span>Continue with Google</span>
              </button>

              <div className="flex items-center gap-3" aria-hidden="true">
                <span className="flex-1 h-px bg-[var(--gc-border)]" />
                <span className="text-[12px] text-[var(--gc-text-3)]">or with email</span>
                <span className="flex-1 h-px bg-[var(--gc-border)]" />
              </div>
            </div>
          )}

          {/* alerts */}
          {error && <Notice tone="red" icon="alert">{error}</Notice>}
          {info && <Notice tone="green" icon="checkCircle">{info}</Notice>}

          {/* form — wrong credentials give the whole form a short shake */}
          <div
            className="opacity-0 animate-float-up"
            style={anim(240)}
            onAnimationEnd={() => setShaking(false)}
          >
            <form onSubmit={handleSubmit} className={`flex flex-col gap-4 ${shaking ? 'animate-shake' : ''}`}>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="email" className="gc-label">Email</label>
              <div className="relative gc-fwrap">
                <span className="gc-ficon absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                  <Icon name="mail" size={15} />
                </span>
                <input
                  id="email" type="email" placeholder="you@example.com" autoComplete="email"
                  value={email} onChange={e => setEmail(e.target.value)} required
                  className="gc-input pl-9!"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="password" className="gc-label">Password</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => { setMode('forgot'); setError(''); setInfo(''); setPassword(''); }}
                      className="text-[12.5px] font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-colors cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative gc-fwrap">
                  <span className="gc-ficon absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                    <Icon name="lock" size={15} />
                  </span>
                  <input
                    id="password" type={showPass ? 'text' : 'password'}
                    placeholder={mode === 'signup' ? 'Min 8 chars, 1 uppercase, 1 number' : '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password} onChange={e => setPassword(e.target.value)} required
                    className="gc-input pl-9! pr-11!"
                  />
                  <button
                    type="button" onClick={() => setShowPass(!showPass)}
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors"
                  >
                    {/* icon pops softly on every toggle */}
                    <span key={showPass ? 'show' : 'hide'} className="animate-pop-soft inline-flex">
                      <Icon name={showPass ? 'eyeOff' : 'eye'} size={16} />
                    </span>
                  </button>
                </div>

                {mode === 'signup' && password.length > 0 && (
                  <PasswordStrength level={(pwCount as 0 | 1 | 2 | 3)} label={pwLabel} />
                )}
              </div>
            )}

            {isAdmin && mode === 'signup' && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="invite-code" className="gc-label">Organiser invite code</label>
                <div className="relative gc-fwrap">
                  <span className="gc-ficon absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                    <Icon name="shield" size={15} />
                  </span>
                  <input
                    id="invite-code"
                    type="password"
                    placeholder="Enter organiser invite code"
                    autoComplete="off"
                    value={inviteCode}
                    onChange={e => setInviteCode(e.target.value)}
                    required
                    className="gc-input pl-9!"
                  />
                </div>
              </div>
            )}

            {/* the CTA — one loud button on the whole page; the arrow nudges on hover */}
            <button type="submit" disabled={loading} className={`${ctaClass} group w-full min-h-[50px]! px-6 text-[16px]! mt-1`}>
              {loading ? (
                <>
                  <span className="gc-spin" aria-hidden="true" />
                  <span>
                    {mode === 'forgot'
                      ? 'Sending link\u2026'
                      : mode === 'login'
                        ? 'Signing in\u2026'
                        : 'Creating account\u2026'}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {mode === 'forgot'
                      ? 'Send reset link'
                      : mode === 'login'
                        ? isAdmin ? 'Sign in to organise' : 'Sign in'
                        : isAdmin ? 'Create organiser account' : 'Create free account'}
                  </span>
                  <span className="inline-flex transition-transform duration-200 ease-out group-hover:translate-x-1">
                    <Icon name="arrowR" size={18} strokeWidth={2.5} />
                  </span>
                </>
              )}
            </button>
            </form>
          </div>

          {/* switch mode */}
          <div className="flex flex-col gap-2 text-center opacity-0 animate-float-up" style={anim(300)}>
            {mode === 'forgot' ? (
              <p className="text-[13.5px] text-[var(--gc-text-2)]">
                Remembered your password?{' '}
                <button type="button" onClick={() => switchMode('login')} className="font-bold text-[var(--gc-brand)] hover:text-[var(--gc-brand-press)] transition-colors cursor-pointer">
                  Back to sign in
                </button>
              </p>
            ) : mode === 'login' ? (
              <>
                <p className="text-[13.5px] text-[var(--gc-text-2)]">
                  New to Gullycast?{' '}
                  <button onClick={() => switchMode('signup')} className="font-bold text-[var(--gc-brand)] hover:text-[var(--gc-brand-press)] transition-colors">
                    Create an account
                  </button>
                </p>
                {!isAdmin && (
                  <p className="text-[12px] text-[var(--gc-text-3)]">
                    Didn&apos;t get the verification email?{' '}
                    <button onClick={() => router.push(`/verify-email?email=${encodeURIComponent(email)}`)} className="font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] transition-colors">
                      Resend
                    </button>
                  </p>
                )}
              </>
            ) : (
              <p className="text-[13.5px] text-[var(--gc-text-2)]">
                Already have an account?{' '}
                <button onClick={() => switchMode('login')} className="font-bold text-[var(--gc-brand)] hover:text-[var(--gc-brand-press)] transition-colors">
                  Sign in
                </button>
              </p>
            )}

            <p className="text-[12px] text-[var(--gc-text-3)]">
              By continuing, you agree to our{' '}
              <Link href="/terms" className="text-[var(--gc-text-2)] hover:text-[var(--gc-text)] underline underline-offset-2 transition-colors">Terms</Link>
              {' & '}
              <Link href="/privacy" className="text-[var(--gc-text-2)] hover:text-[var(--gc-text)] underline underline-offset-2 transition-colors">Privacy Policy</Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense>
      <AuthPageInner />
    </Suspense>
  );
}
