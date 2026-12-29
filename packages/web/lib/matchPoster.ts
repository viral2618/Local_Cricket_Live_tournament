import type { BatterScorecardRow, BowlerScorecardRow, MatchScore } from '@/lib/scoring';

export interface MatchPosterHighlights {
  statusBadge: 'FINAL RESULT' | 'INNINGS BREAK' | 'LIVE UPDATE';
  winner: string | null;
  resultText: string;
  team1Name: string;
  team1Score: string;
  team1Overs: string;
  team2Name: string;
  team2Score: string;
  team2Overs: string;
  hasSecondInnings: boolean;
  topScorer: { name: string; runs: number; balls: number; fours: number; sixes: number; team?: string } | null;
  bestBowler: { name: string; wickets: number; runs: number; overs: string; team?: string } | null;
  motm: { name: string; summary: string } | null;
}

function toBatterArray(card?: Record<string, BatterScorecardRow> | BatterScorecardRow[]): BatterScorecardRow[] {
  if (!card) return [];
  return Array.isArray(card) ? card : Object.values(card);
}

function toBowlerArray(card?: Record<string, BowlerScorecardRow> | BowlerScorecardRow[]): BowlerScorecardRow[] {
  if (!card) return [];
  return Array.isArray(card) ? card : Object.values(card);
}

function legalBallsToOvers(legalBalls: number): string {
  const lb = Math.max(0, Math.floor(legalBalls));
  return `${Math.floor(lb / 6)}.${lb % 6}`;
}

