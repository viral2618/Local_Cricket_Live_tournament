'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DeliveryInput, DismissalKind, MatchScore } from '@/lib/scoring';
import {
  parseVoiceCricketCommand,
  playVoiceTone,
  speakVoiceFeedback,
} from '@/lib/voiceCricket';

interface Props {
  score: MatchScore;
  isBoxCricket: boolean;
  freeHit: boolean;
  freeHitEnabled: boolean;
  matchOver: boolean;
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

function findMatchingPlayer(transcript: string, names: string[]): string | null {
  const clean = transcript.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
  if (!clean || names.length === 0) return null;
  // Exact full match first
  for (const name of names) {
    const n = name.toLowerCase().trim();
    if (n && clean.includes(n)) return name;
  }
  // First-name / token match (>= 3 chars)
  const words = clean.split(/\s+/).filter((w) => w.length >= 3);
  for (const name of names) {
    const parts = name.toLowerCase().trim().split(/\s+/).filter((w) => w.length >= 3);
    if (parts.some((p) => words.includes(p))) return name;
  }
  return null;
}

type ListenMode = 'wake' | 'ptt' | 'open';

export default function VoiceScorerPanel(props: Props) {
  const [open, setOpen] = useState(false);
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [listenMode, setListenMode] = useState<ListenMode>('wake');
  const [pttHeld, setPttHeld] = useState(false);
  const [lang, setLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [speakBack, setSpeakBack] = useState(true);
  const [beeps, setBeeps] = useState(true);
  const [quickOut, setQuickOut] = useState(true);
  const [wakeLocked, setWakeLocked] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [lastAction, setLastAction] = useState('');
  const [error, setError] = useState('');
  const [logs, setLogs] = useState<VoiceLogEntry[]>([]);

  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const listeningRef = useRef(false);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wakeLockRef = useRef<any>(null);
  const lastCmdRef = useRef<{ sig: string; at: number }>({ sig: '', at: 0 });
  const lastDeliveryAtRef = useRef(0);
  const selfSpeakUntilRef = useRef(0);
  const pttTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const logIdRef = useRef(1);

  // Keep fresh props in a ref so SpeechRecognition callbacks never read stale state
  const propsRef = useRef(props);
  propsRef.current = props;
  const prefsRef = useRef({ lang, speakBack, beeps, quickOut, listenMode });
  prefsRef.current = { lang, speakBack, beeps, quickOut, listenMode };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) setSupported(false);
  }, []);

  const pushLog = useCallback((heard: string, action: string, ok: boolean) => {
    const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLogs((prev) => [{ id: logIdRef.current++, heard, action, ok, ts }, ...prev].slice(0, 6));
  }, []);

  const releaseWakeLock = useCallback(async () => {
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    } catch {}
    setWakeLocked(false);
  }, []);

  const acquireWakeLock = useCallback(async () => {
    try {
      if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
        const wl = await (navigator as any).wakeLock.request('screen');
        wakeLockRef.current = wl;
        setWakeLocked(true);
        wl.addEventListener?.('release', () => setWakeLocked(false));
      }
    } catch {
      setWakeLocked(false);
    }
  }, []);

  const stopListening = useCallback(() => {
    listeningRef.current = false;
    setListening(false);
    setInterimText('');
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    try {
      recRef.current?.stop();
    } catch {}
    recRef.current = null;
    void releaseWakeLock();
  }, [releaseWakeLock]);

  const handleFinalTranscript = useCallback((raw: string, confidence?: number) => {
    const text = raw.trim();
    if (!text) return;

    const now = Date.now();
    // Ignore speaker-to-mic self-echo while TTS confirmation is playing (+ tail)
    if (now < selfSpeakUntilRef.current) return;
    // Ignore low-confidence muffled distant chatter when browser provides a score
    if (typeof confidence === 'number' && confidence > 0 && confidence < 0.55) {
      pushLog(text, `Low conf (${Math.round(confidence * 100)}%)`, false);
      return;
    }

    const p = propsRef.current;
    const prefs = prefsRef.current;

    const feedback = (tone: 'ok' | 'boundary' | 'wicket' | 'undo' | 'warn', spoken?: string) => {
      if (prefs.beeps) playVoiceTone(tone);
      if (prefs.speakBack && spoken) {
        selfSpeakUntilRef.current = Date.now() + 2200;
        speakVoiceFeedback(spoken, prefs.lang, () => {
          selfSpeakUntilRef.current = Date.now() + 600;
        });
      }
    };

    const cmd = parseVoiceCricketCommand(text, {
      requireWakeWord: prefs.listenMode === 'wake' && !p.batterPrompt && !p.bowlerPrompt,
    });

    // Handle active batter/bowler prompts hands-free (player name or "skip")
    if (p.batterPrompt) {
      if (cmd.type === 'undo') {
        p.onUndo();
        setLastAction('Undo last ball');
        pushLog(text, 'Undo last ball', true);
        feedback('undo', 'Undo');
        return;
      }
      if (cmd.type === 'skip_prompt') {
        p.onPickBatter(undefined);
        setLastAction('Skipped new batter');
        pushLog(text, 'Skipped batter prompt', true);
        feedback('ok', 'Skipped');
        return;
      }
      const matched = findMatchingPlayer(text, p.eligibleBatters);
      if (matched) {
        p.onPickBatter(matched);
        setLastAction(`Batter: ${matched}`);
        pushLog(text, `Selected ${matched}`, true);
        feedback('ok', `${matched} batting`);
        return;
      }
      setLastAction(`Pick batter (say name or "skip"): ${text}`);
      pushLog(text, 'Waiting for batter name', false);
      feedback('warn');
      return;
    }

    if (p.bowlerPrompt) {
      if (cmd.type === 'undo') {
        p.onUndo();
        setLastAction('Undo last ball');
        pushLog(text, 'Undo last ball', true);
        feedback('undo', 'Undo');
        return;
      }
      if (cmd.type === 'skip_prompt') {
        p.onSkipBowlerPrompt();
        setLastAction('Skipped bowler prompt');
        pushLog(text, 'Skipped bowler prompt', true);
        feedback('ok', 'Skipped');
        return;
      }
      const matched = findMatchingPlayer(text, p.eligibleBowlers);
      if (matched) {
        p.onPickBowler(matched);
        setLastAction(`Bowler: ${matched}`);
        pushLog(text, `Bowler: ${matched}`, true);
        feedback('ok', `${matched} bowling`);
        return;
      }
      setLastAction(`Pick bowler (say name or "skip"): ${text}`);
      pushLog(text, 'Waiting for bowler name', false);
      feedback('warn');
      return;
    }

    if (p.matchOver) {
      setLastAction('Match already finished');
      pushLog(text, 'Match over', false);
      return;
    }

    // Cooldown against duplicate final emissions & rapid crowd echoes (undo always bypasses!)
    const sig = cmd.type === 'unknown' ? `u:${text.toLowerCase()}` : `${cmd.type}:${cmd.label}`;
    if (lastCmdRef.current.sig === sig && now - lastCmdRef.current.at < 1400) {
      return;
    }
    const isScoringEvent =
      cmd.type === 'run' ||
      cmd.type === 'wide' ||
      cmd.type === 'noball' ||
      cmd.type === 'bye' ||
      cmd.type === 'legbye' ||
      cmd.type === 'wicket';
    if (isScoringEvent && prefs.listenMode !== 'ptt' && now - lastDeliveryAtRef.current < 3500) {
      setLastAction(`Cooldown (ignored echo): "${text}"`);
      pushLog(text, 'Cooldown (3.5s)', false);
      return;
    }
    if (cmd.type !== 'unknown') {
      lastCmdRef.current = { sig, at: now };
      if (isScoringEvent) lastDeliveryAtRef.current = now;
    }

    if (cmd.type === 'undo') {
      p.onUndo();
      setLastAction(cmd.label);
      pushLog(text, cmd.label, true);
      feedback('undo', 'Undo');
      return;
    }

    if (cmd.type === 'swap_strike') {
      p.onSwapStrike();
      setLastAction(cmd.label);
      pushLog(text, cmd.label, true);
      feedback('ok', 'Strike swapped');
      return;
    }

    if (cmd.type === 'run') {
      p.onRecordDelivery({
        delivery: 'legal',
        batRuns: cmd.runs,
        box: p.isBoxCricket,
        freeHitEnabled: p.freeHitEnabled,
        freeHit: p.freeHit,
      });
      setLastAction(cmd.label);
      pushLog(text, cmd.label, true);
      const nextRuns = p.score.runs + cmd.runs + (p.isBoxCricket && p.freeHit ? 1 : 0);
      const spoken =
        cmd.runs === 6
          ? `Six! ${nextRuns} for ${p.score.wickets}`
          : cmd.runs === 4
          ? `Four! ${nextRuns} for ${p.score.wickets}`
          : cmd.runs === 0
          ? 'Dot'
          : `${cmd.runs}`;
      feedback(cmd.runs >= 4 ? 'boundary' : 'ok', spoken);
      return;
    }

    if (cmd.type === 'wide') {
      const dismissal = cmd.dismissal
        ? { kind: cmd.dismissal, outSlot: 'striker' as const }
        : undefined;
      p.onRecordDelivery({
        delivery: 'wide',
        extraRuns: cmd.extraRuns,
        dismissal,
        box: p.isBoxCricket,
        freeHitEnabled: p.freeHitEnabled,
        freeHit: p.freeHit,
      });
      setLastAction(cmd.label);
      pushLog(text, cmd.label, true);
      const nextRuns = p.score.runs + 1 + cmd.extraRuns;
      const nextWkts = p.score.wickets + (dismissal ? 1 : 0);
      feedback(
        dismissal ? 'wicket' : 'ok',
        dismissal
          ? `${cmd.label}! ${nextRuns} for ${nextWkts}`
          : cmd.extraRuns > 0
          ? `Wide plus ${cmd.extraRuns}, ${nextRuns} for ${p.score.wickets}`
          : `Wide, ${nextRuns} for ${p.score.wickets}`,
      );
      return;
    }

    if (cmd.type === 'noball') {
      const dismissal = cmd.dismissal
        ? { kind: cmd.dismissal, outSlot: 'striker' as const }
        : undefined;
      p.onRecordDelivery({
        delivery: 'noball',
        noBallCode: 'NB',
        batRuns: cmd.batRuns,
        dismissal,
        box: p.isBoxCricket,
        freeHitEnabled: p.freeHitEnabled,
        freeHit: p.freeHit,
      });
      setLastAction(cmd.label);
      pushLog(text, cmd.label, true);
      const nextRuns = p.score.runs + 1 + cmd.batRuns;
      const nextWkts = p.score.wickets + (dismissal ? 1 : 0);
      feedback(
        dismissal ? 'wicket' : 'ok',
        dismissal
          ? `${cmd.label}! ${nextRuns} for ${nextWkts}`
          : cmd.batRuns > 0
          ? `No ball plus ${cmd.batRuns}, ${nextRuns} for ${p.score.wickets}`
          : `No ball, ${nextRuns} for ${p.score.wickets}`,
      );
      return;
    }

    if (cmd.type === 'bye') {
      p.onRecordDelivery({
        delivery: 'bye',
        extraRuns: cmd.extraRuns,
        box: p.isBoxCricket,
        freeHitEnabled: p.freeHitEnabled,
        freeHit: p.freeHit,
      });
      setLastAction(cmd.label);
      pushLog(text, cmd.label, true);
      const nextRuns = p.score.runs + cmd.extraRuns;
      feedback('ok', `Bye ${cmd.extraRuns}, ${nextRuns} for ${p.score.wickets}`);
      return;
    }

    if (cmd.type === 'legbye') {
      p.onRecordDelivery({
        delivery: 'legbye',
        extraRuns: cmd.extraRuns,
        box: p.isBoxCricket,
        freeHitEnabled: p.freeHitEnabled,
        freeHit: p.freeHit,
      });
      setLastAction(cmd.label);
      pushLog(text, cmd.label, true);
      const nextRuns = p.score.runs + cmd.extraRuns;
      feedback('ok', `Leg bye ${cmd.extraRuns}, ${nextRuns} for ${p.score.wickets}`);
      return;
    }

    if (cmd.type === 'wicket') {
      const effectiveKind: DismissalKind =
        p.freeHit && cmd.kind !== 'run_out' && cmd.kind !== 'retired_hurt' ? 'run_out' : cmd.kind;
      if (!prefs.quickOut) {
        p.onOpenWicketModal(effectiveKind);
        setLastAction(`Opened wicket modal (${cmd.label})`);
        pushLog(text, `Modal: ${cmd.label}`, true);
        feedback('wicket', 'Select wicket');
        return;
      }
      p.onRecordDelivery({
        delivery: 'legal',
        batRuns: 0,
        dismissal: { kind: effectiveKind, outSlot: 'striker' },
        box: p.isBoxCricket,
        freeHitEnabled: p.freeHitEnabled,
        freeHit: p.freeHit,
      });
      setLastAction(cmd.label);
      pushLog(text, cmd.label, true);
      feedback('wicket', effectiveKind === 'retired_hurt' ? 'Retired hurt' : `${cmd.label}!`);
      return;
    }

    // Unrecognized phrase
    setLastAction(`Ignored: "${text}"`);
    pushLog(text, 'Not a command', false);
  }, [pushLog]);

  const startSession = useCallback(() => {
    if (typeof window === 'undefined') return;
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setSupported(false);
      setError('Use Chrome / Edge / Android Chrome for Hands-Free Voice Scoring.');
      return;
    }

    try {
      const rec: SpeechRecognitionLike = new SR();
      rec.lang = prefsRef.current.lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setError('');
        setListening(true);
      };

      rec.onresult = (event: any) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const best = res?.[0];
          const transcript = String(best?.transcript || '').trim();
          const confidence = typeof best?.confidence === 'number' ? best.confidence : undefined;
          if (!transcript) continue;
          if (res.isFinal) {
            setInterimText('');
            handleFinalTranscript(transcript, confidence);
          } else {
            interim += `${transcript} `;
          }
        }
        if (interim.trim()) setInterimText(interim.trim());
      };

      rec.onerror = (event: any) => {
        const code = String(event?.error || '');
        if (code === 'no-speech' || code === 'aborted') return;
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setError('Mic permission blocked. Allow microphone access in browser settings.');
          stopListening();
          return;
        }
        if (code === 'network') {
          setError('Voice recognition needs internet connection.');
        } else {
          setError(`Mic status: ${code}`);
        }
      };

      rec.onend = () => {
        if (!listeningRef.current || prefsRef.current.listenMode === 'ptt') {
          listeningRef.current = false;
          setListening(false);
          setPttHeld(false);
          return;
        }
        // Auto-restart after Android Chrome / iOS Safari auto-stops silent sessions
        if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
        restartTimerRef.current = setTimeout(() => {
          if (listeningRef.current) startSession();
        }, 280);
      };

      recRef.current = rec;
      rec.start();
    } catch (e: any) {
      setError(e?.message || 'Could not start microphone.');
      stopListening();
    }
  }, [handleFinalTranscript, stopListening]);

  const toggleListening = useCallback(() => {
    setError('');
    if (listeningRef.current) {
      stopListening();
      return;
    }
    listeningRef.current = true;
    void acquireWakeLock();
    startSession();
  }, [acquireWakeLock, startSession, stopListening]);

  const startPtt = useCallback(() => {
    if (propsRef.current.matchOver || !supported) return;
    if (pttTimerRef.current) {
      clearTimeout(pttTimerRef.current);
      pttTimerRef.current = null;
    }
    if (listeningRef.current && recRef.current) return;
    setError('');
    setPttHeld(true);
    listeningRef.current = true;
    void acquireWakeLock();
    startSession();
  }, [acquireWakeLock, startSession, supported]);

  const endPtt = useCallback(() => {
    setPttHeld(false);
    if (pttTimerRef.current) clearTimeout(pttTimerRef.current);
    // 600ms tail so final syllable finishes transcribing cleanly
    pttTimerRef.current = setTimeout(() => {
      pttTimerRef.current = null;
      stopListening();
    }, 600);
  }, [stopListening]);

  // Switch recognition language live if changed while listening
  useEffect(() => {
    if (!listeningRef.current) return;
    try { recRef.current?.stop(); } catch {}
    // onend handler restarts with the updated prefsRef.current.lang
  }, [lang]);

  // Re-acquire wake lock when returning to tab
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible' && listeningRef.current) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [acquireWakeLock]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      listeningRef.current = false;
      if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
      try { recRef.current?.stop(); } catch {}
      void releaseWakeLock();
    };
  }, [releaseWakeLock]);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError('');
          setOpen(true);
        }}
        className={`min-h-[40px] px-3.5 rounded-xl text-[13px] font-bold border whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
          listening
            ? 'bg-[var(--gc-green)] border-[var(--gc-green)] text-[var(--gc-bg)]'
            : 'bg-[var(--gc-green-tint)] border-[var(--gc-green)]/45 text-[var(--gc-green-ink)] hover:border-[var(--gc-green)]'
        }`}
      >
        {listening ? (
          <span className="w-2 h-2 rounded-full bg-[var(--gc-bg)] animate-pulse" />
        ) : (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" y1="19" x2="12" y2="22" />
          </svg>
        )}
        {listening ? 'Voice ON' : 'Hands-Free Mic'}
      </button>

      {/* Compact live floating strip when voice mode is running (or Hold-to-Talk active) and modal is closed */}
      {!open && (listening || listenMode === 'ptt') && (
        <div className="fixed bottom-[92px] lg:bottom-5 left-3 right-3 sm:left-auto sm:right-5 sm:max-w-sm z-[115] rounded-2xl bg-[var(--gc-surface)] border border-[var(--gc-green)]/60 shadow-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5">
          {listenMode === 'ptt' ? (
            <>
              <button
                type="button"
                onPointerDown={startPtt}
                onPointerUp={endPtt}
                onPointerLeave={() => { if (pttHeld) endPtt(); }}
                onPointerCancel={endPtt}
                className={`flex-1 min-h-[44px] rounded-xl font-bold text-[13px] select-none touch-none cursor-pointer transition-colors flex items-center justify-center gap-2 ${
                  pttHeld
                    ? 'bg-[var(--gc-green)] text-[var(--gc-bg)]'
                    : 'bg-[var(--gc-green-tint)] border border-[var(--gc-green)]/50 text-[var(--gc-green-ink)]'
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${pttHeld ? 'bg-[var(--gc-bg)] animate-pulse' : 'bg-[var(--gc-green)]'}`} />
                {pttHeld ? 'Listening… release to score' : 'Hold & Speak'}
              </button>
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="min-h-[44px] px-3 rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-2)] text-[12px] font-semibold cursor-pointer"
              >
                Setup
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--gc-green)] animate-pulse shrink-0" />
                <div className="min-w-0">
                  <p className="text-[12px] font-bold text-[var(--gc-green-ink)] leading-tight">
                    {props.batterPrompt
                      ? 'Say batter name or "skip"'
                      : props.bowlerPrompt
                      ? 'Say bowler name or "skip"'
                      : listenMode === 'wake'
                      ? 'Shield ON · Say "Gullycast …"'
                      : 'Listening (Open Mic)…'}
                  </p>
                  <p className="text-[11.5px] text-[var(--gc-text-2)] truncate">
                    {interimText || lastAction || (listenMode === 'wake' ? 'e.g. "Gullycast Six", "Hey Gully Wide"' : 'Say "Single", "Four", "Six", "Wide", "Out"')}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={stopListening}
                className="min-h-[34px] px-3 rounded-xl bg-[var(--gc-live-tint)] border border-[var(--gc-live)]/40 text-[var(--gc-live-ink)] text-[12px] font-bold shrink-0 cursor-pointer"
              >
                Stop
              </button>
            </>
          )}
        </div>
      )}

      {/* Hands-Free Voice Control Sheet */}
      {open && (
        <div
          className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full sm:max-w-md max-h-[90dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[var(--gc-surface)] border border-[var(--gc-border-strong)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col gap-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-[17px] font-bold text-[var(--gc-text)]">Hands-Free Voice Scorer</h3>
                <p className="text-xs text-[var(--gc-text-3)]">
                  Phone door safe rakho · Bluetooth earbud mic se bolke score update karo (₹0 · 0% server load)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close voice scorer"
                className="w-9 h-9 rounded-xl bg-[var(--gc-raised)] text-[var(--gc-text-2)] hover:text-[var(--gc-text)] flex items-center justify-center cursor-pointer shrink-0"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            {!supported && (
              <div className="rounded-xl border border-[var(--gc-live)]/40 bg-[var(--gc-live-tint)] px-3 py-2.5 text-xs font-semibold text-[var(--gc-live-ink)]">
                Your browser does not support Web Speech Recognition. Open this page in Chrome, Edge, or Android Chrome.
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-[var(--gc-live)]/40 bg-[var(--gc-live-tint)] px-3 py-2 text-xs font-semibold text-[var(--gc-live-ink)]">
                {error}
              </div>
            )}

            {/* Noise Shield Mode Switcher */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--gc-text-3)]">
                <span>Crowd Noise Shield</span>
                <span className="text-[var(--gc-green-ink)] normal-case font-semibold">
                  {listenMode === 'wake' ? 'Best for noisy turf' : listenMode === 'ptt' ? '0% false triggers' : 'Quiet ground only'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-xs">
                {(
                  [
                    { id: 'wake', label: 'Wake Word', sub: '"Gullycast 6"' },
                    { id: 'ptt', label: 'Hold-to-Talk', sub: 'Safest' },
                    { id: 'open', label: 'Open Mic', sub: '1-word' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      stopListening();
                      setListenMode(m.id);
                    }}
                    className={`min-h-[46px] rounded-xl border px-2 py-1.5 flex flex-col items-center justify-center cursor-pointer transition-colors ${
                      listenMode === m.id
                        ? 'border-[var(--gc-green)] bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] font-bold'
                        : 'border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-2)] font-semibold'
                    }`}
                  >
                    <span>{m.label}</span>
                    <span className="text-[10.5px] opacity-80 font-normal">{m.sub}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Big Mic Button */}
            {listenMode === 'ptt' ? (
              <button
                type="button"
                disabled={!supported || props.matchOver}
                onPointerDown={startPtt}
                onPointerUp={endPtt}
                onPointerLeave={() => { if (pttHeld) endPtt(); }}
                onPointerCancel={endPtt}
                className={`w-full min-h-[72px] rounded-2xl border font-bold text-[15px] select-none touch-none flex items-center justify-center gap-3 transition-all cursor-pointer disabled:opacity-40 ${
                  pttHeld
                    ? 'bg-[var(--gc-green)] border-[var(--gc-green)] text-[var(--gc-bg)] shadow-lg'
                    : 'bg-[var(--gc-raised)] border-[var(--gc-green)]/50 text-[var(--gc-text)] hover:bg-[var(--gc-green-tint)]'
                }`}
              >
                <span className={`w-3 h-3 rounded-full ${pttHeld ? 'bg-[var(--gc-bg)] animate-pulse' : 'bg-[var(--gc-green)]'}`} />
                <span>{pttHeld ? 'Listening… Release when done' : 'Hold & Speak (e.g. "Six" / "Wide")'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!supported || props.matchOver}
                onClick={toggleListening}
                className={`w-full min-h-[68px] rounded-2xl border font-bold text-[15px] flex items-center justify-center gap-3 transition-all cursor-pointer disabled:opacity-40 ${
                  listening
                    ? 'bg-[var(--gc-green)] border-[var(--gc-green)] text-[var(--gc-bg)] shadow-lg'
                    : 'bg-[var(--gc-raised)] border-[var(--gc-green)]/50 text-[var(--gc-text)] hover:bg-[var(--gc-green-tint)]'
                }`}
              >
                {listening ? (
                  <>
                    <span className="w-3 h-3 rounded-full bg-[var(--gc-bg)] animate-pulse" />
                    <span>Listening… Tap to Stop Mic</span>
                  </>
                ) : (
                  <>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                      <line x1="12" y1="19" x2="12" y2="22" />
                    </svg>
                    <span>{listenMode === 'wake' ? 'Start Mic (Wake Word Shield)' : 'Start Open Mic'}</span>
                  </>
                )}
              </button>
            )}

            {/* Live Transcript + Last Action */}
            <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-bg)] px-3.5 py-2.5 flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--gc-text-3)]">
                <span>
                  {listening
                    ? props.batterPrompt
                      ? 'Waiting for new batter name (or "skip")'
                      : props.bowlerPrompt
                      ? 'Waiting for bowler name (or "skip")'
                      : 'Heard live'
                    : 'Status'}
                </span>
                {wakeLocked && <span className="text-[var(--gc-green-ink)]">Screen awake</span>}
              </div>
              <p className="text-[13.5px] font-semibold text-[var(--gc-text)] min-h-[20px]">
                {interimText ||
                  lastAction ||
                  (listening
                    ? listenMode === 'wake'
                      ? 'Bol: "Gullycast Six", "Hey Gully Four", "Gullycast Wide"'
                      : 'Bolna shuru karo… ("Four", "Six", "Wide", "Out")'
                    : 'Mic band hai')}
              </p>
            </div>

            {/* Settings */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setLang((l) => (l === 'en-IN' ? 'hi-IN' : 'en-IN'))}
                className="min-h-[40px] rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)] px-3 font-semibold text-[var(--gc-text)] cursor-pointer flex items-center justify-between"
              >
                <span className="text-[var(--gc-text-3)]">Lang</span>
                <span>{lang === 'en-IN' ? 'English (IN)' : 'Hindi (IN)'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSpeakBack((v) => !v)}
                className={`min-h-[40px] rounded-xl border px-3 font-semibold cursor-pointer flex items-center justify-between ${
                  speakBack
                    ? 'border-[var(--gc-green)]/45 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)]'
                    : 'border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-3)]'
                }`}
              >
                <span>Earbud Reply</span>
                <span>{speakBack ? 'ON' : 'OFF'}</span>
              </button>
              <button
                type="button"
                onClick={() => setBeeps((v) => !v)}
                className={`min-h-[40px] rounded-xl border px-3 font-semibold cursor-pointer flex items-center justify-between ${
                  beeps
                    ? 'border-[var(--gc-green)]/45 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)]'
                    : 'border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-3)]'
                }`}
              >
                <span>Beep Tone</span>
                <span>{beeps ? 'ON' : 'OFF'}</span>
              </button>
              <button
                type="button"
                onClick={() => setQuickOut((v) => !v)}
                className={`min-h-[40px] rounded-xl border px-3 font-semibold cursor-pointer flex items-center justify-between ${
                  quickOut
                    ? 'border-[var(--gc-ochre)]/45 bg-[var(--gc-ochre-tint)] text-[var(--gc-ochre-ink)]'
                    : 'border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-3)]'
                }`}
              >
                <span>Direct Out</span>
                <span>{quickOut ? 'ON' : 'Modal'}</span>
              </button>
            </div>

            {/* Voice commands quick reference */}
            <div className="rounded-xl border border-[var(--gc-border)] bg-[var(--gc-raised)]/60 p-3 flex flex-col gap-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--gc-text-3)]">Bolne wale commands</p>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[12px] text-[var(--gc-text-2)]">
                <span><strong className="text-[var(--gc-text)]">Dot / 0 / Khali</strong> → 0</span>
                <span><strong className="text-[var(--gc-text)]">Single / Ek / 1</strong> → 1</span>
                <span><strong className="text-[var(--gc-text)]">Two / Double / Do</strong> → 2</span>
                <span><strong className="text-[var(--gc-text)]">Three / Teen</strong> → 3</span>
                <span><strong className="text-[var(--gc-text)]">Four / Chauka</strong> → 4</span>
                <span><strong className="text-[var(--gc-text)]">Six / Chakka</strong> → 6</span>
                <span><strong className="text-[var(--gc-text)]">Wide / Wide 2</strong> → WD</span>
                <span><strong className="text-[var(--gc-text)]">No Ball / NB 4</strong> → NB</span>
                <span><strong className="text-[var(--gc-text)]">Bye / Leg Bye</strong> → B/LB</span>
                <span><strong className="text-[var(--gc-text)]">Out / Bowled / Catch</strong> → W</span>
                <span><strong className="text-[var(--gc-text)]">Run Out / Stumped</strong> → W</span>
                <span><strong className="text-[var(--gc-text)]">Undo / Galti</strong> → Revert</span>
              </div>
              <p className="text-[11px] text-[var(--gc-text-3)] pt-1">
                Wake Word mode mein casual baat (&quot;score kya hua 6?&quot;, &quot;ball 3&quot;, &quot;not out&quot;, &quot;catch drop&quot;, &quot;6 6 4 4&quot;) ignore hoti hai — sirf <strong className="text-[var(--gc-text)]">&quot;Gullycast …&quot;</strong> / <strong className="text-[var(--gc-text)]">&quot;Hey Gully …&quot;</strong> / <strong className="text-[var(--gc-text)]">&quot;Gully Score …&quot;</strong> (max 4 words) se update hota hai. Speaker self-echo &amp; low-confidence noise auto-blocked hai!
              </p>
            </div>

            {/* Recent Voice Log */}
            {logs.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--gc-text-3)]">Recent voice log</p>
                <div className="flex flex-col gap-1 max-h-36 overflow-y-auto">
                  {logs.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-2 text-[12px] px-2.5 py-1.5 rounded-lg bg-[var(--gc-bg)] border border-[var(--gc-border)]"
                    >
                      <span className="truncate text-[var(--gc-text-2)]">&quot;{entry.heard}&quot;</span>
                      <span className={`shrink-0 font-semibold ${entry.ok ? 'text-[var(--gc-green-ink)]' : 'text-[var(--gc-text-3)]'}`}>
                        {entry.action}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
