'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  useLiveScore,
  useScoreSocket,
  MatchScore,
  writeScorerCachedScore,
  clearCachedScore,
  isMeaningfulScore,
} from '@/hooks/useLiveScore';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { CompletionCheckmark } from '@/components/Ui';
import {
  applyDelivery,
  isBoxCricketType,
  isNoBallBall,
  ballChipText,
  computeBallsRemaining,
  computeCrr,
  computeRrr,
  getBatterCardStats,
  getBowlerCardStats,
  getLegalBalls,
  NO_BALL_VARIANTS,
  FREE_HIT_CODES,
  WICKET_CAP,
  type DeliveryInput,
  type DismissalKind,
} from '@/lib/scoring';
import { isLikelyLiveDvrCeiling } from '@/lib/highlightClip';
import PlayerSheet, { MAX_TEAM_PLAYERS } from './PlayerSheet';
import {
  WicketModal,
  ExtrasModal,
  MiniScorecard,
  type ExtrasModalKind,
} from './ScoringModals';
import DrsScorerPanel from './DrsScorerPanel';
import VoiceScorerPanel from './VoiceScorerPanel';

function ballChipStyle(code: string, isBox: boolean): string {
  if (!code) return 'bg-[var(--gc-raised)] text-[var(--gc-text)]';
  if (code === '0') return 'bg-[var(--gc-sunken)] text-[var(--gc-text-3)] border border-[var(--gc-border)]';
  if (code === '4') return 'bg-[var(--gc-slate)] text-[var(--gc-bg)] font-bold';
  if (code === '6') return 'bg-[var(--gc-green)] text-[var(--gc-bg)] font-bold';
  if (code === 'W' || code.includes('RO') || code.includes('+ST') || code.includes('+HW') || code === 'RET' || code === 'TO') {
    return 'bg-[var(--gc-live)] text-white font-bold';
  }
  if (code === 'RH') return 'bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] border border-[var(--gc-ochre)]/60 font-semibold';
  if (code.startsWith('FH-')) {
    return code === 'FH-6'
      ? 'bg-[var(--gc-plum-ink)] text-[var(--gc-bg)] font-bold'
      : 'bg-[var(--gc-plum)] text-[var(--gc-bg)] font-bold';
  }
  if (code.startsWith('WD')) return 'bg-[var(--gc-ochre)] text-[var(--gc-bg)] font-bold';
  if (code.startsWith('NB') || (isBox && isNoBallBall(code))) return 'bg-[var(--gc-rust)] text-white font-bold';
  if (code.startsWith('PEN')) return 'bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] border border-[var(--gc-ochre)]/50 font-semibold';
  return 'bg-[var(--gc-raised)] text-[var(--gc-text)] border border-[var(--gc-border)]';
}

// Text input — local state, push only on blur
function TextInput({
  label,
  value,
  onBlur,
  placeholder = '',
}: {
  label: string;
  value: string;
  onBlur: (v: string) => void;
  placeholder?: string;
}) {
  const [local, setLocal] = useState(value);
  useEffect(() => {
    setLocal(value);
  }, [value]);
  return (
    <div className="flex flex-col gap-1">
      {label && <label className="text-[var(--gc-text-3)] text-xs font-medium">{label}</label>}
      <input
        type="text"
        value={local}
        onChange={(e) => setLocal(e.target.value)}
        onBlur={() => onBlur(local)}
        placeholder={placeholder}
        className="min-h-[40px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)]"
      />
    </div>
  );
}

// Number input — push immediately on change
function NumInput({
  label,
  value,
  onChange,
  min,
  max,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-[var(--gc-text-3)] text-xs font-medium">{label}</label>
      <input
        type="number"
        min={min}
        max={max}
        value={value ?? 0}
        onChange={(e) => onChange(+e.target.value)}
        className="min-h-[40px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-sm text-[var(--gc-text)] text-center tabular-nums outline-none focus:border-[var(--gc-green)]"
      />
    </div>
  );
}

interface Props {
  matchId: string;
  matchTitle: string;
  teamHome?: string;
  teamAway?: string;
}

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

const OFFLINE_QUEUE_MAX = 60;
const OFFLINE_QUEUE_PERMANENT_REJECTS = new Set([
  'locked',
  'unauthorized',
  'invalid',
  'invalid_match',
  'invalid_payload',
  'payload_too_large',
  'hold_blocked',
]);

interface QueuedScorePayload {
  matchId: string;
  score: MatchScore & {
    clientEventId: string;
    clientPressedAtMs?: number;
    pressedAgoMs?: number;
    isDelivery?: boolean;
    isUndo?: boolean;
  };
}

function offlineQueueKey(matchId: string): string {
  return `gc:offline-queue:${matchId}`;
}

