'use client';

import { useState } from 'react';
import AppShell from '@/components/AppShell';
import { Icon, type IconName } from '@/components/Icon';
import { Button, Chip, EmptyState, SectionHead, Stitch } from '@/components/Ui';

type Kind = 'six' | 'four' | 'wicket' | 'moment' | 'start' | 'end' | 'remind';

const KIND_META: Record<Kind, { icon: IconName; label: string; fg: string; bg: string; border: string }> = {
  six:    { icon: 'ball',     label: 'Six',            fg: 'var(--gc-plum-ink)',   bg: 'var(--gc-plum-tint)',   border: 'var(--gc-plum)' },
  four:   { icon: 'boundary', label: 'Four',           fg: 'var(--gc-green-ink)',  bg: 'var(--gc-green-tint)',  border: 'var(--gc-green)' },
  wicket: { icon: 'bat',      label: 'Wicket',         fg: 'var(--gc-maroon-ink)', bg: 'var(--gc-maroon-tint)', border: 'var(--gc-maroon)' },
  moment: { icon: 'sparkle',  label: 'Special moment', fg: 'var(--gc-brand)',      bg: 'var(--gc-brand-tint)',  border: 'var(--gc-brand)' },
  start:  { icon: 'radio',    label: 'Match started',  fg: 'var(--gc-green-ink)',  bg: 'var(--gc-green-tint)',  border: 'var(--gc-green)' },
  end:    { icon: 'trophy',   label: 'Match ended',    fg: 'var(--gc-ochre-ink)',  bg: 'var(--gc-ochre-tint)',  border: 'var(--gc-ochre)' },
  remind: { icon: 'clock',    label: 'Reminder',       fg: 'var(--gc-slate-ink)',  bg: 'var(--gc-slate-tint)',  border: 'var(--gc-slate)' },
};

interface Alert {
  id: string;
  kind: Kind;
  title: string;
  body: string;
  when: string;
  matchId?: string;
  unread?: boolean;
}

const TODAY: Alert[] = [
  { id: 'a1', kind: 'six', title: 'Six!', body: 'R. Tambe clears deep square leg. Indiaaa 142/4 after 16.4 overs.', when: '2 minutes ago', unread: true, matchId: 'm1' },
  { id: 'a2', kind: 'wicket', title: 'Wicket!', body: 'S. Patil is bowled by A. Shaikh. The chase needs 26 from 20 balls.', when: '6 minutes ago', unread: true, matchId: 'm1' },
  { id: 'a3', kind: 'moment', title: 'Special moment', body: 'Hat-trick of sixes for R. Tambe. Three in a row.', when: '11 minutes ago', unread: true, matchId: 'm1' },
  { id: 'a4', kind: 'four', title: 'Four!', body: 'S. Kadam finds the gap at third man.', when: '14 minutes ago', matchId: 'm1' },
  { id: 'a5', kind: 'start', title: 'Match started', body: 'Chawl Boys vs Temple Road is live at Chawl Ground, Dadar.', when: '1 hour ago', matchId: 'm2' },
  { id: 'a6', kind: 'remind', title: 'Starting soon', body: 'Gully Kings vs Walipton starts in 25 minutes at Corner Ground.', when: '1 hour ago', matchId: 'm4' },
];

const EARLIER: Alert[] = [
  { id: 'a7', kind: 'end', title: 'Match ended', body: 'Boundary Lane beat Third Man by 14 runs. The full scorecard is available.', when: 'Yesterday', matchId: 'm7' },
  { id: 'a8', kind: 'start', title: 'Match started', body: 'Tapri Warriors vs Nullah Side began at Tapri Ground.', when: 'Yesterday', matchId: 'm8' },
  { id: 'a9', kind: 'moment', title: 'Special moment', body: 'Five-wicket haul for P. Rathod at Marine Drive.', when: 'Two days ago', matchId: 'm9' },
];

