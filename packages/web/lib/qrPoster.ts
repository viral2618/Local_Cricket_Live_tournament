import QRCode from 'qrcode';

export interface TurfPosterInput {
  matchId: string;
  matchTitle: string;
  venue?: string;
  matchDate?: string;
  watchUrl: string;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

export async function generateTurfPosterDataUrl(input: TurfPosterInput): Promise<string> {
  const W = 1240;
  const H = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Crisp paper-white background with WinterFrost navy broadcast frame so cheap inkjet/laser printouts stay sharp
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Outer navy border
  ctx.strokeStyle = '#142038';
  ctx.lineWidth = 18;
  ctx.strokeRect(32, 32, W - 64, H - 64);

  // Top dark navy header band
  ctx.fillStyle = '#142038';
  ctx.fillRect(32, 32, W - 64, 210);

  // Gold accent bar under header
  ctx.fillStyle = '#d97706';
  ctx.fillRect(32, 242, W - 64, 14);

  // Brand lockup
  ctx.fillStyle = '#f5b942';
  ctx.font = '800 38px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GULLYCAST  ·  LIVE CRICKET BROADCAST', W / 2, 122);

  ctx.fillStyle = '#dbe6ff';
  ctx.font = '600 28px sans-serif';
  ctx.fillText('WATCH THIS MATCH LIVE ON YOUR PHONE — FREE', W / 2, 184);

  // Match Title
  const teams = input.matchTitle.match(/^(.+?)\s+vs\.?\s+(.+?)(?:\s*[-–|,]|$)/i);
  ctx.fillStyle = '#0f172a';
  let cursorY = 360;

  if (teams) {
    const t1 = teams[1].trim();
    const t2 = teams[2].trim();
    ctx.font = '900 72px sans-serif';
    const lines1 = wrapText(ctx, t1, W - 180, 2);
    for (const l of lines1) {
      ctx.fillText(l, W / 2, cursorY);
      cursorY += 80;
    }

    ctx.fillStyle = '#d97706';
    ctx.font = '800 36px sans-serif';
    ctx.fillText('VS', W / 2, cursorY + 4);
    cursorY += 68;

    ctx.fillStyle = '#0f172a';
    ctx.font = '900 72px sans-serif';
    const lines2 = wrapText(ctx, t2, W - 180, 2);
    for (const l of lines2) {
      ctx.fillText(l, W / 2, cursorY);
      cursorY += 80;
    }
  } else {
    ctx.font = '900 68px sans-serif';
    const lines = wrapText(ctx, input.matchTitle, W - 180, 3);
    for (const l of lines) {
      ctx.fillText(l, W / 2, cursorY);
      cursorY += 78;
    }
  }

  // Venue + Date line
  const venueLabel = input.venue?.trim() || 'Local Cricket Ground';
  ctx.fillStyle = '#475569';
  ctx.font = '600 32px sans-serif';
  ctx.fillText(venueLabel, W / 2, Math.max(cursorY + 12, 650));

  // QR Container Box
  const qrSize = 540;
  const qrX = (W - qrSize) / 2;
  const qrY = 720;

  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#142038';
  ctx.lineWidth = 6;
  ctx.fillRect(qrX - 36, qrY - 36, qrSize + 72, qrSize + 72);
  ctx.strokeRect(qrX - 36, qrY - 36, qrSize + 72, qrSize + 72);

  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, input.watchUrl, {
    width: qrSize,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0b1326', light: '#ffffff' },
  });
  ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);

  // Scan CTA
  ctx.fillStyle = '#142038';
  ctx.font = '900 44px sans-serif';
  ctx.fillText('SCAN TO WATCH LIVE', W / 2, 1385);

  ctx.fillStyle = '#b45309';
  ctx.font = '700 30px sans-serif';
  ctx.fillText('NO APP DOWNLOAD  ·  NO LOGIN REQUIRED', W / 2, 1440);

  // Feature strip
  ctx.fillStyle = '#334155';
  ctx.font = '600 26px sans-serif';
  ctx.fillText('Ball-by-Ball Scoreboard   ·   Instant 4/6/W Highlights   ·   Match Chat', W / 2, 1520);

  // Footer band
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(32, H - 150, W - 64, 118);
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 24px monospace';
  const shortUrl = input.watchUrl.replace(/^https?:\/\//, '');
  ctx.fillText(shortUrl.slice(0, 68), W / 2, H - 82);

  return canvas.toDataURL('image/png');
}
