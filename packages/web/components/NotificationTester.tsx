'use client';

import { useEffect, useState } from 'react';
import { Icon, type IconName } from './Icon';
import { Button } from './Ui';
import type { NotificationEventType } from './NotificationToast';

interface TestPreset {
  type: NotificationEventType;
  label: string;
  tag: string;
  visualNote: string;
  icon: IconName;
  ink: string;
  bg: string;
  border: string;
  title: string;
  body: string;
  countdownMs?: number;
}

const PRESETS: TestPreset[] = [
  {
    type: 'upcoming_reminder',
    label: 'Starting Soon',
    tag: 'Countdown → Live',
    visualNote: 'Live ticking clock, team crests & bouncing pitch ball that flips to Live.',
    icon: 'clock',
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
    ink: 'var(--gc-ochre-ink)',
    bg: 'var(--gc-ochre-tint)',
    border: 'var(--gc-ochre)',
    title: 'Floodlight Final Tonight',
    body: 'Gates open at 8:00 PM — stream live in HD with multi-cam angles.',
  },
];

async function sendNativePush(preset: { type: NotificationEventType; title: string; body: string }) {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  let perm = Notification.permission;
  if (perm === 'default') {
    try {
      perm = await Notification.requestPermission();
    } catch {
      return 'blocked';
    }
  }
  if (perm !== 'granted') return 'denied';

  const opts: NotificationOptions = {
    body: preset.body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: `gc-test-${preset.type}`,
    data: { url: '/alerts' },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(preset.title, opts);
        return 'sent';
      }
    }
    new Notification(preset.title, opts);
    return 'sent';
  } catch {
    return 'blocked';
  }
}

