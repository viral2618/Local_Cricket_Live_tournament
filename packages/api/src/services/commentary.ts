import Groq from 'groq-sdk';
import { getGeminiClient } from './gemini';

let groqClient: Groq | null = null;
function getGroq(): Groq | null {
  if (!process.env.GROQ_API_KEY) return null;
  if (!groqClient) groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
  return groqClient;
}

export type CommentatorPersona = 'kabir' | 'meera';
export type MomentExcitement = 'calm' | 'lively' | 'hype' | 'drama';

export interface ScoreContext {
  ball: string;
  batter: string;
  bowler: string;
  runs: number;
  wickets: number;
  overs: number;
  totalOvers: number;
  battingTeam: string;
  bowlingTeam: string;
  inning: number;
  target: number | null;
  crr: number;
  rrr: number;
  lastBalls: string[];
  tournamentName?: string;
  matchTitle?: string;
  persona?: CommentatorPersona;
  recentLines?: string[];
  batterRecentBalls?: string[];
  bowlerRecentBalls?: string[];
  batterRuns?: number;
  batterBalls?: number;
  bowlerWickets?: number;
  bowlerRuns?: number;
}

export interface DetectedMoment {
  tag: string;
  label: string;
  excitement: MomentExcitement;
}

export interface CommentaryDialogueLine {
  speaker: CommentatorPersona;
  text: string;
  speechText: string;
  geminiSpeechText?: string;
  style?: string;
}

export interface GeneratedCommentary {
  text: string;
  speechText: string;
  moment: DetectedMoment;
  persona: CommentatorPersona;
  banter: boolean;
  lines: CommentaryDialogueLine[];
}

export function resolvePersonaFromVoice(voice?: string | null): CommentatorPersona {
  const clean = String(voice || '').trim().toLowerCase();
  if (['meera', 'swara', 'kore', 'zephyr', 'radhika', 'maya'].includes(clean)) return 'meera';
  return 'kabir';
}

