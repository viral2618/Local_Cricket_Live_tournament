'use client';

import { useState } from 'react';
import AppShell from '@/components/AppShell';
import { Photo, TeamAvatar } from '@/components/Photo';
import { Icon, type IconName } from '@/components/Icon';
import { Button, Segmented, Select, SectionHead, Toggle } from '@/components/Ui';
import { useAuthStore } from '@/store/authStore';

const VOICES = [
  'Indian English, male',
  'Indian English, female',
  'Hindi, male',
  'Hindi, female',
  'US English',
  'British English',
];
const QUALITIES = ['Auto', '1080p', '720p', '480p', '360p'];

function Row({ icon, title, sub, end, danger, onClick }: {
  icon: IconName; title: string; sub?: string; end?: React.ReactNode; danger?: boolean; onClick?: () => void;
}) {
  return (
    <a href="#" onClick={onClick} className="flex items-center gap-3 min-h-[52px] px-4 hover:bg-[var(--gc-raised)] transition-colors cursor-pointer">
      <span
        className="w-[30px] h-[30px] rounded-[8px] grid place-items-center shrink-0"
        style={danger
          ? { background: 'var(--gc-maroon-tint)', color: 'var(--gc-maroon-ink)' }
          : { background: 'var(--gc-sunken)', color: 'var(--gc-text-2)' }}
      >
        <Icon name={icon} size={17} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[14.5px] font-semibold" style={danger ? { color: 'var(--gc-maroon-ink)' } : undefined}>{title}</span>
        {sub && <span className="block text-[12.5px] text-[var(--gc-text-3)]">{sub}</span>}
      </span>
      {end ?? <Icon name="chevR" size={17} className="text-[var(--gc-text-3)]" />}
    </a>
  );
}

const PREFS: { key: string; title: string; sub: string; on: boolean }[] = [
  { key: 'six',    title: 'Six notifications',        sub: 'Push and toast for every six',            on: true },
  { key: 'wicket', title: 'Wicket notifications',     sub: 'Push and toast for every wicket',         on: true },
  { key: 'start',  title: 'Match start notifications', sub: 'When a followed match goes live',       on: true },
  { key: 'end',    title: 'Match result notifications', sub: 'Final score and result',                 on: true },
  { key: 'moment', title: 'Special moment alerts',    sub: 'Hat-tricks, milestones, five-wicket hauls', on: true },
  { key: 'remind', title: 'Starting soon reminders',  sub: 'Fifteen minutes before a match',          on: false },
];

export default function ProfilePage() {
  const { user, isAdmin } = useAuthStore();
  const [theme, setTheme] = useState<'dark' | 'daylight'>('dark');
  const [prefs, setPrefs] = useState<Record<string, boolean>>(
    Object.fromEntries(PREFS.map((p) => [p.key, p.on])),
  );
  const [cover, setCover] = useState<'crowd' | 'dusk' | 'ground'>('crowd');
  const [logoutOpen, setLogoutOpen] = useState(false);

  return (
    <AppShell liveCount={2} unreadCount={0}>
      <main className="mx-auto w-full max-w-[760px] px-4 sm:px-5 py-7 pb-24 lg:pb-8 flex flex-col gap-5">

        {/* cover photo behind the avatar */}
        <section className="gc-card overflow-hidden">
          <div className="relative">
            
            <span className="absolute right-3 top-3 flex gap-2">
              {(['crowd', 'dusk', 'ground'] as const).map((c) => (
                <button
                  key={c}
                  onClick={() => setCover(c)}
                  aria-label={`Use the ${c} cover photo`}
                  aria-pressed={cover === c}
                  className="w-7 h-7 rounded-[8px] border overflow-hidden"
                  style={{ borderColor: cover === c ? 'var(--gc-brand)' : 'rgba(243,236,224,.35)' }}
                >
                  <span className="block w-full h-full" style={{ background: c === 'crowd' ? '#3a332d' : c === 'dusk' ? '#5e3670' : '#4f8a5b' }} />
                </button>
              ))}
              <button aria-label="Upload a cover photo" className="w-7 h-7 rounded-[8px] grid place-items-center bg-[rgba(21,18,16,.7)] border border-[rgba(243,236,224,.3)] text-[#f3ece0]">
                <Icon name="camera" size={14} />
              </button>
            </span>
          </div>

          <div className="px-5 pt-14 pb-5 relative">
            <span className="absolute left-5 -top-10">
              <TeamAvatar team={user?.email || 'Ravi Patil'} size="lg" ring className="!w-[76px] !h-[76px] !text-[28px]" />
            </span>
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="min-w-0">
                <h1 className="gc-h2">Ravi Patil</h1>
                <p className="text-[13.5px] text-[var(--gc-text-2)]">{user?.email}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="gc-badge gc-badge--ghost">{isAdmin() ? 'Organiser' : 'Fan'}</span>
                <Button size="sm" variant="secondary" icon="pencil">Edit profile</Button>
              </div>
            </div>
          </div>
        </section>

        <div className="grid gap-5 lg:grid-cols-2">

          <section className="gc-card overflow-hidden divide-y divide-[var(--gc-border)]">
            <p className="gc-label px-4 pt-4 pb-2 text-[var(--gc-text-3)]">Account</p>
            <Row icon="shield" title="Organiser Mode" sub="Create matches, run the score console" />
            <Row icon="users" title="Teams you follow" sub="Colony XI, Gully Kings, Chawl Boys"
              end={<span className="flex items-center gap-2 text-[13px] text-[var(--gc-text-3)]">3<Icon name="chevR" size={17} /></span>} />
            <Row icon="help" title="Help and support" sub="Guides, reporting, contact us" />
            <Row icon="info" title="How Gullycast works" sub="Ten features in one minute" />
          </section>

          <section className="gc-card overflow-hidden">
            <p className="gc-label px-4 pt-4 pb-2 text-[var(--gc-text-3)]">Playback and look</p>

            <div className="px-4 py-3 border-t border-[var(--gc-border)]">
              <p className="gc-label text-[var(--gc-text-3)] mb-2">Default commentary voice</p>
              <Select defaultValue={VOICES[0]} aria-label="Default commentary voice">
                {VOICES.map((v) => <option key={v}>{v}</option>)}
              </Select>
            </div>

            <div className="px-4 py-3 border-t border-[var(--gc-border)]">
              <p className="gc-label text-[var(--gc-text-3)] mb-2">Default video quality</p>
              <Select defaultValue="Auto" aria-label="Default video quality">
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
          <Row icon="install" title="Install app" sub="Add Gullycast to your home screen" />
          <Row icon="alert" title="Report a problem" sub="Stream, score or chat" />
          <Row icon="logout" title="Log out" danger onClick={() => setLogoutOpen(true)} end={null} />
        </section>

        <div className="flex items-center justify-between text-[12px] text-[var(--gc-text-3)] pb-2">
          <span>Gullycast 1.0.0</span>
          <span>Made for the ground</span>
        </div>
      </main>

      {/* log out confirmation */}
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
                Your followed teams and notification settings stay saved. You will need to sign in
                again to watch or chat.
              </p>
            </div>
            <div className="px-5 pb-5 flex gap-3">
              <Button variant="secondary" block onClick={() => setLogoutOpen(false)}>Stay signed in</Button>
              <Button variant="destructive" block onClick={() => setLogoutOpen(false)}>Log out</Button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
