'use client';
import { useState, useEffect, useRef } from 'react';
import { useLiveScore, useScoreSocket, MatchScore, writeCachedScore, clearCachedScore, isMeaningfulScore } from '@/hooks/useLiveScore';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import {
  applyBall, isBoxCricketType, isNoBallBall, ballChipText,
  NO_BALL_VARIANTS, FREE_HIT_CODES,
} from '@/lib/scoring';
import PlayerSheet, { MAX_TEAM_PLAYERS } from './PlayerSheet';

const BALLS: Record<string, string> = {
  '0': 'bg-[var(--gc-sunken)] text-[var(--gc-text-3)] border border-[var(--gc-border)]',
  '1': 'bg-[var(--gc-raised)] text-[var(--gc-text-2)]',
  '2': 'bg-[var(--gc-raised)] text-[var(--gc-text-2)]',
  '3': 'bg-[var(--gc-raised)] text-[var(--gc-text-2)]',
  '4': 'bg-[var(--gc-slate)] text-[var(--gc-text)]',
  '6': 'bg-[var(--gc-green)] text-[var(--gc-text)]',
  'W': 'bg-[var(--gc-live)] text-[var(--gc-text)]',
  'WD': 'bg-[var(--gc-ochre)] text-[var(--gc-bg)] text-xs',
  'NB': 'bg-[var(--gc-rust)] text-[var(--gc-text)] text-xs',
  'B': 'bg-[var(--gc-raised)] text-[var(--gc-text-2)] text-xs',
  'Lb': 'bg-[var(--gc-raised)] text-[var(--gc-text-2)] text-xs',
};

// Box Cricket: a no ball makes the next ball a free hit, and a free hit gives a one-run bonus
const BOX_BALLS: Record<string, string> = {
  '0': 'bg-[var(--gc-sunken)] text-[var(--gc-text-3)] border border-[var(--gc-border)]',
  '1': 'bg-[var(--gc-raised)] text-[var(--gc-text-2)]',
  '2': 'bg-[var(--gc-raised)] text-[var(--gc-text-2)]',
  '3': 'bg-[var(--gc-raised)] text-[var(--gc-text-2)]',
  '4': 'bg-[var(--gc-slate)] text-[var(--gc-text)]',
  '6': 'bg-[var(--gc-green)] text-[var(--gc-text)]',
  'W': 'bg-[var(--gc-live)] text-[var(--gc-text)]',
  'NB': 'bg-[var(--gc-rust)] text-[var(--gc-text)] text-xs',
  // Free hit balls — shown after NB
  'FH-0': 'bg-[var(--gc-plum)] text-[var(--gc-text)] text-xs',
  'FH-1': 'bg-[var(--gc-plum)] text-[var(--gc-text)] text-xs',
  'FH-2': 'bg-[var(--gc-plum)] text-[var(--gc-text)] text-xs',
  'FH-4': 'bg-[var(--gc-plum)] text-[var(--gc-text)] text-xs',
  'FH-6': 'bg-[var(--gc-plum-ink)] text-[var(--gc-bg)] text-xs',
};

// Text input — local state, push only on blur
function TextInput({ label, value, onBlur, placeholder = '' }: { label: string; value: string; onBlur: (v: string) => void; placeholder?: string }) {
  const [local, setLocal] = useState(value);
  useEffect(() => { setLocal(value); }, [value]);
  return (
  <div className="flex flex-col gap-1">
  <label className="text-[var(--gc-text-3)] text-xs">{label}</label>
  <input
  value={local}
  onChange={(e) => setLocal(e.target.value)}
  onBlur={() => onBlur(local)}
  placeholder={placeholder}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)]"
  />
  </div>
  );
}

// Number input — push immediately on change
function NumInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
  <div className="flex flex-col gap-1">
  <label className="text-[var(--gc-text-3)] text-xs">{label}</label>
  <input
  type="number"
  value={value ?? 0}
  onChange={(e) => onChange(+e.target.value)}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-2 text-sm text-[var(--gc-text)] text-center outline-none focus:border-[var(--gc-green)]"
  />
  </div>
  );
}

interface Props { matchId: string; matchTitle: string; teamHome?: string; teamAway?: string; }

// Accept a full YouTube URL (watch?v=, /live/, youtu.be, /shorts/) or a raw
// 11-char video id — return the id, or '' if nothing usable was typed.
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