function readOfflineQueue(matchId: string): QueuedScorePayload[] {
  if (typeof window === 'undefined' || !matchId) return [];
  try {
    const raw = localStorage.getItem(offlineQueueKey(matchId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((it) => it && typeof it === 'object' && it.matchId === matchId && it.score?.clientEventId)
      .slice(-OFFLINE_QUEUE_MAX);
  } catch {
    return [];
  }
}

function writeOfflineQueue(matchId: string, items: QueuedScorePayload[]): void {
  if (typeof window === 'undefined' || !matchId) return;
  try {
    if (items.length === 0) {
      localStorage.removeItem(offlineQueueKey(matchId));
    } else {
      localStorage.setItem(offlineQueueKey(matchId), JSON.stringify(items.slice(-OFFLINE_QUEUE_MAX)));
    }
  } catch {}
}

export default function ScoreControl({ matchId, matchTitle, teamHome, teamAway }: Props) {
  const score = useLiveScore(matchId, { scorerMode: true });
  const socketRef = useScoreSocket(matchId);
  const [summaryReady, setSummaryReady] = useState(false);
  const [bowlerPrompt, setBowlerPrompt] = useState(false);
  const [pendingBowlerPrompt, setPendingBowlerPrompt] = useState(false);
  const [newBowlerName, setNewBowlerName] = useState('');
  const [batterPrompt, setBatterPrompt] = useState(false);
  const [dismissedSlot, setDismissedSlot] = useState<'batter1' | 'batter2'>('batter1');
  const [dismissedBatterLabel, setDismissedBatterLabel] = useState('');
  const [batterPromptReason, setBatterPromptReason] = useState<'wicket' | 'retired_hurt'>('wicket');
  const [newBatterName, setNewBatterName] = useState('');
  const [matchOver, setMatchOver] = useState(false);
  const [matchLocked, setMatchLocked] = useState(false);
  const [lastActionNote, setLastActionNote] = useState('');

  // Complete dismissal & extras modals
  const [wicketModalOpen, setWicketModalOpen] = useState(false);
  const [wicketInitKind, setWicketInitKind] = useState<DismissalKind>('caught');
  const [wicketInitDelivery, setWicketInitDelivery] = useState<'legal' | 'wide' | 'noball' | 'bye' | 'legbye'>('legal');
  const [wicketInitNbCode, setWicketInitNbCode] = useState('NB');
  const [extrasModalKind, setExtrasModalKind] = useState<ExtrasModalKind | null>(null);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);

  // Captain-submitted pre-match rules preset & digital toss
  const [captainPreMatch, setCaptainPreMatch] = useState<{
    rules: {
      preset: string;
      matchType: 'Box Cricket' | 'Tennis Ball' | 'Leather Ball';
      totalOvers: number;
      lastManBats: boolean;
      oneBounceOut: boolean;
      freeHitEnabled: boolean;
      maxWickets: number;
    };
    toss: {
      status: 'pending' | 'done';
      winnerTeam?: string;
      decision?: 'bat' | 'bowl';
      battingFirstTeam?: string;
      bowlingFirstTeam?: string;
      result?: 'heads' | 'tails';
    };
  } | null>(null);
  const [preMatchDismissed, setPreMatchDismissed] = useState(false);

  // YouTube highlights & sync state
  const [ytVideoId, setYtVideoId] = useState('');
  const [activeStreamUrl, setActiveStreamUrl] = useState('');
  const streamStartRef = useRef<number | null>(null);
  const [streamStartSet, setStreamStartSet] = useState(false);
  const [streamAlreadyRunning, setStreamAlreadyRunning] = useState(false);
  const [streamEpochManual, setStreamEpochManual] = useState(false);
  const [streamCalibrated, setStreamCalibrated] = useState(false);
  const [streamPaused, setStreamPaused] = useState(false);
  const [streamFrozenSec, setStreamFrozenSec] = useState<number | null>(null);
  const streamPausedRef = useRef<{ paused: boolean; frozenSec: number | null }>({ paused: false, frozenSec: null });
  const [manualDelayMode, setManualDelayMode] = useState(false);
  const [showAdvancedSync, setShowAdvancedSync] = useState(false);
  const [epochHydrated, setEpochHydrated] = useState(false);
  const [ytProbeRunKey, setYtProbeRunKey] = useState<{ key: number; force: boolean } | null>(null);
  const lastProbeAtRef = useRef<number>(0);
  const ytProbeIframeRef = useRef<HTMLIFrameElement>(null);
  const [clockInput, setClockInput] = useState('');
  const [, setClockTick] = useState(0);
  const [lastBallYtSeconds, setLastBallYtSeconds] = useState<number | null>(null);
  const [lastWicketYtSeconds, setLastWicketYtSeconds] = useState<number | null>(null);
  const [lastBallScoredAtMs, setLastBallScoredAtMs] = useState<number | null>(null);
  const [lastBallLabel, setLastBallLabel] = useState('');
  const [lastBallWasWicket, setLastBallWasWicket] = useState(false);
  const [endMatchPrompt, setEndMatchPrompt] = useState(false);
  const [endMatchTitle, setEndMatchTitle] = useState('');
  const [freeHit, setFreeHit] = useState(false);

  // Optimistic local name state for dropdowns
  const [localBatter1, setLocalBatter1] = useState('');
  const [localBatter2, setLocalBatter2] = useState('');
  const [localBowler, setLocalBowler] = useState('');
  useEffect(() => {
    setLocalBatter1(score?.batter1Name ?? '');
  }, [score?.batter1Name]);
  useEffect(() => {
    setLocalBatter2(score?.batter2Name ?? '');
  }, [score?.batter2Name]);
  useEffect(() => {
    setLocalBowler(score?.bowlerName ?? '');
  }, [score?.bowlerName]);

  // Track dismissed & retired hurt batters (synced with score + persisted locally)
  const [dismissedBatters, setDismissedBatters] = useState<string[]>([]);
  const [retiredHurtBatters, setRetiredHurtBatters] = useState<string[]>([]);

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
  const [setupStep, setSetupStep] = useState<'toss' | 'playing11' | 'playing'>('toss');
  const [tossWinner, setTossWinner] = useState('');
  const [tossBatFirst, setTossBatFirst] = useState('');
  const [p11Home, setP11Home] = useState<string[]>(['', '', '']);
  const [p11Away, setP11Away] = useState<string[]>(['', '', '']);
  const [homeSquad, setHomeSquad] = useState<string[]>([]);
  const [awaySquad, setAwaySquad] = useState<string[]>([]);
  const [battingTeamInning1, setBattingTeamInning1] = useState('');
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
        if (Array.isArray(saved.retiredHurtBatters)) setRetiredHurtBatters(saved.retiredHurtBatters);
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
      window.localStorage.setItem(
        uiStorageKey,
        JSON.stringify({
          dismissedBatters,
          retiredHurtBatters,
          openerStep,
          inning2OpenerStep,
          setupStep,
          tossWinner,
          tossBatFirst,
          battingTeamInning1,
          ytVideoId,
        }),
      );
    } catch {}
  }, [
    uiStorageKey,
    dismissedBatters,
    retiredHurtBatters,
    openerStep,
    inning2OpenerStep,
    setupStep,
    tossWinner,
    tossBatFirst,
    battingTeamInning1,
    ytVideoId,
  ]);

  const { token } = useAuthStore();

  // Load squads & active YouTube stream URL in parallel on mount
  useEffect(() => {
    const apiBase = process.env.NEXT_PUBLIC_API_URL || '';
    Promise.all([
      fetch(`${apiBase}/api/matches/${matchId}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(`${apiBase}/api/streams/${matchId}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(`${apiBase}/api/matches/${matchId}/prematch`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([m, streamsData, preMatchData]) => {
        if (preMatchData?.preMatch) {
          setCaptainPreMatch(preMatchData.preMatch);
        }
        if (m) {
          if (m.status === 'completed') {
            setMatchLocked(true);
            setMatchOver(true);
          }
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
          const ytStream = streamsData.find(
            (s: any) => typeof s?.hls_url === 'string' && /youtube\.com|youtu\.be/i.test(s.hls_url),
          );
          if (ytStream?.hls_url) {
            setActiveStreamUrl(ytStream.hls_url);
            const id = parseYtVideoId(ytStream.hls_url);
            if (id) setYtVideoId((prev) => prev || id);
          }
        }
      })
      .catch(() => {});
  }, [matchId]);

  const isBoxCricket = isBoxCricketType(score?.matchType ?? '');
  const freeHitEnabled = Boolean(isBoxCricket || score?.freeHitEnabled);
  const maxWickets = Math.max(1, Math.min(WICKET_CAP, score?.maxWickets ?? WICKET_CAP));

  // Sync freeHit + dismissed/retired lists from score snapshot
  useEffect(() => {
    if (!score) return;
    if (typeof score.freeHit === 'boolean') {
      setFreeHit(score.freeHit);
    } else {
      const last = score.lastBalls[score.lastBalls.length - 1];
      setFreeHit(!!last && (isBoxCricketType(score.matchType) || Boolean(score.freeHitEnabled)) && isNoBallBall(last));
    }
    if (Array.isArray(score.dismissedBatters) && score.dismissedBatters.length > 0) {
      setDismissedBatters((prev) => (prev.length === score.dismissedBatters!.length && prev.every((v, i) => v === score.dismissedBatters![i]) ? prev : score.dismissedBatters!));
    }
    if (Array.isArray(score.retiredHurtBatters)) {
      setRetiredHurtBatters((prev) => (prev.length === score.retiredHurtBatters!.length && prev.every((v, i) => v === score.retiredHurtBatters![i]) ? prev : score.retiredHurtBatters!));
    }
    if (isMeaningfulScore(score)) {
      setSetupStep('playing');
      if (score.batter1Name) setOpenerStep('playing');
    }
  }, [score]);

  const isFresh = !!score && !isMeaningfulScore(score);

  const battingSquad =
    score?.battingTeam === teamHome
      ? homeSquad
      : score?.battingTeam === teamAway
      ? awaySquad
      : homeSquad.length
      ? homeSquad
      : awaySquad;
  const bowlingSquad =
    score?.battingTeam === teamHome
      ? awaySquad
      : score?.battingTeam === teamAway
      ? homeSquad
      : awaySquad.length
      ? awaySquad
      : homeSquad;

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;
    const handler = () => setSummaryReady(true);
    const onMatchUpdate = (patch: { matchId?: string; status?: string }) => {
      if (patch?.matchId && patch.matchId !== matchId) return;
      if (patch?.status === 'completed') {
        setMatchLocked(true);
        setMatchOver(true);
        setLastActionNote('Match completed and locked');
      }
    };
    const onScoreLocked = (payload: { matchId?: string; message?: string }) => {
      if (payload?.matchId && payload.matchId !== matchId) return;
      setMatchLocked(true);
      setMatchOver(true);
      setLastActionNote(payload?.message || 'Match is completed. Create a new match to play again.');
    };
    const refreshActiveStream = () => {
      const API = process.env.NEXT_PUBLIC_API_URL || '';
      fetch(`${API}/api/streams/${matchId}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((streamsData) => {
          if (!Array.isArray(streamsData)) return;
          const ytStream = streamsData.find(
            (s: any) => s?.is_active !== false && typeof s?.hls_url === 'string' && /youtube\.com|youtu\.be/i.test(s.hls_url),
          );
          if (ytStream?.hls_url) {
            setActiveStreamUrl(ytStream.hls_url);
            const id = parseYtVideoId(ytStream.hls_url);
            if (id) setYtVideoId((prev) => prev || id);
            socket.emit('stream:epoch:get', { matchId });
          }
        })
        .catch(() => {});
    };
    socket.on('highlight:summary', handler);
    socket.on('match:update', onMatchUpdate);
    socket.on('score:locked', onScoreLocked);
    socket.on('streams:update', refreshActiveStream);
    socket.on('stream:reload', refreshActiveStream);
    return () => {
      socket.off('highlight:summary', handler);
      socket.off('match:update', onMatchUpdate);
      socket.off('score:locked', onScoreLocked);
      socket.off('streams:update', refreshActiveStream);
      socket.off('stream:reload', refreshActiveStream);
    };
  }, [socketRef.current, matchId]);

  // ── Stream epoch sync — persisted per-URL server-side (Redis) ──
  const [streamEpochUrl, setStreamEpochUrl] = useState('');
  const [startWarn, setStartWarn] = useState(false);
  const [syncDelaySec, setSyncDelaySec] = useState(10);
  const [spoilerDelaySec, setSpoilerDelaySec] = useState(0);
  const [spoilerHydrated, setSpoilerHydrated] = useState(false);
  const [spoilerAutoMode, setSpoilerAutoMode] = useState(false);
  const [spoilerHoldUntilMs, setSpoilerHoldUntilMs] = useState<number | null>(null);
  const [customSpoilerOpen, setCustomSpoilerOpen] = useState(false);
  const [customSpoilerInput, setCustomSpoilerInput] = useState('10');
  const [spoilerMeasureNote, setSpoilerMeasureNote] = useState('');
  const [spoilerSaving, setSpoilerSaving] = useState(false);
  const [spoilerNowMs, setSpoilerNowMs] = useState(() => Date.now());
  const spoilerAutoKey = `gc:spoiler-auto:${matchId}`;
  const spoilerHoldKey = `gc:spoiler-hold:${matchId}`;
  const spoilerDelayRef = useRef(0);
  const spoilerHoldUntilRef = useRef(0);
  const getAutoSpoilerSec = (raw: number) =>
    Math.max(5, Math.min(45, Math.round(Number.isFinite(raw) && raw >= 5 ? raw : 15)));

  const setSpoilerDelaySynced = (nextSec: number) => {
    const safe = Math.max(0, Math.round(Number(nextSec) || 0));
    spoilerDelayRef.current = safe;
    setSpoilerDelaySec(safe);
  };

  const applySpoilerHoldUntil = (untilMs: number | null) => {
    const now = Date.now();
    if (untilMs !== null && untilMs > now) {
      spoilerHoldUntilRef.current = untilMs;
      setSpoilerNowMs(now);
      setSpoilerHoldUntilMs(untilMs);
      try {
        localStorage.setItem(spoilerHoldKey, String(untilMs));
      } catch {}
    } else {
      spoilerHoldUntilRef.current = 0;
      setSpoilerHoldUntilMs(null);
      try {
        localStorage.removeItem(spoilerHoldKey);
      } catch {}
    }
  };

  const getSpoilerHoldRemainingMs = () => {
    if (spoilerDelayRef.current <= 0) return 0;
    return Math.max(0, spoilerHoldUntilRef.current - Date.now());
  };

  const spoilerHoldRemSec =
    spoilerDelaySec > 0 && spoilerHoldUntilMs !== null
      ? Math.max(0, Math.ceil((spoilerHoldUntilMs - spoilerNowMs) / 1000))
      : 0;
  const scoringLockedBySpoiler = spoilerHoldRemSec > 0;

  useEffect(() => {
    try {
      setSpoilerAutoMode(localStorage.getItem(spoilerAutoKey) === '1');
      const savedHold = Number(localStorage.getItem(spoilerHoldKey) || 0);
      if (Number.isFinite(savedHold) && savedHold > Date.now()) {
        spoilerHoldUntilRef.current = savedHold;
        setSpoilerNowMs(Date.now());
        setSpoilerHoldUntilMs(savedHold);
      } else {
        spoilerHoldUntilRef.current = 0;
        setSpoilerHoldUntilMs(null);
      }
    } catch {
      setSpoilerAutoMode(false);
      spoilerHoldUntilRef.current = 0;
      setSpoilerHoldUntilMs(null);
    }
    setSpoilerMeasureNote('');
  }, [spoilerAutoKey, spoilerHoldKey]);

  useEffect(() => {
    let cleanup: (() => void) | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const bind = () => {
      if (cancelled) return;
      const socket = socketRef.current;
      if (!socket) {
        retryTimer = setTimeout(bind, 50);
        return;
      }
      const onSpoilerState = (payload: { matchId?: string; delaySec?: number }) => {
        if (payload?.matchId && payload.matchId !== matchId) return;
        if (typeof payload?.delaySec === 'number' && Number.isFinite(payload.delaySec)) {
          setSpoilerDelaySynced(payload.delaySec);
          setSpoilerHydrated(true);
          if (payload.delaySec === 0) {
            setSpoilerAutoMode(false);
            applySpoilerHoldUntil(null);
            try {
              localStorage.removeItem(spoilerAutoKey);
            } catch {}
          }
        }
      };
      const onSpoilerHold = (payload: { matchId?: string; untilMs?: number; remainingMs?: number }) => {
        if (payload?.matchId && payload.matchId !== matchId) return;
        // Prefer relative remainingMs to avoid phone/laptop clock skew unlocking early
        const hasRel = typeof payload?.remainingMs === 'number' && Number.isFinite(payload.remainingMs);
        const relMs = hasRel ? payload.remainingMs! : Number(payload?.untilMs ?? 0) - Date.now();
        if (relMs > 0) {
          applySpoilerHoldUntil(Date.now() + relMs);
        } else {
          applySpoilerHoldUntil(null);
        }
      };
      const onHoldBlocked = (payload: { matchId?: string; remainingSec?: number; remainingMs?: number }) => {
        if (payload?.matchId && payload.matchId !== matchId) return;
        const remMs =
          typeof payload?.remainingMs === 'number' && payload.remainingMs > 0
            ? payload.remainingMs
            : Math.max(1, Number(payload?.remainingSec ?? 1)) * 1000;
        const remSec = Math.max(1, Math.ceil(remMs / 1000));
        applySpoilerHoldUntil(Date.now() + remMs);
        setLastActionNote(`No-Spoiler hold active — wait ${remSec}s before next ball.`);
      };
      const onSpoilerConnect = () => socket.emit('spoiler:get', { matchId });
      socket.on('spoiler:state', onSpoilerState);
      socket.on('spoiler:hold', onSpoilerHold);
      socket.on('score:hold:blocked', onHoldBlocked);
      socket.on('connect', onSpoilerConnect);
      if (socket.connected) socket.emit('spoiler:get', { matchId });
      cleanup = () => {
        socket.off('spoiler:state', onSpoilerState);
        socket.off('spoiler:hold', onSpoilerHold);
        socket.off('score:hold:blocked', onHoldBlocked);
        socket.off('connect', onSpoilerConnect);
      };
    };

    bind();
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      cleanup?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, spoilerAutoKey, spoilerHoldKey]);

  useEffect(() => {
    const ballEndMs = lastBallScoredAtMs !== null ? lastBallScoredAtMs + Math.max(60, spoilerDelaySec) * 1000 : 0;
    const holdEndMs = spoilerHoldUntilMs ?? 0;
    const stopAtMs = Math.max(ballEndMs, holdEndMs);
    if (stopAtMs <= 0 || Date.now() >= stopAtMs) return;
    setSpoilerNowMs(Date.now());
    const id = setInterval(() => {
      const now = Date.now();
      setSpoilerNowMs(now);
      if (holdEndMs > 0 && now >= holdEndMs) applySpoilerHoldUntil(null);
      if (now >= stopAtMs) clearInterval(id);
    }, 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spoilerDelaySec, lastBallScoredAtMs, spoilerHoldUntilMs]);

  const applySpoilerDelay = (
    nextSec: number,
    opts?: { auto?: boolean; measured?: boolean },
  ) => {
    const socket = socketRef.current;
    if (!socket) return;
    const isAuto = Boolean(opts?.auto && nextSec > 0);
    setSpoilerSaving(true);
    socket.emit('spoiler:set', { matchId, delaySec: nextSec }, (res: { ok?: boolean; delaySec?: number }) => {
      setSpoilerSaving(false);
      if (res?.ok && typeof res.delaySec === 'number') {
        setSpoilerDelaySynced(res.delaySec);
        setSpoilerHydrated(true);
        setSpoilerAutoMode(isAuto);
        if (res.delaySec === 0) applySpoilerHoldUntil(null);
        else setCustomSpoilerInput(String(res.delaySec));
        try {
          if (isAuto) localStorage.setItem(spoilerAutoKey, '1');
          else localStorage.removeItem(spoilerAutoKey);
        } catch {}
        if (opts?.measured) {
          setSpoilerMeasureNote(`Measured real delay: +${res.delaySec}s — No-Spoiler updated.`);
          setLastActionNote(`Measured real delay: +${res.delaySec}s — No-Spoiler set!`);
        } else if (isAuto) {
          setSpoilerMeasureNote('');
          setLastActionNote(`Auto No-Spoiler ON (+${res.delaySec}s from live stream lag)`);
        } else {
          setSpoilerMeasureNote('');
          setLastActionNote(
            res.delaySec > 0
              ? `No-Spoiler ON (${res.delaySec}s hold for viewers)`
              : 'No-Spoiler OFF (instant live score)',
          );
        }
      }
    });
  };

  useEffect(() => {
    if (!spoilerAutoMode || !epochHydrated || !spoilerHydrated || spoilerSaving) return;
    if (spoilerDelaySec <= 0 || !Number.isFinite(syncDelaySec) || syncDelaySec < 5) return;
    const nextAuto = getAutoSpoilerSec(syncDelaySec);
    if (Math.abs(nextAuto - spoilerDelaySec) < 2) return;
    applySpoilerDelay(nextAuto, { auto: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spoilerAutoMode, epochHydrated, spoilerHydrated, syncDelaySec]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;
    const epochHandler = (e: {
      epochMs?: number | null;
      url?: string;
      alreadyRunning?: boolean;
      delaySec?: number;
      manualDelay?: boolean;
      manual?: boolean;
      calibrated?: boolean;
      paused?: boolean;
      frozenSec?: number | null;
    }) => {
      if (typeof e?.delaySec === 'number') setSyncDelaySec(e.delaySec);
      setEpochHydrated(true);
      setStreamEpochManual(Boolean(e?.manual));
      setStreamCalibrated(Boolean(e?.calibrated));
      setManualDelayMode(Boolean(e?.manualDelay));
      if (e?.paused) {
        const held = typeof e.frozenSec === 'number' && Number.isFinite(e.frozenSec)
          ? Math.max(0, e.frozenSec)
          : streamStartRef.current !== null
            ? Math.max(0, Math.floor((Date.now() - streamStartRef.current) / 1000))
            : (streamPausedRef.current.frozenSec ?? 0);
        streamStartRef.current = null;
        streamPausedRef.current = { paused: true, frozenSec: held };
        setStreamPaused(true);
        setStreamFrozenSec(held);
        setStreamStartSet(true);
        setStreamAlreadyRunning(false);
        setStartWarn(false);
      } else {
        streamPausedRef.current = { paused: false, frozenSec: null };
        setStreamPaused(false);
        setStreamFrozenSec(null);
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
      }
      if (e?.url) setStreamEpochUrl(e.url);
    };
    const onFeedOffline = (payload: { matchId?: string; frozenSec?: number | null }) => {
      if (payload?.matchId && payload.matchId !== matchId) return;
      const held = typeof payload?.frozenSec === 'number' && Number.isFinite(payload.frozenSec)
        ? Math.max(0, payload.frozenSec)
        : streamStartRef.current !== null
          ? Math.max(0, Math.floor((Date.now() - streamStartRef.current) / 1000))
          : (streamPausedRef.current.frozenSec ?? 0);
      streamStartRef.current = null;
      streamPausedRef.current = { paused: true, frozenSec: held };
      setStreamPaused(true);
      setStreamFrozenSec(held);
      setStreamStartSet(true);
    };
    const onConnect = () => socket.emit('stream:epoch:get', { matchId });
    socket.on('stream:epoch', epochHandler);
    socket.on('stream:feed:offline', onFeedOffline);
    socket.on('connect', onConnect);
    if (socket.connected) socket.emit('stream:epoch:get', { matchId });
    return () => {
      socket.off('stream:epoch', epochHandler);
      socket.off('stream:feed:offline', onFeedOffline);
      socket.off('connect', onConnect);
    };
  }, [socketRef.current, matchId]);

  const probeVideoId = parseYtVideoId(activeStreamUrl || streamEpochUrl || ytVideoId);
  const probeStreamUrl =
    activeStreamUrl || streamEpochUrl || (probeVideoId ? `https://www.youtube.com/watch?v=${probeVideoId}` : '');

  useEffect(() => {
    if (!epochHydrated || !probeVideoId || streamEpochManual || streamCalibrated || streamPaused) return;
    const tryProbe = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastProbeAtRef.current < 16000) return;
      lastProbeAtRef.current = now;
      setYtProbeRunKey({ key: now, force: false });
    };
    tryProbe();
    const iv = setInterval(tryProbe, 18000);
    return () => clearInterval(iv);
  }, [epochHydrated, probeVideoId, streamEpochManual, streamCalibrated, streamPaused]);

  useEffect(() => {
    if (!ytProbeRunKey || !probeVideoId) return;
    let done = false;
    let latestCur: number | null = null;
    let latestDur: number | null = null;
    let seekedToLive = false;
    const probeStartedAt = Date.now();

    const sendProbeHandshake = () => {
      const win = ytProbeIframeRef.current?.contentWindow;
      if (!win) return;
      try {
        win.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
      } catch {}
      try {
        win.postMessage('{"event":"listening"}', '*');
      } catch {}
      try {
        win.postMessage(JSON.stringify({ event: 'command', func: 'getDuration', args: [] }), '*');
      } catch {}
      try {
        win.postMessage(JSON.stringify({ event: 'command', func: 'getCurrentTime', args: [] }), '*');
      } catch {}
    };

    const finishProbe = (allowDurationFallback: boolean) => {
      if (done) return;
      const hasCur = typeof latestCur === 'number' && Number.isFinite(latestCur) && latestCur >= 0.5;
      const hasDur = typeof latestDur === 'number' && Number.isFinite(latestDur) && latestDur >= 2 && latestDur <= 86400;
      const expectedElapsedSec = streamPausedRef.current.paused
        ? (streamPausedRef.current.frozenSec ?? null)
        : streamStartRef.current !== null
          ? Math.max(0, Math.floor((Date.now() - streamStartRef.current) / 1000))
          : null;
      const dvrCeiling = hasDur && isLikelyLiveDvrCeiling(latestDur!, latestCur, expectedElapsedSec);
      const isRewoundSample = !dvrCeiling && hasCur && hasDur && latestDur! > 22 && latestDur! - latestCur! > 25;
      if (isRewoundSample && !seekedToLive && !allowDurationFallback) {
        seekedToLive = true;
        try {
          const target = Math.max(0, latestDur! - (latestDur! > 45 ? 6 : 3));
          ytProbeIframeRef.current?.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'seekTo', args: [target, true] }),
            '*',
          );
          ytProbeIframeRef.current?.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
            '*',
          );
        } catch {}
        return;
      }
      // Reject samples stuck near a YouTube Live DVR ceiling (e.g. 3600s / 1:00:00) when the stream is much younger
      const suspiciousDvrEdgeSample =
        dvrCeiling &&
        hasCur &&
        hasDur &&
        latestDur! - latestCur! <= 25 &&
        (expectedElapsedSec === null || expectedElapsedSec < latestDur! - 300);
      // Never use `duration` alone as `ytSeconds` — YouTube Live embeds report DVR caps (1h/12h), not elapsed time
      const reportTime =
        hasCur && !isRewoundSample && !suspiciousDvrEdgeSample
          ? latestCur!
          : null;
      if (reportTime !== null) {
        done = true;
        socketRef.current?.emit('stream:time:report', {
          matchId,
          ytSeconds: reportTime,
          duration: latestDur ?? undefined,
          url: probeStreamUrl,
          force: ytProbeRunKey.force,
        });
        setYtProbeRunKey(null);
      } else if (allowDurationFallback && ytProbeRunKey.force) {
        done = true;
        setLastActionNote('Could not read live video time yet — keep stream playing or set time manually.');
      }
    };

    const onMsg = (e: MessageEvent) => {
      if (!ytProbeIframeRef.current || e.source !== ytProbeIframeRef.current.contentWindow) return;
      let d: any = e.data;
      if (typeof d === 'string') {
        try {
          d = JSON.parse(d);
        } catch {
          return;
        }
      }
      if (!d || typeof d !== 'object') return;
      const info = d.info || (d.event === 'infoDelivery' ? d.info : null);
      if (typeof info?.duration === 'number' && Number.isFinite(info.duration) && info.duration > 0) {
        latestDur = info.duration;
      }
      const cur = info?.currentTime ?? d.currentTime;
      if (typeof cur === 'number' && Number.isFinite(cur) && cur >= 0) {
        latestCur = cur;
      }
      const waitedLongEnough = Date.now() - probeStartedAt >= 2000;
      if (latestCur !== null && latestCur >= 0.5 && (latestDur !== null || waitedLongEnough)) {
        finishProbe(false);
      }
    };

    window.addEventListener('message', onMsg);
    const poll = setInterval(sendProbeHandshake, 1000);
    const t0 = setTimeout(sendProbeHandshake, 500);
    const maxTimeout = setTimeout(() => {
      finishProbe(true);
      setYtProbeRunKey(null);
    }, 7500);

    return () => {
      window.removeEventListener('message', onMsg);
      clearInterval(poll);
      clearTimeout(t0);
      clearTimeout(maxTimeout);
    };
  }, [ytProbeRunKey, probeVideoId, probeStreamUrl, matchId, socketRef]);

  useEffect(() => {
    if (!streamStartSet || streamPaused) return;
    const t = setInterval(() => setClockTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [streamStartSet, streamPaused]);
  const streamClock = streamPaused
    ? Math.max(0, Math.floor(streamFrozenSec ?? 0))
    : streamStartRef.current !== null
      ? Math.max(0, Math.floor((Date.now() - streamStartRef.current) / 1000))
      : null;

  // Sync matchOver from score using maxWickets + chase won check (never unlock a completed match)
  useEffect(() => {
    if (matchLocked) {
      setMatchOver(true);
      return;
    }
    if (!score) return;
    if (score.inning === 1 && score.runs === 0 && score.wickets === 0 && score.overs === 0) {
      setMatchOver(false);
      return;
    }
    const cap = Math.max(1, Math.min(WICKET_CAP, score.maxWickets ?? WICKET_CAP));
    const chaseWon = score.inning === 2 && score.target !== null && score.runs >= score.target;
    if (score.inning === 2 && (score.wickets >= cap || score.overs >= score.totalOvers || chaseWon || score.matchOver)) {
      setMatchOver(true);
    } else {
      setMatchOver(false);
    }
  }, [matchLocked, score?.inning, score?.runs, score?.wickets, score?.overs, score?.totalOvers, score?.target, score?.maxWickets, score?.matchOver]);

  function emitHighlight(type: '4' | '6' | 'W' | 'NB' | 'WD', batter: string, customLabel?: string) {
    if (streamStartRef.current === null && !streamPausedRef.current.paused) setStartWarn(true);
    const ytSeconds = streamPausedRef.current.paused
      ? Math.max(0, Math.floor(streamPausedRef.current.frozenSec ?? 0))
      : streamStartRef.current !== null
        ? Math.floor((Date.now() - streamStartRef.current) / 1000)
        : 0;
    const label =
      customLabel ||
      (type === 'W'
        ? `Wicket! ${batter}`
        : type === '6'
        ? `SIX by ${batter}`
        : type === '4'
        ? `FOUR by ${batter}`
        : type === 'NB'
        ? 'No-Ball!'
        : 'Wide!');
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

  const undoStack = useRef<Array<{ score: MatchScore; freeHit: boolean; dismissed: string[]; retired: string[] }>>([]);
  const [undoCount, setUndoCount] = useState(0);
  const latestScoreRef = useRef<MatchScore | null>(null);
  const lastLocalPushAtRef = useRef(0);
  const lastDeliveryTapAtRef = useRef(0);
  const pendingAckTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const pushInFlightRef = useRef(false);
  const pushQueueRef = useRef<Array<{ payload: QueuedScorePayload; rollback: (reason: string) => void }>>([]);

  // True Offline Scorer Queue (FIFO, persisted in localStorage, idempotent via clientEventId)
  const offlineQueueRef = useRef<QueuedScorePayload[]>([]);
  const flushingQueueRef = useRef(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const [flushingQueue, setFlushingQueue] = useState(false);
  const [isOnline, setIsOnline] = useState(true);

  const syncOfflineQueue = useCallback(
    (next: QueuedScorePayload[]) => {
      const trimmed = next.slice(-OFFLINE_QUEUE_MAX);
      offlineQueueRef.current = trimmed;
      setQueuedCount(trimmed.length);
      writeOfflineQueue(matchId, trimmed);
    },
    [matchId],
  );

  const enqueueOfflinePayload = useCallback(
    (item: QueuedScorePayload) => {
      const cur = offlineQueueRef.current;
      if (cur.some((x) => x.score.clientEventId === item.score.clientEventId)) return;
      syncOfflineQueue([...cur, item]);
    },
    [syncOfflineQueue],
  );

  const removeQueuedEvent = useCallback(
    (clientEventId: string) => {
      const cur = offlineQueueRef.current;
      if (!cur.some((x) => x.score.clientEventId === clientEventId)) return;
      syncOfflineQueue(cur.filter((x) => x.score.clientEventId !== clientEventId));
    },
    [syncOfflineQueue],
  );

  const flushOfflineQueue = useCallback(async () => {
    if (flushingQueueRef.current) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const sock = socketRef.current;
    if (!sock || !sock.connected) return;
    if (offlineQueueRef.current.length === 0) return;

    flushingQueueRef.current = true;
    setFlushingQueue(true);
    let syncedCount = 0;
    try {
      while (offlineQueueRef.current.length > 0) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) break;
        const activeSock = socketRef.current;
        if (!activeSock || !activeSock.connected) break;
        const nextItem = offlineQueueRef.current[0];
        const result = await new Promise<'ok' | 'drop_item' | 'retry_later'>((resolve) => {
          let done = false;
          const timer = setTimeout(() => {
            if (!done) {
              done = true;
              resolve('retry_later');
            }
          }, 3500);
          activeSock.emit(
            'score:update',
            nextItem,
            (res?: { ok?: boolean; dropped?: boolean; duplicate?: boolean; reason?: string }) => {
              if (done) return;
              done = true;
              clearTimeout(timer);
              if (res?.ok || res?.duplicate) {
                resolve('ok');
              } else if (res?.reason && OFFLINE_QUEUE_PERMANENT_REJECTS.has(res.reason)) {
                resolve('drop_item');
              } else {
                resolve('retry_later');
              }
            },
          );
        });
        if (result === 'ok') {
          syncedCount += 1;
          removeQueuedEvent(nextItem.score.clientEventId);
        } else if (result === 'drop_item') {
          removeQueuedEvent(nextItem.score.clientEventId);
        } else {
          break;
        }
      }
      if (syncedCount > 0) {
        setLastActionNote(
          syncedCount === 1
            ? '1 queued ball synced automatically.'
            : `${syncedCount} queued balls synced automatically.`,
        );
      }
    } finally {
      flushingQueueRef.current = false;
      setFlushingQueue(false);
    }
  }, [removeQueuedEvent, socketRef]);

  // Hydrate any unsynced balls saved before a reload/outage
  useEffect(() => {
    const saved = readOfflineQueue(matchId);
    offlineQueueRef.current = saved;
    setQueuedCount(saved.length);
    if (typeof navigator !== 'undefined') setIsOnline(navigator.onLine);
  }, [matchId]);

  // Auto-flush queue when internet returns or socket reconnects
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void flushOfflineQueue();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let cleanupSocket: (() => void) | null = null;
    let cancelled = false;
    const bindSocket = () => {
      if (cancelled) return;
      const sock = socketRef.current;
      if (!sock) {
        retryTimer = setTimeout(bindSocket, 100);
        return;
      }
      const onConnect = () => {
        setIsOnline(typeof navigator === 'undefined' ? true : navigator.onLine);
        void flushOfflineQueue();
      };
      const onPreMatchUpdate = (data: { matchId?: string; preMatch?: any }) => {
        if (data?.matchId && data.matchId !== matchId) return;
        if (data?.preMatch) {
          setCaptainPreMatch(data.preMatch);
          setPreMatchDismissed(false);
        }
      };
      sock.on('connect', onConnect);
      sock.on('prematch:update', onPreMatchUpdate);
      if (sock.connected && offlineQueueRef.current.length > 0) {
        void flushOfflineQueue();
      }
      cleanupSocket = () => {
        sock.off('connect', onConnect);
        sock.off('prematch:update', onPreMatchUpdate);
      };
    };
    bindSocket();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      cleanupSocket?.();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [flushOfflineQueue, socketRef]);

  useEffect(() => {
    if (!score) return;
    const prev = latestScoreRef.current;
    if (!prev || (score.seq ?? 0) >= (prev.seq ?? 0) || Date.now() - lastLocalPushAtRef.current > 2500) {
      latestScoreRef.current = score;
    }
  }, [score]);

  useEffect(() => {
    const timers = pendingAckTimersRef.current;
    return () => {
      for (const t of timers) clearTimeout(t);
      timers.clear();
    };
  }, []);

  const drainPushQueue = useCallback(() => {
    if (pushInFlightRef.current) return;
    const nextEntry = pushQueueRef.current.shift();
    if (!nextEntry) return;
    pushInFlightRef.current = true;
    const { payload, rollback } = nextEntry;
    const clientEventId = payload.score.clientEventId;

    let settled = false;
    let attempts = 0;
    const finishItem = () => {
      pushInFlightRef.current = false;
      if (pushQueueRef.current.length > 0) {
        drainPushQueue();
      }
    };
    const send = () => {
      attempts += 1;
      const activeSock = socketRef.current;
      if (!activeSock || !activeSock.connected || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        settled = true;
        enqueueOfflinePayload(payload);
        // Move any remaining queued pushes into offlineQueueRef in strict FIFO order
        while (pushQueueRef.current.length > 0) {
          const rest = pushQueueRef.current.shift();
          if (rest) enqueueOfflinePayload(rest.payload);
        }
        finishItem();
        return;
      }
      let retryTimer: ReturnType<typeof setTimeout> | null = null;
      const clearRetry = () => {
        if (retryTimer) {
          clearTimeout(retryTimer);
          pendingAckTimersRef.current.delete(retryTimer);
          retryTimer = null;
        }
      };
      const scheduleRetry = (delayMs: number) => {
        if (settled) return;
        if (attempts >= 3) {
          retryTimer = setTimeout(() => {
            if (retryTimer) pendingAckTimersRef.current.delete(retryTimer);
            retryTimer = null;
            if (!settled) {
              settled = true;
              enqueueOfflinePayload(payload);
              finishItem();
            }
          }, delayMs);
          pendingAckTimersRef.current.add(retryTimer);
          return;
        }
        retryTimer = setTimeout(() => {
          if (retryTimer) pendingAckTimersRef.current.delete(retryTimer);
          retryTimer = null;
          if (!settled) send();
        }, delayMs);
        pendingAckTimersRef.current.add(retryTimer);
      };
      activeSock.emit(
        'score:update',
        payload,
        (res?: { ok?: boolean; dropped?: boolean; duplicate?: boolean; reason?: string }) => {
          if (res?.dropped && attempts < 3) {
            clearRetry();
            scheduleRetry(200);
            return;
          }
          if (res?.dropped) {
            settled = true;
            clearRetry();
            enqueueOfflinePayload(payload);
            finishItem();
            return;
          }
          settled = true;
          clearRetry();
          removeQueuedEvent(clientEventId);
          if (res && res.ok === false && !res.duplicate) {
            const reason = res.reason || 'rejected';
            if (OFFLINE_QUEUE_PERMANENT_REJECTS.has(reason)) {
              rollback(reason);
            }
          }
          finishItem();
        },
      );
      scheduleRetry(1000);
    };
    send();
  }, [enqueueOfflinePayload, removeQueuedEvent, socketRef]);

  function push(updated: MatchScore, snapshot?: MatchScore, opts?: { isDelivery?: boolean; isUndo?: boolean }) {
    if (matchLocked) {
      setLastActionNote('Match is completed. Create a new match to play again.');
      return;
    }
    if (!matchId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(matchId)) {
      console.error('ScoreControl push - invalid matchId:', matchId);
      return;
    }
    const prevScore: MatchScore | null = snapshot
      ? structuredClone(snapshot)
      : latestScoreRef.current
        ? structuredClone(latestScoreRef.current)
        : score
          ? structuredClone(score)
          : null;
    const prevFreeHit = freeHit;
    const prevDismissed = [...dismissedBatters];
    const prevRetired = [...retiredHurtBatters];
    const prevBatterPrompt = batterPrompt;
    const prevBowlerPrompt = bowlerPrompt;
    const prevPendingBowlerPrompt = pendingBowlerPrompt;
    const prevMatchOver = matchOver;
    const prevUndoLen = undoStack.current.length;
    if (snapshot) {
      undoStack.current.push({
        score: structuredClone(snapshot),
        freeHit,
        dismissed: [...dismissedBatters],
        retired: [...retiredHurtBatters],
      });
      if (undoStack.current.length > 30) undoStack.current.shift();
      setUndoCount(undoStack.current.length);
    }
    const pressedAt = Date.now();
    const baseSeq = Math.max(updated.seq ?? 0, latestScoreRef.current?.seq ?? 0);
    const stamped: MatchScore = { ...updated, seq: baseSeq + 1 };
    latestScoreRef.current = stamped;
    lastLocalPushAtRef.current = pressedAt;
    writeScorerCachedScore(matchId, stamped);
    const clientEventId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${pressedAt}-${Math.random().toString(16).slice(2)}`;
    const payload: QueuedScorePayload = {
      matchId,
      score: {
        ...stamped,
        clientEventId,
        clientPressedAtMs: pressedAt,
        pressedAgoMs: Math.max(0, Math.min(2500, Date.now() - pressedAt)),
        ...(opts?.isDelivery ? { isDelivery: true } : {}),
        ...(opts?.isUndo ? { isUndo: true } : {}),
      },
    };

    const rollback = (reason: string) => {
      // Only roll back if no newer optimistic update superseded this one
      if (latestScoreRef.current?.seq !== stamped.seq) return;
      if (prevScore) {
        latestScoreRef.current = prevScore;
        writeScorerCachedScore(matchId, prevScore);
      }
      if (snapshot && undoStack.current.length > prevUndoLen) {
        undoStack.current.pop();
        setUndoCount(undoStack.current.length);
      }
      setFreeHit(prevFreeHit);
      setDismissedBatters(prevDismissed);
      setRetiredHurtBatters(prevRetired);
      setBatterPrompt(prevBatterPrompt);
      setBowlerPrompt(prevBowlerPrompt);
      setPendingBowlerPrompt(prevPendingBowlerPrompt);
      setMatchOver(prevMatchOver);
      if (reason === 'hold_blocked') {
        setLastActionNote('No-Spoiler hold active — previous ball was not sent yet. Please wait and tap again.');
      } else if (reason === 'locked') {
        setLastActionNote('Match is completed — update ignored.');
      } else if (reason === 'unauthorized') {
        setLastActionNote('Not authorized to score this match.');
      }
    };

    const browserOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    const sock = socketRef.current;
    // Preserve strict FIFO ordering: if offline, disconnected, or earlier balls are queued, enqueue safely
    if (browserOffline || !sock || !sock.connected || offlineQueueRef.current.length > 0) {
      enqueueOfflinePayload(payload);
      if (!browserOffline && sock?.connected) {
        void flushOfflineQueue();
      }
      return;
    }

    pushQueueRef.current.push({ payload, rollback });
    drainPushQueue();
  }

  function undoLastBall(customNote?: string) {
    if (matchLocked) {
      setLastActionNote('Match is completed — cannot undo after lock.');
      return;
    }
    const entry = undoStack.current.pop();
    if (!entry) return;
    setUndoCount(undoStack.current.length);
    setFreeHit(entry.freeHit);
    setDismissedBatters(entry.dismissed);
    setRetiredHurtBatters(entry.retired);
    setBatterPrompt(false);
    setBowlerPrompt(false);
    setPendingBowlerPrompt(false);
    setWicketModalOpen(false);
    setDismissedBatterLabel('');
    setLastBallWasWicket(false);
    setMatchOver(false);
    applySpoilerHoldUntil(null);
    setLastActionNote(customNote || 'Undid last ball');
    latestScoreRef.current = entry.score;
    lastLocalPushAtRef.current = Date.now();
    writeScorerCachedScore(matchId, entry.score);
    socketRef.current?.emit('score:update', { matchId, score: { ...entry.score, isUndo: true } });
  }

  function field(key: keyof MatchScore, value: any) {
    const cur = latestScoreRef.current ?? score;
    if (!cur) return;
    const next: MatchScore = { ...cur, [key]: value };
    if (key === 'overs' && typeof value === 'number' && Number.isFinite(value)) {
      const lb = getLegalBalls({ overs: value });
      next.legalBalls = lb;
      next.crr = computeCrr(next.runs, lb);
      if (next.target != null) next.rrr = computeRrr(next.target, next.runs, next.totalOvers, lb);
    }
    if (key === 'runs' && typeof value === 'number' && Number.isFinite(value)) {
      const lb = getLegalBalls(next);
      next.crr = computeCrr(value, lb);
      if (next.target != null) next.rrr = computeRrr(next.target, value, next.totalOvers, lb);
    }
    push(next);
  }

  function setActiveBowler(name: string) {
    const cur = latestScoreRef.current ?? score;
    if (!cur) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    const stats = getBowlerCardStats(cur, trimmed);
    push({
      ...cur,
      bowlerName: trimmed,
      bowlerOvers: stats.overs,
      bowlerRuns: stats.runs,
      bowlerWickets: stats.wickets,
      pendingBowler: false,
    });
    setBowlerPrompt(false);
    setNewBowlerName('');
    setLastActionNote(`Bowler set: ${trimmed}${stats.legalBalls > 0 ? ` (${stats.wickets}/${stats.runs}, ${stats.overs} ov)` : ''}`);
  }

  function finishBatterPrompt(nextName?: string) {
    const cur = latestScoreRef.current ?? score;
    if (nextName && cur) {
      const trimmed = nextName.trim();
      if (trimmed) {
        const returning = getBatterCardStats(cur, trimmed);
        const patch =
          dismissedSlot === 'batter2'
            ? {
                batter2Name: trimmed,
                batter2Runs: returning.retired ? returning.runs : 0,
                batter2Balls: returning.retired ? returning.balls : 0,
                batter2Fours: returning.retired ? returning.fours : 0,
                batter2Sixes: returning.retired ? returning.sixes : 0,
              }
            : {
                batter1Name: trimmed,
                batter1Runs: returning.retired ? returning.runs : 0,
                batter1Balls: returning.retired ? returning.balls : 0,
                batter1Fours: returning.retired ? returning.fours : 0,
                batter1Sixes: returning.retired ? returning.sixes : 0,
              };
        const currentRetired = Array.isArray(cur.retiredHurtBatters) ? cur.retiredHurtBatters : retiredHurtBatters;
        const nextRetired = currentRetired.filter((n) => n !== trimmed);
        setRetiredHurtBatters(nextRetired);
        push({
          ...cur,
          ...patch,
          retiredHurtBatters: nextRetired,
          pendingBatterSlot: null,
        });
        setLastActionNote(`${trimmed} in at ${dismissedSlot === 'batter2' ? 'non-striker' : 'striker'}${returning.retired ? ' (returned)' : ''}`);
      }
    }
    setNewBatterName('');
    setDismissedBatterLabel('');
    setBatterPrompt(false);
    if (pendingBowlerPrompt) {
      setPendingBowlerPrompt(false);
      setBowlerPrompt(true);
    }
  }

  function recordDelivery(input: DeliveryInput) {
    const nowTap = Date.now();
    if (nowTap - lastDeliveryTapAtRef.current < 220) return;
    const cur = latestScoreRef.current ?? score;
    if (!cur || matchOver) return;
    if (batterPrompt || bowlerPrompt || inning2OpenerStep === 'select') return;
    const remMs = getSpoilerHoldRemainingMs();
    if (remMs > 0) {
      setLastActionNote(`No-Spoiler hold active — wait ${Math.max(1, Math.ceil(remMs / 1000))}s before scoring the next ball.`);
      return;
    }
    lastDeliveryTapAtRef.current = nowTap;

    const prev = structuredClone(cur);
    const outcome = applyDelivery(cur, input);

    if (spoilerDelayRef.current > 0) {
      applySpoilerHoldUntil(Date.now() + spoilerDelayRef.current * 1000);
    }
    push(outcome.updated, prev, { isDelivery: true });
    setFreeHit(outcome.freeHitNext);
    setWicketModalOpen(false);
    setExtrasModalKind(null);
    setLastActionNote(outcome.summary);

    // Stamp exact delivery/wicket moment so DRS replays jump straight to the ball
    const deliveryYtSec = streamPausedRef.current.paused
      ? Math.max(0, Math.floor(streamPausedRef.current.frozenSec ?? 0))
      : streamStartRef.current !== null
        ? Math.max(0, Math.floor((Date.now() - streamStartRef.current) / 1000))
        : null;
    if (deliveryYtSec !== null) {
      setLastBallYtSeconds(deliveryYtSec);
      if (outcome.wicketFell) setLastWicketYtSeconds(deliveryYtSec);
    }
    setLastBallScoredAtMs(Date.now());
    setLastBallLabel(`${outcome.ballCode || outcome.summary} · ${outcome.updated.overs} ov`);
    setLastBallWasWicket(Boolean(outcome.wicketFell));

    if (outcome.updated.dismissedBatters) setDismissedBatters(outcome.updated.dismissedBatters);
    if (outcome.updated.retiredHurtBatters) setRetiredHurtBatters(outcome.updated.retiredHurtBatters);

    if (outcome.inningSwitched) {
      setDismissedBatters([]);
      setRetiredHurtBatters([]);
      setInning2OpenerStep('select');
      setInning2Opener1('');
      setInning2Opener2('');
      setInning2Bowler('');
      setBatterPrompt(false);
      setBowlerPrompt(false);
      setPendingBowlerPrompt(false);
      setLastActionNote(`Innings over! Target: ${outcome.updated.target}`);
    } else if (outcome.matchOver) {
      setMatchOver(true);
      setBatterPrompt(false);
      setBowlerPrompt(false);
      setPendingBowlerPrompt(false);
      setLastActionNote(outcome.updated.resultText || 'Match over!');
    } else if (outcome.wicketFell || outcome.retiredHurt) {
      if (outcome.pendingBatterSlot) {
        setDismissedSlot(outcome.pendingBatterSlot === 'nonStriker' ? 'batter2' : 'batter1');
        setDismissedBatterLabel(outcome.dismissedName);
        setBatterPromptReason(outcome.retiredHurt ? 'retired_hurt' : 'wicket');
        setNewBatterName('');
        setBatterPrompt(true);
        setBowlerPrompt(false);
        setPendingBowlerPrompt(outcome.overComplete);
      } else if (outcome.overComplete) {
        // Last Man Bats solo active + over ended
        setNewBowlerName('');
        setBowlerPrompt(true);
        setBatterPrompt(false);
        setPendingBowlerPrompt(false);
      }
    } else if (outcome.overComplete) {
      setNewBowlerName('');
      setBowlerPrompt(true);
      setBatterPrompt(false);
      setPendingBowlerPrompt(false);
    }

    if (outcome.highlight) {
      const hlBatter = outcome.highlight === 'W' && outcome.dismissedName ? outcome.dismissedName : (cur.batter1Name || 'Batter');
      const customLabel =
        input.dismissal?.kind === 'run_out' && outcome.highlight === 'W'
          ? `Run Out! ${hlBatter}`
          : undefined;
      emitHighlight(outcome.highlight, hlBatter, customLabel);
    }
  }

  function openWicketModal(
    kind: DismissalKind = 'caught',
    delivery: 'legal' | 'wide' | 'noball' | 'bye' | 'legbye' = 'legal',
    nbCode = 'NB',
  ) {
    if (matchOver || batterPrompt || bowlerPrompt) return;
    const remMs = getSpoilerHoldRemainingMs();
    if (remMs > 0) {
      setLastActionNote(`No-Spoiler hold active — wait ${Math.max(1, Math.ceil(remMs / 1000))}s before next ball.`);
      return;
    }
    setExtrasModalKind(null);
    setWicketInitKind(freeHit && kind === 'caught' ? 'run_out' : kind);
    setWicketInitDelivery(delivery);
    setWicketInitNbCode(nbCode);
    setWicketModalOpen(true);
  }

  function addQuickBall(code: string) {
    if (code === 'W') {
      openWicketModal(freeHit ? 'run_out' : 'caught', 'legal');
      return;
    }
    if (code === 'RO') {
      openWicketModal('run_out', 'legal');
      return;
    }
    if (code === 'WD') {
      recordDelivery({ delivery: 'wide', extraRuns: 0, box: isBoxCricket, freeHitEnabled, freeHit });
      return;
    }
    if (code === 'B') {
      recordDelivery({ delivery: 'bye', extraRuns: 1, box: isBoxCricket, freeHitEnabled, freeHit });
      return;
    }
    if (code === 'Lb') {
      recordDelivery({ delivery: 'legbye', extraRuns: 1, box: isBoxCricket, freeHitEnabled, freeHit });
      return;
    }
    if (isNoBallBall(code)) {
      recordDelivery({
        delivery: 'noball',
        noBallCode: code,
        batRuns: 0,
        box: isBoxCricket,
        freeHitEnabled,
        freeHit,
      });
      return;
    }
    if (code.startsWith('FH-')) {
      const r = parseInt(code.replace('FH-', ''), 10) || 0;
      recordDelivery({ delivery: 'legal', batRuns: r, box: isBoxCricket, freeHitEnabled, freeHit: true });
      return;
    }
    const r = parseInt(code, 10);
    recordDelivery({
      delivery: 'legal',
      batRuns: Number.isFinite(r) ? r : 0,
      box: isBoxCricket,
      freeHitEnabled,
      freeHit,
    });
  }

  function swapStrike() {
    const cur = latestScoreRef.current ?? score;
    if (!cur) return;
    const remMs = getSpoilerHoldRemainingMs();
    if (remMs > 0) {
      setLastActionNote(`No-Spoiler hold active — wait ${Math.max(1, Math.ceil(remMs / 1000))}s.`);
      return;
    }
    push(
      {
        ...cur,
        batter1Name: cur.batter2Name,
        batter1Runs: cur.batter2Runs,
        batter1Balls: cur.batter2Balls,
        batter1Fours: cur.batter2Fours,
        batter1Sixes: cur.batter2Sixes,
        batter2Name: cur.batter1Name,
        batter2Runs: cur.batter1Runs,
        batter2Balls: cur.batter1Balls,
        batter2Fours: cur.batter1Fours,
        batter2Sixes: cur.batter1Sixes,
      },
      structuredClone(cur),
    );
    setLastActionNote('Strike swapped');
  }

  if (!score) {
    return (
      <div className="flex justify-center py-12">
        <div className="w-6 h-6 border-2 border-[var(--gc-border)] border-t-[var(--gc-green)] rounded-full animate-spin" />
      </div>
    );
  }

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
      <div className="flex flex-col gap-4 max-w-xl mx-auto w-full">
        <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-[12px] font-medium text-[var(--gc-text-3)]">1st innings setup</span>
            <h2 className="text-[20px] font-bold text-[var(--gc-text)]">Openers and opening bowler</h2>
            <span className="text-[var(--gc-text-2)] text-sm">
              {score.battingTeam} batting. Choose two openers and the opening bowler.
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[var(--gc-green-ink)] text-xs font-semibold">Opener 1 (On Strike)</label>
            {batSquad.length > 0 ? (
              <select
                value={opener1}
                onChange={(e) => setOpener1(e.target.value)}
                className="min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
              >
                <option value="">-- Select --</option>
                {batSquad.filter((p) => p !== opener2).map((p, i) => (
                  <option key={i} value={p}>{p}</option>
                ))}
              </select>
            ) : (
              <input
                value={opener1}
                onChange={(e) => setOpener1(e.target.value)}
                placeholder="Opener 1 name"
                className="min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)]"
              />
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[var(--gc-text-2)] text-xs font-semibold">Opener 2 (Non-striker)</label>
            {batSquad.length > 0 ? (
              <select
                value={opener2}
                onChange={(e) => setOpener2(e.target.value)}
                className="min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
              >
                <option value="">-- Select --</option>
                {batSquad.filter((p) => p !== opener1).map((p, i) => (
                  <option key={i} value={p}>{p}</option>
                ))}
              </select>
            ) : (
              <input
                value={opener2}
                onChange={(e) => setOpener2(e.target.value)}
                placeholder="Opener 2 name"
                className="min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)]"
              />
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[var(--gc-live-ink)] text-xs font-semibold">Opening Bowler</label>
            {bowlSquad.length > 0 ? (
              <select
                value={openingBowler}
                onChange={(e) => setOpeningBowler(e.target.value)}
                className="min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-live)]"
              >
                <option value="">-- Select --</option>
                {bowlSquad.map((p, i) => (
                  <option key={i} value={p}>{p}</option>
                ))}
              </select>
            ) : (
              <input
                value={openingBowler}
                onChange={(e) => setOpeningBowler(e.target.value)}
                placeholder="Bowler name"
                className="min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-live)] placeholder-[var(--gc-text-3)]"
              />
            )}
          </div>
          <button
            disabled={!canStart}
            onClick={() => {
              const cur = latestScoreRef.current ?? score;
              push({
                ...cur,
                batter1Name: opener1,
                batter1Runs: 0,
                batter1Balls: 0,
                batter1Fours: 0,
                batter1Sixes: 0,
                batter2Name: opener2,
                batter2Runs: 0,
                batter2Balls: 0,
                batter2Fours: 0,
                batter2Sixes: 0,
                bowlerName: openingBowler,
                bowlerOvers: 0,
                bowlerRuns: 0,
                bowlerWickets: 0,
                teamHome: teamHome || cur.teamHome,
                teamAway: teamAway || cur.teamAway,
              });
              setOpenerStep('playing');
            }}
            className="w-full min-h-[46px] rounded-xl bg-[var(--gc-green)] disabled:opacity-40 text-[var(--gc-bg)] font-bold text-sm transition-all hover:brightness-110"
          >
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
      <div className="flex flex-col gap-4 max-w-xl mx-auto w-full">
        <div className="bg-[var(--gc-slate-tint)] border border-[var(--gc-border)] rounded-2xl px-4 py-3 flex items-center justify-between gap-2">
          <span className="text-[var(--gc-slate-ink)] font-bold text-sm">2nd Inning</span>
          <span className="text-[var(--gc-text-2)] text-sm tabular-nums">
            {score.battingTeam} need {score.target} runs
          </span>
        </div>
        <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-5 sm:p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-[20px] font-bold text-[var(--gc-text)]">2nd inning openers and bowler</h2>
            <span className="text-[var(--gc-text-2)] text-sm">{score.battingTeam} batting.</span>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[var(--gc-green-ink)] text-xs font-semibold">Opener 1 (On Strike)</label>
            {batSquad2.length > 0 ? (
              <select
                value={inning2Opener1}
                onChange={(e) => setInning2Opener1(e.target.value)}
                className="min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
              >
                <option value="">-- Select --</option>
                {batSquad2.filter((p) => p !== inning2Opener2).map((p, i) => (
                  <option key={i} value={p}>{p}</option>
                ))}
              </select>
            ) : (
              <input
                value={inning2Opener1}
                onChange={(e) => setInning2Opener1(e.target.value)}
                placeholder="Opener 1 name"
                className="min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)]"
              />
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[var(--gc-text-2)] text-xs font-semibold">Opener 2 (Non-striker)</label>
            {batSquad2.length > 0 ? (
              <select
                value={inning2Opener2}
                onChange={(e) => setInning2Opener2(e.target.value)}
                className="min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
              >
                <option value="">-- Select --</option>
                {batSquad2.filter((p) => p !== inning2Opener1).map((p, i) => (
                  <option key={i} value={p}>{p}</option>
                ))}
              </select>
            ) : (
              <input
                value={inning2Opener2}
                onChange={(e) => setInning2Opener2(e.target.value)}
                placeholder="Opener 2 name"
                className="min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)]"
              />
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[var(--gc-live-ink)] text-xs font-semibold">Opening Bowler</label>
            {bowlSquad2.length > 0 ? (
              <select
                value={inning2Bowler}
                onChange={(e) => setInning2Bowler(e.target.value)}
                className="min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-live)]"
              >
                <option value="">-- Select --</option>
                {bowlSquad2.map((p, i) => (
                  <option key={i} value={p}>{p}</option>
                ))}
              </select>
            ) : (
              <input
                value={inning2Bowler}
                onChange={(e) => setInning2Bowler(e.target.value)}
                placeholder="Bowler name"
                className="min-h-[44px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-live)] placeholder-[var(--gc-text-3)]"
              />
            )}
          </div>
          <button
            disabled={!canStart2}
            onClick={() => {
              const cur = latestScoreRef.current ?? score;
              push({
                ...cur,
                batter1Name: inning2Opener1,
                batter1Runs: 0,
                batter1Balls: 0,
                batter1Fours: 0,
                batter1Sixes: 0,
                batter2Name: inning2Opener2,
                batter2Runs: 0,
                batter2Balls: 0,
                batter2Fours: 0,
                batter2Sixes: 0,
                bowlerName: inning2Bowler,
                bowlerOvers: 0,
                bowlerRuns: 0,
                bowlerWickets: 0,
              });
              setInning2OpenerStep('playing');
            }}
            className="w-full min-h-[46px] rounded-xl bg-[var(--gc-brand)] disabled:opacity-40 text-[var(--gc-brand-on)] font-bold text-sm transition-all hover:bg-[var(--gc-brand-press)]"
          >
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

    if (setupStep === 'toss') {
      return (
        <div className="flex flex-col gap-4 max-w-xl mx-auto w-full">
          <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-5 sm:p-6 flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-[var(--gc-text-3)]">Step 1</span>
              <h2 className="text-[20px] font-bold text-[var(--gc-text)]">Toss — Who won?</h2>
              <span className="text-[var(--gc-text-2)] text-sm">Choose the toss winner and their decision</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[t1, t2].map((t) => (
                <button
                  key={t}
                  onClick={() => setTossWinner(t)}
                  className={`min-h-[54px] rounded-xl font-bold text-sm border transition-all ${
                    tossWinner === t
                      ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]'
                      : 'bg-[var(--gc-glass-field)] border-[var(--gc-glass-line)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            {tossWinner && (
              <>
                <span className="text-[var(--gc-text-2)] text-sm">{tossWinner} chose:</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {['Batting', 'Bowling'].map((choice) => {
                    const batFirst = choice === 'Batting' ? tossWinner : tossWinner === t1 ? t2 : t1;
                    return (
                      <button
                        key={choice}
                        onClick={() => setTossBatFirst(batFirst)}
                        className={`min-h-[54px] rounded-xl font-bold text-sm border transition-all ${
                          tossBatFirst === batFirst
                            ? 'bg-[var(--gc-green-tint)] border-[var(--gc-green)] text-[var(--gc-green-ink)]'
                            : 'bg-[var(--gc-glass-field)] border-[var(--gc-glass-line)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)]'
                        }`}
                      >
                        {choice} First
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            {tossBatFirst && (
              <button
                onClick={() => {
                  if (squadsAlreadySaved) {
                    const bowlFirst = tossBatFirst === t1 ? t2 : t1;
                    const cur = latestScoreRef.current ?? score;
                    push({
                      ...cur,
                      battingTeam: tossBatFirst,
                      bowlingTeam: bowlFirst,
                      teamHome: t1,
                      teamAway: t2,
                      tossInfo: `${tossWinner} won toss, chose to ${tossBatFirst === tossWinner ? 'bat' : 'bowl'} first`,
                    });
                    setBattingTeamInning1(tossBatFirst);
                    setSetupStep('playing');
                  } else {
                    setSetupStep('playing11');
                  }
                }}
                className="w-full min-h-[46px] rounded-xl bg-[var(--gc-green)] text-[var(--gc-bg)] font-bold text-sm transition-all hover:brightness-110"
              >
                {squadsAlreadySaved ? 'Start the match' : 'Next: Playing XI'}
              </button>
            )}
          </div>
          <button
            onClick={() => {
              setSetupStep('playing');
              if (tossBatFirst) {
                const bowlFirst = tossBatFirst === t1 ? t2 : t1;
                const cur = latestScoreRef.current ?? score;
                push({
                  ...cur,
                  battingTeam: tossBatFirst,
                  bowlingTeam: bowlFirst,
                  teamHome: t1,
                  teamAway: t2,
                  tossInfo: `${tossWinner} won toss, chose to ${tossBatFirst === tossWinner ? 'bat' : 'bowl'} first`,
                });
                setBattingTeamInning1(tossBatFirst);
              }
            }}
            className="text-[var(--gc-text-3)] text-xs text-center hover:text-[var(--gc-text-2)] transition-colors py-1"
          >
            Skip setup → Manual mode
          </button>
        </div>
      );
    }

    if (setupStep === 'playing11') {
      const batFirst = tossBatFirst || t1;
      const bowlFirst = batFirst === t1 ? t2 : t1;
      return (
        <div className="flex flex-col gap-4">
          <div className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-5 sm:p-6 flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-[var(--gc-text-3)]">Step 2</span>
              <h2 className="text-[20px] font-bold text-[var(--gc-text)]">Playing XI Sheet</h2>
              <span className="text-[var(--gc-text-2)] text-sm">
                Add player rows as needed (max {MAX_TEAM_PLAYERS} per team — works for 4v4, 6v6, or 11v11).
              </span>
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
                const squad1 = p11Home.map((s) => s.trim()).filter(Boolean).slice(0, MAX_TEAM_PLAYERS);
                const squad2 = p11Away.map((s) => s.trim()).filter(Boolean).slice(0, MAX_TEAM_PLAYERS);
                setHomeSquad(squad1);
                setAwaySquad(squad2);
                setBattingTeamInning1(batFirst);
                setSquadsAlreadySaved(true);
                apiFetch(
                  `/api/matches/${matchId}/squad`,
                  {
                    method: 'PATCH',
                    body: JSON.stringify({ home_squad: squad1, away_squad: squad2 }),
                  },
                  token ?? undefined,
                ).catch(() => {});
                const cur = latestScoreRef.current ?? score;
                push({
                  ...cur,
                  battingTeam: batFirst,
                  bowlingTeam: bowlFirst,
                  teamHome: t1,
                  teamAway: t2,
                  tossInfo: `${tossWinner} won toss, chose to ${tossBatFirst === tossWinner ? 'bat' : 'bowl'} first`,
                });
                setSetupStep('playing');
              }}
              className="w-full min-h-[46px] rounded-xl bg-[var(--gc-green)] text-[var(--gc-bg)] font-bold text-sm transition-all hover:brightness-110"
            >
              Start the match
            </button>
          </div>
          <button
            onClick={() => {
              setBattingTeamInning1(batFirst);
              const cur = latestScoreRef.current ?? score;
              push({
                ...cur,
                battingTeam: batFirst,
                bowlingTeam: bowlFirst,
                teamHome: t1,
                teamAway: t2,
                tossInfo: `${tossWinner} won toss, chose to ${tossBatFirst === tossWinner ? 'bat' : 'bowl'} first`,
              });
              setSetupStep('playing');
            }}
            className="text-[var(--gc-text-3)] text-xs text-center hover:text-[var(--gc-text-2)] transition-colors py-1"
          >
            Skip Playing 11 → Start without list
          </button>
        </div>
      );
    }
  }

  // Computed live stats
  const legalBalls = getLegalBalls(score);
  const crrVal = computeCrr(score.runs, legalBalls);
  const ballsLeft = score.target != null ? computeBallsRemaining(score.totalOvers, legalBalls) : 0;
  const runsNeeded = score.target != null ? Math.max(0, score.target - score.runs) : 0;
  const rrrVal = score.target != null ? computeRrr(score.target, score.runs, score.totalOvers, legalBalls) : 0;
  const batter1SR = score.batter1Balls > 0 ? ((score.batter1Runs / score.batter1Balls) * 100).toFixed(0) : '0';
  const batter2SR = score.batter2Balls > 0 ? ((score.batter2Runs / score.batter2Balls) * 100).toFixed(0) : '0';
  const bowlerStats = getBowlerCardStats(score, score.bowlerName || '');
  const bowlerDisplayOvers = bowlerStats.legalBalls > 0 ? bowlerStats.overs : score.bowlerOvers;
  const bowlerDisplayRuns = bowlerStats.legalBalls > 0 ? bowlerStats.runs : score.bowlerRuns;
  const bowlerDisplayWkts = bowlerStats.legalBalls > 0 ? bowlerStats.wickets : score.bowlerWickets;
  const bowlerEcon =
    bowlerStats.legalBalls > 0 ? ((bowlerStats.runs * 6) / bowlerStats.legalBalls).toFixed(1) : '0.0';

  const resultLabel =
    score.resultText ||
    (score.target && score.runs >= score.target
      ? `${score.battingTeam} won by ${Math.max(1, maxWickets - score.wickets)} wickets`
      : score.target && score.runs === score.target - 1
      ? 'Match tied'
      : score.wickets >= maxWickets
      ? `${score.bowlingTeam} won by ${Math.max(0, (score.target ?? 0) - score.runs - 1)} runs (All out)`
      : `${score.bowlingTeam} won by ${Math.max(0, (score.target ?? 0) - score.runs - 1)} runs (${score.totalOvers} overs)`);

  // Eligible batters for replacement prompt (includes retired hurt batters so they can return!)
  const otherCreaseBatter = dismissedSlot === 'batter2' ? score.batter1Name : score.batter2Name;
  const eligibleReplacementBatters = battingSquad.filter(
    (p) => !dismissedBatters.includes(p) && p !== otherCreaseBatter,
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Modals */}
      <WicketModal
        open={wicketModalOpen}
        onClose={() => setWicketModalOpen(false)}
        score={score}
        bowlingSquad={bowlingSquad}
        boxCricket={isBoxCricket}
        freeHit={freeHit}
        freeHitEnabled={freeHitEnabled}
        initialKind={wicketInitKind}
        initialDelivery={wicketInitDelivery}
        initialNoBallCode={wicketInitNbCode}
        onConfirm={recordDelivery}
      />

      <ExtrasModal
        kind={extrasModalKind}
        onClose={() => setExtrasModalKind(null)}
        boxCricket={isBoxCricket}
        freeHit={freeHit}
        freeHitEnabled={freeHitEnabled}
        onConfirm={recordDelivery}
        onSwitchToWicket={(kind, delivery, nbCode) => openWicketModal(kind, delivery, nbCode)}
      />

      {/* End Match Modal */}
      {endMatchPrompt && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/80 p-4"
          onClick={(e) => { if (e.target === e.currentTarget) { setEndMatchPrompt(false); setEndMatchTitle(''); } }}
        >
          <div className="bg-[var(--gc-raised)] border border-[var(--gc-border-strong)] rounded-2xl p-6 flex flex-col gap-4 w-full max-w-sm shadow-2xl">
            <div className="flex flex-col gap-1">
              <span className="gc-h3 text-[var(--gc-text)]">End Match &amp; Save Highlights</span>
              <span className="text-[var(--gc-text-2)] text-sm">
                This match will be ended and locked. Final score, scorecard, highlights, reels, and leaderboard stats will be saved. Use Create New Match to start another match.
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-[var(--gc-text-3)] text-xs">Match name (shown in the summary)</label>
              <input
                autoFocus
                value={endMatchTitle}
                onChange={(e) => setEndMatchTitle(e.target.value)}
                placeholder={matchTitle}
                className="min-h-[42px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-brand)] placeholder-[var(--gc-text-3)]"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setBatterPrompt(false);
                  setBowlerPrompt(false);
                  setPendingBowlerPrompt(false);
                  setMatchLocked(true);
                  setMatchOver(true);
                  setLastActionNote('Ending match & saving highlights...');
                  socketRef.current?.emit('match:end', {
                    matchId,
                    matchTitle: endMatchTitle.trim() || matchTitle,
                  });
                  setEndMatchPrompt(false);
                  setEndMatchTitle('');
                }}
                className="flex-1 min-h-[44px] bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] text-[var(--gc-brand-on)] font-semibold px-4 rounded-xl text-sm transition-colors flex items-center justify-center gap-2"
              >
                End Match &amp; Save
              </button>
              <button
                onClick={() => {
                  setEndMatchPrompt(false);
                  setEndMatchTitle('');
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--gc-glass-field)] border border-[var(--gc-border)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] text-sm transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Match Control Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <p className="text-[var(--gc-text)] font-semibold text-[15px] truncate">{matchTitle}</p>
          <p className="text-[var(--gc-text-3)] text-xs">
            Live sync enabled · {score.matchType}{isBoxCricket ? ' · Free Hit + NB variants' : freeHitEnabled ? ' · Free Hit on NB' : ''}
            {score.lastManBats ? ' · Last Man Bats' : ''}
            {maxWickets < 10 ? ` · ${maxWickets} wkts max` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {summaryReady && (
            <a
              href={`/match/${matchId}/watch?tab=report`}
              target="_blank"
              rel="noreferrer"
              className="min-h-[38px] text-xs font-semibold text-[var(--gc-green-ink)] border border-[var(--gc-green)] px-3 rounded-lg hover:bg-[var(--gc-green-tint)] transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              Report
            </a>
          )}
          <button
            type="button"
            onClick={() => setEndMatchPrompt(true)}
            className="min-h-[38px] text-xs font-semibold text-[var(--gc-live-ink)] border border-[var(--gc-border)] px-3.5 rounded-lg hover:bg-[var(--gc-live-tint)] hover:border-[var(--gc-live)]/40 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            End Match
          </button>
        </div>
      </div>

      {/* Banners */}
      {score.inning === 2 && score.runs === 0 && score.wickets === 0 && score.overs === 0 && (
        <div className="bg-[var(--gc-slate-tint)] border border-[var(--gc-border)] rounded-2xl px-4 py-3 flex items-center justify-between gap-2">
          <span className="text-[var(--gc-slate-ink)] font-bold text-sm">2nd Inning Start</span>
          <span className="text-[var(--gc-text-2)] text-sm tabular-nums">{score.battingTeam} need {score.target} runs</span>
        </div>
      )}

      {(matchOver || matchLocked) && (
        <div className="bg-[var(--gc-ochre-tint)] border border-[var(--gc-ochre)] rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-x-2 gap-y-0.5 flex-wrap">
              <CompletionCheckmark size={18} label="Match completed" />
              <span className="text-[var(--gc-ochre-ink)] font-bold text-sm">Match Completed · Locked</span>
              {resultLabel && (
                <span className="text-[var(--gc-text)] text-sm font-medium break-words">{resultLabel}</span>
              )}
            </div>
            <p className="text-[12.5px] text-[var(--gc-text-2)] mt-0.5 leading-snug">
              Scoring is locked for finished matches. Create a new match to play again.
            </p>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
            <a
              href={`/match/${matchId}/highlights`}
              className="flex-1 sm:flex-none min-h-[38px] px-3.5 rounded-xl border border-[var(--gc-border-strong)] bg-[var(--gc-surface)] text-[var(--gc-text)] text-[12.5px] font-semibold inline-flex items-center justify-center whitespace-nowrap hover:border-[var(--gc-green)] transition-colors"
            >
              Highlights
            </a>
            <a
              href="/admin"
              className="flex-1 sm:flex-none min-h-[38px] px-3.5 rounded-xl bg-[var(--gc-brand)] text-[var(--gc-brand-on)] text-[12.5px] font-semibold inline-flex items-center justify-center whitespace-nowrap hover:bg-[var(--gc-brand-press)] transition-colors"
            >
              New Match
            </a>
          </div>
        </div>
      )}

      {(!isOnline || queuedCount > 0) && (
        <div
          className={`rounded-2xl border px-4 py-2.5 flex items-center justify-between gap-3 flex-wrap ${
            !isOnline
              ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)]/60'
              : 'bg-[var(--gc-slate-tint)] border-[var(--gc-border-strong)]'
          }`}
          role="status"
          aria-live="polite"
        >
          <span
            className={`text-[12.5px] font-semibold tabular-nums ${
              !isOnline ? 'text-[var(--gc-ochre-ink)]' : 'text-[var(--gc-text)]'
            }`}
          >
            {!isOnline
              ? queuedCount > 0
                ? `Offline · ${queuedCount} ${queuedCount === 1 ? 'ball' : 'balls'} saved locally — auto-sync when online`
                : 'Offline · New balls will save locally and auto-sync'
              : `${queuedCount} ${queuedCount === 1 ? 'ball' : 'balls'} pending sync`}
          </span>
          {isOnline && queuedCount > 0 && (
            <button
              type="button"
              disabled={flushingQueue}
              onClick={() => void flushOfflineQueue()}
              className="min-h-[32px] px-3 rounded-lg bg-[var(--gc-brand)] text-[var(--gc-brand-on)] text-[12px] font-semibold hover:bg-[var(--gc-brand-press)] transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {flushingQueue ? 'Syncing…' : 'Sync now'}
            </button>
          )}
        </div>
      )}

      {captainPreMatch &&
        !preMatchDismissed &&
        !matchLocked &&
        !matchOver &&
        score.inning === 1 &&
        score.runs === 0 &&
        score.wickets === 0 &&
        score.overs === 0 && (
          <div className="rounded-2xl border border-[var(--gc-ochre)]/50 bg-[var(--gc-ochre-tint)] px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0 flex flex-col gap-0.5">
              <p className="text-[12.5px] font-bold text-[var(--gc-ochre-ink)]">
                Captain Pre-Match Setup Ready
              </p>
              <p className="text-[12px] text-[var(--gc-text)] leading-snug">
                {captainPreMatch.rules.matchType} · {captainPreMatch.rules.totalOvers} ov
                {captainPreMatch.rules.lastManBats ? ' · Last Man Bats' : ''}
                {captainPreMatch.rules.oneBounceOut ? ' · One-Bounce Out' : ''}
                {captainPreMatch.toss.status === 'done' && captainPreMatch.toss.winnerTeam
                  ? ` · Toss: ${captainPreMatch.toss.winnerTeam}${captainPreMatch.toss.decision ? ` (${captainPreMatch.toss.decision} first)` : ''}`
                  : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const cur = latestScoreRef.current ?? score;
                  if (!cur) return;
                  const r = captainPreMatch.rules;
                  const t = captainPreMatch.toss;
                  const next: MatchScore = {
                    ...cur,
                    matchType: r.matchType,
                    totalOvers: r.totalOvers,
                    lastManBats: r.lastManBats,
                    freeHitEnabled: r.matchType === 'Box Cricket' ? true : r.freeHitEnabled,
                    maxWickets: r.maxWickets,
                    ...(t.battingFirstTeam ? { battingTeam: t.battingFirstTeam } : {}),
                    ...(t.bowlingFirstTeam ? { bowlingTeam: t.bowlingFirstTeam } : {}),
                  };
                  if (t.winnerTeam) setTossWinner(t.winnerTeam);
                  if (t.battingFirstTeam) {
                    setBattingTeamInning1(t.battingFirstTeam);
                  }
                  push(next);
                  setPreMatchDismissed(true);
                  setLastActionNote('Applied captain rules & toss to match.');
                }}
                className="min-h-[34px] px-3.5 rounded-lg bg-[var(--gc-brand)] text-[var(--gc-brand-on)] text-[12px] font-bold hover:bg-[var(--gc-brand-press)] cursor-pointer whitespace-nowrap"
              >
                Apply to Match
              </button>
              <button
                type="button"
                aria-label="Dismiss captain setup"
                onClick={() => setPreMatchDismissed(true)}
                className="min-h-[34px] px-2 text-xs text-[var(--gc-text-3)] hover:text-[var(--gc-text)] cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

      {/* Hero Live Scoreboard Strip */}
      <section className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[12px] text-[var(--gc-text-3)]">
              <span>{score.inning === 2 ? '2nd innings' : '1st innings'}</span>
              {score.bowlingTeam && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">vs {score.bowlingTeam}</span>
                </>
              )}
              {freeHit && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[var(--gc-plum-ink)] font-semibold">Free Hit</span>
                </>
              )}
            </div>
            <div className="flex items-baseline gap-3 mt-1 flex-wrap">
              <span
                className="text-[var(--gc-text)] text-[32px] sm:text-[40px] leading-none tabular-nums tracking-[0.01em]"
                style={{ fontFamily: 'var(--font-gc-display), Barlow Condensed, sans-serif', fontWeight: 700 }}
              >
                {score.battingTeam || 'Team'} {score.runs}/{score.wickets}
              </span>
              <span className="text-[var(--gc-text-2)] text-[15px] tabular-nums">
                ({score.overs}/{score.totalOvers} ov)
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] tabular-nums text-[var(--gc-text-2)]">
            <span>CRR <strong className="text-[var(--gc-text)]">{crrVal.toFixed(2)}</strong></span>
            {score.inning === 2 && score.target != null && (
              <>
                <span>Target <strong className="text-[var(--gc-ochre-ink)]">{score.target}</strong></span>
                <span>RRR <strong className="text-[var(--gc-text)]">{rrrVal.toFixed(2)}</strong></span>
                {!matchOver && runsNeeded > 0 && (
                  <span className="text-[var(--gc-green-ink)] font-semibold">
                    Need {runsNeeded} off {ballsLeft}b
                  </span>
                )}
              </>
            )}
            <span>P&apos;ship <strong className="text-[var(--gc-text)]">{score.partnership}({score.partnershipBalls})</strong></span>
            <span>Extras <strong className="text-[var(--gc-text)]">{score.extras ?? 0}</strong></span>
          </div>
        </div>

        {/* Recent Balls Timeline */}
        <div className="pt-2.5 border-t border-[var(--gc-border)] flex items-center gap-2 overflow-x-auto no-scrollbar">
          <span className="text-[11.5px] text-[var(--gc-text-3)] shrink-0">Recent</span>
          {score.lastBalls.length === 0 ? (
            <span className="text-[12px] text-[var(--gc-text-3)]">No balls bowled yet</span>
          ) : (
            score.lastBalls.slice(-12).map((b, i) => (
              <span
                key={`${i}-${b}`}
                title={b}
                className={`min-w-[30px] h-[30px] px-1.5 rounded-full text-[11px] flex items-center justify-center shrink-0 tabular-nums ${ballChipStyle(b, isBoxCricket)}`}
              >
                {ballChipText(b)}
              </span>
            ))
          )}
        </div>
      </section>

      {/* Main 2-Column Scorer Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.4fr)_minmax(340px,1fr)] gap-4 items-start">
        {/* LEFT COLUMN: Active Crease + Prompts + Ball Pad */}
        <div className="flex flex-col gap-4 min-w-0">
          {/* Active Crease Strip */}
          <section className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--gc-border)]">
            <div className="min-w-0 sm:pr-3 flex flex-col gap-0.5">
              <span className="text-[11px] font-semibold text-[var(--gc-green-ink)]">On strike *</span>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[14.5px] font-semibold text-[var(--gc-text)] truncate">
                  {score.batter1Name || 'Select batter'}
                </span>
                <span className="text-[14px] font-bold tabular-nums text-[var(--gc-text)] shrink-0">
                  {score.batter1Runs}<span className="text-[12px] font-normal text-[var(--gc-text-3)]">({score.batter1Balls})</span>
                </span>
              </div>
              <span className="text-[11.5px] tabular-nums text-[var(--gc-text-3)]">
                4s: {score.batter1Fours} · 6s: {score.batter1Sixes} · SR {batter1SR}
              </span>
            </div>

            <div className="min-w-0 pt-3 sm:pt-0 sm:px-3 flex flex-col gap-0.5">
              <span className="text-[11px] font-medium text-[var(--gc-text-3)]">Non-striker</span>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[14.5px] font-medium text-[var(--gc-text-2)] truncate">
                  {score.batter2Name || (score.lastManBats && score.wickets >= maxWickets - 1 ? 'Solo batting' : 'Select batter')}
                </span>
                <span className="text-[14px] font-semibold tabular-nums text-[var(--gc-text-2)] shrink-0">
                  {score.batter2Name ? (
                    <>{score.batter2Runs}<span className="text-[12px] font-normal text-[var(--gc-text-3)]">({score.batter2Balls})</span></>
                  ) : '—'}
                </span>
              </div>
              <span className="text-[11.5px] tabular-nums text-[var(--gc-text-3)]">
                {score.batter2Name ? `4s: ${score.batter2Fours} · 6s: ${score.batter2Sixes} · SR ${batter2SR}` : 'No partner'}
              </span>
            </div>

            <div className="min-w-0 pt-3 sm:pt-0 sm:pl-3 flex flex-col gap-0.5">
              <span className="text-[11px] font-semibold text-[var(--gc-live-ink)]">Bowler</span>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[14.5px] font-semibold text-[var(--gc-text)] truncate">
                  {score.bowlerName || 'Select bowler'}
                </span>
                <span className="text-[14px] font-bold tabular-nums text-[var(--gc-text)] shrink-0">
                  {bowlerDisplayWkts}/{bowlerDisplayRuns}
                </span>
              </div>
              <span className="text-[11.5px] tabular-nums text-[var(--gc-text-3)]">
                {bowlerDisplayOvers} ov · Econ {bowlerEcon}
              </span>
            </div>
          </section>

          {/* Targeted Prompt: New batter after Wicket / Run Out / Retired Hurt */}
          {batterPrompt && (
            <section className="bg-[var(--gc-surface)] border border-[var(--gc-live)]/50 rounded-2xl p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11.5px] font-semibold text-[var(--gc-live-ink)]">
                    {batterPromptReason === 'retired_hurt' ? 'Retired hurt' : 'Wicket'}
                    {dismissedBatterLabel ? ` · Out: ${dismissedBatterLabel}` : ''}
                    {' · '}Slot: {dismissedSlot === 'batter2' ? 'Non-striker' : 'On strike'}
                  </p>
                  <p className="text-[var(--gc-text)] font-semibold text-[15px]">
                    Choose {batterPromptReason === 'retired_hurt' ? 'replacement' : 'new'} batter
                    {pendingBowlerPrompt ? ' (next bowler after this)' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => finishBatterPrompt()}
                  className="text-xs text-[var(--gc-text-3)] hover:text-[var(--gc-text)] px-2.5 py-1.5 rounded-lg"
                >
                  Skip
                </button>
              </div>
              {eligibleReplacementBatters.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {eligibleReplacementBatters.map((player, i) => {
                    const isRet = retiredHurtBatters.includes(player);
                    return (
                      <button
                        key={`batter-${i}-${player}`}
                        type="button"
                        onClick={() => finishBatterPrompt(player)}
                        className="min-h-[40px] px-3 py-2 rounded-xl bg-[var(--gc-raised)] hover:bg-[var(--gc-green-tint)] border border-[var(--gc-border)] hover:border-[var(--gc-green)] text-[var(--gc-text)] text-sm font-medium transition-colors"
                      >
                        {player}
                        {isRet ? ' (Ret. hurt)' : ''}
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="flex gap-2">
                <input
                  value={newBatterName}
                  onChange={(e) => setNewBatterName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newBatterName.trim()) finishBatterPrompt(newBatterName);
                  }}
                  placeholder="Or type new batter name"
                  className="flex-1 min-h-[42px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-[var(--gc-text)] text-sm outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)]"
                />
                <button
                  type="button"
                  disabled={!newBatterName.trim()}
                  onClick={() => finishBatterPrompt(newBatterName)}
                  className="min-h-[42px] px-5 rounded-xl bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] disabled:opacity-40 text-[var(--gc-brand-on)] text-sm font-semibold"
                >
                  Set
                </button>
              </div>
            </section>
          )}

          {/* Targeted Prompt: Next bowler after Over Complete */}
          {!batterPrompt && bowlerPrompt && (
            <section className="bg-[var(--gc-surface)] border border-[var(--gc-brand)]/50 rounded-2xl p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11.5px] font-semibold text-[var(--gc-ochre-ink)]">Over complete</p>
                  <p className="text-[var(--gc-text)] font-semibold text-[15px]">Pick the next bowler</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBowlerPrompt(false);
                    setNewBowlerName('');
                  }}
                  className="text-xs text-[var(--gc-text-3)] hover:text-[var(--gc-text)] px-2.5 py-1.5 rounded-lg"
                >
                  Skip
                </button>
              </div>
              {bowlingSquad.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {bowlingSquad
                    .filter((p) => p !== score.bowlerName)
                    .map((player, i) => {
                      const prev = getBowlerCardStats(score, player);
                      return (
                        <button
                          key={`bowler-${i}-${player}`}
                          type="button"
                          onClick={() => setActiveBowler(player)}
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-[var(--gc-raised)] hover:bg-[var(--gc-slate-tint)] border border-[var(--gc-border)] hover:border-[var(--gc-slate)] text-[var(--gc-text)] text-sm font-medium transition-colors"
                        >
                          {player}
                          {prev.legalBalls > 0 ? (
                            <span className="text-[11.5px] text-[var(--gc-text-3)] ml-1.5 tabular-nums">
                              {prev.wickets}/{prev.runs} ({prev.overs})
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                </div>
              )}
              <div className="flex gap-2">
                <input
                  value={newBowlerName}
                  onChange={(e) => setNewBowlerName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newBowlerName.trim()) setActiveBowler(newBowlerName);
                  }}
                  placeholder="Or type bowler name"
                  className="flex-1 min-h-[42px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-[var(--gc-text)] text-sm outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)]"
                />
                <button
                  type="button"
                  disabled={!newBowlerName.trim()}
                  onClick={() => setActiveBowler(newBowlerName)}
                  className="min-h-[42px] px-5 rounded-xl bg-[var(--gc-brand)] hover:bg-[var(--gc-brand-press)] disabled:opacity-40 text-[var(--gc-brand-on)] text-sm font-semibold"
                >
                  Set
                </button>
              </div>
            </section>
          )}

          {/* Primary Ball Scoring Pad */}
          <section className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <h2 className="text-[14px] font-semibold text-[var(--gc-text)]">Ball Result</h2>
                {lastActionNote && (
                  <span className="text-[12px] text-[var(--gc-text-3)] truncate max-w-[260px]">
                    · {lastActionNote}
                  </span>
                )}
              </div>
              {freeHit && (
                <span className="text-[12px] font-bold text-[var(--gc-plum-ink)]">
                  Free Hit active{isBoxCricket ? ' (+1 run bonus · Run Out only)' : ' (Run Out / Obs only)'}
                </span>
              )}
            </div>

            {!batterPrompt && bowlerPrompt && (
              <div className="text-xs rounded-xl border border-dashed border-[var(--gc-brand)]/40 bg-[var(--gc-brand-tint)] px-3 py-2 text-[var(--gc-text-2)]">
                Over complete. Pick the next bowler above before scoring the next ball.
              </div>
            )}

            {scoringLockedBySpoiler && (
              <div className="text-xs rounded-xl border border-dashed border-[var(--gc-ochre)]/60 bg-[var(--gc-ochre-tint)] px-3 py-2 text-[var(--gc-ochre-ink)] font-semibold tabular-nums">
                No-Spoiler hold active — next ball unlocks in {spoilerHoldRemSec}s. (Undo still works.)
              </div>
            )}

            {/* Regular Cricket OR Box Cricket non-Free-Hit primary runs */}
            {!(isBoxCricket && freeHit) && (
              <>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {(['0', '1', '2', '3', '4', '6'] as const).map((ball) => {
                    const cls =
                      ball === '0'
                        ? 'bg-[var(--gc-sunken)] border-[var(--gc-border)] text-[var(--gc-text-2)] hover:border-[var(--gc-border-strong)]'
                        : ball === '4'
                        ? 'bg-[var(--gc-slate-tint)] border-[var(--gc-slate)] text-[var(--gc-text)] hover:brightness-110'
                        : ball === '6'
                        ? 'bg-[var(--gc-green)] border-[var(--gc-green)] text-[var(--gc-bg)] hover:brightness-110'
                        : 'bg-[var(--gc-raised)] border-[var(--gc-border)] text-[var(--gc-text)] hover:border-[var(--gc-ochre)]/60';
                    return (
                      <button
                        key={ball}
                        type="button"
                        onClick={() => addQuickBall(ball)}
                        disabled={matchOver || batterPrompt || bowlerPrompt || scoringLockedBySpoiler}
                        className={`h-[66px] sm:h-[68px] rounded-xl border font-bold text-2xl tabular-nums transition-transform active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed ${cls}`}
                      >
                        {ball}
                      </button>
                    );
                  })}
                </div>

                {/* Wicket & Run Out prominent row */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => openWicketModal(freeHit ? 'run_out' : 'caught', 'legal')}
                    disabled={matchOver || batterPrompt || bowlerPrompt || scoringLockedBySpoiler}
                    className="h-[54px] rounded-xl font-bold text-[15px] bg-[var(--gc-live)] text-white hover:brightness-110 transition-transform active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
                  >
                    Wicket
                    <span className="text-[11.5px] font-normal opacity-85 hidden sm:inline">(All modes)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openWicketModal('run_out', 'legal')}
                    disabled={matchOver || batterPrompt || bowlerPrompt || scoringLockedBySpoiler}
                    className="h-[54px] rounded-xl font-bold text-[15px] bg-[var(--gc-live-tint)] border border-[var(--gc-live)]/60 text-[var(--gc-live-ink)] hover:bg-[var(--gc-live)] hover:text-white transition-colors active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    Run Out
                  </button>
                </div>

                {/* Extras row — opens complete scenario builders */}
                <div className="grid grid-cols-5 gap-2">
                  {(
                    [
                      { id: 'wide', label: 'Wide', sub: 'WD+' },
                      { id: 'noball', label: 'No ball', sub: 'NB+' },
                      { id: 'bye', label: 'Bye', sub: 'B+' },
                      { id: 'legbye', label: 'Leg bye', sub: 'LB+' },
                      { id: 'penalty', label: 'Penalty', sub: '+5' },
                    ] as const
                  ).map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => setExtrasModalKind(ex.id)}
                      disabled={matchOver || batterPrompt || bowlerPrompt || scoringLockedBySpoiler}
                      className="min-h-[50px] px-1 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] hover:border-[var(--gc-ochre)] text-[var(--gc-text)] transition-colors active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed flex flex-col items-center justify-center"
                    >
                      <span className="text-[12.5px] sm:text-[13px] font-semibold leading-tight whitespace-nowrap">{ex.label}</span>
                      <span className="text-[10.5px] text-[var(--gc-text-3)] tabular-nums leading-tight">{ex.sub}</span>
                    </button>
                  ))}
                </div>

                {/* Box Cricket 1-tap No-Ball Variants */}
                {isBoxCricket && (
                  <div className="pt-1 flex flex-col gap-1.5">
                    <span className="text-[11.5px] text-[var(--gc-text-3)]">Quick Box Cricket No-Balls (triggers Free Hit)</span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {NO_BALL_VARIANTS.map((v) => (
                        <button
                          key={v.code}
                          type="button"
                          onClick={() => addQuickBall(v.code)}
                          title={v.desc}
                          disabled={matchOver || batterPrompt || bowlerPrompt || scoringLockedBySpoiler}
                          className="min-h-[42px] rounded-xl font-semibold text-xs bg-[var(--gc-rust)] text-white hover:brightness-110 transition-transform active:scale-95 disabled:opacity-30"
                        >
                          {v.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Box Cricket FREE HIT pad */}
            {isBoxCricket && freeHit && (
              <div className="flex flex-col gap-2.5">
                <div className="grid grid-cols-5 gap-2">
                  {FREE_HIT_CODES.map((ball) => (
                    <button
                      key={ball}
                      type="button"
                      onClick={() => addQuickBall(ball)}
                      disabled={matchOver || batterPrompt || bowlerPrompt || scoringLockedBySpoiler}
                      className={`h-[60px] rounded-xl font-bold text-sm tabular-nums transition-transform active:scale-95 hover:brightness-110 disabled:opacity-30 ${
                        ball === 'FH-6'
                          ? 'bg-[var(--gc-plum-ink)] text-[var(--gc-bg)]'
                          : 'bg-[var(--gc-plum)] text-[var(--gc-bg)]'
                      }`}
                    >
                      {ball.replace('FH-', '')}+1
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => openWicketModal('run_out', 'legal')}
                    disabled={matchOver || batterPrompt || bowlerPrompt || scoringLockedBySpoiler}
                    className="min-h-[44px] rounded-xl font-semibold text-xs bg-[var(--gc-live)] text-white disabled:opacity-30"
                  >
                    FH Run Out
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtrasModalKind('wide')}
                    disabled={matchOver || batterPrompt || bowlerPrompt || scoringLockedBySpoiler}
                    className="min-h-[44px] rounded-xl font-semibold text-xs bg-[var(--gc-ochre)] text-[var(--gc-bg)] disabled:opacity-30"
                  >
                    FH Wide (keeps FH)
                  </button>
                  <button
                    type="button"
                    onClick={() => setExtrasModalKind('noball')}
                    disabled={matchOver || batterPrompt || bowlerPrompt || scoringLockedBySpoiler}
                    className="min-h-[44px] rounded-xl font-semibold text-xs bg-[var(--gc-rust)] text-white disabled:opacity-30"
                  >
                    FH No Ball (keeps FH)
                  </button>
                </div>
                <p className="text-[var(--gc-text-3)] text-xs text-center">
                  Free Hit: runs +1 bonus. Normal dismissals blocked — only Run Out, Obstruction, or Hit Twice.
                </p>
              </div>
            )}

            {/* Utility Action Bar */}
            <div className="pt-2 border-t border-[var(--gc-border)] flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => undoLastBall()}
                disabled={undoCount === 0}
                className="min-h-[40px] px-3.5 rounded-xl text-[13px] font-semibold border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] disabled:opacity-30 disabled:cursor-not-allowed whitespace-nowrap"
              >
                Undo last ball{undoCount > 0 ? ` (${undoCount})` : ''}
              </button>
              <button
                type="button"
                onClick={swapStrike}
                disabled={scoringLockedBySpoiler}
                className="min-h-[40px] px-3.5 rounded-xl text-[13px] font-semibold border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] disabled:opacity-30 disabled:cursor-not-allowed whitespace-nowrap"
              >
                Swap strike
              </button>
              <button
                type="button"
                onClick={() => {
                  setBowlerPrompt(true);
                  setBatterPrompt(false);
                }}
                disabled={scoringLockedBySpoiler}
                className="min-h-[40px] px-3.5 rounded-xl text-[13px] font-semibold border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] disabled:opacity-30 disabled:cursor-not-allowed whitespace-nowrap"
              >
                End over
              </button>
              <button
                type="button"
                onClick={() => openWicketModal('retired_hurt', 'legal')}
                disabled={matchOver || batterPrompt || bowlerPrompt || scoringLockedBySpoiler}
                className="min-h-[40px] px-3.5 rounded-xl text-[13px] font-semibold border border-[var(--gc-border)] bg-[var(--gc-glass-field)] text-[var(--gc-ochre-ink)] hover:border-[var(--gc-ochre)] disabled:opacity-30 whitespace-nowrap"
              >
                Retired hurt
              </button>
              <DrsScorerPanel
                matchId={matchId}
                teamHome={teamHome || score.teamHome || 'Home'}
                teamAway={teamAway || score.teamAway || 'Away'}
                battingTeam={score.battingTeam}
                hasBatterPrompt={batterPrompt}
                hasWicketModal={wicketModalOpen}
                lastBallWasWicket={lastBallWasWicket}
                canUndo={undoCount > 0}
                lastBallYtSeconds={lastBallYtSeconds}
                lastWicketYtSeconds={lastWicketYtSeconds}
                currentStreamYtSeconds={streamClock}
                ytVideoId={parseYtVideoId(activeStreamUrl || ytVideoId) || ''}
                lastBallLabel={lastBallLabel}
                onRevertWicketForDrs={(reason) => {
                  undoLastBall(reason || 'DRS NOT OUT — Wicket reverted');
                  socketRef.current?.emit('highlight:revert-last', { matchId, type: 'W' });
                }}
                onCloseWicketPrompts={() => {
                  setWicketModalOpen(false);
                  setBatterPrompt(false);
                  setPendingBowlerPrompt(false);
                  setDismissedBatterLabel('');
                }}
                onRecordDrsWicket={(kind) => openWicketModal(kind === 'stumping' ? 'stumped' : kind, 'legal')}
              />
              <VoiceScorerPanel
                score={score}
                isBoxCricket={isBoxCricket}
                freeHit={freeHit}
                freeHitEnabled={freeHitEnabled}
                matchOver={matchOver || matchLocked}
                spoilerLocked={scoringLockedBySpoiler}
                batterPrompt={batterPrompt}
                bowlerPrompt={bowlerPrompt}
                eligibleBatters={eligibleReplacementBatters}
                eligibleBowlers={bowlingSquad.filter((p) => p !== score.bowlerName)}
                onRecordDelivery={recordDelivery}
                onOpenWicketModal={(kind) => openWicketModal(kind, 'legal')}
                onUndo={undoLastBall}
                onSwapStrike={swapStrike}
                onPickBatter={(name) => finishBatterPrompt(name)}
                onPickBowler={(name) => {
                  if (name) setActiveBowler(name);
                }}
                onSkipBowlerPrompt={() => {
                  setBowlerPrompt(false);
                  setNewBowlerName('');
                }}
              />
            </div>
          </section>
        </div>

        {/* Mobile-only compact toggle bar keeps thumb-first scoring clean in sunlight */}
        <div className="lg:hidden">
          <button
            type="button"
            onClick={() => setMobileToolsOpen((v) => !v)}
            aria-expanded={mobileToolsOpen}
            className="w-full min-h-[48px] px-4 rounded-2xl bg-[var(--gc-surface)] border border-[var(--gc-border)] flex items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[13.5px] font-semibold text-[var(--gc-text)] whitespace-nowrap">
                Scorecard &amp; Sync Tools
              </span>
              <span className={`text-[10.5px] font-semibold tabular-nums px-2 py-0.5 rounded-full whitespace-nowrap ${
                spoilerDelaySec > 0
                  ? 'bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)]'
                  : 'bg-[var(--gc-glass-field)] text-[var(--gc-text-3)]'
              }`}>
                {spoilerDelaySec > 0 ? `No-Spoiler +${spoilerDelaySec}s` : 'Instant'}
              </span>
            </div>
            <span className="text-[12px] font-semibold text-[var(--gc-text-2)] shrink-0">
              {mobileToolsOpen ? 'Hide ▲' : 'Open ▼'}
            </span>
          </button>
        </div>

        {/* RIGHT COLUMN: Live Scorecard + No-Spoiler + YT Highlights Sync (kept mounted so auto-sync iframe stays alive) */}
        <div className={`${mobileToolsOpen ? 'flex' : 'hidden lg:flex'} flex-col gap-4 min-w-0`}>
          <MiniScorecard score={score} />

          {/* Admin-only No-Spoiler Trial Mode */}
          <section className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    spoilerDelaySec > 0 ? 'bg-[var(--gc-ochre)] animate-pulse' : 'bg-[var(--gc-green)]'
                  }`}
                />
                <h2 className="text-[13.5px] font-semibold text-[var(--gc-text)] truncate">
                  No Spoiler (Admin)
                </h2>
              </div>
              <span
                className={`text-[11px] font-semibold tabular-nums shrink-0 ${
                  spoilerDelaySec > 0 ? 'text-[var(--gc-ochre-ink)]' : 'text-[var(--gc-green-ink)]'
                }`}
              >
                {spoilerDelaySec > 0
                  ? spoilerAutoMode
                    ? `AUTO · +${spoilerDelaySec}s`
                    : `ON · +${spoilerDelaySec}s`
                  : 'OFF · Instant'}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={spoilerSaving}
                onClick={() => { setCustomSpoilerOpen(false); applySpoilerDelay(0); }}
                className={`min-h-[32px] px-3 rounded-lg text-[12px] font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                  spoilerDelaySec === 0
                    ? 'bg-[var(--gc-green)] text-[#06150f] border-[var(--gc-green)]'
                    : 'bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] border-[var(--gc-border)] hover:text-[var(--gc-text)]'
                }`}
              >
                Off
              </button>
              <button
                type="button"
                disabled={spoilerSaving}
                onClick={() => { setCustomSpoilerOpen(false); applySpoilerDelay(getAutoSpoilerSec(syncDelaySec), { auto: true }); }}
                className={`min-h-[32px] px-3 rounded-lg text-[12px] font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                  spoilerAutoMode && spoilerDelaySec > 0
                    ? 'bg-[var(--gc-ochre)] text-[#111524] border-[var(--gc-ochre)]'
                    : 'bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] border-[var(--gc-border)] hover:text-[var(--gc-text)]'
                }`}
              >
                Auto ({getAutoSpoilerSec(syncDelaySec)}s)
              </button>
              <button
                type="button"
                disabled={spoilerSaving}
                onClick={() => { setCustomSpoilerOpen(false); applySpoilerDelay(5); }}
                className={`min-h-[32px] px-3 rounded-lg text-[12px] font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                  !spoilerAutoMode && spoilerDelaySec === 5
                    ? 'bg-[var(--gc-ochre)] text-[#111524] border-[var(--gc-ochre)]'
                    : 'bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] border-[var(--gc-border)] hover:text-[var(--gc-text)]'
                }`}
              >
                5s
              </button>
              <button
                type="button"
                disabled={spoilerSaving}
                onClick={() => {
                  if (spoilerDelaySec > 0) setCustomSpoilerInput(String(spoilerDelaySec));
                  setCustomSpoilerOpen((v) => !v);
                }}
                className={`min-h-[32px] px-3 rounded-lg text-[12px] font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                  (!spoilerAutoMode && spoilerDelaySec > 0 && spoilerDelaySec !== 5) || customSpoilerOpen
                    ? 'bg-[var(--gc-ochre)] text-[#111524] border-[var(--gc-ochre)]'
                    : 'bg-[var(--gc-glass-field)] text-[var(--gc-text-2)] border-[var(--gc-border)] hover:text-[var(--gc-text)]'
                }`}
              >
                {!spoilerAutoMode && spoilerDelaySec > 0 && spoilerDelaySec !== 5
                  ? `Custom (${spoilerDelaySec}s)`
                  : 'Custom'}
              </button>
            </div>

            {customSpoilerOpen && (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={5}
                  max={60}
                  value={customSpoilerInput}
                  onChange={(e) => setCustomSpoilerInput(e.target.value)}
                  placeholder="5–60"
                  className="w-24 min-h-[34px] rounded-lg bg-[var(--gc-glass-field)] border border-[var(--gc-border)] px-2.5 text-[12.5px] font-semibold tabular-nums text-[var(--gc-text)] outline-none focus:border-[var(--gc-ochre)]"
                />
                <span className="text-[11.5px] text-[var(--gc-text-3)]">sec (5–60)</span>
                <button
                  type="button"
                  disabled={spoilerSaving}
                  onClick={() => {
                    const n = Math.max(5, Math.min(60, Math.round(Number(customSpoilerInput) || 10)));
                    setCustomSpoilerInput(String(n));
                    setCustomSpoilerOpen(false);
                    applySpoilerDelay(n);
                  }}
                  className="ml-auto min-h-[34px] px-3 rounded-lg text-[12px] font-semibold bg-[var(--gc-ochre)] text-[#111524] cursor-pointer disabled:opacity-50"
                >
                  Set
                </button>
              </div>
            )}

            {lastBallScoredAtMs !== null && (() => {
              const elapsedSec = Math.round((spoilerNowMs - lastBallScoredAtMs) / 1000);
              if (elapsedSec < 3 || elapsedSec > 60) return null;
              const clamped = Math.max(5, Math.min(45, elapsedSec));
              return (
                <button
                  type="button"
                  disabled={spoilerSaving}
                  onClick={() => applySpoilerDelay(clamped, { measured: true })}
                  className="min-h-[34px] w-full px-3 rounded-lg text-[12px] font-semibold border border-[var(--gc-ochre)]/60 bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)] hover:brightness-110 transition-all cursor-pointer disabled:opacity-50 tabular-nums"
                >
                  Seen {lastBallLabel ? `"${lastBallLabel}"` : 'last ball'} on YT? Set exact +{clamped}s
                </button>
              );
            })()}

            {spoilerMeasureNote && (
              <p className="text-[11.5px] font-semibold text-[var(--gc-green-ink)] leading-snug">
                {spoilerMeasureNote}
              </p>
            )}

            <p className="text-[11.5px] text-[var(--gc-text-3)] leading-snug">
              {spoilerAutoMode && spoilerDelaySec > 0
                ? `Auto-using estimated live stream lag (${spoilerDelaySec}s). Scoring pauses briefly during each ball's hold.`
                : spoilerDelaySec > 0
                  ? `Viewers wait ${spoilerDelaySec}s per ball. Scoring buttons temporarily lock until revealed (Undo stays on).`
                  : 'Default instant mode. Pick Auto, 5s, or Custom to hold viewer score & prevent rapid double-clicks.'}
            </p>

            {scoringLockedBySpoiler && (
              <p className="text-[11.5px] font-semibold text-[var(--gc-ochre-ink)] tabular-nums">
                Revealing last ball to viewers in {spoilerHoldRemSec}s…
              </p>
            )}
          </section>

          {/* Automatic Live Video Sync (zero manual setup needed) */}
          <section className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    streamPaused
                      ? 'bg-[var(--gc-ochre)]'
                      : probeVideoId
                        ? streamCalibrated || streamStartSet
                          ? 'bg-[var(--gc-green)]'
                          : 'bg-[var(--gc-ochre)] animate-pulse'
                        : 'bg-[var(--gc-text-3)] opacity-50'
                  }`}
                />
                <h2 className="text-[13.5px] font-semibold text-[var(--gc-text)] truncate">
                  Live Video Sync
                </h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {streamStartSet && (
                  <span className={`text-[12px] font-mono tabular-nums ${streamPaused ? 'text-[var(--gc-ochre-ink)]' : 'text-[var(--gc-green-ink)]'}`}>
                    {fmtClock(streamClock ?? 0)}{streamPaused ? ' · Paused' : ''}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowAdvancedSync((v) => !v)}
                  className="text-[11px] font-semibold text-[var(--gc-text-3)] hover:text-[var(--gc-text)] underline underline-offset-2"
                >
                  {showAdvancedSync ? 'Hide options' : 'Options'}
                </button>
              </div>
            </div>

            <p className="text-[12px] text-[var(--gc-text-3)] leading-snug">
              {streamPaused
                ? `Stream paused — timer held at ${fmtClock(streamClock ?? 0)} (resumes automatically on next stream).`
                : probeVideoId
                  ? ytProbeRunKey
                    ? 'Matching stream clock automatically with live video…'
                    : streamCalibrated
                      ? `Score, commentary & highlights auto-locked (${syncDelaySec}s live stream lag).`
                      : `Auto-sync active — calibrating to live video (${syncDelaySec}s stream lag).`
                  : 'Attach a YouTube link once so highlights and viewer score sync automatically.'}
            </p>
            {!streamPaused && probeVideoId && syncDelaySec > 0 && lastBallScoredAtMs !== null && (() => {
              const remSec = Math.ceil((lastBallScoredAtMs + syncDelaySec * 1000 - Date.now()) / 1000);
              if (remSec <= 0 || remSec > 46) return null;
              return (
                <p className="text-[11.5px] font-medium text-[var(--gc-ochre-ink)] tabular-nums">
                  Revealing on Watch stream in {remSec}s…
                </p>
              );
            })()}

            {!probeVideoId && (
              <input
                value={ytVideoId}
                onChange={(e) => setYtVideoId(e.target.value)}
                onBlur={() => {
                  const id = parseYtVideoId(ytVideoId);
                  if (id) setYtVideoId(id);
                }}
                placeholder="Paste YouTube URL or Video ID"
                className="min-h-[38px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)] font-mono"
              />
            )}

            {ytProbeRunKey && probeVideoId && (
              <iframe
                key={ytProbeRunKey.key}
                ref={ytProbeIframeRef}
                src={`https://www.youtube.com/embed/${probeVideoId}?autoplay=1&mute=1&controls=0&playsinline=1&enablejsapi=1${typeof window !== 'undefined' ? `&origin=${encodeURIComponent(window.location.origin)}` : ''}`}
                onLoad={() => {
                  const win = ytProbeIframeRef.current?.contentWindow;
                  if (!win) return;
                  try {
                    win.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
                  } catch {}
                  try {
                    win.postMessage(JSON.stringify({ event: 'command', func: 'getDuration', args: [] }), '*');
                    win.postMessage(JSON.stringify({ event: 'command', func: 'getCurrentTime', args: [] }), '*');
                  } catch {}
                }}
                tabIndex={-1}
                aria-hidden="true"
                className="w-px h-px opacity-0 pointer-events-none absolute -left-[9999px]"
              />
            )}

            {startWarn && !streamStartSet && !probeVideoId && (
              <p className="text-[var(--gc-live-ink)] text-xs">
                No stream connected yet — link your live YouTube video above or in Camera settings.
              </p>
            )}

            {showAdvancedSync && (
              <div className="pt-2.5 border-t border-[var(--gc-border)] flex flex-col gap-2.5">
                {probeVideoId && (
                  <input
                    value={ytVideoId}
                    onChange={(e) => setYtVideoId(e.target.value)}
                    onBlur={() => {
                      const id = parseYtVideoId(ytVideoId);
                      if (id) setYtVideoId(id);
                    }}
                    placeholder="YouTube URL or Video ID"
                    className="min-h-[38px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-1.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)] font-mono"
                  />
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => socketRef.current?.emit('stream:mark-start', { matchId })}
                    className="flex-1 min-w-[140px] min-h-[36px] text-xs font-semibold px-3 py-1.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text)] hover:border-[var(--gc-green)] transition-colors"
                  >
                    {streamStartSet ? `Clock · ${fmtClock(streamClock ?? 0)}` : 'Mark Stream Start'}
                  </button>
                  {probeVideoId && (
                    <button
                      type="button"
                      onClick={() => {
                        lastProbeAtRef.current = Date.now();
                        setYtProbeRunKey({ key: Date.now(), force: true });
                      }}
                      className="min-h-[36px] text-xs font-semibold px-3 py-1.5 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] hover:border-[var(--gc-ochre)] transition-colors"
                    >
                      {ytProbeRunKey ? 'Syncing…' : 'Re-sync YT'}
                    </button>
                  )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = parseClockInput(clockInput);
                    if (parsed === null) return;
                    socketRef.current?.emit('stream:time:set', {
                      matchId,
                      elapsedSec: parsed,
                      url: probeStreamUrl || undefined,
                    });
                    setClockInput('');
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    value={clockInput}
                    onChange={(e) => setClockInput(e.target.value)}
                    placeholder="Manual stream time (e.g. 1:02:30)"
                    className="flex-1 min-w-0 min-h-[36px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-1.5 text-xs text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)] placeholder-[var(--gc-text-3)] font-mono"
                  />
                  <button
                    type="submit"
                    disabled={parseClockInput(clockInput) === null}
                    className="min-h-[36px] text-xs font-semibold px-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text)] hover:border-[var(--gc-green)] disabled:opacity-40 transition-colors shrink-0"
                  >
                    Set
                  </button>
                </form>
                <div className="pt-2 border-t border-[var(--gc-border)] flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="text-[var(--gc-text-2)] font-medium">Broadcast latency offset</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const val = Math.max(0, syncDelaySec - 1);
                          setSyncDelaySec(val);
                          setManualDelayMode(true);
                          socketRef.current?.emit('stream:sync-delay:set', { matchId, delaySec: val });
                        }}
                        className="w-6 h-6 rounded-md border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] font-bold"
                        title="Reveal score 1s earlier"
                      >
                        -
                      </button>
                      <span className="tabular-nums font-bold text-[var(--gc-ochre-ink)] min-w-[78px] text-center">
                        {manualDelayMode ? `${syncDelaySec}s (Manual)` : `Auto (${syncDelaySec}s)`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const val = Math.min(45, syncDelaySec + 1);
                          setSyncDelaySec(val);
                          setManualDelayMode(true);
                          socketRef.current?.emit('stream:sync-delay:set', { matchId, delaySec: val });
                        }}
                        className="w-6 h-6 rounded-md border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] font-bold"
                        title="Delay score 1s more to match slower stream"
                      >
                        +
                      </button>
                    </div>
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
                      setManualDelayMode(true);
                      socketRef.current?.emit('stream:sync-delay:set', { matchId, delaySec: val });
                    }}
                    className="w-full accent-[var(--gc-brand)] cursor-pointer"
                  />
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        setManualDelayMode(false);
                        socketRef.current?.emit('stream:sync-delay:set', { matchId, auto: true });
                      }}
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors ${
                        !manualDelayMode
                          ? 'bg-[var(--gc-green-tint)] border-[var(--gc-green)] text-[var(--gc-green-ink)]'
                          : 'bg-[var(--gc-raised)] border-[var(--gc-border)] text-[var(--gc-text-3)] hover:text-[var(--gc-text)]'
                      }`}
                    >
                      Auto
                    </button>
                    {[
                      { label: '0s (Direct)', value: 0 },
                      { label: '10s (PRISM)', value: 10 },
                      { label: '14s (Slow)', value: 14 },
                      { label: '22s (Normal)', value: 22 },
                    ].map((p) => (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => {
                          setSyncDelaySec(p.value);
                          setManualDelayMode(true);
                          socketRef.current?.emit('stream:sync-delay:set', { matchId, delaySec: p.value });
                        }}
                        className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors ${
                          manualDelayMode && syncDelaySec === p.value
                            ? 'bg-[var(--gc-ochre-tint)] border-[var(--gc-ochre)] text-[var(--gc-ochre-ink)]'
                            : 'bg-[var(--gc-raised)] border-[var(--gc-border)] text-[var(--gc-text-3)] hover:text-[var(--gc-text)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
                {streamAlreadyRunning && (
                  <p className="text-[11px] text-[var(--gc-text-3)]">
                    Same feed running — continuous clock kept automatically for back-to-back matches.
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Match Rules & Manual Override Controls (full width; collapsible on mobile, always open on desktop) */}
      <section className="bg-[var(--gc-surface)] border border-[var(--gc-border)] rounded-2xl p-4 sm:p-5 flex flex-col gap-4 sm:gap-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <button
            type="button"
            onClick={() => setMobileSettingsOpen((v) => !v)}
            aria-expanded={mobileSettingsOpen}
            className="flex lg:pointer-events-none items-center justify-between gap-3 w-full lg:w-auto text-left"
          >
            <div>
              <h2 className="text-[14.5px] font-semibold text-[var(--gc-text)]">Match settings &amp; manual edits</h2>
              <p className="text-[12px] text-[var(--gc-text-3)]">
                Adjust teams, rules (Last Man Bats, max wickets, Free Hit), or override any figure directly.
              </p>
            </div>
            <span className="lg:hidden text-[12px] font-semibold text-[var(--gc-text-2)] shrink-0">
              {mobileSettingsOpen ? 'Hide ▲' : 'Open ▼'}
            </span>
          </button>
          <div className={`${mobileSettingsOpen ? 'flex' : 'hidden lg:flex'} flex-wrap items-center gap-4 text-[12.5px]`}>
            <label className="flex items-center gap-2 cursor-pointer select-none text-[var(--gc-text-2)]">
              <input
                type="checkbox"
                checked={Boolean(score.lastManBats)}
                onChange={(e) => field('lastManBats', e.target.checked)}
                className="w-4 h-4 accent-[var(--gc-ochre)]"
              />
              Last Man Bats
            </label>
            <label className="flex items-center gap-2 cursor-pointer select-none text-[var(--gc-text-2)]">
              <input
                type="checkbox"
                checked={freeHitEnabled}
                disabled={isBoxCricket}
                onChange={(e) => field('freeHitEnabled', e.target.checked)}
                className="w-4 h-4 accent-[var(--gc-ochre)]"
              />
              Free Hit on No-Ball{isBoxCricket ? ' (always on in Box)' : ''}
            </label>
          </div>
        </div>

        <div className={`${mobileSettingsOpen ? 'flex' : 'hidden lg:flex'} flex-col gap-5`}>
        {/* Match Info */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[var(--gc-text-3)] text-xs font-medium">Batting Team</label>
            {teamHome && teamAway ? (
              <select
                value={score.battingTeam}
                onChange={(e) => field('battingTeam', e.target.value)}
                className="min-h-[40px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
              >
                <option value="">-- Select --</option>
                <option value={teamHome}>{teamHome}</option>
                <option value={teamAway}>{teamAway}</option>
              </select>
            ) : (
              <TextInput label="" value={score.battingTeam} onBlur={(v) => field('battingTeam', v)} />
            )}
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[var(--gc-text-3)] text-xs font-medium">Bowling Team</label>
            {teamHome && teamAway ? (
              <select
                value={score.bowlingTeam}
                onChange={(e) => field('bowlingTeam', e.target.value)}
                className="min-h-[40px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
              >
                <option value="">-- Select --</option>
                <option value={teamHome}>{teamHome}</option>
                <option value={teamAway}>{teamAway}</option>
              </select>
            ) : (
              <TextInput label="" value={score.bowlingTeam} onBlur={(v) => field('bowlingTeam', v)} />
            )}
          </div>
          <NumInput label="Runs" value={score.runs} onChange={(v) => field('runs', v)} min={0} />
          <NumInput label="Wickets" value={score.wickets} onChange={(v) => field('wickets', v)} min={0} max={maxWickets} />
          <NumInput label="Overs" value={score.overs} onChange={(v) => field('overs', v)} min={0} />
          <NumInput
            label="Max Wickets (team size)"
            value={maxWickets}
            onChange={(v) => field('maxWickets', Math.max(1, Math.min(WICKET_CAP, Math.floor(v || 10))))}
            min={1}
            max={10}
          />
          <div className="flex flex-col gap-1">
            <label className="text-[var(--gc-text-3)] text-xs font-medium">Match Type</label>
            <select
              value={score.matchType}
              onChange={(e) => field('matchType', e.target.value)}
              className="min-h-[40px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
            >
              <option>T20</option>
              <option>ODI</option>
              <option>Test</option>
              <option>Box Cricket</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[var(--gc-text-3)] text-xs font-medium">Inning</label>
            <select
              value={score.inning}
              onChange={(e) => field('inning', +e.target.value)}
              className="min-h-[40px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
            >
              <option value={1}>1st</option>
              <option value={2}>2nd</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[var(--gc-text-3)] text-xs font-medium">Total Overs</label>
            <div className="flex gap-1.5 flex-wrap">
              {[5, 6, 8, 10, 15, 20, 50].map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => field('totalOvers', o)}
                  className={`min-h-[38px] px-2.5 rounded-lg text-xs font-semibold border transition-colors tabular-nums ${
                    score.totalOvers === o
                      ? 'bg-[var(--gc-green)] border-[var(--gc-green)] text-[var(--gc-bg)]'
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
                onChange={(e) => {
                  const v = +e.target.value;
                  if (v > 0) field('totalOvers', v);
                }}
                className="w-16 min-h-[38px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-lg px-2 text-xs text-[var(--gc-text)] text-center tabular-nums outline-none focus:border-[var(--gc-green)]"
                title="Custom overs"
              />
            </div>
          </div>
          <NumInput
            label="Target (2nd inning)"
            value={score.target || 0}
            onChange={(v) => field('target', v || null)}
            min={0}
          />
          <TextInput
            label="Toss Info"
            value={score.tossInfo}
            onBlur={(v) => field('tossInfo', v)}
            placeholder="e.g. Royal XI won toss, chose bat"
          />
        </div>

        <div className="h-px bg-[var(--gc-border)]" />

        {/* Batter 1, Batter 2, Bowler Overrides */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Batter 1 */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--gc-green-ink)] text-xs font-semibold">Batter 1 (On Strike)</span>
              <button
                type="button"
                onClick={swapStrike}
                className="text-xs text-[var(--gc-slate-ink)] border border-[var(--gc-border)] px-2.5 py-1 rounded-lg hover:bg-[var(--gc-slate-tint)] transition-colors"
              >
                ⇄ Strike Swap
              </button>
            </div>
            {battingSquad.length > 0 ? (
              <div className="flex flex-col gap-1">
                <label className="text-[var(--gc-text-3)] text-xs font-medium">Name</label>
                <select
                  value={localBatter1}
                  onChange={(e) => {
                    setLocalBatter1(e.target.value);
                    field('batter1Name', e.target.value);
                  }}
                  className="min-h-[40px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
                >
                  <option value="">-- Select Batter --</option>
                  {battingSquad
                    .filter((p) => !dismissedBatters.includes(p) || p === score.batter1Name)
                    .map((p, i) => (
                      <option key={`b1-${p}-${i}`} value={p}>{p}</option>
                    ))}
                </select>
              </div>
            ) : (
              <TextInput label="Name" value={score.batter1Name} onBlur={(v) => field('batter1Name', v)} />
            )}
            <div className="grid grid-cols-4 gap-2">
              <NumInput label="Runs" value={score.batter1Runs} onChange={(v) => field('batter1Runs', v)} min={0} />
              <NumInput label="Balls" value={score.batter1Balls} onChange={(v) => field('batter1Balls', v)} min={0} />
              <NumInput label="4s" value={score.batter1Fours} onChange={(v) => field('batter1Fours', v)} min={0} />
              <NumInput label="6s" value={score.batter1Sixes} onChange={(v) => field('batter1Sixes', v)} min={0} />
            </div>
          </div>

          {/* Batter 2 */}
          <div className="flex flex-col gap-2.5">
            <span className="text-[var(--gc-text-2)] text-xs font-semibold">Batter 2 (Non-striker)</span>
            {battingSquad.length > 0 ? (
              <div className="flex flex-col gap-1">
                <label className="text-[var(--gc-text-3)] text-xs font-medium">Name</label>
                <select
                  value={localBatter2}
                  onChange={(e) => {
                    setLocalBatter2(e.target.value);
                    field('batter2Name', e.target.value);
                  }}
                  className="min-h-[40px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-green)]"
                >
                  <option value="">-- Select Batter --</option>
                  {battingSquad
                    .filter((p) => !dismissedBatters.includes(p) || p === score.batter2Name)
                    .map((p, i) => (
                      <option key={`b2-${p}-${i}`} value={p}>{p}</option>
                    ))}
                </select>
              </div>
            ) : (
              <TextInput label="Name" value={score.batter2Name} onBlur={(v) => field('batter2Name', v)} />
            )}
            <div className="grid grid-cols-4 gap-2">
              <NumInput label="Runs" value={score.batter2Runs} onChange={(v) => field('batter2Runs', v)} min={0} />
              <NumInput label="Balls" value={score.batter2Balls} onChange={(v) => field('batter2Balls', v)} min={0} />
              <NumInput label="4s" value={score.batter2Fours} onChange={(v) => field('batter2Fours', v)} min={0} />
              <NumInput label="6s" value={score.batter2Sixes} onChange={(v) => field('batter2Sixes', v)} min={0} />
            </div>
          </div>

          {/* Bowler */}
          <div className="flex flex-col gap-2.5">
            <span className="text-[var(--gc-live-ink)] text-xs font-semibold">Bowler</span>
            {bowlingSquad.length > 0 ? (
              <div className="flex flex-col gap-1">
                <label className="text-[var(--gc-text-3)] text-xs font-medium">Name</label>
                <select
                  value={localBowler}
                  onChange={(e) => {
                    setLocalBowler(e.target.value);
                    setActiveBowler(e.target.value);
                  }}
                  className="min-h-[40px] bg-[var(--gc-glass-field)] border border-[var(--gc-border)] rounded-xl px-3 py-2 text-sm text-[var(--gc-text)] outline-none focus:border-[var(--gc-live)]"
                >
                  <option value="">-- Select Bowler --</option>
                  {bowlingSquad.map((p, i) => (
                    <option key={`bowl-${p}-${i}`} value={p}>{p}</option>
                  ))}
                </select>
              </div>
            ) : (
              <TextInput label="Name" value={score.bowlerName} onBlur={(v) => setActiveBowler(v)} />
            )}
            <div className="grid grid-cols-3 gap-2">
              <NumInput label="Overs" value={score.bowlerOvers} onChange={(v) => field('bowlerOvers', v)} min={0} />
              <NumInput label="Runs" value={score.bowlerRuns} onChange={(v) => field('bowlerRuns', v)} min={0} />
              <NumInput label="Wickets" value={score.bowlerWickets} onChange={(v) => field('bowlerWickets', v)} min={0} max={10} />
            </div>
          </div>
        </div>

        <div className="h-px bg-[var(--gc-border)]" />

        <TextInput
          label="Last Wicket"
          value={score.lastWicket}
          onBlur={(v) => field('lastWicket', v)}
          placeholder="e.g. Rohit 67(34) c Rahul b Bumrah"
        />
        </div>
      </section>
    </div>
  );
}
