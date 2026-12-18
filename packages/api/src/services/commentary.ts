import Groq from 'groq-sdk';

let groqClient: Groq | null = null;
function getGroq(): Groq | null {
  if (!process.env.GROQ_API_KEY) return null;
  if (!groqClient) groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
  return groqClient;
}

export type CommentaryMood = 'wicket' | 'six' | 'four' | 'clutch' | 'steady';
export type CommentaryLanguage = 'en' | 'hi';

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
}

export interface CommentaryResult {
  text: string;
  en: string;
  hi: string;
  mood: CommentaryMood;
  lang: CommentaryLanguage;
  source: 'groq' | 'fallback';
}

// Sanitize all user-supplied strings before injecting into LLM prompt
function sanitizeForPrompt(value: string, maxLen = 50): string {
  return String(value ?? '').replace(/[^\w\s\-\.]/g, '').trim().slice(0, maxLen);
}

function stripArtifacts(text: string): string {
  return text
    .replace(/[*_#`~>]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function classifyCommentaryMood(ctx: ScoreContext): CommentaryMood {
  const b = (ctx.ball || '').toUpperCase();
  if (b === 'W' || b === 'RO' || b.startsWith('RO+')) return 'wicket';
  if (b === '6' || b === 'FH-6' || b === 'NB+6') return 'six';
  if (b === '4' || b === 'FH-4' || b === 'NB+4') return 'four';

  const ballsUsed = Math.floor(ctx.overs) * 6 + Math.round((ctx.overs % 1) * 10);
  const ballsLeft = Math.max(0, Math.round(ctx.totalOvers * 6) - ballsUsed);
  const need = ctx.inning === 2 && ctx.target ? Math.max(0, ctx.target - ctx.runs) : 0;

  if (
    b.startsWith('NB') ||
    b.startsWith('FH-') ||
    (ctx.inning === 2 && ctx.target && need > 0 && ((ballsLeft <= 18 && need <= 36) || ctx.rrr >= 10))
  ) {
    return 'clutch';
  }
  return 'steady';
}

export function buildFallbackCommentary(
  ctx: ScoreContext,
  mood: CommentaryMood = classifyCommentaryMood(ctx),
): { en: string; hi: string } {
  const batter = sanitizeForPrompt(ctx.batter || 'Batter', 32) || 'Batter';
  const bowler = sanitizeForPrompt(ctx.bowler || 'Bowler', 32) || 'Bowler';
  const team = sanitizeForPrompt(ctx.battingTeam || 'The batting side', 40) || 'The batting side';
  const b = (ctx.ball || '').toUpperCase();
  const chaseNoteEn =
    ctx.inning === 2 && ctx.target && ctx.target > ctx.runs
      ? ` Need ${ctx.target - ctx.runs} more!`
      : '';
  const chaseNoteHi =
    ctx.inning === 2 && ctx.target && ctx.target > ctx.runs
      ? ` अब जीत के लिए ${ctx.target - ctx.runs} रन चाहिए!`
      : '';

  if (mood === 'wicket') {
    if (b === 'RO' || b.startsWith('RO+')) {
      return {
        en: `RUN OUT! Massive mix-up in the middle and ${batter} has to walk back! ${team} are ${ctx.runs} for ${ctx.wickets}.`,
        hi: `अरे ये क्या हुआ! रन आउट — ${batter} क्रीज़ से बाहर रह गए! बड़ा झटका ${team} को, स्कोर ${ctx.runs} पर ${ctx.wickets} विकेट।`,
      };
    }
    return {
      en: `BOWLED HIM! What a breakthrough by ${bowler} — ${batter} departs and the crowd erupts! ${team} ${ctx.runs} for ${ctx.wickets}.`,
      hi: `ख़त्म! कमाल कर दिया ${bowler} ने — ${batter} सीधा आउट! मैदान में ज़बरदस्त शोर, स्कोर ${ctx.runs} पर ${ctx.wickets}!`,
    };
  }

  if (mood === 'six') {
    return {
      en: `MASSIVE SIX! ${batter} launches ${bowler} high over the ropes! Clean strike — ${team} move to ${ctx.runs} for ${ctx.wickets}.${chaseNoteEn}`,
      hi: `ग़ज़ब का छक्का! वाह ${batter} — ${bowler} की गेंद को सीधा बाउंड्री के पार भेजा! स्कोर ${ctx.runs} पर ${ctx.wickets}.${chaseNoteHi}`,
    };
  }

  if (mood === 'four') {
    return {
      en: `CRACKING FOUR! ${batter} threads the gap off ${bowler} — pure timing to the fence!${chaseNoteEn}`,
      hi: `कमाल का चौका! ${batter} का बेहतरीन शॉट, ${bowler} के पास कोई मौका नहीं — सीधा बाउंड्री!${chaseNoteHi}`,
    };
  }

  if (b.startsWith('NB')) {
    return {
      en: `NO BALL by ${bowler}! Pressure mounting — free hit coming up next for ${batter}!${chaseNoteEn}`,
      hi: `ओहो, नो बॉल ${bowler} की तरफ से! अगली गेंद फ्री हिट होगी, ${batter} के पास सुनहरा मौका!${chaseNoteHi}`,
    };
  }

  if (b.startsWith('WD')) {
    return {
      en: `Wide signalled down the leg side by ${bowler} — bonus run for ${team}.`,
      hi: `वाइड बॉल ${bowler} की, एक अतिरिक्त रन मिला ${team} को।`,
    };
  }

  if (mood === 'clutch') {
    return {
      en: `Tight delivery from ${bowler}, ${batter} works it for ${b === '0' ? 'no run' : `${b} runs`} — every ball counts now!${chaseNoteEn}`,
      hi: `साँसें थाम देने वाला पल! ${bowler} की सटीक गेंद, ${batter} ने ${b === '0' ? 'कोई रन नहीं लिया' : `${b} रन बटोरे`}!${chaseNoteHi}`,
    };
  }

  if (b === '0') {
    return {
      en: `Dot ball! Disciplined line from ${bowler}, ${batter} defends solidly. ${team} ${ctx.runs} for ${ctx.wickets}.`,
      hi: `डॉट बॉल! ${bowler} की कसी हुई गेंदबाज़ी, ${batter} को कोई मौका नहीं दिया।`,
    };
  }

  return {
    en: `${batter} rotates the strike cleanly off ${bowler} for ${b} — ${team} at ${ctx.runs} for ${ctx.wickets}.${chaseNoteEn}`,
    hi: `${batter} ने समझदारी से ${b} रन चुरा लिए ${bowler} की गेंद पर — स्कोर ${ctx.runs} पर ${ctx.wickets}.${chaseNoteHi}`,
  };
}

export async function generateExpressiveCommentary(
  ctx: ScoreContext,
  opts?: { lang?: CommentaryLanguage },
): Promise<CommentaryResult> {
  const lang: CommentaryLanguage = opts?.lang === 'hi' ? 'hi' : 'en';
  const mood = classifyCommentaryMood(ctx);
  const fallback = buildFallbackCommentary(ctx, mood);
  const groq = getGroq();

  if (!groq) {
    return {
      text: lang === 'hi' ? fallback.hi : fallback.en,
      en: fallback.en,
      hi: fallback.hi,
      mood,
      lang,
      source: 'fallback',
    };
  }

  const ballDesc: Record<string, string> = {
    '0': 'dot ball — no run',
    '1': 'single run',
    '2': 'two runs',
    '3': 'three runs',
    '4': 'FOUR — boundary!',
    '6': 'SIX — maximum!',
    'W': 'WICKET!',
    'WD': 'wide ball',
    'NB': 'no ball — free hit next',
    'RO': 'RUN OUT wicket!',
  };

  const safeBatter      = sanitizeForPrompt(ctx.batter || 'Batter');
  const safeBowler      = sanitizeForPrompt(ctx.bowler || 'Bowler');
  const safeBattingTeam = sanitizeForPrompt(ctx.battingTeam || 'Team A', 60);
  const safeBowlingTeam = sanitizeForPrompt(ctx.bowlingTeam || 'Team B', 60);
  const safeBall        = ballDesc[ctx.ball] ?? sanitizeForPrompt(ctx.ball, 12);
  const safeLastBalls   = ctx.lastBalls.slice(-3).map((b) => sanitizeForPrompt(b, 6)).join(', ') || 'match start';

  const ballsUsed = Math.floor(ctx.overs) * 6 + Math.round((ctx.overs % 1) * 10);
  const ballsLeft = Math.max(0, Math.round(ctx.totalOvers * 6) - ballsUsed);
  const situation = ctx.inning === 2 && ctx.target
    ? `Chasing ${ctx.target}, need ${Math.max(0, ctx.target - ctx.runs)} runs in ${ballsLeft} balls. RRR: ${ctx.rrr}`
    : `First innings, CRR: ${ctx.crr}`;

  const moodHint: Record<CommentaryMood, string> = {
    wicket: 'Explosive, stunned stadium roar! Dramatic pause after the exclamation.',
    six: 'High-voltage celebration! Punchy short phrases with exclamation marks.',
    four: 'Crisp, upbeat boundary excitement!',
    clutch: 'Edge-of-seat tension, urgent crunch-time cadence!',
    steady: 'Warm, crisp, conversational flow keeping viewers locked in.',
  };

  const prompt = `You are a real live stadium cricket broadcaster (like Hindi/English IPL TV commentary).
Generate BOTH an English line and a lively Indian Hindi/Hinglish line for this exact ball.

Mood: ${mood.toUpperCase()} — ${moodHint[mood]}
Ball: ${safeBall}
Batter: ${safeBatter}
Bowler: ${safeBowler}
Score: ${safeBattingTeam} vs ${safeBowlingTeam} — ${ctx.runs}/${ctx.wickets} in ${ctx.overs} overs (${ctx.totalOvers} ov match)
${situation}
Last 3 balls: ${safeLastBalls}

Output EXACTLY two lines in plain text (no markdown, no bold, no hashtags, no emojis):
EN: <1-2 natural spoken English broadcast sentences>
HI: <1-2 expressive Hindi broadcast sentences in Devanagari Hindi mixed naturally with English cricket words/names like बाउंड्री, छक्का, ओवर, विकेट, फ्री हिट, और natural pauses like "—" and "!" so a Hindi neural voice sounds thrilled and real>`;

  try {
    const params = {
      model: 'openai/gpt-oss-20b',
      messages: [{ role: 'user' as const, content: prompt }],
      max_tokens: 260,
      temperature: 0.85,
      reasoning_effort: 'low' as const,
    };

    const response = await Promise.race([
      groq.chat.completions.create(params as any),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Groq commentary timeout')), 4500)),
    ]);

    const raw = response.choices[0]?.message?.content?.trim() || '';
    const enMatch = raw.match(/(?:^|\n)\s*EN\s*:\s*(.+)/i);
    const hiMatch = raw.match(/(?:^|\n)\s*HI\s*:\s*(.+)/i);

    const en = stripArtifacts(enMatch?.[1] || '') || fallback.en;
    const hi = stripArtifacts(hiMatch?.[1] || '') || fallback.hi;

    return {
      text: lang === 'hi' ? hi : en,
      en,
      hi,
      mood,
      lang,
      source: enMatch || hiMatch ? 'groq' : 'fallback',
    };
  } catch (err: any) {
    console.warn('[CMT] Groq fallback activated:', err?.message || err);
    return {
      text: lang === 'hi' ? fallback.hi : fallback.en,
      en: fallback.en,
      hi: fallback.hi,
      mood,
      lang,
      source: 'fallback',
    };
  }
}

export async function generateCommentary(
  ctx: ScoreContext,
  opts?: { lang?: CommentaryLanguage },
): Promise<string> {
  const res = await generateExpressiveCommentary(ctx, opts);
  return res.text;
}
