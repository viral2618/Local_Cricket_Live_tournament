'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import { TeamAvatar } from '@/components/Photo';
import { Icon, type IconName } from '@/components/Icon';
import { Button, Segmented, Select, SectionHead, Toggle } from '@/components/Ui';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import { CAST, CAST_IDS, COMMENTATOR_KEY, readCommentatorId, CommentatorBust, type CastId } from '@/components/CommentatorCast';
import { applyFrost, readFrost } from '@/lib/frost';
import { renderCareerCardDataUrl, type CareerCardPlayer } from '@/lib/careerCard';
import { quickNote } from '@/components/Feedback';
import pkg from '../../package.json';

const VOICES = [
  'Indian English, male',
  'Indian English, female',
  'Hindi, male',
  'Hindi, female',
  'US English',
  'British English',
];
const QUALITIES = ['Auto', '1080p', '720p', '480p', '360p'];

function Row({ icon, title, sub, end, danger, onClick, href }: {
  icon: IconName; title: string; sub?: string; end?: React.ReactNode; danger?: boolean; onClick?: () => void; href?: string;
}) {
  const inner = (
    <>
      <span
        className="w-[30px] h-[30px] rounded-[8px] grid place-items-center shrink-0"
        style={danger
          ? { background: 'var(--gc-maroon-tint)', color: 'var(--gc-maroon-ink)' }
          : { background: 'var(--gc-sunken)', color: 'var(--gc-text-2)' }}
      >
        <Icon name={icon} size={17} />
      </span>
      <span className="flex-1 min-w-0 text-left">
        <span className="block text-[14.5px] font-semibold" style={danger ? { color: 'var(--gc-maroon-ink)' } : undefined}>{title}</span>
        {sub && <span className="block text-[12.5px] text-[var(--gc-text-3)]">{sub}</span>}
      </span>
      {end ?? <Icon name="chevR" size={17} className="text-[var(--gc-text-3)]" />}
    </>
  );
  const cls = 'flex items-center gap-3 min-h-[52px] px-4 hover:bg-[var(--gc-raised)] transition-colors cursor-pointer w-full';
  if (href?.startsWith('/')) return <Link href={href} className={cls}>{inner}</Link>;
  if (href) return <a href={href} className={cls}>{inner}</a>;
  return <button type="button" onClick={onClick} className={cls}>{inner}</button>;
}

const PREFS: { key: string; title: string; sub: string; on: boolean }[] = [
  { key: 'six',    title: 'Six notifications',        sub: 'Push and toast for every six',            on: true },
  { key: 'wicket', title: 'Wicket notifications',     sub: 'Push and toast for every wicket',         on: true },
  { key: 'start',  title: 'Match start notifications', sub: 'When a followed match goes live',       on: true },
  { key: 'end',    title: 'Match result notifications', sub: 'Final score and result',                 on: true },
  { key: 'moment', title: 'Special moment alerts',    sub: 'Hat-tricks, milestones, five-wicket hauls', on: true },
  { key: 'remind', title: 'Starting soon reminders',  sub: 'Fifteen minutes before a match',          on: false },
];

/* the account has no name field — the display name is derived from the real
   email, title-cased: ravi.patil@… becomes Ravi Patil */
function nameFromEmail(email: string): string {
  const local = (email || '').split('@')[0];
  const parts = local.split(/[._\-+]+/).filter(Boolean);
  if (parts.length === 0) return 'Member';
  return parts.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}


