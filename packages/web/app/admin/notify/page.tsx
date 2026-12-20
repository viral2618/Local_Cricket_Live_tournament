'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { AdminSubHeader, inputCls, selectCls, useAdminGuard } from '@/components/AdminShared';
import { Button } from '@/components/Ui';
import Watermark from '@/components/Watermark';

type EventType =
  | 'upcoming_reminder'
  | 'match_started'
  | 'four'
  | 'six'
  | 'wicket'
  | 'special_moment'
  | 'match_ended'
  | 'custom';

const EVENT_LABELS: { type: EventType; label: string; needsBatter?: boolean; needsCountdown?: boolean }[] = [
  { type: 'upcoming_reminder', label: 'Starting soon', needsCountdown: true },
  { type: 'match_started', label: 'Match started' },
  { type: 'four', label: 'Four (4)', needsBatter: true },
  { type: 'six', label: 'Six (6)', needsBatter: true },
  { type: 'wicket', label: 'Wicket (W)', needsBatter: true },
  { type: 'special_moment', label: 'Special moment', needsBatter: true },
  { type: 'match_ended', label: 'Match ended' },
  { type: 'custom', label: 'Custom broadcast' },
];

interface MatchOption { id: string; title: string; status: string }

interface UserStatus {
  found: boolean;
  email: string;
  deviceCount: number;
  fcmReady: boolean;
}

interface BatchItemResult {
  type: EventType;
  title: string;
  body: string;
  delivered: number;
  rejected: number;
}

