'use client';
/* In-app notification types from the catalog (notification-types.html):
   quick toast pill, status strip, and undo snackbar. Triggers emit plain
   window events, so any screen can fire them:

     quickNote('Match link copied')
     undoNote({ label: 'Last ball removed', onDone: () => undoBall() })

   The strip also watches the connection on its own — red while offline,
   green "Back online" for two seconds, then gone. */
import { useEffect, useRef, useState } from 'react';

/* ── triggers ── */
export function quickNote(text: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('gc-quick', { detail: { text } }));
}

export interface UndoOptions {
  label: string;
  action?: string;
  onDone: () => void;
  /* text briefly shown after the undo runs (the mockup's "Ball restored") */
  note?: string;
}

export function undoNote(o: UndoOptions) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('gc-undo', { detail: o }));
}

/* ── mounted once in the root layout, next to the island ── */
export default function Feedback() {
  return (
    <>
      <StatusStrip />
      <QuickToast />
      <UndoSnack />
    </>
  );
}

type StripPhase = 'hidden' | 'live' | 'ok' | 'exit';

function StatusStrip() {
  const [phase, setPhase] = useState<StripPhase>('hidden');

  useEffect(() => {
    const live = () => setPhase('live');
    const ok = () => setPhase('ok');
    /* don't flag a slow first load, only a real drop */
    if (!navigator.onLine) setPhase('live');
    window.addEventListener('offline', live);
    window.addEventListener('online', ok);
    return () => {
      window.removeEventListener('offline', live);
      window.removeEventListener('online', ok);
    };
  }, []);

  /* "Back online" lingers in green for 2s, then slides away once */
  useEffect(() => {
    if (phase !== 'ok') return;
    const t1 = window.setTimeout(() => setPhase('exit'), 2000);
    return () => window.clearTimeout(t1);
  }, [phase]);
  useEffect(() => {
    if (phase !== 'exit') return;
    const t2 = window.setTimeout(() => setPhase('hidden'), 340);
    return () => window.clearTimeout(t2);
  }, [phase]);

  if (phase === 'hidden') return null;
  return (
    <div
      className="gc-strip"
      data-on="1"
      data-exit={phase === 'exit' ? '1' : '0'}
      data-tone={phase === 'ok' || phase === 'exit' ? 'ok' : 'live'}
      role={phase === 'live' ? 'alert' : 'status'}
    >
      {phase === 'live'
        ? "You're offline. Scores will update when you're back."
        : 'Back online'}
    </div>
  );
}

function QuickToast() {
  const [text, setText] = useState<string | null>(null);
  const [on, setOn] = useState(false);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const handle = (e: Event) => {
      timers.current.forEach(window.clearTimeout);
      timers.current = [];
      setText((e as CustomEvent).detail.text);
      setOn(true);
      timers.current.push(window.setTimeout(() => setOn(false), 2600));
      timers.current.push(window.setTimeout(() => setText(null), 2900));
    };
    window.addEventListener('gc-quick', handle);
    return () => {
      window.removeEventListener('gc-quick', handle);
      timers.current.forEach(window.clearTimeout);
    };
  }, []);

  if (text === null) return null;
  return (
    <div className="gc-quick" data-on={on ? '1' : '0'} role="status">
      {text}
    </div>
  );
}

function UndoSnack() {
  const [entry, setEntry] = useState<
    (UndoOptions & { id: number }) | null
  >(null);
  const [showing, setShowing] = useState(false);
  const [doneText, setDoneText] = useState<string | null>(null);
  const timers = useRef<number[]>([]);
  const idRef = useRef(0);
  const entryRef = useRef(entry);
  entryRef.current = entry;

  useEffect(() => {
    const handle = (e: Event) => {
      const o = (e as CustomEvent).detail as UndoOptions;
      timers.current.forEach(window.clearTimeout);
      timers.current = [];
      setDoneText(null);
      setEntry({ ...o, id: ++idRef.current });
      /* flip hidden → visible across two paints so the transition plays */
      requestAnimationFrame(() => setShowing(true));
      timers.current.push(window.setTimeout(() => setShowing(false), 5000));
      timers.current.push(window.setTimeout(() => setEntry(null), 5320));
    };
    window.addEventListener('gc-undo', handle);
    return () => {
      window.removeEventListener('gc-undo', handle);
      timers.current.forEach(window.clearTimeout);
    };
  }, []);

  const run = () => {
    const n = entryRef.current;
    if (!n) return;
    timers.current.forEach(window.clearTimeout);
    timers.current = [];
    n.onDone();
    setDoneText(n.note || 'Done');
    setShowing(false);
    timers.current.push(window.setTimeout(() => setEntry(null), 560));
  };

  if (!entry) return null;
  return (
    <div className="gc-snack" data-on={showing ? '1' : '0'} role="status">
      {doneText !== null ? (
        <span>{doneText}</span>
      ) : (
        <>
          <span>{entry.label}</span>
          <button type="button" onClick={run}>
            {entry.action || 'Undo'}
          </button>
        </>
      )}
    </div>
  );
}
