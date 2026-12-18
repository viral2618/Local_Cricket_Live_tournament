import Groq from 'groq-sdk';

let groqClient: Groq | null = null;
function getGroq(): Groq | null {
  if (!process.env.GROQ_API_KEY) return null;
  if (!groqClient) groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
  return groqClient;
}

interface ScoreContext {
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

// CWE-94: sanitize all user-supplied strings before injecting into LLM prompt
function sanitizeForPrompt(value: string, maxLen = 50): string {
  return value.replace(/[^\w\s\-\.]/g, '').slice(0, maxLen);
}

export async function generateCommentary(ctx: ScoreContext): Promise<string> {
  const groq = getGroq();
  if (!groq) return '';

  const ballDesc: Record<string, string> = {
    '0': 'dot ball — no run',
    '1': 'single run',
    '2': 'two runs',
    '3': 'three runs',
    '4': 'FOUR — boundary!',
    '6': 'SIX — maximum!',
    'W': 'WICKET!',
    'WD': 'wide ball',
    'NB': 'no ball',
  };

  const safeBatter      = sanitizeForPrompt(ctx.batter || 'Batter');
  const safeBowler      = sanitizeForPrompt(ctx.bowler || 'Bowler');
  const safeBattingTeam = sanitizeForPrompt(ctx.battingTeam || 'Team A', 60);
  const safeBowlingTeam = sanitizeForPrompt(ctx.bowlingTeam || 'Team B', 60);
  const safeBall        = ballDesc[ctx.ball] ?? sanitizeForPrompt(ctx.ball, 10);
  const safeLastBalls   = ctx.lastBalls.slice(-3).map(b => sanitizeForPrompt(b, 5)).join(', ') || 'match start';

  const situation = ctx.inning === 2 && ctx.target
    ? `Chasing ${ctx.target}, need ${ctx.target - ctx.runs} more in ${Math.round((ctx.totalOvers - ctx.overs) * 6)} balls. RRR: ${ctx.rrr}`
    : `First innings, CRR: ${ctx.crr}`;

  const prompt = `You are an energetic IPL-style cricket commentator. Give 1-2 sentences of live commentary for this ball.

Ball: ${safeBall}
Batter: ${safeBatter}
Bowler: ${safeBowler}
Score: ${safeBattingTeam} ${ctx.runs}/${ctx.wickets} in ${ctx.overs} overs (${ctx.totalOvers} over match)
${situation}
Last 3 balls: ${safeLastBalls}

Rules:
- Be energetic and dramatic for 4s, 6s, wickets
- Be brief and factual for dot balls and singles
- Mention batter/bowler names naturally
- No hashtags, no emojis, plain text only
- Max 2 sentences`;

  // reasoning_effort not yet in installed groq-sdk typings — cast keeps runtime value
  const params = {
    model: 'openai/gpt-oss-20b',
    messages: [{ role: 'user' as const, content: prompt }],
    max_tokens: 200,
    temperature: 0.8,
    reasoning_effort: 'low' as const,
  };
  const response = await groq.chat.completions.create(params as any);

  // Strip markdown artifacts (gpt-oss tends to wrap output in **bold**)
  return (response.choices[0]?.message?.content?.trim() || '').replace(/[*_#`]/g, '');
}
