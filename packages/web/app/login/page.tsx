'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { supabase } from '@/lib/supabase';
import CricketLogo from '@/components/CricketLogo';

type Tab = 'user' | 'admin';
type Mode = 'login' | 'signup';

// ── Left Panel ────────────────────────────────────────────────
function LeftPanel({ isAdmin }: { isAdmin: boolean }) {
  const features = isAdmin
    ? ['Create & schedule matches', 'Add multi-camera streams', 'Control live scores', 'Manage advertisements']
    : ['Ball-by-ball live scores', 'Multi-camera switching', 'Live chat with fans', 'Highlight reels & clips'];

  const stats = isAdmin
    ? [{ val: 'Matches', label: 'Create' }, { val: 'Streams', label: 'Manage' }, { val: 'Live', label: 'Control' }]
    : [{ val: '50K+', label: 'Viewers' }, { val: '200+', label: 'Matches' }, { val: '4K', label: 'Quality' }];

  return (
    <div className={`hidden lg:flex flex-col justify-between w-[45%] p-12 relative overflow-hidden flex-shrink-0 ${
      isAdmin
        ? 'bg-gradient-to-br from-[#1a1200] via-[#110e00] to-[#0a0a0f]'
        : 'bg-gradient-to-br from-[#071a0f] via-[#050f0a] to-[#0a0a0f]'
    }`}>

      {/* Blobs */}
      <div className={`absolute -top-24 -left-24 w-[500px] h-[500px] rounded-full blur-[120px] pointer-events-none ${isAdmin ? 'bg-yellow-500/10' : 'bg-green-500/10'}`} />
      <div className={`absolute -bottom-24 -right-24 w-[400px] h-[400px] rounded-full blur-[100px] pointer-events-none ${isAdmin ? 'bg-amber-600/8' : 'bg-emerald-600/8'}`} />

      {/* Grid pattern */}
      <div className="absolute inset-0 opacity-[0.025]"
        style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,1) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,1) 1px,transparent 1px)', backgroundSize: '40px 40px' }} />

      {/* Logo */}
      <div className="relative z-10 flex items-center gap-3">
        <div className={`w-11 h-11 rounded-xl flex items-center justify-center border ${isAdmin ? 'bg-yellow-500/15 border-yellow-500/20' : 'bg-green-500/10 border-green-500/15'}`}>
          {isAdmin
            ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#eab308" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            : <CricketLogo size={38} />
          }
        </div>
        <div>
          <p className="text-white font-bold text-lg tracking-tight leading-none">CricketLive</p>
          <p className={`text-xs mt-0.5 ${isAdmin ? 'text-yellow-500/70' : 'text-green-500/70'}`}>
            {isAdmin ? 'Admin Portal' : 'T20 Cricket Platform'}
          </p>
        </div>
      </div>

      {/* Center content */}
      <div className="relative z-10 flex flex-col gap-8">

        {/* Badge */}
        <div className={`inline-flex items-center gap-2 w-fit rounded-full px-4 py-1.5 border ${isAdmin ? 'bg-yellow-500/10 border-yellow-500/20' : 'bg-green-500/10 border-green-500/20'}`}>
          <span className={`w-2 h-2 rounded-full animate-pulse ${isAdmin ? 'bg-yellow-400' : 'bg-green-400'}`} />
          <span className={`text-xs font-semibold uppercase tracking-widest ${isAdmin ? 'text-yellow-400' : 'text-green-400'}`}>
            {isAdmin ? 'Admin Access' : 'Live Now'}
          </span>
        </div>

        {/* Heading */}
        <div className="flex flex-col gap-3">
          <h2 className="text-5xl font-black text-white leading-[1.05] tracking-tight">
            {isAdmin
              ? <><span className="text-white">Manage</span><br /><span className="text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 to-amber-500">Everything</span></>
              : <><span className="text-white">Watch Cricket</span><br /><span className="text-transparent bg-clip-text bg-gradient-to-r from-green-400 to-emerald-400">Live & Free</span></>
            }
          </h2>
          <p className="text-zinc-400 text-sm leading-relaxed max-w-xs">
            {isAdmin
              ? 'Full control over matches, streams, scores and ads — all from one dashboard.'
              : 'Ball-by-ball updates, multi-camera streams, and live commentary — all in one place.'}
          </p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-3">
          {stats.map(({ val, label }) => (
            <div key={label} className="bg-white/[0.04] border border-white/[0.07] rounded-2xl p-4 text-center backdrop-blur-sm">
              <p className={`font-black text-lg ${isAdmin ? 'text-yellow-400' : 'text-green-400'}`}>{val}</p>
              <p className="text-zinc-600 text-xs mt-0.5">{label}</p>
            </div>
          ))}
        </div>

        {/* Features */}
        <div className="flex flex-col gap-2.5">
          {features.map((f, i) => (
            <div key={f} className="flex items-center gap-3 opacity-0 animate-slide-left"
              style={{ animationDelay: `${i * 80}ms`, animationFillMode: 'forwards' }}>
              <div className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 ${isAdmin ? 'bg-yellow-500/20' : 'bg-green-500/20'}`}>
                <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke={isAdmin ? '#eab308' : '#22c55e'} strokeWidth="3">
                  <path d="M20 6 9 17l-5-5"/>
                </svg>
              </div>
              <span className="text-zinc-400 text-sm">{f}</span>
            </div>
          ))}
        </div>
      </div>

      <p className="relative z-10 text-zinc-700 text-xs">© 2025 CricketLive. All rights reserved.</p>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────
export default function AuthPage() {
  const router = useRouter();
  const setAuth = useAuthStore(s => s.setAuth);
  const [tab, setTab] = useState<Tab>('user');
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  const isAdmin = tab === 'admin';

  const pwStrength = [password.length >= 8, /[A-Z]/.test(password), /[0-9]/.test(password)];
  const pwCount = pwStrength.filter(Boolean).length;

  function switchTab(t: Tab) { setTab(t); setMode('login'); setError(''); setInfo(''); setEmail(''); setPassword(''); }
  function switchMode(m: Mode) { setMode(m); setError(''); setInfo(''); setEmail(''); setPassword(''); }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setInfo(''); setLoading(true);
    try {
      if (mode === 'signup') {
        await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ email, password, role: isAdmin ? 'admin' : 'viewer' }),
        });
        setInfo('Account created! Check your email to verify.');
      } else {
        const { token, user } = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuth(token, user);
        if (isAdmin) {
          if (user.role !== 'admin') { setError('You are not an admin.'); setLoading(false); return; }
          router.push('/admin');
        } else {
          router.push('/');
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Something went wrong';
      if (msg.includes('verify your email') || msg.includes('EMAIL_NOT_VERIFIED')) {
        router.push(`/verify-email?email=${encodeURIComponent(email)}`);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogle() {
    setError(''); setLoading(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      setError(error.message.includes('not enabled') ? 'Google sign-in not configured yet.' : error.message);
      setLoading(false);
    }
  }

  const accentBtn = isAdmin
    ? 'bg-gradient-to-r from-yellow-500 to-amber-500 hover:from-yellow-400 hover:to-amber-400 text-black shadow-lg shadow-yellow-500/25'
    : 'bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-400 hover:to-emerald-400 text-white shadow-lg shadow-green-500/25';

  const accentFocus = isAdmin ? 'focus:border-yellow-500/50 focus:ring-1 focus:ring-yellow-500/20' : 'focus:border-green-500/50 focus:ring-1 focus:ring-green-500/20';

  return (
    <div className="min-h-screen bg-[#09090f] flex">

      <LeftPanel isAdmin={isAdmin} />

      {/* ── Right Panel ── */}
      <div className="flex-1 flex items-center justify-center p-5 sm:p-8 overflow-y-auto">
        <div className="w-full max-w-[400px] flex flex-col gap-5 py-6 opacity-0 animate-float-up" style={{ animationFillMode: 'forwards' }}>

          {/* Mobile logo */}
          <div className="flex lg:hidden items-center gap-2.5 justify-center mb-1">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center border ${isAdmin ? 'bg-yellow-500/15 border-yellow-500/20' : 'bg-green-500/10 border-green-500/15'}`}>
              {isAdmin
                ? <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#eab308" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                : <CricketLogo size={34} />
              }
            </div>
            <span className="text-white font-bold text-lg">CricketLive</span>
          </div>

          {/* ── User / Admin toggle ── */}
          <div className="flex bg-white/[0.04] border border-white/[0.07] rounded-2xl p-1.5 gap-1.5">
            {(['user', 'admin'] as Tab[]).map(t => (
              <button key={t} onClick={() => switchTab(t)}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-bold transition-all duration-200 ${
                  tab === t
                    ? t === 'admin'
                      ? 'bg-gradient-to-r from-yellow-500 to-amber-500 text-black shadow-lg shadow-yellow-500/30'
                      : 'bg-gradient-to-r from-green-500 to-emerald-500 text-white shadow-lg shadow-green-500/30'
                    : 'text-zinc-600 hover:text-zinc-300'
                }`}>
                {t === 'user'
                  ? <><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>User</>
                  : <><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>Admin</>
                }
              </button>
            ))}
          </div>

          {/* ── Heading ── */}
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-black text-white tracking-tight">
              {isAdmin
                ? mode === 'login' ? 'Admin Sign In' : 'Create Admin Account'
                : mode === 'login' ? 'Welcome back 👋' : 'Join CricketLive'}
            </h1>
            <p className="text-zinc-500 text-sm">
              {isAdmin
                ? mode === 'login' ? 'Access your admin dashboard' : 'Register a new admin account'
                : mode === 'login' ? 'Sign in to watch live cricket' : 'Join thousands of cricket fans'}
            </p>
          </div>

          {/* ── Login / Signup tabs ── */}
          <div className="flex bg-white/[0.04] border border-white/[0.07] rounded-xl p-1 gap-1">
            {(['login', 'signup'] as Mode[]).map(m => (
              <button key={m} onClick={() => switchMode(m)}
                className={`flex-1 py-2 rounded-lg text-sm font-semibold transition-all duration-200 ${
                  mode === m
                    ? isAdmin
                      ? 'bg-yellow-500 text-black shadow-md shadow-yellow-500/20'
                      : 'bg-green-500 text-white shadow-md shadow-green-500/20'
                    : 'text-zinc-600 hover:text-zinc-300'
                }`}>
                {m === 'login' ? 'Sign In' : 'Sign Up'}
              </button>
            ))}
          </div>

          {/* Admin warning */}
          {isAdmin && (
            <div className="flex items-center gap-3 bg-yellow-500/[0.07] border border-yellow-500/20 rounded-xl px-4 py-3">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#eab308" strokeWidth="2" className="flex-shrink-0">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              </svg>
              <p className="text-yellow-400/80 text-xs">Restricted area — admin credentials only</p>
            </div>
          )}

          {/* Google OAuth */}
          {!isAdmin && (
            <>
              <button onClick={handleGoogle} disabled={loading}
                className="flex items-center justify-center gap-3 w-full py-3 rounded-xl bg-white/[0.05] border border-white/[0.09] text-white text-sm font-medium hover:bg-white/[0.09] hover:border-white/[0.15] transition-all duration-200 disabled:opacity-50 group">
                <svg width="18" height="18" viewBox="0 0 48 48">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                </svg>
                <span className="group-hover:translate-x-0.5 transition-transform">Continue with Google</span>
              </button>

              <div className="flex items-center gap-3">
                <div className="flex-1 h-px bg-white/[0.06]" />
                <span className="text-zinc-700 text-xs">or with email</span>
                <div className="flex-1 h-px bg-white/[0.06]" />
              </div>
            </>
          )}

          {/* Alerts */}
          {error && (
            <div className="flex items-start gap-3 bg-red-500/[0.08] border border-red-500/20 rounded-xl px-4 py-3 animate-scale-in">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#f87171" strokeWidth="2" className="flex-shrink-0 mt-0.5">
                <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              <p className="text-red-400 text-sm">{error}</p>
            </div>
          )}
          {info && (
            <div className="flex items-start gap-3 bg-green-500/[0.08] border border-green-500/20 rounded-xl px-4 py-3 animate-scale-in">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2" className="flex-shrink-0 mt-0.5">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4 12 14.01l-3-3"/>
              </svg>
              <p className="text-green-400 text-sm">{info}</p>
            </div>
          )}

          {/* ── Form ── */}
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">

            {/* Email */}
            <div className="flex flex-col gap-1.5">
              <label className="text-zinc-400 text-xs font-semibold uppercase tracking-wider">Email</label>
              <div className="relative">
                <svg className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-600" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
                </svg>
                <input
                  type="email" placeholder="you@example.com"
                  value={email} onChange={e => setEmail(e.target.value)} required
                  className={`w-full pl-10 pr-4 py-3 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white placeholder-zinc-700 text-sm outline-none transition-all ${accentFocus}`}
                />
              </div>
            </div>

            {/* Password */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label className="text-zinc-400 text-xs font-semibold uppercase tracking-wider">Password</label>
                {mode === 'login' && !isAdmin && (
                  <button type="button" className={`text-xs transition-colors ${isAdmin ? 'text-yellow-500 hover:text-yellow-400' : 'text-green-500 hover:text-green-400'}`}>
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <svg className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-600" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                </svg>
                <input
                  type={showPass ? 'text' : 'password'}
                  placeholder={mode === 'signup' ? 'Min 8 chars, 1 uppercase, 1 number' : '••••••••'}
                  value={password} onChange={e => setPassword(e.target.value)} required
                  className={`w-full pl-10 pr-12 py-3 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white placeholder-zinc-700 text-sm outline-none transition-all ${accentFocus}`}
                />
                <button type="button" onClick={() => setShowPass(!showPass)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-600 hover:text-zinc-300 transition-colors">
                  {showPass
                    ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                    : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  }
                </button>
              </div>

              {/* Password strength */}
              {mode === 'signup' && password.length > 0 && (
                <div className="flex flex-col gap-1.5 mt-0.5">
                  <div className="flex gap-1.5">
                    {pwStrength.map((ok, i) => (
                      <div key={i} className={`flex-1 h-1 rounded-full transition-all duration-300 ${ok ? ['bg-red-500','bg-yellow-500','bg-green-500'][Math.min(pwCount-1,2)] : 'bg-white/[0.06]'}`} />
                    ))}
                  </div>
                  <p className="text-xs">
                    {pwCount === 0 && <span className="text-zinc-600">Too weak</span>}
                    {pwCount === 1 && <span className="text-red-400">Weak — add uppercase & number</span>}
                    {pwCount === 2 && <span className="text-yellow-400">Medium — almost there!</span>}
                    {pwCount === 3 && <span className="text-green-400">Strong password ✓</span>}
                  </p>
                </div>
              )}
            </div>

            {/* Submit */}
            <button type="submit" disabled={loading}
              className={`w-full py-3.5 rounded-xl font-bold text-sm transition-all duration-200 active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2 mt-1 ${accentBtn}`}>
              {loading ? (
                <>
                  <svg className="animate-spin" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                  {mode === 'login' ? 'Signing in...' : 'Creating account...'}
                </>
              ) : (
                <>
                  {isAdmin && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>}
                  {mode === 'login'
                    ? isAdmin ? 'Sign In to Admin' : 'Sign In'
                    : isAdmin ? 'Create Admin Account' : 'Create Account'}
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m9 18 6-6-6-6"/></svg>
                </>
              )}
            </button>
          </form>

          {/* Bottom links */}
          <div className="flex flex-col gap-2 text-center">
            {mode === 'login' ? (
              <>
                <p className="text-zinc-600 text-sm">
                  Don&apos;t have an account?{' '}
                  <button onClick={() => switchMode('signup')} className={`font-bold transition-colors ${isAdmin ? 'text-yellow-400 hover:text-yellow-300' : 'text-green-400 hover:text-green-300'}`}>
                    Sign up free
                  </button>
                </p>
                {!isAdmin && (
                  <p className="text-zinc-700 text-xs">
                    Didn&apos;t get verification email?{' '}
                    <button onClick={() => router.push(`/verify-email?email=${encodeURIComponent(email)}`)} className="text-zinc-500 hover:text-white transition-colors">
                      Resend
                    </button>
                  </p>
                )}
              </>
            ) : (
              <p className="text-zinc-600 text-sm">
                Already have an account?{' '}
                <button onClick={() => switchMode('login')} className={`font-bold transition-colors ${isAdmin ? 'text-yellow-400 hover:text-yellow-300' : 'text-green-400 hover:text-green-300'}`}>
                  Sign in
                </button>
              </p>
            )}
          </div>

          <p className="text-center text-zinc-800 text-xs">
            By continuing, you agree to our{' '}
            <span className="text-zinc-600 hover:text-white cursor-pointer transition-colors">Terms</span>
            {' & '}
            <span className="text-zinc-600 hover:text-white cursor-pointer transition-colors">Privacy Policy</span>
          </p>
        </div>
      </div>
    </div>
  );
}
