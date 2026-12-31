'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DeliveryInput, DismissalKind, MatchScore } from '@/lib/scoring';
import {
  findBestMatchingPlayer,
  pickBestVoiceAlternative,
  playVoiceTone,
  speakVoiceFeedback,
  type SttAlternative,
} from '@/lib/voiceCricket';

interface Props {
  score: MatchScore;
  isBoxCricket: boolean;
  freeHit: boolean;
  freeHitEnabled: boolean;
  matchOver: boolean;
  spoilerLocked?: boolean;
  batterPrompt: boolean;
  bowlerPrompt: boolean;
  eligibleBatters: string[];
  eligibleBowlers: string[];
  onRecordDelivery: (input: DeliveryInput) => void;
  onOpenWicketModal: (kind: DismissalKind) => void;
  onUndo: () => void;
  onSwapStrike: () => void;
  onPickBatter: (name?: string) => void;
  onPickBowler: (name?: string) => void;
  onSkipBowlerPrompt: () => void;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: any) => void) | null;
  onerror: ((e: any) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}

interface VoiceLogEntry {
  id: number;
  heard: string;
  action: string;
  ok: boolean;
  ts: string;
}

type ListenMode = 'auto' | 'ptt';

function getSpeechCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
}

/** Canonical signature that ignores autoCorrected/label so "single", "1", and echo "won" all match "run:1". */
function commandSig(cmd: ReturnType<typeof pickBestVoiceAlternative>['cmd']): string {
  switch (cmd.type) {
    case 'run':
      return `run:${cmd.runs}`;
    case 'wide':
      return `wide:${cmd.extraRuns}:${cmd.dismissal || ''}`;
    case 'noball':
      return `noball:${cmd.batRuns}:${cmd.dismissal || ''}`;
    case 'bye':
      return `bye:${cmd.extraRuns}`;
    case 'legbye':
      return `legbye:${cmd.extraRuns}`;
    case 'wicket':
      return `wicket:${cmd.kind}`;
    default:
      return cmd.type;
  }
}

const MAX_LOGS = 6;
const QUICK_COMMANDS: { group: string; examples: string }[] = [
  { group: 'Runs', examples: '"0/Dot/Khali", "1/Ek", "2/Do", "3/Teen", "4/Chauka", "6/Chakka" (Hindi + English)' },
  { group: 'Extras', examples: '"Wide", "Wide 2", "No Ball", "No Ball 4", "Bye", "Leg Bye"' },
  { group: 'Wickets', examples: '"Out", "Wicket", "Bowled", "LBW", "Run Out", "Stumped" (opens Wicket panel)' },
  { group: 'Control', examples: '"Undo", "Galti", "Swap", "Skip", or Player Name' },
];

