'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuthStore } from '@/store/authStore';
import { apiFetch } from '@/lib/api';
import { AdminNavbar, inputCls, selectCls } from '@/components/AdminShared';
import { Button } from '@/components/Ui';
import Watermark from '@/components/Watermark';

type EventType = 'match_started' | 'match_ended' | 'wicket' | 'six' | 'four' | 'upcoming_reminder';

/* Same six events the queue sends — the tester speaks exactly the copy the
   real alerts speak, so an admin can see and hear what a fan will see. */
const EVENT_LABELS: { type: EventType; label: string; needsBatter?: boolean; needsCountdown?: boolean }[] = [
  { type: 'match_started', label: 'Match started' },
  { type: 'wicket', label: 'Wicket', needsBatter: true },
  { type: 'six', label: 'Six', needsBatter: true },
  { type: 'four', label: 'Four', needsBatter: true },
  { type: 'upcoming_reminder', label: 'Starting soon', needsCountdown: true },
  { type: 'match_ended', label: 'Match ended' },
];

interface MatchOption { id: string; title: string; status: string }

export default function AdminNotifyPage() {
  const { user, token, isAuthenticated, _hasHydrated } = useAuthStore();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [type, setType] = useState<EventType>('match_started');
  const [batter, setBatter] = useState('');
  const [minutesLeft, setMinutesLeft] = useState('10');
  const [matchId, setMatchId] = useState('');
  const [matches, setMatches] = useState<MatchOption[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!_hasHydrated) return;
    if (!isAuthenticated()) { router.replace('/login'); return; }
    if (user?.role !== 'admin') { router.replace('/home'); return; }
    apiFetch('/api/matches').then((r) => setMatches(Array.isArray(r) ? r : [])).catch(() => setMatches([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [_hasHydrated]);

  const event = EVENT_LABELS.find((e) => e.type === type)!;
  const matchTitle = matches.find((m) => m.id === matchId)?.title || '';

  /* what the notification will actually say — mirrors buildTestMessage
     server-side, and the queue's real copy, word for word */
  const preview = useMemo(() => {
    if (title.trim() || body.trim()) return { t: title.trim() || 'GullyCast', b: body.trim() };
    const who = batter.trim() || 'Batter';
    const mt = matchTitle || 'A GullyCast match';
    switch (type) {
      case 'match_ended':       return { t: 'Match ended', b: mt };
      case 'wicket':            return { t: `Wicket! ${who} is out`, b: mt };
      case 'six':               return { t: `Six! ${who}`, b: mt };
      case 'four':              return { t: `Four! ${who}`, b: mt };
      case 'upcoming_reminder': return { t: `Your match starts in ${parseInt(minutesLeft, 10) || 10} minutes`, b: mt };
      case 'match_started':
      default:                  return { t: 'Match started', b: mt };
    }
  }, [type, batter, matchTitle, minutesLeft, title, body]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    setSending(true); setError(''); setResult('');
    try {
      const r = await apiFetch('/api/notifications/test-user', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          type,
          ...(matchId ? { matchId } : {}),
          ...(event.needsBatter && batter.trim() ? { batter: batter.trim() } : {}),
          ...(event.needsCountdown ? { minutesLeft: parseInt(minutesLeft, 10) || 10 } : {}),
          ...(title.trim() ? { title: title.trim() } : {}),
          ...(body.trim() ? { body: body.trim() } : {}),
        }),
      }, token || undefined);
      setResult(`Sent to ${r.sentTo} device${r.sentTo === 1 ? '' : 's'}${r.rejected ? ` (${r.rejected} gone stale)` : ''}. Tap it — it should open straight to the match.`);
      if (r.rejected && r.sentTo === 0) setError('Every device rejected the push. The user probably cleared site data — they need to tap the bell again.');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  }

  if (!_hasHydrated) return null;
  if (!isAuthenticated() || user?.role !== 'admin') return null;

  return (
    <>
      <Watermark />
      <div className="min-h-screen bg-[var(--gc-bg)] text-[var(--gc-text)] font-sans">
        <div className="relative flex flex-col min-h-screen">
          <AdminNavbar email={user.email} />

          <main className="relative max-w-2xl w-full mx-auto px-4 sm:px-5 py-6 flex flex-col gap-5">

            <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--gc-border)] pb-4">
              <div className="min-w-0">
                <h1 className="font-anton text-[clamp(30px,4.5vw,44px)] leading-none tracking-[0.01em]">Notify</h1>
                <p className="text-[13.5px] text-[var(--gc-text-2)] mt-2">Send one test alert to one member, by email. Their phone or web island shows exactly what a real event would.</p>
              </div>
              <Link href="/admin" className="inline-flex items-center gap-1.5 rounded-full border border-[var(--gc-border)] px-2.5 py-1 text-[12px] font-medium text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:border-[var(--gc-strong-border)] transition-colors shrink-0">
                Organiser console
              </Link>
            </header>

            <form onSubmit={send} className="opacity-0 animate-float-up bg-[var(--gc-surface)] border border-[var(--gc-glass-line)] rounded-2xl p-4 sm:p-5 flex flex-col gap-5" style={{ animationFillMode: 'forwards' }}>

              {/* who */}
              <div className="flex flex-col gap-2">
                <label className="text-[12px] font-medium tracking-[0.08em] uppercase text-[var(--gc-text-3)]">Send to (email)</label>
                <input
                  className={inputCls}
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="player@gullycast.app"
                  autoComplete="off"
                />
                <p className="text-[12px] text-[var(--gc-text-3)]">The user must have saved a device once — bell tap on web, app open on mobile.</p>
              </div>

              {/* what — one event, one pill row, exactly one yellow action below */}
              <div className="flex flex-col gap-2">
                <span className="text-[12px] font-medium tracking-[0.08em] uppercase text-[var(--gc-text-3)]">Event</span>
                <div className="flex flex-wrap gap-2">
                  {EVENT_LABELS.map((e) => (
                    <button
                      key={e.type}
                      type="button"
                      onClick={() => setType(e.type)}
                      aria-pressed={type === e.type}
                      className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium border transition-colors ${
                        type === e.type
                          ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)]/40 text-[var(--gc-ochre-ink)]'
                          : 'bg-transparent border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:border-[var(--gc-ochre)]/30'
                      }`}
                    >
                      {e.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* event details */}
              {event.needsBatter && (
                <div className="flex flex-col gap-2">
                  <label className="text-[12px] font-medium tracking-[0.08em] uppercase text-[var(--gc-text-3)]">Batter name</label>
                  <input className={inputCls} value={batter} onChange={(e) => setBatter(e.target.value)} placeholder="Rohit" />
                </div>
              )}
              {event.needsCountdown && (
                <div className="flex flex-col gap-2">
                  <label className="text-[12px] font-medium tracking-[0.08em] uppercase text-[var(--gc-text-3)]">Minutes left</label>
                  <input className={inputCls} type="number" min={1} max={60} value={minutesLeft} onChange={(e) => setMinutesLeft(e.target.value)} />
                </div>
              )}

              {/* deep link — optional match */}
              <div className="flex flex-col gap-2">
                <label className="text-[12px] font-medium tracking-[0.08em] uppercase text-[var(--gc-text-3)]">Link to match (optional)</label>
                <select className={selectCls} value={matchId} onChange={(e) => setMatchId(e.target.value)}>
                  <option value="">No match — plain test</option>
                  {matches.map((m) => (
                    <option key={m.id} value={m.id}>{m.title}{m.status === 'live' ? ' — live' : ''}</option>
                  ))}
                </select>
              </div>

              {/* custom copy — optional */}
              <div className="flex flex-col gap-2">
                <label className="text-[12px] font-medium tracking-[0.08em] uppercase text-[var(--gc-text-3)]">Custom title / body (optional)</label>
                <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={preview.t} />
                <input className={inputCls} value={body} onChange={(e) => setBody(e.target.value)} placeholder={preview.b} />
              </div>

              {/* what it will look like when it lands */}
              <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] p-3.5">
                <p className="text-[12px] font-medium tracking-[0.08em] uppercase text-[var(--gc-text-3)] mb-2">What arrives</p>
                <div className="flex items-start gap-3">
                  <span className="w-9 h-9 rounded-lg shrink-0 grid place-items-center" style={{ background: 'var(--gc-ochre-tint)', color: 'var(--gc-ochre-ink)' }}>
                    {/* the disc chip — same family as the island's */}
                    <span className="w-6 h-6 rounded-full grid place-items-center text-[10px] font-semibold" style={{ background: 'var(--gc-ochre)', color: 'var(--gc-ochre-ink)' }}>GC</span>
                  </span>
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold leading-snug">{preview.t}</p>
                    <p className="text-[13px] text-[var(--gc-text-2)] leading-snug">{preview.b}</p>
                    <p className="text-[11.5px] text-[var(--gc-text-3)] mt-1">GullyCast · now</p>
                  </div>
                </div>
              </div>

              {result && (
                <p className="text-[13px]" style={{ color: 'var(--gc-green-ink)' }}>{result}</p>
              )}
              {error && (
                <p className="text-[13px]" style={{ color: 'var(--gc-maroon-ink)' }}>{error}</p>
              )}

              <div className="flex items-center gap-3">
                <Button type="submit" variant="ochre" loading={sending}>Send notification</Button>
                <button
                  type="button"
                  className="text-[13px] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors"
                  onClick={() => { setEmail(''); setTitle(''); setBody(''); setResult(''); setError(''); setType('match_started'); setMatchId(''); setBatter(''); }}
                >
                  Clear
                </button>
              </div>
            </form>

          </main>
        </div>
      </div>
    </>
  );
}
