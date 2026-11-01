'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import AppShell from '@/components/AppShell';
import Watermark from '@/components/Watermark';
import { TeamAvatar } from '@/components/Photo';
import { Icon, type IconName } from '@/components/Icon';
import { Button, Segmented, Select, SectionHead, Toggle } from '@/components/Ui';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import { CAST, CAST_IDS, COMMENTATOR_KEY, readCommentatorId, CommentatorBust, type CastId } from '@/components/CommentatorCast';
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

/* ── voice clone helpers ── */

/* browser recording (webm/mp4) -> standard 16-bit PCM WAV blob, jo XTTS
   space seedha khaa jaata hai — server pe conversion ki zaroorat nahi */
async function recordingToWav(blob: Blob): Promise<Blob> {
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ac = new Ctor();
  try {
    const buf = await ac.decodeAudioData(await blob.arrayBuffer());
    const ch = buf.getChannelData(0);
    const len = ch.length;
    const out = new ArrayBuffer(44 + len * 2);
    const dv = new DataView(out);
    const wStr = (off: number, s: string) => {
      for (let i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i));
    };
    wStr(0, 'RIFF');
    dv.setUint32(4, 36 + len * 2, true);
    wStr(8, 'WAVE');
    wStr(12, 'fmt ');
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, 1, true);
    dv.setUint32(24, buf.sampleRate, true);
    dv.setUint32(28, buf.sampleRate * 2, true);
    dv.setUint16(32, 2, true);
    dv.setUint16(34, 16, true);
    wStr(36, 'data');
    dv.setUint32(40, len * 2, true);
    for (let i = 0; i < len; i++) {
      const s = Math.max(-1, Math.min(1, ch[i]));
      dv.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Blob([out], { type: 'audio/wav' });
  } finally {
    ac.close();
  }
}