function AlertRow({ a }: { a: Alert }) {
  const m = KIND_META[a.kind];
  return (
    <a
      href={a.matchId ? `/match/${a.matchId}/watch` : '#'}
      className="flex gap-3 px-4 py-3.5 hover:bg-[var(--gc-raised)] transition-colors"
    >
      <span
        className="w-9 h-9 shrink-0 rounded-[10px] grid place-items-center"
        style={{ background: m.bg, color: m.fg, border: `1px solid ${m.border}` }}
      >
        <Icon name={m.icon} size={18} label={m.label} />
      </span>

      <div className="flex-1 min-w-0">
        <p className="text-[14px] font-semibold text-[var(--gc-text)] flex items-center gap-2">
          {a.title}
          {a.unread && <i className="w-2 h-2 rounded-full shrink-0" style={{ background: 'var(--gc-brand)' }} aria-label="Unread" />}
        </p>
        <p className="text-[13px] text-[var(--gc-text-2)] leading-[1.45] mt-0.5">{a.body}</p>
        <p className="text-[11.5px] text-[var(--gc-text-3)] mt-1">{a.when}</p>
      </div>

      <Icon name="chevR" size={17} className="shrink-0 mt-1 text-[var(--gc-text-3)]" />
    </a>
  );
}

/* The in-app toast: slides from the top, 4.5 seconds, tappable. */
function ToastPreview({ kind, title, body }: { kind: Kind; title: string; body: string }) {
  const m = KIND_META[kind];
  return (
    <div className="flex items-start gap-3 p-3 rounded-[12px] border border-[var(--gc-border-strong)] bg-[var(--gc-raised)]" style={{ boxShadow: '0 8px 24px rgba(0,0,0,.38)' }}>
      <span
        className="w-8 h-8 shrink-0 rounded-[8px] grid place-items-center"
        style={{ background: m.bg, color: m.fg, border: `1px solid ${m.border}` }}
      >
        <Icon name={m.icon} size={17} />
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-[14px] font-bold text-[var(--gc-text)]">{title}</p>
        <p className="text-[13px] text-[var(--gc-text-2)] leading-[1.4]">{body}</p>
      </div>
      <button aria-label="Dismiss" className="shrink-0 w-7 h-7 grid place-items-center rounded-[8px] text-[var(--gc-text-3)] hover:text-[var(--gc-text)] hover:bg-[var(--gc-sunken)]">
        <Icon name="x" size={15} />
      </button>
    </div>
  );
}

function PushFrame({ platform, tone, children }: { platform: string; tone: string; children: React.ReactNode }) {
  return (
    <div className="gc-card overflow-hidden">
      <div className="flex items-center gap-2 px-3 py-2.5 border-b border-[var(--gc-border)] text-[11px] text-[var(--gc-text-3)]">
        <span className="w-4 h-4 rounded-[4px] grid place-items-center text-[10px] font-bold text-[#fff8f2]" style={{ background: 'var(--gc-brand-press)' }}>G</span>
        <span>Gullycast &middot; now</span>
        <span className="ml-auto">{platform}</span>
      </div>
      <div className="p-3 pb-4" style={{ background: tone }}>{children}</div>
    </div>
  );
}

