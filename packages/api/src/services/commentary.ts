import Groq from 'groq-sdk';
import { getGeminiClient } from './gemini';

let groqClient: Groq | null = null;
function getGroq(): Groq | null {
  if (!process.env.GROQ_API_KEY) return null;
  if (!groqClient) groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
  return groqClient;
}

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
}

// CWE-94: sanitize all user-supplied strings before injecting into LLM prompt
function sanitizeForPrompt(value: string, maxLen = 60): string {
  return value.replace(/[^\w\s\-.,&']/g, '').slice(0, maxLen).trim();
}

// Remove inline TTS expression tags so UI ticker & fallback TTS stay clean.
export function stripSpeechTags(text: string): string {
  return text
    .replace(/<(?:laugh|gasp|breath|chuckle|sigh|cheer)>/gi, ' ')
    .replace(/\|(?:yeah|mhm|haha|arre|ooh|wah)\|/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function buildHinglishPrompt(ctx: ScoreContext): { system: string; user: string } {
  const ballDesc: Record<string, string> = {
    '0': 'DOT BALL (zero run — bowler ne band kar diya)',
    '1': 'SINGLE (1 run — pyaar se chori kiya)',
    '2': 'DOUBLE (2 runs — bhag ke nikala)',
    '3': 'TRIPLE (3 runs — marathon daud gaye)',
    '4': 'CHAUKA / FOUR (boundary! bullet shot)',
    '6': 'CHHAKKA / SIX (maximum! stadium ke bahar)',
    'W': 'WICKET OUT (gaya bhai, danda/catch! big drama)',
    'WD': 'WIDE BALL (bowler bhatak gaya)',
    'NB': 'NO BALL (pair bahar, free hit alert)',
  };

  const safeBatter = sanitizeForPrompt(ctx.batter || 'Batter');
  const safeBowler = sanitizeForPrompt(ctx.bowler || 'Bowler');
  const safeBattingTeam = sanitizeForPrompt(ctx.battingTeam || 'Team A', 60);
  const safeBowlingTeam = sanitizeForPrompt(ctx.bowlingTeam || 'Team B', 60);
  const safeTournament = sanitizeForPrompt(ctx.tournamentName || '', 70);
  const safeMatchTitle = sanitizeForPrompt(ctx.matchTitle || '', 80);
  const safeBall = ballDesc[ctx.ball] ?? sanitizeForPrompt(ctx.ball, 10);
  const safeLastBalls = ctx.lastBalls.slice(-3).map((b) => sanitizeForPrompt(b, 5)).join(', ') || 'match shuru';

  const competitionLine = safeTournament
    ? `Tournament: ${safeTournament}`
    : safeMatchTitle
      ? `Match: ${safeMatchTitle}`
      : 'Local Cricket Match';

  const situation =
    ctx.inning === 2 && ctx.target
      ? `Chase chal raha hai: target ${ctx.target}, abhi ${Math.max(0, ctx.target - ctx.runs)} run chahiye ${Math.max(0, Math.round((ctx.totalOvers - ctx.overs) * 6))} balls mein (RRR ${ctx.rrr}).`
      : `First innings, run rate ${ctx.crr}.`;

  const tournamentRule = safeTournament
    ? `- Agar tournament ya cup ka naam lena ho toh SIRF "${safeTournament}" bol — kabhi bhi "IPL" ya kisi aur league ka naam mat bolna.`
    : `- Kabhi bhi "IPL" ya kisi aur league ka naam mat bolna — sirf is match ke teams ya match title ka reference le sakte ho.`;

  const system = `Tu ek mast, hilarious, real Indian comedy cricket commentator hai — bilkul live stadium aur gully cricket Hindi comedy box jaisa!
RULES (strict):
- SIRF Hinglish mein bol (Hindi words in English/Roman letters, e.g. "Arre bhai sahab!", "Kya shot maara hai!", "Ball gayi chhat ke paar!", "Umpire bhi hasne laga!"). BILKUL pure English commentary mat de.
- Tone: Funny, expressive, natural insaan jaisa — halki si desi comedy, masti aur excitement. Koi boring robot line nahi.
${tournamentRule}
- Vocal expression tags sirf 1-2 jagah naturally use kar: <laugh>, <gasp>, <breath>. (Example: 6 pe "<gasp> Arre bhai sahab! ...", funny dot/wide pe "<laugh>").
- Sirf 1 se 2 chhote punchy sentences (max 28 words total).
- Batter aur bowler ka naam naturally bol.
- No emojis, no hashtags, no markdown (**bold** etc.), sirf spoken Hinglish line.`;

  const user = `${competitionLine}
Ball: ${safeBall}
Batter: ${safeBatter}
Bowler: ${safeBowler}
Score: ${safeBattingTeam} ${ctx.runs}/${ctx.wickets} in ${ctx.overs}/${ctx.totalOvers} overs (vs ${safeBowlingTeam})
Situation: ${situation}
Last 3 balls: ${safeLastBalls}

Is ball ki ek zordaar, funny, real-feeling Hinglish comedy commentary line bol:`;

  return { system, user };
}

export async function generateCommentary(ctx: ScoreContext): Promise<string> {
  const { system, user } = buildHinglishPrompt(ctx);

  // Primary: Google Gemini (gemini-helium via Interactions API)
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
      const text = (interaction.output_text || '').replace(/[*_#`]/g, '').trim();
      if (text) return text;
    } catch (e: any) {
      console.warn('[CMT] Gemini text failed:', e?.message || e);
    }
  }

  // Fallback: Groq with the exact same comedy Hinglish persona
  const groq = getGroq();
  if (!groq) return '';

  const params = {
    model: 'openai/gpt-oss-20b',
    messages: [
      { role: 'system' as const, content: system },
      { role: 'user' as const, content: user },
    ],
    max_tokens: 180,
    temperature: 0.9,
    reasoning_effort: 'low' as const,
  };
  const response = await groq.chat.completions.create(params as any);
  return (response.choices[0]?.message?.content?.trim() || '').replace(/[*_#`]/g, '');
}
