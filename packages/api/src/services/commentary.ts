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
}

export interface DetectedMoment {
  tag: string;
  label: string;
  excitement: MomentExcitement;
}

export interface GeneratedCommentary {
  text: string;
  moment: DetectedMoment;
  persona: CommentatorPersona;
}

export function resolvePersonaFromVoice(voice?: string | null): CommentatorPersona {
  const clean = String(voice || '').trim().toLowerCase();
  if (['meera', 'swara', 'kore', 'zephyr', 'radhika', 'maya'].includes(clean)) return 'meera';
  return 'kabir';
}

// CWE-94: sanitize all user-supplied strings before injecting into LLM prompt
function sanitizeForPrompt(value: string, maxLen = 60): string {
  return value.replace(/[^\w\s\-.,&']/g, '').slice(0, maxLen).trim();
}

// Remove inline TTS expression tags so UI ticker & free Edge/Google TTS stay crystal clean.
export function stripSpeechTags(text: string): string {
  return text
    .replace(/<(?:laugh|gasp|breath|chuckle|sigh|cheer)>/gi, ' ')
    .replace(/\|(?:yeah|mhm|haha|arre|ooh|wah)\|/gi, ' ')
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

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Rich, natural, moment-aware Hinglish fallback commentary so AI commentary
 * never goes silent or sounds robotic even when an external LLM key is busy.
 */
function buildFallbackCommentary(ctx: ScoreContext, moment: DetectedMoment, persona: CommentatorPersona): string {
  const b = sanitizeForPrompt(ctx.batter || 'Batter', 24) || 'Batter';
  const bw = sanitizeForPrompt(ctx.bowler || 'Bowler', 24) || 'Bowler';
  const ball = String(ctx.ball || '').toUpperCase().trim();
  const team = sanitizeForPrompt(ctx.battingTeam || 'team', 26) || 'team';
  const runsNeeded = ctx.inning === 2 && ctx.target ? Math.max(0, ctx.target - ctx.runs) : null;
  const ballsLeft = Math.max(0, Math.round((ctx.totalOvers - ctx.overs) * 6));
  const chaseNote = runsNeeded !== null && runsNeeded > 0 ? ` Ab ${ballsLeft} balls mein sirf ${runsNeeded} chahiye!` : '';

  if (moment.tag === 'HAT-TRICK') {
    return persona === 'meera'
      ? `Arre ruko sab! ${bw} ne phir wicket uda di, ab hat-trick ball aa rahi hai! Stadium ki saansein atak gayi hain!`
      : `Oye hoye! Ek aur gaya! ${bw} ab hat-trick par khade hain bhai, pure ground mein sannata aur shor ek saath!`;
  }
  if (moment.tag === 'STREAK' && ball === '6') {
    return persona === 'meera'
      ? `Do balls, do chhakke! ${b} aaj alag hi mood mein hain, ${bw} soch rahe hain ball kahan chhupayein!${chaseNote}`
      : `Arre bhai sahab! Back to back SIX! ${b} ne ${bw} ka poora hisaab bigaad diya, ball phir chhat ke paar!${chaseNote}`;
  }
  if (moment.tag === 'STREAK' && ball === '4') {
    return persona === 'meera'
      ? `Lagataar do chauke! ${b} ke bat se aag nikal rahi hai, fielders bas haath jhaad kar dekh rahe hain!`
      : `Boom! Phir se chauka! ${b} ne gap ko Google Maps par dhoondh rakha hai bhai, pure timing!`;
  }
  if (ball === '6') {
    return pick(
      persona === 'meera'
        ? [
            `Uff! Kya shot maara hai ${b} ne! Ball hawa mein udi aur seedha boundary ke paar!${chaseNote}`,
            `Shandar chhakka! ${b} ki timing dekh kar ${bw} ki muskaan gayab ho gayi hai!${chaseNote}`,
            `Seedha crowd mein! ${b} ne bina ruke chhakka jad diya, ${team} ka score tezi se bhaag raha hai!`,
          ]
        : [
            `Arre bhai sahab! Ball gayi seedha aasmaan mein! ${b} ne ${bw} ko maara karara chhakka!${chaseNote}`,
            `Oye hoye! Pure helicopter wali feeling! ${b} ka yeh SIX pura ground yaad rakhega!${chaseNote}`,
            `Dhamaka maximum! Bat se awaaz aayi tak aur ball mili direct gallery mein, kamaal ${b}!`,
          ]
    );
  }
  if (ball === '4') {
    return pick(
      persona === 'meera'
        ? [
            `Kamaal ka chauka! ${b} ne ${bw} ki ball ko bade pyar se boundary tak bhej diya!`,
            `Gap mila aur bullet ki tarah chaar run! ${b} aaj full control mein lag rahe hain.`,
            `Crisp cover drive, chaar run! Fielder ne try toh kiya par ball ne bye bol diya!`,
          ]
        : [
            `Fatafat chauka! ${b} ne aisa maara ki fielder sirf photo kheench paaya!`,
            `Shandar shot bhai! ${bw} ke against ${b} ki yeh boundary ekdum paisa vasool thi.`,
            `Seedha gap mein aur chaar run! ${team} ke dugout mein full taaliyan baj rahi hain!`,
          ]
    );
  }
  if (ball === 'W') {
    return pick(
      persona === 'meera'
        ? [
            `Oh ho, WICKET! ${bw} ne ${b} ko out kar diya! Match mein zabardast twist aa gaya hai!${chaseNote}`,
            `Big breakthrough! ${b} ko lautna padega, ${bw} ki smart bowling ne kaam kar diya!`,
            `Gaya! Kya celebration hai ${bw} ka! Ab nayi jodi par saara pressure hai.`,
          ]
        : [
            `Balle balle! Gilli udd gayi bhai! ${bw} ne ${b} ka kaam tamaam kar diya!${chaseNote}`,
            `Out hai bhai, bada wicket! ${b} yaqeen nahi kar paa rahe, ${bw} full aag mein hain!`,
            `Khatam tata bye-bye! ${bw} ne zabardast jaal bichhaya aur ${b} phans gaye!`,
          ]
    );
  }
  if (ball === 'NB') {
    return persona === 'meera'
      ? `Arre ${bw}, pair line se bahar! No ball ka matlab hai ${b} ke liye chamchamaati FREE HIT!`
      : `Oye ${bw}, line dekho bhai! No ball mil gayi aur ab ${b} ko mila FREE HIT ka golden ticket!`;
  }
  if (ball === 'WD') {
    return persona === 'meera'
      ? `Thodi si bhatak gayi ${bw} ki line, wide ball! ${team} ko muft mein ek run mil gaya.`
      : `Umpire ne haath khol diye bhai, wide ball! ${bw} ne ${team} ko ek bonus tofa de diya.`;
  }
  if (moment.tag === 'PRESSURE') {
    return persona === 'meera'
      ? `Teesra dot ball lagataar! ${bw} ne ${b} ko baandh kar rakh diya hai, ab bada shot aane wala hai!`
      : `Teen lagataar dot! ${bw} ne full jaam laga diya hai bhai, ${b} ke upar pressure sky-high!`;
  }
  if (ball === '0') {
    return pick(
      persona === 'meera'
        ? [
            `Achhi tight ball ${bw} ki, ${b} ko ek bhi run nahi mila.`,
            `Solid defence ${b} ka, par run abhi bhi ruka hua hai.`,
          ]
        : [
            `Khaali ball! ${bw} ne bilkul haath nahi khulne diya ${b} ko.`,
            `Dot ball bhai! Match mein chuppi aur bowler ka confidence dono upar!`,
          ]
    );
  }
  return pick(
    persona === 'meera'
      ? [
          `Smart batting ${b} ki, strike rotate karke scoreboard chalta rakha. Score ${ctx.runs}/${ctx.wickets}.${chaseNote}`,
          `Pyaar se run nikala ${b} ne, ${team} bina risk liye aage badh raha hai.${chaseNote}`,
        ]
      : [
          `Badiya bhaag kar run nikala ${b} ne! Score ab ${ctx.runs} par ${ctx.wickets}.${chaseNote}`,
          `Simple cricket bhai, ${b} ne strike ghumayi aur ${bw} ki rhythm thodi todi.${chaseNote}`,
        ]
  );
}

function buildHinglishPrompt(ctx: ScoreContext, moment: DetectedMoment, persona: CommentatorPersona): { system: string; user: string } {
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

  const personaStyle =
    persona === 'meera'
      ? `Tu "Meera" hai — sharp, witty, lively Indian female cricket host! Crisp Hinglish, teasing wit, playful broadcast charm, natural female grammar ("main dekh rahi hoon", "lag raha hai").`
      : `Tu "Kabir" hai — energetic, funny Indian male gully-stadium commentator! Full josh, desi comic timing, expressive punchlines, natural male grammar ("bhai sahab", "dekh raha hoon").`;

  const system = `${personaStyle}
RULES (strict):
- SIRF natural Hinglish mein bol (Hindi words Roman letters mein). Pure English bilkul mat bol.
- Match moment ko dhyan mein rakh kar genuine reaction de: "${moment.label}" (Mood: ${moment.excitement}).
- Real live cricket broadcaster jaisa feel ho — natural punctuation (!, —, ...) use kar taki TTS voice mein proper pause aur energy aaye.
${tournamentRule}
- KABHI BHI angle-bracket tags (<laugh>, <gasp>, <breath>) ya pipe tags mat likhna — sirf spoken plain text.
- Sirf 1 se 2 chhote punchy sentences (16 se 28 words total).
- Batter aur bowler ka naam naturally use kar.
- No emojis, no hashtags, no markdown.`;

  const user = `${competitionLine}
Moment: ${moment.tag} — ${moment.label}
Ball: ${safeBall}
Batter: ${safeBatter}
Bowler: ${safeBowler}
Score: ${safeBattingTeam} ${ctx.runs}/${ctx.wickets} in ${ctx.overs}/${ctx.totalOvers} overs (vs ${safeBowlingTeam})
Situation: ${situation}
Recent balls: ${safeLastBalls}

Is ball par ek realistic, mazedar, live-match jaisi Hinglish commentary line bol:`;

  return { system, user };
}

export async function generateCommentaryWithMeta(ctx: ScoreContext): Promise<GeneratedCommentary> {
  const persona: CommentatorPersona = ctx.persona || 'kabir';
  const moment = detectMatchMoment(ctx);
  const { system, user } = buildHinglishPrompt(ctx, moment, persona);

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
      const text = stripSpeechTags((interaction.output_text || '').replace(/[*_#`]/g, '')).trim();
      if (text) return { text, moment, persona };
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
        max_tokens: 140,
        temperature: 0.92,
        reasoning_effort: 'low',
      } as any);
      const text = stripSpeechTags((response.choices[0]?.message?.content?.trim() || '').replace(/[*_#`]/g, ''));
      if (text) return { text, moment, persona };
    } catch (e: any) {
      console.warn('[CMT] Groq text failed:', e?.message || e);
    }
  }

  // Guaranteed realistic Hinglish fallback (zero dead silence)
  return {
    text: buildFallbackCommentary(ctx, moment, persona),
    moment,
    persona,
  };
}

export async function generateCommentary(ctx: ScoreContext): Promise<string> {
  const res = await generateCommentaryWithMeta(ctx);
  return res.text;
}