// H:MM:SS clock — used for the absolute stream-epoch readout
export function fmtClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return (h > 0 ? `${h}:` : '') + `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

// Parse "H:MM:SS", "MM:SS", or plain seconds into total seconds
export function parseClockInput(input: string): number | null {
  const s = (input || '').trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) && n >= 0 && n <= 86400 ? n : null;
  }
  const parts = s.split(':').map((p) => p.trim());
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  const nums = parts.map(Number);
  if (parts.length === 2) {
    const [m, sec] = nums;
    if (sec >= 60) return null;
    const total = m * 60 + sec;
    return total <= 86400 ? total : null;
  }
  const [h, m, sec] = nums;
  if (m >= 60 || sec >= 60) return null;
  const total = h * 3600 + m * 60 + sec;
  return total <= 86400 ? total : null;
}

export default function ScoreControl({ matchId, matchTitle, teamHome, teamAway }: Props) {
  const score = useLiveScore(matchId);
  const socketRef = useScoreSocket(matchId);
  const [summaryReady, setSummaryReady] = useState(false);
  const [bowlerPrompt, setBowlerPrompt] = useState(false);
  const [pendingBowlerPrompt, setPendingBowlerPrompt] = useState(false);
  const [newBowlerName, setNewBowlerName] = useState('');
  const [batterPrompt, setBatterPrompt] = useState(false);
  const [dismissedSlot, setDismissedSlot] = useState<'batter1' | 'batter2'>('batter1');
  const [dismissedBatterLabel, setDismissedBatterLabel] = useState('');
  const [newBatterName, setNewBatterName] = useState('');
  const [matchOver, setMatchOver] = useState(false);
  const [ytVideoId, setYtVideoId] = useState('');
  const [activeStreamUrl, setActiveStreamUrl] = useState('');
  const streamStartRef = useRef<number | null>(null);
  const [streamStartSet, setStreamStartSet] = useState(false);
  const [streamAlreadyRunning, setStreamAlreadyRunning] = useState(false);
  const [streamEpochManual, setStreamEpochManual] = useState(false);
  const [epochHydrated, setEpochHydrated] = useState(false);
  const [ytProbeRunKey, setYtProbeRunKey] = useState<{ key: number; force: boolean } | null>(null);
  const ytAutoProbedRef = useRef(false);
  const ytProbeIframeRef = useRef<HTMLIFrameElement>(null);
  const [clockInput, setClockInput] = useState('');
  const [, setClockTick] = useState(0);
  const [endMatchPrompt, setEndMatchPrompt] = useState(false);
  const [endMatchTitle, setEndMatchTitle] = useState('');
  const [freeHit, setFreeHit] = useState(false);
  // Optimistic local name state for dropdowns
  const [localBatter1, setLocalBatter1] = useState('');
  const [localBatter2, setLocalBatter2] = useState('');
  const [localBowler, setLocalBowler] = useState('');
  useEffect(() => { if (score?.batter1Name) setLocalBatter1(score.batter1Name); }, [score?.batter1Name]);
  useEffect(() => { if (score?.batter2Name) setLocalBatter2(score.batter2Name); }, [score?.batter2Name]);
  useEffect(() => { if (score?.bowlerName) setLocalBowler(score.bowlerName); }, [score?.bowlerName]);
  // Track dismissed batters — persisted in localStorage per matchId
  const [dismissedBatters, setDismissedBatters] = useState<string[]>([]);

  // ── Opener + Bowler selection before 1st ball of each inning ──
  const [openerStep, setOpenerStep] = useState<'select' | 'playing'>('select');
  const [opener1, setOpener1] = useState('');
  const [opener2, setOpener2] = useState('');
  const [openingBowler, setOpeningBowler] = useState('');
  const [inning2OpenerStep, setInning2OpenerStep] = useState<'select' | 'playing'>('playing');
  const [inning2Opener1, setInning2Opener1] = useState('');
  const [inning2Opener2, setInning2Opener2] = useState('');
  const [inning2Bowler, setInning2Bowler] = useState('');

  // ── Setup wizard state ──
  // step: 'toss' | 'playing11' | 'playing' — shown only when score is fresh
  const [setupStep, setSetupStep] = useState<'toss' | 'playing11' | 'playing'>('toss');
  const [tossWinner, setTossWinner] = useState('');
  const [tossBatFirst, setTossBatFirst] = useState('');
  // Customizable row-based playing XI sheets (max 11 players each)
  const [p11Home, setP11Home] = useState<string[]>(['', '', '']);
  const [p11Away, setP11Away] = useState<string[]>(['', '', '']);
  // parsed lists
  const [homeSquad, setHomeSquad] = useState<string[]>([]);
  const [awaySquad, setAwaySquad] = useState<string[]>([]);
  // track which team is batting in inning 1
  const [battingTeamInning1, setBattingTeamInning1] = useState('');
  // true when squads were already saved to DB for this match — skip playing11 step
  const [squadsAlreadySaved, setSquadsAlreadySaved] = useState(false);

  const uiCacheHydrated = useRef(false);
  const uiStorageKey = `gc:scorer-ui:${matchId}`;

  // Restore persisted scorer UI state when returning from /home or refreshing
  useEffect(() => {
    uiCacheHydrated.current = false;
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem(uiStorageKey) : null;
      if (raw) {
        const saved = JSON.parse(raw);
        if (Array.isArray(saved.dismissedBatters)) setDismissedBatters(saved.dismissedBatters);
        if (saved.openerStep === 'select' || saved.openerStep === 'playing') setOpenerStep(saved.openerStep);
        if (saved.inning2OpenerStep === 'select' || saved.inning2OpenerStep === 'playing') setInning2OpenerStep(saved.inning2OpenerStep);
        if (saved.setupStep === 'toss' || saved.setupStep === 'playing11' || saved.setupStep === 'playing') setSetupStep(saved.setupStep);
        if (typeof saved.tossWinner === 'string') setTossWinner(saved.tossWinner);
        if (typeof saved.tossBatFirst === 'string') setTossBatFirst(saved.tossBatFirst);
        if (typeof saved.battingTeamInning1 === 'string') setBattingTeamInning1(saved.battingTeamInning1);
        if (typeof saved.ytVideoId === 'string') setYtVideoId(saved.ytVideoId);
      }
    } catch {}
    uiCacheHydrated.current = true;
  }, [uiStorageKey]);

  // Save scorer UI state on change so leaving to /home never resets progress
  useEffect(() => {
    if (!uiCacheHydrated.current || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(uiStorageKey, JSON.stringify({
        dismissedBatters,
        openerStep,
        inning2OpenerStep,
        setupStep,
        tossWinner,
        tossBatFirst,
        battingTeamInning1,
        ytVideoId,
      }));
    } catch {}
  }, [uiStorageKey, dismissedBatters, openerStep, inning2OpenerStep, setupStep, tossWinner, tossBatFirst, battingTeamInning1, ytVideoId]);

  const { token } = useAuthStore();

  // Load squads & active YouTube stream URL in parallel on mount
  useEffect(() => {
    const apiBase = process.env.NEXT_PUBLIC_API_URL || '';
    Promise.all([
      fetch(`${apiBase}/api/matches/${matchId}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(`${apiBase}/api/streams/${matchId}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([m, streamsData]) => {
      if (m) {
        if (m.home_squad?.length) {
          setHomeSquad(m.home_squad);
          setP11Home(m.home_squad.slice(0, MAX_TEAM_PLAYERS));
        }
        if (m.away_squad?.length) {
          setAwaySquad(m.away_squad);
          setP11Away(m.away_squad.slice(0, MAX_TEAM_PLAYERS));
        }
        if (m.home_squad?.length || m.away_squad?.length) {
          setSquadsAlreadySaved(true);
          if (m.live_score && isMeaningfulScore(m.live_score)) {
            setSetupStep('playing');
          }
        }
        if (m.live_score && isMeaningfulScore(m.live_score)) {
          setSetupStep('playing');
          if (m.live_score.batter1Name) setOpenerStep('playing');
        }
      }
      if (Array.isArray(streamsData)) {
        const ytStream = streamsData.find((s: any) => typeof s?.hls_url === 'string' && /youtube\.com|youtu\.be/i.test(s.hls_url));
        if (ytStream?.hls_url) {
          setActiveStreamUrl(ytStream.hls_url);
          const id = parseYtVideoId(ytStream.hls_url);
          if (id) setYtVideoId((prev) => prev || id);
        }
      }
    }).catch(() => {});
  }, [matchId]);

  const isBoxCricket = isBoxCricketType(score?.matchType ?? '');

  // Free hit state score se sync rakho — reload / matchType switch / kisi aur
  // device ke push pe bhi sahi raho. Aakhri ball NB thi to free hit, warna nahi.
  // (addBall apni jagah turant setFreeHit karta hai, ye convergence ka net hai)
  useEffect(() => {
    if (!score) return;
    const last = score.lastBalls[score.lastBalls.length - 1];
    setFreeHit(!!last && isBoxCricketType(score.matchType) && isNoBallBall(last));
    if (isMeaningfulScore(score)) {
      setSetupStep('playing');
      if (score.batter1Name) setOpenerStep('playing');
    }
  }, [score]);

  // Is this a fresh match (no balls bowled yet)?
  const isFresh = !!score && !isMeaningfulScore(score);

  // battingSquad = home squad if batting team matches teamHome, else away squad
  // Use score.battingTeam directly — no dependency on battingTeamInning1
  const battingSquad = score?.battingTeam === teamHome ? homeSquad
  : score?.battingTeam === teamAway ? awaySquad
  : homeSquad.length ? homeSquad : awaySquad;
  const bowlingSquad = score?.battingTeam === teamHome ? awaySquad
  : score?.battingTeam === teamAway ? homeSquad
  : awaySquad.length ? awaySquad : homeSquad;

  useEffect(() => {
  const socket = socketRef.current;
  if (!socket) return;
  const handler = () => setSummaryReady(true);
  socket.on('highlight:summary', handler);
  return () => { socket.off('highlight:summary', handler); };
  }, [socketRef.current]);

  // ── Stream epoch sync — persisted per-URL server-side (Redis) ──
  // Marking once per feed; a new match on the same feed never re-zeros it.
  const [streamEpochUrl, setStreamEpochUrl] = useState('');
  const [startWarn, setStartWarn] = useState(false);
  const [syncDelaySec, setSyncDelaySec] = useState(20);
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;
    const epochHandler = (e: { epochMs?: number | null; url?: string; alreadyRunning?: boolean; delaySec?: number; manual?: boolean }) => {
      if (typeof e?.delaySec === 'number') setSyncDelaySec(e.delaySec);
      setEpochHydrated(true);
      setStreamEpochManual(Boolean(e?.manual));
      if (e && typeof e.epochMs === 'number') {
        streamStartRef.current = e.epochMs;
        setStreamStartSet(true);
        setStreamAlreadyRunning(!!e.alreadyRunning);
        setStartWarn(false);
      } else {
        streamStartRef.current = null;
        setStreamStartSet(false);
        setStreamAlreadyRunning(false);
        setStartWarn(false);
      }
      if (e?.url) setStreamEpochUrl(e.url);
    };
    const onConnect = () => socket.emit('stream:epoch:get', { matchId });
    socket.on('stream:epoch', epochHandler);
    socket.on('connect', onConnect);
    if (socket.connected) socket.emit('stream:epoch:get', { matchId });
    return () => {
      socket.off('stream:epoch', epochHandler);
      socket.off('connect', onConnect);
    };
  }, [socketRef.current, matchId]);

  const probeVideoId = parseYtVideoId(activeStreamUrl || streamEpochUrl || ytVideoId);
  const probeStreamUrl = activeStreamUrl || streamEpochUrl || (probeVideoId ? `https://www.youtube.com/watch?v=${probeVideoId}` : '');

  // Auto-probe the real YouTube stream elapsed time once when admin opens scorer
  // and server epoch is missing or looks near 0:00 (e.g. live stream already at 1hr+).
  useEffect(() => {
    if (!epochHydrated || !probeVideoId || ytAutoProbedRef.current) return;
    const currentElapsed = streamStartRef.current !== null ? Math.floor((Date.now() - streamStartRef.current) / 1000) : null;
    const needsCalibration = currentElapsed === null || (!streamEpochManual && currentElapsed < 30);
    if (needsCalibration) {
      ytAutoProbedRef.current = true;
      setYtProbeRunKey({ key: Date.now(), force: false });
    }
  }, [epochHydrated, probeVideoId, streamEpochManual]);

  // Ephemeral muted YT iframe probe: reads real DVR duration/currentTime, calibrates server epoch, then unmounts.
  useEffect(() => {
    if (!ytProbeRunKey || !probeVideoId) return;
    let done = false;
    let latestCur: number | null = null;
    let latestDur: number | null = null;

    const sendProbeHandshake = () => {
      const win = ytProbeIframeRef.current?.contentWindow;
      if (!win) return;
      try { win.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); } catch {}
      try { win.postMessage('{"event":"listening"}', '*'); } catch {}
      try { win.postMessage(JSON.stringify({ event: 'command', func: 'getDuration', args: [] }), '*'); } catch {}
      try { win.postMessage(JSON.stringify({ event: 'command', func: 'getCurrentTime', args: [] }), '*'); } catch {}
    };

    const finishProbe = () => {
      if (done) return;
      const eff = latestDur !== null && latestDur > (latestCur ?? 0) && latestDur <= 86400
        ? latestDur
        : latestCur;
      if (typeof eff === 'number' && Number.isFinite(eff) && eff >= 2) {
        done = true;
        socketRef.current?.emit('stream:time:report', {
          matchId,
          ytSeconds: typeof latestCur === 'number' && Number.isFinite(latestCur) ? latestCur : eff,
          duration: latestDur ?? undefined,
          url: probeStreamUrl,
          force: ytProbeRunKey.force,
        });
        setYtProbeRunKey(null);
      }
    };

    const onMsg = (e: MessageEvent) => {
      if (!ytProbeIframeRef.current || e.source !== ytProbeIframeRef.current.contentWindow) return;
      let d: any = e.data;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch { return; } }
      if (!d || typeof d !== 'object') return;
      const info = d.info || (d.event === 'infoDelivery' ? d.info : null);
      if (typeof info?.duration === 'number' && Number.isFinite(info.duration) && info.duration > 0) {
        latestDur = info.duration;
      }
      const cur = info?.currentTime ?? d.currentTime;
      if (typeof cur === 'number' && Number.isFinite(cur) && cur >= 0) {
        latestCur = cur;
      }
      if ((latestDur !== null && latestDur > 15) || (latestCur !== null && latestCur >= 5)) {
        finishProbe();
      }
    };

    window.addEventListener('message', onMsg);
    const poll = setInterval(sendProbeHandshake, 1200);
    const t0 = setTimeout(sendProbeHandshake, 600);
    const maxTimeout = setTimeout(() => {
      finishProbe();
      setYtProbeRunKey(null);
    }, 7000);

    return () => {
      window.removeEventListener('message', onMsg);
      clearInterval(poll);
      clearTimeout(t0);
      clearTimeout(maxTimeout);
    };
  }, [ytProbeRunKey, probeVideoId, probeStreamUrl, matchId, socketRef]);

  // Live absolute stream clock (ticks every second while an epoch runs)
  useEffect(() => {
  if (!streamStartSet) return;
  const t = setInterval(() => setClockTick((x) => x + 1), 1000);
  return () => clearInterval(t);
  }, [streamStartSet]);
  const streamClock = streamStartRef.current !== null ? Math.max(0, Math.floor((Date.now() - streamStartRef.current) / 1000)) : null;

  // Sync matchOver from socket score on mount/reconnect
  useEffect(() => {
  if (!score) return;
  // Reset matchOver when score is reset (inning 1, fresh state)
  if (score.inning === 1 && score.runs === 0 && score.wickets === 0 && score.overs === 0) {
  setMatchOver(false);
  return;
  }
  if (score.inning === 2 && (score.wickets >= 10 || score.overs >= score.totalOvers)) {
  setMatchOver(true);
  } else {
  // inning 2 is active but not over yet — make sure matchOver is false
  setMatchOver(false);
  }
  }, [score?.inning, score?.wickets, score?.overs, score?.totalOvers]);

  function emitHighlight(type: '4' | '6' | 'W' | 'NB' | 'WD', batter: string) {
  // Edge case #1 — warn when scoring a boundary without marking stream start:
  // ytSeconds lands at 0 and the clip becomes useless until edited
  if (streamStartRef.current === null) setStartWarn(true);
  const ytSeconds = streamStartRef.current !== null ? Math.floor((Date.now() - streamStartRef.current) / 1000) : 0;
  const label = type === 'W' ? `Wicket! ${batter}`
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
  ytVideoId: parseYtVideoId(ytVideoId) || '',
  ytSeconds,
  batter: type === 'W' || type === '6' || type === '4' ? batter : '',
  created_at: new Date().toISOString(),
  },
  });
  }

  const undoStack = useRef<MatchScore[]>([]);
  const [undoCount, setUndoCount] = useState(0);

  function push(updated: MatchScore, snapshot?: MatchScore) {
    if (!matchId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(matchId)) {
      console.error('ScoreControl push - invalid matchId:', matchId);
      return;
    }
    if (snapshot) {
      undoStack.current.push(structuredClone(snapshot));
      if (undoStack.current.length > 30) undoStack.current.shift();
      setUndoCount(undoStack.current.length);
    }
    // Optimistically save to localStorage and notify mounted score hooks right away
    // so navigating away to /home and coming back never loses the latest ball.
    const stamped: MatchScore = { ...updated, seq: (updated.seq ?? 0) + 1 };
    writeCachedScore(matchId, stamped);
    const clientEventId = (typeof crypto !== 'undefined' && 'randomUUID' in crypto) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    socketRef.current?.emit('score:update', { matchId, score: { ...stamped, clientEventId } });
  }

  function undoLastBall() {
    const prev = undoStack.current.pop();
    if (!prev) return;
    setUndoCount(undoStack.current.length);
    setFreeHit(false);
    setBatterPrompt(false);
    setBowlerPrompt(false);
    setPendingBowlerPrompt(false);
    setDismissedBatterLabel('');
    setMatchOver(false);
    writeCachedScore(matchId, prev);
    socketRef.current?.emit('score:update', { matchId, score: prev });
  }

  function field(key: keyof MatchScore, value: any) {
  if (!score) return;
  push({ ...score, [key]: value });
  }

  function finishBatterPrompt(nextName?: string) {
    if (nextName && score) {
      const trimmed = nextName.trim();
      if (trimmed) {
        const patch =
          dismissedSlot === 'batter2'
            ? { batter2Name: trimmed, batter2Runs: 0, batter2Balls: 0, batter2Fours: 0, batter2Sixes: 0 }
            : { batter1Name: trimmed, batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0 };
        push({ ...score, ...patch });
      }
    }
    setNewBatterName('');
    setDismissedBatterLabel('');
    setBatterPrompt(false);
    // If wicket happened on the final ball of the over, ask for the next bowler AFTER new batter is chosen.
    if (pendingBowlerPrompt) {
      setPendingBowlerPrompt(false);
      setBowlerPrompt(true);
    }
  }

  function addBall(ball: string) {
    if (!score || matchOver) return;
    if (batterPrompt || bowlerPrompt) return;

    const prev = structuredClone(score);
    const outcome = applyBall(score, ball, { box: isBoxCricket, freeHit });

    push(outcome.updated, prev);
    setFreeHit(outcome.freeHitNext);

    const dismissedPlayer = outcome.dismissedName;
    if (dismissedPlayer) {
      setDismissedBatters(prevList => prevList.includes(dismissedPlayer) ? prevList : [...prevList, dismissedPlayer]);
    }

    if (outcome.inningSwitched) {
      setDismissedBatters([]);
      setInning2OpenerStep('select');
      setInning2Opener1(''); setInning2Opener2(''); setInning2Bowler('');
      setBatterPrompt(false);
      setBowlerPrompt(false);
      setPendingBowlerPrompt(false);
    } else if (outcome.matchOver) {
      setMatchOver(true);
      setBatterPrompt(false);
      setBowlerPrompt(false);
      setPendingBowlerPrompt(false);
    } else if (outcome.wicketFell) {
      // ONLY show the new-batter prompt for the player who actually got out.
      // If the over also ended on this wicket ball, queue the bowler prompt for right after.
      setDismissedSlot(outcome.dismissedSlot || 'batter1');
      setDismissedBatterLabel(dismissedPlayer);
      setNewBatterName('');
      setBatterPrompt(true);
      setBowlerPrompt(false);
      setPendingBowlerPrompt(outcome.overComplete);
    } else if (outcome.overComplete) {
      // Normal over end — ONLY prompt for the next bowler.
      setNewBowlerName('');
      setBowlerPrompt(true);
      setBatterPrompt(false);
      setPendingBowlerPrompt(false);
    }

    if (outcome.highlight) {
      emitHighlight(outcome.highlight, score.batter1Name || 'Batter');
    }
  }

  if (!score) return (
  <div className="flex justify-center py-10">
  <div className="w-6 h-6 border-2 border-[var(--gc-border)] border-t-[var(--gc-green)] rounded-full animate-spin" />
  </div>
  );

  // ── 1st Inning opener + bowler selection ──
  const showOpenerSelect =
  setupStep === 'playing' &&
  score.inning === 1 &&
  openerStep === 'select' &&
  !score.batter1Name &&
  !!score.battingTeam;

  if (showOpenerSelect) {
  const batSquad = score.battingTeam === teamHome ? homeSquad : score.battingTeam === teamAway ? awaySquad : [];
  const bowlSquad = score.battingTeam === teamHome ? awaySquad : score.battingTeam === teamAway ? homeSquad : [];
  const canStart = opener1 && opener2 && opener1 !== opener2 && openingBowler;
  return (
  <div className="flex flex-col gap-4">
  <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-5 flex flex-col gap-4">
  <div className="flex flex-col gap-1">
  <span className="gc-h3 text-[var(--gc-text)]">Openers and opening bowler</span>
  <span className="text-[var(--gc-text-3)] text-xs">{score.battingTeam} batting. Choose two openers and the opening bowler.</span>
  </div>
  <div className="flex flex-col gap-1.5">
  <label className="text-[var(--gc-green-ink)] text-xs font-semibold">Opener 1 (On Strike)</label>
  {batSquad.length > 0 ? (
  <select value={opener1} onChange={e => setOpener1(e.target.value)}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]">
  <option value="">-- Select --</option>
  {batSquad.filter(p => p !== opener2).map((p, i) => <option key={i} value={p}>{p}</option>)}
  </select>
  ) : (
  <input value={opener1} onChange={e => setOpener1(e.target.value)} placeholder="Opener 1 naam..."
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)]" />
  )}
  </div>
  <div className="flex flex-col gap-1.5">
  <label className="text-[var(--gc-text-2)] text-xs font-semibold">Opener 2 (Non-striker)</label>
  {batSquad.length > 0 ? (
  <select value={opener2} onChange={e => setOpener2(e.target.value)}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]">
  <option value="">-- Select --</option>
  {batSquad.filter(p => p !== opener1).map((p, i) => <option key={i} value={p}>{p}</option>)}
  </select>
  ) : (
  <input value={opener2} onChange={e => setOpener2(e.target.value)} placeholder="Opener 2 naam..."
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)]" />
  )}
  </div>
  <div className="flex flex-col gap-1.5">
  <label className="text-[var(--gc-live-ink)] text-xs font-semibold">Opening Bowler</label>
  {bowlSquad.length > 0 ? (
  <select value={openingBowler} onChange={e => setOpeningBowler(e.target.value)}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-live)]">
  <option value="">-- Select --</option>
  {bowlSquad.map((p, i) => <option key={i} value={p}>{p}</option>)}
  </select>
  ) : (
  <input value={openingBowler} onChange={e => setOpeningBowler(e.target.value)} placeholder="Bowler naam..."
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-live)] placeholder-[var(--gc-text-3)]" />
  )}
  </div>
  <button disabled={!canStart}
  onClick={() => {
  push({ ...score, batter1Name: opener1, batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0, batter2Name: opener2, batter2Runs: 0, batter2Balls: 0, batter2Fours: 0, batter2Sixes: 0, bowlerName: openingBowler, bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0 });
  setOpenerStep('playing');
  }}
  className="w-full py-3 rounded-2xl bg-[var(--gc-green)] disabled:opacity-40 text-[var(--gc-text)] font-bold text-sm  transition-all hover:brightness-110">
  Start the match
  </button>
  </div>
  </div>
  );
  }

  // ── 2nd Inning opener + bowler selection ──
  const showInning2Select =
  score.inning === 2 &&
  inning2OpenerStep === 'select' &&
  !score.batter1Name &&
  !!score.battingTeam;

  if (showInning2Select) {
  const batSquad2 = score.battingTeam === teamHome ? homeSquad : score.battingTeam === teamAway ? awaySquad : [];
  const bowlSquad2 = score.battingTeam === teamHome ? awaySquad : score.battingTeam === teamAway ? homeSquad : [];
  const canStart2 = inning2Opener1 && inning2Opener2 && inning2Opener1 !== inning2Opener2 && inning2Bowler;
  return (
  <div className="flex flex-col gap-4">
  <div className="bg-[var(--gc-slate-tint)] border border-[var(--gc-border)] rounded-2xl px-4 py-3 flex items-center gap-2">
  <span className="text-[var(--gc-slate-ink)] font-bold text-sm">2nd Inning!</span>
  <span className="text-[var(--gc-text-2)] text-xs">{score.battingTeam} need {score.target} runs</span>
  </div>
  <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-5 flex flex-col gap-4">
  <div className="flex flex-col gap-1">
  <span className="gc-h3 text-[var(--gc-text)]">🏏 2nd Inning Openers &amp; Bowler</span>
  <span className="text-[var(--gc-text-3)] text-xs">{score.battingTeam} batting. Choose the openers and the bowler.</span>
  </div>
  <div className="flex flex-col gap-1.5">
  <label className="text-[var(--gc-green-ink)] text-xs font-semibold">Opener 1 (On Strike)</label>
  {batSquad2.length > 0 ? (
  <select value={inning2Opener1} onChange={e => setInning2Opener1(e.target.value)}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]">
  <option value="">-- Select --</option>
  {batSquad2.filter(p => p !== inning2Opener2).map((p, i) => <option key={i} value={p}>{p}</option>)}
  </select>
  ) : (
  <input value={inning2Opener1} onChange={e => setInning2Opener1(e.target.value)} placeholder="Opener 1 naam..."
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)]" />
  )}
  </div>
  <div className="flex flex-col gap-1.5">
  <label className="text-[var(--gc-text-2)] text-xs font-semibold">Opener 2 (Non-striker)</label>
  {batSquad2.length > 0 ? (
  <select value={inning2Opener2} onChange={e => setInning2Opener2(e.target.value)}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]">
  <option value="">-- Select --</option>
  {batSquad2.filter(p => p !== inning2Opener1).map((p, i) => <option key={i} value={p}>{p}</option>)}
  </select>
  ) : (
  <input value={inning2Opener2} onChange={e => setInning2Opener2(e.target.value)} placeholder="Opener 2 naam..."
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)]" />
  )}
  </div>
  <div className="flex flex-col gap-1.5">
  <label className="text-[var(--gc-live-ink)] text-xs font-semibold">Opening Bowler</label>
  {bowlSquad2.length > 0 ? (
  <select value={inning2Bowler} onChange={e => setInning2Bowler(e.target.value)}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-live)]">
  <option value="">-- Select --</option>
  {bowlSquad2.map((p, i) => <option key={i} value={p}>{p}</option>)}
  </select>
  ) : (
  <input value={inning2Bowler} onChange={e => setInning2Bowler(e.target.value)} placeholder="Bowler naam..."
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-live)] placeholder-[var(--gc-text-3)]" />
  )}
  </div>
  <button disabled={!canStart2}
  onClick={() => {
  push({ ...score, batter1Name: inning2Opener1, batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0, batter2Name: inning2Opener2, batter2Runs: 0, batter2Balls: 0, batter2Fours: 0, batter2Sixes: 0, bowlerName: inning2Bowler, bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0 });
  setInning2OpenerStep('playing');
  }}
  className="w-full py-3 rounded-2xl bg-[var(--gc-brand)] disabled:opacity-40 text-[var(--gc-text)] font-bold text-sm transition-all hover:bg-[var(--gc-brand-press)]">
  Start the second innings
  </button>
  </div>
  </div>
  );
  }

  // ── SETUP WIZARD — show only on fresh match ──
  if (isFresh && setupStep !== 'playing') {
  const t1 = teamHome || 'Team A';
  const t2 = teamAway || 'Team B';

  // Step 1: Toss
  if (setupStep === 'toss') return (
  <div className="flex flex-col gap-4">
  <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-5 flex flex-col gap-4">
  <div className="flex flex-col gap-1">
  <span className="gc-h3 text-[var(--gc-text)]">Toss — Kaun jeeta?</span>
  <span className="text-[var(--gc-text-3)] text-xs">Choose the toss winner first</span>
  </div>
  <div className="grid grid-cols-1 xs:grid-cols-2 gap-3">
  {[t1, t2].map(t => (
  <button key={t} onClick={() => setTossWinner(t)}
  className={`py-4 rounded-2xl font-bold text-sm border transition-all ${
  tossWinner === t
  ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]'
  : 'bg-[var(--gc-glass-field)] border-[var(--gc-glass-line)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
  }`}>
  {t}
  </button>
  ))}
  </div>
  {tossWinner && (
  <>
  <div className="flex flex-col gap-1">
  <span className="text-[var(--gc-text-2)] text-sm">{tossWinner} chose:</span>
  </div>
  <div className="grid grid-cols-1 xs:grid-cols-2 gap-3">
  {['Batting', 'Bowling'].map(choice => (
  <button key={choice} onClick={() => setTossBatFirst(choice === 'Batting' ? tossWinner : (tossWinner === t1 ? t2 : t1))}
  className={`py-4 rounded-2xl font-bold text-sm border transition-all ${
  tossBatFirst === (choice === 'Batting' ? tossWinner : (tossWinner === t1 ? t2 : t1))
  ? 'bg-[var(--gc-green-tint)] border-[var(--gc-green)] text-[var(--gc-green-ink)]'
  : 'bg-[var(--gc-glass-field)] border-[var(--gc-glass-line)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
  }`}>
  {choice} First
  </button>
  ))}
  </div>
  </>
  )}
  {tossBatFirst && (
  <button
  onClick={() => {
  // If squads already saved in DB, skip playing11 step
  if (squadsAlreadySaved) {
  const bowlFirst = tossBatFirst === t1 ? t2 : t1;
  push({ ...score, battingTeam: tossBatFirst, bowlingTeam: bowlFirst, tossInfo: `${tossWinner} won toss, chose to ${tossBatFirst === tossWinner ? 'bat' : 'bowl'} first` });
  setBattingTeamInning1(tossBatFirst);
  setSetupStep('playing');
  } else {
  setSetupStep('playing11');
  }
  }}
  className="w-full py-3 rounded-2xl bg-[var(--gc-green)] text-[var(--gc-text)] font-bold text-sm  transition-all hover:brightness-110">
  {squadsAlreadySaved ? 'Start the match' : 'Next → Playing 11'}
  </button>
  )}
  </div>
  {/* Skip option */}
  <button onClick={() => {
  setSetupStep('playing');
  if (tossBatFirst) {
  const bowlFirst = tossBatFirst === t1 ? t2 : t1;
  push({ ...score, battingTeam: tossBatFirst, bowlingTeam: bowlFirst, tossInfo: `${tossWinner} won toss, chose to ${tossBatFirst === tossWinner ? 'bat' : 'bowl'} first` });
  setBattingTeamInning1(tossBatFirst);
  }
  }} className="text-[var(--gc-text-3)] text-xs text-center hover:text-[var(--gc-text-2)] transition-colors">
  Skip setup → Manual mode
  </button>
  </div>
  );

  // Step 2: Playing 11 (row-based sheet, max 11 players per team — NO comma separation)
  if (setupStep === 'playing11') {
  const batFirst = tossBatFirst || t1;
  const bowlFirst = batFirst === t1 ? t2 : t1;
  return (
  <div className="flex flex-col gap-4">
  <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-5 flex flex-col gap-4">
  <div className="flex flex-col gap-1">
  <span className="gc-h3 text-[var(--gc-text)]">Playing XI Sheet</span>
  <span className="text-[var(--gc-text-3)] text-xs">Add player rows as needed (max {MAX_TEAM_PLAYERS} per team — works for 4v4, 6v6, or 11v11).</span>
  </div>
  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
  <PlayerSheet
  label={`${batFirst} (Bat First)`}
  accent="green"
  players={p11Home}
  onChange={setP11Home}
  maxPlayers={MAX_TEAM_PLAYERS}
  />
  <PlayerSheet
  label={`${bowlFirst} (Bowl First)`}
  accent="slate"
  players={p11Away}
  onChange={setP11Away}
  maxPlayers={MAX_TEAM_PLAYERS}
  />
  </div>
  <button
  onClick={() => {
  const squad1 = p11Home.map(s => s.trim()).filter(Boolean).slice(0, MAX_TEAM_PLAYERS);
  const squad2 = p11Away.map(s => s.trim()).filter(Boolean).slice(0, MAX_TEAM_PLAYERS);
  setHomeSquad(squad1);
  setAwaySquad(squad2);
  setBattingTeamInning1(batFirst);
  setSquadsAlreadySaved(true);
  apiFetch(`/api/matches/${matchId}/squad`, {
  method: 'PATCH',
  body: JSON.stringify({ home_squad: squad1, away_squad: squad2 }),
  }, token ?? undefined).catch(() => {});
  push({
  ...score,
  battingTeam: batFirst,
  bowlingTeam: bowlFirst,
  tossInfo: `${tossWinner} won toss, chose to ${tossBatFirst === tossWinner ? 'bat' : 'bowl'} first`,
  });
  setSetupStep('playing');
  }}
  className="w-full py-3 rounded-2xl bg-[var(--gc-green)] text-[var(--gc-text)] font-bold text-sm transition-all hover:brightness-110">
  Start the match
  </button>
  </div>
  <button onClick={() => {
  setBattingTeamInning1(batFirst);
  push({ ...score, battingTeam: batFirst, bowlingTeam: bowlFirst, tossInfo: `${tossWinner} won toss, chose to ${tossBatFirst === tossWinner ? 'bat' : 'bowl'} first` });
  setSetupStep('playing');
  }} className="text-[var(--gc-text-3)] text-xs text-center hover:text-[var(--gc-text-2)] transition-colors">
  Skip Playing 11 → Start without list
  </button>
  </div>
  );
  }
  }

  return (
  <div className="flex flex-col gap-4">

  {/* Targeted prompt: ONLY new batter on a wicket */}
  {batterPrompt && score && (
  <div className="bg-[var(--gc-surface)] border border-[var(--gc-live)]/40 rounded-2xl p-4 flex flex-col gap-3">
    <div className="flex items-center justify-between gap-2">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[.08em] text-[var(--gc-live-ink)]">
          Wicket{dismissedBatterLabel ? ` · Out: ${dismissedBatterLabel}` : ''}
        </p>
        <p className="text-[var(--gc-text)] font-semibold text-sm">
          Choose new batter{pendingBowlerPrompt ? ' (next bowler after this)' : ''}
        </p>
      </div>
      <button type="button" onClick={() => finishBatterPrompt()} className="text-xs text-[var(--gc-text-3)] hover:text-[var(--gc-text)] px-2 py-1 rounded-lg">Skip</button>
    </div>
    {battingSquad.length > 0 && (
      <div className="flex flex-wrap gap-2">
        {battingSquad.filter(p => !dismissedBatters.includes(p) && p !== (dismissedSlot === 'batter2' ? score.batter1Name : score.batter2Name)).map((player, i) => (
          <button key={`batter-${i}-${player}`} type="button"
            onClick={() => finishBatterPrompt(player)}
            className="px-3 py-2 rounded-xl bg-[var(--gc-raised)] hover:bg-[var(--gc-green-tint)] border border-[var(--gc-border)] hover:border-[var(--gc-green)] text-[var(--gc-text)] text-sm font-medium transition-all">
            {player}
          </button>
        ))}
      </div>
    )}
    <div className="flex gap-2">
      <input value={newBatterName} onChange={e => setNewBatterName(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && newBatterName.trim()) finishBatterPrompt(newBatterName); }}
        placeholder="Or type new batter name"
        className="flex-1 bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-[var(--gc-text)] text-sm outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)]" />
      <button type="button" disabled={!newBatterName.trim()}
        onClick={() => finishBatterPrompt(newBatterName)}
        className="px-4 py-2 rounded-xl bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] disabled:opacity-40 text-[var(--gc-text)] text-sm font-semibold">Set</button>
    </div>
  </div>
  )}

  {/* 2nd Inning Start Banner */}
  {score.inning === 2 && score.runs === 0 && score.wickets === 0 && score.overs === 0 && (
  <div className="bg-[var(--gc-slate-tint)] border border-[var(--gc-border)] rounded-2xl px-4 py-3 flex items-center gap-2">
  <span className="text-[var(--gc-slate-ink)] font-bold text-sm">2nd Inning Start!</span>
  <span className="text-[var(--gc-text-2)] text-xs">{score.battingTeam} need {score.target} runs</span>
  </div>
  )}

  {/* Match Over Banner */}
  {matchOver && (
  <div className="bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)] rounded-2xl px-4 py-3 flex items-center gap-2">
  <span className="text-[var(--gc-ochre-ink)] font-bold text-sm">Match Over!</span>
  <span className="text-[var(--gc-text-2)] text-xs">
  {score.target && score.runs >= score.target
  ? `${score.battingTeam} won by ${10 - score.wickets} wickets`
  : score.wickets >= 10
  ? `${score.bowlingTeam} won by ${(score.target ?? 0) - score.runs - 1} runs (All out)`
  : `${score.bowlingTeam} won by ${(score.target ?? 0) - score.runs - 1} runs (${score.totalOvers} overs)`
  }
  </span>
  </div>
  )}

  {/* Targeted prompt: ONLY next bowler when over completes (never stacked with batter prompt) */}
  {!batterPrompt && bowlerPrompt && score && (
  <div className="bg-[var(--gc-surface)] border border-[var(--gc-brand)]/40 rounded-2xl p-4 flex flex-col gap-3">
    <div className="flex items-center justify-between gap-2">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[.08em] text-[var(--gc-text-3)]">Over complete</p>
        <p className="text-[var(--gc-text)] font-semibold text-sm">Next bowler</p>
      </div>
      <button type="button" onClick={() => { setBowlerPrompt(false); setNewBowlerName(''); }} className="text-xs text-[var(--gc-text-3)] hover:text-[var(--gc-text)] px-2 py-1 rounded-lg">Skip</button>
    </div>
    {bowlingSquad.length > 0 && (
      <div className="flex flex-wrap gap-2">
        {bowlingSquad.filter(p => p !== score.bowlerName).map((player, i) => (
          <button key={`bowler-${i}-${player}`} type="button"
            onClick={() => { push({ ...score, bowlerName: player, bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0 }); setBowlerPrompt(false); setNewBowlerName(''); }}
            className="px-3 py-2 rounded-xl bg-[var(--gc-raised)] hover:bg-[var(--gc-slate-tint)] border border-[var(--gc-border)] hover:border-[var(--gc-slate)] text-[var(--gc-text)] text-sm font-medium transition-all">
            {player}
          </button>
        ))}
      </div>
    )}
    <div className="flex gap-2">
      <input value={newBowlerName} onChange={e => setNewBowlerName(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && newBowlerName.trim()) { push({ ...score, bowlerName: newBowlerName.trim(), bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0 }); setNewBowlerName(''); setBowlerPrompt(false); } }}
        placeholder="Or type bowler name"
        className="flex-1 bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-[var(--gc-text)] text-sm outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)]" />
      <button type="button" disabled={!newBowlerName.trim()}
        onClick={() => { if (!newBowlerName.trim()) return; push({ ...score, bowlerName: newBowlerName.trim(), bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0 }); setNewBowlerName(''); setBowlerPrompt(false); }}
        className="px-4 py-2 rounded-xl bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] disabled:opacity-40 text-[var(--gc-text)] text-sm font-semibold">Set</button>
    </div>
  </div>
  )}

  {/* End Match Modal */}
  {endMatchPrompt && (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80  p-4">
  <div className="bg-[var(--gc-raised)] border border-[var(--gc-border)] rounded-2xl p-6 flex flex-col gap-4 w-full max-w-sm shadow-2xl">
  <div className="flex flex-col gap-1">
  <span className="gc-h3 text-[var(--gc-text)]">End Match & Save Highlights</span>
  <span className="text-[var(--gc-text-2)] text-sm">The score and all highlights for this match will be saved, then the score resets for the next match.</span>
  </div>
  <div className="flex flex-col gap-1.5">
  <label className="text-[var(--gc-text-3)] text-xs">Match name (shown in the summary)</label>
  <input
  autoFocus
  value={endMatchTitle}
  onChange={(e) => setEndMatchTitle(e.target.value)}
  placeholder={matchTitle}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-4 py-2.5 text-[var(--gc-text)] text-sm outline-none focus:border-[var(--gc-brand)] placeholder-[var(--gc-text-3)]"
  />
  </div>
  <div className="flex gap-2">
  <button
  onClick={() => {
  setSummaryReady(false);
  clearCachedScore(matchId);
  setDismissedBatters([]);
  setBatterPrompt(false);
  setBowlerPrompt(false);
  setPendingBowlerPrompt(false);
  setSetupStep('toss');
  setOpenerStep('select');
  socketRef.current?.emit('score:reset', { matchId, matchTitle: endMatchTitle.trim() || matchTitle });
  setEndMatchPrompt(false);
  setEndMatchTitle('');
  // NOTE: stream epoch is NOT cleared here — one feed can run the next
  // match back-to-back; timestamps stay absolute to the recording.
  }}
  className="flex-1 bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] text-[var(--gc-text)] font-semibold py-2.5 rounded-xl text-sm transition-colors flex items-center justify-center gap-2"
  >
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v14a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
  Save & Start New Match
  </button>
  <button
  onClick={() => { setEndMatchPrompt(false); setEndMatchTitle(''); }}
  className="px-4 py-2.5 rounded-xl bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] text-sm transition-colors"
  >
  Cancel
  </button>
  </div>
  </div>
  </div>
  )}

  {/* Header */}
  <div className="flex items-center justify-between">
  <div>
  <p className="text-[var(--gc-text)] font-semibold">{matchTitle}</p>
  <p className="text-[var(--gc-text-3)] text-xs">Any change goes live straight away</p>
  </div>
  <div className="flex items-center gap-2">
  {summaryReady && (
  <a
  href={`/match/${matchId}/watch?tab=report`}
  target="_blank"
  rel="noreferrer"
  className="text-xs text-[var(--gc-green-ink)] border border-[var(--gc-green)] px-3 py-1.5 rounded-lg hover:bg-[var(--gc-green-tint)] transition-colors flex items-center gap-1"
  >
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
  Report
  </a>
  )}
  <button
  onClick={() => setEndMatchPrompt(true)}
  className="text-xs text-[var(--gc-live-ink)] border border-[var(--gc-border)] px-3 py-1.5 rounded-lg hover:bg-[var(--gc-brand-tint)] transition-colors flex items-center gap-1.5"
  >
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/></svg>
  End Match
  </button>
  </div>
  </div>

  {/* YT Highlights Config */}
  <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-3">
  <p className="text-[var(--gc-text-2)] text-xs uppercase tracking-widest">YT Highlights Tracker</p>
  <div className="flex flex-col gap-2">
  <input
  value={ytVideoId}
  onChange={(e) => setYtVideoId(e.target.value)}
  onBlur={() => { const id = parseYtVideoId(ytVideoId); if (id) setYtVideoId(id); }}
  placeholder="YouTube URL ya Video ID (watch?v= / youtu.be / live/)"
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)] font-mono"
  />
  {parseYtVideoId(ytVideoId) && (
  <p className="text-[var(--gc-green-ink)] text-[10px]">✓ {parseYtVideoId(ytVideoId)}</p>
  )}
  <div className="flex flex-wrap items-center gap-2">
  <button
  onClick={() => socketRef.current?.emit('stream:mark-start', { matchId })}
  className={`flex-1 min-w-[180px] text-xs font-semibold px-4 py-2 rounded-lg transition-colors ${
  streamStartSet
  ? 'bg-[var(--gc-green-tint)] border border-[var(--gc-green)] text-[var(--gc-green-ink)]'
  : 'bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] text-[var(--gc-text)]'
  }`}
  >
  {streamStartSet
  ? `✓ Stream chal rahi hai — YT ${fmtClock(streamClock ?? 0)}`
  : 'Mark Stream Start (feed pe ek baar)'}
  </button>
  {probeVideoId && (
    <button
      type="button"
      onClick={() => setYtProbeRunKey({ key: Date.now(), force: true })}
      className="text-xs font-semibold px-3 py-2 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:border-[var(--gc-ochre)] transition-colors"
      title="Auto-detect current elapsed time from the live YouTube stream"
    >
      {ytProbeRunKey ? 'Syncing YT…' : 'Sync YT Live'}
    </button>
  )}
  </div>
  {streamStartSet && (
  <p className="text-[var(--gc-green-ink)] text-[10px]">
  Stream clock: {fmtClock(streamClock ?? 0)} absolute — 4/6/W pe highlight isi YT time pe save hoga
  </p>
  )}
  <form
    onSubmit={(e) => {
      e.preventDefault();
      const parsed = parseClockInput(clockInput);
      if (parsed === null) return;
      socketRef.current?.emit('stream:time:set', { matchId, elapsedSec: parsed, url: probeStreamUrl || undefined });
      setClockInput('');
    }}
    className="flex items-center gap-2 pt-1"
  >
    <input
      value={clockInput}
      onChange={(e) => setClockInput(e.target.value)}
      placeholder="Stream time (e.g. 1:02:30 or 62:30)"
      className="flex-1 min-w-0 bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)] font-mono"
    />
    <button
      type="submit"
      disabled={parseClockInput(clockInput) === null}
      className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text)] hover:border-[var(--gc-green)] disabled:opacity-40 transition-colors shrink-0"
    >
      Set Clock
    </button>
  </form>
  {ytProbeRunKey && probeVideoId && (
    <iframe
      key={ytProbeRunKey.key}
      ref={ytProbeIframeRef}
      src={`https://www.youtube.com/embed/${probeVideoId}?autoplay=1&mute=1&controls=0&playsinline=1&enablejsapi=1${typeof window !== 'undefined' ? `&origin=${encodeURIComponent(window.location.origin)}` : ''}`}
      onLoad={() => {
        const win = ytProbeIframeRef.current?.contentWindow;
        if (!win) return;
        try { win.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); } catch {}
        try { win.postMessage(JSON.stringify({ event: 'command', func: 'getDuration', args: [] }), '*'); } catch {}
      }}
      tabIndex={-1}
      aria-hidden="true"
      className="w-px h-px opacity-0 pointer-events-none absolute -left-[9999px]"
    />
  )}
  {streamAlreadyRunning && (
  <p className="text-[10px] text-[var(--gc-text-3)]">
  Naya match same feed pe? Do-baara Mark mat dabao — epoch chalu hai, clips match 1 ke end se aage hi save honge
  </p>
  )}
  {startWarn && !streamStartSet && (
  <p className="text-[var(--gc-live-ink)] text-xs">⚠️ Stream epoch mark nahi hai — highlight user ke device se offset le lega. Mark Stream Start dabao, ya Captured Clips me seconds theek karo.</p>
  )}
  <div className="pt-2 mt-1 border-t border-[var(--gc-border)] flex flex-col gap-1.5">
    <div className="flex items-center justify-between text-xs">
      <span className="text-[var(--gc-text-2)] font-medium">YouTube Score Sync Delay</span>
      <span className="tabular-nums font-bold text-[var(--gc-ochre-ink)]">{syncDelaySec}s</span>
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
      className="w-full accent-[var(--gc-brand)] cursor-pointer"
    />
    <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
      {[
        { label: '0s (Scoring from YT)', value: 0 },
        { label: '15s', value: 15 },
        { label: '20s (Ground live)', value: 20 },
      ].map((p) => (
        <button
          key={p.value}
          type="button"
          onClick={() => {
            setSyncDelaySec(p.value);
            socketRef.current?.emit('stream:sync-delay:set', { matchId, delaySec: p.value });
          }}
          className={`text-[10px] font-semibold px-2.5 py-1 rounded-md border transition-colors ${
            syncDelaySec === p.value
              ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]'
              : 'bg-[var(--gc-raised)] border-[var(--gc-border)] text-[var(--gc-text-3)] hover:text-[var(--gc-text)]'
          }`}
        >
          {p.label}
        </button>
      ))}
    </div>
    <p className="text-[10px] text-[var(--gc-text-3)]">
      Viewers hold new scores for ~{syncDelaySec}s so scoreboard & commentary match YouTube live video timing.
    </p>
  </div>
  </div>
  </div>


  {/* Live Preview */}
  <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:justify-between">
  <div>
  <span className="text-[var(--gc-text)] text-xl sm:text-2xl" style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700, letterSpacing: '.01em' }}>{score.battingTeam} {score.runs}/{score.wickets}</span>
  <span className="text-[var(--gc-text-3)] text-sm ml-2">({score.overs}/{score.totalOvers} ov)</span>
  </div>
  <div className="flex items-center gap-1.5 flex-wrap">
  {score.lastBalls.slice(-6).map((b, i) => (
  <span key={i} className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center ${
  (isBoxCricket ? BOX_BALLS : BALLS)[b] || (isBoxCricket && isNoBallBall(b) ? BOX_BALLS['NB'] : 'bg-[var(--gc-raised)] text-[var(--gc-text)]')
  }`}>
  {ballChipText(b)}
  </span>
  ))}
  </div>
  </div>

  {/* Ball Buttons */}
  <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-3">
    <div className="flex items-center justify-between gap-3 flex-wrap">
      <p className="text-[var(--gc-text-2)] text-xs uppercase tracking-widest">Ball Result</p>
      {isBoxCricket && freeHit && (
        <span className="text-xs bg-[var(--gc-plum-tint)] border border-[var(--gc-plum)] text-[var(--gc-plum-ink)] px-2 py-0.5 rounded-full font-bold animate-pulse">
          FREE HIT - runs +1 bonus, no wicket
        </span>
      )}
      {isBoxCricket && !freeHit && <span className="text-xs text-[var(--gc-text-3)]">Box Cricket Mode</span>}
    </div>

    {!batterPrompt && bowlerPrompt && (
      <div className="text-sm rounded-xl border border-dashed border-[var(--gc-brand)]/40 bg-[var(--gc-brand-tint)] px-3 py-2 text-[var(--gc-text-2)]">
        Over complete. Pick the next bowler above.
      </div>
    )}

    {!isBoxCricket && (
      <div className="grid grid-cols-4 gap-2">
        {['0','1','2','3','4','6'].map((ball) => (
          <button key={ball} onClick={() => addBall(ball)} disabled={matchOver}
            className={`h-[68px] rounded-2xl font-bold text-2xl transition-all active:scale-95 hover:brightness-110 disabled:opacity-30 disabled:cursor-not-allowed ${BALLS[ball] || ''} ${ball === '4' ? 'border border-[var(--gc-slate)]' : ''} ${ball === '6' ? 'border border-[var(--gc-green)]' : ''}`}>
            {ball}
          </button>
        ))}
        <button onClick={() => addBall('W')} disabled={matchOver}
          className="h-[68px] rounded-2xl font-bold text-xl col-span-2 bg-[var(--gc-live)] text-white transition-all active:scale-95 hover:brightness-110 disabled:opacity-30 disabled:cursor-not-allowed">
          Wicket
        </button>
        {['WD','NB','B','Lb'].map((ball) => (
          <button key={ball} onClick={() => addBall(ball)} disabled={matchOver}
            className="h-12 rounded-xl font-semibold text-sm bg-[var(--gc-raised)] border border-[var(--gc-border)] text-[var(--gc-text-2)] transition-all active:scale-95 hover:border-[var(--gc-brand)] hover:text-[var(--gc-text)] disabled:opacity-30 disabled:cursor-not-allowed">
            {ball === 'WD' ? 'Wide' : ball === 'NB' ? 'No ball' : ball === 'B' ? 'Bye' : 'Leg bye'}
          </button>
        ))}
      </div>
    )}

  {/* Box Cricket balls */}
  {isBoxCricket && !freeHit && (
  <div className="flex flex-col gap-2">
  <div className="grid grid-cols-5 sm:grid-cols-8 gap-2">
  {Object.entries(BOX_BALLS).filter(([b]) => !b.startsWith('FH-')).map(([ball, cls]) => (
  <button key={ball} onClick={() => addBall(ball)}
  disabled={matchOver}
  className={`h-12 rounded-xl font-bold text-base transition-all active:scale-95 hover:brightness-125 disabled:opacity-30 disabled:cursor-not-allowed ${cls}`}>
  {ball}
  </button>
  ))}
  </div>
  {/* No ball ke variants — sab free hit dete hain (engine: har NB → free hit) */}
  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
  {NO_BALL_VARIANTS.map(v => (
  <button key={v.code} onClick={() => addBall(v.code)} title={v.desc}
  disabled={matchOver}
  className={`h-10 rounded-xl font-bold text-xs transition-all active:scale-95 hover:brightness-125 disabled:opacity-30 disabled:cursor-not-allowed ${BOX_BALLS['NB']}`}>
  {v.label}
  </button>
  ))}
  </div>
  </div>
  )}

  {/* Box Cricket FREE HIT balls */}
  {isBoxCricket && freeHit && (
  <div className="flex flex-col gap-2">
  <div className="grid grid-cols-5 gap-2">
  {FREE_HIT_CODES.map((ball) => (
  <button key={ball} onClick={() => addBall(ball)}
  disabled={matchOver}
  className={`h-12 rounded-xl font-bold text-sm transition-all active:scale-95 hover:brightness-125 disabled:opacity-30 disabled:cursor-not-allowed ${BOX_BALLS[ball]}`}>
  {ball.replace('FH-', '')}+1
  </button>
  ))}
  </div>
  <p className="text-[var(--gc-text-3)] text-xs text-center">Free hit: 6 = 7 runs, 1 = 2 runs</p>
  </div>
  )}
    <div className="flex flex-wrap gap-2 pt-1">
      <button onClick={undoLastBall} disabled={undoCount === 0}
        className="px-3 py-2 rounded-xl text-sm font-semibold border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] disabled:opacity-30 disabled:cursor-not-allowed">
        Undo last ball
      </button>
      <button onClick={() => { if (!score) return; push({ ...score, batter1Name: score.batter2Name, batter1Runs: score.batter2Runs, batter1Balls: score.batter2Balls, batter1Fours: score.batter2Fours, batter1Sixes: score.batter2Sixes, batter2Name: score.batter1Name, batter2Runs: score.batter1Runs, batter2Balls: score.batter1Balls, batter2Fours: score.batter1Fours, batter2Sixes: score.batter1Sixes }, structuredClone(score)); }}
        className="px-3 py-2 rounded-xl text-sm font-semibold border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]">
        Swap strike
      </button>
      <button onClick={() => { setBowlerPrompt(true); setBatterPrompt(false); }} className="px-3 py-2 rounded-xl text-sm font-semibold border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]">End over</button>
    </div>
  </div>

  {/* All Fields */}
  <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-4">

  {/* Match Info */}
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
  {/* Batting Team — dropdown if teams known */}
  <div className="flex flex-col gap-1">
  <label className="text-[var(--gc-text-3)] text-xs">Batting Team</label>
  {teamHome && teamAway ? (
  <select
  value={score.battingTeam}
  onChange={e => field('battingTeam', e.target.value)}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
  >
  <option value="">-- Select --</option>
  <option value={teamHome}>{teamHome}</option>
  <option value={teamAway}>{teamAway}</option>
  </select>
  ) : (
  <TextInput label="" value={score.battingTeam} onBlur={v => field('battingTeam', v)} />
  )}
  </div>
  {/* Bowling Team — dropdown if teams known */}
  <div className="flex flex-col gap-1">
  <label className="text-[var(--gc-text-3)] text-xs">Bowling Team</label>
  {teamHome && teamAway ? (
  <select
  value={score.bowlingTeam}
  onChange={e => field('bowlingTeam', e.target.value)}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
  >
  <option value="">-- Select --</option>
  <option value={teamHome}>{teamHome}</option>
  <option value={teamAway}>{teamAway}</option>
  </select>
  ) : (
  <TextInput label="" value={score.bowlingTeam} onBlur={v => field('bowlingTeam', v)} />
  )}
  </div>
  <NumInput label="Runs" value={score.runs} onChange={(v) => field('runs', v)} />
  <NumInput label="Wickets" value={score.wickets} onChange={(v) => field('wickets', v)} />
  <NumInput label="Overs" value={score.overs} onChange={(v) => field('overs', v)} />
  <div className="flex flex-col gap-1">
  <label className="text-[var(--gc-text-3)] text-xs">Total Overs</label>
  <div className="flex gap-1.5 flex-wrap">
  {[5, 10, 15, 20, 25, 50].map((o) => (
  <button
  key={o}
  type="button"
  onClick={() => field('totalOvers', o)}
  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
  score.totalOvers === o
  ? 'bg-[var(--gc-green)] border-[var(--gc-green)] text-[var(--gc-text)]'
  : 'bg-[var(--gc-glass-field)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:border-[var(--gc-green)] hover:text-[var(--gc-text)]'
  }`}
  >
  {o}
  </button>
  ))}
  <input
  type="number"
  min={1}
  value={score.totalOvers}
  onChange={(e) => { const v = +e.target.value; if (v > 0) field('totalOvers', v); }}
  className="w-16 bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-2 py-1.5 text-xs text-[var(--gc-text)] text-center outline-none focus:border-[var(--gc-green)]"
  title="Custom overs"
  />
  </div>
  </div>
  <div className="flex flex-col gap-1">
  <label className="text-[var(--gc-text-3)] text-xs">Match Type</label>
  <select value={score.matchType} onChange={(e) => field('matchType', e.target.value)}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]">
  <option>T20</option><option>ODI</option><option>Test</option><option>Box Cricket</option>
  </select>
  </div>
  <div className="flex flex-col gap-1">
  <label className="text-[var(--gc-text-3)] text-xs">Inning</label>
  <select value={score.inning} onChange={(e) => field('inning', +e.target.value)}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]">
  <option value={1}>1st</option><option value={2}>2nd</option>
  </select>
  </div>
  <NumInput label="Target (2nd inning)" value={score.target || 0} onChange={(v) => field('target', v || null)} />
  <TextInput label="Toss Info" value={score.tossInfo} onBlur={(v) => field('tossInfo', v)} placeholder="India won toss..." />
  </div>

  <div className="h-px bg-[var(--gc-glass-field)]" />

  {/* Batter 1 */}
  <div className="flex flex-col gap-2">
  <div className="flex items-center justify-between">
  <span className="text-[var(--gc-green-ink)] text-xs font-medium">Batter 1 (On Strike)</span>
  <button onClick={() => push({
  ...score,
  batter1Name: score.batter2Name, batter1Runs: score.batter2Runs, batter1Balls: score.batter2Balls, batter1Fours: score.batter2Fours, batter1Sixes: score.batter2Sixes,
  batter2Name: score.batter1Name, batter2Runs: score.batter1Runs, batter2Balls: score.batter1Balls, batter2Fours: score.batter1Fours, batter2Sixes: score.batter1Sixes,
  })} className="text-xs text-[var(--gc-slate-ink)] border border-[var(--gc-border)] px-2 py-1 rounded-lg hover:bg-[var(--gc-slate-tint)] transition-colors">
  ⇄ Strike Swap
  </button>
  </div>
  {battingSquad.length > 0 ? (
  <div className="flex flex-col gap-1">
  <label className="text-[var(--gc-text-3)] text-xs">Name</label>
  <select value={localBatter1} onChange={e => { setLocalBatter1(e.target.value); field('batter1Name', e.target.value); }}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]">
  <option value="">-- Select Batter --</option>
  {battingSquad.filter(p => !dismissedBatters.includes(p) || p === score.batter1Name).map((p, i) => <option key={`b1-${p}-${i}`} value={p}>{p}</option>)}
  </select>
  </div>
  ) : (
  <TextInput label="Name" value={score.batter1Name} onBlur={(v) => field('batter1Name', v)} />
  )}
  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
  <NumInput label="Runs" value={score.batter1Runs} onChange={(v) => field('batter1Runs', v)} />
  <NumInput label="Balls" value={score.batter1Balls} onChange={(v) => field('batter1Balls', v)} />
  <NumInput label="4s" value={score.batter1Fours} onChange={(v) => field('batter1Fours', v)} />
  <NumInput label="6s" value={score.batter1Sixes} onChange={(v) => field('batter1Sixes', v)} />
  </div>
  </div>

  <div className="h-px bg-[var(--gc-glass-field)]" />

  {/* Batter 2 */}
  <div className="flex flex-col gap-2">
  <span className="text-[var(--gc-text-2)] text-xs font-medium">Batter 2 (Non-striker)</span>
  {battingSquad.length > 0 ? (
  <div className="flex flex-col gap-1">
  <label className="text-[var(--gc-text-3)] text-xs">Name</label>
  <select value={localBatter2} onChange={e => { setLocalBatter2(e.target.value); field('batter2Name', e.target.value); }}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]">
  <option value="">-- Select Batter --</option>
  {battingSquad.filter(p => !dismissedBatters.includes(p) || p === score.batter2Name).map((p, i) => <option key={`b2-${p}-${i}`} value={p}>{p}</option>)}
  </select>
  </div>
  ) : (
  <TextInput label="Name" value={score.batter2Name} onBlur={(v) => field('batter2Name', v)} />
  )}
  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
  <NumInput label="Runs" value={score.batter2Runs} onChange={(v) => field('batter2Runs', v)} />
  <NumInput label="Balls" value={score.batter2Balls} onChange={(v) => field('batter2Balls', v)} />
  <NumInput label="4s" value={score.batter2Fours} onChange={(v) => field('batter2Fours', v)} />
  <NumInput label="6s" value={score.batter2Sixes} onChange={(v) => field('batter2Sixes', v)} />
  </div>
  </div>

  <div className="h-px bg-[var(--gc-glass-field)]" />

  {/* Bowler */}
  <div className="flex flex-col gap-2">
  <span className="text-[var(--gc-live-ink)] text-xs font-medium">Bowler</span>
  {bowlingSquad.length > 0 ? (
  <div className="flex flex-col gap-1">
  <label className="text-[var(--gc-text-3)] text-xs">Name</label>
  <select value={localBowler} onChange={e => { setLocalBowler(e.target.value); field('bowlerName', e.target.value); }}
  className="bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-live)]">
  <option value="">-- Select Bowler --</option>
  {bowlingSquad.map((p, i) => <option key={`bowl-${p}-${i}`} value={p}>{p}</option>)}
  </select>
  </div>
  ) : (
  <TextInput label="Name" value={score.bowlerName} onBlur={(v) => field('bowlerName', v)} />
  )}
  <div className="grid grid-cols-3 gap-2">
  <NumInput label="Overs" value={score.bowlerOvers} onChange={(v) => field('bowlerOvers', v)} />
  <NumInput label="Runs" value={score.bowlerRuns} onChange={(v) => field('bowlerRuns', v)} />
  <NumInput label="Wickets" value={score.bowlerWickets} onChange={(v) => field('bowlerWickets', v)} />
  </div>
  </div>

  <div className="h-px bg-[var(--gc-glass-field)]" />

  <TextInput label="Last Wicket" value={score.lastWicket} onBlur={(v) => field('lastWicket', v)} placeholder="e.g. Rohit 67 b Bumrah" />
  </div>
  </div>
  );
}
