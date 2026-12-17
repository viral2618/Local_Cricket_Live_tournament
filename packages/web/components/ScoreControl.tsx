'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useLiveScore, useScoreSocket, type MatchScore } from '@/hooks/useLiveScore';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import SquadEditor from '@/components/SquadEditor';
import {
  reduceScoringEvents,
  undoLastScoringEvent,
  checkCreaseReadiness,
  isBoxCricketType,
  isNoBallBall,
  ballChipText,
  formatOversFromBalls,
  getLegalBalls,
  deriveMaxWickets,
  computeBallsRemaining,
  NO_BALL_VARIANTS,
  QUICK_WIDE_CODES,
  QUICK_NOBALL_CODES,
  FREE_HIT_CODES,
  type ScoringEvent,
  type BattingSide,
  type CreaseSlot,
} from '@/lib/scoring';

interface Props {
  matchId: string;
  matchTitle: string;
  teamHome?: string;
  teamAway?: string;
}

interface QueuedEmission {
  clientEventId: string;
  score: MatchScore;
  isUndo?: boolean;
}

export function parseYtVideoId(input: string): string {
  const s = (input || '').trim();
  if (!s) return '';
  const patterns = [
    /[?&]v=([A-Za-z0-9_-]{11})/,
    /youtube\.com\/live\/([A-Za-z0-9_-]{11})/,
    /youtu\.be\/([A-Za-z0-9_-]{11})/,
    /youtube\.com\/shorts\/([A-Za-z0-9_-]{11})/,
    /youtube\.com\/embed\/([A-Za-z0-9_-]{11})/,
  ];
  for (const p of patterns) {
    const m = s.match(p);
    if (m) return m[1];
  }
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  return '';
}

