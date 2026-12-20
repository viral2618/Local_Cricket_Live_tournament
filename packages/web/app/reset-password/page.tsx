'use client';
import { useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { Icon, Wordmark } from '@/components/Icon';
import { Button, Notice, PasswordStrength } from '@/components/Ui';
import { anim } from '@/lib/motion';

type Status = 'idle' | 'success' | 'invalid';

function ResetPasswordInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = (searchParams.get('token') || '').trim();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<Status>(token ? 'idle' : 'invalid');

  const pwStrength = [password.length >= 8, /[A-Z]/.test(password), /[0-9]/.test(password)];
  const pwCount = pwStrength.filter(Boolean).length;
  const pwLabel =
    pwCount <= 1
      ? 'Weak — add uppercase & number'
      : pwCount === 2
        ? 'Medium — almost there'
        : 'Strong password';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 8 || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
      setError('Password must be at least 8 characters and include 1 uppercase letter and 1 number.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      setStatus('success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Reset link is invalid or expired.';
      if (/expired|invalid/i.test(msg)) {
        setError(msg);
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)] flex flex-col">
      <header className="flex items-center justify-center px-5 pt-7 pb-2">
        <Wordmark height={34} priority />
      </header>

      <main className="flex-1 flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-[420px]">
          <div className="gc-card relative overflow-hidden">
            <div key={status} aria-live="polite" className="p-7 sm:p-8 opacity-0 animate-float-up" style={anim(0)}>
              {status === 'invalid' && (
                <div className="flex flex-col items-center gap-5 text-center">
                  <div className="w-16 h-16 rounded-full bg-[var(--gc-live-tint)] border border-[var(--gc-live)]/30 grid place-items-center text-[var(--gc-live-ink)]">
                    <Icon name="alert" size={28} />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <h1 className="gc-h1 text-[26px]">Reset link missing</h1>
                    <p className="text-[13.5px] text-[var(--gc-text-2)]">
                      Please request a fresh password reset link from the sign-in screen.
                    </p>
                  </div>
                  <Button variant="primary" className="w-full" onClick={() => router.push('/login?forgot=1')}>
                    Request new reset link
                  </Button>
                </div>
              )}

              {status === 'success' && (
                <div className="flex flex-col items-center gap-5 text-center">
                  <div className="w-16 h-16 rounded-full bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/30 grid place-items-center text-[var(--gc-green-ink)]">
                    <svg className="gc-draw" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <h1 className="gc-h1 text-[26px]">Password updated</h1>
                    <p className="text-[13.5px] text-[var(--gc-text-2)]">
                      Your new password is saved. You can sign in right away.
                    </p>
                  </div>
                  <Button variant="primary" className="w-full" onClick={() => router.push('/login')}>
                    Go to sign in
                  </Button>
                </div>
              )}

              {status === 'idle' && (
                <div className="flex flex-col gap-5">
                  <div className="flex flex-col items-center gap-3 text-center">
                    <div className="w-14 h-14 rounded-full bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/30 grid place-items-center text-[var(--gc-ochre-ink)]">
                      <Icon name="lock" size={24} />
                    </div>
                    <div className="flex flex-col gap-1">
                      <h1 className="gc-h1 text-[26px]">Set a new password</h1>
                      <p className="text-[13.5px] text-[var(--gc-text-2)]">
                        Choose a strong password for your Gullycast account.
                      </p>
                    </div>
                  </div>

                  {error && <Notice tone="red" icon="alert">{error}</Notice>}

                  <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="new-password" className="gc-label">New password</label>
                      <div className="relative gc-fwrap">
                        <span className="gc-ficon absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                          <Icon name="lock" size={15} />
                        </span>
                        <input
                          id="new-password"
                          type={showPass ? 'text' : 'password'}
                          placeholder="Min 8 chars, 1 uppercase, 1 number"
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                          className="gc-input pl-9! pr-11!"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPass(!showPass)}
                          aria-label={showPass ? 'Hide password' : 'Show password'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors"
                        >
                          <Icon name={showPass ? 'eyeOff' : 'eye'} size={16} />
                        </button>
                      </div>
                      {password.length > 0 && (
                        <PasswordStrength level={pwCount as 0 | 1 | 2 | 3} label={pwLabel} />
                      )}
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="confirm-password" className="gc-label">Confirm password</label>
                      <div className="relative gc-fwrap">
                        <span className="gc-ficon absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                          <Icon name="lock" size={15} />
                        </span>
                        <input
                          id="confirm-password"
                          type={showConfirm ? 'text' : 'password'}
                          placeholder="Re-enter your new password"
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          required
                          className="gc-input pl-9! pr-11!"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirm(!showConfirm)}
                          aria-label={showConfirm ? 'Hide password' : 'Show password'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors"
                        >
                          <Icon name={showConfirm ? 'eyeOff' : 'eye'} size={16} />
                        </button>
                      </div>
                    </div>

                    <Button type="submit" variant="primary" className="w-full" loading={loading}>
                      Update password
                    </Button>
                  </form>

                  <button
                    type="button"
                    onClick={() => router.push('/login')}
                    className="text-[12.5px] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors mx-auto"
                  >
                    Back to sign in
                  </button>
                </div>
              )}
            </div>
          </div>

          <p className="mt-4 text-center text-[12px] text-[var(--gc-text-3)]">
            Reset links expire after 30 minutes and can only be used once.
          </p>
        </div>
      </main>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--gc-bg)] flex items-center justify-center">
          <span className="gc-spin text-[var(--gc-green-ink)]" aria-label="Loading" />
        </div>
      }
    >
      <ResetPasswordInner />
    </Suspense>
  );
}
