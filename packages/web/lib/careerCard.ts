export interface CareerCardPlayer {
  name: string;
  city: string;
  matches: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  wickets: number;
  strikeRate: number;
  economy: number;
  bestScore: number;
  impactScore: number;
  claimed?: boolean;
}

function drawRoundedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function renderCareerCardDataUrl(player: CareerCardPlayer, originUrl = 'gullycast.app'): string {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // WinterFrost obsidian navy broadcast gradient
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#0a1224');
  grad.addColorStop(0.55, '#13203b');
  grad.addColorStop(1, '#09101f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Diagonal frost glow accent
  const glow = ctx.createRadialGradient(W * 0.85, H * 0.14, 20, W * 0.85, H * 0.14, 520);
  glow.addColorStop(0, 'rgba(229, 169, 60, 0.24)');
  glow.addColorStop(1, 'rgba(229, 169, 60, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Crisp outer card border
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 4;
  drawRoundedBox(ctx, 44, 44, W - 88, H - 88, 36);
  ctx.stroke();

  // Header bar
  ctx.fillStyle = '#e5a93c';
  ctx.font = '800 30px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('GULLYCAST  ·  VERIFIED PLAYER CARD', 96, 132);

  ctx.fillStyle = player.claimed ? '#4ade80' : '#94a3b8';
  ctx.font = '700 24px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(player.claimed ? 'VERIFIED HANDLE' : 'MATCH RECORD', W - 96, 132);

  // Player initials crest
  const initials = player.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join('') || 'GC';

  ctx.fillStyle = 'rgba(229, 169, 60, 0.16)';
  ctx.strokeStyle = '#e5a93c';
  ctx.lineWidth = 4;
  drawRoundedBox(ctx, 96, 200, 156, 156, 28);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 62px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials, 174, 282);

  // Player name & city
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 66px sans-serif';
  ctx.fillText(player.name.slice(0, 22), 286, 272, W - 380);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 30px sans-serif';
  ctx.fillText(`${player.city || 'Local Ground'}  ·  ${player.matches} ${player.matches === 1 ? 'Match' : 'Matches'}`, 286, 330, W - 380);

  // Impact Score Banner
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.strokeStyle = 'rgba(229, 169, 60, 0.35)';
  ctx.lineWidth = 2;
  drawRoundedBox(ctx, 96, 410, W - 192, 160, 26);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 24px sans-serif';
  ctx.fillText('GULLYCAST IMPACT SCORE', 136, 468);

  ctx.fillStyle = '#e5a93c';
  ctx.font = '900 72px sans-serif';
  ctx.fillText(String(player.impactScore), 136, 542);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 26px sans-serif';
  ctx.fillText(`HIGHEST SCORE: ${player.bestScore}`, W - 136, 514);

  // 2x3 Stats Grid
  const cells = [
    { label: 'TOTAL RUNS', val: String(player.runs), color: '#ffffff' },
    { label: 'STRIKE RATE', val: player.strikeRate.toFixed(1), color: '#38bdf8' },
    { label: 'SIXES', val: String(player.sixes), color: '#e5a93c' },
    { label: 'FOURS', val: String(player.fours), color: '#4ade80' },
    { label: 'WICKETS', val: String(player.wickets), color: '#f87171' },
    { label: 'ECONOMY', val: player.economy > 0 ? player.economy.toFixed(2) : '—', color: '#cbd5e1' },
  ];

  const colW = (W - 192 - 28) / 2;
  const cellH = 166;
  const startY = 610;

  cells.forEach((cell, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 96 + col * (colW + 28);
    const y = startY + row * (cellH + 24);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;
    drawRoundedBox(ctx, x, y, colW, cellH, 22);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 22px sans-serif';
    ctx.fillText(cell.label, x + 30, y + 54);

    ctx.fillStyle = cell.color;
    ctx.font = '900 64px sans-serif';
    ctx.fillText(cell.val, x + 30, y + 132);
  });

  // Footer
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(96, H - 150);
  ctx.lineTo(W - 96, H - 150);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 24px sans-serif';
  ctx.fillText('Live Local Cricket · Ball-by-Ball Stats & Highlights', 96, H - 96);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#e5a93c';
  ctx.font = '800 24px sans-serif';
  ctx.fillText(`${originUrl.replace(/^https?:\/\//, '')}/leaderboard`, W - 96, H - 96);

  return canvas.toDataURL('image/png');
}