export default function AdminNotifyPage() {
  const { token, isAdmin } = useAdminGuard();

  const [email, setEmail] = useState('');
  const [type, setType] = useState<EventType>('match_started');
  const [batter, setBatter] = useState('Rohit');
  const [minutesLeft, setMinutesLeft] = useState('10');
  const [matchId, setMatchId] = useState('');
  const [matches, setMatches] = useState<MatchOption[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [delayMs, setDelayMs] = useState<number>(2500);

  const [checkingUser, setCheckingUser] = useState(false);
  const [userStatus, setUserStatus] = useState<UserStatus | null>(null);
  const [sending, setSending] = useState(false);
  const [sendingAll, setSendingAll] = useState(false);
  const [result, setResult] = useState('');
  const [batchResults, setBatchResults] = useState<BatchItemResult[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    apiFetch('/api/matches').then((r) => setMatches(Array.isArray(r) ? r : [])).catch(() => setMatches([]));
  }, [isAdmin]);

  const event = EVENT_LABELS.find((e) => e.type === type)!;
  const matchTitle = matches.find((m) => m.id === matchId)?.title || 'Wide Warriors vs Rising Stars';

  const preview = useMemo(() => {
    if (title.trim() || body.trim()) return { t: title.trim() || 'GullyCast', b: body.trim() };
    const who = batter.trim() || 'Rohit';
    switch (type) {
      case 'upcoming_reminder':
        return { t: matchTitle, b: `Starts in ${parseInt(minutesLeft, 10) || 10} min. Toss coming up — tap to open.` };
      case 'match_started':
        return { t: matchTitle, b: 'Toss done. Match is LIVE now — tap to watch ball-by-ball.' };
      case 'four':
        return { t: `Four! ${who} finds the gap`, b: `${matchTitle} — 41/0 after 4.2 overs.` };
      case 'six':
        return { t: `Six! ${who} into the crowd`, b: `${matchTitle} — 47/0 after 4.3 overs.` };
      case 'wicket':
        return { t: `Wicket! ${who} is out`, b: `${who} c Imran b Chetan. ${matchTitle} — 133/6 after 16.2 overs.` };
      case 'special_moment':
        return { t: `Hat-trick! ${who} on fire`, b: `Special moment in ${matchTitle} — 3 wickets in 3 balls!` };
      case 'match_ended':
        return { t: matchTitle, b: 'Mahakal Warriors 92/3 beat Sector 9 Boys 88/7. Mahakal won by 4 runs.' };
      case 'custom':
      default:
        return { t: 'Floodlight Final Tonight', b: `${matchTitle} — Gates open at 8:00 PM. Watch live in HD.` };
    }
  }, [type, batter, matchTitle, minutesLeft, title, body]);

  async function checkDeviceStatus() {
    const clean = email.trim();
    if (!clean || !clean.includes('@')) {
      setError('Enter a valid user email first.');
      return;
    }
    setCheckingUser(true);
    setError('');
    try {
      const r = await apiFetch(`/api/notifications/user-status?email=${encodeURIComponent(clean)}`, {}, token || undefined);
      setUserStatus(r);
    } catch (e: any) {
      setError(e.message || 'Could not check user device status.');
    } finally {
      setCheckingUser(false);
    }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (sending || sendingAll) return;
    setSending(true); setError(''); setResult(''); setBatchResults([]);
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
          forceSystemBanner: true,
        }),
      }, token || undefined);
      setResult(`Real push sent to ${r.sentTo} device${r.sentTo === 1 ? '' : 's'}${r.rejected ? ` (${r.rejected} expired)` : ''}. Check their PWA / phone tray now!`);
      if (r.rejected && r.sentTo === 0) setError('Every saved token was rejected by FCM. Ask the user to open Alerts in the PWA and tap "Enable Push" again.');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  }

  async function sendAllEight() {
    if (sending || sendingAll) return;
    const clean = email.trim();
    if (!clean || !clean.includes('@')) {
      setError('Enter the user email first before sending all 8 pushes.');
      return;
    }
    setSendingAll(true); setError(''); setResult(''); setBatchResults([]);
    try {
      const r = await apiFetch('/api/notifications/test-user-all', {
        method: 'POST',
        body: JSON.stringify({
          email: clean,
          ...(matchId ? { matchId } : {}),
          batter: batter.trim() || 'Rohit',
          delayMs,
          forceSystemBanner: true,
        }),
      }, token || undefined);
      const list = Array.isArray(r.results) ? (r.results as BatchItemResult[]) : [];
      setBatchResults(list);
      const deliveredCount = list.filter((x) => x.delivered > 0).length;
      setResult(`Sent all ${deliveredCount}/${list.length} real push notification types to ${r.email} (${r.totalDevices} registered device${r.totalDevices === 1 ? '' : 's'}).`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSendingAll(false);
    }
  }

  if (!isAdmin) return null;

  return (
    <>
      <Watermark />
      <main className="relative max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-7 flex flex-col gap-5 sm:gap-6 text-[var(--gc-text)] font-sans">
        <AdminSubHeader
          title="Real Push Notification Tester"
          subtitle="Send one or all 8 real FCM push notification types straight to a user's installed PWA and verify how each alert arrives in production."
        />

        <form onSubmit={send} className="max-w-2xl bg-[var(--gc-surface)] border border-[var(--gc-glass-line)] rounded-2xl p-4 sm:p-5 flex flex-col gap-5">

          {/* Target User Email + Device Status Check */}
          <div className="flex flex-col gap-2">
            <label className="text-[12px] font-medium tracking-[0.08em] uppercase text-[var(--gc-text-3)]">
              Target PWA User (email)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                className={`${inputCls} flex-1`}
                type="email"
                required
                value={email}
                onChange={(e) => { setEmail(e.target.value); setUserStatus(null); }}
                placeholder="player@gullycast.app"
                autoComplete="off"
              />
              <Button type="button" variant="secondary" loading={checkingUser} onClick={checkDeviceStatus}>
                Check device
              </Button>
            </div>
            <p className="text-[12px] text-[var(--gc-text-3)]">
              On the target phone/PWA: sign in, open <strong>Alerts</strong>, and tap <strong>Enable Push</strong> once to link that device.
            </p>

            {userStatus && (
              <div
                className="rounded-xl border px-3.5 py-2.5 text-[12.5px] flex flex-col gap-1"
                style={{
                  borderColor: userStatus.found && userStatus.deviceCount > 0 && userStatus.fcmReady ? 'var(--gc-green)' : 'var(--gc-ochre)',
                  background: userStatus.found && userStatus.deviceCount > 0 && userStatus.fcmReady ? 'var(--gc-green-tint)' : 'var(--gc-ochre-tint)',
                  color: userStatus.found && userStatus.deviceCount > 0 && userStatus.fcmReady ? 'var(--gc-green-ink)' : 'var(--gc-ochre-ink)',
                }}
              >
                {!userStatus.found ? (
                  <span>No user account found with email <strong>{userStatus.email}</strong>.</span>
                ) : (
                  <>
                    <span>
                      <strong>{userStatus.email}</strong> — {userStatus.deviceCount} registered PWA/push device{userStatus.deviceCount === 1 ? '' : 's'}.
                    </span>
                    {!userStatus.fcmReady && (
                      <span>Server FCM Admin SDK is not active yet — verify FIREBASE_SERVICE_ACCOUNT_JSON on the API server.</span>
                    )}
                    {userStatus.deviceCount === 0 && (
                      <span>Open Alerts in their installed PWA while signed in and tap &ldquo;Enable Push&rdquo; first.</span>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Send ALL 8 Real Pushes Box */}
          <div className="rounded-xl border border-[var(--gc-ochre)]/35 bg-[var(--gc-ochre-tint)]/40 p-4 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-[13.5px] font-bold text-[var(--gc-text)]">
                  Send ALL 8 Real Push Types to This User
                </p>
                <p className="text-[12px] text-[var(--gc-text-2)] mt-0.5">
                  Fires Starting Soon, Match Started, Four, Six, Wicket, Special Moment, Match Ended &amp; Custom directly via FCM.
                </p>
              </div>
              <select
                className={`${selectCls} sm:w-[150px] shrink-0`}
                value={delayMs}
                onChange={(e) => setDelayMs(Number(e.target.value))}
                aria-label="Delay between pushes"
              >
                <option value={0}>Instant burst</option>
                <option value={2500}>Every 2.5 sec</option>
                <option value={4000}>Every 4 sec</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button type="button" variant="ochre" loading={sendingAll} onClick={sendAllEight}>
                {sendingAll ? 'Sending all 8 pushes…' : 'Send All 8 Real Pushes'}
              </Button>
              <span className="text-[11.5px] text-[var(--gc-text-3)]">
                Each type uses a unique notification tag so all 8 appear separately on the phone.
              </span>
            </div>
          </div>

          {/* Single Event Picker */}
          <div className="flex flex-col gap-2">
            <span className="text-[12px] font-medium tracking-[0.08em] uppercase text-[var(--gc-text-3)]">Or send a single notification type</span>
            <div className="flex flex-wrap gap-2">
              {EVENT_LABELS.map((e) => (
                <button
                  key={e.type}
                  type="button"
                  onClick={() => setType(e.type)}
                  aria-pressed={type === e.type}
                  className={`min-h-[38px] rounded-xl px-3.5 py-2 text-[13px] font-medium border transition-colors ${
                    type === e.type
                      ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)]/50 text-[var(--gc-ochre-ink)] font-semibold'
                      : 'bg-transparent border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:border-[var(--gc-ochre)]/30'
                  }`}
                >
                  {e.label}
                </button>
              ))}
            </div>
          </div>

          {event.needsBatter && (
            <div className="flex flex-col gap-2">
              <label className="text-[12px] font-medium tracking-[0.08em] uppercase text-[var(--gc-text-3)]">Batter / Player name</label>
              <input className={inputCls} value={batter} onChange={(e) => setBatter(e.target.value)} placeholder="Rohit" />
            </div>
          )}
          {event.needsCountdown && (
            <div className="flex flex-col gap-2">
              <label className="text-[12px] font-medium tracking-[0.08em] uppercase text-[var(--gc-text-3)]">Minutes left</label>
              <input className={inputCls} type="number" min={1} max={60} value={minutesLeft} onChange={(e) => setMinutesLeft(e.target.value)} />
            </div>
          )}

          {/* Optional Match Link */}
          <div className="flex flex-col gap-2">
            <label className="text-[12px] font-medium tracking-[0.08em] uppercase text-[var(--gc-text-3)]">Link to match (optional)</label>
            <select className={selectCls} value={matchId} onChange={(e) => setMatchId(e.target.value)}>
              <option value="">Sample match (Wide Warriors vs Rising Stars)</option>
              {matches.map((m) => (
                <option key={m.id} value={m.id}>{m.title}{m.status === 'live' ? ' — live' : ''}</option>
              ))}
            </select>
          </div>

          {/* Custom Override */}
          <div className="flex flex-col gap-2">
            <label className="text-[12px] font-medium tracking-[0.08em] uppercase text-[var(--gc-text-3)]">Custom title / body (optional, for single push)</label>
            <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={preview.t} />
            <input className={inputCls} value={body} onChange={(e) => setBody(e.target.value)} placeholder={preview.b} />
          </div>

          {/* Live Payload Preview */}
          <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] p-3.5">
            <p className="text-[12px] font-medium tracking-[0.08em] uppercase text-[var(--gc-text-3)] mb-2">What arrives on the user&rsquo;s PWA</p>
            <div className="flex items-start gap-3">
              <img
                src="/icon-192.png"
                alt="Gullycast"
                width={38}
                height={38}
                className="w-[38px] h-[38px] rounded-[10px] shrink-0 object-cover ring-1 ring-white/15"
              />
              <div className="min-w-0">
                <p className="text-[14px] font-semibold leading-snug">{preview.t}</p>
                <p className="text-[13px] text-[var(--gc-text-2)] leading-snug">{preview.b}</p>
                <p className="text-[11.5px] text-[var(--gc-text-3)] mt-1">GullyCast · now</p>
              </div>
            </div>
          </div>

          {result && (
            <p className="text-[13px] font-medium" style={{ color: 'var(--gc-green-ink)' }}>{result}</p>
          )}
          {error && (
            <p className="text-[13px] font-medium" style={{ color: 'var(--gc-maroon-ink)' }}>{error}</p>
          )}

          {/* Batch Delivery Report */}
          {batchResults.length > 0 && (
            <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-sunken)] divide-y divide-[var(--gc-border)] overflow-hidden">
              {batchResults.map((item) => (
                <div key={item.type} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12.5px]">
                  <div className="min-w-0">
                    <span className="font-semibold text-[var(--gc-text)]">{item.type}</span>
                    <p className="text-[11.5px] text-[var(--gc-text-3)] truncate">{item.title} — {item.body}</p>
                  </div>
                  <span
                    className="shrink-0 font-semibold text-[11px] px-2.5 py-0.5 rounded-full"
                    style={{
                      background: item.delivered > 0 ? 'var(--gc-green-tint)' : 'var(--gc-live-tint)',
                      color: item.delivered > 0 ? 'var(--gc-green-ink)' : 'var(--gc-live-ink)',
                    }}
                  >
                    {item.delivered > 0 ? `Delivered (${item.delivered})` : 'Failed'}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="ochre" loading={sending}>Send single real push</Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                window.dispatchEvent(
                  new CustomEvent('gc:preview-notice', {
                    detail: {
                      type,
                      title: preview.t,
                      body: preview.b,
                      url: matchId ? `/match/${matchId}/watch` : '/alerts',
                      startsAt: type === 'upcoming_reminder' ? Date.now() + 4200 : undefined,
                      preview: true,
                    },
                  })
                );
              }}
            >
              Preview on screen
            </Button>
            <button
              type="button"
              className="text-[13px] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] transition-colors"
              onClick={() => { setEmail(''); setTitle(''); setBody(''); setResult(''); setError(''); setBatchResults([]); setUserStatus(null); setType('match_started'); setMatchId(''); setBatter('Rohit'); }}
            >
              Clear
            </button>
          </div>
        </form>
      </main>
    </>
  );
}
