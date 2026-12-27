import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  computeMatchStreaks,
  detectMatchMoment,
  extractOverusedOpeners,
  generateCommentaryWithMeta,
  resolvePersonaFromVoice,
  shouldUseDualHostBanter,
  stripSpeechTags,
  type ScoreContext,
} from '../../packages/api/src/services/commentary';
import { resolveVoiceKey, TTS_VOICES } from '../../packages/api/src/services/tts';

const DEVANAGARI_RE = /[\u0900-\u097F]/;

function makeCtx(overrides: Partial<ScoreContext> = {}): ScoreContext {
  return {
    ball: '1',
    batter: 'Rohit',
    bowler: 'Bumrah',
    runs: 24,
    wickets: 1,
    overs: 2.3,
    totalOvers: 6,
    battingTeam: 'Mumbai XI',
    bowlingTeam: 'Pune Kings',
    inning: 1,
    target: null,
    crr: 9.6,
    rrr: 0,
    lastBalls: ['1', '0', '1'],
    persona: 'kabir',
    ...overrides,
  };
}

describe('commentary Roman/Devanagari split and dual-host banter', () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevGroq = process.env.GROQ_API_KEY;

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROQ_API_KEY;
  });

  afterEach(() => {
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGemini;
    if (prevGroq === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = prevGroq;
  });

  it('strips inline TTS vocal and backchannel tags cleanly', () => {
    const cleaned = stripSpeechTags('<gasp> Arre bhai! |wah| Kya shot maara <laugh>!');
    expect(cleaned).toBe('Arre bhai! Kya shot maara !');
  });

  it('triggers dual-host banter on big moments and keeps routine balls single-speaker', () => {
    const sixCtx = makeCtx({ ball: '6', lastBalls: ['1', '6'] });
    expect(shouldUseDualHostBanter(sixCtx, detectMatchMoment(sixCtx))).toBe(true);

    const fourCtx = makeCtx({ ball: '4', lastBalls: ['1', '4'] });
    expect(shouldUseDualHostBanter(fourCtx, detectMatchMoment(fourCtx))).toBe(true);

    const wicketCtx = makeCtx({ ball: 'W', lastBalls: ['0', 'W'] });
    expect(shouldUseDualHostBanter(wicketCtx, detectMatchMoment(wicketCtx))).toBe(true);

    const freeHitCtx = makeCtx({ ball: 'NB', lastBalls: ['1', 'NB'] });
    expect(shouldUseDualHostBanter(freeHitCtx, detectMatchMoment(freeHitCtx))).toBe(true);

    const dotCtx = makeCtx({ ball: '0', lastBalls: ['1', '0'] });
    expect(shouldUseDualHostBanter(dotCtx, detectMatchMoment(dotCtx))).toBe(false);

    const routineSingleCtx = makeCtx({ ball: '1', overs: 1.2, lastBalls: ['1', '1'] });
    expect(shouldUseDualHostBanter(routineSingleCtx, detectMatchMoment(routineSingleCtx))).toBe(false);

    const deathChaseCtx = makeCtx({
      ball: '1',
      inning: 2,
      target: 60,
      runs: 48,
      overs: 5.0,
      totalOvers: 6,
      lastBalls: ['1', '2', '1'],
    });
    expect(shouldUseDualHostBanter(deathChaseCtx, detectMatchMoment(deathChaseCtx))).toBe(true);
  });

  it('returns Roman Hinglish for UI and Devanagari script for TTS with Kabir + Meera banter on a SIX', async () => {
    const res = await generateCommentaryWithMeta(makeCtx({ ball: '6', lastBalls: ['1', '6'], persona: 'kabir' }));
    expect(res.banter).toBe(true);
    expect(res.lines).toHaveLength(2);
    expect(res.lines[0].speaker).toBe('kabir');
    expect(res.lines[1].speaker).toBe('meera');
    expect(DEVANAGARI_RE.test(res.text)).toBe(false);
    expect(DEVANAGARI_RE.test(res.speechText)).toBe(true);
    expect(res.text).toContain('Kabir:');
    expect(res.text).toContain('Meera:');
    expect(res.text).not.toMatch(/<laugh>|<gasp>|<cheer>|\|wah\|/i);
    expect(res.speechText).not.toMatch(/<laugh>|<gasp>|<cheer>|\|wah\|/i);
  });

  it('respects Meera as lead speaker when Meera voice is selected', async () => {
    const res = await generateCommentaryWithMeta(makeCtx({ ball: 'W', lastBalls: ['0', 'W'], persona: 'meera' }));
    expect(res.banter).toBe(true);
    expect(res.lines[0].speaker).toBe('meera');
    expect(res.lines[1].speaker).toBe('kabir');
    expect(DEVANAGARI_RE.test(res.speechText)).toBe(true);
  });

  it('keeps dot ball commentary single-speaker with Devanagari speechText', async () => {
    const res = await generateCommentaryWithMeta(makeCtx({ ball: '0', lastBalls: ['1', '0'], persona: 'kabir' }));
    expect(res.banter).toBe(false);
    expect(res.lines).toHaveLength(1);
    expect(DEVANAGARI_RE.test(res.text)).toBe(false);
    expect(DEVANAGARI_RE.test(res.speechText)).toBe(true);
  });

  it('configures both Gemini expressive voices and Edge Neural fallback voices cleanly', () => {
    expect(TTS_VOICES.kabir.geminiVoice).toBe('Fenrir');
    expect(TTS_VOICES.meera.geminiVoice).toBe('Kore');
    expect(TTS_VOICES.kabir.edgeVoice).toBe('hi-IN-MadhurNeural');
    expect(TTS_VOICES.meera.edgeVoice).toBe('hi-IN-SwaraNeural');
    expect(resolvePersonaFromVoice('kore')).toBe('meera');
    expect(resolvePersonaFromVoice('fenrir')).toBe('kabir');
    expect(resolveVoiceKey('swara')).toBe('meera');
    expect(resolveVoiceKey('madhur')).toBe('kabir');
  });

  it('detects live batter/bowler mini-streaks and milestones', () => {
    const streakSix = computeMatchStreaks(makeCtx({
      ball: '6',
      lastBalls: ['1', '6', '6'],
      batterRuns: 34,
      batterBalls: 12,
    }));
    expect(streakSix.some((s) => /2 chhakke/i.test(s))).toBe(true);
    expect(streakSix.some((s) => /Rohit/i.test(s) && /34/.test(s))).toBe(true);

    const streakDots = computeMatchStreaks(makeCtx({
      ball: '0',
      lastBalls: ['0', '0', '0'],
      bowlerRecentBalls: ['0', '0', '0'],
      bowlerWickets: 3,
      bowlerRuns: 8,
    }));
    expect(streakDots.some((s) => /3 lagataar dot/i.test(s))).toBe(true);
    expect(streakDots.some((s) => /3 wickets/i.test(s))).toBe(true);
  });

  it('extracts overused opening phrases cleanly from recent lines', () => {
    const openers = extractOverusedOpeners([
      'Kabir: Arre bhai sahab! Massive six — Meera: Wah!',
      'Balle balle! Gilli udd gayi bhai!',
      'Meera: Kamaal ka chauka!',
    ]);
    expect(openers).toContain('arre bhai');
    expect(openers).toContain('balle balle');
    expect(openers).toContain('kamaal ka');
  });

  it('avoids repeating the exact opening phrase in fallback commentary when alternatives exist', async () => {
    for (let i = 0; i < 8; i++) {
      const res = await generateCommentaryWithMeta(
        makeCtx({
          ball: '6',
          lastBalls: ['1', '6'],
          persona: 'kabir',
          recentLines: ['Kabir: Arre bhai sahab! Ball gayi seedha aasmaan mein! — Meera: Wah!'],
        })
      );
      expect(res.lines[0].text.toLowerCase().startsWith('arre bhai')).toBe(false);
    }
  });
});
