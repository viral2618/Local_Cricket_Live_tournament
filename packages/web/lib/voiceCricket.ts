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
  /** Optional legacy flag; defaults to false (direct no-prefix commands). */
  requireWakeWord?: boolean;
}

export interface SttAlternative {
  transcript: string;
  confidence?: number;
}

const CLEAN_PUNCT_RE = /[^\p{L}\p{M}\p{N}\s-]/gu;
const MULTI_SPACE_RE = /\s+/g;

function normalize(input: string): string {
  return input
    .toLowerCase()
    .replace(CLEAN_PUNCT_RE, ' ')
    .replace(MULTI_SPACE_RE, ' ')
    .trim();
}

/**
 * Optional wake-word & casual filler prefixes (stripped cleanly if spoken,
 * NEVER required so user can just say "Six", "Four", "Wide", etc. directly).
 */
const OPTIONAL_WAKE_RE =
  /^(?:(?:hey|hi|ok|okay|yo|hello|bhai|sir|score)\s+)?(?:(?:gully|gali|galli|gulli|galley|golly)\s*(?:cast|cost|fast|score|mark)?|(?:hey|ok|okay)\s+(?:gully|gali|galli|score))\b[\s,:-]*/i;
const OPTIONAL_WAKE_HI_RE =
  /^(?:(?:हे|ओके|भाई|सर)\s+)?(?:गली\s*कास्ट|गली\s+स्कोर|गल्ली\s*कास्ट|हे\s+गली)\s*/;

const OPTIONAL_FILLER_RE = /^(?:ok|okay|hey|bhai|sir|please|score|ball|it's|its|that's|thats)\s+/i;