export default function NotificationTester() {
  const [selected, setSelected] = useState<TestPreset>(PRESETS[4]); // Wicket default visual
  const [sendSystemPush, setSendSystemPush] = useState(false);
  const [pushStatus, setPushStatus] = useState<string>('');
  const [customTitle, setCustomTitle] = useState('Super Over Live Now!');
  const [customBody, setCustomBody] = useState('Wide Warriors need 12 runs from 6 balls — watch live.');
  const [permState, setPermState] = useState<NotificationPermission | 'unsupported'>('default');

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermState('unsupported');
      return;
    }
    setPermState(Notification.permission);
  }, []);

  async function firePreset(preset: TestPreset, override?: { title: string; body: string }) {
    const title = override?.title ?? preset.title;
    const body = override?.body ?? preset.body;
    setSelected({ ...preset, title, body });
    setPushStatus('');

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

    if (sendSystemPush) {
      const res = await sendNativePush({ type: preset.type, title, body });
      if (typeof window !== 'undefined' && 'Notification' in window) {
        setPermState(Notification.permission);
      }
      if (res === 'sent') {
        setPushStatus('System push sent with the Gullycast app icon.');
      } else if (res === 'denied') {
        setPushStatus('Browser notifications are blocked — allow notifications in site settings to test OS tray banners.');
      } else {
        setPushStatus('OS push is unavailable in this preview frame, but the live Dynamic Island and lock-screen mockup above match the real alert.');
      }
    }
  }

  function playAllSequence() {
    setPushStatus('Playing all 8 notification animations in sequence at the top of your screen.');
    window.dispatchEvent(new CustomEvent('gc:preview-notice-all'));
  }

  function stopPreview() {
    setPushStatus('');
    window.dispatchEvent(new CustomEvent('gc:preview-notice-clear'));
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Top Action Bar */}
      <div className="gc-card p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[.18em] text-[var(--gc-text-3)]">
              Live Notification Preview Lab
            </p>
            <h2 className="text-[18px] font-bold text-[var(--gc-text)] mt-0.5">
              Test all 8 notification visuals
            </h2>
            <p className="text-[13px] text-[var(--gc-text-2)] mt-0.5">
              Tap any card below to launch its live Dynamic Island animation at the top and preview how the PWA push banner looks.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button size="sm" onClick={playAllSequence}>
              <Icon name="play" size={14} />
              Play all 8
            </Button>
            <Button size="sm" variant="secondary" onClick={stopPreview}>
              Dismiss
            </Button>
          </div>
        </div>

        {/* Native OS/PWA Push toggle */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--gc-border)]">
          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={sendSystemPush}
              onChange={(e) => {
                setSendSystemPush(e.target.checked);
                setPushStatus('');
              }}
              className="w-4 h-4 accent-[var(--gc-brand)] rounded cursor-pointer"
            />
            <span className="text-[13px] font-medium text-[var(--gc-text)]">
              Also trigger native device / PWA push notification
            </span>
          </label>
          <span className="text-[11.5px] text-[var(--gc-text-3)]">
            {permState === 'granted'
              ? 'Device push ready'
              : permState === 'denied'
                ? 'Permission blocked in browser'
                : permState === 'unsupported'
                  ? 'Browser push unsupported'
                  : 'Will prompt for permission'}
          </span>
        </div>

        {pushStatus && (
          <p className="text-[12.5px] text-[var(--gc-ochre-ink)] bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/30 rounded-[10px] px-3 py-2">
            {pushStatus}
          </p>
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

        <div className="rounded-[18px] bg-[#142038] text-[#f1eee4] border border-white/15 p-3.5 sm:p-4 shadow-[0_14px_34px_-12px_rgba(0,0,0,0.55)]">
          <div className="flex items-start gap-3">
            <img
              src="/icon-192.png"
              alt="Gullycast app icon"
              width={44}
              height={44}
              className="w-11 h-11 rounded-[11px] object-cover shrink-0 ring-1 ring-white/20"
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[.12em] text-white/65">
                  Gullycast
                </span>
                <span className="text-[11px] text-white/50">now</span>
              </div>
              <p className="text-[14px] font-bold text-white leading-snug mt-0.5">
                {selected.title}
              </p>
              <p className="text-[12.5px] text-white/80 leading-snug mt-0.5">
                {selected.body}
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-white">
                  &#9654; Watch Live
                </span>
                <span className="inline-flex items-center rounded-full bg-white/5 px-3 py-1 text-[11px] font-medium text-white/70">
                  Dismiss
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* All 8 Notification Type Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {PRESETS.map((p) => {
          const isSelected = selected.type === p.type;
          return (
            <button
              key={p.type}
              type="button"
              onClick={() => void firePreset(p)}
              className={`gc-card text-left p-4 flex flex-col gap-2.5 transition-all cursor-pointer hover:bg-[var(--gc-raised)] active:scale-[0.985] ${
                isSelected ? 'ring-2 ring-[var(--gc-brand)]' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-9 h-9 shrink-0 rounded-[10px] grid place-items-center"
                    style={{ background: p.bg, color: p.ink, border: `1px solid ${p.border}` }}
                  >
                    <Icon name={p.icon} size={17} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-[var(--gc-text)] truncate">{p.label}</p>
                    <p className="text-[11px] font-medium" style={{ color: p.ink }}>{p.tag}</p>
                  </div>
                </div>
                <span className="shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[var(--gc-sunken)] text-[var(--gc-text)] border border-[var(--gc-border)]">
                  Test
                </span>
              </div>

              <p className="text-[12.5px] text-[var(--gc-text-2)] leading-[1.4]">
                {p.visualNote}
              </p>

              <div className="mt-auto pt-2 border-t border-[var(--gc-border)] text-[11.5px] text-[var(--gc-text-3)] truncate">
                <strong className="text-[var(--gc-text-2)] font-semibold">{p.title}</strong> — {p.body}
              </div>
            </button>
          );
        })}
      </div>

      {/* Quick Custom Copy Tester */}
      <div className="gc-card p-4 sm:p-5 flex flex-col gap-3">
        <div>
          <p className="text-[13.5px] font-bold text-[var(--gc-text)]">Test your own custom alert</p>
          <p className="text-[12px] text-[var(--gc-text-3)] mt-0.5">
            Edit the text below and tap preview to see how any custom message looks.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="Alert headline"
            className="h-10 rounded-[10px] px-3 bg-[var(--gc-sunken)] border border-[var(--gc-border)] text-[13px] text-[var(--gc-text)] focus:outline-none focus:border-[var(--gc-brand)]"
          />
          <input
            type="text"
            value={customBody}
            onChange={(e) => setCustomBody(e.target.value)}
            placeholder="Alert message body"
            className="h-10 rounded-[10px] px-3 bg-[var(--gc-sunken)] border border-[var(--gc-border)] text-[13px] text-[var(--gc-text)] focus:outline-none focus:border-[var(--gc-brand)]"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() => {
              const base = PRESETS.find((p) => p.type === 'custom')!;
              void firePreset(base, {
                title: customTitle.trim() || 'Gullycast Alert',
                body: customBody.trim() || 'Live match update',
              });
            }}
          >
            Preview Custom Alert
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              const base = PRESETS.find((p) => p.type === 'special_moment')!;
              void firePreset(base, {
                title: customTitle.trim() || 'Special Moment!',
                body: customBody.trim() || 'Tap to watch live.',
              });
            }}
          >
            Preview as Special Moment
          </Button>
        </div>
      </div>
    </div>
  );
}