export default function AlertsPage() {
  const [tab, setTab] = useState<'all' | 'match' | 'moment'>('all');
  const [read, setRead] = useState<Set<string>>(new Set(TODAY.filter((a) => a.unread).map((a) => a.id)));

  const match = (a: Alert) => tab === 'all' || (tab === 'match' ? ['start', 'end', 'remind'].includes(a.kind) : !['start', 'end', 'remind'].includes(a.kind));
  const today = TODAY.filter(match).map((a) => ({ ...a, unread: read.has(a.id) }));
  const earlier = EARLIER.filter(match);

  return (
    <AppShell liveCount={2} unreadCount={read.size}>
      <main className="mx-auto w-full max-w-[760px] px-4 sm:px-5 py-7 pb-24 lg:pb-8 flex flex-col gap-6">

        <header className="flex items-start justify-between gap-4">
          <div>
            <h1 className="gc-h1">Alerts</h1>
            <p className="text-[14px] text-[var(--gc-text-2)] mt-1">
              Every six, wicket and result you asked for.
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            <Button size="sm" variant="secondary" onClick={() => setRead(new Set())}>Mark all read</Button>
          </div>
        </header>

        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          <Chip on={tab === 'all'} count={TODAY.length + EARLIER.length} onClick={() => setTab('all')}>All</Chip>
          <Chip on={tab === 'match'} icon="radio" count={5} onClick={() => setTab('match')}>Matches</Chip>
          <Chip on={tab === 'moment'} icon="ball" count={4} onClick={() => setTab('moment')}>Moments</Chip>
        </div>

        {today.length === 0 && earlier.length === 0 ? (
          <div className="gc-card">
            <EmptyState art="bell" title="No alerts yet" text="Turn on match alerts and we will tell you when something happens near you." />
          </div>
        ) : (
          <div className="gc-card overflow-hidden divide-y divide-[var(--gc-border)]">
            {today.length > 0 && (
              <>
                <p className="gc-label px-4 pt-4 pb-2 text-[var(--gc-text-3)]">
                  Today &middot; {read.size} unread
                </p>
                {today.map((a) => <AlertRow key={a.id} a={a} />)}
              </>
            )}
            {earlier.length > 0 && (
              <>
                <p className="gc-label px-4 pt-4 pb-2 text-[var(--gc-text-3)]">Earlier</p>
                {earlier.map((a) => <AlertRow key={a.id} a={a} />)}
              </>
            )}
          </div>
        )}

        {/* how alerts actually look on each platform */}
        <section>
          <SectionHead title="On your device" />
          <div className="flex flex-col gap-3">
            <ToastPreview kind="six" title="Six!" body="R. Tambe over deep square leg. Indiaaa 142/4." />
            <ToastPreview kind="wicket" title="Wicket!" body="S. Patil is bowled by A. Shaikh." />

            <div className="grid gap-3 sm:grid-cols-3">
              <PushFrame platform="Android" tone="var(--gc-surface)">
                <p className="text-[13.5px] font-bold text-[var(--gc-text)]">Six!</p>
                <p className="text-[12.5px] text-[var(--gc-text-2)] leading-[1.4] mt-0.5">R. Tambe smashes it over deep square leg.</p>
                <p className="text-[11px] text-[var(--gc-text-3)] mt-2">Vibrates once</p>
              </PushFrame>
              <PushFrame platform="iPhone" tone="var(--gc-surface)">
                <p className="text-[13.5px] font-bold text-[var(--gc-text)]">Wicket!</p>
                <p className="text-[12.5px] text-[var(--gc-text-2)] leading-[1.4] mt-0.5">S. Patil is bowled by A. Shaikh.</p>
                <p className="text-[11px] text-[var(--gc-text-3)] mt-2">Vibrates three times</p>
              </PushFrame>
              <PushFrame platform="Web" tone="var(--gc-surface)">
                <p className="text-[13.5px] font-bold text-[var(--gc-text)]">Match started</p>
                <p className="text-[12.5px] text-[var(--gc-text-2)] leading-[1.4] mt-0.5">Chawl Boys vs Temple Road is live.</p>
                <p className="text-[11px] text-[var(--gc-text-3)] mt-2">Click to open</p>
              </PushFrame>
            </div>
          </div>
        </section>

        <Stitch />
        <div className="flex items-center justify-between">
          <Button size="sm" variant="destructive" icon="trash">Clear all alerts</Button>
          <span className="text-[12px] text-[var(--gc-text-3)]">Alerts are kept for 30 days</span>
        </div>
      </main>
    </AppShell>
  );
}
