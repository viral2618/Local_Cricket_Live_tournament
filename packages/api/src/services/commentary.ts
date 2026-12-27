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

export function detectMatchMoment(ctx: ScoreContext): DetectedMoment {
  const ball = String(ctx.ball || '').toUpperCase().trim();
  const prev = (ctx.lastBalls || []).slice(0, -1).map((b) => String(b).toUpperCase().trim());
  const lastOne = prev[prev.length - 1] || '';
  const lastTwo = prev[prev.length - 2] || '';
  const ballsLeft = Math.max(0, Math.round((ctx.totalOvers - ctx.overs) * 6));
  const runsNeeded = ctx.inning === 2 && ctx.target ? Math.max(0, ctx.target - ctx.runs) : null;
  const deathThriller = ctx.inning === 2 && ballsLeft <= 12 && runsNeeded !== null && runsNeeded > 0 && runsNeeded <= 28;

  if (ball === 'W' && lastOne === 'W') {
    return { tag: 'HAT-TRICK', label: 'Hat-trick ball loading!', excitement: 'drama' };
  }
  if (ball === '6' && lastOne === '6') {
    return { tag: 'STREAK', label: 'Back-to-back SIXES! Fire mode on!', excitement: 'hype' };
  }
  if (ball === '4' && lastOne === '4') {
    return { tag: 'STREAK', label: 'Back-to-back FOURS! Pure timing!', excitement: 'hype' };
  }
  if (ball === '6' && deathThriller) {
    return { tag: 'CLUTCH', label: 'Clutch death-over MAXIMUM!', excitement: 'hype' };
  }
  if (ball === 'W' && deathThriller) {
    return { tag: 'TWIST', label: 'Huge death-over twist! Match palat gaya!', excitement: 'drama' };
  }
  if (ball === 'NB') {
    return { tag: 'FREE HIT', label: 'No ball! Free hit incoming!', excitement: 'drama' };
  }
  if (ball === 'W') {
    return { tag: 'WICKET', label: 'Wicket down! Big breakthrough!', excitement: 'drama' };
  }
  if (ball === '6') {
    return { tag: 'SIX', label: 'Massive maximum into the crowd!', excitement: 'hype' };
  }
  if (ball === '4') {
    return { tag: 'FOUR', label: 'Crisp boundary to the fence!', excitement: 'lively' };
  }
  if (ball === '0' && lastOne === '0' && lastTwo === '0') {
    return { tag: 'PRESSURE', label: 'Three dots in a row! Serious squeeze!', excitement: 'lively' };
  }
  if (ball === 'WD') {
    return { tag: 'WIDE', label: 'Free extra run for batting side!', excitement: 'calm' };
  }
  if (ball === '0') {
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

function countTrailing(balls: string[], target: string | string[]): number {
  const targets = new Set(Array.isArray(target) ? target : [target]);
  let count = 0;
  for (let i = balls.length - 1; i >= 0; i--) {
    const norm = String(balls[i] || '').toUpperCase().trim();
    if (targets.has(norm)) count++;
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

  const sixRun = countTrailing(teamBalls, '6');
  const fourRun = countTrailing(teamBalls, '4');
  const dotRun = countTrailing(teamBalls, '0');
  const wicketRun = countTrailing(teamBalls, 'W');
  const wideRun = countTrailing(teamBalls, 'WD');
  const lastFourBoundaries = teamBalls.slice(-4).filter((b) => b === '4' || b === '6').length;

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
  const batSixRun = countTrailing(batBalls, '6');
  const batFourRun = countTrailing(batBalls, '4');
  const batDotRun = countTrailing(batBalls, '0');
  if (batSixRun >= 2 && sixRun < 2) streaks.push(`${batter} ne apni pichli ${batSixRun} balls par lagataar chhakke maare hain!`);
  else if (batFourRun >= 2 && fourRun < 2) streaks.push(`${batter} ne apni pichli ${batFourRun} balls par lagataar chauke maare hain!`);
  if (batDotRun >= 3 && dotRun < 3) streaks.push(`${batter} apni pichli ${batDotRun} balls par run nahi nikaal paaye!`);

  // Per-bowler personal streaks
  const bowlDotRun = countTrailing(bowlBalls, '0');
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
    else if (bwWkts === 2 && String(ctx.ball || '').toUpperCase().trim() === 'W') {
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
  for (const raw of recentLines.slice(-3)) {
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
  const fresh = options.filter((opt) => {
    const norm = opt.text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
    return !bannedOpeners.some((opener) => opener && norm.startsWith(opener));
  });
  return pick(fresh.length ? fresh : options);
}

/**
 * Rich, natural Roman screen + Devanagari speech fallback commentary so both
 * pronunciation and Kabir + Meera studio banter feel alive even without LLM keys.
 */
function buildFallbackLines(ctx: ScoreContext, moment: DetectedMoment, persona: CommentatorPersona): CommentaryDialogueLine[] {
  const b = sanitizeForPrompt(ctx.batter || 'Batter', 24) || 'Batter';
  const bw = sanitizeForPrompt(ctx.bowler || 'Bowler', 24) || 'Bowler';
  const ball = String(ctx.ball || '').toUpperCase().trim();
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
        ? [{
            text: `Arre ruko sab! ${bw} ne phir wicket uda di, ab hat-trick ball aa rahi hai!`,
            speechText: `अरे रुको सब! ${bw} ने फिर विकेट उड़ा दी, अब हैट्रिक बॉल आ रही है!`,
            geminiSpeechText: `<gasp> अरे रुको सब! ${bw} ने फिर विकेट उड़ा दी, अब हैट्रिक बॉल आ रही है!`,
          }]
        : [{
            text: `Oye hoye! Ek aur gaya! ${bw} ab hat-trick par khade hain bhai!`,
            speechText: `ओये होये! एक और गया! ${bw} अब हैट्रिक पर खड़े हैं भाई!`,
            geminiSpeechText: `<gasp> ओये होये! एक और गया! ${bw} अब हैट्रिक पर खड़े हैं भाई!`,
          }]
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

  if (moment.tag === 'STREAK' && ball === '6') {
    const lead = pickLine(
      persona,
      persona === 'meera'
        ? [{
            text: `Do balls, do chhakke! ${b} aaj alag hi mood mein hain!${chaseRoman}`,
            speechText: `दो बॉल, दो छक्के! ${b} आज अलग ही मूड में हैं!${chaseDeva}`,
            geminiSpeechText: `<cheer> दो बॉल, दो छक्के! ${b} आज अलग ही मूड में हैं!${chaseDeva}`,
          }]
        : [{
            text: `Arre bhai sahab! Back-to-back SIX! ${b} ne ball phir chhat ke paar bhej di!${chaseRoman}`,
            speechText: `अरे भाई साहब! बैक टू बैक सिक्स! ${b} ने बॉल फिर छत के पार भेज दी!${chaseDeva}`,
            geminiSpeechText: `<cheer> अरे भाई साहब! बैक टू बैक सिक्स! ${b} ने बॉल फिर छत के पार भेज दी!${chaseDeva}`,
          }]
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

  if (moment.tag === 'STREAK' && ball === '4') {
    const lead = pickLine(
      persona,
      persona === 'meera'
        ? [{
            text: `Lagataar do chauke! ${b} ke bat se aag nikal rahi hai!`,
            speechText: `लगातार दो चौके! ${b} के बैट से आग निकल रही है!`,
            geminiSpeechText: `<cheer> लगातार दो चौके! ${b} के बैट से आग निकल रही है!`,
          }]
        : [{
            text: `Boom! Phir se chauka! ${b} ki timing bilkul makkhan hai bhai!`,
            speechText: `बूम! फिर से चौका! ${b} की टाइमिंग बिल्कुल मक्खन है भाई!`,
            geminiSpeechText: `बूम! <laugh> फिर से चौका! ${b} की टाइमिंग बिल्कुल मक्खन है भाई!`,
          }]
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

  if (ball === '6') {
    const lead = pickLine(
      persona,
      persona === 'meera'
        ? [
            {
              text: `Uff! Kya shot maara hai ${b} ne! Ball seedha boundary ke paar!${chaseRoman}`,
              speechText: `उफ़! क्या शॉट मारा है ${b} ने! बॉल सीधा बाउंड्री के पार!${chaseDeva}`,
              geminiSpeechText: `<gasp> उफ़! क्या शॉट मारा है ${b} ने! बॉल सीधा बाउंड्री के पार!${chaseDeva}`,
            },
            {
              text: `Shandar chhakka! ${b} ki timing dekh kar sab hairaan reh gaye!${chaseRoman}`,
              speechText: `शानदार छक्का! ${b} की टाइमिंग देख कर सब हैरान रह गए!${chaseDeva}`,
              geminiSpeechText: `<cheer> शानदार छक्का! ${b} की टाइमिंग देख कर सब हैरान रह गए!${chaseDeva}`,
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
              text: `Seedha gallery mein delivery bhai, ekdum paisa vasool!`,
              speechText: `सीधा गैलरी में डिलीवरी भाई, एकदम पैसा वसूल!`,
              geminiSpeechText: `<chuckle> सीधा गैलरी में डिलीवरी भाई, एकदम पैसा वसूल!`,
            },
          ],
      true
    );
    return [lead, react];
  }

  if (ball === '4') {
    const lead = pickLine(
      persona,
      persona === 'meera'
        ? [
            {
              text: `Kamaal ka chauka! ${b} ne gap mein bullet jaisa shot khela!`,
              speechText: `कमाल का चौका! ${b} ने गैप में बुलेट जैसा शॉट खेला!`,
              geminiSpeechText: `कमाल का चौका! ${b} ने गैप में बुलेट जैसा शॉट खेला!`,
            },
            {
              text: `Crisp boundary! ${b} ne ${bw} ki ball ko boundary tak bhej diya!`,
              speechText: `क्रिस्प बाउंड्री! ${b} ने ${bw} की बॉल को बाउंड्री तक भेज दिया!`,
              geminiSpeechText: `क्रिस्प बाउंड्री! ${b} ने ${bw} की बॉल को बाउंड्री तक भेज दिया!`,
            },
          ]
        : [
            {
              text: `Fatafat chauka! ${b} ne aisa maara ki fielder sirf dekh paaya!`,
              speechText: `फटाफट चौका! ${b} ने ऐसा मारा कि फील्डर सिर्फ देख पाया!`,
              geminiSpeechText: `फटाफट चौका! ${b} ने ऐसा मारा कि फील्डर सिर्फ देख पाया!`,
            },
            {
              text: `Seedha gap mein aur chaar run! ${b} aaj full form mein hain!`,
              speechText: `सीधा गैप में और चार रन! ${b} आज फुल फॉर्म में हैं!`,
              geminiSpeechText: `सीधा गैप में और चार रन! ${b} आज फुल फॉर्म में हैं!`,
            },
          ]
    );
    const react = pickLine(
      coHost,
      coHost === 'meera'
        ? [{
            text: `Timing dekho, bilkul effortless boundary thi yeh!`,
            speechText: `टाइमिंग देखो, बिल्कुल आसान बाउंड्री थी यह!`,
            geminiSpeechText: `|yeah| टाइमिंग देखो, बिल्कुल आसान बाउंड्री थी यह!`,
          }]
        : [{
            text: `${team} ke dugout mein full taaliyan baj rahi hain!`,
            speechText: `${team} के डगआउट में फुल तालियाँ बज रही हैं!`,
            geminiSpeechText: `|wah| ${team} के डगआउट में फुल तालियाँ बज रही हैं!`,
          }],
      true
    );
    return [lead, react];
  }

  if (ball === 'W') {
    const lead = pickLine(
      persona,
      persona === 'meera'
        ? [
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
          ]
    );
    const react = pickLine(
      coHost,
      coHost === 'meera'
        ? [{
            text: `Match mein zabardast twist aa gaya hai, ab nayi jodi par saara pressure!`,
            speechText: `मैच में ज़बरदस्त ट्विस्ट आ गया है, अब नई जोड़ी पर सारा प्रेशर!`,
            geminiSpeechText: `|arre| मैच में ज़बरदस्त ट्विस्ट आ गया है, अब नई जोड़ी पर सारा प्रेशर!`,
          }]
        : [{
            text: `Kya celebration hai bhai, poora match palat sakta hai ab!`,
            speechText: `क्या सेलिब्रेशन है भाई, पूरा मैच पलट सकता है अब!`,
            geminiSpeechText: `<breath> क्या सेलिब्रेशन है भाई, पूरा मैच पलट सकता है अब!`,
          }],
      true
    );
    return [lead, react];
  }

  if (ball === 'NB') {
    const lead = pickLine(
      persona,
      persona === 'meera'
        ? [{
            text: `Arre ${bw}, pair line se bahar! No ball aur ${b} ko mila FREE HIT!`,
            speechText: `अरे ${bw}, पैर लाइन से बाहर! नो बॉल और ${b} को मिला फ्री हिट!`,
            geminiSpeechText: `<gasp> अरे ${bw}, पैर लाइन से बाहर! नो बॉल और ${b} को मिला फ्री हिट!`,
          }]
        : [{
            text: `Oye ${bw}, line dekho bhai! No ball mil gayi, ab aa rahi hai FREE HIT!`,
            speechText: `ओये ${bw}, लाइन देखो भाई! नो बॉल मिल गई, अब आ रही है फ्री हिट!`,
            geminiSpeechText: `ओये ${bw}, लाइन देखो भाई! नो बॉल मिल गई, अब आ रही है फ्री हिट!`,
          }]
    );
    const react = pickLine(
      coHost,
      coHost === 'meera'
        ? [{
            text: `Ab toh bada shot pakka lag raha hai, bowler ki dhadkan badh gayi!`,
            speechText: `अब तो बड़ा शॉट पक्का लग रहा है, बॉलर की धड़कन बढ़ गई!`,
            geminiSpeechText: `<chuckle> अब तो बड़ा शॉट पक्का लग रहा है, बॉलर की धड़कन बढ़ गई!`,
          }]
        : [{
            text: `Golden ticket mil gaya hai ${b} ko, ab ball kahan jayegi!`,
            speechText: `गोल्डन टिकट मिल गया है ${b} को, अब बॉल कहाँ जाएगी!`,
            geminiSpeechText: `<laugh> गोल्डन टिकट मिल गया है ${b} को, अब बॉल कहाँ जाएगी!`,
          }],
      true
    );
    return [lead, react];
  }

  if (ball === 'WD') {
    return [pickLine(
      persona,
      persona === 'meera'
        ? [{
            text: `Thodi si bhatak gayi ${bw} ki line, wide ball! ${team} ko ek extra run mil gaya.`,
            speechText: `थोड़ी सी भटक गई ${bw} की लाइन, वाइड बॉल! ${team} को एक एक्स्ट्रा रन मिल गया।`,
          }]
        : [{
            text: `Umpire ne haath khol diye bhai, wide ball! ${bw} ne ek bonus run de diya.`,
            speechText: `अंपायर ने हाथ खोल दिए भाई, वाइड बॉल! ${bw} ने एक बोनस रन दे दिया।`,
          }]
    )];
  }

  if (moment.tag === 'PRESSURE') {
    return [pickLine(
      persona,
      persona === 'meera'
        ? [{
            text: `Teesra dot ball lagataar! ${bw} ne ${b} ko bilkul baandh kar rakh diya hai!`,
            speechText: `तीसरा डॉट बॉल लगातार! ${bw} ने ${b} को बिल्कुल बाँध कर रख दिया है!`,
          }]
        : [{
            text: `Teen lagataar dot! ${bw} ne full jaam laga diya hai bhai, pressure sky-high!`,
            speechText: `तीन लगातार डॉट! ${bw} ने फुल जाम लगा दिया है भाई, प्रेशर बहुत ज़्यादा है!`,
          }]
    )];
  }

  if (ball === '0') {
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
        ]
  );

  if (banter) {
    const react = pickLine(
      coHost,
      coHost === 'meera'
        ? [{
            text: `Har ball ab gold ki tarah keemti hai, chase jam gaya hai!`,
            speechText: `हर बॉल अब गोल्ड की तरह कीमती है, चेज़ जम गया है!`,
          }]
        : [{
            text: `Bhai, last-over pressure saaf dikh raha hai dono taraf!`,
            speechText: `भाई, आख़िरी ओवर का प्रेशर साफ़ दिख रहा है दोनों तरफ़!`,
          }],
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
  const safeBall = ballDesc[ctx.ball] ?? sanitizeForPrompt(ctx.ball, 10);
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