// CWE-94: sanitize all user-supplied strings before injecting into LLM prompt
function sanitizeForPrompt(value: string, maxLen = 60): string {
  return value.replace(/[^\p{L}\p{N}\s\-.,&']/gu, '').slice(0, maxLen).trim();
}

// Remove inline TTS expression tags so UI ticker & Edge/Google TTS stay crystal clean.
export function stripSpeechTags(text: string): string {
  return text
    .replace(/<(?:laugh|gasp|breath|chuckle|sigh|cheer|pause|exhale|shout|excited|whisper)>/gi, ' ')
    .replace(/\|(?:yeah|mhm|haha|arre|arey|ooh|wah|acha|achha|oh)\|/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export type BallCategory =
  | 'wicket'
  | 'six'
  | 'four'
  | 'noball'
  | 'wide'
  | 'bye'
  | 'legbye'
  | 'penalty'
  | 'dot'
  | 'run';

export interface ClassifiedBall {
  raw: string;
  category: BallCategory;
  isFreeHitDelivery: boolean;
  isRunOut: boolean;
  isRetired: boolean;
  isTimedOut: boolean;
  extraRuns: number;
  boundaryRuns: 0 | 4 | 6;
}

export function classifyBallCode(rawBall: string): ClassifiedBall {
  const raw = String(rawBall || '').toUpperCase().trim();
  const base = {
    raw,
    isFreeHitDelivery: raw.startsWith('FH'),
    isRunOut: raw.includes('+RO') || raw.includes('-RO') || raw === 'RO',
    isRetired: raw === 'RET',
    isTimedOut: raw === 'TO',
    extraRuns: 0,
    boundaryRuns: 0 as 0 | 4 | 6,
  };

  if (!raw || raw === '0' || raw === 'FH-0' || raw === 'FH0') {
    return { ...base, category: 'dot' };
  }

  if (
    raw === 'W' ||
    raw === 'C+RO' ||
    raw === 'RET' ||
    raw === 'TO' ||
    raw.startsWith('W+') ||
    raw.startsWith('W-') ||
    base.isRunOut
  ) {
    return { ...base, category: 'wicket' };
  }

  if (raw === '6' || raw === 'FH-6' || raw === 'FH6' || raw === 'FH+6') {
    return { ...base, category: 'six', boundaryRuns: 6 };
  }
  if (raw === '4' || raw === 'FH-4' || raw === 'FH4' || raw === 'FH+4') {
    return { ...base, category: 'four', boundaryRuns: 4 };
  }

  if (raw === 'NB' || raw.startsWith('NB+') || raw.startsWith('NB-')) {
    const numMatch = raw.match(/[+-](\d+)$/);
    const runs = numMatch ? Number(numMatch[1]) : 0;
    const boundaryRuns: 0 | 4 | 6 = runs === 6 ? 6 : runs === 4 ? 4 : 0;
    return { ...base, category: 'noball', extraRuns: runs, boundaryRuns };
  }

  if (raw === 'WD' || raw.startsWith('WD+') || raw.startsWith('WD-')) {
    const numMatch = raw.match(/[+-](\d+)$/);
    const runs = numMatch ? Number(numMatch[1]) : 0;
    const boundaryRuns: 0 | 4 | 6 = runs === 4 ? 4 : 0;
    return { ...base, category: 'wide', extraRuns: runs, boundaryRuns };
  }

  if (raw === 'LB' || /^LB[+-]?\d+$/.test(raw)) {
    const numMatch = raw.match(/(\d+)$/);
    const runs = numMatch ? Number(numMatch[1]) : 0;
    return { ...base, category: 'legbye', extraRuns: runs, boundaryRuns: runs === 4 ? 4 : 0 };
  }

  if (raw === 'B' || /^B[+-]?\d+$/.test(raw)) {
    const numMatch = raw.match(/(\d+)$/);
    const runs = numMatch ? Number(numMatch[1]) : 0;
    return { ...base, category: 'bye', extraRuns: runs, boundaryRuns: runs === 4 ? 4 : 0 };
  }

  if (raw === 'PEN' || raw.startsWith('PEN')) {
    const numMatch = raw.match(/(\d+)$/);
    const runs = numMatch ? Number(numMatch[1]) : 5;
    return { ...base, category: 'penalty', extraRuns: runs };
  }

  if (raw.startsWith('FH')) {
    const numMatch = raw.match(/(\d+)$/);
    const runs = numMatch ? Number(numMatch[1]) : 0;
    return { ...base, category: runs === 0 ? 'dot' : 'run', extraRuns: runs };
  }

  return { ...base, category: 'run' };
}

export function detectMatchMoment(ctx: ScoreContext): DetectedMoment {
  const cur = classifyBallCode(ctx.ball);
  const prev = (ctx.lastBalls || []).slice(0, -1).map((b) => classifyBallCode(b));
  const lastOne = prev[prev.length - 1]?.category || null;
  const lastTwo = prev[prev.length - 2]?.category || null;
  const ballsLeft = Math.max(0, Math.round((ctx.totalOvers - ctx.overs) * 6));
  const runsNeeded = ctx.inning === 2 && ctx.target ? Math.max(0, ctx.target - ctx.runs) : null;
  const deathThriller = ctx.inning === 2 && ballsLeft <= 12 && runsNeeded !== null && runsNeeded > 0 && runsNeeded <= 28;

  if (cur.category === 'wicket' && lastOne === 'wicket') {
    return { tag: 'HAT-TRICK', label: 'Hat-trick ball loading!', excitement: 'drama' };
  }
  if (cur.category === 'six' && lastOne === 'six') {
    return { tag: 'STREAK', label: 'Back-to-back SIXES! Fire mode on!', excitement: 'hype' };
  }
  if (cur.category === 'four' && lastOne === 'four') {
    return { tag: 'STREAK', label: 'Back-to-back FOURS! Pure timing!', excitement: 'hype' };
  }
  if (cur.category === 'six' && deathThriller) {
    return { tag: 'CLUTCH', label: 'Clutch death-over MAXIMUM!', excitement: 'hype' };
  }
  if (cur.category === 'wicket' && deathThriller) {
    return { tag: 'TWIST', label: 'Huge death-over twist! Match palat gaya!', excitement: 'drama' };
  }
  if (cur.category === 'noball') {
    const label =
      cur.boundaryRuns === 6
        ? 'No ball SIX! Free hit incoming!'
        : cur.boundaryRuns === 4
          ? 'No ball FOUR! Free hit incoming!'
          : 'No ball! Free hit incoming!';
    return { tag: 'FREE HIT', label, excitement: cur.boundaryRuns > 0 ? 'hype' : 'drama' };
  }
  if (cur.category === 'wicket') {
    const label = cur.isRunOut
      ? 'Run out! Direct drama in the middle!'
      : cur.isRetired
        ? 'Batter retired! New face coming in!'
        : cur.isTimedOut
          ? 'Timed out! Rare dismissal alert!'
          : 'Wicket down! Big breakthrough!';
    return { tag: 'WICKET', label, excitement: 'drama' };
  }
  if (cur.category === 'six') {
    return {
      tag: 'SIX',
      label: cur.isFreeHitDelivery ? 'Free hit MAXIMUM into the crowd!' : 'Massive maximum into the crowd!',
      excitement: 'hype',
    };
  }
  if (cur.category === 'four') {
    return {
      tag: 'FOUR',
      label: cur.isFreeHitDelivery ? 'Free hit boundary to the fence!' : 'Crisp boundary to the fence!',
      excitement: 'lively',
    };
  }
  if (cur.category === 'dot' && lastOne === 'dot' && lastTwo === 'dot') {
    return { tag: 'PRESSURE', label: 'Three dots in a row! Serious squeeze!', excitement: 'lively' };
  }
  if (cur.category === 'wide') {
    const label =
      cur.extraRuns > 0
        ? `Wide plus ${cur.extraRuns} extra runs!`
        : 'Free extra run for batting side!';
    return { tag: 'WIDE', label, excitement: cur.extraRuns >= 2 ? 'lively' : 'calm' };
  }
  if (cur.category === 'legbye') {
    return { tag: 'LEG BYE', label: 'Leg bye runs added to the board!', excitement: 'calm' };
  }
  if (cur.category === 'bye') {
    return { tag: 'BYE', label: 'Bonus bye runs sneaked past the keeper!', excitement: 'calm' };
  }
  if (cur.category === 'penalty') {
    return { tag: 'PENALTY', label: `Penalty runs (${cur.extraRuns}) awarded!`, excitement: 'drama' };
  }
  if (cur.category === 'dot') {
    return { tag: 'DOT', label: 'Good tight delivery', excitement: 'calm' };
  }
  return { tag: 'RUN', label: 'Scoreboard ticking over', excitement: 'lively' };
}

const BANTER_TAGS = new Set(['HAT-TRICK', 'STREAK', 'CLUTCH', 'TWIST', 'FREE HIT', 'WICKET', 'SIX', 'FOUR']);

export function shouldUseDualHostBanter(ctx: ScoreContext, moment: DetectedMoment): boolean {
  if (BANTER_TAGS.has(moment.tag)) return true;
  const ballsLeft = Math.max(0, Math.round((ctx.totalOvers - ctx.overs) * 6));
  const runsNeeded = ctx.inning === 2 && ctx.target ? Math.max(0, ctx.target - ctx.runs) : null;
  if (ctx.inning === 2 && runsNeeded !== null && runsNeeded > 0 && ballsLeft <= 12 && runsNeeded <= 24) {
    return true;
  }
  return false;
}

function getOtherPersona(persona: CommentatorPersona): CommentatorPersona {
  return persona === 'meera' ? 'kabir' : 'meera';
}

function speakerDisplayName(speaker: CommentatorPersona): string {
  return speaker === 'meera' ? 'Meera' : 'Kabir';
}

function defaultStyleForLine(speaker: CommentatorPersona, excitement: MomentExcitement, isReaction: boolean): string {
  const voiceIdentity =
    speaker === 'meera'
      ? 'Warm, crisp, witty Indian female live cricket co-host speaking natural Hindi'
      : 'Energetic, warm, punchy Indian male live cricket commentator speaking natural Hindi';

  if (excitement === 'hype') {
    return isReaction
      ? `${voiceIdentity}, bursting with excitement and smiling mid-sentence`
      : `${voiceIdentity}, ecstatic stadium call on a massive shot with rising energy`;
  }
  if (excitement === 'drama') {
    return isReaction
      ? `${voiceIdentity}, stunned and breathless reacting to a dramatic twist`
      : `${voiceIdentity}, tense dramatic delivery with crisp punch and natural pause`;
  }
  if (excitement === 'lively') {
    return isReaction
      ? `${voiceIdentity}, bright, smiling and conversational`
      : `${voiceIdentity}, lively, confident live broadcast rhythm`;
  }
  return `${voiceIdentity}, relaxed, clear and natural conversational pace`;
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

interface DualScriptPair {
  text: string;
  speechText: string;
  geminiSpeechText?: string;
}

function formatDisplayText(lines: CommentaryDialogueLine[]): string {
  if (lines.length === 1) return stripSpeechTags(lines[0].text);
  return lines
    .map((line) => `${speakerDisplayName(line.speaker)}: ${stripSpeechTags(line.text)}`)
    .join(' — ');
}

function formatPlainSpeechText(lines: CommentaryDialogueLine[]): string {
  return lines
    .map((line) => stripSpeechTags(line.speechText || line.text))
    .filter(Boolean)
    .join(' ... ');
}

function countTrailingByCategory(balls: string[], target: BallCategory | BallCategory[]): number {
  const targets = new Set(Array.isArray(target) ? target : [target]);
  let count = 0;
  for (let i = balls.length - 1; i >= 0; i--) {
    const cls = classifyBallCode(balls[i]);
    if (targets.has(cls.category)) count++;
    else break;
  }
  return count;
}

/**
 * Extracts concrete batter/bowler mini-streaks and live milestones so the
 * commentator keeps realistic ball-to-ball continuity like a real broadcast box.
 */
export function computeMatchStreaks(ctx: ScoreContext): string[] {
  const streaks: string[] = [];
  const batter = sanitizeForPrompt(ctx.batter || 'Batter', 24) || 'Batter';
  const bowler = sanitizeForPrompt(ctx.bowler || 'Bowler', 24) || 'Bowler';
  const teamBalls = (ctx.lastBalls || []).map((b) => String(b).toUpperCase().trim()).filter(Boolean);
  const batBalls = (ctx.batterRecentBalls || []).map((b) => String(b).toUpperCase().trim()).filter(Boolean);
  const bowlBalls = (ctx.bowlerRecentBalls || []).map((b) => String(b).toUpperCase().trim()).filter(Boolean);

  const sixRun = countTrailingByCategory(teamBalls, 'six');
  const fourRun = countTrailingByCategory(teamBalls, 'four');
  const dotRun = countTrailingByCategory(teamBalls, 'dot');
  const wicketRun = countTrailingByCategory(teamBalls, 'wicket');
  const wideRun = countTrailingByCategory(teamBalls, 'wide');
  const lastFourBoundaries = teamBalls.slice(-4).filter((b) => {
    const cls = classifyBallCode(b);
    return cls.boundaryRuns === 4 || cls.boundaryRuns === 6;
  }).length;

  if (sixRun >= 3) streaks.push(`🔥 ${sixRun} lagataar chhakke (full carnage mode)!`);
  else if (sixRun === 2) streaks.push(`Lagataar 2 chhakke aa chuke hain!`);

  if (fourRun >= 3) streaks.push(`🔥 ${fourRun} lagataar chauke!`);
  else if (fourRun === 2) streaks.push(`Lagataar 2 chauke aa chuke hain!`);

  if (wicketRun >= 2) streaks.push(`Back-to-back wickets (${wicketRun}) — hat-trick alert!`);
  if (dotRun >= 3) streaks.push(`${dotRun} lagataar dot balls — batting par serious pressure!`);
  if (wideRun >= 2) streaks.push(`Lagataar ${wideRun} wides — ${bowler} ki line bhatak gayi hai!`);

  if (lastFourBoundaries >= 3 && sixRun < 2 && fourRun < 2) {
    streaks.push(`Pichli 4 balls mein ${lastFourBoundaries} boundaries aa chuki hain — momentum full batting ke saath!`);
  }

  // Per-batter personal streaks & hot form
  const batSixRun = countTrailingByCategory(batBalls, 'six');
  const batFourRun = countTrailingByCategory(batBalls, 'four');
  const batDotRun = countTrailingByCategory(batBalls, 'dot');
  if (batSixRun >= 2 && sixRun < 2) streaks.push(`${batter} ne apni pichli ${batSixRun} balls par lagataar chhakke maare hain!`);
  else if (batFourRun >= 2 && fourRun < 2) streaks.push(`${batter} ne apni pichli ${batFourRun} balls par lagataar chauke maare hain!`);
  if (batDotRun >= 3 && dotRun < 3) streaks.push(`${batter} apni pichli ${batDotRun} balls par run nahi nikaal paaye!`);

  // Per-bowler personal streaks
  const bowlDotRun = countTrailingByCategory(bowlBalls, 'dot');
  if (bowlDotRun >= 3 && dotRun < 3) streaks.push(`${bowler} ne apni pichli ${bowlDotRun} deliveries lagataar dot daali hain!`);

  // Batter milestones
  const bRuns = typeof ctx.batterRuns === 'number' ? ctx.batterRuns : null;
  const bBalls = typeof ctx.batterBalls === 'number' ? ctx.batterBalls : null;
  if (bRuns !== null && bBalls !== null && bBalls > 0) {
    const sr = Math.round((bRuns / bBalls) * 100);
    if (bRuns >= 100 && bRuns <= 106) streaks.push(`${batter} shatak (${bRuns} off ${bBalls}) ke paar — huge century!`);
    else if (bRuns >= 50 && bRuns <= 56) streaks.push(`${batter} ne half-century (${bRuns} off ${bBalls}, SR ${sr}) poori ki!`);
    else if (bRuns >= 44 && bRuns < 50) streaks.push(`${batter} fifty ke bahut kareeb (${bRuns} off ${bBalls})!`);
    else if (bRuns >= 25 && bBalls <= 14) streaks.push(`${batter} tez batting kar rahe hain (${bRuns} off ${bBalls}, SR ${sr})!`);
  }

  // Bowler spell heat
  const bwWkts = typeof ctx.bowlerWickets === 'number' ? ctx.bowlerWickets : null;
  if (bwWkts !== null) {
    if (bwWkts >= 3) streaks.push(`${bowler} fire spell mein hain — ab tak ${bwWkts} wickets!`);
    else if (bwWkts === 2 && classifyBallCode(ctx.ball).category === 'wicket') {
      streaks.push(`${bowler} ka doosra wicket is match mein!`);
    }
  }

  return streaks.slice(0, 4);
}

/**
 * Extracts opening 2-word catchphrases from the last 2-3 commentary lines so
 * neither the LLM nor fallback templates repeat the same intro back-to-back.
 */
export function extractOverusedOpeners(recentLines?: string[]): string[] {
  if (!recentLines || !recentLines.length) return [];
  const openers = new Set<string>();
  for (const raw of recentLines.slice(-4)) {
    const stripped = stripSpeechTags(String(raw || ''))
      .replace(/^(?:Kabir|Meera)\s*:\s*/i, '')
      .replace(/[—–-].*$/, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .trim();
    const words = stripped.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      openers.add(`${words[0]} ${words[1]}`);
    } else if (words.length === 1) {
      openers.add(words[0]);
    }
  }
  return Array.from(openers);
}

function pickAvoidingRecent(options: DualScriptPair[], bannedOpeners: string[]): DualScriptPair {
  if (!options.length) {
    return { text: '', speechText: '' };
  }
  if (!bannedOpeners.length || options.length === 1) {
    return pick(options);
  }
  const bannedFirstWords = new Set(
    bannedOpeners.map((o) => o.split(/\s+/)[0]).filter((w) => w && w.length >= 2)
  );
  const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
  const strictlyFresh = options.filter((opt) => {
    const norm = normalize(opt.text);
    const firstWord = norm.split(/\s+/)[0] || '';
    return (
      !bannedOpeners.some((opener) => opener && norm.startsWith(opener)) &&
      !bannedFirstWords.has(firstWord)
    );
  });
  if (strictlyFresh.length) return pick(strictlyFresh);

  const phraseFresh = options.filter((opt) => {
    const norm = normalize(opt.text);
    return !bannedOpeners.some((opener) => opener && norm.startsWith(opener));
  });
  return pick(phraseFresh.length ? phraseFresh : options);
}

/**
 * Rich, natural Roman screen + Devanagari speech fallback commentary so both
 * pronunciation and Kabir + Meera studio banter feel alive even without LLM keys.
 */
function buildFallbackLines(ctx: ScoreContext, moment: DetectedMoment, persona: CommentatorPersona): CommentaryDialogueLine[] {
  const b = sanitizeForPrompt(ctx.batter || 'Batter', 24) || 'Batter';
  const bw = sanitizeForPrompt(ctx.bowler || 'Bowler', 24) || 'Bowler';
  const cls = classifyBallCode(ctx.ball);
  const team = sanitizeForPrompt(ctx.battingTeam || 'team', 26) || 'team';
  const runsNeeded = ctx.inning === 2 && ctx.target ? Math.max(0, ctx.target - ctx.runs) : null;
  const ballsLeft = Math.max(0, Math.round((ctx.totalOvers - ctx.overs) * 6));
  const chaseRoman = runsNeeded !== null && runsNeeded > 0 ? ` Ab ${ballsLeft} balls mein sirf ${runsNeeded} chahiye!` : '';
  const chaseDeva = runsNeeded !== null && runsNeeded > 0 ? ` अब ${ballsLeft} गेंदों में सिर्फ ${runsNeeded} रन चाहिए!` : '';
  const bannedOpeners = extractOverusedOpeners(ctx.recentLines);

  const coHost = getOtherPersona(persona);
  const banter = shouldUseDualHostBanter(ctx, moment);

  const pickLine = (speaker: CommentatorPersona, options: DualScriptPair[], isReaction = false): CommentaryDialogueLine => {
    const chosen = pickAvoidingRecent(options, bannedOpeners);
    return {
      speaker,
      text: stripSpeechTags(chosen.text),
      speechText: stripSpeechTags(chosen.speechText),
      geminiSpeechText: chosen.geminiSpeechText || chosen.speechText,
      style: defaultStyleForLine(speaker, moment.excitement, isReaction),
    };
  };

  if (moment.tag === 'HAT-TRICK') {
    const lead = pickLine(
      persona,
      persona === 'meera'
        ? [
            {
              text: `Ruko sab! ${bw} ne phir wicket uda di, ab hat-trick ball aa rahi hai!`,
              speechText: `रुको सब! ${bw} ने फिर विकेट उड़ा दी, अब हैट्रिक बॉल आ रही है!`,
              geminiSpeechText: `<gasp> रुको सब! ${bw} ने फिर विकेट उड़ा दी, अब हैट्रिक बॉल आ रही है!`,
            },
            {
              text: `Bawaal macha diya ${bw} ne! Lagataar doosra wicket, ab hat-trick ka mauka!`,
              speechText: `बवाल मचा दिया ${bw} ने! लगातार दूसरा विकेट, अब हैट्रिक का मौका!`,
              geminiSpeechText: `<gasp> बवाल मचा दिया ${bw} ने! लगातार दूसरा विकेट, अब हैट्रिक का मौका!`,
            },
          ]
        : [
            {
              text: `Oye hoye! Ek aur gaya! ${bw} ab hat-trick par khade hain bhai!`,
              speechText: `ओये होये! एक और गया! ${bw} अब हैट्रिक पर खड़े हैं भाई!`,
              geminiSpeechText: `<gasp> ओये होये! एक और गया! ${bw} अब हैट्रिक पर खड़े हैं भाई!`,
            },
            {
              text: `Aag laga di ${bw} ne! Do balls mein do wickets, hat-trick loading!`,
              speechText: `आग लगा दी ${bw} ने! दो बॉल में दो विकेट, हैट्रिक लोडिंग!`,
              geminiSpeechText: `<gasp> आग लगा दी ${bw} ने! दो बॉल में दो विकेट, हैट्रिक लोडिंग!`,
            },
          ]
    );
    const react = pickLine(
      coHost,
      coHost === 'meera'
        ? [{
            text: `Pure ground ki saansein atak gayi hain, kya thriller ban gaya hai!`,
            speechText: `पूरे ग्राउंड की साँसें अटक गई हैं, क्या थ्रिलर बन गया है!`,
            geminiSpeechText: `|arre| पूरे ग्राउंड की साँसें अटक गई हैं, क्या थ्रिलर बन गया है!`,
          }]
        : [{
            text: `Bhai sahab, dil ki dhadkan tez ho gayi hai, yeh moment yaad rakha jayega!`,
            speechText: `भाई साहब, दिल की धड़कन तेज़ हो गई है, यह पल याद रखा जाएगा!`,
            geminiSpeechText: `<breath> भाई साहब, दिल की धड़कन तेज़ हो गई है, यह पल याद रखा जाएगा!`,
          }],
      true
    );
    return [lead, react];
  }

  if (moment.tag === 'STREAK' && cls.category === 'six') {
    const lead = pickLine(
      persona,
      persona === 'meera'
        ? [
            {
              text: `Do balls, do chhakke! ${b} aaj alag hi mood mein hain!${chaseRoman}`,
              speechText: `दो बॉल, दो छक्के! ${b} आज अलग ही मूड में हैं!${chaseDeva}`,
              geminiSpeechText: `<cheer> दो बॉल, दो छक्के! ${b} आज अलग ही मूड में हैं!${chaseDeva}`,
            },
            {
              text: `Phir se chhat ke paar! ${b} ne lagataar doosra maximum jad diya!${chaseRoman}`,
              speechText: `फिर से छत के पार! ${b} ने लगातार दूसरा सिक्स जड़ दिया!${chaseDeva}`,
              geminiSpeechText: `<cheer> फिर से छत के पार! ${b} ने लगातार दूसरा सिक्स जड़ दिया!${chaseDeva}`,
            },
          ]
        : [
            {
              text: `Back-to-back SIX! ${b} ne ball phir chhat ke paar bhej di!${chaseRoman}`,
              speechText: `बैक टू बैक सिक्स! ${b} ने बॉल फिर छत के पार भेज दी!${chaseDeva}`,
              geminiSpeechText: `<cheer> बैक टू बैक सिक्स! ${b} ने बॉल फिर छत के पार भेज दी!${chaseDeva}`,
            },
            {
              text: `Double dhamaka bhai! ${b} rukne ka naam hi nahi le rahe!${chaseRoman}`,
              speechText: `डबल धमाका भाई! ${b} रुकने का नाम ही नहीं ले रहे!${chaseDeva}`,
              geminiSpeechText: `<cheer> डबल धमाका भाई! ${b} रुकने का नाम ही नहीं ले रहे!${chaseDeva}`,
            },
          ]
    );
    const react = pickLine(
      coHost,
      coHost === 'meera'
        ? [{
            text: `${bw} soch rahe honge ab ball kahan chhupayein!`,
            speechText: `${bw} सोच रहे होंगे अब बॉल कहाँ छुपाएँ!`,
            geminiSpeechText: `<laugh> ${bw} सोच रहे होंगे अब बॉल कहाँ छुपाएँ!`,
          }]
        : [{
            text: `Bowler ka poora plan dhuan-dhuan ho gaya bhai!`,
            speechText: `बॉलर का पूरा प्लान धुआँ-धुआँ हो गया भाई!`,
            geminiSpeechText: `<chuckle> बॉलर का पूरा प्लान धुआँ-धुआँ हो गया भाई!`,
          }],
      true
    );
    return [lead, react];
  }

  if (moment.tag === 'STREAK' && cls.category === 'four') {
    const lead = pickLine(
      persona,
      persona === 'meera'
        ? [
            {
              text: `Lagataar do chauke! ${b} ke bat se aag nikal rahi hai!`,
              speechText: `लगातार दो चौके! ${b} के बैट से आग निकल रही है!`,
              geminiSpeechText: `<cheer> लगातार दो चौके! ${b} के बैट से आग निकल रही है!`,
            },
            {
              text: `Zabardast jodi bani hai timing ki! Phir chaar run ${b} ke naam!`,
              speechText: `ज़बरदस्त जोड़ी बनी है टाइमिंग की! फिर चार रन ${b} के नाम!`,
              geminiSpeechText: `<cheer> ज़बरदस्त जोड़ी बनी है टाइमिंग की! फिर चार रन ${b} के नाम!`,
            },
          ]
        : [
            {
              text: `Boom! Phir se chauka! ${b} ki timing bilkul makkhan hai bhai!`,
              speechText: `बूम! फिर से चौका! ${b} की टाइमिंग बिल्कुल मक्खन है भाई!`,
              geminiSpeechText: `बूम! <laugh> फिर से चौका! ${b} की टाइमिंग बिल्कुल मक्खन है भाई!`,
            },
            {
              text: `Double boundary bhai! ${b} ne fielders ko spectator bana diya!`,
              speechText: `डबल बाउंड्री भाई! ${b} ने फील्डरों को दर्शक बना दिया!`,
              geminiSpeechText: `<cheer> डबल बाउंड्री भाई! ${b} ने फील्डरों को दर्शक बना दिया!`,
            },
          ]
    );
    const react = pickLine(
      coHost,
      coHost === 'meera'
        ? [{
            text: `Fielders bas haath jhaad kar ball ko jaate hue dekh rahe hain!`,
            speechText: `फील्डर बस हाथ झाड़ कर बॉल को जाते हुए देख रहे हैं!`,
            geminiSpeechText: `|haha| फील्डर बस हाथ झाड़ कर बॉल को जाते हुए देख रहे हैं!`,
          }]
        : [{
            text: `Bhai, gap ko toh inhone map par dhoondh rakha hai!`,
            speechText: `भाई, गैप को तो इन्होंने मैप पर ढूँढ रखा है!`,
            geminiSpeechText: `<chuckle> भाई, गैप को तो इन्होंने मैप पर ढूँढ रखा है!`,
          }],
      true
    );
    return [lead, react];
  }

  if (cls.category === 'six') {
    const fhRoman = cls.isFreeHitDelivery ? 'Free hit par ' : '';
    const fhDeva = cls.isFreeHitDelivery ? 'फ्री हिट पर ' : '';
    const lead = pickLine(
      persona,
      persona === 'meera'
        ? [
            {
              text: `Uff! Kya shot maara hai ${b} ne! ${fhRoman}ball seedha boundary ke paar!${chaseRoman}`,
              speechText: `उफ़! क्या शॉट मारा है ${b} ने! ${fhDeva}बॉल सीधा बाउंड्री के पार!${chaseDeva}`,
              geminiSpeechText: `<gasp> उफ़! क्या शॉट मारा है ${b} ने! ${fhDeva}बॉल सीधा बाउंड्री के पार!${chaseDeva}`,
            },
            {
              text: `Shandar chhakka! ${b} ki timing dekh kar sab hairaan reh gaye!${chaseRoman}`,
              speechText: `शानदार छक्का! ${b} की टाइमिंग देख कर सब हैरान रह गए!${chaseDeva}`,
              geminiSpeechText: `<cheer> शानदार छक्का! ${b} की टाइमिंग देख कर सब हैरान रह गए!${chaseDeva}`,
            },
            {
              text: `Lamba chhakka! ${b} ne hawa mein ball ko seedha stands tak bhej diya!${chaseRoman}`,
              speechText: `लंबा छक्का! ${b} ने हवा में बॉल को सीधा स्टैंड्स तक भेज दिया!${chaseDeva}`,
              geminiSpeechText: `<cheer> लंबा छक्का! ${b} ने हवा में बॉल को सीधा स्टैंड्स तक भेज दिया!${chaseDeva}`,
            },
            {
              text: `Gazab power! ${fhRoman}${b} ka bat bola aur ball gayi seedha baahar!${chaseRoman}`,
              speechText: `गज़ब पावर! ${fhDeva}${b} का बैट बोला और बॉल गई सीधा बाहर!${chaseDeva}`,
              geminiSpeechText: `<gasp> गज़ब पावर! ${fhDeva}${b} का बैट बोला और बॉल गई सीधा बाहर!${chaseDeva}`,
            },
          ]
        : [
            {
              text: `Arre bhai sahab! Ball gayi seedha aasmaan mein! ${b} ka karara chhakka!${chaseRoman}`,
              speechText: `अरे भाई साहब! बॉल गई सीधा आसमान में! ${b} का करारा छक्का!${chaseDeva}`,
              geminiSpeechText: `<cheer> अरे भाई साहब! बॉल गई सीधा आसमान में! ${b} का करारा छक्का!${chaseDeva}`,
            },
            {
              text: `Balle balle! Bat se nikli bullet aur ball seedha crowd mein!${chaseRoman}`,
              speechText: `बल्ले बल्ले! बैट से निकली बुलेट और बॉल सीधा क्राउड में!${chaseDeva}`,
              geminiSpeechText: `<cheer> बल्ले बल्ले! बैट से निकली बुलेट और बॉल सीधा क्राउड में!${chaseDeva}`,
            },
            {
              text: `Hawai fire! ${fhRoman}${b} ne dho diya ${bw} ko, zabardast maximum!${chaseRoman}`,
              speechText: `हवाई फायर! ${fhDeva}${b} ने धो दिया ${bw} को, ज़बरदस्त सिक्स!${chaseDeva}`,
              geminiSpeechText: `<cheer> हवाई फायर! ${fhDeva}${b} ने धो दिया ${bw} को, ज़बरदस्त सिक्स!${chaseDeva}`,
            },
            {
              text: `Seedha chat ke paar! ${b} ke is shot ki aawaz door tak gayi hai!${chaseRoman}`,
              speechText: `सीधा छत के पार! ${b} के इस शॉट की आवाज़ दूर तक गई है!${chaseDeva}`,
              geminiSpeechText: `<cheer> सीधा छत के पार! ${b} के इस शॉट की आवाज़ दूर तक गई है!${chaseDeva}`,
            },
          ]
    );
    const react = pickLine(
      coHost,
      coHost === 'meera'
        ? [
            {
              text: `${bw} ki muskaan gayab ho gayi hai, pura stadium jhoom raha hai!`,
              speechText: `${bw} की मुस्कान गायब हो गई है, पूरा स्टेडियम झूम रहा है!`,
              geminiSpeechText: `<laugh> ${bw} की मुस्कान गायब हो गई है, पूरा स्टेडियम झूम रहा है!`,
            },
            {
              text: `Kya power thi is shot mein, fielders sirf taaliyan baja sakte hain!`,
              speechText: `क्या पावर थी इस शॉट में, फील्डर सिर्फ तालियाँ बजा सकते हैं!`,
              geminiSpeechText: `|wah| क्या पावर थी इस शॉट में, फील्डर सिर्फ तालियाँ बजा सकते हैं!`,
            },
          ]
        : [
            {
              text: `Oye hoye, yeh six toh pura mohalla yaad rakhega!`,
              speechText: `ओये होये, यह सिक्स तो पूरा मोहल्ला याद रखेगा!`,
              geminiSpeechText: `|wah| ओये होये, यह सिक्स तो पूरा मोहल्ला याद रखेगा!`,
            },
            {
              text: `Ekdam paisa vasool hit bhai, gallery mein seedha delivery!`,
              speechText: `एकदम पैसा वसूल हिट भाई, गैलरी में सीधा डिलीवरी!`,
              geminiSpeechText: `<chuckle> एकदम पैसा वसूल हिट भाई, गैलरी में सीधा डिलीवरी!`,
            },
          ],
      true
    );
    return [lead, react];
  }

  if (cls.category === 'four') {
    const fhRoman = cls.isFreeHitDelivery ? 'free hit par ' : '';
    const fhDeva = cls.isFreeHitDelivery ? 'फ्री हिट पर ' : '';
    const lead = pickLine(
      persona,
      persona === 'meera'
        ? [
            {
              text: `Kamaal ka chauka! ${b} ne ${fhRoman}gap mein bullet jaisa shot khela!`,
              speechText: `कमाल का चौका! ${b} ने ${fhDeva}गैप में बुलेट जैसा शॉट खेला!`,
              geminiSpeechText: `कमाल का चौका! ${b} ने ${fhDeva}गैप में बुलेट जैसा शॉट खेला!`,
            },
            {
              text: `Crisp boundary! ${b} ne ${bw} ki ball ko boundary tak bhej diya!`,
              speechText: `क्रिस्प बाउंड्री! ${b} ने ${bw} की बॉल को बाउंड्री तक भेज दिया!`,
              geminiSpeechText: `क्रिस्प बाउंड्री! ${b} ने ${bw} की बॉल को बाउंड्री तक भेज दिया!`,
            },
            {
              text: `Khule haath se maara chauka! ${b} ki nazar ball par chipki hui hai!`,
              speechText: `खुले हाथ से मारा चौका! ${b} की नज़र बॉल पर चिपकी हुई है!`,
              geminiSpeechText: `खुले हाथ से मारा चौका! ${b} की नज़र बॉल पर चिपकी हुई है!`,
            },
            {
              text: `Chaar run pakke! Sweet spot se laga yeh class shot!`,
              speechText: `चार रन पक्के! स्वीट स्पॉट से लगा यह क्लास शॉट!`,
              geminiSpeechText: `चार रन पक्के! स्वीट स्पॉट से लगा यह क्लास शॉट!`,
            },
          ]
        : [
            {
              text: `Fatafat chauka! ${b} ne ${fhRoman}aisa maara ki fielder sirf dekh paaya!`,
              speechText: `फटाफट चौका! ${b} ने ${fhDeva}ऐसा मारा कि फील्डर सिर्फ देख पाया!`,
              geminiSpeechText: `फटाफट चौका! ${b} ने ${fhDeva}ऐसा मारा कि फील्डर सिर्फ देख पाया!`,
            },
            {
              text: `Seedha gap mein aur chaar run! ${b} aaj full form mein hain!`,
              speechText: `सीधा गैप में और चार रन! ${b} आज फुल फॉर्म में हैं!`,
              geminiSpeechText: `सीधा गैप में और चार रन! ${b} आज फुल फॉर्म में हैं!`,
            },
            {
              text: `Rocket jaisa shot! Ball ghaas ko cheerti hui boundary ke paar!`,
              speechText: `रॉकेट जैसा शॉट! बॉल घास को चीरती हुई बाउंड्री के पार!`,
              geminiSpeechText: `रॉकेट जैसा शॉट! बॉल घास को चीरती हुई बाउंड्री के पार!`,
            },
            {
              text: `Tez raftaar chauka bhai! ${b} ne mauka dekha aur haath saaf kiya!`,
              speechText: `तेज़ रफ़्तार चौका भाई! ${b} ने मौका देखा और हाथ साफ़ किया!`,
              geminiSpeechText: `तेज़ रफ़्तार चौका भाई! ${b} ने मौका देखा और हाथ साफ़ किया!`,
            },
          ]
    );
    const react = pickLine(
      coHost,
      coHost === 'meera'
        ? [
            {
              text: `Timing dekho, bilkul effortless boundary thi yeh!`,
              speechText: `टाइमिंग देखो, बिल्कुल आसान बाउंड्री थी यह!`,
              geminiSpeechText: `|yeah| टाइमिंग देखो, बिल्कुल आसान बाउंड्री थी यह!`,
            },
            {
              text: `Har ball par control dikh raha hai ${b} ka!`,
              speechText: `हर बॉल पर कंट्रोल दिख रहा है ${b} का!`,
              geminiSpeechText: `|wah| हर बॉल पर कंट्रोल दिख रहा है ${b} का!`,
            },
          ]
        : [
            {
              text: `${team} ke dugout mein full taaliyan baj rahi hain!`,
              speechText: `${team} के डगआउट में फुल तालियाँ बज रही हैं!`,
              geminiSpeechText: `|wah| ${team} के डगआउट में फुल तालियाँ बज रही हैं!`,
            },
            {
              text: `Gap chhoda aur saza mili bhai, pure cricket!`,
              speechText: `गैप छोड़ा और सज़ा मिली भाई, प्योर क्रिकेट!`,
              geminiSpeechText: `<chuckle> गैप छोड़ा और सज़ा मिली भाई, प्योर क्रिकेट!`,
            },
          ],
      true
    );
    return [lead, react];
  }

  if (cls.category === 'wicket') {
    const outOptionsMeera: DualScriptPair[] = cls.isRunOut
      ? [
          {
            text: `Run out ka dhamaka! Confusion hua aur ${b} ko lautna pada!${chaseRoman}`,
            speechText: `रन आउट का धमाका! कन्फ्यूज़न हुआ और ${b} को लौटना पड़ा!${chaseDeva}`,
            geminiSpeechText: `<gasp> रन आउट का धमाका! कन्फ्यूज़न हुआ और ${b} को लौटना पड़ा!${chaseDeva}`,
          },
          {
            text: `Direct hit ki taakat! ${b} crease se peeche reh gaye, OUT!${chaseRoman}`,
            speechText: `डायरेक्ट हिट की ताकत! ${b} क्रीज़ से पीछे रह गए, आउट!${chaseDeva}`,
            geminiSpeechText: `<gasp> डायरेक्ट हिट की ताकत! ${b} क्रीज़ से पीछे रह गए, आउट!${chaseDeva}`,
          },
        ]
      : cls.isRetired
        ? [
            {
              text: `Batter retired! ${b} wapas ja rahe hain, ab naya batter sambhalega!${chaseRoman}`,
              speechText: `बैटर रिटायर्ड! ${b} वापस जा रहे हैं, अब नया बैटर संभालेगा!${chaseDeva}`,
            },
          ]
        : cls.isTimedOut
          ? [
              {
                text: `Rare moment! ${b} timed out declare hue hain, bada drama!${chaseRoman}`,
                speechText: `दुर्लभ पल! ${b} टाइम आउट घोषित हुए हैं, बड़ा ड्रामा!${chaseDeva}`,
              },
            ]
          : [
              {
                text: `Oh ho, WICKET! ${bw} ne ${b} ko out kar diya!${chaseRoman}`,
                speechText: `ओह हो, विकेट! ${bw} ने ${b} को आउट कर दिया!${chaseDeva}`,
                geminiSpeechText: `<gasp> ओह हो, विकेट! ${bw} ने ${b} को आउट कर दिया!${chaseDeva}`,
              },
              {
                text: `Big breakthrough! ${b} ko pavillion lautna padega!${chaseRoman}`,
                speechText: `बड़ा विकेट! ${b} को पैवेलियन लौटना पड़ेगा!${chaseDeva}`,
                geminiSpeechText: `<gasp> बड़ा विकेट! ${b} को पैवेलियन लौटना पड़ेगा!${chaseDeva}`,
              },
              {
                text: `Zabardast safalta! ${bw} ki chaal kaamyaab hui, ${b} out!${chaseRoman}`,
                speechText: `ज़बरदस्त सफलता! ${bw} की चाल कामयाब हुई, ${b} आउट!${chaseDeva}`,
                geminiSpeechText: `<gasp> ज़बरदस्त सफलता! ${bw} की चाल कामयाब हुई, ${b} आउट!${chaseDeva}`,
              },
              {
                text: `Khel khatam ${b} ka! Fielders daud kar gale mil rahe hain!${chaseRoman}`,
                speechText: `खेल ख़त्म ${b} का! फील्डर दौड़ कर गले मिल रहे हैं!${chaseDeva}`,
                geminiSpeechText: `<gasp> खेल ख़त्म ${b} का! फील्डर दौड़ कर गले मिल रहे हैं!${chaseDeva}`,
              },
            ];

    const outOptionsKabir: DualScriptPair[] = cls.isRunOut
      ? [
          {
            text: `Run out bhai! Pitch par gadbad hui aur wicket gayi!${chaseRoman}`,
            speechText: `रन आउट भाई! पिच पर गड़बड़ हुई और विकेट गई!${chaseDeva}`,
            geminiSpeechText: `<gasp> रन आउट भाई! पिच पर गड़बड़ हुई और विकेट गई!${chaseDeva}`,
          },
          {
            text: `Bijli jaisi fielding! ${b} apna ground nahi bacha paaye, OUT!${chaseRoman}`,
            speechText: `बिजली जैसी फील्डिंग! ${b} अपना ग्राउंड नहीं बचा पाए, आउट!${chaseDeva}`,
            geminiSpeechText: `<gasp> बिजली जैसी फील्डिंग! ${b} अपना ग्राउंड नहीं बचा पाए, आउट!${chaseDeva}`,
          },
        ]
      : cls.isRetired
        ? [
            {
              text: `Retired call! ${b} dugout ki taraf chal pade hain!${chaseRoman}`,
              speechText: `रिटायर्ड कॉल! ${b} डगआउट की तरफ़ चल पड़े हैं!${chaseDeva}`,
            },
          ]
        : cls.isTimedOut
          ? [
              {
                text: `Timed out bhai! Aisa wicket mahinon mein ek baar dikhta hai!${chaseRoman}`,
                speechText: `टाइम आउट भाई! ऐसा विकेट महीनों में एक बार दिखता है!${chaseDeva}`,
              },
            ]
          : [
              {
                text: `Balle balle! Gilli udd gayi bhai! ${bw} ne ${b} ka kaam tamaam kar diya!${chaseRoman}`,
                speechText: `बल्ले बल्ले! गिल्ली उड़ गई भाई! ${bw} ने ${b} का काम तमाम कर दिया!${chaseDeva}`,
                geminiSpeechText: `<gasp> बल्ले बल्ले! गिल्ली उड़ गई भाई! ${bw} ने ${b} का काम तमाम कर दिया!${chaseDeva}`,
              },
              {
                text: `Out hai bhai, bada wicket! ${bw} ne zabardast jaal bichhaya tha!${chaseRoman}`,
                speechText: `आउट है भाई, बड़ा विकेट! ${bw} ने ज़बरदस्त जाल बिछाया था!${chaseDeva}`,
                geminiSpeechText: `<gasp> आउट है भाई, बड़ा विकेट! ${bw} ने ज़बरदस्त जाल बिछाया था!${chaseDeva}`,
              },
              {
                text: `Dhappa! ${bw} ne ${b} ko seedha wapas bhej diya!${chaseRoman}`,
                speechText: `धप्पा! ${bw} ने ${b} को सीधा वापस भेज दिया!${chaseDeva}`,
                geminiSpeechText: `<gasp> धप्पा! ${bw} ने ${b} को सीधा वापस भेज दिया!${chaseDeva}`,
              },
              {
                text: `Wicket alert! Bowling side ne zor se jashn manaya hai!${chaseRoman}`,
                speechText: `विकेट अलर्ट! बॉलिंग साइड ने ज़ोर से जश्न मनाया है!${chaseDeva}`,
                geminiSpeechText: `<gasp> विकेट अलर्ट! बॉलिंग साइड ने ज़ोर से जश्न मनाया है!${chaseDeva}`,
              },
            ];

    const lead = pickLine(persona, persona === 'meera' ? outOptionsMeera : outOptionsKabir);
    const react = pickLine(
      coHost,
      coHost === 'meera'
        ? [
            {
              text: `Match mein zabardast twist aa gaya hai, ab nayi jodi par saara pressure!`,
              speechText: `मैच में ज़बरदस्त ट्विस्ट आ गया है, अब नई जोड़ी पर सारा प्रेशर!`,
              geminiSpeechText: `|arre| मैच में ज़बरदस्त ट्विस्ट आ गया है, अब नई जोड़ी पर सारा प्रेशर!`,
            },
            {
              text: `Timing ek pal ko bhatki aur wicket haath se nikal gayi!`,
              speechText: `टाइमिंग एक पल को भटकी और विकेट हाथ से निकल गई!`,
              geminiSpeechText: `<breath> टाइमिंग एक पल को भटकी और विकेट हाथ से निकल गई!`,
            },
          ]
        : [
            {
              text: `Kya celebration hai bhai, poora match palat sakta hai ab!`,
              speechText: `क्या सेलिब्रेशन है भाई, पूरा मैच पलट सकता है अब!`,
              geminiSpeechText: `<breath> क्या सेलिब्रेशन है भाई, पूरा मैच पलट सकता है अब!`,
            },
            {
              text: `Dugout mein sannata chha gaya hai, ab dekhna hoga kaun sambhalega!`,
              speechText: `डगआउट में सन्नाटा छा गया है, अब देखना होगा कौन संभालेगा!`,
              geminiSpeechText: `|arre| डगआउट में सन्नाटा छा गया है, अब देखना होगा कौन संभालेगा!`,
            },
          ],
      true
    );
    return [lead, react];
  }

  if (cls.category === 'noball') {
    const extraRoman =
      cls.boundaryRuns === 6
        ? ' aur upar se CHHAKKA bhi!'
        : cls.boundaryRuns === 4
          ? ' aur saath mein CHAUKA bhi!'
          : cls.extraRuns > 0
            ? ` aur ${cls.extraRuns} extra runs bhi!`
            : '!';
    const extraDeva =
      cls.boundaryRuns === 6
        ? ' और ऊपर से छक्का भी!'
        : cls.boundaryRuns === 4
          ? ' और साथ में चौका भी!'
          : cls.extraRuns > 0
            ? ` और ${cls.extraRuns} एक्स्ट्रा रन भी!`
            : '!';

    const lead = pickLine(
      persona,
      persona === 'meera'
        ? [
            {
              text: `Arre ${bw}, pair line se bahar! No ball${extraRoman} ${b} ko mila FREE HIT!`,
              speechText: `अरे ${bw}, पैर लाइन से बाहर! नो बॉल${extraDeva} ${b} को मिला फ्री हिट!`,
              geminiSpeechText: `<gasp> अरे ${bw}, पैर लाइन से बाहर! नो बॉल${extraDeva} ${b} को मिला फ्री हिट!`,
            },
            {
              text: `Mehengi galti ${bw} se! No ball ka ishara${extraRoman} Ab FREE HIT ready!`,
              speechText: `महँगी गलती ${bw} से! नो बॉल का इशारा${extraDeva} अब फ्री हिट रेडी!`,
              geminiSpeechText: `<gasp> महँगी गलती ${bw} से! नो बॉल का इशारा${extraDeva} अब फ्री हिट रेडी!`,
            },
            {
              text: `Free hit alert! ${bw} ki delivery illegal nikli${extraRoman}`,
              speechText: `फ्री हिट अलर्ट! ${bw} की डिलीवरी नो बॉल निकली${extraDeva}`,
              geminiSpeechText: `<gasp> फ्री हिट अलर्ट! ${bw} की डिलीवरी नो बॉल निकली${extraDeva}`,
            },
          ]
        : [
            {
              text: `Oye ${bw}, line dekho bhai! No ball mil gayi${extraRoman} Ab aa rahi hai FREE HIT!`,
              speechText: `ओये ${bw}, लाइन देखो भाई! नो बॉल मिल गई${extraDeva} अब आ रही है फ्री हिट!`,
              geminiSpeechText: `ओये ${bw}, लाइन देखो भाई! नो बॉल मिल गई${extraDeva} अब आ रही है फ्री हिट!`,
            },
            {
              text: `Khatre ki ghanti ${bw} ke liye! No ball${extraRoman} ${b} ko bonus mauka!`,
              speechText: `ख़तरे की घंटी ${bw} के लिए! नो बॉल${extraDeva} ${b} को बोनस मौका!`,
              geminiSpeechText: `<gasp> ख़तरे की घंटी ${bw} के लिए! नो बॉल${extraDeva} ${b} को बोनस मौका!`,
            },
            {
              text: `Signal aaya no ball ka!${extraRoman} Agli ball par full masti hone wali hai!`,
              speechText: `सिग्नल आया नो बॉल का!${extraDeva} अगली बॉल पर फुल मस्ती होने वाली है!`,
              geminiSpeechText: `|arre| सिग्नल आया नो बॉल का!${extraDeva} अगली बॉल पर फुल मस्ती होने वाली है!`,
            },
          ]
    );
    const react = pickLine(
      coHost,
      coHost === 'meera'
        ? [
            {
              text: `Ab toh bada shot pakka lag raha hai, bowler ki dhadkan badh gayi!`,
              speechText: `अब तो बड़ा शॉट पक्का लग रहा है, बॉलर की धड़कन बढ़ गई!`,
              geminiSpeechText: `<chuckle> अब तो बड़ा शॉट पक्का लग रहा है, बॉलर की धड़कन बढ़ गई!`,
            },
            {
              text: `Is galti ki keemat agli ball par chukani pad sakti hai!`,
              speechText: `इस गलती की कीमत अगली बॉल पर चुकानी पड़ सकती है!`,
              geminiSpeechText: `|arre| इस गलती की कीमत अगली बॉल पर चुकानी पड़ सकती है!`,
            },
          ]
        : [
            {
              text: `Golden ticket mil gaya hai ${b} ko, ab ball kahan jayegi!`,
              speechText: `गोल्डन टिकट मिल गया है ${b} को, अब बॉल कहाँ जाएगी!`,
              geminiSpeechText: `<laugh> गोल्डन टिकट मिल गया है ${b} को, अब बॉल कहाँ जाएगी!`,
            },
            {
              text: `Batter ke chehre par full smile hai bhai, bowler tension mein!`,
              speechText: `बैटर के चेहरे पर फुल स्माइल है भाई, बॉलर टेंशन में!`,
              geminiSpeechText: `<chuckle> बैटर के चेहरे पर फुल स्माइल है भाई, बॉलर टेंशन में!`,
            },
          ],
      true
    );
    return [lead, react];
  }

  if (cls.category === 'wide') {
    const plusRoman = cls.extraRuns > 0 ? ` aur saath mein ${cls.extraRuns} extra run!` : '.';
    const plusDeva = cls.extraRuns > 0 ? ` और साथ में ${cls.extraRuns} एक्स्ट्रा रन!` : '।';
    return [pickLine(
      persona,
      persona === 'meera'
        ? [
            {
              text: `Thodi si bhatak gayi ${bw} ki line, wide ball! ${team} ko free run${plusRoman}`,
              speechText: `थोड़ी सी भटक गई ${bw} की लाइन, वाइड बॉल! ${team} को फ्री रन${plusDeva}`,
            },
            {
              text: `Bahar daal di ${bw} ne! Umpire ne wide ka ishara kiya${plusRoman}`,
              speechText: `बाहर डाल दी ${bw} ने! अंपायर ने वाइड का इशारा किया${plusDeva}`,
            },
            {
              text: `Muft ke run mil rahe hain ${team} ko, wide ball${plusRoman}`,
              speechText: `मुफ़्त के रन मिल रहे हैं ${team} को, वाइड बॉल${plusDeva}`,
            },
            {
              text: `Line control karo ${bw}! Wide call se score aage badha${plusRoman}`,
              speechText: `लाइन कंट्रोल करो ${bw}! वाइड कॉल से स्कोर आगे बढ़ा${plusDeva}`,
            },
          ]
        : [
            {
              text: `Umpire ne haath khol diye bhai, wide ball! ${bw} ne bonus run de diya${plusRoman}`,
              speechText: `अंपायर ने हाथ खोल दिए भाई, वाइड बॉल! ${bw} ने बोनस रन दे दिया${plusDeva}`,
            },
            {
              text: `Hawa mein phail gayi ball! Wide diya umpire ne${plusRoman}`,
              speechText: `हवा में फैल गई बॉल! वाइड दिया अंपायर ने${plusDeva}`,
            },
            {
              text: `Extra toofa mil gaya ${team} ko! ${bw} ki ball bahar nikal gayi${plusRoman}`,
              speechText: `एक्स्ट्रा तोहफ़ा मिल गया ${team} को! ${bw} की बॉल बाहर निकल गई${plusDeva}`,
            },
            {
              text: `Galti se wide bhai, batting side bina shot ke khush${plusRoman}`,
              speechText: `गलती से वाइड भाई, बैटिंग साइड बिना शॉट के खुश${plusDeva}`,
            },
          ]
    )];
  }

  if (cls.category === 'legbye') {
    const r = cls.extraRuns || 1;
    return [pickLine(
      persona,
      persona === 'meera'
        ? [
            {
              text: `Pad se lag kar nikli ball, ${r} leg bye ${team} ke khate mein!`,
              speechText: `पैड से लग कर निकली बॉल, ${r} लेग बाय ${team} के खाते में!`,
            },
            {
              text: `Tezi se bhaag kar ${r} leg bye nikaal liya ${b} ne!`,
              speechText: `तेज़ी से भाग कर ${r} लेग बाय निकाल लिया ${b} ने!`,
            },
          ]
        : [
            {
              text: `Leg bye ka ishara! ${r} bonus run mil gaye ${team} ko bhai!`,
              speechText: `लेग बाय का इशारा! ${r} बोनस रन मिल गए ${team} को भाई!`,
            },
            {
              text: `Thigh pad par lagi aur run bhi aa gaya, ${r} leg bye!`,
              speechText: `थाई पैड पर लगी और रन भी आ गया, ${r} लेग बाय!`,
            },
          ]
    )];
  }

  if (cls.category === 'bye') {
    const r = cls.extraRuns || 1;
    return [pickLine(
      persona,
      persona === 'meera'
        ? [
            {
              text: `Keeper se chooth gayi ball, ${r} bye run chori kar liye ${b} ne!`,
              speechText: `कीपर से छूट गई बॉल, ${r} बाय रन चोरी कर लिए ${b} ने!`,
            },
            {
              text: `Smart daud lagayi, bina bat lage ${r} bye jud gaye scoreboard mein!`,
              speechText: `स्मार्ट दौड़ लगाई, बिना बैट लगे ${r} बाय जुड़ गए स्कोरबोर्ड में!`,
            },
          ]
        : [
            {
              text: `Chori ke ${r} bye run bhai! Keeper dekh hi raha tha aur run complete!`,
              speechText: `चोरी के ${r} बाय रन भाई! कीपर देख ही रहा था और रन पूरा!`,
            },
            {
              text: `Bina bat ke ${r} bye! ${team} ka score phir aage khisak gaya!`,
              speechText: `बिना बैट के ${r} बाय! ${team} का स्कोर फिर आगे खिसक गया!`,
            },
          ]
    )];
  }

  if (cls.category === 'penalty') {
    const r = cls.extraRuns || 5;
    return [pickLine(
      persona,
      persona === 'meera'
        ? [{
            text: `Bada penalty call! Umpire ne ${team} ko ${r} extra runs award kiye!`,
            speechText: `बड़ा पेनल्टी कॉल! अंपायर ने ${team} को ${r} एक्स्ट्रा रन दिए!`,
          }]
        : [{
            text: `Penalty runs bhai! Seedha ${r} run jud gaye ${team} ke score mein!`,
            speechText: `पेनल्टी रन भाई! सीधा ${r} रन जुड़ गए ${team} के स्कोर में!`,
          }]
    )];
  }

  if (moment.tag === 'PRESSURE') {
    return [pickLine(
      persona,
      persona === 'meera'
        ? [
            {
              text: `Teesra dot ball lagataar! ${bw} ne ${b} ko bilkul baandh kar rakh diya hai!`,
              speechText: `तीसरा डॉट बॉल लगातार! ${bw} ने ${b} को बिल्कुल बाँध कर रख दिया है!`,
            },
            {
              text: `Pressure badhta ja raha hai! ${bw} ne lagataar teen khaali balls daali hain!`,
              speechText: `प्रेशर बढ़ता जा रहा है! ${bw} ने लगातार तीन खाली बॉल डाली हैं!`,
            },
          ]
        : [
            {
              text: `Teen lagataar dot! ${bw} ne full jaam laga diya hai bhai, pressure sky-high!`,
              speechText: `तीन लगातार डॉट! ${bw} ने फुल जाम लगा दिया है भाई, प्रेशर बहुत ज़्यादा है!`,
            },
            {
              text: `Squeeze mode on! Lagataar teen khaali balls ne batting ko tight kar diya!`,
              speechText: `दबाव बढ़ गया भाई! लगातार तीन खाली बॉल ने बैटिंग को टाइट कर दिया!`,
            },
          ]
    )];
  }

  if (cls.category === 'dot') {
    return [pickLine(
      persona,
      persona === 'meera'
        ? [
            {
              text: `Achhi tight ball ${bw} ki, ${b} ko ek bhi run nahi mila.`,
              speechText: `अच्छी टाइट बॉल ${bw} की, ${b} को एक भी रन नहीं मिला।`,
            },
            {
              text: `Solid defence ${b} ka, par scoreboard abhi ruka hua hai.`,
              speechText: `सॉलिड डिफेंस ${b} का, पर स्कोरबोर्ड अभी रुका हुआ है।`,
            },
            {
              text: `Sateek line ${bw} ki! Bat se halki si aawaz par koi run nahi.`,
              speechText: `सटीक लाइन ${bw} की! बैट से हल्की सी आवाज़ पर कोई रन नहीं।`,
            },
            {
              text: `Control dekho ${bw} ka, phir se chup chap nikal gayi dot ball.`,
              speechText: `कंट्रोल देखो ${bw} का, फिर से चुपचाप निकल गई डॉट बॉल।`,
            },
          ]
        : [
            {
              text: `Khaali ball! ${bw} ne bilkul haath nahi khulne diya ${b} ko.`,
              speechText: `खाली बॉल! ${bw} ने बिल्कुल हाथ नहीं खुलने दिया ${b} को।`,
            },
            {
              text: `Dot ball bhai! Bowler ka confidence upar ja raha hai.`,
              speechText: `डॉट बॉल भाई! बॉलर का कॉन्फिडेंस ऊपर जा रहा है।`,
            },
            {
              text: `Shant delivery ${bw} ki, seedha fielder ke haath mein aur no run.`,
              speechText: `शांत डिलीवरी ${bw} की, सीधा फील्डर के हाथ में और कोई रन नहीं।`,
            },
            {
              text: `Ruki hui ball! ${b} bas dekh kar reh gaye, zero run.`,
              speechText: `रुकी हुई बॉल! ${b} बस देख कर रह गए, ज़ीरो रन।`,
            },
          ]
    )];
  }

  const lead = pickLine(
    persona,
    persona === 'meera'
      ? [
          {
            text: `Smart batting ${b} ki, strike rotate karke scoreboard chalta rakha. Score ${ctx.runs}/${ctx.wickets}.${chaseRoman}`,
            speechText: `स्मार्ट बैटिंग ${b} की, स्ट्राइक रोटेट करके स्कोरबोर्ड चलता रखा। स्कोर ${ctx.runs} पर ${ctx.wickets}।${chaseDeva}`,
          },
          {
            text: `Pyaar se run nikala ${b} ne, ${team} bina risk liye aage badh raha hai.${chaseRoman}`,
            speechText: `प्यार से रन निकाला ${b} ने, ${team} बिना रिस्क लिए आगे बढ़ रहा है।${chaseDeva}`,
          },
          {
            text: `Chalaak placement! ${b} ne gap dhoondh kar aaram se run joda.${chaseRoman}`,
            speechText: `चालाक प्लेसमेंट! ${b} ने गैप ढूँढ कर आराम से रन जोड़ा।${chaseDeva}`,
          },
          {
            text: `Halka haath aur tez daud! ${team} ka meter smoothly chal raha hai.${chaseRoman}`,
            speechText: `हल्का हाथ और तेज़ दौड़! ${team} का मीटर आसानी से चल रहा है।${chaseDeva}`,
          },
        ]
      : [
          {
            text: `Badiya bhaag kar run nikala ${b} ne! Score ab ${ctx.runs}/${ctx.wickets}.${chaseRoman}`,
            speechText: `बढ़िया भाग कर रन निकाला ${b} ने! स्कोर अब ${ctx.runs} पर ${ctx.wickets}।${chaseDeva}`,
          },
          {
            text: `Simple cricket bhai, ${b} ne strike ghumayi aur rhythm tod di.${chaseRoman}`,
            speechText: `सिंपल क्रिकेट भाई, ${b} ने स्ट्राइक घुमाई और रिदम तोड़ दी।${chaseDeva}`,
          },
          {
            text: `Furtile kadam! ${b} ne fielder ke naak ke neeche se run chura liya.${chaseRoman}`,
            speechText: `फुर्तीले कदम! ${b} ने फील्डर के नाक के नीचे से रन चुरा लिया।${chaseDeva}`,
          },
          {
            text: `Chalta raha scoreboard! ${team} ka total ab ${ctx.runs}/${ctx.wickets} par.${chaseRoman}`,
            speechText: `चलता रहा स्कोरबोर्ड! ${team} का टोटल अब ${ctx.runs} पर ${ctx.wickets}।${chaseDeva}`,
          },
        ]
  );

  if (banter) {
    const react = pickLine(
      coHost,
      coHost === 'meera'
        ? [
            {
              text: `Har ball ab gold ki tarah keemti hai, chase jam gaya hai!`,
              speechText: `हर बॉल अब गोल्ड की तरह कीमती है, चेज़ जम गया है!`,
            },
            {
              text: `Dono teams ka dil dhadak raha hai, ek galti aur match paltega!`,
              speechText: `दोनों टीमों का दिल धड़क रहा है, एक गलती और मैच पलटेगा!`,
            },
          ]
        : [
            {
              text: `Bhai, last-over pressure saaf dikh raha hai dono taraf!`,
              speechText: `भाई, आख़िरी ओवर का प्रेशर साफ़ दिख रहा है दोनों तरफ़!`,
            },
            {
              text: `Har single bhi ab boundary jaisa mehsoos ho raha hai!`,
              speechText: `हर सिंगल भी अब बाउंड्री जैसा महसूस हो रहा है!`,
            },
          ],
      true
    );
    return [lead, react];
  }

  return [lead];
}

function buildDualScriptPrompt(
  ctx: ScoreContext,
  moment: DetectedMoment,
  persona: CommentatorPersona,
  useBanter: boolean
): { system: string; user: string } {
  const ballDesc: Record<string, string> = {
    '0': 'DOT BALL (zero run — bowler ne band kar diya)',
    '1': 'SINGLE (1 run — smart strike rotation)',
    '2': 'DOUBLE (2 runs — bhaag ke nikala)',
    '3': 'TRIPLE (3 runs — marathon daud gaye)',
    '4': 'CHAUKA / FOUR (boundary! crisp shot)',
    '6': 'CHHAKKA / SIX (maximum! stadium ke bahar)',
    'W': 'WICKET OUT (gaya bhai, danda/catch! big drama)',
    'WD': 'WIDE BALL (bowler bhatak gaya, extra run)',
    'NB': 'NO BALL (pair bahar, FREE HIT alert!)',
  };

  const coHost = getOtherPersona(persona);
  const safeBatter = sanitizeForPrompt(ctx.batter || 'Batter');
  const safeBowler = sanitizeForPrompt(ctx.bowler || 'Bowler');
  const safeBattingTeam = sanitizeForPrompt(ctx.battingTeam || 'Team A', 60);
  const safeBowlingTeam = sanitizeForPrompt(ctx.bowlingTeam || 'Team B', 60);
  const safeTournament = sanitizeForPrompt(ctx.tournamentName || '', 70);
  const safeMatchTitle = sanitizeForPrompt(ctx.matchTitle || '', 80);
  const clsBall = classifyBallCode(ctx.ball);
  const dynamicBallDesc =
    ballDesc[clsBall.raw] ??
    (clsBall.category === 'wide'
      ? `WIDE BALL + ${clsBall.extraRuns} extra run(s) (${clsBall.raw})`
      : clsBall.category === 'noball'
        ? `NO BALL${clsBall.extraRuns > 0 ? ` + ${clsBall.extraRuns} run(s)` : ''} — FREE HIT alert! (${clsBall.raw})`
        : clsBall.category === 'six'
          ? `CHHAKKA / SIX${clsBall.isFreeHitDelivery ? ' on FREE HIT' : ''} (${clsBall.raw})`
          : clsBall.category === 'four'
            ? `CHAUKA / FOUR${clsBall.isFreeHitDelivery ? ' on FREE HIT' : ''} (${clsBall.raw})`
            : clsBall.isRunOut
              ? `RUN OUT dismissal (${clsBall.raw})`
              : clsBall.isRetired
                ? 'BATTER RETIRED (new batter coming in)'
                : clsBall.isTimedOut
                  ? 'TIMED OUT (rare dismissal!)'
                  : clsBall.category === 'legbye'
                    ? `LEG BYE (${clsBall.extraRuns || 1} run(s))`
                    : clsBall.category === 'bye'
                      ? `BYE (${clsBall.extraRuns || 1} run(s))`
                      : clsBall.category === 'penalty'
                        ? `PENALTY RUNS (${clsBall.extraRuns || 5} awarded)`
                        : sanitizeForPrompt(ctx.ball, 10));
  const safeBall = dynamicBallDesc;
  const safeLastBalls = ctx.lastBalls.slice(-4).map((b) => sanitizeForPrompt(b, 5)).join(', ') || 'match shuru';

  const competitionLine = safeTournament
    ? `Tournament: ${safeTournament}`
    : safeMatchTitle
      ? `Match: ${safeMatchTitle}`
      : 'Local Cricket Match';

  const ballsLeft = Math.max(0, Math.round((ctx.totalOvers - ctx.overs) * 6));
  const situation =
    ctx.inning === 2 && ctx.target
      ? `Chase chal raha hai: target ${ctx.target}, abhi ${Math.max(0, ctx.target - ctx.runs)} run chahiye ${ballsLeft} balls mein (RRR ${ctx.rrr}).`
      : `First innings, run rate ${ctx.crr}.`;

  const tournamentRule = safeTournament
    ? `- Agar tournament ya cup ka naam lena ho toh SIRF "${safeTournament}" bol — kabhi bhi "IPL" ya kisi aur league ka naam mat bolna.`
    : `- Kabhi bhi "IPL" ya kisi aur league ka naam mat bolna — sirf is match ke teams ya title ka reference le.`;

  const speakerProfiles = `CHARACTERS:
- "kabir": Energetic, warm, witty Indian male gully-stadium commentator! Full josh, desi comic timing, natural male Hindi grammar.
- "meera": Sharp, charming, witty Indian female live-desk co-host! Crisp commentary, playful punchlines, natural female Hindi grammar.`;

  const formatInstruction = useBanter
    ? `Generate EXACTLY 2 lines of natural live studio banter:
  1. speaker: "${persona}" calls the ball with excitement (10-18 words).
  2. speaker: "${coHost}" jumps in immediately with a punchy 1-line reaction (7-14 words).`
    : `Generate EXACTLY 1 concise live commentary line:
  1. speaker: "${persona}" (10-20 words).`;

  const recentLines = (ctx.recentLines || [])
    .map((line) => stripSpeechTags(String(line || '')).replace(/[\r\n]+/g, ' ').slice(0, 180).trim())
    .filter(Boolean)
    .slice(-3);
  const streaks = computeMatchStreaks(ctx);
  const bannedOpeners = extractOverusedOpeners(recentLines);

  const memoryBlock = recentLines.length
    ? `\nRecent commentary already spoken (DO NOT repeat same words, jokes, or opening exclamation — flow forward naturally):\n${recentLines
        .map((line, idx) => `  ${idx + 1}. "${line}"`)
        .join('\n')}`
    : '';

  const streakBlock = streaks.length
    ? `\nActive match streaks & heat:\n${streaks.map((s) => `  - ${s}`).join('\n')}`
    : '';

  const bannedBlock = bannedOpeners.length
    ? `\nDO NOT start your line with these overused openers: ${bannedOpeners.map((o) => `"${o}"`).join(', ')}.`
    : '';

  const system = `You write LIVE Indian cricket broadcast commentary for GullyCast.
${speakerProfiles}

CRITICAL DUAL-SCRIPT RULE:
Return ONLY valid JSON with this exact shape (no markdown fences, no extra text):
{
  "lines": [
    {
      "speaker": "${persona}",
      "text": "Readable Roman Hinglish for UI screen (NO Devanagari, NO tags)",
      "speechText": "Exact same line written in natural Devanagari Hindi script for crystal-clear Indian TTS pronunciation (e.g. बल्ले बल्ले! क्या छक्का मारा है! — write cricket words/names naturally in Devanagari too like सिक्स, चौका, विकेट, फ्री हिट, अंपायर, रन, ओवर)",
      "geminiSpeechText": "Same Devanagari line with at most 1 subtle vocal cue if moment is big (allowed ONLY: <gasp>, <laugh>, <chuckle>, <cheer>, <breath>, |wah|, |arre|, |haha|, |yeah|)",
      "style": "Short English voice acting direction for mood and energy"
    }
  ]
}

RULES:
- ${formatInstruction}
- Match moment: "${moment.label}" (Mood: ${moment.excitement}).
- Sound like a real live TV commentary box building momentum across consecutive balls — reference active streaks naturally when present, NEVER repeat phrases or openings from the last 2-3 balls.
- Use natural punctuation (!, —, ...) so the voice pauses and breathes like a real commentator.
- "text" MUST be clean Roman Hinglish (no emojis, no hashtags, no angle tags).
- "speechText" MUST be pure natural Devanagari script (NO Roman English words unless a team acronym is needed; write numbers/names cleanly so Hindi voice pronounces them smoothly).
${tournamentRule}
- Use batter and bowler names naturally.${bannedBlock}`;

  const user = `${competitionLine}
Moment: ${moment.tag} — ${moment.label}
Ball: ${safeBall}
Batter: ${safeBatter}${typeof ctx.batterRuns === 'number' && typeof ctx.batterBalls === 'number' ? ` (${ctx.batterRuns} off ${ctx.batterBalls})` : ''}
Bowler: ${safeBowler}${typeof ctx.bowlerWickets === 'number' && typeof ctx.bowlerRuns === 'number' ? ` (${ctx.bowlerWickets}/${ctx.bowlerRuns})` : ''}
Score: ${safeBattingTeam} ${ctx.runs}/${ctx.wickets} in ${ctx.overs}/${ctx.totalOvers} overs (vs ${safeBowlingTeam})
Situation: ${situation}
Recent balls: ${safeLastBalls}${streakBlock}${memoryBlock}`;

  return { system, user };
}

function parseCommentaryJson(
  raw: string,
  fallbackPersona: CommentatorPersona,
  excitement: MomentExcitement,
  useBanter: boolean
): CommentaryDialogueLine[] | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;

  let parsed: any;
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }

  const rawLines = Array.isArray(parsed?.lines) ? parsed.lines : [];
  if (!rawLines.length) return null;

  const lines: CommentaryDialogueLine[] = [];
  for (let i = 0; i < Math.min(rawLines.length, useBanter ? 2 : 1); i++) {
    const item = rawLines[i];
    if (!item || typeof item !== 'object') continue;
    const rawSpeaker = String(item.speaker || '').trim().toLowerCase();
    const speaker: CommentatorPersona =
      rawSpeaker === 'meera' || rawSpeaker === 'kabir'
        ? rawSpeaker
        : i === 0
          ? fallbackPersona
          : getOtherPersona(fallbackPersona);
    const text = stripSpeechTags(String(item.text || '').replace(/[*_#`]/g, '')).trim();
    const speechText = stripSpeechTags(String(item.speechText || '').replace(/[*_#`]/g, '')).trim();
    const geminiSpeechTextRaw = String(item.geminiSpeechText || speechText || '').replace(/[*_#`]/g, '').trim();
    const style = String(item.style || '').trim().slice(0, 140) || defaultStyleForLine(speaker, excitement, i > 0);
    if (!text) continue;
    lines.push({
      speaker,
      text,
      speechText: speechText || text,
      geminiSpeechText: geminiSpeechTextRaw || speechText || text,
      style,
    });
  }

  return lines.length ? lines : null;
}

function finalizeCommentary(
  lines: CommentaryDialogueLine[],
  moment: DetectedMoment,
  persona: CommentatorPersona
): GeneratedCommentary {
  return {
    text: formatDisplayText(lines),
    speechText: formatPlainSpeechText(lines),
    moment,
    persona,
    banter: lines.length >= 2,
    lines,
  };
}

export async function generateCommentaryWithMeta(ctx: ScoreContext): Promise<GeneratedCommentary> {
  const persona: CommentatorPersona = ctx.persona || 'kabir';
  const moment = detectMatchMoment(ctx);
  const useBanter = shouldUseDualHostBanter(ctx, moment);
  const { system, user } = buildDualScriptPrompt(ctx, moment, persona, useBanter);

  // Primary: Gemini text via Interactions API
  const gemini = getGeminiClient();
  if (gemini) {
    try {
      const interaction = await gemini.interactions.create({
        model: 'gemini-helium',
        input: user,
        system_instruction: system,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      const parsed = parseCommentaryJson(interaction.output_text || '', persona, moment.excitement, useBanter);
      if (parsed) return finalizeCommentary(parsed, moment, persona);
    } catch (e: any) {
      console.warn('[CMT] Gemini text failed:', e?.message || e);
    }
  }

  // Secondary: Groq LLM fallback
  const groq = getGroq();
  if (groq) {
    try {
      const response = await groq.chat.completions.create({
        model: 'openai/gpt-oss-20b',
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_tokens: 320,
        temperature: 0.9,
        reasoning_effort: 'low',
      } as any);
      const parsed = parseCommentaryJson(response.choices[0]?.message?.content || '', persona, moment.excitement, useBanter);
      if (parsed) return finalizeCommentary(parsed, moment, persona);
    } catch (e: any) {
      console.warn('[CMT] Groq text failed:', e?.message || e);
    }
  }

  // Guaranteed realistic Roman + Devanagari fallback with big-moment Kabir + Meera banter
  return finalizeCommentary(buildFallbackLines(ctx, moment, persona), moment, persona);
}

export async function generateCommentary(ctx: ScoreContext): Promise<string> {
  const res = await generateCommentaryWithMeta(ctx);
  return res.text;
}
