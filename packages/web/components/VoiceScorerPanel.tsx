'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DeliveryInput, DismissalKind, MatchScore } from '@/lib/scoring';
import {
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
  for (const name of names) {
    const n = name.toLowerCase().trim();
    if (n && clean.includes(n)) return name;
  }
  const words = clean.split(/\s+/).filter((w) => w.length >= 3);
  for (const name of names) {
    const parts = name.toLowerCase().trim().split(/\s+/).filter((w) => w.length >= 3);
    if (parts.some((p) => words.includes(p))) return name;
  }
  return null;
}

type ListenMode = 'focus' | 'ptt';
type FocusRange = 'close' | 'balanced' | 'wide';

function getGateThreshold(range: FocusRange, noiseFloor: number): number {
  if (range === 'wide') return 0;
  if (range === 'balanced') return Math.max(0.015, noiseFloor * 1.55);
  // Strict close-voice focus: rejects background crowd/people >2-3m away
  return Math.max(0.026, noiseFloor * 2.35);
}

export default function VoiceScorerPanel(props: Props) {
  const [open, setOpen] = useState(false);
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [listenMode, setListenMode] = useState<ListenMode>('focus');
  const [focusRange, setFocusRange] = useState<FocusRange>('close');
  const [focusEngineActive, setFocusEngineActive] = useState(false);
  const [micMeter, setMicMeter] = useState(0);
  const [voiceHot, setVoiceHot] = useState(false);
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

  // WebRTC call-grade Noise Suppression + Close-Voice Energy Gate refs
  const focusStreamRef = useRef<MediaStream | null>(null);
  const focusAudioCtxRef = useRef<AudioContext | null>(null);
  const focusTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const focusEngineActiveRef = useRef(false);
  const focusDisabledRef = useRef(false);
  const noiseFloorRef = useRef(0.008);
  const recentCloseSpeechAtRef = useRef(0);
  const recentPeakRmsRef = useRef(0);
  const lastAudioSampleAtRef = useRef(0);
  const lastNonFlatAudioAtRef = useRef(0);
  const lastResumeAttemptAtRef = useRef(0);
  const micMeterRef = useRef(0);
  const voiceHotRef = useRef(false);
  const isOpenRef = useRef(false);
  isOpenRef.current = open;
  const restartFailStreakRef = useRef(0);

  const propsRef = useRef(props);
  propsRef.current = props;
  const prefsRef = useRef({ lang, speakBack, beeps, quickOut, listenMode, focusRange });
  prefsRef.current = { lang, speakBack, beeps, quickOut, listenMode, focusRange };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) setSupported(false);
  }, []);

  const pushLog = useCallback((heard: string, action: string, ok: boolean) => {
    const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLogs((prev) => [{ id: logIdRef.current++, heard, action, ok, ts }, ...prev].slice(0, 6));
  }, []);

  const stopAudioFocus = useCallback(() => {
    if (focusTimerRef.current) {
      clearInterval(focusTimerRef.current);
      focusTimerRef.current = null;
    }
    try {
      focusStreamRef.current?.getTracks().forEach((t) => t.stop());
    } catch {}
    focusStreamRef.current = null;
    try {
      if (focusAudioCtxRef.current && focusAudioCtxRef.current.state !== 'closed') {
        void focusAudioCtxRef.current.close();
      }
    } catch {}
    focusAudioCtxRef.current = null;
    focusEngineActiveRef.current = false;
    lastAudioSampleAtRef.current = 0;
    lastNonFlatAudioAtRef.current = 0;
    setFocusEngineActive(false);
    micMeterRef.current = 0;
    voiceHotRef.current = false;
    setMicMeter(0);
    setVoiceHot(false);
  }, []);

  const startAudioFocus = useCallback(async () => {
    if (typeof window === 'undefined' || focusDisabledRef.current) return;
    if (focusEngineActiveRef.current) return;
    if (prefsRef.current.listenMode !== 'focus' || prefsRef.current.focusRange === 'wide') return;
    if (!navigator.mediaDevices?.getUserMedia) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: { ideal: 1 },
        },
      });
      const livePrefs = prefsRef.current;
      if (!listeningRef.current || livePrefs.listenMode !== 'focus' || (livePrefs.focusRange as FocusRange) === 'wide') {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const ctx: AudioContext = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaStreamSource(stream);
      // Isolate human close speech frequencies (300Hz - 3400Hz call voice band)
      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.value = 1100;
      bandpass.Q.value = 0.85;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.25;

      source.connect(bandpass);
      bandpass.connect(analyser);

      const samples = new Uint8Array(analyser.fftSize);
      const nowInit = Date.now();
      focusStreamRef.current = stream;
      focusAudioCtxRef.current = ctx;
      focusEngineActiveRef.current = true;
      lastAudioSampleAtRef.current = nowInit;
      lastNonFlatAudioAtRef.current = nowInit;
      setFocusEngineActive(true);
      noiseFloorRef.current = 0.008;

      // If OS/browser revokes the getUserMedia track while STT takes over, drop the gate cleanly
      const audioTracks = stream.getAudioTracks();
      audioTracks.forEach((track) => {
        track.addEventListener('ended', () => {
          if (focusStreamRef.current === stream) {
            focusDisabledRef.current = true;
            stopAudioFocus();
          }
        });
      });

      const lowEnd =
        (typeof navigator !== 'undefined' &&
          ((navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) ||
            ((navigator as any).deviceMemory && (navigator as any).deviceMemory <= 2))) ||
        false;
      const pollMs = lowEnd ? 160 : 110;

      focusTimerRef.current = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        const activeCtx = focusAudioCtxRef.current;
        if (!activeCtx || activeCtx.state === 'closed') return;
        const now = Date.now();
        if (activeCtx.state === 'suspended') {
          if (now - lastResumeAttemptAtRef.current > 1500) {
            lastResumeAttemptAtRef.current = now;
            void activeCtx.resume().catch(() => {});
          }
          return;
        }

        const liveTrack = focusStreamRef.current?.getAudioTracks?.()[0];
        if (liveTrack && liveTrack.readyState === 'ended') {
          focusDisabledRef.current = true;
          stopAudioFocus();
          return;
        }

        analyser.getByteTimeDomainData(samples);
        let sumSq = 0;
        // Stride-2 RMS sampling halves inner audio loop cost with zero speech-band loss
        for (let i = 0; i < samples.length; i += 2) {
          const norm = (samples[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / (samples.length >> 1));
        lastAudioSampleAtRef.current = now;
        if (rms > 0.0005) {
          lastNonFlatAudioAtRef.current = now;
        }

        // Adaptive background floor: tracks quiet room / crowd murmur slowly
        if (rms < noiseFloorRef.current * 1.75) {
          noiseFloorRef.current = Math.max(0.004, noiseFloorRef.current * 0.9 + rms * 0.1);
        } else {
          noiseFloorRef.current = Math.min(0.08, noiseFloorRef.current * 0.992 + rms * 0.008);
        }

        const threshold = getGateThreshold(prefsRef.current.focusRange, noiseFloorRef.current);
        const isHot = threshold === 0 ? rms > 0.01 : rms >= threshold;

        if (isHot) {
          recentCloseSpeechAtRef.current = now;
          recentPeakRmsRef.current = Math.max(rms, recentPeakRmsRef.current * 0.92);
        } else if (now - recentCloseSpeechAtRef.current > 2600) {
          recentPeakRmsRef.current = 0;
        }

        // Only update visual meter when the Voice Sheet is open (zero background React renders)
        if (isOpenRef.current) {
          const scaled = Math.min(100, Math.round((rms / 0.14) * 100));
          if (Math.abs(scaled - micMeterRef.current) >= 4) {
            micMeterRef.current = scaled;
            setMicMeter(scaled);
          }
        }
        if (isHot !== voiceHotRef.current) {
          voiceHotRef.current = isHot;
          setVoiceHot(isHot);
        }
      }, pollMs);
    } catch {
      // Permission or exclusive-mic unsupported — gracefully run STT without WebAudio gate
      stopAudioFocus();
    }
  }, [stopAudioFocus]);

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
    setPttHeld(false);
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    const active = recRef.current;
    recRef.current = null;
    if (active) {
      active.onstart = null;
      active.onresult = null;
      active.onerror = null;
      active.onend = null;
      try { active.stop(); } catch {}
      try { active.abort(); } catch {}
    }
    stopAudioFocus();
    void releaseWakeLock();
  }, [releaseWakeLock, stopAudioFocus]);

  const handleFinalTranscript = useCallback((alternatives: SttAlternative[]) => {
    const primaryText = (alternatives[0]?.transcript || '').trim();
    if (!primaryText) return;

    const now = Date.now();
    // Ignore speaker-to-mic self-echo while TTS confirmation is playing (+ short tail)
    if (now < selfSpeakUntilRef.current) return;

    const p = propsRef.current;
    const prefs = prefsRef.current;

    const parsed = pickBestVoiceAlternative(alternatives, { requireWakeWord: false });
    const text = parsed.transcript.trim() || primaryText;
    const confidence = parsed.confidence ?? alternatives[0]?.confidence;
    const cmd = parsed.cmd;

    // 1) Close-Voice Gate check (isolates user near mic/earbud from distant crowd noise).
    // If mobile Chrome suspended the AudioContext or muted the parallel mic track while STT is running,
    // gracefully bypass the energy gate instead of silently locking out every command after ball #1.
    const audioCtx = focusAudioCtxRef.current;
    if (audioCtx && audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }
    const focusTrack = focusStreamRef.current?.getAudioTracks?.()[0];
    const focusHealthy =
      focusEngineActiveRef.current &&
      audioCtx?.state === 'running' &&
      (!focusTrack || focusTrack.readyState === 'live') &&
      now - lastAudioSampleAtRef.current < 1500 &&
      now - lastNonFlatAudioAtRef.current < 4500;
    const gateActive = focusHealthy && prefs.listenMode === 'focus' && prefs.focusRange !== 'wide';
    const currentThreshold = getGateThreshold(prefs.focusRange, noiseFloorRef.current);
    const passedCloseVoice =
      !gateActive ||
      (now - recentCloseSpeechAtRef.current <= 2800 && recentPeakRmsRef.current >= currentThreshold);

    if (!passedCloseVoice && cmd.type !== 'undo') {
      setLastAction(`Distant voice ignored: "${primaryText}"`);
      pushLog(primaryText, 'Too far / background', false);
      return;
    }

    // 2) Confidence floor (gentler when close-voice energy gate confirmed user spoke close)
    const minConfidence = gateActive ? 0.25 : 0.4;
    if (typeof confidence === 'number' && confidence > 0 && confidence < minConfidence && cmd.type === 'unknown') {
      pushLog(primaryText, `Low conf (${Math.round(confidence * 100)}%)`, false);
      return;
    }

    const feedback = (tone: 'ok' | 'boundary' | 'wicket' | 'undo' | 'warn', spoken?: string) => {
      if (prefs.beeps) playVoiceTone(tone);
      if (prefs.speakBack && spoken) {
        selfSpeakUntilRef.current = Date.now() + 900;
        speakVoiceFeedback(spoken, prefs.lang, () => {
          selfSpeakUntilRef.current = Math.min(selfSpeakUntilRef.current, Date.now() + 200);
        });
      }
    };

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
      const matched =
        alternatives.map((a) => findMatchingPlayer(a.transcript, p.eligibleBatters)).find(Boolean) || null;
      if (matched) {
        p.onPickBatter(matched);
        setLastAction(`Batter: ${matched}`);
        pushLog(text, `Selected ${matched}`, true);
        feedback('ok', `${matched}`);
        return;
      }
      setLastAction(`Pick batter (say name or "skip"): ${primaryText}`);
      pushLog(primaryText, 'Waiting for batter name', false);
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
      const matched =
        alternatives.map((a) => findMatchingPlayer(a.transcript, p.eligibleBowlers)).find(Boolean) || null;
      if (matched) {
        p.onPickBowler(matched);
        setLastAction(`Bowler: ${matched}`);
        pushLog(text, `Bowler: ${matched}`, true);
        feedback('ok', `${matched}`);
        return;
      }
      setLastAction(`Pick bowler (say name or "skip"): ${primaryText}`);
      pushLog(primaryText, 'Waiting for bowler name', false);
      feedback('warn');
      return;
    }

    if (p.matchOver) {
      setLastAction('Match already finished');
      pushLog(primaryText, 'Match over', false);
      return;
    }

    // Cooldown against duplicate final emissions & rapid echo (undo always bypasses!)
    const sig = cmd.type === 'unknown' ? `u:${text.toLowerCase()}` : `${cmd.type}:${cmd.label}`;
    if (lastCmdRef.current.sig === sig && now - lastCmdRef.current.at < 950) {
      return;
    }
    const isScoringEvent =
      cmd.type === 'run' ||
      cmd.type === 'wide' ||
      cmd.type === 'noball' ||
      cmd.type === 'bye' ||
      cmd.type === 'legbye' ||
      cmd.type === 'wicket';
    if (isScoringEvent && prefs.listenMode !== 'ptt' && now - lastDeliveryAtRef.current < 1000) {
      setLastAction(`Cooldown: "${text}"`);
      pushLog(text, 'Cooldown (1s)', false);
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
      feedback('ok', 'Swap');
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
      const spoken =
        cmd.runs === 6 ? 'Six' : cmd.runs === 4 ? 'Four' : cmd.runs === 0 ? 'Dot' : `${cmd.runs}`;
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
      feedback(
        dismissal ? 'wicket' : 'ok',
        dismissal ? cmd.label : cmd.extraRuns > 0 ? `Wide ${cmd.extraRuns}` : 'Wide',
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
      feedback(
        dismissal ? 'wicket' : 'ok',
        dismissal ? cmd.label : cmd.batRuns > 0 ? `No ball ${cmd.batRuns}` : 'No ball',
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
      feedback('ok', `Bye ${cmd.extraRuns}`);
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
      feedback('ok', `Leg bye ${cmd.extraRuns}`);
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
      feedback('wicket', effectiveKind === 'retired_hurt' ? 'Retired hurt' : `${cmd.label}`);
      return;
    }

    setLastAction(`Ignored: "${primaryText}"`);
    pushLog(primaryText, cmd.type === 'unknown' && cmd.reason === 'negated' ? 'Blocked (not/drop)' : 'Not a command', false);
  }, [pushLog]);

  const startSession = useCallback(() => {
    if (typeof window === 'undefined') return;
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setSupported(false);
      setError('Use Chrome / Edge / Android Chrome for Hands-Free Voice Scoring.');
      return;
    }

    if (prefsRef.current.listenMode === 'focus' && prefsRef.current.focusRange !== 'wide') {
      void startAudioFocus();
    }

    // Detach and abort any stale SpeechRecognition instance before spawning a fresh one
    const prevRec = recRef.current;
    recRef.current = null;
    if (prevRec) {
      prevRec.onstart = null;
      prevRec.onresult = null;
      prevRec.onerror = null;
      prevRec.onend = null;
      try { prevRec.abort(); } catch {}
    }

    try {
      const rec: SpeechRecognitionLike = new SR();
      rec.lang = prefsRef.current.lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 5;

      rec.onstart = () => {
        if (recRef.current !== rec) return;
        restartFailStreakRef.current = 0;
        setError('');
        setListening(true);
      };

      rec.onresult = (event: any) => {
        if (recRef.current !== rec) return;
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const alts: SttAlternative[] = [];
          for (let j = 0; j < res.length; j++) {
            const alt = res[j];
            const tr = String(alt?.transcript || '').trim();
            if (tr) {
              alts.push({
                transcript: tr,
                confidence: typeof alt?.confidence === 'number' ? alt.confidence : undefined,
              });
            }
          }
          if (alts.length === 0) continue;

          if (res.isFinal) {
            setInterimText('');
            handleFinalTranscript(alts);
          } else {
            interim += `${alts[0].transcript} `;
          }
        }
        if (interim.trim()) setInterimText(interim.trim());
      };

      rec.onerror = (event: any) => {
        if (recRef.current !== rec) return;
        const code = String(event?.error || '');
        if (code === 'no-speech' || code === 'aborted') return;
        // Exclusive-mic fallback on some Android OEMs: free getUserMedia stream and retry STT cleanly
        if (code === 'audio-capture' && focusEngineActiveRef.current) {
          focusDisabledRef.current = true;
          stopAudioFocus();
          if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
          restartTimerRef.current = setTimeout(() => {
            if (listeningRef.current) startSession();
          }, 250);
          return;
        }
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setError('Mic permission blocked. Allow microphone access in browser settings.');
          stopListening();
          return;
        }
        if (code === 'network') {
          restartFailStreakRef.current += 1;
          setError('Voice recognition needs internet connection.');
        } else {
          restartFailStreakRef.current += 1;
          setError(`Mic status: ${code}`);
        }
      };

      rec.onend = () => {
        if (recRef.current !== rec) return;
        recRef.current = null;
        if (!listeningRef.current || prefsRef.current.listenMode === 'ptt') {
          listeningRef.current = false;
          setListening(false);
          setPttHeld(false);
          stopAudioFocus();
          return;
        }
        const delayMs = Math.min(1800, 240 * Math.pow(2, Math.min(3, restartFailStreakRef.current)));
        if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
        restartTimerRef.current = setTimeout(() => {
          if (listeningRef.current) startSession();
        }, delayMs);
      };

      recRef.current = rec;
      rec.start();
    } catch (e: any) {
      const msg = String(e?.message || '');
      const name = String(e?.name || '');
      if (listeningRef.current && (name === 'InvalidStateError' || /already started/i.test(msg))) {
        if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
        restartTimerRef.current = setTimeout(() => {
          if (listeningRef.current) startSession();
        }, 350);
        return;
      }
      setError(msg || 'Could not start microphone.');
      stopListening();
    }
  }, [handleFinalTranscript, startAudioFocus, stopAudioFocus, stopListening]);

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
    pttTimerRef.current = setTimeout(() => {
      pttTimerRef.current = null;
      stopListening();
    }, 600);
  }, [stopListening]);

  // Switch recognition language live if changed while listening
  useEffect(() => {
    if (!listeningRef.current) return;
    try { recRef.current?.stop(); } catch {}
  }, [lang]);

  // Dynamically start/stop audio focus gate when switching focusRange live
  useEffect(() => {
    if (!listening || listenMode !== 'focus' || focusRange === 'wide') {
      stopAudioFocus();
      return;
    }
    void startAudioFocus();
  }, [listening, listenMode, focusRange, startAudioFocus, stopAudioFocus]);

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
      if (pttTimerRef.current) clearTimeout(pttTimerRef.current);
      const active = recRef.current;
      recRef.current = null;
      if (active) {
        active.onstart = null;
        active.onresult = null;
        active.onerror = null;
        active.onend = null;
        try { active.abort(); } catch {}
      }
      stopAudioFocus();
      void releaseWakeLock();
    };
  }, [releaseWakeLock, stopAudioFocus]);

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
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 transition-transform ${
                    voiceHot
                      ? 'bg-[var(--gc-green)] scale-125'
                      : 'bg-[var(--gc-green)] animate-pulse'
                  }`}
                />
                <div className="min-w-0">
                  <p className="text-[12px] font-bold text-[var(--gc-green-ink)] leading-tight">
                    {props.batterPrompt
                      ? 'Say batter name or "skip"'
                      : props.bowlerPrompt
                      ? 'Say bowler name or "skip"'
                      : focusEngineActive && focusRange !== 'wide'
                      ? 'Close-Voice Focus ON · Seedha bolo'
                      : 'Direct Voice ON · Seedha bolo'}
                  </p>
                  <p className="text-[11.5px] text-[var(--gc-text-2)] truncate">
                    {interimText || lastAction || 'Say "Six", "Four", "One", "Dot", "Wide", "Out"'}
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
                  Bina kisi prefix ke seedha bolo (&quot;Six&quot;, &quot;Four&quot;, &quot;Out&quot;) · Earbud close-voice noise focus ON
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

            {/* Mode Switcher — No prefix required! */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--gc-text-3)]">
                <span>Mic Mode</span>
                <span className="text-[var(--gc-green-ink)] normal-case font-semibold">
                  {listenMode === 'focus' ? 'No prefix · Close voice lock' : '0% background triggers'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {(
                  [
                    { id: 'focus', label: 'Close-Voice Focus', sub: 'Seedha "Six", "Four"' },
                    { id: 'ptt', label: 'Hold-to-Talk', sub: 'Button daba ke bolo' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      stopListening();
                      setListenMode(m.id);
                    }}
                    className={`min-h-[46px] rounded-xl border px-2.5 py-1.5 flex flex-col items-center justify-center cursor-pointer transition-colors ${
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

            {/* Close-Voice Isolation Strength (Earbud Call-Style Noise Cancel) */}
            {listenMode === 'focus' && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--gc-text-3)]">
                  <span>Voice Isolation (ANC Gate)</span>
                  <span className="text-[var(--gc-text-2)] normal-case font-medium">
                    {focusRange === 'close'
                      ? 'Sirf paas wali aawaz'
                      : focusRange === 'balanced'
                      ? 'Normal distance'
                      : 'All range'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[11.5px]">
                  {(
                    [
                      { id: 'close', label: 'Close Only', sub: 'Earbud / Near' },
                      { id: 'balanced', label: 'Balanced', sub: '1–2m range' },
                      { id: 'wide', label: 'Wide', sub: 'Quiet ground' },
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setFocusRange(r.id)}
                      className={`min-h-[40px] rounded-xl border px-2 py-1 flex flex-col items-center justify-center cursor-pointer transition-colors ${
                        focusRange === r.id
                          ? 'border-[var(--gc-green)]/70 bg-[var(--gc-green-tint)] text-[var(--gc-green-ink)] font-bold'
                          : 'border-[var(--gc-border)] bg-[var(--gc-raised)] text-[var(--gc-text-2)] font-semibold'
                      }`}
                    >
                      <span>{r.label}</span>
                      <span className="text-[10px] opacity-75 font-normal">{r.sub}</span>
                    </button>
                  ))}
                </div>
                {listening && focusEngineActive && (
                  <div className="flex items-center gap-2 pt-0.5">
                    <div className="flex-1 h-1.5 rounded-full bg-[var(--gc-raised)] overflow-hidden">
                      <div
                        className={`h-full transition-all duration-100 ${
                          voiceHot ? 'bg-[var(--gc-green)]' : 'bg-[var(--gc-text-3)]/50'
                        }`}
                        style={{ width: `${Math.max(4, micMeter)}%` }}
                      />
                    </div>
                    <span className={`text-[10.5px] font-semibold shrink-0 ${voiceHot ? 'text-[var(--gc-green-ink)]' : 'text-[var(--gc-text-3)]'}`}>
                      {voiceHot ? 'Close Voice Locked' : 'Background Filtered'}
                    </span>
                  </div>
                )}
              </div>
            )}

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
                    <span>Start Close-Voice Mic</span>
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
                    ? 'Seedha bol: "Six", "Four", "One", "Dot", "Wide", "Out"'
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
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--gc-text-3)]">Bolne wale commands (No prefix)</p>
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
                Browser call-style Noise Suppression + Speech-Band Close-Voice Gate (300Hz–3.4kHz) ON hai: sirf mic/earbud ke paas bolne wali aawaz accept hoti hai, door ka shor / &quot;not out&quot; / &quot;catch drop&quot; / &quot;score kya hua&quot; auto-ignore hota hai.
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