/** Words indicating negation / retraction / dropped catch so we NEVER record a false event. */
const NEGATION_RE =
  /\b(not|no|nahi|nahin|na|mat|dont|don't|drop|dropped|miss|missed|safe|cancel|wrong|wait|ruko|ruk|never|nope)\b/i;
const NEGATION_HI_RE = /नहीं|नही|मत|ड्रॉप|छूट|छुटा|सेफ|रुको|गलत/;
const VALID_NO_PHRASES_EN_RE = /\b(no ball|noball|no bawl|no run|no runs|no wicket)\b/gi;
const VALID_NO_PHRASES_HI_RE = /नो बॉल|नोबॉल|नो रन/g;

const QUESTION_EN_RE =
  /\b(kya|kitna|kitne|kitni|kab|hua|hui|bachi|bacha|batao|bata|kaise|kyun|kahan|match|baje|over)\b/;
const QUESTION_HI_RE = /क्या|कितना|कितने|बताओ|कैसे|कब/;
const CHANT_RE = /^(six|four|6|4|chakka|chauka|out|wicket)(\s+\1)+$/;

const UNDO_EN_RE = /\b(undo|undo ball|undo last|revert|galti|wapas|waapas|pichli ball|last ball)\b/;
const UNDO_HI_RE = /अंडू|गलती|वापस|रद्द/;
const SKIP_EN_RE = /\b(skip|next|aage|continue|pass)\b/;
const SKIP_HI_RE = /स्किप|अगला|आगे/;
const SWAP_EN_RE = /\b(swap|swap strike|change strike|strike change)\b/;
const SWAP_HI_RE = /स्ट्राइक बदल|स्वैप/;

const WIDE_EN_RE = /\b(wide|wide ball|waid|vaid|wd|white ball|white)\b/;
const WIDE_HI_RE = /वाइड|वाइट/;
const WIDE_CLEAN_RE = /\b(wide|wide ball|waid|vaid|wd|white ball|white|plus)\b/g;

const NOBALL_EN_RE = /\b(no ball|noball|no bawl|nb|overstep|free hit ball|freehit ball)\b/;
const NOBALL_HI_RE = /नो बॉल|नोबॉल/;
const NOBALL_CLEAN_RE = /\b(no ball|noball|no bawl|nb|overstep|free hit ball|freehit ball|plus)\b/g;

const LEGBYE_EN_RE = /\b(leg bye|legbye|leg by|legby|lb)\b/;
const LEGBYE_HI_RE = /लेग बाय|लेगबाई/;
const LEGBYE_CLEAN_RE = /\b(leg bye|legbye|leg by|legby|lb)\b/g;

const BYE_EN_RE = /\b(bye|byes)\b/;
const BYE_HI_RE = /(^|\s)बाय(\s|$)/;
const BYE_CLEAN_RE = /\b(bye|byes)\b/g;

const NUM_6_EN_RE = /\b(six|sixer|maximum|siks|sicks|cix|sics|sixx|chakka|chhakka|chhaka|chhe|che|6)\b/;
const NUM_6_HI_RE = /छक्का|छह|छे|सिक्स/;
const NUM_6_HOMO_RE = /\b(sex|sick|sax|fix)\b/;
const NUM_4_EN_RE = /\b(four|fore|boundary|chauka|chaar|char|4)\b/;
const NUM_4_HI_RE = /चौका|चार|फोर/;
const NUM_3_EN_RE = /\b(three|triple|teen|tri|3)\b/;
const NUM_3_HI_RE = /तीन|थ्री/;
const NUM_2_EN_RE = /\b(two|double|do run|do runs|2)\b/;
const NUM_2_HI_RE = /दो|डबल|टू/;
const NUM_1_EN_RE = /\b(one|single|ek|1)\b/;
const NUM_1_HI_RE = /एक|सिंगल|वन/;
const NUM_0_EN_RE = /\b(no run|no runs|dot ball|dot|dart|zero|khali|shunya|0)\b/;
const NUM_0_HI_RE = /डॉट|नो रन|खाली|शून्य|जीरो/;

/** O(1) fast-path lookup for 90% of single-word direct calls. */
const FAST_EXACT_COMMANDS: Record<string, VoiceCommand> = {
  dot: { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  zero: { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  khali: { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  '0': { type: 'run', runs: 0, label: 'Dot Ball (0)' },
  one: { type: 'run', runs: 1, label: '1 Run' },
  single: { type: 'run', runs: 1, label: '1 Run' },
  ek: { type: 'run', runs: 1, label: '1 Run' },
  won: { type: 'run', runs: 1, label: '1 Run' },
  '1': { type: 'run', runs: 1, label: '1 Run' },
  two: { type: 'run', runs: 2, label: '2 Runs' },
  double: { type: 'run', runs: 2, label: '2 Runs' },
  to: { type: 'run', runs: 2, label: '2 Runs' },
  too: { type: 'run', runs: 2, label: '2 Runs' },
  do: { type: 'run', runs: 2, label: '2 Runs' },
  '2': { type: 'run', runs: 2, label: '2 Runs' },
  three: { type: 'run', runs: 3, label: '3 Runs' },
  triple: { type: 'run', runs: 3, label: '3 Runs' },
  teen: { type: 'run', runs: 3, label: '3 Runs' },
  free: { type: 'run', runs: 3, label: '3 Runs' },
  '3': { type: 'run', runs: 3, label: '3 Runs' },
  four: { type: 'run', runs: 4, label: 'FOUR! (4)' },
  fore: { type: 'run', runs: 4, label: 'FOUR! (4)' },
  for: { type: 'run', runs: 4, label: 'FOUR! (4)' },
  chauka: { type: 'run', runs: 4, label: 'FOUR! (4)' },
  '4': { type: 'run', runs: 4, label: 'FOUR! (4)' },
  six: { type: 'run', runs: 6, label: 'SIX! (6)' },
  sixer: { type: 'run', runs: 6, label: 'SIX! (6)' },
  chakka: { type: 'run', runs: 6, label: 'SIX! (6)' },
  chhakka: { type: 'run', runs: 6, label: 'SIX! (6)' },
  sick: { type: 'run', runs: 6, label: 'SIX! (6)' },
  sex: { type: 'run', runs: 6, label: 'SIX! (6)' },
  siks: { type: 'run', runs: 6, label: 'SIX! (6)' },
  sicks: { type: 'run', runs: 6, label: 'SIX! (6)' },
  '6': { type: 'run', runs: 6, label: 'SIX! (6)' },
  wide: { type: 'wide', extraRuns: 0, label: 'Wide ball' },
  wd: { type: 'wide', extraRuns: 0, label: 'Wide ball' },
  noball: { type: 'noball', batRuns: 0, label: 'No Ball' },
  nb: { type: 'noball', batRuns: 0, label: 'No Ball' },
  bye: { type: 'bye', extraRuns: 1, label: 'Bye 1' },
  legbye: { type: 'legbye', extraRuns: 1, label: 'Leg Bye 1' },
  lb: { type: 'legbye', extraRuns: 1, label: 'Leg Bye 1' },
  out: { type: 'wicket', kind: 'caught', label: 'Wicket (Out)' },
  wicket: { type: 'wicket', kind: 'caught', label: 'Wicket (Out)' },
  caught: { type: 'wicket', kind: 'caught', label: 'Catch Out' },
  bowled: { type: 'wicket', kind: 'bowled', label: 'Bowled' },
  lbw: { type: 'wicket', kind: 'lbw', label: 'LBW' },
  stumped: { type: 'wicket', kind: 'stumped', label: 'Stumped' },
  runout: { type: 'wicket', kind: 'run_out', label: 'Run Out' },
  undo: { type: 'undo', label: 'Undo last ball' },
  galti: { type: 'undo', label: 'Undo last ball' },
  skip: { type: 'skip_prompt', label: 'Skip prompt' },
  swap: { type: 'swap_strike', label: 'Swap strike' },
};

/** Exact "no ball" / "no run" is valid even though it starts with "no". */
function hasNegationOutsideNoBall(t: string): boolean {
  const withoutValidPhrases = t
    .replace(VALID_NO_PHRASES_EN_RE, ' ')
    .replace(VALID_NO_PHRASES_HI_RE, ' ');
  return NEGATION_RE.test(withoutValidPhrases) || NEGATION_HI_RE.test(withoutValidPhrases);
}

function parseSmallNumber(t: string, allowZero = true, shortIsolated = false): number | null {
  if (
    NUM_6_EN_RE.test(t) ||
    NUM_6_HI_RE.test(t) ||
    (shortIsolated && NUM_6_HOMO_RE.test(t))
  ) {
    return 6;
  }
  if (NUM_4_EN_RE.test(t) || NUM_4_HI_RE.test(t) || (shortIsolated && t === 'for')) {
    return 4;
  }
  if (NUM_3_EN_RE.test(t) || NUM_3_HI_RE.test(t) || (shortIsolated && t === 'free')) {
    return 3;
  }
  if (
    NUM_2_EN_RE.test(t) ||
    NUM_2_HI_RE.test(t) ||
    (shortIsolated && (t === 'to' || t === 'too' || t === 'do'))
  ) {
    return 2;
  }
  if (NUM_1_EN_RE.test(t) || NUM_1_HI_RE.test(t) || (shortIsolated && t === 'won')) {
    return 1;
  }
  if (allowZero && (NUM_0_EN_RE.test(t) || NUM_0_HI_RE.test(t))) {
    return 0;
  }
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
 * Direct no-prefix commands work out of the box ("Six", "Four", "1", "Wide", "Out"),
 * while optional "Gullycast …" prefixes are stripped cleanly if spoken.
 * Includes O(1) fast-path, negation/drop-catch rejection, chatter filtering, and en-IN homophones.
 */
export function parseVoiceCricketCommand(
  rawTranscript: string,
  options: VoiceParseOptions = {},
): VoiceCommand {
  let t = normalize(rawTranscript);
  if (!t) return { type: 'unknown', raw: rawTranscript };

  // Ultra-fast O(1) path for direct 1-word commands when wake word isn't required
  if (!options.requireWakeWord) {
    const exact = FAST_EXACT_COMMANDS[t];
    if (exact) return exact;
  }

  // 1) Strip optional wake-word or polite filler prefixes ("Gullycast six", "ok four", etc.)
  const wakeEn = OPTIONAL_WAKE_RE.exec(t);
  const wakeHi = !wakeEn ? OPTIONAL_WAKE_HI_RE.exec(t) : null;
  if (wakeEn || wakeHi) {
    t = t.slice((wakeEn?.[0] || wakeHi?.[0] || '').length).trim();
    if (!t) return { type: 'unknown', raw: rawTranscript, reason: 'empty_after_wake' };
    const afterWakeExact = FAST_EXACT_COMMANDS[t];
    if (afterWakeExact) return afterWakeExact;
  } else if (options.requireWakeWord) {
    const words = t.split(' ').filter(Boolean);
    const isShortUndo =
      (UNDO_EN_RE.test(t) || UNDO_HI_RE.test(t)) && words.length <= 2;
    if (!isShortUndo) {
      return { type: 'unknown', raw: rawTranscript, reason: 'no_wake_word' };
    }
  }

  // Strip a single casual filler prefix like "ok six", "it's four", "bhai wide"
  t = t.replace(OPTIONAL_FILLER_RE, '').trim();
  if (!t) return { type: 'unknown', raw: rawTranscript };
  const postFillerExact = FAST_EXACT_COMMANDS[t];
  if (postFillerExact) return postFillerExact;

  const words = t.split(' ').filter(Boolean);
  const isShort = words.length <= 2;

  // 2) Undo command
  if ((UNDO_EN_RE.test(t) || UNDO_HI_RE.test(t)) && words.length <= 3) {
    return { type: 'undo', label: 'Undo last ball' };
  }

  // 3) Reject question / background conversation sentences
  if (QUESTION_EN_RE.test(t) || QUESTION_HI_RE.test(t)) {
    return { type: 'unknown', raw: rawTranscript, reason: 'question_ignored' };
  }
  if (words.length > 4) {
    return { type: 'unknown', raw: rawTranscript, reason: 'too_long' };
  }

  // 4) Reject spammy crowd chants like "six six", "four four four", "out out"
  if (CHANT_RE.test(t)) {
    return { type: 'unknown', raw: rawTranscript, reason: 'chant_ignored' };
  }

  // 5) Negation & drop-catch guard (NEVER score "not out", "catch drop", "nahi four", "not wide")
  if (/\b(no wicket)\b/.test(t) || hasNegationOutsideNoBall(t)) {
    return { type: 'unknown', raw: rawTranscript, reason: 'negated' };
  }

  // 6) Skip batter / bowler prompt hands-free
  if (SKIP_EN_RE.test(t) || SKIP_HI_RE.test(t)) {
    return { type: 'skip_prompt', label: 'Skip prompt' };
  }

  // 7) Swap strike
  if (SWAP_EN_RE.test(t) || SWAP_HI_RE.test(t)) {
    return { type: 'swap_strike', label: 'Swap strike' };
  }

  // 8) Extras — Wide (supports "wide", "wide plus 2", "wide 4", "wide stumped", "wide run out")
  if (WIDE_EN_RE.test(t) || WIDE_HI_RE.test(t)) {
    const dismissal = parseCompositeDismissal(t);
    const cleaned = t.replace(WIDE_CLEAN_RE, ' ').trim();
    const hasPlus = /\bplus\b|\+/.test(t);
    let extraRuns = 0;
    const n = parseSmallNumber(cleaned, false, cleaned.split(' ').filter(Boolean).length <= 1);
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
  if (NOBALL_EN_RE.test(t) || NOBALL_HI_RE.test(t)) {
    const dismissal = parseCompositeDismissal(t);
    const cleaned = t.replace(NOBALL_CLEAN_RE, ' ').trim();
    const n = parseSmallNumber(cleaned, true, cleaned.split(' ').filter(Boolean).length <= 1);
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
  if (LEGBYE_EN_RE.test(t) || LEGBYE_HI_RE.test(t)) {
    const cleaned = t.replace(LEGBYE_CLEAN_RE, ' ').trim();
    const n = parseSmallNumber(cleaned, false, true);
    const extraRuns = n !== null && n > 0 ? Math.min(4, n) : 1;
    return { type: 'legbye', extraRuns, label: `Leg Bye ${extraRuns}` };
  }

  // 11) Extras — Bye
  if (BYE_EN_RE.test(t) || BYE_HI_RE.test(t)) {
    const cleaned = t.replace(BYE_CLEAN_RE, ' ').trim();
    const n = parseSmallNumber(cleaned, false, true);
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
  if (NUM_0_EN_RE.test(t) || NUM_0_HI_RE.test(t)) {
    return { type: 'run', runs: 0, label: 'Dot Ball (0)' };
  }

  // 14) Scoring shots (includes "six runs", "four runs", and en-IN homophones)
  if (NUM_6_EN_RE.test(t) || NUM_6_HI_RE.test(t) || (isShort && NUM_6_HOMO_RE.test(t))) {
    return { type: 'run', runs: 6, label: 'SIX! (6)' };
  }
  if (NUM_4_EN_RE.test(t) || NUM_4_HI_RE.test(t) || (isShort && t === 'for')) {
    return { type: 'run', runs: 4, label: 'FOUR! (4)' };
  }
  if (NUM_3_EN_RE.test(t) || NUM_3_HI_RE.test(t) || (isShort && t === 'free')) {
    return { type: 'run', runs: 3, label: '3 Runs' };
  }
  if (
    NUM_2_EN_RE.test(t) ||
    NUM_2_HI_RE.test(t) ||
    (isShort && (t === 'to' || t === 'too' || t === 'do'))
  ) {
    return { type: 'run', runs: 2, label: '2 Runs' };
  }
  if (NUM_1_EN_RE.test(t) || NUM_1_HI_RE.test(t) || (isShort && t === 'won')) {
    return { type: 'run', runs: 1, label: '1 Run' };
  }

  return { type: 'unknown', raw: rawTranscript };
}

/**
 * Inspects up to N SpeechRecognition alternatives so en-IN homophones (e.g. "sick" -> "six")
 * still resolve cleanly while honoring safety rejections on the top hypothesis.
 */
export function pickBestVoiceAlternative(
  alternatives: SttAlternative[],
  options: VoiceParseOptions = {},
): { transcript: string; confidence?: number; cmd: VoiceCommand } {
  if (!alternatives.length) {
    return { transcript: '', cmd: { type: 'unknown', raw: '' } };
  }

  const primary = alternatives[0];
  const primaryCmd = parseVoiceCricketCommand(primary.transcript, options);
  if (primaryCmd.type !== 'unknown') {
    return { transcript: primary.transcript, confidence: primary.confidence, cmd: primaryCmd };
  }

  // Never bypass an explicit safety rejection via lower alternatives
  if (
    primaryCmd.reason === 'negated' ||
    primaryCmd.reason === 'question_ignored' ||
    primaryCmd.reason === 'chant_ignored'
  ) {
    return { transcript: primary.transcript, confidence: primary.confidence, cmd: primaryCmd };
  }

  for (let i = 1; i < alternatives.length; i++) {
    const alt = alternatives[i];
    const cmd = parseVoiceCricketCommand(alt.transcript, options);
    if (cmd.type !== 'unknown') {
      return {
        transcript: alt.transcript,
        confidence: alt.confidence ?? primary.confidence,
        cmd,
      };
    }
  }

  return { transcript: primary.transcript, confidence: primary.confidence, cmd: primaryCmd };
}

let sharedToneCtx: AudioContext | null = null;

function getToneAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedToneCtx || sharedToneCtx.state === 'closed') {
    sharedToneCtx = new AudioCtx();
  }
  if (sharedToneCtx.state === 'suspended') {
    void sharedToneCtx.resume().catch(() => {});
  }
  return sharedToneCtx;
}

/** Plays crisp zero-dependency confirmation chimes using a single reused AudioContext. */
export function playVoiceTone(kind: 'ok' | 'boundary' | 'wicket' | 'undo' | 'warn') {
  try {
    const ctx = getToneAudioContext();
    if (!ctx) return;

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
  } catch {
    // Audio playback blocked or unavailable
  }
}

/** Short spoken earbud confirmation via browser speechSynthesis (₹0, offline). */
export function speakVoiceFeedback(text: string, lang: 'en-IN' | 'hi-IN', onSpeakEnd?: () => void) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onSpeakEnd?.();
    return;
  }
  let finished = false;
  let safetyTimer: ReturnType<typeof setTimeout> | null = null;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (safetyTimer) {
      clearTimeout(safetyTimer);
      safetyTimer = null;
    }
    onSpeakEnd?.();
  };

  try {
    // Hard safety cap so mobile browsers that drop onend never lock the echo guard
    safetyTimer = setTimeout(finish, 1600);
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
      window.speechSynthesis.cancel();
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 1.25;
    u.volume = 1;
    u.onend = finish;
    u.onerror = finish;
    window.speechSynthesis.speak(u);
  } catch {
    finish();
  }
}