export function computeMatchPosterHighlights(
  score: MatchScore,
  teamA: string,
  teamB: string,
  matchEnded = false,
): MatchPosterHighlights {
  const maxWickets = score.maxWickets ?? 10;
  const isCompleted = Boolean(matchEnded || score.matchOver);
  const chaseWon = score.inning === 2 && score.target !== null && score.runs >= score.target;
  const defenceWon =
    score.inning === 2 &&
    score.target !== null &&
    (score.wickets >= maxWickets || score.overs >= score.totalOvers || isCompleted) &&
    score.runs < score.target;
  const isTie =
    score.inning === 2 &&
    score.target !== null &&
    (score.wickets >= maxWickets || score.overs >= score.totalOvers || isCompleted) &&
    score.runs === score.target - 1;

  let winner: string | null = score.winner || null;
  let resultText = score.resultText || score.result || '';
  if (!resultText) {
    if (chaseWon) {
      winner = score.battingTeam || teamB;
      const wLeft = Math.max(1, maxWickets - score.wickets);
      resultText = `${winner} won by ${wLeft} wicket${wLeft === 1 ? '' : 's'}`;
    } else if (isTie) {
      winner = null;
      resultText = 'Match Tied!';
    } else if (defenceWon) {
      winner = score.bowlingTeam || teamA;
      const margin = Math.max(1, (score.target ?? 0) - score.runs - 1);
      resultText = `${winner} won by ${margin} run${margin === 1 ? '' : 's'}`;
    } else if (score.isInningOver && score.inning === 1) {
      resultText = `Target: ${score.runs + 1} in ${score.totalOvers} overs`;
    } else if (score.inning === 2 && score.target !== null && score.runs < score.target) {
      const need = score.target - score.runs;
      resultText = `${score.battingTeam || teamB} need ${need} run${need === 1 ? '' : 's'}`;
    } else {
      resultText = `${score.battingTeam || teamA} batting`;
    }
  }

  const statusBadge: MatchPosterHighlights['statusBadge'] =
    isCompleted || chaseWon || defenceWon || isTie
      ? 'FINAL RESULT'
      : score.isInningOver && score.inning === 1
        ? 'INNINGS BREAK'
        : 'LIVE UPDATE';

  const first = score.firstInningSummary || null;
  const hasSecondInnings = score.inning === 2 || Boolean(first);
  const team1Name = first?.battingTeam || (score.inning === 2 ? score.bowlingTeam || teamA : score.battingTeam || teamA);
  const team1Score = first
    ? `${first.runs}/${first.wickets}`
    : score.inning === 2 && score.target !== null
      ? `${score.target - 1}`
      : `${score.runs}/${score.wickets}`;
  const team1Overs = first
    ? `${first.overs} ov`
    : score.inning === 2
      ? `${score.totalOvers} ov`
      : `${score.overs}/${score.totalOvers} ov`;

  const team2Name = score.inning === 2 ? score.battingTeam || teamB : score.bowlingTeam || teamB;
  const team2Score = score.inning === 2 ? `${score.runs}/${score.wickets}` : 'Yet to bat';
  const team2Overs = score.inning === 2 ? `${score.overs}/${score.totalOvers} ov` : '';

  // Aggregate batters from both innings + live crease
  const batterMap = new Map<string, { name: string; runs: number; balls: number; fours: number; sixes: number; team?: string }>();
  const addBatter = (b: BatterScorecardRow, team?: string) => {
    const name = (b?.name || '').trim();
    if (!name) return;
    const key = name.toLowerCase();
    const prev = batterMap.get(key);
    if (!prev || b.runs > prev.runs || (b.runs === prev.runs && b.balls > prev.balls)) {
      batterMap.set(key, {
        name,
        runs: Number(b.runs) || 0,
        balls: Number(b.balls) || 0,
        fours: Number(b.fours) || 0,
        sixes: Number(b.sixes) || 0,
        team: team || prev?.team,
      });
    }
  };
  for (const b of toBatterArray(first?.battingCard)) addBatter(b, first?.battingTeam);
  for (const b of toBatterArray(score.battingCard)) addBatter(b, score.battingTeam);
  if (score.batter1Name) {
    addBatter(
      {
        name: score.batter1Name,
        runs: score.batter1Runs,
        balls: score.batter1Balls,
        fours: score.batter1Fours,
        sixes: score.batter1Sixes,
        out: false,
      },
      score.battingTeam,
    );
  }
  if (score.batter2Name) {
    addBatter(
      {
        name: score.batter2Name,
        runs: score.batter2Runs,
        balls: score.batter2Balls,
        fours: score.batter2Fours,
        sixes: score.batter2Sixes,
        out: false,
      },
      score.battingTeam,
    );
  }

  // Aggregate bowlers from both innings + active bowler
  const bowlerMap = new Map<string, { name: string; wickets: number; runs: number; legalBalls: number; overs: string; team?: string }>();
  const addBowler = (bw: BowlerScorecardRow, team?: string, overrideOvers?: string) => {
    const name = (bw?.name || '').trim();
    if (!name) return;
    const key = name.toLowerCase();
    const prev = bowlerMap.get(key);
    const lb = Number(bw.legalBalls) || 0;
    if (!prev || bw.wickets > prev.wickets || (bw.wickets === prev.wickets && lb > prev.legalBalls)) {
      bowlerMap.set(key, {
        name,
        wickets: Number(bw.wickets) || 0,
        runs: Number(bw.runs) || 0,
        legalBalls: lb,
        overs: overrideOvers || legalBallsToOvers(lb),
        team: team || prev?.team,
      });
    }
  };
  for (const bw of toBowlerArray(first?.bowlingCard)) addBowler(bw, first?.bowlingTeam);
  for (const bw of toBowlerArray(score.bowlingCard)) addBowler(bw, score.bowlingTeam);
  if (score.bowlerName) {
    const whole = Math.floor(score.bowlerOvers || 0);
    const part = Math.round(((score.bowlerOvers || 0) - whole) * 10);
    addBowler(
      {
        name: score.bowlerName,
        wickets: score.bowlerWickets || 0,
        runs: score.bowlerRuns || 0,
        legalBalls: whole * 6 + part,
      },
      score.bowlingTeam,
      `${score.bowlerOvers || 0}`,
    );
  }

  const battersSorted = Array.from(batterMap.values()).sort(
    (a, b) => b.runs - a.runs || b.sixes - a.sixes || a.balls - b.balls,
  );
  const bowlersSorted = Array.from(bowlerMap.values()).sort(
    (a, b) => b.wickets - a.wickets || a.runs - b.runs || b.legalBalls - a.legalBalls,
  );

  const topScorer = battersSorted[0] && battersSorted[0].runs > 0 ? battersSorted[0] : battersSorted[0] || null;
  const bestBowler = bowlersSorted[0] && (bowlersSorted[0].wickets > 0 || bowlersSorted[0].legalBalls > 0)
    ? {
        name: bowlersSorted[0].name,
        wickets: bowlersSorted[0].wickets,
        runs: bowlersSorted[0].runs,
        overs: bowlersSorted[0].overs,
        team: bowlersSorted[0].team,
      }
    : null;

  // Player of the Match calculation (matches scoring impact cleanly)
  const impact = new Map<string, { name: string; pts: number; bat?: string; bowl?: string }>();
  for (const b of battersSorted) {
    const k = b.name.toLowerCase();
    const pts = b.runs + b.fours + b.sixes * 2 + (winner && b.team === winner ? 4 : 0);
    const prev = impact.get(k) || { name: b.name, pts: 0 };
    prev.pts += pts;
    if (b.runs > 0) prev.bat = `${b.runs}(${b.balls})`;
    impact.set(k, prev);
  }
  for (const bw of bowlersSorted) {
    const k = bw.name.toLowerCase();
    const pts = bw.wickets * 20 + (winner && bw.team === winner ? 4 : 0);
    const prev = impact.get(k) || { name: bw.name, pts: 0 };
    prev.pts += pts;
    if (bw.wickets > 0) prev.bowl = `${bw.wickets}/${bw.runs}`;
    impact.set(k, prev);
  }
  const bestMvp = Array.from(impact.values()).sort((a, b) => b.pts - a.pts)[0] || null;
  const motm = bestMvp && bestMvp.pts > 0
    ? {
        name: bestMvp.name,
        summary: [bestMvp.bat, bestMvp.bowl].filter(Boolean).join(' & ') || 'Match impact',
      }
    : null;

  return {
    statusBadge,
    winner,
    resultText,
    team1Name,
    team1Score,
    team1Overs,
    team2Name,
    team2Score,
    team2Overs,
    hasSecondInnings,
    topScorer,
    bestBowler,
    motm,
  };
}

