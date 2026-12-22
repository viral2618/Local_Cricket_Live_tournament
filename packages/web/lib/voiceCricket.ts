import type { DismissalKind } from './scoring';

export type VoiceCommand =
  | { type: 'run'; runs: 0 | 1 | 2 | 3 | 4 | 6; label: string }
  | { type: 'wide'; extraRuns: number; label: string; dismissal?: DismissalKind }
  | { type: 'noball'; label: string; batRuns: number; dismissal?: DismissalKind }
  | { type: 'bye'; extraRuns: number; label: string }
  | { type: 'legbye'; extraRuns: number; label: string }
  | { type: 'wicket'; kind: DismissalKind; label: string }
  | { type: 'undo'; label: string }
  | { type: 'swap_strike'; label: string }
  | { type: 'skip_prompt'; label: string }
  | { type: 'unknown'; raw: string; reason?: string };

export interface VoiceParseOptions {
  requireWakeWord?: boolean;
}

function normalize(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Unique wake-word prefixes (includes real Google en-IN / hi-IN STT variations
 * of "Gullycast" / "Hey Gully"). Avoids generic words like "score", "ball", "ok".
 */
const WAKE_PREFIX_RE =
  /^(?:hey\s+(?:gully|gali|galli|gulli)(?:\s*(?:cast|cost|fast))?|(?:gully|gali|galli|gulli)\s*(?:cast|cost|fast|score|mark)|score\s+(?:gully|gali|galli))\b[\s,:-]*/i;
const WAKE_PREFIX_HI_RE = /^(?:हे\s+गली|गली\s*कास्ट|गली\s+स्कोर|गल्ली\s*कास्ट)\s*/;

/** Words indicating negation / retraction / dropped catch so we NEVER record a false event. */
const NEGATION_RE =
  /\b(not|no|nahi|nahin|na|mat|dont|don't|drop|dropped|miss|missed|safe|cancel|wrong|wait|ruko|ruk|never|nope)\b/i;
const NEGATION_HI_RE = /नहीं|नही|मत|ड्रॉप|छूट|छुटा|सेफ|रुको|गलत/;

/** Exact "no ball" is valid even though it starts with "no". */
function hasNegationOutsideNoBall(t: string): boolean {
  const withoutValidPhrases = t
    .replace(/\b(no ball|noball|no bawl|no run|no runs|no wicket)\b/gi, ' ')
    .replace(/नो बॉल|नोबॉल|नो रन/g, ' ');
  return NEGATION_RE.test(withoutValidPhrases) || NEGATION_HI_RE.test(withoutValidPhrases);
}

function parseSmallNumber(t: string, allowZero = true): number | null {
  if (/\b(six|sixer|siks|sicks|chakka|chhakka|chhaka|chhe|che|6)\b/.test(t) || /छक्का|छह|छे|सिक्स/.test(t)) return 6;
  if (/\b(four|fore|boundary|chauka|chaar|char|4)\b/.test(t) || /चौका|चार|फोर/.test(t)) return 4;
  if (/\b(three|triple|teen|tri|3)\b/.test(t) || /तीन|थ्री/.test(t)) return 3;
  if (/\b(two|double|do run|2)\b/.test(t) || /दो|डबल|टू/.test(t)) return 2;
  if (/\b(one|single|ek|1)\b/.test(t) || /एक|सिंगल|वन/.test(t)) return 1;
  if (allowZero && (/\b(zero|dot|khali|shunya|0)\b/.test(t) || /डॉट|जीरो|शून्य|खाली/.test(t))) return 0;
  return null;
}

function parseCompositeDismissal(t: string): DismissalKind | undefined {
  if (/\b(run out|runout|run-out)\b/.test(t) || /रन आउट|रनआउट/.test(t)) return 'run_out';
  if (/\b(stumped|stump out|stumping)\b/.test(t) || /स्टंप/.test(t)) return 'stumped';
  if (/\b(hit wicket)\b/.test(t) || /हिट विकेट/.test(t)) return 'hit_wicket';
  return undefined;
}

/**
 * Parses English + Hinglish + Hindi spoken cricket scoring commands.
 * Designed for noisy turfs: strict wake-word matching, negation/drop-catch rejection,
 * composite extra+dismissal support, and homophone guards ("for"/"to"/"do").
 */
export function parseVoiceCricketCommand(
  rawTranscript: string,
  options: VoiceParseOptions = {},
): VoiceCommand {
  let t = normalize(rawTranscript);
  if (!t) return { type: 'unknown', raw: rawTranscript };

  const words = t.split(' ').filter(Boolean);

  // 1) Direct short Undo: exact 1–2 word command always works ("undo", "galti"),
  //    avoiding casual banter like "are bhai galti ho gayi".
  const isUndoWords =
    /\b(undo|undo ball|undo last|revert|galti|wapas|waapas|pichli ball)\b/.test(t) ||
    /अंडू|गलती|वापस|रद्द/.test(t);
  if (isUndoWords && words.length <= 2) {
    return { type: 'undo', label: 'Undo last ball' };
  }

  // 2) Wake-word shield for noisy turfs: blocks casual "score kya hua 6?", "ball 3", etc.
  if (options.requireWakeWord) {
    const matchedEn = WAKE_PREFIX_RE.exec(t);
    const matchedHi = !matchedEn ? WAKE_PREFIX_HI_RE.exec(t) : null;
    if (!matchedEn && !matchedHi) {
      return { type: 'unknown', raw: rawTranscript, reason: 'no_wake_word' };
    }
    t = t.slice((matchedEn?.[0] || matchedHi?.[0] || '').length).trim();
    if (!t) return { type: 'unknown', raw: rawTranscript, reason: 'empty_after_wake' };

    // Undo after wake word (e.g. "Gullycast undo", "Hey Gully galti")
    if (
      /\b(undo|revert|galti|wapas|waapas|last ball|pichli ball)\b/.test(t) ||
      /अंडू|गलती|वापस|रद्द/.test(t)
    ) {
      return { type: 'undo', label: 'Undo last ball' };
    }

    // Reject long conversational sentences after the wake phrase (commands are 1–4 words)
    if (t.split(' ').filter(Boolean).length > 4) {
      return { type: 'unknown', raw: rawTranscript, reason: 'too_long' };
    }
  } else if (isUndoWords && words.length <= 3) {
    return { type: 'undo', label: 'Undo last ball' };
  }

  // 3) Reject question / chatter words ("kya", "kitna", "hua", "bhai", "kab", "hai")
  if (/\b(kya|kitna|kitne|kitni|kab|hua|hui|bachi|bacha|batao|bata)\b/.test(t) || /क्या|कितना|कितने|बताओ/.test(t)) {
    return { type: 'unknown', raw: rawTranscript, reason: 'question_ignored' };
  }

  // 4) Reject spammy crowd chants like "six six", "four four four", "out out"
  if (/^(six|four|6|4|chakka|chauka|out|wicket)(\s+\1)+$/.test(t)) {
    return { type: 'unknown', raw: rawTranscript, reason: 'chant_ignored' };
  }

  // 5) Negation & drop-catch guard (NEVER score "not out", "catch drop", "nahi four", "not wide")
  if (/\b(no wicket)\b/.test(t)) {
    return { type: 'unknown', raw: rawTranscript, reason: 'negated' };
  }
  if (hasNegationOutsideNoBall(t)) {
    return { type: 'unknown', raw: rawTranscript, reason: 'negated' };
  }

  // 6) Skip batter / bowler prompt hands-free
  if (/\b(skip|next|aage|continue|pass)\b/.test(t) || /स्किप|अगला|आगे/.test(t)) {
    return { type: 'skip_prompt', label: 'Skip prompt' };
  }

  // 7) Swap strike
  if (/\b(swap|swap strike|change strike|strike change)\b/.test(t) || /स्ट्राइक बदल|स्वैप/.test(t)) {
    return { type: 'swap_strike', label: 'Swap strike' };
  }

  // 8) Extras — Wide (supports "wide", "wide plus 2", "wide 4", "wide stumped", "wide run out")
  if (/\b(wide|wide ball|waid|vaid|wd|white ball)\b/.test(t) || /वाइड|वाइट/.test(t)) {
    const dismissal = parseCompositeDismissal(t);
    const cleaned = t.replace(/\b(wide|wide ball|waid|vaid|wd|white ball|plus)\b/g, ' ').trim();
    // "wide one" without "plus" usually means plain 1-run wide — avoid double counting!
    const hasPlus = /\bplus\b|\+/.test(t);
    let extraRuns = 0;
    const n = parseSmallNumber(cleaned, false);
    if (n !== null && n > 0) {
      if (n === 1 && !hasPlus) extraRuns = 0;
      else extraRuns = Math.min(4, n);
    }
    return {
      type: 'wide',
      extraRuns,
      dismissal,
      label: dismissal
        ? `Wide + ${dismissal === 'run_out' ? 'Run Out' : 'Stumped'}`
        : extraRuns > 0
        ? `Wide +${extraRuns}`
        : 'Wide ball',
    };
  }

  // 9) Extras — No Ball (supports "no ball", "no ball 4", "no ball six", "no ball run out")
  if (/\b(no ball|noball|no bawl|nb|overstep|free hit ball|freehit ball)\b/.test(t) || /नो बॉल|नोबॉल/.test(t)) {
    const dismissal = parseCompositeDismissal(t);
    const cleaned = t
      .replace(/\b(no ball|noball|no bawl|nb|overstep|free hit ball|freehit ball|plus)\b/g, ' ')
      .trim();
    const n = parseSmallNumber(cleaned, true);
    const batRuns = n !== null && n > 0 ? Math.min(6, n) : 0;
    return {
      type: 'noball',
      batRuns,
      dismissal: dismissal === 'run_out' || dismissal === 'hit_wicket' ? dismissal : undefined,
      label: dismissal === 'run_out'
        ? 'No Ball + Run Out'
        : batRuns > 0
        ? `No Ball +${batRuns}`
        : 'No Ball',
    };
  }

  // 10) Extras — Leg Bye (must come before Bye)
  if (/\b(leg bye|legbye|leg by|legby|lb)\b/.test(t) || /लेग बाय|लेगबाई/.test(t)) {
    const n = parseSmallNumber(t.replace(/\b(leg bye|legbye|leg by|legby|lb)\b/g, ' '), false);
    const extraRuns = n !== null && n > 0 ? Math.min(4, n) : 1;
    return { type: 'legbye', extraRuns, label: `Leg Bye ${extraRuns}` };
  }

  // 11) Extras — Bye
  if (/\b(bye|byes)\b/.test(t) || /(^|\s)बाय(\s|$)/.test(t)) {
    const n = parseSmallNumber(t.replace(/\b(bye|byes)\b/g, ' '), false);
    const extraRuns = n !== null && n > 0 ? Math.min(4, n) : 1;
    return { type: 'bye', extraRuns, label: `Bye ${extraRuns}` };
  }

  // 12) Wickets — specific dismissal modes first
  if (/\b(run out|runout|run-out)\b/.test(t) || /रन आउट|रनआउट/.test(t)) {
    return { type: 'wicket', kind: 'run_out', label: 'Run Out' };
  }
  if (/\b(stumped|stump out|stumping)\b/.test(t) || /स्टंप/.test(t)) {
    return { type: 'wicket', kind: 'stumped', label: 'Stumped' };
  }
  if (/\b(bowled|clean bowled|bold|bould)\b/.test(t) || /बोल्ड/.test(t)) {
    return { type: 'wicket', kind: 'bowled', label: 'Bowled' };
  }
  if (/\b(lbw|leg before)\b/.test(t) || /एलबीडब्ल्यू/.test(t)) {
    return { type: 'wicket', kind: 'lbw', label: 'LBW' };
  }
  if (/\b(hit wicket)\b/.test(t) || /हिट विकेट/.test(t)) {
    return { type: 'wicket', kind: 'hit_wicket', label: 'Hit Wicket' };
  }
  if (/\b(retired hurt|retire hurt)\b/.test(t)) {
    return { type: 'wicket', kind: 'retired_hurt', label: 'Retired Hurt' };
  }
  if (
    /\b(catch out|caught|catch|wicket|out|gone|howzat|aaut|aut)\b/.test(t) ||
    /कैच|विकेट|आउट/.test(t)
  ) {
    const isCatch = /\b(catch|caught)\b/.test(t) || /कैच/.test(t);
    return { type: 'wicket', kind: 'caught', label: isCatch ? 'Catch Out' : 'Wicket (Out)' };
  }

  // 13) Dot ball / No run
  if (/\b(no run|no runs|dot ball|dot|dart|zero|khali|shunya|0)\b/.test(t) || /डॉट|नो रन|खाली|शून्य|जीरो/.test(t)) {
    return { type: 'run', runs: 0, label: 'Dot Ball (0)' };
  }

  // 14) Scoring shots (strict homophone guards so "for"/"to"/"do" inside phrases don't misfire)
  if (/\b(six|sixer|maximum|chakka|chhakka|chhaka|chhe|che|siks|sicks|6)\b/.test(t) || /छक्का|छह|छे|सिक्स/.test(t)) {
    return { type: 'run', runs: 6, label: 'SIX! (6)' };
  }
  if (/\b(four|fore|boundary|chauka|chaar|char|4)\b/.test(t) || /चौका|चार|फोर/.test(t) || t === 'for') {
    return { type: 'run', runs: 4, label: 'FOUR! (4)' };
  }
  if (/\b(three|triple|teen|tri|3)\b/.test(t) || /तीन|थ्री/.test(t)) {
    return { type: 'run', runs: 3, label: '3 Runs' };
  }
  if (/\b(two|double|do run|do runs|2)\b/.test(t) || /दो|डबल|टू/.test(t) || t === 'to' || t === 'too' || t === 'do') {
    return { type: 'run', runs: 2, label: '2 Runs' };
  }
  if (/\b(one|single|ek|1)\b/.test(t) || /एक|सिंगल|वन/.test(t) || t === 'won') {
    return { type: 'run', runs: 1, label: '1 Run' };
  }

  return { type: 'unknown', raw: rawTranscript };
}

/** Plays crisp zero-dependency confirmation chimes using Web Audio API. */
export function playVoiceTone(kind: 'ok' | 'boundary' | 'wicket' | 'undo' | 'warn') {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const playBeep = (freq: number, start: number, dur: number, vol = 0.14, type: OscillatorType = 'sine') => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime + start);
      gain.gain.setValueAtTime(vol, ctx.currentTime + start);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + start);
      osc.stop(ctx.currentTime + start + dur);
    };

    if (kind === 'ok') {
      playBeep(720, 0, 0.09, 0.11);
    } else if (kind === 'boundary') {
      playBeep(660, 0, 0.08, 0.13);
      playBeep(880, 0.09, 0.14, 0.15);
    } else if (kind === 'wicket') {
      playBeep(440, 0, 0.12, 0.16, 'triangle');
      playBeep(280, 0.13, 0.22, 0.18, 'triangle');
    } else if (kind === 'undo') {
      playBeep(520, 0, 0.08, 0.12);
      playBeep(390, 0.09, 0.1, 0.12);
    } else {
      playBeep(240, 0, 0.16, 0.09, 'square');
    }

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Audio playback blocked or unavailable
  }
}

/** Short spoken earbud confirmation via browser speechSynthesis (₹0, offline). */
export function speakVoiceFeedback(text: string, lang: 'en-IN' | 'hi-IN', onSpeakEnd?: () => void) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 1.15;
    u.volume = 1;
    if (onSpeakEnd) {
      u.onend = onSpeakEnd;
      u.onerror = onSpeakEnd;
    }
    window.speechSynthesis.speak(u);
  } catch {
    onSpeakEnd?.();
  }
}
