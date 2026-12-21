'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Icon, type IconName } from './Icon';
import { Button } from './Ui';
import type { NotificationEventType } from './NotificationToast';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

interface TestPreset {
  type: NotificationEventType;
  label: string;
  tag: string;
  visualNote: string;
  icon: IconName;
  iconPath: string;
  bannerPath: string;
  actionLabel: string;
  cardBg: string;
  accentHex: string;
  ink: string;
  bg: string;
  border: string;
  title: string;
  body: string;
  countdownMs?: number;
}

interface DeviceCheck {
  ready: boolean;
  deviceCount: number;
  fcmReady: boolean;
}

interface BatchItemResult {
  type: NotificationEventType;
  title: string;
  body: string;
  delivered: number;
  rejected: number;
}

const PRESETS: TestPreset[] = [
  {
    type: 'upcoming_reminder',
    label: 'Starting Soon',
    tag: 'Countdown → Live',
    visualNote: 'Live ticking clock, team crests & bouncing pitch ball that flips to Live.',
    icon: 'clock',
    iconPath: '/notifications/upcoming_reminder-icon.png',
    bannerPath: '/notifications/upcoming_reminder-banner.png',
    actionLabel: 'Open Match',
    cardBg: '#161e3f',
    accentHex: '#f3c53a',
    ink: 'var(--gc-ochre-ink)',
    bg: 'var(--gc-ochre-tint)',
    border: 'var(--gc-ochre)',
    title: 'Wide Warriors vs Rising Stars',
    body: 'MBA Road Turf, Andheri. Toss in a few seconds.',
    countdownMs: 4200,
  },
  {
    type: 'match_started',
    label: 'Match Started',
    tag: 'Live Broadcast',
    visualNote: 'Pulsing live indicator between both team crests with quick open CTA.',
    icon: 'radio',
    iconPath: '/notifications/match_started-icon.png',
    bannerPath: '/notifications/match_started-banner.png',
    actionLabel: '▶ Watch Live',
    cardBg: '#11262d',
    accentHex: '#5fc48a',
    ink: 'var(--gc-green-ink)',
    bg: 'var(--gc-green-tint)',
    border: 'var(--gc-green)',
    title: 'Wide Warriors vs Rising Stars',
    body: 'Toss done. Wide Warriors bat first. Over 1 coming up.',
  },
  {
    type: 'four',
    label: 'Boundary Four (4)',
    tag: 'Gold Arc',
    visualNote: 'Warm gold island with dotted ball trajectory and popping 4 numeral.',
    icon: 'bolt',
    iconPath: '/notifications/four-icon.png',
    bannerPath: '/notifications/four-banner.png',
    actionLabel: 'Follow Over',
    cardBg: '#272009',
    accentHex: '#f3c53a',
    ink: 'var(--gc-ochre-ink)',
    bg: 'var(--gc-ochre-tint)',
    border: 'var(--gc-ochre)',
    title: 'Four! Harry finds the gap',
    body: 'Wide Warriors 41/0 after 4.2 overs.',
  },
  {
    type: 'six',
    label: 'Maximum Six (6)',
    tag: 'Green Arc + Chip',
    visualNote: 'Broadcast green ball arc + popping 6 that settles into a compact live chip.',
    icon: 'bolt',
    iconPath: '/notifications/six-icon.png',
    bannerPath: '/notifications/six-banner.png',
    actionLabel: 'Watch Six Live',
    cardBg: '#0c2719',
    accentHex: '#5fc48a',
    ink: 'var(--gc-green-ink)',
    bg: 'var(--gc-green-tint)',
    border: 'var(--gc-green)',
    title: 'Six! Harry into the crowd',
    body: 'Wide Warriors 47/0 after 4.3 overs.',
  },
  {
    type: 'wicket',
    label: 'Wicket (W)',
    tag: 'Red Shake + Stumps',
    visualNote: 'Crimson island shivers while stumps wobble & bails fly, then pins a live chip.',
    icon: 'stumps',
    iconPath: '/notifications/wicket-icon.png',
    bannerPath: '/notifications/wicket-banner.png',
    actionLabel: 'Watch Replay',
    cardBg: '#2a0d12',
    accentHex: '#e8452c',
    ink: 'var(--gc-live-ink)',
    bg: 'var(--gc-live-tint)',
    border: 'var(--gc-live)',
    title: 'Wicket! Rahul gone',
    body: 'Rahul c Imran b Chetan. Wide Warriors 133/6 after 16.2 overs.',
  },
  {
    type: 'special_moment',
    label: 'Special Moment',
    tag: 'Highlight Alert',
    visualNote: 'Plum broadcast card for hat-tricks, fifties, super overs & big highlights.',
    icon: 'sparkle',
    iconPath: '/notifications/special_moment-icon.png',
    bannerPath: '/notifications/special_moment-banner.png',
    actionLabel: 'See Moment',
    cardBg: '#23163b',
    accentHex: '#a78bd8',
    ink: 'var(--gc-plum-ink)',
    bg: 'var(--gc-plum-tint)',
    border: 'var(--gc-plum)',
    title: 'Hat-trick! Imran on fire',
    body: '3 wickets in 3 balls — crowd erupts at Andheri Turf!',
  },
  {
    type: 'match_ended',
    label: 'Match Result',
    tag: 'Score Bar Race',
    visualNote: 'Animated dual score bars race across with a golden Won badge for the winner.',
    icon: 'trophy',
    iconPath: '/notifications/match_ended-icon.png',
    bannerPath: '/notifications/match_ended-banner.png',
    actionLabel: 'View Scorecard',
    cardBg: '#241e11',
    accentHex: '#f3c53a',
    ink: 'var(--gc-ochre-ink)',
    bg: 'var(--gc-ochre-tint)',
    border: 'var(--gc-ochre)',
    title: 'Galli Cup Final',
    body: 'Mahakal Warriors 92/3 beat Sector 9 Boys 88/7. Mahakal won by 4 runs.',
  },
  {
    type: 'custom',
    label: 'Custom Broadcast',
    tag: 'Announcement',
    visualNote: 'General organiser announcement with custom headline and body text.',
    icon: 'bell',
    iconPath: '/notifications/custom-icon.png',
    bannerPath: '/notifications/custom-banner.png',
    actionLabel: 'Open Arena',
    cardBg: '#162040',
    accentHex: '#f3c53a',
    ink: 'var(--gc-ochre-ink)',
    bg: 'var(--gc-ochre-tint)',
    border: 'var(--gc-ochre)',
    title: 'Floodlight Final Tonight',
    body: 'Gates open at 8:00 PM — stream live in HD with multi-cam angles.',
  },
];