export function buildWhatsAppMatchText({
  matchTitle,
  matchVenue,
  score,
  teamA,
  teamB,
  watchUrl,
  matchEnded = false,
}: {
  matchTitle: string;
  matchVenue?: string;
  score: MatchScore | null;
  teamA: string;
  teamB: string;
  watchUrl: string;
  matchEnded?: boolean;
}): string {
  if (!score || (score.runs === 0 && !score.battingTeam)) {
    const venueLine = matchVenue ? `\nGround: ${matchVenue}` : '';
    return `${matchTitle}${venueLine}\nWatch live & free (no app needed): ${watchUrl}`;
  }

  const h = computeMatchPosterHighlights(score, teamA, teamB, matchEnded);
  const lines: string[] = [];
  lines.push(`🏏 *${matchTitle}*`);
  if (h.statusBadge === 'FINAL RESULT') {
    lines.push(`🏆 *${h.resultText}*`);
  } else if (h.statusBadge === 'INNINGS BREAK') {
    lines.push(`⏸️ Innings Break · ${h.resultText}`);
  } else {
    lines.push(`🔴 LIVE · ${h.resultText}`);
  }

  lines.push(`${h.team1Name}: *${h.team1Score}* (${h.team1Overs})`);
  if (h.hasSecondInnings) {
    lines.push(`${h.team2Name}: *${h.team2Score}*${h.team2Overs ? ` (${h.team2Overs})` : ''}`);
  }
  if (h.motm && h.statusBadge === 'FINAL RESULT') {
    lines.push(`⭐ MOTM: *${h.motm.name}* (${h.motm.summary})`);
  }
  if (h.topScorer && h.topScorer.runs > 0) {
    lines.push(`Bat: ${h.topScorer.name} ${h.topScorer.runs}(${h.topScorer.balls})`);
  }
  if (h.bestBowler && h.bestBowler.wickets > 0) {
    lines.push(`Bowl: ${h.bestBowler.name} ${h.bestBowler.wickets}/${h.bestBowler.runs}`);
  }
  if (matchVenue) lines.push(`📍 ${matchVenue}`);
  lines.push(`${h.statusBadge === 'FINAL RESULT' ? 'Highlights & Scorecard' : 'Watch live & DRS'}: ${watchUrl}`);
  return lines.join('\n');
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 3 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

/**
 * Generates a crisp 1080×1350 (4:5 portrait) GullyCast Match Card PNG Blob
 * ready for 1-tap WhatsApp groups, Status, and Instagram sharing.
 */
export async function renderMatchPosterBlob({
  matchTitle,
  matchVenue,
  score,
  teamA,
  teamB,
  matchEnded = false,
}: {
  matchTitle: string;
  matchVenue?: string;
  score: MatchScore;
  teamA: string;
  teamB: string;
  matchEnded?: boolean;
}): Promise<Blob> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const h = computeMatchPosterHighlights(score, teamA, teamB, matchEnded);
  const displayFont = '"Bricolage Grotesque", "Barlow Condensed", "Segoe UI", system-ui, sans-serif';
  const bodyFont = '"Figtree", "DM Sans", "Segoe UI", system-ui, sans-serif';

  // Background — dusk indigo gradient matching GullyCast brand
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#131932');
  bg.addColorStop(0.52, '#1c254a');
  bg.addColorStop(1, '#10152b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle corner glows
  const g1 = ctx.createRadialGradient(180, 140, 20, 180, 140, 520);
  g1.addColorStop(0, 'rgba(243, 197, 58, 0.16)');
  g1.addColorStop(1, 'rgba(243, 197, 58, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(920, 1180, 20, 920, 1180, 560);
  g2.addColorStop(0, 'rgba(95, 196, 138, 0.14)');
  g2.addColorStop(1, 'rgba(95, 196, 138, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  // Outer card frame
  drawRoundedRect(ctx, 48, 48, W - 96, H - 96, 40);
  ctx.strokeStyle = 'rgba(241, 238, 228, 0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top bar: brand + status badge
  ctx.fillStyle = '#f3c53a';
  ctx.font = `800 32px ${displayFont}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('GULLYCAST', 96, 128);

  const badgeBg = h.statusBadge === 'FINAL RESULT' ? '#f3c53a' : h.statusBadge === 'LIVE UPDATE' ? '#e8452c' : '#5fc48a';
  const badgeInk = h.statusBadge === 'LIVE UPDATE' ? '#ffffff' : '#131932';
  ctx.font = `800 22px ${bodyFont}`;
  const badgeW = ctx.measureText(h.statusBadge).width + 52;
  drawRoundedRect(ctx, W - 96 - badgeW, 102, badgeW, 52, 26);
  ctx.fillStyle = badgeBg;
  ctx.fill();
  ctx.fillStyle = badgeInk;
  ctx.textAlign = 'center';
  ctx.fillText(h.statusBadge, W - 96 - badgeW / 2, 129);

  // Matchup Title & Venue
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f1eee4';
  ctx.font = `800 58px ${displayFont}`;
  ctx.fillText(fitText(ctx, matchTitle, W - 192), 96, 236);

  ctx.fillStyle = '#a9acc4';
  ctx.font = `600 26px ${bodyFont}`;
  const metaLine = [matchVenue, score.matchType ? `${score.matchType} · ${score.totalOvers} ov` : '']
    .filter(Boolean)
    .join('  •  ');
  ctx.fillText(fitText(ctx, metaLine || 'Local Cricket Broadcast', W - 192), 96, 294);

  // Scoreboard Card
  drawRoundedRect(ctx, 88, 352, W - 176, h.hasSecondInnings ? 330 : 210, 32);
  ctx.fillStyle = 'rgba(35, 44, 82, 0.9)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(241, 238, 228, 0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Team 1 row
  ctx.fillStyle = '#c3c6d8';
  ctx.font = `700 32px ${bodyFont}`;
  ctx.textAlign = 'left';
  ctx.fillText(fitText(ctx, h.team1Name, 500), 136, 434);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f1eee4';
  ctx.font = `800 72px ${displayFont}`;
  ctx.fillText(h.team1Score, W - 136, 430);
  ctx.fillStyle = '#a9acc4';
  ctx.font = `600 24px ${bodyFont}`;
  ctx.fillText(h.team1Overs, W - 136, 482);

  if (h.hasSecondInnings) {
    ctx.strokeStyle = 'rgba(241, 238, 228, 0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(136, 518);
    ctx.lineTo(W - 136, 518);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f1eee4';
    ctx.font = `700 32px ${bodyFont}`;
    ctx.fillText(fitText(ctx, h.team2Name, 500), 136, 588);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f3c53a';
    ctx.font = `800 72px ${displayFont}`;
    ctx.fillText(h.team2Score, W - 136, 584);
    if (h.team2Overs) {
      ctx.fillStyle = '#a9acc4';
      ctx.font = `600 24px ${bodyFont}`;
      ctx.fillText(h.team2Overs, W - 136, 636);
    }
  }

  // Result Banner
  const resY = h.hasSecondInnings ? 722 : 602;
  drawRoundedRect(ctx, 88, resY, W - 176, 112, 28);
  ctx.fillStyle = h.statusBadge === 'FINAL RESULT' ? 'rgba(243, 197, 58, 0.18)' : 'rgba(95, 196, 138, 0.16)';
  ctx.fill();
  ctx.strokeStyle = h.statusBadge === 'FINAL RESULT' ? 'rgba(243, 197, 58, 0.65)' : 'rgba(95, 196, 138, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = h.statusBadge === 'FINAL RESULT' ? '#f3c53a' : '#7cd4a6';
  ctx.font = `800 40px ${displayFont}`;
  ctx.fillText(fitText(ctx, h.resultText, W - 230), W / 2, resY + 58);

  // Performer Spotlight Cards
  const cardTop = resY + 150;
  if (h.motm) {
    drawRoundedRect(ctx, 88, cardTop, W - 176, 132, 26);
    ctx.fillStyle = 'rgba(243, 197, 58, 0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(243, 197, 58, 0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f3c53a';
    ctx.font = `700 20px ${bodyFont}`;
    ctx.fillText('PLAYER OF THE MATCH', 132, cardTop + 42);
    ctx.fillStyle = '#f1eee4';
    ctx.font = `800 44px ${displayFont}`;
    ctx.fillText(fitText(ctx, h.motm.name, 560), 132, cardTop + 88);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f3c53a';
    ctx.font = `800 34px ${displayFont}`;
    ctx.fillText(h.motm.summary, W - 132, cardTop + 72);
  }

  const statY = h.motm ? cardTop + 156 : cardTop;
  const colW = (W - 176 - 24) / 2;

  // Top Scorer
  drawRoundedRect(ctx, 88, statY, colW, 138, 24);
  ctx.fillStyle = 'rgba(35, 44, 82, 0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(241, 238, 228, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7cd4a6';
  ctx.font = `700 19px ${bodyFont}`;
  ctx.fillText('TOP SCORER', 124, statY + 38);
  ctx.fillStyle = '#f1eee4';
  ctx.font = `800 34px ${displayFont}`;
  ctx.fillText(fitText(ctx, h.topScorer?.name || '—', colW - 72), 124, statY + 78);
  ctx.fillStyle = '#c3c6d8';
  ctx.font = `700 24px ${bodyFont}`;
  ctx.fillText(
    h.topScorer ? `${h.topScorer.runs} (${h.topScorer.balls}b) · ${h.topScorer.fours}×4 ${h.topScorer.sixes}×6` : 'No stats yet',
    124,
    statY + 112,
  );

  // Best Bowler
  const bX = 88 + colW + 24;
  drawRoundedRect(ctx, bX, statY, colW, 138, 24);
  ctx.fillStyle = 'rgba(35, 44, 82, 0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(241, 238, 228, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ff9c8a';
  ctx.font = `700 19px ${bodyFont}`;
  ctx.fillText('BEST BOWLER', bX + 36, statY + 38);
  ctx.fillStyle = '#f1eee4';
  ctx.font = `800 34px ${displayFont}`;
  ctx.fillText(fitText(ctx, h.bestBowler?.name || '—', colW - 72), bX + 36, statY + 78);
  ctx.fillStyle = '#c3c6d8';
  ctx.font = `700 24px ${bodyFont}`;
  ctx.fillText(
    h.bestBowler ? `${h.bestBowler.wickets}/${h.bestBowler.runs} (${h.bestBowler.overs} ov)` : 'No stats yet',
    bX + 36,
    statY + 112,
  );

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(241, 238, 228, 0.5)';
  ctx.font = `600 23px ${bodyFont}`;
  ctx.fillText('Live Score  •  Third Umpire DRS  •  Auto Highlights', W / 2, H - 106);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not generate poster image'));
      },
      'image/png',
    );
  });
}
