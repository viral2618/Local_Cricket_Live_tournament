'use client';

import { useEffect, useRef, useState } from 'react';
import { acquireMatchSocket, releaseMatchSocket } from '@/hooks/useLiveScore';

type PredictPick = 'dot' | '1-2' | '4-6' | 'out';

interface PredictOption {
  key: PredictPick;
  label: string;
  sub: string;
  activeCls: string;
}

const OPTIONS: PredictOption[] = [
  { key: 'dot', label: 'Dot', sub: '0 run', activeCls: 'bg-[var(--gc-slate-tint)] border-[var(--gc-slate)] text-[var(--gc-slate-ink)]' },
  { key: '1-2', label: '1–2', sub: 'Single', activeCls: 'bg-[var(--gc-green-tint)] border-[var(--gc-green)] text-[var(--gc-green-ink)]' },
  { key: '4-6', label: '4 / 6', sub: 'Boundary', activeCls: 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]' },
  { key: 'out', label: 'Out', sub: 'Wicket', activeCls: 'bg-[var(--gc-live-tint)] border-[var(--gc-live)] text-[var(--gc-live-ink)]' },
];

const VIEWER_ID_KEY = 'gc_viewer_id';

function readViewerId(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(VIEWER_ID_KEY) || '';
  } catch {
    return '';
  }
}

function emptyCounts(): Record<PredictPick, number> {
  return { dot: 0, '1-2': 0, '4-6': 0, out: 0 };
}

interface Props {
  matchId: string;
  disabled?: boolean;
}

export default function NextBallPredict({ matchId, disabled = false }: Props) {
  const [counts, setCounts] = useState<Record<PredictPick, number>>(emptyCounts);
  const [total, setTotal] = useState(0);
  const [myPick, setMyPick] = useState<PredictPick | null>(null);
  const [streak, setStreak] = useState(0);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'win' | 'miss' | 'push' } | null>(null);
  const socketRef = useRef<ReturnType<typeof acquireMatchSocket> | null>(null);

  useEffect(() => {
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!matchId || !uuidRe.test(matchId)) return;

    const socket = acquireMatchSocket(matchId);
    socketRef.current = socket;
    let flashTimer: ReturnType<typeof setTimeout> | null = null;

    const requestState = () => {
      socket.emit('predict:get', { matchId, viewerId: readViewerId() });
    };

    const onState = (p: any) => {
      if (p?.matchId && p.matchId !== matchId) return;
      if (p?.counts) setCounts({ ...emptyCounts(), ...p.counts });
      if (typeof p?.total === 'number') setTotal(p.total);
      setMyPick(p?.myPick || null);
      if (typeof p?.streak === 'number') setStreak(p.streak);
    };

    const onStats = (p: any) => {
      if (p?.matchId && p.matchId !== matchId) return;
      if (p?.counts) setCounts({ ...emptyCounts(), ...p.counts });
      if (typeof p?.total === 'number') setTotal(p.total);
    };

    const onResolved = (p: any) => {
      if (p?.matchId && p.matchId !== matchId) return;
      setCounts(emptyCounts());
      setTotal(0);
      setMyPick(null);
    };

    const onMy = (p: any) => {
      if (p?.matchId && p.matchId !== matchId) return;
      if (typeof p?.streak === 'number') setStreak(p.streak);
      if (flashTimer) clearTimeout(flashTimer);
      if (p?.isPush) {
        setFeedback({ text: `No-ball (${p.ball}) — streak safe`, tone: 'push' });
      } else if (p?.won) {
        setFeedback({
          text: p.streak >= 2 ? `Right call! ${p.streak}x streak live` : `Right call! (${p.ball})`,
          tone: 'win',
        });
      } else {
        setFeedback({ text: `Ball was ${p.ball || 'played'} — next ball!`, tone: 'miss' });
      }
      flashTimer = setTimeout(() => setFeedback(null), 3200);
    };

    socket.on('connect', requestState);
    socket.on('predict:state', onState);
    socket.on('predict:stats', onStats);
    socket.on('predict:resolved', onResolved);
    socket.on('predict:my', onMy);
    if (socket.connected) requestState();

    return () => {
      if (flashTimer) clearTimeout(flashTimer);
      socket.off('connect', requestState);
      socket.off('predict:state', onState);
      socket.off('predict:stats', onStats);
      socket.off('predict:resolved', onResolved);
      socket.off('predict:my', onMy);
      socketRef.current = null;
      releaseMatchSocket(matchId);
    };
  }, [matchId]);

  if (disabled) return null;

  function pick(option: PredictPick) {
    const socket = socketRef.current;
    if (!socket) return;
    setMyPick(option);
    socket.emit('predict:pick', { matchId, pick: option, viewerId: readViewerId() }, (res: any) => {
      if (res?.counts) setCounts({ ...emptyCounts(), ...res.counts });
      if (typeof res?.total === 'number') setTotal(res.total);
      if (typeof res?.streak === 'number') setStreak(res.streak);
    });
  }

  return (
    <div className="px-3 py-2.5 border-b border-[var(--gc-border)] bg-[var(--gc-sunken)]/55 flex flex-col gap-2 shrink-0">
      <div className="flex items-center justify-between gap-2 min-w-0">
        <span className="text-[12px] font-semibold text-[var(--gc-text)] truncate">
          Agli ball kya hogi?
        </span>
        <div className="flex items-center gap-2 text-[11px] text-[var(--gc-text-3)] shrink-0 tabular-nums">
          {streak > 0 && (
            <span
              className={`font-semibold ${
                streak >= 3 ? 'text-[var(--gc-ochre-ink)]' : 'text-[var(--gc-green-ink)]'
              }`}
            >
              {streak >= 2 ? `Streak ${streak}x` : '1 hit'}
            </span>
          )}
          {total > 0 && <span>· {total} picks</span>}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {OPTIONS.map((opt) => {
          const active = myPick === opt.key;
          const pct = total > 0 ? Math.round(((counts[opt.key] || 0) / total) * 100) : null;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => pick(opt.key)}
              aria-pressed={active}
              className={`min-h-[44px] px-1.5 py-1 rounded-[10px] border text-center transition-colors cursor-pointer flex flex-col items-center justify-center leading-tight ${
                active
                  ? opt.activeCls
                  : 'bg-[var(--gc-surface)] border-[var(--gc-border)] text-[var(--gc-text)] hover:border-[var(--gc-border-strong)] hover:bg-[var(--gc-raised)]'
              }`}
            >
              <span className="text-[12px] font-bold whitespace-nowrap">{opt.label}</span>
              <span className="text-[10px] opacity-75 tabular-nums whitespace-nowrap">
                {pct !== null ? `${pct}%` : opt.sub}
              </span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <p
          className={`text-[11px] font-medium px-0.5 leading-snug ${
            feedback.tone === 'win'
              ? 'text-[var(--gc-green-ink)]'
              : feedback.tone === 'push'
                ? 'text-[var(--gc-ochre-ink)]'
                : 'text-[var(--gc-text-3)]'
          }`}
        >
          {feedback.text}
        </p>
      )}
    </div>
  );
}