export default function NotificationTester() {
  const { user, token } = useAuthStore();
  const [selected, setSelected] = useState<TestPreset>(PRESETS[4]);
  const [customTitle, setCustomTitle] = useState('Super Over Live Now!');
  const [customBody, setCustomBody] = useState('Wide Warriors need 12 runs from 6 balls — watch live.');

  // Real User-to-User FCM Push state
  const [targetEmail, setTargetEmail] = useState('');
  const [delayForBackground, setDelayForBackground] = useState(false);
  const [forceSystemBanner, setForceSystemBanner] = useState(true);
  const [batchPacingMs, setBatchPacingMs] = useState<number>(2500);
  const [checkingDevice, setCheckingDevice] = useState(false);
  const [deviceCheck, setDeviceCheck] = useState<DeviceCheck | null>(null);
  const [sendingType, setSendingType] = useState<string | null>(null);
  const [sendingAllReal, setSendingAllReal] = useState(false);
  const [realSuccess, setRealSuccess] = useState('');
  const [realError, setRealError] = useState('');
  const [batchResults, setBatchResults] = useState<BatchItemResult[]>([]);

  useEffect(() => {
    if (user?.email && !targetEmail) {
      setTargetEmail(user.email);
    }
  }, [user?.email, targetEmail]);

  function previewVisual(preset: TestPreset, override?: { title: string; body: string }) {
    const title = override?.title ?? preset.title;
    const body = override?.body ?? preset.body;
    setSelected({ ...preset, title, body });
    window.dispatchEvent(
      new CustomEvent('gc:preview-notice', {
        detail: {
          type: preset.type,
          title,
          body,
          url: '/alerts',
          startsAt: preset.countdownMs ? Date.now() + preset.countdownMs : undefined,
          preview: true,
        },
      })
    );
  }

  async function checkRecipientDevice() {
    if (!token) {
      setRealError('Sign in first to send real push notifications.');
      return;
    }
    const clean = targetEmail.trim();
    if (!clean || !clean.includes('@')) {
      setRealError('Enter a valid recipient email first.');
      return;
    }
    setCheckingDevice(true);
    setRealError('');
    setRealSuccess('');
    try {
      const res = await apiFetch(`/api/notifications/check-device?email=${encodeURIComponent(clean)}`, {}, token);
      setDeviceCheck(res as DeviceCheck);
    } catch (e: any) {
      setRealError(e?.message || 'Could not check recipient device.');
    } finally {
      setCheckingDevice(false);
    }
  }

  async function sendRealSingle(preset: TestPreset, override?: { title: string; body: string }) {
    if (!token) {
      setRealError('Please sign in first to send real push notifications to another user.');
      return;
    }
    const clean = targetEmail.trim();
    if (!clean || !clean.includes('@')) {
      setRealError('Enter the target user email (yours or another user) above first.');
      return;
    }
    if (sendingType || sendingAllReal) return;

    const title = override?.title ?? preset.title;
    const body = override?.body ?? preset.body;
    setSelected({ ...preset, title, body });
    setSendingType(preset.type);
    setRealError('');
    setRealSuccess('');
    setBatchResults([]);

    try {
      const r = await apiFetch(
        '/api/notifications/send-test',
        {
          method: 'POST',
          body: JSON.stringify({
            email: clean,
            type: preset.type,
            ...(override ? { title, body } : {}),
            delayBeforeSendMs: delayForBackground ? 5000 : 0,
            forceSystemBanner,
          }),
        },
        token
      );
      setRealSuccess(
        `Real "${preset.label}" push delivered to ${r.sentTo} device${r.sentTo === 1 ? '' : 's'} for ${r.email}${
          delayForBackground ? ' (sent after 5s background delay)' : ''
        }.`
      );
    } catch (e: any) {
      setRealError(e?.message || 'Failed to send real push notification.');
    } finally {
      setSendingType(null);
    }
  }

  async function sendRealAllEight() {
    if (!token) {
      setRealError('Please sign in first to send real push notifications.');
      return;
    }
    const clean = targetEmail.trim();
    if (!clean || !clean.includes('@')) {
      setRealError('Enter the target user email above first.');
      return;
    }
    if (sendingType || sendingAllReal) return;

    setSendingAllReal(true);
    setRealError('');
    setRealSuccess('');
    setBatchResults([]);

    try {
      const r = await apiFetch(
        '/api/notifications/send-test-all',
        {
          method: 'POST',
          body: JSON.stringify({
            email: clean,
            delayMs: batchPacingMs,
            delayBeforeSendMs: delayForBackground ? 5000 : 0,
            forceSystemBanner,
          }),
        },
        token
      );
      const list = Array.isArray(r.results) ? (r.results as BatchItemResult[]) : [];
      setBatchResults(list);
      const deliveredCount = list.filter((x) => x.delivered > 0).length;
      setRealSuccess(
        `Sent ${deliveredCount}/${list.length} real FCM push notifications to ${r.email} (${r.totalDevices} device${
          r.totalDevices === 1 ? '' : 's'
        }).`
      );
    } catch (e: any) {
      setRealError(e?.message || 'Failed to send all 8 real push notifications.');
    } finally {
      setSendingAllReal(false);
    }
  }

  function playAllSequence() {
    window.dispatchEvent(new CustomEvent('gc:preview-notice-all'));
  }

  function stopPreview() {
    window.dispatchEvent(new CustomEvent('gc:preview-notice-clear'));
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Real User-to-User & Background PWA Push Sender */}
      <div className="gc-card p-4 sm:p-5 flex flex-col gap-4 border-[var(--gc-ochre)]/40">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[.18em] text-[var(--gc-ochre-ink)]">
            Real Production Push (User-to-User &amp; Background)
          </p>
          <h2 className="text-[18px] font-bold text-[var(--gc-text)] mt-0.5">
            Send Real Push to Any User&rsquo;s PWA
          </h2>
          <p className="text-[13px] text-[var(--gc-text-2)] mt-1 leading-snug">
            Enter another user&rsquo;s email (or your own) to fire real FCM notifications straight to their installed PWA &mdash; even when the app is minimized, closed, or the phone screen is locked.
          </p>
        </div>

        {!token ? (
          <div className="rounded-[12px] bg-[var(--gc-sunken)] border border-[var(--gc-border)] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-[var(--gc-text-2)]">
              Sign in with your account to send real test pushes to another user&rsquo;s PWA.
            </p>
            <Link
              href="/login"
              className="inline-flex items-center justify-center h-9 px-4 rounded-xl text-[13px] font-semibold bg-[var(--gc-brand)] text-white"
            >
              Sign in
            </Link>
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                value={targetEmail}
                onChange={(e) => {
                  setTargetEmail(e.target.value);
                  setDeviceCheck(null);
                  setRealError('');
                }}
                placeholder="friend@example.com (recipient PWA email)"
                className="flex-1 h-10 rounded-[10px] px-3 bg-[var(--gc-sunken)] border border-[var(--gc-border)] text-[13.5px] text-[var(--gc-text)] focus:outline-none focus:border-[var(--gc-brand)]"
              />
              <Button type="button" size="sm" variant="secondary" loading={checkingDevice} onClick={checkRecipientDevice}>
                Check device
              </Button>
            </div>

            {deviceCheck && (
              <div
                className="rounded-[10px] border px-3 py-2 text-[12.5px]"
                style={{
                  borderColor: deviceCheck.ready ? 'var(--gc-green)' : 'var(--gc-ochre)',
                  background: deviceCheck.ready ? 'var(--gc-green-tint)' : 'var(--gc-ochre-tint)',
                  color: deviceCheck.ready ? 'var(--gc-green-ink)' : 'var(--gc-ochre-ink)',
                }}
              >
                {deviceCheck.ready
                  ? `Ready! ${deviceCheck.deviceCount} active PWA device${deviceCheck.deviceCount === 1 ? '' : 's'} registered for ${targetEmail.trim()}.`
                  : !deviceCheck.fcmReady
                    ? `Server push service is not ready: ${(deviceCheck as any).fcmError || 'FIREBASE_SERVICE_ACCOUNT_JSON missing on server.'}`
                    : `No active PWA device linked for ${targetEmail.trim()} yet. On that phone, sign in, open Alerts, and tap "Enable Push" once.`}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-col gap-2">
                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={forceSystemBanner}
                    onChange={(e) => setForceSystemBanner(e.target.checked)}
                    className="w-4 h-4 accent-[var(--gc-brand)] rounded cursor-pointer"
                  />
                  <span className="text-[12.5px] font-medium text-[var(--gc-text)]">
                    Show OS / browser system banner even while tab is open
                  </span>
                </label>

                <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={delayForBackground}
                    onChange={(e) => setDelayForBackground(e.target.checked)}
                    className="w-4 h-4 accent-[var(--gc-brand)] rounded cursor-pointer"
                  />
                  <span className="text-[12.5px] font-medium text-[var(--gc-text)]">
                    Wait 5 sec before sending (minimize/lock phone to test background push)
                  </span>
                </label>
              </div>

              <select
                value={batchPacingMs}
                onChange={(e) => setBatchPacingMs(Number(e.target.value))}
                aria-label="Delay between all 8 pushes"
                className="h-9 rounded-[10px] px-2.5 bg-[var(--gc-sunken)] border border-[var(--gc-border)] text-[12.5px] text-[var(--gc-text)]"
              >
                <option value={0}>Instant burst</option>
                <option value={2500}>Every 2.5 sec</option>
                <option value={4000}>Every 4 sec</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button type="button" size="sm" loading={sendingAllReal} onClick={sendRealAllEight}>
                <Icon name="bell" size={14} />
                {sendingAllReal
                  ? delayForBackground
                    ? 'Minimize app now… sending all 8'
                    : 'Sending all 8 real pushes…'
                  : 'Send All 8 Real Pushes'}
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={playAllSequence}>
                <Icon name="play" size={14} />
                Preview visuals on screen
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={stopPreview}>
                Dismiss
              </Button>
            </div>

            {realSuccess && (
              <p className="text-[12.5px] font-medium rounded-[10px] px-3 py-2 border border-[var(--gc-green)]/40 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)]">
                {realSuccess}
              </p>
            )}
            {realError && (
              <p className="text-[12.5px] font-medium rounded-[10px] px-3 py-2 border border-[var(--gc-live)]/40 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)]">
                {realError}
              </p>
            )}

            {batchResults.length > 0 && (
              <div className="rounded-[12px] border border-[var(--gc-border)] bg-[var(--gc-sunken)] divide-y divide-[var(--gc-border)] overflow-hidden">
                {batchResults.map((item) => (
                  <div key={item.type} className="px-3 py-2 flex items-center justify-between gap-2 text-[12px]">
                    <div className="min-w-0">
                      <span className="font-semibold text-[var(--gc-text)]">{item.type}</span>
                      <p className="text-[11px] text-[var(--gc-text-3)] truncate">{item.title}</p>
                    </div>
                    <span
                      className="shrink-0 font-semibold text-[11px] px-2 py-0.5 rounded-full"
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
          </>
        )}
      </div>

      {/* Realistic PWA / Lock-Screen Push Banner Preview */}
      <div className="gc-card p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-[var(--gc-text-3)]">
            PWA / Lock-Screen Push Visual ({selected.label})
          </p>
          <span
            className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
            style={{ background: selected.bg, color: selected.ink }}
          >
            {selected.tag}
          </span>
        </div>

        <div
          className="rounded-[18px] text-[#f1eee4] border p-3.5 sm:p-4 shadow-[0_14px_34px_-12px_rgba(0,0,0,0.55)] transition-colors"
          style={{ background: selected.cardBg, borderColor: `${selected.accentHex}66` }}
        >
          <div className="flex items-start gap-3">
            <img
              src={selected.iconPath}
              alt={`${selected.label} icon`}
              width={48}
              height={48}
              className="w-12 h-12 rounded-[12px] object-cover shrink-0 ring-1 ring-white/20"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[.12em] text-white/70">
                  Gullycast &bull; {selected.tag}
                </span>
                <span className="text-[11px] text-white/55">now</span>
              </div>
              <p className="text-[14.5px] font-bold text-white leading-snug mt-0.5">
                {selected.title}
              </p>
              <p className="text-[12.5px] text-white/80 leading-snug mt-0.5">
                {selected.body}
              </p>
              <div className="mt-2.5 overflow-hidden rounded-[12px] border border-white/15">
                <img
                  src={selected.bannerPath}
                  alt={`${selected.label} notification artwork`}
                  className="w-full h-auto max-h-[150px] object-cover block"
                />
              </div>
              <div className="mt-2.5 flex items-center gap-2">
                <span
                  className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold text-[#101530]"
                  style={{ background: selected.accentHex }}
                >
                  {selected.actionLabel}
                </span>
                <span className="inline-flex items-center rounded-full bg-white/10 px-3 py-1 text-[11px] font-medium text-white/80">
                  Dismiss
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* All 8 Notification Type Cards — Send Real Push OR Preview Visual */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {PRESETS.map((p) => {
          const isSelected = selected.type === p.type;
          const isSendingThis = sendingType === p.type;
          return (
            <div
              key={p.type}
              className={`gc-card text-left p-4 flex flex-col gap-2.5 transition-all ${
                isSelected ? 'ring-2 ring-[var(--gc-brand)]' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={p.iconPath}
                    alt={`${p.label} badge`}
                    width={38}
                    height={38}
                    className="w-9.5 h-9.5 shrink-0 rounded-[10px] object-cover ring-1 ring-white/15"
                  />
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-[var(--gc-text)] truncate">{p.label}</p>
                    <p className="text-[11px] font-medium" style={{ color: p.ink }}>{p.tag}</p>
                  </div>
                </div>
              </div>

              <p className="text-[12.5px] text-[var(--gc-text-2)] leading-[1.4]">
                {p.visualNote}
              </p>

              <div className="text-[11.5px] text-[var(--gc-text-3)] truncate">
                <strong className="text-[var(--gc-text-2)] font-semibold">{p.title}</strong> — {p.body}
              </div>

              <div className="mt-auto pt-2.5 border-t border-[var(--gc-border)] flex items-center gap-2">
                <button
                  type="button"
                  disabled={!token || Boolean(sendingType) || sendingAllReal}
                  onClick={() => void sendRealSingle(p)}
                  className="flex-1 h-8 rounded-[9px] px-2.5 text-[12px] font-semibold bg-[var(--gc-brand)] text-white disabled:opacity-45 transition-opacity cursor-pointer"
                >
                  {isSendingThis ? 'Sending…' : 'Send Real Push'}
                </button>
                <button
                  type="button"
                  onClick={() => previewVisual(p)}
                  className="h-8 rounded-[9px] px-2.5 text-[12px] font-medium bg-[var(--gc-sunken)] text-[var(--gc-text)] border border-[var(--gc-border)] hover:bg-[var(--gc-raised)] cursor-pointer"
                >
                  Preview
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Quick Custom Copy Tester */}
      <div className="gc-card p-4 sm:p-5 flex flex-col gap-3">
        <div>
          <p className="text-[13.5px] font-bold text-[var(--gc-text)]">Send or preview custom alert</p>
          <p className="text-[12px] text-[var(--gc-text-3)] mt-0.5">
            Type any headline and message below to fire a real custom push to the recipient email above or preview it on screen.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            maxLength={80}
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="Alert headline"
            className="h-10 rounded-[10px] px-3 bg-[var(--gc-sunken)] border border-[var(--gc-border)] text-[13px] text-[var(--gc-text)] focus:outline-none focus:border-[var(--gc-brand)]"
          />
          <input
            type="text"
            maxLength={180}
            value={customBody}
            onChange={(e) => setCustomBody(e.target.value)}
            placeholder="Alert message body"
            className="h-10 rounded-[10px] px-3 bg-[var(--gc-sunken)] border border-[var(--gc-border)] text-[13px] text-[var(--gc-text)] focus:outline-none focus:border-[var(--gc-brand)]"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            loading={sendingType === 'custom'}
            disabled={!token || sendingAllReal}
            onClick={() => {
              const base = PRESETS.find((p) => p.type === 'custom')!;
              void sendRealSingle(base, {
                title: customTitle.trim() || 'Gullycast Alert',
                body: customBody.trim() || 'Live match update',
              });
            }}
          >
            Send Real Custom Push
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              const base = PRESETS.find((p) => p.type === 'custom')!;
              previewVisual(base, {
                title: customTitle.trim() || 'Gullycast Alert',
                body: customBody.trim() || 'Live match update',
              });
            }}
          >
            Preview Visual
          </Button>
        </div>
      </div>
    </div>
  );
}