export default function ProfilePage() {
  const { user, token, isAdmin, logout } = useAuthStore();
  const router = useRouter();
  const [theme, setTheme] = useState<'dark' | 'daylight'>('dark');
  const [frostOn, setFrostOn] = useState(true);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [matches, setMatches] = useState<{ status: string }[]>([]);
  const [turfs, setTurfs] = useState<unknown[]>([]);
  const [installEvt, setInstallEvt] = useState<Event | null>(null);
  const [claimInput, setClaimInput] = useState('');
  const [claimedName, setClaimedName] = useState<string | null>(null);
  const [claimedStats, setClaimedStats] = useState<CareerCardPlayer | null>(null);
  const [claimLoading, setClaimLoading] = useState(false);

  /* the store rehydrates from localStorage after mount — server HTML must
     render the logged-out view first, or hydration tears the page down */
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (useAuthStore.getState()._hasHydrated) setReady(true);
    const unsub = useAuthStore.subscribe((s) => { if (s._hasHydrated) setReady(true); });
    return unsub;
  }, []);

  /* preferences persist on this device — read them after mount so the
     server-rendered and first client deck match exactly */
  const [prefs, setPrefs] = useState<Record<string, boolean>>(
    () => Object.fromEntries(PREFS.map((p) => [p.key, p.on]))
  );
  useEffect(() => {
    try { const s = localStorage.getItem('gc-prefs'); if (s) setPrefs(JSON.parse(s)); } catch { /* private mode */ }
  }, []);
  useEffect(() => {
    try { localStorage.setItem('gc-prefs', JSON.stringify(prefs)); } catch { /* private mode */ }
  }, [prefs]);

  const [voice, setVoice] = useState<string>(VOICES[0]);
  useEffect(() => {
    try { setVoice(localStorage.getItem('gc-voice') || VOICES[0]); } catch { /* private mode */ }
  }, []);
  useEffect(() => {
    try { localStorage.setItem('gc-voice', voice); } catch { /* private mode */ }
  }, [voice]);

  const [quality, setQuality] = useState<string>(QUALITIES[0]);
  useEffect(() => {
    try { setQuality(localStorage.getItem('gc-quality') || QUALITIES[0]); } catch { /* private mode */ }
  }, []);
  useEffect(() => {
    try { localStorage.setItem('gc-quality', quality); } catch { /* private mode */ }
  }, [quality]);

  /* AI commentator — the commentary overlay's cartoon avatar + its voice */
  const [commentator, setCommentator] = useState<CastId>(CAST_IDS[0]);
  useEffect(() => {
    setCommentator(readCommentatorId());
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(COMMENTATOR_KEY, commentator);
      window.dispatchEvent(new Event('gc-commentator-change'));
    } catch { /* private mode */ }
  }, [commentator]);

  useEffect(() => {
    apiFetch('/api/matches').then((r) => setMatches(Array.isArray(r) ? r : [])).catch(() => setMatches([]));
    apiFetch('/api/turfs').then((r) => setTurfs(Array.isArray(r) ? r : r?.turfs || [])).catch(() => setTurfs([]));
  }, []);

  useEffect(() => {
    if (!ready || !token) return;
    apiFetch('/api/growth/my-claimed', { cache: 'no-store' }, token)
      .then((res) => {
        if (res?.claimedName) {
          setClaimedName(res.claimedName);
          setClaimInput(res.claimedName);
        }
        if (res?.player) setClaimedStats(res.player);
      })
      .catch(() => {});
  }, [ready, token]);

  async function handleClaimPlayer(e: React.FormEvent) {
    e.preventDefault();
    if (!token) {
      router.push('/login');
      return;
    }
    const clean = claimInput.trim();
    if (clean.length < 2) return;
    setClaimLoading(true);
    try {
      const res = await apiFetch(
        '/api/growth/claim-player',
        { method: 'POST', body: JSON.stringify({ playerName: clean }) },
        token
      );
      setClaimedName(res?.claimedName || clean);
      setClaimedStats(res?.player || null);
      quickNote(`Claimed handle: ${res?.claimedName || clean}`);
    } catch (err: any) {
      quickNote(err?.message || 'Could not claim player handle');
    } finally {
      setClaimLoading(false);
    }
  }

  function downloadMyCareerCard() {
    const player: CareerCardPlayer = claimedStats || {
      name: claimedName || name,
      city: 'Local Ground',
      matches: 0,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      wickets: 0,
      strikeRate: 0,
      economy: 0,
      bestScore: 0,
      impactScore: 0,
      claimed: Boolean(claimedName),
    };
    const origin = typeof window !== 'undefined' ? window.location.host : 'gullycast.app';
    const dataUrl = renderCareerCardDataUrl(player, origin);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `gullycast-${player.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-card.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    quickNote('Career Card downloaded');
  }

  /* the theme switch actually drives the app's data-theme — but never on the
     first pass, or the mount would overwrite the saved choice with 'dark'
     before it has even been read */
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!mounted) return;
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('gc-theme', theme); } catch { /* private mode */ }
  }, [theme, mounted]);
  useEffect(() => {
    try {
      const t = localStorage.getItem('gc-theme');
      if (t === 'daylight' || t === 'dark') setTheme(t);
      setFrostOn(readFrost());
    } catch { /* private mode */ }
    const syncFrost = () => setFrostOn(readFrost());
    window.addEventListener('gc-frost-change', syncFrost);
    return () => window.removeEventListener('gc-frost-change', syncFrost);
  }, []);

  /* the real PWA install prompt, when the browser offers one */
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setInstallEvt(e); };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);

  const email = user?.email || '';
  const name = nameFromEmail(email);
  const initials = name.split(/[\s-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || 'GC';
  const verified = (user as { email_verified?: boolean } | null)?.email_verified;

  const stats = useMemo(() => ([
    { n: matches.length, label: 'Matches streamed' },
    { n: matches.filter((m) => m.status === 'live').length, label: 'Live now' },
    { n: matches.filter((m) => m.status === 'completed').length, label: 'Results in' },
    { n: turfs.length, label: 'Turfs listed' },
  ]), [matches, turfs]);

  return (
    <AppShell liveCount={stats[1].n} unreadCount={0}>
      <div className="relative">
        <main className="relative mx-auto w-full max-w-[820px] px-4 sm:px-5 py-7 pb-24 lg:pb-8 flex flex-col gap-5">

          {/* identity masthead: warm wash, the member's initials looming, name
              derived from the signed-in email */}
          <section className="gc-card overflow-hidden">
            <div className="relative h-[110px]" style={{ background: 'linear-gradient(120deg, rgba(217,164,65,.20), transparent 46%, rgba(194,70,47,.18))' }}>
              <span
                className="absolute right-4 -top-3 font-anton leading-none select-none"
                style={{ fontSize: 120, color: '#f3ece0', opacity: 0.09 }}
                aria-hidden="true"
              >
                {initials}
              </span>
            </div>

            <div className="px-5 pb-5 relative">
              <span className="absolute left-5 -top-10">
                <TeamAvatar team={email || 'Member'} size="lg" ring className="!w-[76px] !h-[76px] !text-[28px]" />
              </span>
              <div className="pt-12 flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="font-anton text-[30px] leading-none tracking-[0.01em]">{name}</h1>
                  <p className="text-[13.5px] text-[var(--gc-text-2)] mt-1.5">{email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="gc-badge gc-badge--ghost">{ready && isAdmin() ? 'Organiser' : 'Fan'}</span>
                  {verified === true && (
                    <span className="gc-badge" style={{ color: 'var(--gc-green-ink)', background: 'var(--gc-green-tint)', border: '1px solid var(--gc-green)' }}>
                      Email verified
                    </span>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* the account's scorecard — every number comes from the live feed */}
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {stats.map((s) => (
              <div key={s.label} className="gc-card p-3.5">
                <div className="font-anton text-[26px] leading-none tabular-nums">{s.n}</div>
                <div className="text-[10.5px] uppercase tracking-[0.1em] text-[var(--gc-text-3)] mt-1.5">{s.label}</div>
              </div>
            ))}
          </section>

          {/* Player Career Card & Leaderboard Handle Claim */}
          <section>
            <SectionHead title="Player Career Card" />
            <div className="gc-card p-4 sm:p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[15px] font-bold text-[var(--gc-text)]">
                    {claimedName ? `Verified handle: ${claimedName}` : 'Claim your match scorecard name'}
                  </h2>
                  <p className="text-[12.5px] text-[var(--gc-text-3)] mt-1">
                    Enter the exact name used by your match scorer to unlock your verified city rank and downloadable Instagram Career Card.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href="/leaderboard"
                    className="min-h-[38px] px-3 rounded-xl border border-[var(--gc-border)] text-xs font-semibold text-[var(--gc-text-2)] hover:text-[var(--gc-text)] grid place-items-center"
                  >
                    City Leaderboard
                  </Link>
                  <button
                    type="button"
                    onClick={downloadMyCareerCard}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/35 text-[var(--gc-ochre-ink)] text-xs font-bold cursor-pointer"
                  >
                    Download Card PNG
                  </button>
                </div>
              </div>

              <form onSubmit={handleClaimPlayer} className="flex flex-col sm:flex-row gap-2">
                <input
                  value={claimInput}
                  onChange={(e) => setClaimInput(e.target.value)}
                  placeholder="Exact scorecard player name (e.g. Rohit Sharma)"
                  className="flex-1 min-h-[42px] rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] px-3.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
                />
                <button
                  type="submit"
                  disabled={claimLoading || claimInput.trim().length < 2}
                  className="min-h-[42px] px-4 rounded-xl bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] text-[var(--gc-brand-on)] text-xs font-bold disabled:opacity-45 cursor-pointer"
                >
                  {claimLoading ? 'Linking…' : claimedName ? 'Update Handle' : 'Claim Stats'}
                </button>
              </form>

              {claimedStats && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2 border-t border-[var(--gc-border)] tabular-nums">
                  <div>
                    <span className="text-[10.5px] text-[var(--gc-text-3)] block uppercase">Runs</span>
                    <strong className="text-[16px] font-bold">{claimedStats.runs}</strong>
                  </div>
                  <div>
                    <span className="text-[10.5px] text-[var(--gc-text-3)] block uppercase">SR</span>
                    <strong className="text-[16px] font-bold">{claimedStats.strikeRate.toFixed(1)}</strong>
                  </div>
                  <div>
                    <span className="text-[10.5px] text-[var(--gc-text-3)] block uppercase">Sixes</span>
                    <strong className="text-[16px] font-bold text-[var(--gc-ochre-ink)]">{claimedStats.sixes}</strong>
                  </div>
                  <div>
                    <span className="text-[10.5px] text-[var(--gc-text-3)] block uppercase">Wickets</span>
                    <strong className="text-[16px] font-bold text-[var(--gc-live-ink)]">{claimedStats.wickets}</strong>
                  </div>
                  <div>
                    <span className="text-[10.5px] text-[var(--gc-text-3)] block uppercase">Impact</span>
                    <strong className="text-[16px] font-bold text-[var(--gc-green-ink)]">{claimedStats.impactScore}</strong>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* AI commentator picker — the character aapke overlay me dikhega aur
              uske saath ek fixed TTS voice jaata hai */}
          <section>
            <SectionHead title="AI Commentator" />
            <div className="gc-card p-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {CAST_IDS.map((id) => {
                  const c = CAST[id];
                  const on = commentator === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCommentator(id)}
                      aria-pressed={on}
                      className={`flex flex-col items-center gap-1.5 p-3 rounded-[12px] border transition-colors text-center min-h-[140px] ${
                        on
                          ? 'border-[var(--gc-brand)] bg-[var(--gc-brand-tint)]'
                          : 'border-[var(--gc-border)] bg-[var(--gc-sunken)] hover:border-[var(--gc-border-strong)]'
                      }`}
                    >
                      <CommentatorBust id={id} size={64} speaking={on} />
                      <span className="block font-semibold text-[14px] leading-tight mt-1 text-[var(--gc-text)]">{c.name}</span>
                      <span className="block text-[11.5px] text-[var(--gc-text-3)] leading-tight">{c.role} · {c.tag}</span>
                      <span
                        className="text-[11px] font-bold mt-auto pt-1"
                        style={{ color: on ? 'var(--gc-ochre-ink)' : 'var(--gc-text-3)' }}
                      >
                        {on ? 'Active' : 'Select'}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="gc-hint mt-3">
                This commentator appears in the live match overlay with a dedicated voice. Saved on this device.
              </p>
            </div>
          </section>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="gc-card overflow-hidden divide-y divide-[var(--gc-border)]">
              <p className="gc-label px-4 pt-4 pb-2 text-[var(--gc-text-3)]">Account</p>
              {ready && isAdmin() && (
                <Row icon="shield" title="Admin Desk" sub="Create matches, run live score, manage banners" onClick={() => router.push('/admin')} />
              )}
              <Row icon="bell" title="Notifications & Alerts" sub="Match starts, wickets, and reminders" onClick={() => router.push('/alerts')} />
              {verified === false && (
                <Row icon="alert" title="Email not verified" sub="Check your inbox for the verification link" danger end={null} />
              )}
              <Row
                icon="sparkle"
                title="App tour & guide"
                sub="View a quick step-by-step walkthrough"
                onClick={() => {
                  try { sessionStorage.setItem('gc_user_tour_force', '1'); } catch {}
                  router.push('/home');
                }}
              />
              <Row icon="help" title="Help and support" sub="Write to us, we read everything" href="mailto:support@gullycast.app?subject=Gullycast%20support" />
              <Row icon="info" title="How Gullycast works" sub="Back to the front page" onClick={() => router.push('/')} />
            </section>

            <section className="gc-card overflow-hidden">
              <p className="gc-label px-4 pt-4 pb-2 text-[var(--gc-text-3)]">Playback and look</p>

              <div className="px-4 py-3 border-t border-[var(--gc-border)]">
                <p className="gc-label text-[var(--gc-text-3)] mb-2">Default commentary voice</p>
                <Select value={voice} onChange={(e) => setVoice(e.target.value)} aria-label="Default commentary voice">
                  {VOICES.map((v) => <option key={v}>{v}</option>)}
                </Select>
                <p className="gc-hint mt-1.5">Saved on this device.</p>
              </div>

              <div className="px-4 py-3 border-t border-[var(--gc-border)]">
                <p className="gc-label text-[var(--gc-text-3)] mb-2">Default video quality</p>
                <Select value={quality} onChange={(e) => setQuality(e.target.value)} aria-label="Default video quality">
                  {QUALITIES.map((v) => <option key={v}>{v}</option>)}
                </Select>
                <p className="gc-hint mt-1.5">Auto picks the highest quality your connection can hold.</p>
              </div>

              <div className="px-4 py-3 border-t border-[var(--gc-border)]">
                <p className="gc-label text-[var(--gc-text-3)] mb-2">Theme</p>
                <div className="max-w-[220px]">
                  <Segmented
                    label="Theme"
                    value={theme}
                    onChange={setTheme}
                    items={[{ value: 'dark', label: 'Dark', icon: 'moon' }, { value: 'daylight', label: 'Daylight', icon: 'sun' }]}
                  />
                </div>
                <p className="gc-hint mt-1.5">Daylight is easier to read in bright outdoor sun.</p>
              </div>

              <div className="px-4 py-3 border-t border-[var(--gc-border)] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[14.5px] font-semibold">Winter frost</p>
                  <p className="text-[12.5px] text-[var(--gc-text-3)]">Snow caps, frost corners and subtle drifting crystals.</p>
                </div>
                <Toggle
                  on={frostOn}
                  label="Winter frost"
                  onChange={(v) => {
                    setFrostOn(v);
                    applyFrost(v);
                  }}
                />
              </div>
            </section>
          </div>

          <section>
            <SectionHead title="Notification preferences" />
            <div className="gc-card overflow-hidden divide-y divide-[var(--gc-border)]">
              {PREFS.map((p) => (
                <div key={p.key} className="flex items-center gap-3 px-4 min-h-[58px]">
                  <div className="flex-1 min-w-0">
                    <p className="text-[14.5px] font-semibold">{p.title}</p>
                    <p className="text-[12.5px] text-[var(--gc-text-3)]">{p.sub}</p>
                  </div>
                  <Toggle
                    on={!!prefs[p.key]}
                    label={p.title}
                    onChange={(v) => setPrefs((s) => ({ ...s, [p.key]: v }))}
                  />
                </div>
              ))}
            </div>
          </section>

          <section className="gc-card overflow-hidden divide-y divide-[var(--gc-border)]">
            {installEvt && (
              <Row icon="install" title="Install app" sub="Add Gullycast to your home screen" onClick={() => {
                (installEvt as { prompt?: () => void }).prompt?.();
                setInstallEvt(null);
              }} />
            )}
            <Row icon="alert" title="Report a problem" sub="Stream, score or chat" href="mailto:support@gullycast.app?subject=Problem%20with%20Gullycast&body=What%20happened%3F" />
            <Row icon="logout" title="Log out" danger onClick={() => setLogoutOpen(true)} end={null} />
          </section>

          <div className="flex items-center justify-between text-[12px] text-[var(--gc-text-3)] pb-2">
            <span>Gullycast v{pkg.version}</span>
            <span>Made for the ground</span>
          </div>
        </main>

        {/* log out confirmation — the destructive path runs the real logout */}
        {logoutOpen && (
          <div
            className="fixed inset-0 z-[9999] grid place-items-center p-5"
            style={{ background: 'rgba(16, 20, 36, 0.80)' }}
            onClick={() => setLogoutOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Log out"
          >
            <div
              className="w-full max-w-[380px] bg-[var(--gc-surface)] border border-[var(--gc-border-strong)] rounded-[16px]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-5 text-center">
                <span
                  className="w-16 h-16 mx-auto mb-4 rounded-full grid place-items-center"
                  style={{ background: 'var(--gc-maroon-tint)', color: 'var(--gc-maroon-ink)', border: '1px solid var(--gc-maroon)' }}
                >
                  <Icon name="logout" size={28} />
                </span>
                <h2 className="gc-h2">Log out of Gullycast?</h2>
                <p className="text-[14px] text-[var(--gc-text-2)] mt-2">
                  Your preferences stay saved on this device. You will need to sign in
                  again to watch or chat.
                </p>
              </div>
              <div className="px-5 pb-5 flex gap-3">
                <Button variant="secondary" block onClick={() => setLogoutOpen(false)}>Stay signed in</Button>
                <Button variant="destructive" block onClick={() => { setLogoutOpen(false); logout(); router.push('/login'); }}>Log out</Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