export default function ProfilePage() {
  const { user, isAdmin, logout } = useAuthStore();
  const router = useRouter();
  const [theme, setTheme] = useState<'dark' | 'daylight'>('dark');
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [matches, setMatches] = useState<{ status: string }[]>([]);
  const [turfs, setTurfs] = useState<unknown[]>([]);
  const [installEvt, setInstallEvt] = useState<Event | null>(null);

  /* preferences persist on this device — the switch state is the truth */
  const [prefs, setPrefs] = useState<Record<string, boolean>>(() => {
    if (typeof window === 'undefined') return Object.fromEntries(PREFS.map((p) => [p.key, p.on]));
    try { const s = localStorage.getItem('gc-prefs'); if (s) return JSON.parse(s); } catch { /* private mode */ }
    return Object.fromEntries(PREFS.map((p) => [p.key, p.on]));
  });
  useEffect(() => {
    try { localStorage.setItem('gc-prefs', JSON.stringify(prefs)); } catch { /* private mode */ }
  }, [prefs]);

  const [voice, setVoice] = useState<string>(() => {
    if (typeof window === 'undefined') return VOICES[0];
    try { return localStorage.getItem('gc-voice') || VOICES[0]; } catch { return VOICES[0]; }
  });
  useEffect(() => {
    try { localStorage.setItem('gc-voice', voice); } catch { /* private mode */ }
  }, [voice]);

  const [quality, setQuality] = useState<string>(() => {
    if (typeof window === 'undefined') return QUALITIES[0];
    try { return localStorage.getItem('gc-quality') || QUALITIES[0]; } catch { return QUALITIES[0]; }
  });
  useEffect(() => {
    try { localStorage.setItem('gc-quality', quality); } catch { /* private mode */ }
  }, [quality]);

  /* AI commentator — the commentary overlay's cartoon avatar + its voice */
  const [commentator, setCommentator] = useState<CastId>(() => readCommentatorId());
  useEffect(() => {
    try { localStorage.setItem(COMMENTATOR_KEY, commentator); } catch { /* private mode */ }
  }, [commentator]);

  /* voice clone — mera sample record karke, 'Meri Awaaz' voice */
  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
  const [vpStatus, setVpStatus] = useState<'loading' | 'none' | 'ready'>('loading');
  const [vpMsg, setVpMsg] = useState('');
  const [recState, setRecState] = useState<'idle' | 'recording' | 'busy'>('idle');
  const [recSecs, setRecSecs] = useState(0);
  const mrRef = useRef<MediaRecorder | null>(null);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    const token = useAuthStore.getState().token || '';
    if (!token) { setVpStatus('none'); return; }
    apiFetch('/api/voice-profile', { cache: 'no-store' }, token)
      .then((j: { hasSample?: boolean }) => setVpStatus(j?.hasSample ? 'ready' : 'none'))
      .catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : String(e);
        // 401/expired token pe theek status dikha, blind 'none' nahi
        if (/401|unauthor/i.test(msg)) setVpMsg('Login dobara karo — token expire ho gaya');
        setVpStatus('none');
      });
  }, []);

  /* clone backend deployed hai ya nahi — visible diagnosis */
  const [cloneReady, setCloneReady] = useState<boolean | null>(null);
  useEffect(() => {
    apiFetch('/api/voice-config')
      .then((j: { cloneConfigured?: boolean }) => setCloneReady(!!j?.cloneConfigured))
      .catch(() => setCloneReady(null));
  }, []);

  function resetRecording(): void {
    if (recTimerRef.current) { clearInterval(recTimerRef.current); recTimerRef.current = null; }
    try { mrRef.current?.stream.getTracks().forEach((t) => t.stop()); } catch { /* already */ }
    mrRef.current = null;
  }

  async function uploadSample(blob: Blob): Promise<void> {
    setRecState('busy');
    setVpMsg('Sample pack ho raha hai…');
    try {
      const wav = await recordingToWav(blob);
      if (wav.size < 60_000) throw new Error('Recording bohot chhoti — 15 se 30 second bolo');
      if (wav.size > 12 * 1024 * 1024) throw new Error('Recording lambi ho gayi — 30 sec ke andar bolo');
      const token = useAuthStore.getState().token || '';
      const r = await fetch(`${API_URL}/api/voice-profile?ext=wav`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: wav,
      });
      const j: { error?: string } = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `Upload fail (${r.status})`);
      setVpStatus('ready');
      setVpMsg('✅ Sample save ho gaya — live match me "Meri Awaaz" voice choose karo');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setVpMsg(`❌ ${msg}`);
    } finally {
      setRecState('idle');
    }
  }

  async function startRec(): Promise<void> {
    setVpMsg('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const MR: typeof MediaRecorder = window.MediaRecorder;
      let mime = '';
      try {
        for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']) {
          if (typeof MR.isTypeSupported === 'function' && MR.isTypeSupported(m)) { mime = m; break; }
        }
      } catch { /* no mimeType support — default recorder */ }
      const mr = new MR(stream, mime ? { mimeType: mime, audioBitsPerSecond: 96_000 } : undefined);
      mrRef.current = mr;
      chunksRef.current = [];
      mr.ondataavailable = (e: BlobEvent) => { if (e.data && e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || mime || 'audio/webm' });
        resetRecording();
        uploadSample(blob);
      };
      mr.start(500);
      setRecState('recording');
      setRecSecs(0);
      recTimerRef.current = setInterval(() => setRecSecs((s) => (s >= 29 ? s : s + 1)), 1000);
      // 30 sec cap — lambi recording XTTS ko akad deti hai
      setTimeout(() => { if (mrRef.current && mrRef.current.state !== 'inactive') mrRef.current?.stop(); }, 30_500);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setVpMsg(`Mic access nahi mila: ${msg}`);
    }
  }

  function stopRec(): void {
    setRecState('busy');
    try { mrRef.current?.stop(); } catch { /* already stopped */ }
  }

  async function deleteSample(): Promise<void> {
    const token = useAuthStore.getState().token || '';
    if (!token) return;
    try {
      await apiFetch('/api/voice-profile', { method: 'DELETE' }, token);
      setVpStatus('none');
      setVpMsg('Sample delete ho gaya');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      setVpMsg(`❌ ${msg}`);
    }
  }

  useEffect(() => {
    apiFetch('/api/matches').then((r) => setMatches(Array.isArray(r) ? r : [])).catch(() => setMatches([]));
    apiFetch('/api/turfs').then((r) => setTurfs(Array.isArray(r) ? r : r?.turfs || [])).catch(() => setTurfs([]));
  }, []);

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
    } catch { /* private mode */ }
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
      <div className="relative min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)]">
        <Watermark />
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
                  <span className="gc-badge gc-badge--ghost">{isAdmin() ? 'Organiser' : 'Fan'}</span>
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

          {/* AI commentator picker — the cartoon aapke overlay me dikhega aur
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
                      className={`flex flex-col items-center gap-2 p-3 rounded-[12px] border transition-colors text-left ${
                        on
                          ? 'border-[var(--gc-brand)] bg-[var(--gc-brand-tint)]'
                          : 'border-[var(--gc-border)] bg-[var(--gc-sunken)] hover:border-[var(--gc-border-strong)]'
                      }`}
                    >
                      <CommentatorBust id={id} size={72} />
                      <span className="block font-semibold text-[14px] leading-tight mt-1">{c.name}</span>
                      <span className="block text-[11.5px] text-[var(--gc-text-3)] leading-tight">{c.tag}</span>
                      <span
                        className="text-[9px] font-bold uppercase tracking-[0.08em] rounded-full px-2 py-0.5"
                        style={on
                          ? { background: 'var(--gc-brand)', color: 'var(--gc-text)' }
                          : { background: 'var(--gc-raised)', color: 'var(--gc-text-3)' }}
                      >
                        {on ? 'Selected' : 'Tap to pick'}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="gc-hint mt-3">
                Live match me yehi cartoon commentary karega — har kiradaar ka apna voice hai. Isi device pe saved rehta hai.
              </p>
            </div>
          </section>

          {/* voice clone — 20-30s sample record, 'Meri Awaaz' voice */}
          <section>
            <SectionHead title="Mera Awaaz (voice clone)" />
            <div className="gc-card p-4 flex flex-col gap-3">
              <p className="text-[13.5px] text-[var(--gc-text-2)]">
                Apni awaaz ka naanu sample record karo — commentary teri hi awaaz mon mein chalegi.
                <span className="block text-[12.5px] text-[var(--gc-text-3)] mt-1">
                  15 se 30 second normal bola karo (Hindi/English dono chalega), chup nahi raho.
                </span>
              </p>

              <div className="flex flex-wrap items-center gap-3">
                {recState === 'idle' && vpStatus !== 'ready' && (
                  <button
                    type="button"
                    onClick={startRec}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] border transition-colors"
                    style={{ background: 'var(--gc-brand)', color: 'var(--gc-text)', borderColor: 'var(--gc-brand)' }}
                  >
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--gc-live)' }} />
                    <span className="font-semibold text-[14px]">Record sample</span>
                  </button>
                )}

                {recState === 'recording' && (
                  <>
                    <button
                      type="button"
                      onClick={stopRec}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[10px] border transition-colors"
                      style={{ background: 'var(--gc-maroon-tint)', color: 'var(--gc-maroon-ink)', borderColor: 'var(--gc-maroon)' }}
                    >
                      <span className="w-2.5 h-2.5 rounded-full animate-pulse" style={{ background: 'var(--gc-live)' }} />
                      <span className="font-semibold text-[14px] tabular-nums">
                        Rec 0:{String(recSecs).padStart(2, '0')} — Stop
                      </span>
                    </button>
                    <span className="text-[12px] text-[var(--gc-text-3)]">30 sec pe khud ruk jayega</span>
                  </>
                )}

                {recState === 'busy' && (
                  <span className="inline-flex items-center gap-2 text-[13px] text-[var(--gc-text-2)]">
                    <span className="w-4 h-4 rounded-full border-2 animate-spin"
                      style={{ borderColor: 'var(--gc-border)', borderTopColor: 'var(--gc-brand)' }} />
                    Sample pack + upload ho raha hai…
                  </span>
                )}

                {recState === 'idle' && vpStatus === 'ready' && (
                  <>
                    <span
                      className="inline-flex items-center gap-1.5 text-[12px] font-bold px-2.5 py-1 rounded-full"
                      style={{ background: 'var(--gc-green-tint)', color: 'var(--gc-green-ink)', border: '1px solid var(--gc-green)' }}
                    >
                      Sample saved
                    </span>
                    <button
                      type="button"
                      onClick={startRec}
                      className="text-[13px] font-semibold px-3 py-2 rounded-[10px] border transition-colors"
                      style={{ borderColor: 'var(--gc-border)', color: 'var(--gc-text-2)' }}
                    >
                      Dobara record
                    </button>
                    <button
                      type="button"
                      onClick={deleteSample}
                      className="text-[13px] font-semibold px-3 py-2 rounded-[10px] transition-colors"
                      style={{ color: 'var(--gc-maroon-ink)' }}
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>

              {vpMsg && <p className="text-[12.5px] text-[var(--gc-text-2)]">{vpMsg}</p>}

              <p className="gc-hint">
                Free backend note: clone generation self-hosted XTTS pe chalti hai — server pe
                <code style={{ marginLeft: 4 }}>XTTS_SPACE_URL</code> lagne tak sample safe saved rehta hai aur
                commentary preset voices se hi chalegi. Warm server pe per line 10-40 sec, pehli baar ~2 min.
              </p>

              {/* clone backend status — @visible diagnosis, 'Meri Awaaz' kyun swap ho gayi pata ho */}
              <div
                className="flex items-center justify-between gap-3 px-3 py-2 rounded-[10px] border"
                style={{
                  background: cloneReady === false ? 'var(--gc-maroon-tint)' : 'var(--gc-green-tint)',
                  borderColor: cloneReady === false ? 'var(--gc-maroon)' : 'var(--gc-green)',
                }}
              >
                <span className="flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{
                      background: cloneReady === false ? 'var(--gc-live)' : cloneReady === true ? 'var(--gc-green)' : 'var(--gc-ochre)',
                    }}
                  />
                  <span
                    className="text-[12px] font-semibold"
                    style={{ color: cloneReady === false ? 'var(--gc-maroon-ink)' : 'var(--gc-green-ink)' }}
                  >
                    {cloneReady === null
                      ? 'Status check chal raha…'
                      : cloneReady
                        ? 'Clone backend ready — Meri Awaaz chalega'
                        : 'Clone backend nahi laga — abhi preset voice hi bhari gi'}
                  </span>
                </span>
                {cloneReady === false && (
                  <span
                    className="text-[10.5px] font-bold uppercase tracking-[0.06em]"
                    style={{ color: 'var(--gc-maroon-ink)' }}
                  >
                    packages/voice-clone-space README
                  </span>
                )}
              </div>
            </div>
          </section>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="gc-card overflow-hidden divide-y divide-[var(--gc-border)]">
              <p className="gc-label px-4 pt-4 pb-2 text-[var(--gc-text-3)]">Account</p>
              {isAdmin() && (
                <Row icon="shield" title="Organiser Mode" sub="Create matches, run the score console" onClick={() => router.push('/admin')} />
              )}
              {verified === false && (
                <Row icon="alert" title="Email not verified" sub="Check your inbox for the verification link" danger end={null} />
              )}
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
            style={{ background: 'rgba(12,10,9,.78)' }}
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