export default function VoiceScorerPanel(props: Props) {
  const [open, setOpen] = useState(false);
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [listenMode, setListenMode] = useState<ListenMode>('auto');
  const [pttHeld, setPttHeld] = useState(false);
  const [lang, setLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [speakBack, setSpeakBack] = useState(true);
  const [beeps, setBeeps] = useState(true);
  const [quickOut, setQuickOut] = useState(false);
  const [wakeLocked, setWakeLocked] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [lastAction, setLastAction] = useState('');
  const [error, setError] = useState('');
  const [logs, setLogs] = useState<VoiceLogEntry[]>([]);

  // Latest props & toggles in refs so recognition handlers never go stale or restart unnecessarily
  const propsRef = useRef(props);
  const listenModeRef = useRef<ListenMode>(listenMode);
  const pttHeldRef = useRef(pttHeld);
  const langRef = useRef(lang);
  const speakBackRef = useRef(speakBack);
  const beepsRef = useRef(beeps);
  const quickOutRef = useRef(quickOut);

  useEffect(() => { propsRef.current = props; }, [props]);
  useEffect(() => { listenModeRef.current = listenMode; }, [listenMode]);
  useEffect(() => { pttHeldRef.current = pttHeld; }, [pttHeld]);
  useEffect(() => { langRef.current = lang; }, [lang]);
  useEffect(() => { speakBackRef.current = speakBack; }, [speakBack]);
  useEffect(() => { beepsRef.current = beeps; }, [beeps]);
  useEffect(() => { quickOutRef.current = quickOut; }, [quickOut]);

  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const listeningRef = useRef(false);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wakeLockRef = useRef<any>(null);
  const logIdRef = useRef(1);
  const lastCmdRef = useRef<{ sig: string; at: number }>({ sig: '', at: 0 });
  const lastDeliveryAtRef = useRef(0);
  const lastSpokenRef = useRef<{ sig: string; until: number }>({ sig: '', until: 0 });
  const sessionSeqRef = useRef(0);
  const restartAttemptsRef = useRef(0);
  const lastNetErrorRef = useRef(false);
  const pttSafetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isAndroidRef = useRef(false);
  const speakDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFinalRawRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });

  useEffect(() => {
    setSupported(Boolean(getSpeechCtor()));
    // Android Chrome plays loud speaker TTS while SpeechRecognition is open (iOS Safari suppresses it),
    // which causes an annoying second audio + mic echo. Default Earbud Reply OFF on Android only;
    // users wearing earbuds can still toggle it ON manually anytime.
    if (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)) {
      isAndroidRef.current = true;
      setSpeakBack(false);
      speakBackRef.current = false;
    }
  }, []);

  const addLog = useCallback((heard: string, action: string, ok: boolean) => {
    const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLogs((prev) => [{ id: logIdRef.current++, heard, action, ok, ts }, ...prev].slice(0, MAX_LOGS));
    setLastAction(action);
  }, []);

  const releaseWakeLock = useCallback(async () => {
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
      }
    } catch {}
    wakeLockRef.current = null;
    setWakeLocked(false);
  }, []);

  const acquireWakeLock = useCallback(async () => {
    try {
      if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
      if (wakeLockRef.current) return;
      const lock = await (navigator as any).wakeLock.request('screen');
      wakeLockRef.current = lock;
      setWakeLocked(true);
      lock.addEventListener?.('release', () => {
        wakeLockRef.current = null;
        setWakeLocked(false);
      });
    } catch {
      setWakeLocked(false);
    }
  }, []);

  const feedback = useCallback((speech: string, tone: 'ok' | 'boundary' | 'wicket' | 'undo' | 'warn', echoSig = '') => {
    if (beepsRef.current) playVoiceTone(tone);
    if (speakDelayTimerRef.current) {
      clearTimeout(speakDelayTimerRef.current);
      speakDelayTimerRef.current = null;
    }
    if (speakBackRef.current && speech) {
      // Guard ONLY the echoed command signature so Chrome TTS echo never double-scores a ball
      // (which caused 5 spoken balls to count as 6 / early "Over complete"),
      // while NEVER blocking a different real command spoken right after!
      lastSpokenRef.current = { sig: echoSig, until: Date.now() + 3200 };
      const runSpeak = () => {
        speakDelayTimerRef.current = null;
        if (!speakBackRef.current) return;
        speakVoiceFeedback(speech, langRef.current, () => {
          lastSpokenRef.current = { sig: echoSig, until: Date.now() + 1200 };
        });
      };
      // On Android, wait briefly after the beep so AudioContext and TTS don't clash for audio focus
      if (isAndroidRef.current && beepsRef.current) {
        speakDelayTimerRef.current = setTimeout(runSpeak, 140);
      } else {
        runSpeak();
      }
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (pttSafetyTimerRef.current) {
      clearTimeout(pttSafetyTimerRef.current);
      pttSafetyTimerRef.current = null;
    }
    if (speakDelayTimerRef.current) {
      clearTimeout(speakDelayTimerRef.current);
      speakDelayTimerRef.current = null;
    }
  }, []);

  const stopMic = useCallback(() => {
    sessionSeqRef.current += 1;
    listeningRef.current = false;
    pttHeldRef.current = false;
    restartAttemptsRef.current = 0;
    lastNetErrorRef.current = false;
    setListening(false);
    setPttHeld(false);
    setInterimText('');
    clearTimers();
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {}
    if (recRef.current) {
      try {
        recRef.current.onstart = null;
        recRef.current.onresult = null;
        recRef.current.onerror = null;
        recRef.current.onend = null;
        recRef.current.abort();
      } catch {}
      recRef.current = null;
    }
    void releaseWakeLock();
  }, [clearTimers, releaseWakeLock]);

  const executeAlternatives = useCallback(
    (alternatives: SttAlternative[], fromPtt: boolean) => {
      if (!alternatives.length) return;
      const now = Date.now();

      const p = propsRef.current;
      const primary = alternatives[0];
      const primaryRaw = primary.transcript.trim();
      if (!primaryRaw) return;

      const { transcript, confidence, cmd } = pickBestVoiceAlternative(alternatives);

      // Ignore very low-confidence noise when nothing cricket-related matched
      if (!fromPtt && cmd.type === 'unknown' && typeof confidence === 'number' && confidence > 0 && confidence < 0.35) {
        return;
      }

      // Handle batter / bowler selection prompts first
      if (p.batterPrompt || p.bowlerPrompt) {
        if (cmd.type === 'skip_prompt' && p.bowlerPrompt) {
          p.onSkipBowlerPrompt();
          addLog(primaryRaw, 'Skipped bowler prompt', true);
          feedback('Skipped', 'ok');
          return;
        }
        if (cmd.type === 'undo') {
          p.onUndo();
          addLog(primaryRaw, 'Undo last ball', true);
          feedback('Undo', 'undo');
          return;
        }
        const pool = p.batterPrompt ? p.eligibleBatters : p.eligibleBowlers;
        const matched = findBestMatchingPlayer(alternatives, pool);
        if (matched) {
          if (p.batterPrompt) p.onPickBatter(matched.name);
          else p.onPickBowler(matched.name);
          const actionText = matched.fuzzy
            ? `Selected ${matched.name} (closest to "${matched.matchedText}")`
            : `Selected ${matched.name}`;
          addLog(primaryRaw, actionText, true);
          feedback(matched.name, 'ok');
          return;
        }
        if (fromPtt) {
          addLog(primaryRaw, p.batterPrompt ? 'Say batter name' : 'Say bowler name or Skip', false);
          feedback('', 'warn');
        }
        return;
      }

      if (cmd.type === 'unknown') {
        if (fromPtt) {
          const reasonMap: Record<string, string> = {
            negated: 'Ignored (negated)',
            question_ignored: 'Ignored (question)',
            chant_ignored: 'Ignored (repeat chant)',
            too_long: 'Say shorter command',
          };
          addLog(primaryRaw, reasonMap[cmd.reason || ''] || 'Not recognized', false);
          feedback('', 'warn');
        }
        return;
      }

      // Deduplicate repeated transcript results & TTS speaker echo using canonical command signature
      const sig = commandSig(cmd);
      if (sig === lastCmdRef.current.sig && now - lastCmdRef.current.at < 1500) return;
      if (!fromPtt && sig && sig === lastSpokenRef.current.sig && now < lastSpokenRef.current.until) return;

      // Undo & Swap run instantly without delivery cooldown
      if (cmd.type === 'undo') {
        lastCmdRef.current = { sig, at: now };
        lastDeliveryAtRef.current = now;
        p.onUndo();
        addLog(transcript, cmd.label, true);
        feedback('Undo', 'undo', sig);
        return;
      }
      if (cmd.type === 'swap_strike') {
        lastCmdRef.current = { sig, at: now };
        p.onSwapStrike();
        addLog(transcript, cmd.label, true);
        feedback('Strike swapped', 'ok', sig);
        return;
      }
      if (cmd.type === 'skip_prompt') {
        if (p.bowlerPrompt) {
          p.onSkipBowlerPrompt();
          addLog(transcript, 'Skipped prompt', true);
          feedback('Skipped', 'ok', sig);
        }
        return;
      }

      if (p.matchOver) {
        addLog(transcript, 'Match over', false);
        feedback('Match over', 'warn');
        return;
      }

      if (p.spoilerLocked) {
        addLog(transcript, 'Hold active — wait', false);
        feedback('Hold active', 'warn');
        return;
      }

      // Short cross-command cooldown (700ms) avoids noise bounce without dropping the next spoken ball
      if (!fromPtt && now - lastDeliveryAtRef.current < 700) return;

      lastCmdRef.current = { sig, at: now };
      lastDeliveryAtRef.current = now;

      const baseFlags = {
        box: p.isBoxCricket,
        freeHitEnabled: p.freeHitEnabled,
        freeHit: p.freeHit,
      };

      const formatLabel = (lbl: string) =>
        'autoCorrected' in cmd && cmd.autoCorrected ? `${lbl} (auto)` : lbl;

      if (cmd.type === 'run') {
        p.onRecordDelivery({ ...baseFlags, delivery: 'legal', batRuns: cmd.runs });
        addLog(transcript, formatLabel(cmd.label), true);
        feedback(
          cmd.runs === 6 ? 'Six' : cmd.runs === 4 ? 'Four' : cmd.runs === 0 ? 'Dot' : String(cmd.runs),
          cmd.runs >= 4 ? 'boundary' : 'ok',
          sig,
        );
        return;
      }

      if (cmd.type === 'wide') {
        const allowDismissal = cmd.dismissal === 'run_out' || cmd.dismissal === 'stumped';
        p.onRecordDelivery({
          ...baseFlags,
          delivery: 'wide',
          extraRuns: cmd.extraRuns,
          ...(allowDismissal && cmd.dismissal
            ? { dismissal: { kind: cmd.dismissal, outSlot: 'striker' } }
            : {}),
        });
        addLog(transcript, formatLabel(cmd.label), true);
        feedback(cmd.label, allowDismissal ? 'wicket' : 'ok', sig);
        return;
      }

      if (cmd.type === 'noball') {
        const allowDismissal = cmd.dismissal === 'run_out' || cmd.dismissal === 'hit_wicket';
        p.onRecordDelivery({
          ...baseFlags,
          delivery: 'noball',
          batRuns: cmd.batRuns,
          noBallRunSource: cmd.batRuns > 0 ? 'bat' : undefined,
          ...(allowDismissal && cmd.dismissal
            ? { dismissal: { kind: cmd.dismissal, outSlot: 'striker' } }
            : {}),
        });
        addLog(transcript, formatLabel(cmd.label), true);
        feedback(cmd.label, allowDismissal ? 'wicket' : cmd.batRuns >= 4 ? 'boundary' : 'ok', sig);
        return;
      }

      if (cmd.type === 'bye') {
        p.onRecordDelivery({ ...baseFlags, delivery: 'bye', extraRuns: cmd.extraRuns });
        addLog(transcript, formatLabel(cmd.label), true);
        feedback(cmd.label, 'ok', sig);
        return;
      }

      if (cmd.type === 'legbye') {
        p.onRecordDelivery({ ...baseFlags, delivery: 'legbye', extraRuns: cmd.extraRuns });
        addLog(transcript, formatLabel(cmd.label), true);
        feedback(cmd.label, 'ok', sig);
        return;
      }

      if (cmd.type === 'wicket') {
        const isFreeHit = p.freeHit && p.freeHitEnabled;
        if (isFreeHit && cmd.kind !== 'run_out') {
          addLog(transcript, 'Free Hit! Only Run Out allowed', false);
          feedback('Free hit', 'warn');
          return;
        }
        if (quickOutRef.current) {
          p.onRecordDelivery({
            ...baseFlags,
            delivery: 'legal',
            batRuns: 0,
            dismissal: { kind: cmd.kind, outSlot: 'striker' },
          });
          addLog(transcript, formatLabel(cmd.label), true);
          feedback(cmd.label, 'wicket', sig);
        } else {
          // Close the Voice Scoring bottom sheet (z-210) so the WicketModal (z-200) is always visible on top
          setOpen(false);
          p.onOpenWicketModal(cmd.kind);
          addLog(transcript, `Opening ${formatLabel(cmd.label)} panel`, true);
          feedback(cmd.label, 'wicket', sig);
        }
      }
    },
    [addLog, feedback],
  );

  const startRecognitionSession = useCallback(
    (isPtt: boolean) => {
      const Ctor = getSpeechCtor();
      if (!Ctor) {
        setSupported(false);
        setError('Voice scoring needs Chrome or Edge.');
        return;
      }

      const sessionId = ++sessionSeqRef.current;
      // Track processed final result indices so Android Chrome never replays result[0] on later utterances!
      const processedFinalIndices = new Set<number>();

      if (recRef.current) {
        try {
          recRef.current.onstart = null;
          recRef.current.onresult = null;
          recRef.current.onerror = null;
          recRef.current.onend = null;
          recRef.current.abort();
        } catch {}
        recRef.current = null;
      }

      setError('');
      const rec = new Ctor();
      rec.lang = langRef.current;
      rec.continuous = !isPtt;
      rec.interimResults = true;
      rec.maxAlternatives = 5;

      const scheduleAutoRestart = (baseDelay?: number) => {
        if (!listeningRef.current || listenModeRef.current !== 'auto') return;
        const attempt = restartAttemptsRef.current++;
        // On Android Chrome, use a calmer restart gap so the mic doesn't spam start/stop chimes
        const minGap = isAndroidRef.current ? 650 : 280;
        const maxGap = isAndroidRef.current ? 1600 : 1200;
        const delay = baseDelay ?? (lastNetErrorRef.current ? 1200 : Math.min(maxGap, minGap + attempt * 200));
        lastNetErrorRef.current = false;
        if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
        restartTimerRef.current = setTimeout(() => {
          if (listeningRef.current && listenModeRef.current === 'auto' && sessionId === sessionSeqRef.current) {
            startRecognitionSession(false);
          }
        }, delay);
      };

      rec.onstart = () => {
        if (sessionId !== sessionSeqRef.current) return;
        restartAttemptsRef.current = 0;
        lastNetErrorRef.current = false;
        setListening(true);
        setError('');
      };

      rec.onresult = (event: any) => {
        if (sessionId !== sessionSeqRef.current) return;
        restartAttemptsRef.current = 0;
        let interim = '';
        const startIdx = typeof event.resultIndex === 'number' && event.resultIndex >= 0 ? event.resultIndex : 0;
        for (let i = startIdx; i < event.results.length; i++) {
          const result = event.results[i];
          if (result.isFinal) {
            if (processedFinalIndices.has(i)) continue;
            processedFinalIndices.add(i);
            const alts: SttAlternative[] = [];
            for (let a = 0; a < result.length; a++) {
              const t = String(result[a]?.transcript || '').trim();
              if (!t) continue;
              alts.push({
                transcript: t,
                confidence: typeof result[a]?.confidence === 'number' ? result[a].confidence : undefined,
              });
            }
            setInterimText('');
            setError('');
            if (alts.length > 0) {
              // Extra cross-restart duplicate guard for Android Chrome re-emitting the same final phrase
              const norm = alts[0].transcript.toLowerCase().replace(/\s+/g, ' ').trim();
              const nowMs = Date.now();
              if (!isPtt && norm && norm === lastFinalRawRef.current.text && nowMs - lastFinalRawRef.current.at < 1800) {
                continue;
              }
              lastFinalRawRef.current = { text: norm, at: nowMs };
              executeAlternatives(alts, isPtt);
            }
          } else if (!processedFinalIndices.has(i)) {
            interim += String(result[0]?.transcript || '');
          }
        }
        if (interim) setInterimText(interim.trim());
      };

      rec.onerror = (event: any) => {
        if (sessionId !== sessionSeqRef.current) return;
        const code = String(event?.error || '');
        if (code === 'no-speech' || code === 'aborted') return;
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setError('Microphone permission denied. Allow mic access in browser settings.');
          stopMic();
          return;
        }
        if (code === 'audio-capture') {
          setError('Microphone is busy or unavailable.');
          stopMic();
          return;
        }
        if (code === 'network') {
          lastNetErrorRef.current = true;
          setError('Speech service offline. Retrying…');
          return;
        }
        setError(`Mic error: ${code}`);
      };

      rec.onend = () => {
        if (sessionId !== sessionSeqRef.current) return;
        setInterimText('');
        recRef.current = null;
        if (isPtt) {
          pttHeldRef.current = false;
          setPttHeld(false);
          setListening(false);
          return;
        }
        // Clean backoff auto-restart so hands-free mode keeps listening reliably after every ball
        if (listeningRef.current && listenModeRef.current === 'auto') {
          scheduleAutoRestart();
        } else {
          setListening(false);
        }
      };

      recRef.current = rec;
      try {
        rec.start();
      } catch {
        recRef.current = null;
        if (!isPtt && listeningRef.current && listenModeRef.current === 'auto') {
          scheduleAutoRestart(550);
        } else {
          setListening(false);
        }
      }
    },
    [executeAlternatives, stopMic],
  );

  const startAutoListen = useCallback(() => {
    setListenMode('auto');
    listenModeRef.current = 'auto';
    listeningRef.current = true;
    setListening(true);
    void acquireWakeLock();
    startRecognitionSession(false);
  }, [acquireWakeLock, startRecognitionSession]);

  const beginPtt = useCallback(() => {
    if (pttHeldRef.current) return;
    clearTimers();
    listeningRef.current = false;
    setListenMode('ptt');
    listenModeRef.current = 'ptt';
    setPttHeld(true);
    pttHeldRef.current = true;
    void acquireWakeLock();
    startRecognitionSession(true);
    // Safety auto-release after 7s in case touch-up event is dropped
    pttSafetyTimerRef.current = setTimeout(() => {
      if (pttHeldRef.current) {
        pttHeldRef.current = false;
        setPttHeld(false);
        try { recRef.current?.stop(); } catch {}
      }
    }, 7000);
  }, [acquireWakeLock, clearTimers, startRecognitionSession]);

  const endPtt = useCallback(() => {
    if (pttSafetyTimerRef.current) {
      clearTimeout(pttSafetyTimerRef.current);
      pttSafetyTimerRef.current = null;
    }
    if (!pttHeldRef.current) return;
    pttHeldRef.current = false;
    setPttHeld(false);
    // Tiny grace window lets Android Chrome flush final word on release
    setTimeout(() => {
      if (!pttHeldRef.current && listenModeRef.current === 'ptt') {
        try { recRef.current?.stop(); } catch {}
      }
    }, 220);
  }, []);

  // Restart session cleanly if user switches language while Auto-Listen is running
  useEffect(() => {
    if (listeningRef.current && listenModeRef.current === 'auto') {
      startRecognitionSession(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  // Re-acquire Wake Lock if tab returns to foreground while listening
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible' && listeningRef.current) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [acquireWakeLock]);

  // Full cleanup on unmount
  useEffect(() => {
    return () => stopMic();
  }, [stopMic]);

  const switchMode = (next: ListenMode) => {
    if (next === listenMode) return;
    stopMic();
    setListenMode(next);
    listenModeRef.current = next;
    setError('');
  };

  const activePrompt = props.batterPrompt
    ? 'Say next batter name'
    : props.bowlerPrompt
      ? 'Say next bowler name or "Skip"'
      : null;

  return (
    <>
      {/* Trigger button inside ScoreControl */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
          listening
            ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200 animate-pulse'
            : 'border-white/15 bg-white/8 text-white/90 hover:bg-white/15'
        }`}
        aria-label="Open voice scoring"
      >
        <span className={`h-2 w-2 rounded-full ${listening ? 'bg-emerald-400' : 'bg-white/50'}`} />
        <span>{listening ? 'Voice ON' : 'Voice'}</span>
      </button>

      {/* Compact floating bar when sheet is closed and mic is active or in PTT mode */}
      {!open && (listening || (listenMode === 'ptt' && supported)) && (
        <div className="fixed bottom-[calc(88px+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-[170] flex items-center gap-2 rounded-full border border-white/20 bg-[#0b1020]/95 px-3 py-2 text-white shadow-2xl backdrop-blur-md">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex items-center gap-2 text-xs font-semibold max-w-[170px] truncate cursor-pointer"
          >
            <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${listening ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
            <span className="truncate">
              {interimText || activePrompt || lastAction || (listening ? 'Listening…' : 'Voice Ready')}
            </span>
          </button>

          {listenMode === 'ptt' ? (
            <button
              type="button"
              onPointerDown={(e) => { e.preventDefault(); beginPtt(); }}
              onPointerUp={endPtt}
              onPointerCancel={endPtt}
              onPointerLeave={endPtt}
              className={`rounded-full px-3 py-1 text-xs font-bold select-none touch-none cursor-pointer ${
                pttHeld ? 'bg-red-500 text-white' : 'bg-emerald-500 text-[#07120e]'
              }`}
            >
              {pttHeld ? 'Release' : 'Hold'}
            </button>
          ) : (
            <button
              type="button"
              onClick={stopMic}
              className="rounded-full bg-red-500/85 hover:bg-red-500 px-3 py-1 text-xs font-bold text-white cursor-pointer"
            >
              Stop
            </button>
          )}
        </div>
      )}

      {/* Voice Scoring Bottom Sheet / Modal */}
      {open && (
        <div className="fixed inset-0 z-[210] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#0b1020] text-white shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <div>
                <h2 className="text-base font-extrabold tracking-tight">Voice Scoring</h2>
                <p className="text-[11px] text-white/60">
                  {listenMode === 'auto' ? 'Hands-free direct commands' : 'Hold button for noisy grounds'}
                  {wakeLocked ? ' · Screen awake' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="h-8 w-8 rounded-full bg-white/10 hover:bg-white/20 text-lg font-bold leading-none cursor-pointer"
                aria-label="Close voice panel"
              >
                ×
              </button>
            </div>

            <div className="overflow-y-auto p-4 flex flex-col gap-3.5">
              {!supported && (
                <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-200">
                  Your browser does not support Speech Recognition. Open in Chrome (Android/Desktop) or Edge.
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-red-400/40 bg-red-500/15 px-3 py-2 text-xs text-red-200">
                  {error}
                </div>
              )}

              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-white/6 p-1">
                <button
                  type="button"
                  onClick={() => switchMode('auto')}
                  className={`rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
                    listenMode === 'auto' ? 'bg-emerald-500 text-[#06150f]' : 'text-white/75 hover:text-white'
                  }`}
                >
                  Auto-Listen
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('ptt')}
                  className={`rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
                    listenMode === 'ptt' ? 'bg-emerald-500 text-[#06150f]' : 'text-white/75 hover:text-white'
                  }`}
                >
                  Hold-to-Talk
                </button>
              </div>

              {/* Primary Control */}
              {listenMode === 'auto' ? (
                <button
                  type="button"
                  disabled={!supported}
                  onClick={listening ? stopMic : startAutoListen}
                  className={`w-full rounded-2xl py-4 text-sm font-extrabold uppercase tracking-wide transition cursor-pointer disabled:opacity-40 ${
                    listening
                      ? 'bg-red-500 hover:bg-red-600 text-white'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-[#06150f]'
                  }`}
                >
                  {listening ? 'Stop Listening' : 'Start Hands-Free Mic'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!supported}
                  onPointerDown={(e) => { e.preventDefault(); beginPtt(); }}
                  onPointerUp={endPtt}
                  onPointerCancel={endPtt}
                  onPointerLeave={endPtt}
                  className={`w-full rounded-2xl py-5 text-sm font-extrabold uppercase tracking-wide select-none touch-none transition cursor-pointer disabled:opacity-40 ${
                    pttHeld
                      ? 'bg-red-500 text-white scale-[0.98]'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-[#06150f]'
                  }`}
                >
                  {pttHeld ? 'Listening… Release to Score' : 'Hold & Speak Command'}
                </button>
              )}

              {/* Live status readout */}
              <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="text-white/60">
                    {activePrompt || (listening ? 'Mic active — speak now' : 'Mic idle')}
                  </span>
                  <span className="font-mono text-[10px] text-white/50">{lang}</span>
                </div>
                <p className="font-semibold text-emerald-300 min-h-[18px] break-words">
                  {interimText || lastAction || 'Say "Six", "Four", "Wide", "Out", or "Undo"'}
                </p>
              </div>

              {/* Clean compact toggles */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setLang((l) => (l === 'en-IN' ? 'hi-IN' : 'en-IN'))}
                  className="rounded-xl border border-white/12 bg-white/6 px-3 py-2 font-semibold text-left hover:bg-white/10 cursor-pointer"
                >
                  Lang: <span className="text-emerald-300">{lang === 'en-IN' ? 'English (IN)' : 'Hindi'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBeeps((v) => !v)}
                  className="rounded-xl border border-white/12 bg-white/6 px-3 py-2 font-semibold text-left hover:bg-white/10 cursor-pointer"
                >
                  Beep: <span className={beeps ? 'text-emerald-300' : 'text-white/45'}>{beeps ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSpeakBack((v) => !v)}
                  className="rounded-xl border border-white/12 bg-white/6 px-3 py-2 font-semibold text-left hover:bg-white/10 cursor-pointer"
                >
                  Earbud Reply: <span className={speakBack ? 'text-emerald-300' : 'text-white/45'}>{speakBack ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQuickOut((v) => !v)}
                  className="rounded-xl border border-white/12 bg-white/6 px-3 py-2 font-semibold text-left hover:bg-white/10 cursor-pointer"
                >
                  Wicket: <span className={!quickOut ? 'text-emerald-300' : 'text-amber-300'}>{quickOut ? 'Direct Out' : 'Open Panel'}</span>
                </button>
              </div>

              {/* Recent logs */}
              {logs.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-white/50">Recent</span>
                    <button
                      type="button"
                      onClick={() => setLogs([])}
                      className="text-[11px] text-white/50 hover:text-white cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="flex flex-col gap-1">
                    {logs.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="truncate text-white/75">&ldquo;{entry.heard}&rdquo;</span>
                        <span className={`shrink-0 font-bold ${entry.ok ? 'text-emerald-300' : 'text-amber-300'}`}>
                          {entry.action}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick command guide */}
              <div className="rounded-xl border border-white/10 bg-white/4 p-3 flex flex-col gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-white/55">Commands</span>
                {QUICK_COMMANDS.map((row) => (
                  <p key={row.group} className="text-[11px] text-white/75 leading-snug">
                    <span className="font-bold text-white">{row.group}:</span> {row.examples}
                  </p>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