export function fmtClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return (h > 0 ? `${h}:` : '') + `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function makeEventId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function triggerHaptic(pattern: number | number[]) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch { /* ignore */ }
}

const BALL_TONE: Record<string, string> = {
  '0': 'bg-[var(--gc-sunken)] text-[var(--gc-text-3)] border border-[var(--gc-border)]',
  '1': 'bg-[var(--gc-raised)] text-[var(--gc-text)] border border-[var(--gc-border)]',
  '2': 'bg-[var(--gc-raised)] text-[var(--gc-text)] border border-[var(--gc-border)]',
  '3': 'bg-[var(--gc-raised)] text-[var(--gc-text)] border border-[var(--gc-border)]',
  '4': 'bg-[var(--gc-slate)] text-white',
  '6': 'bg-[var(--gc-green)] text-white',
  W: 'bg-[var(--gc-live)] text-white',
  RO: 'bg-[var(--gc-live)] text-white',
  WD: 'bg-[var(--gc-ochre)] text-[var(--gc-bg)]',
  NB: 'bg-[var(--gc-rust)] text-white',
};

function chipTone(ball: string): string {
  if (ball.startsWith('FH-')) return 'bg-[var(--gc-plum)] text-white';
  if (ball.startsWith('RO')) return BALL_TONE.RO;
  if (ball.startsWith('WD')) return BALL_TONE.WD;
  if (isNoBallBall(ball)) return BALL_TONE.NB;
  return BALL_TONE[ball] || 'bg-[var(--gc-raised)] text-[var(--gc-text)] border border-[var(--gc-border)]';
}

export default function ScoreControl({ matchId, matchTitle, teamHome, teamAway }: Props) {
  const remoteScore = useLiveScore(matchId, { syncToVideo: false });
  const socketRef = useScoreSocket(matchId);
  const { token, user } = useAuthStore();

  const tHome = teamHome || matchTitle.split(/\s+vs\.?\s+/i)[0]?.trim() || 'Home';
  const tAway = teamAway || matchTitle.split(/\s+vs\.?\s+/i)[1]?.trim() || 'Away';

  // Local optimistic event-sourced state (converges with server)
  const [events, setEvents] = useState<ScoringEvent[]>([]);
  const [localScore, setLocalScore] = useState<MatchScore | null>(null);
  const score = localScore ?? remoteScore;

  // Squads (always keyed by true Home vs Away — NEVER swapped on toss!)
  const [homeSquad, setHomeSquad] = useState<string[]>([]);
  const [awaySquad, setAwaySquad] = useState<string[]>([]);
  const [squadsLoaded, setSquadsLoaded] = useState(false);
  const [squadSaving, setSquadSaving] = useState(false);
  const [showSquadDrawer, setShowSquadDrawer] = useState(false);
  const [showRulesDrawer, setShowRulesDrawer] = useState(false);

  // Setup wizard (toss + squads + openers)
  const [setupStep, setSetupStep] = useState<'toss' | 'playing11' | 'openers' | 'playing'>('toss');
  const [tossWinnerSide, setTossWinnerSide] = useState<BattingSide | ''>('');
  const [batFirstSide, setBatFirstSide] = useState<BattingSide | ''>('');
  const [initOvers, setInitOvers] = useState(8);
  const [initFormat, setInitFormat] = useState('Box Cricket');
  const [initMaxWickets, setInitMaxWickets] = useState(10);
  const [initLastManBats, setInitLastManBats] = useState(false);

  // Opener pickers
  const [opener1, setOpener1] = useState('');
  const [opener2, setOpener2] = useState('');
  const [openingBowler, setOpeningBowler] = useState('');

  // Inline prompts
  const [newBatterName, setNewBatterName] = useState('');
  const [newBowlerName, setNewBowlerName] = useState('');
  const [runOutOpen, setRunOutOpen] = useState(false);
  const [runOutSlot, setRunOutSlot] = useState<CreaseSlot>('striker');
  const [runOutRuns, setRunOutRuns] = useState(0);
  const [retireOpen, setRetireOpen] = useState(false);
  const [retireSlot, setRetireSlot] = useState<CreaseSlot>('striker');
  const [retireOut, setRetireOut] = useState(false);

  // Toast / over summary / status feedback
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'warn' | 'err' } | null>(null);
  const [summaryReady, setSummaryReady] = useState(false);
  const [endMatchPrompt, setEndMatchPrompt] = useState(false);
  const [endMatchTitle, setEndMatchTitle] = useState('');

  // Connection, offline queue & single-scorer lock
  const [connStatus, setConnStatus] = useState<'connected' | 'reconnecting' | 'offline'>('connected');
  const [queuedCount, setQueuedCount] = useState(0);
  const [activeLockHolder, setActiveLockHolder] = useState<{ email: string; name?: string } | null>(null);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  // YouTube & stream epoch
  const [ytVideoId, setYtVideoId] = useState('');
  const [streamLinkedUrl, setStreamLinkedUrl] = useState('');
  const streamStartRef = useRef<number | null>(null);
  const [streamStartSet, setStreamStartSet] = useState(false);
  const [streamError, setStreamError] = useState('');
  const [syncDelaySec, setSyncDelaySec] = useState(20);
  const [, setClockTick] = useState(0);

  const showToast = useCallback((text: string, tone: 'ok' | 'warn' | 'err' = 'ok') => {
    setToast({ text, tone });
    window.setTimeout(() => setToast((cur) => (cur?.text === text ? null : cur)), 3200);
  }, []);

  // Offline queue storage helpers
  const queueKey = `gc_offline_queue_${matchId}`;
  const readQueue = useCallback((): QueuedEmission[] => {
    try {
      const raw = localStorage.getItem(queueKey);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }, [queueKey]);

  const writeQueue = useCallback((items: QueuedEmission[]) => {
    try {
      localStorage.setItem(queueKey, JSON.stringify(items));
    } catch { /* ignore */ }
    setQueuedCount(items.length);
  }, [queueKey]);

  const flushQueue = useCallback(() => {
    const sock = socketRef.current;
    if (!sock || !sock.connected) return;
    const pending = readQueue();
    if (!pending.length) return;
    for (const item of pending) {
      sock.emit('score:update', {
        matchId,
        score: { ...item.score, clientEventId: item.clientEventId },
        isUndo: item.isUndo,
      });
    }
    writeQueue([]);
    showToast(`Synced ${pending.length} queued update${pending.length > 1 ? 's' : ''}`, 'ok');
  }, [matchId, readQueue, writeQueue, socketRef, showToast]);

  // Wake Lock API to keep scorer screen awake during match
  useEffect(() => {
    let sentinel: any = null;
    const requestWakeLock = async () => {
      try {
        if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
          sentinel = await (navigator as any).wakeLock.request('screen');
          setWakeLockActive(true);
          sentinel.addEventListener?.('release', () => setWakeLockActive(false));
        }
      } catch {
        setWakeLockActive(false);
      }
    };
    requestWakeLock();
    const onVis = () => {
      if (document.visibilityState === 'visible') requestWakeLock();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      sentinel?.release?.().catch?.(() => {});
    };
  }, []);

  // Load match squads & active stream URL (auto-pulls YouTube Video ID!)
  useEffect(() => {
    let alive = true;
    const API = process.env.NEXT_PUBLIC_API_URL || '';
    Promise.all([
      fetch(`${API}/api/matches/${matchId}`, { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).catch(() => null),
      fetch(`${API}/api/streams/${matchId}`, { cache: 'no-store' }).then((r) => r.ok ? r.json() : []).catch(() => []),
    ]).then(([m, streams]) => {
      if (!alive) return;
      if (m) {
        const hs = Array.isArray(m.home_squad) ? m.home_squad.filter(Boolean) : [];
        const as = Array.isArray(m.away_squad) ? m.away_squad.filter(Boolean) : [];
        setHomeSquad(hs);
        setAwaySquad(as);
        const largestSquad = Math.max(hs.length, as.length);
        if (largestSquad >= 2) setInitMaxWickets(deriveMaxWickets(largestSquad, 10));
        setSquadsLoaded(true);
      }
      if (Array.isArray(streams) && streams.length > 0) {
        const active = streams.find((s: any) => s.is_active && s.hls_url) || streams.find((s: any) => s.hls_url);
        if (active?.hls_url) {
          setStreamLinkedUrl(active.hls_url);
          const extracted = parseYtVideoId(active.hls_url);
          if (extracted) setYtVideoId((prev) => prev || extracted);
        }
      }
    });
    return () => { alive = false; };
  }, [matchId]);

  // Sync localScore & event log from incoming server score
  useEffect(() => {
    if (!remoteScore) return;
    setLocalScore((prev) => {
      if (prev && typeof remoteScore.seq === 'number' && typeof prev.seq === 'number' && remoteScore.seq < prev.seq) {
        return prev;
      }
      return remoteScore;
    });
    if (Array.isArray(remoteScore.ballEvents) && remoteScore.ballEvents.length > 0) {
      setEvents(remoteScore.ballEvents);
    }
    if (remoteScore.battingTeam && remoteScore.batter1Name && remoteScore.bowlerName) {
      setSetupStep('playing');
    } else if (remoteScore.battingTeam && !remoteScore.batter1Name) {
      setSetupStep('openers');
    }
  }, [remoteScore]);

  // Socket lifecycle: connection status, offline queue flush, single-scorer lock, stream epoch
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;

    setConnStatus(socket.connected ? 'connected' : (typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting'));
    setQueuedCount(readQueue().length);

    const onConnect = () => {
      setConnStatus('connected');
      socket.emit('join:match', matchId);
      socket.emit('stream:epoch:get', { matchId });
      socket.emit('scorer:claim', { matchId });
      flushQueue();
    };
    const onDisconnect = () => {
      setConnStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting');
    };
    const onOnline = () => {
      if (socket.connected) {
        setConnStatus('connected');
        flushQueue();
      } else {
        setConnStatus('reconnecting');
      }
    };
    const onOffline = () => setConnStatus('offline');

    const onLockStatus = (payload: { matchId?: string; lockedBy?: { email: string; name?: string } | null; isOwner?: boolean }) => {
      if (payload?.matchId && payload.matchId !== matchId) return;
      if (payload?.lockedBy && !payload.isOwner && payload.lockedBy.email !== user?.email) {
        setActiveLockHolder(payload.lockedBy);
      } else {
        setActiveLockHolder(null);
      }
    };

    const onSummary = () => setSummaryReady(true);

    const onEpoch = (e: { epochMs?: number | null; url?: string; delaySec?: number; ytVideoId?: string; error?: string }) => {
      if (e?.error) {
        setStreamError(e.error);
        showToast(e.error, 'err');
        return;
      }
      setStreamError('');
      if (typeof e?.delaySec === 'number') setSyncDelaySec(e.delaySec);
      if (typeof e?.epochMs === 'number') {
        streamStartRef.current = e.epochMs;
        setStreamStartSet(true);
      } else {
        streamStartRef.current = null;
        setStreamStartSet(false);
      }
      if (e?.url) {
        setStreamLinkedUrl(e.url);
        const extracted = parseYtVideoId(e.url);
        if (extracted) setYtVideoId(extracted);
      }
      if (e?.ytVideoId) setYtVideoId(e.ytVideoId);
    };

    const onScoreError = (err: { message?: string }) => {
      if (err?.message) showToast(err.message, 'err');
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('scorer:lock:status', onLockStatus);
    socket.on('highlight:summary', onSummary);
    socket.on('stream:epoch', onEpoch);
    socket.on('score:error', onScoreError);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    if (socket.connected) {
      socket.emit('stream:epoch:get', { matchId });
      socket.emit('scorer:claim', { matchId });
      flushQueue();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('scorer:lock:status', onLockStatus);
      socket.off('highlight:summary', onSummary);
      socket.off('stream:epoch', onEpoch);
      socket.off('score:error', onScoreError);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [socketRef.current, matchId, user?.email, flushQueue, readQueue, showToast]);

  // Live highlight clock ticker
  useEffect(() => {
    if (!streamStartSet) return;
    const t = setInterval(() => setClockTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [streamStartSet]);

  const streamClock = streamStartRef.current !== null
    ? Math.max(0, Math.floor((Date.now() - streamStartRef.current) / 1000))
    : null;

  const baseConfig = useMemo(() => ({
    teamHome: tHome,
    teamAway: tAway,
    battingSide: (score?.battingSide ?? 'home') as BattingSide,
    totalOvers: score?.totalOvers ?? initOvers,
    matchType: score?.matchType ?? initFormat,
    maxWickets: score?.maxWickets ?? initMaxWickets,
    lastManBats: score?.lastManBats ?? initLastManBats,
    tossInfo: score?.tossInfo ?? '',
  }), [tHome, tAway, score?.battingSide, score?.totalOvers, score?.matchType, score?.maxWickets, score?.lastManBats, score?.tossInfo, initOvers, initFormat, initMaxWickets, initLastManBats]);

  // Emit score update (queues locally if offline!)
  const commitScore = useCallback((nextScore: MatchScore, opts?: { isUndo?: boolean }) => {
    const clientEventId = makeEventId();
    const payloadScore: MatchScore = { ...nextScore, clientEventId };
    setLocalScore(payloadScore);

    const sock = socketRef.current;
    if (sock && sock.connected) {
      sock.emit('score:update', { matchId, score: payloadScore, isUndo: !!opts?.isUndo });
    } else {
      const q = readQueue();
      q.push({ clientEventId, score: payloadScore, isUndo: !!opts?.isUndo });
      writeQueue(q);
      showToast('Offline — saved to queue, will sync automatically', 'warn');
    }
  }, [matchId, socketRef, readQueue, writeQueue, showToast]);

  // Dispatch an event-sourced ScoringEvent
  const dispatchEvent = useCallback((ev: ScoringEvent): MatchScore => {
    // Bootstrap match_init if event log is empty on an already-started legacy match
    let baseEvents = events;
    if (baseEvents.length === 0 && ev.type !== 'match_init' && score?.battingTeam) {
      const side: BattingSide = score.battingSide ?? (score.battingTeam === tAway ? 'away' : 'home');
      baseEvents = [
        {
          id: 'boot-init',
          type: 'match_init',
          teamHome: tHome,
          teamAway: tAway,
          battingSide: side,
          totalOvers: score.totalOvers || 20,
          matchType: score.matchType || 'T20',
          maxWickets: score.maxWickets ?? WICKET_FALLBACK,
          lastManBats: !!score.lastManBats,
          tossInfo: score.tossInfo || '',
        },
      ];
      if (score.batter1Name || score.batter2Name || score.bowlerName) {
        baseEvents.push({
          id: 'boot-openers',
          type: 'set_openers',
          striker: score.batter1Name,
          nonStriker: score.batter2Name,
          bowler: score.bowlerName,
        });
      }
    }

    const nextEvents = [...baseEvents, ev];
    const { score: nextScore } = reduceScoringEvents(nextEvents, baseConfig);
    setEvents(nextEvents);
    commitScore(nextScore);
    return nextScore;
  }, [events, score, tHome, tAway, baseConfig, commitScore]);

  const WICKET_FALLBACK = Math.max(homeSquad.length, awaySquad.length) >= 2
    ? deriveMaxWickets(Math.max(homeSquad.length, awaySquad.length), 10)
    : 10;

  // Save Playing XI squads to backend (always mapped accurately to home_squad & away_squad!)
  const saveSquadsToServer = useCallback(async (hSquad: string[], aSquad: string[]) => {
    setSquadSaving(true);
    try {
      await apiFetch(`/api/matches/${matchId}/squad`, {
        method: 'PATCH',
        body: JSON.stringify({ home_squad: hSquad, away_squad: aSquad }),
      }, token ?? undefined);
      showToast('Squads saved!', 'ok');
    } catch (e: any) {
      showToast(e?.message || 'Could not save squads', 'err');
    } finally {
      setSquadSaving(false);
    }
  }, [matchId, token, showToast]);

  // Emit highlight clip (uses auto-extracted YouTube ID + real batter name!)
  const emitHighlight = useCallback((type: '4' | '6' | 'W' | 'NB' | 'WD', batter: string) => {
    const ytSeconds = streamStartRef.current !== null
      ? Math.max(0, Math.floor((Date.now() - streamStartRef.current) / 1000))
      : 0;
    const label =
      type === 'W' ? `Wicket! ${batter}`
      : type === '6' ? `SIX by ${batter}`
      : type === '4' ? `FOUR by ${batter}`
      : type === 'NB' ? 'No-Ball!'
      : 'Wide!';
    socketRef.current?.emit('highlight:add', {
      matchId,
      highlight: {
        id: `${Date.now()}`,
        type,
        label,
        ytVideoId: parseYtVideoId(ytVideoId) || parseYtVideoId(streamLinkedUrl) || '',
        ytSeconds,
        batter: type === 'W' || type === '6' || type === '4' ? batter : '',
        created_at: new Date().toISOString(),
      },
    });
  }, [matchId, socketRef, ytVideoId, streamLinkedUrl]);

  // Record ball delivery (strictly guarded!)
  const recordBall = useCallback((code: string, extra?: { runsCompleted?: number; outSlot?: CreaseSlot; dismissalKind?: 'run_out' | 'wicket' }) => {
    const readiness = checkCreaseReadiness(score);
    if (!readiness.ready) {
      showToast(readiness.reason, 'warn');
      return;
    }
    if (score?.freeHit && code === 'W' && extra?.dismissalKind !== 'run_out') {
      showToast('Free Hit — only Run-Out is allowed!', 'warn');
      return;
    }

    const strikerBefore = score?.batter1Name || '';
    const nonStrikerBefore = score?.batter2Name || '';

    const next = dispatchEvent({
      id: makeEventId(),
      type: 'ball',
      code,
      runsCompleted: extra?.runsCompleted,
      outSlot: extra?.outSlot,
      dismissalKind: extra?.dismissalKind,
    });

    const isBig = code === 'W' || code === 'RO' || code === '4' || code === '6' || code === 'FH-4' || code === 'FH-6' || code === 'NB+4' || code === 'NB+6';
    triggerHaptic(isBig ? [25, 35, 25] : 12);

    if (next.lastBallEvent?.highlight) {
      const outBatter = extra?.outSlot === 'nonStriker' ? nonStrikerBefore : strikerBefore;
      emitHighlight(next.lastBallEvent.highlight, outBatter || strikerBefore);
    }

    if (next.inning === 2 && score?.inning === 1) {
      setOpener1(''); setOpener2(''); setOpeningBowler('');
      setSetupStep('openers');
      showToast(`Innings break! Target: ${next.target}`, 'ok');
    } else if (next.matchOver) {
      showToast(next.resultText || 'Match Over!', 'ok');
    }
  }, [score, dispatchEvent, emitHighlight, showToast]);

  // Undo last scoring event cleanly across wickets / overs / bowlers!
  const handleUndo = useCallback(() => {
    if (events.length === 0) return;
    const { score: prevScore, events: nextEvents, undoneEvent } = undoLastScoringEvent(events, baseConfig);
    if (!undoneEvent) return;
    setEvents(nextEvents);
    commitScore(prevScore, { isUndo: true });
    triggerHaptic(18);
    const label =
      undoneEvent.type === 'ball' ? `Undid ${ballChipText(undoneEvent.code)}`
      : undoneEvent.type === 'select_batter' ? `Undid batter ${undoneEvent.name}`
      : undoneEvent.type === 'select_bowler' ? `Undid bowler ${undoneEvent.name}`
      : undoneEvent.type === 'retire_batter' ? 'Undid retirement'
      : 'Undid last action';
    showToast(label, 'ok');
  }, [events, baseConfig, commitScore, showToast]);

  if (!score) {
    return (
      <div className="flex items-center justify-center py-12 gap-3 text-sm text-[var(--gc-text-3)]">
        <div className="w-5 h-5 border-2 border-[var(--gc-border)] border-t-[var(--gc-ochre)] rounded-full animate-spin" />
        Loading scorer console...
      </div>
    );
  }

  const battingSide: BattingSide = score.battingSide ?? (score.battingTeam === tAway ? 'away' : 'home');
  const battingSquad = battingSide === 'home' ? homeSquad : awaySquad;
  const bowlingSquad = battingSide === 'home' ? awaySquad : homeSquad;
  const isBoxCricket = isBoxCricketType(score.matchType || '');
  const isFresh = score.runs === 0 && score.wickets === 0 && getLegalBalls(score) === 0 && score.inning === 1 && !score.battingTeam;
  const readiness = checkCreaseReadiness(score);
  const dismissed = score.dismissedBatters || [];
  const retired = score.retiredBatters || [];
  const availableBatters = battingSquad.filter(
    (p) => !dismissed.includes(p) && p !== score.batter1Name && p !== score.batter2Name,
  );
  const legalBalls = getLegalBalls(score);
  const ballsLeft = computeBallsRemaining(score.totalOvers, legalBalls);

  // ── 1. Fresh Match Setup Wizard (Toss -> Squads -> Openers) ──
  if (isFresh && setupStep === 'toss') {
    const chosenWinnerName = tossWinnerSide === 'home' ? tHome : tossWinnerSide === 'away' ? tAway : '';
    const batFirstName = batFirstSide === 'home' ? tHome : batFirstSide === 'away' ? tAway : '';
    return (
      <div className="flex flex-col gap-4">
        <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--gc-ochre-ink)]">Step 1 of 3 · Toss &amp; Rules</p>
              <h3 className="text-[17px] font-bold text-[var(--gc-text)] mt-0.5">{tHome} vs {tAway}</h3>
            </div>
            <div className="flex items-center gap-2 text-xs text-[var(--gc-text-3)]">
              <span>{initFormat}</span>
              <span>·</span>
              <span className="tabular-nums">{initOvers} overs</span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--gc-text-3)]">Format</span>
              <select
                value={initFormat}
                onChange={(e) => setInitFormat(e.target.value)}
                className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
              >
                <option value="Box Cricket">Box Cricket</option>
                <option value="T20">Regular / T20</option>
                <option value="ODI">ODI</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--gc-text-3)]">Total Overs</span>
              <input
                type="number"
                min={1}
                max={50}
                value={initOvers}
                onChange={(e) => setInitOvers(Math.max(1, Number(e.target.value) || 1))}
                className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-xs text-[var(--gc-text)] tabular-nums outline-none focus:border-[var(--gc-ochre)]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--gc-text-3)]">Max Wickets</span>
              <input
                type="number"
                min={1}
                max={10}
                value={initMaxWickets}
                onChange={(e) => setInitMaxWickets(Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
                className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-xs text-[var(--gc-text)] tabular-nums outline-none focus:border-[var(--gc-ochre)]"
              />
            </label>
            <label className="flex items-center gap-2 self-end min-h-[36px] px-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] cursor-pointer">
              <input
                type="checkbox"
                checked={initLastManBats}
                onChange={(e) => setInitLastManBats(e.target.checked)}
                className="accent-[var(--gc-ochre)]"
              />
              <span className="text-xs text-[var(--gc-text-2)] whitespace-nowrap">Last Man Bats</span>
            </label>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs text-[var(--gc-text-2)] font-medium">Who won the toss?</span>
            <div className="grid grid-cols-2 gap-3">
              {([['home', tHome], ['away', tAway]] as const).map(([side, name]) => (
                <button
                  key={side}
                  type="button"
                  onClick={() => setTossWinnerSide(side)}
                  className={`py-3.5 px-3 rounded-xl font-bold text-sm border transition-all ${
                    tossWinnerSide === side
                      ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]'
                      : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          {tossWinnerSide && (
            <div className="flex flex-col gap-2">
              <span className="text-xs text-[var(--gc-text-2)] font-medium">{chosenWinnerName} chose to:</span>
              <div className="grid grid-cols-2 gap-3">
                {(['bat', 'bowl'] as const).map((choice) => {
                  const targetBatSide: BattingSide =
                    choice === 'bat' ? tossWinnerSide : (tossWinnerSide === 'home' ? 'away' : 'home');
                  const on = batFirstSide === targetBatSide;
                  return (
                    <button
                      key={choice}
                      type="button"
                      onClick={() => setBatFirstSide(targetBatSide)}
                      className={`py-3.5 px-3 rounded-xl font-bold text-sm border transition-all ${
                        on
                          ? 'bg-[var(--gc-green-tint)] border-[var(--gc-green)] text-[var(--gc-green-ink)]'
                          : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                      }`}
                    >
                      {choice === 'bat' ? 'Bat First' : 'Bowl First'}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {batFirstSide && (
            <button
              type="button"
              onClick={() => {
                const tossText = `${chosenWinnerName} won toss, chose to ${batFirstSide === tossWinnerSide ? 'bat' : 'bowl'} first`;
                dispatchEvent({
                  id: makeEventId(),
                  type: 'match_init',
                  teamHome: tHome,
                  teamAway: tAway,
                  battingSide: batFirstSide,
                  totalOvers: initOvers,
                  matchType: initFormat,
                  maxWickets: initMaxWickets,
                  lastManBats: initLastManBats,
                  tossInfo: tossText,
                });
                setSetupStep(homeSquad.length >= 2 && awaySquad.length >= 2 ? 'openers' : 'playing11');
              }}
              className="w-full py-3 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-bold text-sm hover:opacity-90 transition-opacity"
            >
              {homeSquad.length >= 2 && awaySquad.length >= 2
                ? `Continue to Openers (${batFirstName} batting) →`
                : 'Next: Confirm Playing XI Squads →'}
            </button>
          )}
        </div>
      </div>
    );
  }

  // ── 2. Playing XI Setup (Mapped cleanly to Home & Away — comma-safe!) ──
  if (setupStep === 'playing11') {
    return (
      <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--gc-ochre-ink)]">Step 2 of 3 · Squads</p>
            <h3 className="text-[17px] font-bold text-[var(--gc-text)] mt-0.5">Playing XI ({tHome} &amp; {tAway})</h3>
            <p className="text-xs text-[var(--gc-text-3)] mt-0.5">Supports 4v4, 5v5, 6v6, 8v8 or 11v11. Paste comma-separated lists freely.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SquadEditor
            label={`${tHome} (Home${battingSide === 'home' ? ' · Batting 1st' : ' · Bowling 1st'})`}
            accent="green"
            players={homeSquad}
            onChange={setHomeSquad}
          />
          <SquadEditor
            label={`${tAway} (Away${battingSide === 'away' ? ' · Batting 1st' : ' · Bowling 1st'})`}
            accent="slate"
            players={awaySquad}
            onChange={setAwaySquad}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--gc-border)]">
          <button
            type="button"
            disabled={squadSaving}
            onClick={async () => {
              await saveSquadsToServer(homeSquad, awaySquad);
              const batCount = (battingSide === 'home' ? homeSquad : awaySquad).length;
              if (batCount >= 2 && score.maxWickets === 10) {
                dispatchEvent({
                  id: makeEventId(),
                  type: 'update_rules',
                  maxWickets: deriveMaxWickets(batCount, 10),
                });
              }
              setSetupStep('openers');
            }}
            className="flex-1 min-h-[44px] py-2.5 px-4 rounded-xl bg-[var(--gc-green)] text-white font-bold text-sm hover:brightness-110 transition-all disabled:opacity-50"
          >
            {squadSaving ? 'Saving squads...' : 'Save Squads & Pick Openers →'}
          </button>
          <button
            type="button"
            onClick={() => setSetupStep('openers')}
            className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[var(--gc-border)] text-xs font-medium text-[var(--gc-text-2)] hover:text-[var(--gc-text)]"
          >
            Skip for now
          </button>
        </div>
      </div>
    );
  }

  // ── 3. Opener & Opening Bowler Picker (Required before 1st ball of Innings 1 or 2) ──
  const needsOpeners =
    (setupStep === 'openers' || (!score.batter1Name && !score.batter2Name && getLegalBalls(score) === 0)) &&
    !!score.battingTeam &&
    !score.matchOver;

  if (needsOpeners) {
    const canStart = opener1.trim() && opener2.trim() && opener1.trim() !== opener2.trim() && openingBowler.trim();
    return (
      <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--gc-ochre-ink)]">
              {score.inning === 2 ? `2nd Innings · Target ${score.target}` : 'Step 3 of 3 · Opening Crease'}
            </p>
            <h3 className="text-[17px] font-bold text-[var(--gc-text)] mt-0.5">
              Select Openers ({score.battingTeam}) &amp; Bowler ({score.bowlingTeam})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setSetupStep('playing11')}
            className="text-xs font-medium text-[var(--gc-ochre-ink)] hover:underline whitespace-nowrap"
          >
            Edit squads
          </button>
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-[var(--gc-green-ink)]">Striker *</label>
            {battingSquad.length > 0 ? (
              <select
                value={opener1}
                onChange={(e) => setOpener1(e.target.value)}
                className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
              >
                <option value="">-- Select Striker --</option>
                {battingSquad.filter((p) => p !== opener2).map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            ) : (
              <input
                value={opener1}
                onChange={(e) => setOpener1(e.target.value)}
                placeholder="Type striker name"
                className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
              />
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-[var(--gc-text-2)]">Non-Striker *</label>
            {battingSquad.length > 0 ? (
              <select
                value={opener2}
                onChange={(e) => setOpener2(e.target.value)}
                className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
              >
                <option value="">-- Select Non-Striker --</option>
                {battingSquad.filter((p) => p !== opener1).map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            ) : (
              <input
                value={opener2}
                onChange={(e) => setOpener2(e.target.value)}
                placeholder="Type non-striker name"
                className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
              />
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-[var(--gc-live-ink)]">Opening Bowler *</label>
            {bowlingSquad.length > 0 ? (
              <select
                value={openingBowler}
                onChange={(e) => setOpeningBowler(e.target.value)}
                className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-live)]"
              >
                <option value="">-- Select Bowler --</option>
                {bowlingSquad.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            ) : (
              <input
                value={openingBowler}
                onChange={(e) => setOpeningBowler(e.target.value)}
                placeholder="Type bowler name"
                className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-live)]"
              />
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={!canStart}
          onClick={() => {
            dispatchEvent({
              id: makeEventId(),
              type: 'set_openers',
              striker: opener1.trim(),
              nonStriker: opener2.trim(),
              bowler: openingBowler.trim(),
            });
            setSetupStep('playing');
          }}
          className="w-full min-h-[46px] py-3 rounded-xl bg-[var(--gc-green)] disabled:opacity-40 text-white font-bold text-sm hover:brightness-110 transition-all"
        >
          {score.inning === 2 ? 'Start 2nd Innings →' : 'Lock Crease & Start Scoring →'}
        </button>
      </div>
    );
  }

  // ── 4. Live Scoring Console (Landscape-ready 2-column layout on desktop) ──
  const connBadge =
    connStatus === 'connected'
      ? { dot: 'bg-[var(--gc-green)]', text: queuedCount > 0 ? `Syncing (${queuedCount})` : 'Connected' }
      : connStatus === 'reconnecting'
        ? { dot: 'bg-[var(--gc-ochre)]', text: `Reconnecting${queuedCount > 0 ? ` · ${queuedCount} queued` : ''}` }
        : { dot: 'bg-[var(--gc-live)]', text: `Offline · ${queuedCount} queued` };

  return (
    <div className="flex flex-col gap-4">
      {/* Top Status & Connection Strip */}
      <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-[var(--gc-text)] truncate">{matchTitle}</span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--gc-text-2)]">
              <span className={`w-2 h-2 rounded-full ${connBadge.dot}`} />
              {connBadge.text}
            </span>
            {wakeLockActive && (
              <span className="text-[11px] text-[var(--gc-text-3)]">· Screen Awake</span>
            )}
          </div>
          <p className="text-[11px] text-[var(--gc-text-3)] mt-0.5">
            {score.matchType} · {score.totalOvers} ov · Max {score.maxWickets ?? 10} wkts{score.lastManBats ? ' · Last Man Bats' : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowSquadDrawer((v) => !v)}
            className="text-xs px-3 py-1.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] whitespace-nowrap"
          >
            Squads ({homeSquad.length}/{awaySquad.length})
          </button>
          <button
            type="button"
            onClick={() => setShowRulesDrawer((v) => !v)}
            className="text-xs px-3 py-1.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] whitespace-nowrap"
          >
            Rules
          </button>
          {summaryReady && (
            <a
              href={`/match/${matchId}/watch?tab=report`}
              target="_blank"
              rel="noreferrer"
              className="text-xs px-3 py-1.5 rounded-lg border border-[var(--gc-green)]/40 text-[var(--gc-green-ink)] bg-[var(--gc-green-tint)] whitespace-nowrap"
            >
              Match Report
            </a>
          )}
          <button
            type="button"
            onClick={() => setEndMatchPrompt(true)}
            className="text-xs px-3 py-1.5 rounded-lg border border-[var(--gc-live)]/30 text-[var(--gc-live-ink)] hover:bg-[var(--gc-live-tint)] whitespace-nowrap"
          >
            End Match
          </button>
        </div>
      </div>

      {/* Single Active Scorer Conflict Lock Banner */}
      {activeLockHolder && (
        <div className="bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/40 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[var(--gc-ochre-ink)]">
            <strong>{activeLockHolder.name || activeLockHolder.email}</strong> is currently scoring this match. Take over to avoid conflicting balls.
          </div>
          <button
            type="button"
            onClick={() => {
              socketRef.current?.emit('scorer:takeover', { matchId });
              setActiveLockHolder(null);
              showToast('You are now the active scorer', 'ok');
            }}
            className="px-3.5 py-1.5 rounded-lg bg-[var(--gc-ochre)] text-[var(--gc-bg)] text-xs font-bold whitespace-nowrap"
          >
            Take Over Scoring
          </button>
        </div>
      )}

      {/* Toast Feedback */}
      {toast && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 ${
            toast.tone === 'ok'
              ? 'border-[var(--gc-green)]/30 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)]'
              : toast.tone === 'warn'
                ? 'border-[var(--gc-ochre)]/30 bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)]'
                : 'border-[var(--gc-live)]/30 bg-[var(--gc-live-tint)] text-[var(--gc-live-ink)]'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">×</button>
        </div>
      )}

      {/* Mid-Match Editable Squads Drawer */}
      {showSquadDrawer && (
        <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-[var(--gc-text)]">Edit Match Squads (Playing XI)</h4>
            <button type="button" onClick={() => setShowSquadDrawer(false)} className="text-xs text-[var(--gc-text-3)] hover:text-[var(--gc-text)]">Close</button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SquadEditor label={`${tHome} (Home)`} accent="green" players={homeSquad} onChange={setHomeSquad} />
            <SquadEditor label={`${tAway} (Away)`} accent="slate" players={awaySquad} onChange={setAwaySquad} />
          </div>
          <button
            type="button"
            disabled={squadSaving}
            onClick={async () => {
              await saveSquadsToServer(homeSquad, awaySquad);
              setShowSquadDrawer(false);
            }}
            className="self-start px-4 py-2 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] text-xs font-bold disabled:opacity-50"
          >
            {squadSaving ? 'Saving...' : 'Save Squad Changes'}
          </button>
        </div>
      )}

      {/* Mid-Match Rules Drawer */}
      {showRulesDrawer && (
        <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--gc-text-3)]">Format</span>
            <select
              value={score.matchType}
              onChange={(e) => dispatchEvent({ id: makeEventId(), type: 'update_rules', matchType: e.target.value })}
              className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-xs text-[var(--gc-text)]"
            >
              <option value="Box Cricket">Box Cricket</option>
              <option value="T20">T20</option>
              <option value="ODI">ODI</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--gc-text-3)]">Total Overs</span>
            <input
              type="number"
              min={1}
              max={50}
              value={score.totalOvers}
              onChange={(e) => dispatchEvent({ id: makeEventId(), type: 'update_rules', totalOvers: Math.max(1, Number(e.target.value) || 1) })}
              className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-xs text-[var(--gc-text)] tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--gc-text-3)]">Max Wickets</span>
            <input
              type="number"
              min={1}
              max={10}
              value={score.maxWickets ?? 10}
              onChange={(e) => dispatchEvent({ id: makeEventId(), type: 'update_rules', maxWickets: Math.min(10, Math.max(1, Number(e.target.value) || 1)) })}
              className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-xs text-[var(--gc-text)] tabular-nums"
            />
          </label>
          <label className="flex items-center gap-2 min-h-[36px] px-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-glass-field)] cursor-pointer">
            <input
              type="checkbox"
              checked={!!score.lastManBats}
              onChange={(e) => dispatchEvent({ id: makeEventId(), type: 'update_rules', lastManBats: e.target.checked })}
              className="accent-[var(--gc-ochre)]"
            />
            <span className="text-xs text-[var(--gc-text-2)] whitespace-nowrap">Last Man Bats</span>
          </label>
        </div>
      )}

      {/* Match Over Banner */}
      {score.matchOver && (
        <div className="bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-sm font-bold text-[var(--gc-ochre-ink)]">Match Over</span>
            <p className="text-xs text-[var(--gc-text)] mt-0.5">{score.resultText}</p>
          </div>
          <button
            type="button"
            onClick={() => setEndMatchPrompt(true)}
            className="px-3.5 py-2 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] text-xs font-bold"
          >
            Save &amp; Archive Match
          </button>
        </div>
      )}

      {/* End-of-Over Summary Banner */}
      {score.overSummary && (
        <div className="bg-[var(--gc-raised)] border border-[var(--gc-border)] rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[var(--gc-text)]">
            Over {score.overSummary.overNumber} complete · {score.overSummary.runs} runs, {score.overSummary.wickets} wkt ({score.overSummary.bowler})
          </span>
          <span className="font-mono text-[var(--gc-text-3)]">{score.overSummary.balls.map(ballChipText).join(' ')}</span>
        </div>
      )}

      {/* Main Landscape-Friendly 2-Column Scorer Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-4 items-start">
        {/* LEFT COLUMN: Score Strip + Mandatory Prompts + Ball Keypad */}
        <div className="flex flex-col gap-4">
          {/* Live Scoreboard Strip */}
          <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-3 flex-wrap">
              <div className="flex items-baseline gap-2.5">
                <span className="font-anton text-[34px] leading-none text-[var(--gc-text)] tabular-nums">
                  {score.runs}/{score.wickets}
                </span>
                <span className="text-sm font-semibold text-[var(--gc-text-2)]">{score.battingTeam}</span>
                <span className="text-xs font-mono text-[var(--gc-text-3)] tabular-nums">
                  ({formatOversFromBalls(legalBalls)}/{score.totalOvers} ov)
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs font-mono text-[var(--gc-text-2)] tabular-nums">
                <span>CRR {score.crr.toFixed(2)}</span>
                {score.inning === 2 && score.target != null && (
                  <span className="text-[var(--gc-ochre-ink)] font-semibold">
                    Need {Math.max(0, score.target - score.runs)} off {ballsLeft}b (RRR {score.rrr.toFixed(2)})
                  </span>
                )}
              </div>
            </div>

            {/* Crease Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2.5 border-t border-[var(--gc-border)] text-xs">
              <div className="rounded-xl bg-[var(--gc-glass-field)] border border-[var(--gc-green)]/30 px-3 py-2">
                <span className="text-[10px] uppercase tracking-wider text-[var(--gc-green-ink)] font-semibold">Striker *</span>
                <div className="flex items-baseline justify-between gap-2 mt-0.5">
                  <span className="font-semibold text-[var(--gc-text)] truncate">{score.batter1Name || '— Missing —'}</span>
                  <span className="font-mono tabular-nums text-[var(--gc-text-2)]">{score.batter1Runs}({score.batter1Balls})</span>
                </div>
              </div>
              <div className="rounded-xl bg-[var(--gc-glass-field)] border border-[var(--gc-border)] px-3 py-2">
                <span className="text-[10px] uppercase tracking-wider text-[var(--gc-text-3)] font-semibold">Non-Striker</span>
                <div className="flex items-baseline justify-between gap-2 mt-0.5">
                  <span className="font-semibold text-[var(--gc-text)] truncate">
                    {score.batter2Name || (score.lastManBats ? 'Solo (Last Man)' : '— Missing —')}
                  </span>
                  <span className="font-mono tabular-nums text-[var(--gc-text-2)]">{score.batter2Runs}({score.batter2Balls})</span>
                </div>
              </div>
              <div className="rounded-xl bg-[var(--gc-glass-field)] border border-[var(--gc-live)]/25 px-3 py-2">
                <span className="text-[10px] uppercase tracking-wider text-[var(--gc-live-ink)] font-semibold">Bowler</span>
                <div className="flex items-baseline justify-between gap-2 mt-0.5">
                  <span className="font-semibold text-[var(--gc-text)] truncate">{score.bowlerName || '— Missing —'}</span>
                  <span className="font-mono tabular-nums text-[var(--gc-text-2)]">
                    {score.bowlerWickets}/{score.bowlerRuns} ({formatOversFromBalls(score.bowlerLegalBalls ?? 0)})
                  </span>
                </div>
              </div>
            </div>

            {/* Recent Balls */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                {score.lastBalls.slice(-6).map((b, i) => (
                  <span key={`${i}-${b}`} className={`min-w-[28px] h-7 px-1.5 rounded-full text-[11px] font-bold inline-flex items-center justify-center ${chipTone(b)}`}>
                    {ballChipText(b)}
                  </span>
                ))}
                {score.lastBalls.length === 0 && <span className="text-xs text-[var(--gc-text-3)]">Waiting for first delivery</span>}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => dispatchEvent({ id: makeEventId(), type: 'swap_strike' })}
                  disabled={!score.batter1Name || !score.batter2Name}
                  className="text-[11px] px-2.5 py-1 rounded-lg border border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] disabled:opacity-35 whitespace-nowrap"
                >
                  Swap Strike
                </button>
                <button
                  type="button"
                  onClick={() => setRetireOpen((v) => !v)}
                  disabled={!score.batter1Name && !score.batter2Name}
                  className="text-[11px] px-2.5 py-1 rounded-lg border border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] disabled:opacity-35 whitespace-nowrap"
                >
                  Retire
                </button>
              </div>
            </div>
          </div>

          {/* Mandatory Next Batter Picker (Locks scoring until filled!) */}
          {score.pendingBatterSlot && (
            <div className="bg-[var(--gc-surface)] border-2 border-[var(--gc-live)] rounded-2xl p-4 flex flex-col gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--gc-live-ink)]">
                  Required · Incoming Batter ({score.pendingBatterSlot === 'striker' ? 'Striker End' : 'Non-Striker End'})
                </p>
                <p className="text-xs text-[var(--gc-text-2)] mt-0.5">
                  Surviving batter stays untouched. Pick the new batter to unlock scoring.
                </p>
              </div>
              {availableBatters.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {availableBatters.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        dispatchEvent({ id: makeEventId(), type: 'select_batter', name: p, slot: score.pendingBatterSlot! });
                        setNewBatterName('');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[var(--gc-raised)] hover:bg-[var(--gc-green-tint)] border border-[var(--gc-border)] hover:border-[var(--gc-green)] text-sm font-semibold text-[var(--gc-text)] transition-colors"
                    >
                      {p}{retired.includes(p) ? ' (ret.)' : ''}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <input
                  value={newBatterName}
                  onChange={(e) => setNewBatterName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newBatterName.trim()) {
                      dispatchEvent({ id: makeEventId(), type: 'select_batter', name: newBatterName.trim(), slot: score.pendingBatterSlot! });
                      setNewBatterName('');
                    }
                  }}
                  placeholder="Or type incoming batter name..."
                  className="flex-1 bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
                />
                <button
                  type="button"
                  disabled={!newBatterName.trim()}
                  onClick={() => {
                    if (!newBatterName.trim()) return;
                    dispatchEvent({ id: makeEventId(), type: 'select_batter', name: newBatterName.trim(), slot: score.pendingBatterSlot! });
                    setNewBatterName('');
                  }}
                  className="px-4 py-2 rounded-xl bg-[var(--gc-green)] text-white text-sm font-bold disabled:opacity-40"
                >
                  Set
                </button>
              </div>
            </div>
          )}

          {/* Mandatory Next Bowler Picker (Locks scoring after 6th legal ball!) */}
          {score.pendingBowler && !score.pendingBatterSlot && (
            <div className="bg-[var(--gc-surface)] border-2 border-[var(--gc-ochre)] rounded-2xl p-4 flex flex-col gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--gc-ochre-ink)]">Required · Over Complete</p>
                <p className="text-xs text-[var(--gc-text-2)] mt-0.5">Select the next bowler to unlock the next over.</p>
              </div>
              {bowlingSquad.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {bowlingSquad.filter((p) => p !== score.bowlerName).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        dispatchEvent({ id: makeEventId(), type: 'select_bowler', name: p });
                        setNewBowlerName('');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[var(--gc-raised)] hover:bg-[var(--gc-ochre-tint)] border border-[var(--gc-border)] hover:border-[var(--gc-ochre)] text-sm font-semibold text-[var(--gc-text)] transition-colors"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}
              <div className="flex gap-2">
                <input
                  value={newBowlerName}
                  onChange={(e) => setNewBowlerName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newBowlerName.trim()) {
                      dispatchEvent({ id: makeEventId(), type: 'select_bowler', name: newBowlerName.trim() });
                      setNewBowlerName('');
                    }
                  }}
                  placeholder="Or type next bowler name..."
                  className="flex-1 bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
                />
                <button
                  type="button"
                  disabled={!newBowlerName.trim()}
                  onClick={() => {
                    if (!newBowlerName.trim()) return;
                    dispatchEvent({ id: makeEventId(), type: 'select_bowler', name: newBowlerName.trim() });
                    setNewBowlerName('');
                  }}
                  className="px-4 py-2 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] text-sm font-bold disabled:opacity-40"
                >
                  Set
                </button>
              </div>
            </div>
          )}

          {/* Run-Out Inline Modal (Who got out + Runs completed!) */}
          {runOutOpen && (
            <div className="bg-[var(--gc-surface)] border border-[var(--gc-live)]/50 rounded-2xl p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-[var(--gc-live-ink)]">Record Run-Out</span>
                <button type="button" onClick={() => setRunOutOpen(false)} className="text-xs text-[var(--gc-text-3)] hover:text-[var(--gc-text)]">Cancel</button>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-[var(--gc-text-3)]">Who got run out?</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRunOutSlot('striker')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border ${runOutSlot === 'striker' ? 'bg-[var(--gc-live-tint)] border-[var(--gc-live)] text-[var(--gc-live-ink)]' : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)]'}`}
                  >
                    Striker: {score.batter1Name || 'Striker'}
                  </button>
                  <button
                    type="button"
                    disabled={!score.batter2Name}
                    onClick={() => setRunOutSlot('nonStriker')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border disabled:opacity-40 ${runOutSlot === 'nonStriker' ? 'bg-[var(--gc-live-tint)] border-[var(--gc-live)] text-[var(--gc-live-ink)]' : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)]'}`}
                  >
                    Non-Striker: {score.batter2Name || 'None'}
                  </button>
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-[var(--gc-text-3)]">Runs completed before run-out</span>
                <div className="grid grid-cols-4 gap-2">
                  {[0, 1, 2, 3].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRunOutRuns(r)}
                      className={`py-2 rounded-xl text-sm font-bold border ${runOutRuns === r ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]' : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)]'}`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const code = runOutRuns > 0 ? `RO+${runOutRuns}` : 'RO';
                  recordBall(code, { runsCompleted: runOutRuns, outSlot: runOutSlot, dismissalKind: 'run_out' });
                  setRunOutOpen(false);
                  setRunOutRuns(0);
                }}
                className="w-full py-2.5 rounded-xl bg-[var(--gc-live)] text-white text-sm font-bold"
              >
                Confirm Run-Out ({runOutSlot === 'striker' ? score.batter1Name : score.batter2Name}{runOutRuns > 0 ? ` + ${runOutRuns} run${runOutRuns > 1 ? 's' : ''}` : ''})
              </button>
            </div>
          )}

          {/* Retire Batter Inline Control */}
          {retireOpen && (
            <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-[var(--gc-text)]">Retire Batter</span>
                <button type="button" onClick={() => setRetireOpen(false)} className="text-xs text-[var(--gc-text-3)]">Cancel</button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRetireSlot('striker')}
                  className={`py-2 rounded-xl text-xs font-bold border ${retireSlot === 'striker' ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]' : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)]'}`}
                >
                  {score.batter1Name || 'Striker'}
                </button>
                <button
                  type="button"
                  disabled={!score.batter2Name}
                  onClick={() => setRetireSlot('nonStriker')}
                  className={`py-2 rounded-xl text-xs font-bold border disabled:opacity-40 ${retireSlot === 'nonStriker' ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]' : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)]'}`}
                >
                  {score.batter2Name || 'Non-Striker'}
                </button>
              </div>
              <label className="flex items-center gap-2 text-xs text-[var(--gc-text-2)]">
                <input type="checkbox" checked={retireOut} onChange={(e) => setRetireOut(e.target.checked)} className="accent-[var(--gc-live)]" />
                Count as Retired Out (adds +1 wicket)
              </label>
              <button
                type="button"
                onClick={() => {
                  dispatchEvent({ id: makeEventId(), type: 'retire_batter', slot: retireSlot, retiredOut: retireOut });
                  setRetireOpen(false);
                }}
                className="w-full py-2 rounded-xl bg-[var(--gc-raised)] border border-[var(--gc-border)] text-xs font-bold text-[var(--gc-text)]"
              >
                Confirm Retire
              </button>
            </div>
          )}

          {/* Missing Crease Readiness Guard Banner */}
          {!readiness.ready && !score.pendingBatterSlot && !score.pendingBowler && !score.matchOver && (
            <div className="bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/40 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--gc-ochre-ink)]">{readiness.reason}</span>
              <button
                type="button"
                onClick={() => setSetupStep('openers')}
                className="text-xs font-bold px-3 py-1.5 rounded-lg bg-[var(--gc-ochre)] text-[var(--gc-bg)] whitespace-nowrap"
              >
                Pick Players
              </button>
            </div>
          )}

          {/* Thumb-Friendly Ball Keypad */}
          <div className={`bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-3 transition-opacity ${!readiness.ready ? 'opacity-50' : ''}`}>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--gc-text-3)]">Ball Result</span>
              {score.freeHit && (
                <span className="text-xs font-bold text-[var(--gc-plum-ink)]">
                  FREE HIT ACTIVE · Only Run-Out allowed{isBoxCricket ? ' (+1 bonus run)' : ''}
                </span>
              )}
              <button
                type="button"
                onClick={handleUndo}
                disabled={events.length <= 1}
                className="px-3 py-1.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-glass-field)] hover:bg-[var(--gc-raised)] text-xs font-semibold text-[var(--gc-text)] disabled:opacity-35 whitespace-nowrap"
              >
                ↶ Undo ({Math.max(0, events.length - 1)})
              </button>
            </div>

            {/* Primary Runs Grid */}
            <div className="grid grid-cols-4 gap-2">
              {(isBoxCricket && score.freeHit ? FREE_HIT_CODES : ['0', '1', '2', '3', '4', '6']).map((ball) => (
                <button
                  key={ball}
                  type="button"
                  disabled={!readiness.ready}
                  onClick={() => recordBall(ball)}
                  className={`h-[64px] rounded-2xl font-bold text-2xl transition-transform active:scale-95 disabled:cursor-not-allowed ${
                    ball === '4' || ball === 'FH-4'
                      ? 'bg-[var(--gc-slate)] text-white'
                      : ball === '6' || ball === 'FH-6'
                        ? 'bg-[var(--gc-green)] text-white'
                        : 'bg-[var(--gc-raised)] hover:bg-[var(--gc-glass-lens)] border border-[var(--gc-border)] text-[var(--gc-text)]'
                  }`}
                >
                  {ballChipText(ball)}
                </button>
              ))}

              {/* Normal Wicket (Blocked on Free Hit!) */}
              <button
                type="button"
                disabled={!readiness.ready || !!score.freeHit}
                title={score.freeHit ? 'Only Run-Out is allowed on a Free Hit' : 'Record Wicket'}
                onClick={() => recordBall('W')}
                className="h-[64px] rounded-2xl font-bold text-xl bg-[var(--gc-live)] text-white transition-transform active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed"
              >
                W
              </button>

              {/* Run-Out (Allowed EVEN on Free Hit!) */}
              <button
                type="button"
                disabled={!readiness.ready}
                onClick={() => {
                  setRunOutSlot('striker');
                  setRunOutRuns(0);
                  setRunOutOpen(true);
                }}
                className="h-[64px] rounded-2xl font-bold text-sm bg-[var(--gc-live-tint)] border border-[var(--gc-live)]/40 text-[var(--gc-live-ink)] transition-transform active:scale-95 disabled:cursor-not-allowed whitespace-nowrap"
              >
                Run Out
              </button>
            </div>

            {/* Quick Extras Row: Wide+runs, No-Ball+runs, Byes/Leg-Byes */}
            <div className="flex flex-col gap-2 pt-2 border-t border-[var(--gc-border)]">
              <div className="flex flex-wrap gap-1.5">
                {QUICK_WIDE_CODES.map((wd) => (
                  <button
                    key={wd}
                    type="button"
                    disabled={!readiness.ready}
                    onClick={() => recordBall(wd)}
                    className="min-h-[40px] px-3 rounded-xl bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)]/30 text-[var(--gc-ochre-ink)] text-xs font-bold active:scale-95 whitespace-nowrap disabled:cursor-not-allowed"
                  >
                    {wd}
                  </button>
                ))}
                {['B', 'B+2', 'B+4', 'Lb', 'Lb+2', 'Lb+4'].map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    disabled={!readiness.ready}
                    onClick={() => recordBall(ex)}
                    className="min-h-[40px] px-2.5 rounded-xl bg-[var(--gc-glass-field)] border border-[var(--gc-border)] text-[var(--gc-text-2)] text-xs font-semibold active:scale-95 whitespace-nowrap disabled:cursor-not-allowed"
                  >
                    {ex}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_NOBALL_CODES.map((nb) => (
                  <button
                    key={nb}
                    type="button"
                    disabled={!readiness.ready}
                    onClick={() => recordBall(nb)}
                    className="min-h-[40px] px-3 rounded-xl bg-[var(--gc-rust)]/20 border border-[var(--gc-rust)]/40 text-[var(--gc-text)] text-xs font-bold active:scale-95 whitespace-nowrap disabled:cursor-not-allowed"
                  >
                    {nb}
                  </button>
                ))}
                {isBoxCricket &&
                  NO_BALL_VARIANTS.filter((v) => v.code !== 'NB').map((v) => (
                    <button
                      key={v.code}
                      type="button"
                      disabled={!readiness.ready}
                      title={v.desc}
                      onClick={() => recordBall(v.code)}
                      className="min-h-[40px] px-3 rounded-xl bg-[var(--gc-rust)]/15 border border-[var(--gc-rust)]/30 text-[var(--gc-text-2)] text-xs font-semibold active:scale-95 whitespace-nowrap disabled:cursor-not-allowed"
                    >
                      {v.label}
                    </button>
                  ))}
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Auto-Linked YouTube Highlights Clock & Manual Override */}
        <div className="flex flex-col gap-4">
          <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--gc-text-3)]">YouTube Highlights Clock</span>
              {ytVideoId ? (
                <span className="text-[11px] font-mono text-[var(--gc-green-ink)]">Auto-linked: {ytVideoId}</span>
              ) : (
                <span className="text-[11px] text-[var(--gc-text-3)]">No YouTube stream linked</span>
              )}
            </div>

            <input
              value={ytVideoId}
              onChange={(e) => setYtVideoId(e.target.value)}
              onBlur={() => {
                const parsed = parseYtVideoId(ytVideoId);
                if (parsed) setYtVideoId(parsed);
              }}
              placeholder="Auto-filled from match stream (or paste YT URL/ID)"
              className="w-full bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-xs font-mono text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
            />

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setStreamError('');
                  socketRef.current?.emit('stream:mark-start', { matchId, forceReset: false });
                }}
                className={`flex-1 min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                  streamStartSet
                    ? 'bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/40 text-[var(--gc-green-ink)]'
                    : 'bg-[var(--gc-ochre)] text-[var(--gc-bg)] hover:opacity-90'
                }`}
              >
                {streamStartSet ? `Clock Live · ${fmtClock(streamClock ?? 0)}` : 'Sync Highlight Clock Now'}
              </button>
              {streamStartSet && (
                <button
                  type="button"
                  onClick={() => {
                    setStreamError('');
                    socketRef.current?.emit('stream:mark-start', { matchId, forceReset: true });
                    showToast('Highlight clock re-synced to 00:00', 'ok');
                  }}
                  className="px-3 py-2 rounded-xl border border-[var(--gc-border)] text-xs text-[var(--gc-text-2)] hover:text-[var(--gc-text)] whitespace-nowrap"
                >
                  Re-sync
                </button>
              )}
            </div>

            {streamError && (
              <p className="text-xs text-[var(--gc-live-ink)]">{streamError}</p>
            )}

            <div className="pt-2 border-t border-[var(--gc-border)] flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--gc-text-2)]">Optional Video-Sync Delay Hint</span>
                <span className="font-mono font-bold text-[var(--gc-ochre-ink)] tabular-nums">{syncDelaySec}s</span>
              </div>
              <input
                type="range"
                min={0}
                max={45}
                step={1}
                value={syncDelaySec}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSyncDelaySec(val);
                  socketRef.current?.emit('stream:sync-delay:set', { matchId, delaySec: val });
                }}
                className="w-full accent-[var(--gc-ochre)] cursor-pointer"
              />
              <p className="text-[11px] text-[var(--gc-text-3)]">
                Watch screen defaults to instant live scores. Viewers who opt into Sync to Video use this delay + their manual offset.
              </p>
            </div>
          </div>

          {/* Quick Player Switcher (if scorer needs to fix a batter/bowler name mid-over) */}
          <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-3">
            <span className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--gc-text-3)]">Quick Crease Override</span>
            <div className="grid grid-cols-1 gap-2.5 text-xs">
              <label className="flex flex-col gap-1">
                <span className="text-[var(--gc-text-3)]">Change Bowler</span>
                {bowlingSquad.length > 0 ? (
                  <select
                    value={score.bowlerName}
                    onChange={(e) => {
                      if (e.target.value) dispatchEvent({ id: makeEventId(), type: 'select_bowler', name: e.target.value });
                    }}
                    className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-xs text-[var(--gc-text)]"
                  >
                    <option value="">-- Select Bowler --</option>
                    {bowlingSquad.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                ) : (
                  <input
                    defaultValue={score.bowlerName}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v && v !== score.bowlerName) dispatchEvent({ id: makeEventId(), type: 'select_bowler', name: v });
                    }}
                    placeholder="Type bowler name"
                    className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-xs text-[var(--gc-text)]"
                  />
                )}
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* End Match & Archive Modal */}
      {endMatchPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="bg-[var(--gc-raised)] border border-[var(--gc-border)] rounded-2xl p-5 flex flex-col gap-4 w-full max-w-sm">
            <div>
              <h3 className="text-base font-bold text-[var(--gc-text)]">End Match &amp; Archive Highlights</h3>
              <p className="text-xs text-[var(--gc-text-2)] mt-1">
                Saves the final scorecard and all captured highlights to the Match Report, then resets live score state for a new match.
              </p>
            </div>
            <input
              autoFocus
              value={endMatchTitle}
              onChange={(e) => setEndMatchTitle(e.target.value)}
              placeholder={matchTitle}
              className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setSummaryReady(false);
                  setEvents([]);
                  setLocalScore(null);
                  setSetupStep('toss');
                  socketRef.current?.emit('score:reset', {
                    matchId,
                    matchTitle: endMatchTitle.trim() || matchTitle,
                  });
                  setEndMatchPrompt(false);
                  setEndMatchTitle('');
                  showToast('Match archived & reset!', 'ok');
                }}
                className="flex-1 py-2.5 rounded-xl bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-bold text-sm"
              >
                Save &amp; Reset
              </button>
              <button
                type="button"
                onClick={() => { setEndMatchPrompt(false); setEndMatchTitle(''); }}
                className="px-4 py-2.5 rounded-xl border border-[var(--gc-border)] text-sm text-[var(--gc-text-2)]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
