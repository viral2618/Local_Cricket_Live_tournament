import fs from 'fs';
import os from 'os';
import { Resend } from 'resend';
import { sendEmail, isEmailConfigured } from './email';

interface MemorySnapshot {
  totalMb: number;
  usedMb: number;
  availableMb: number;
  usedPct: number;
  swapTotalMb: number;
  swapUsedMb: number;
  swapPct: number;
}

export interface WatchdogSnapshot {
  memory: MemorySnapshot;
  connectedClients: number;
  peakClients: number;
  recent5xxCount: number;
  uptimeSec: number;
  alertsEnabled: boolean;
  lastAlertAt: Record<string, string>;
}

const CHECK_INTERVAL_MS = 60_000;
const COOLDOWN_MS = 30 * 60_000; // 30 minutes per alert key
const ERROR_WINDOW_MS = 5 * 60_000;
const VIEWER_MILESTONES = [500, 1000, 2000, 5000, 10000];

const errorTimestamps: number[] = [];
const lastAlertSentAt = new Map<string, number>();
const firedMilestones = new Set<number>();
let peakClients = 0;
let timer: ReturnType<typeof setInterval> | null = null;
let lastErrorSample = '';

function getAlertRecipient(): string {
  return (process.env.DEVELOPER_EMAIL || process.env.ALERT_EMAIL || '').trim();
}

function getThresholds() {
  const ramPct = Math.max(50, Math.min(98, Number(process.env.ALERT_RAM_PCT) || 85));
  const swapPct = Math.max(30, Math.min(98, Number(process.env.ALERT_SWAP_PCT) || 60));
  const errBurst = Math.max(2, Math.min(100, Number(process.env.ALERT_5XX_THRESHOLD) || 5));
  return { ramPct, swapPct, errBurst };
}

function readMemorySnapshot(): MemorySnapshot {
  // Prefer Linux /proc/meminfo for accurate MemAvailable + Swap usage on EC2
  try {
    if (process.platform === 'linux' && fs.existsSync('/proc/meminfo')) {
      const raw = fs.readFileSync('/proc/meminfo', 'utf8');
      const map: Record<string, number> = {};
      for (const line of raw.split('\n')) {
        const m = /^(\w+):\s+(\d+)\s*kB/i.exec(line);
        if (m) map[m[1]] = Number(m[2]) / 1024;
      }
      const totalMb = Math.round(map.MemTotal || os.totalmem() / 1024 / 1024);
      const availableMb = Math.round(map.MemAvailable ?? map.MemFree ?? os.freemem() / 1024 / 1024);
      const usedMb = Math.max(0, totalMb - availableMb);
      const swapTotalMb = Math.round(map.SwapTotal || 0);
      const swapFreeMb = Math.round(map.SwapFree || 0);
      const swapUsedMb = Math.max(0, swapTotalMb - swapFreeMb);
      return {
        totalMb,
        usedMb,
        availableMb,
        usedPct: totalMb > 0 ? Math.round((usedMb / totalMb) * 100) : 0,
        swapTotalMb,
        swapUsedMb,
        swapPct: swapTotalMb > 0 ? Math.round((swapUsedMb / swapTotalMb) * 100) : 0,
      };
    }
  } catch {}

  const totalMb = Math.round(os.totalmem() / 1024 / 1024);
  const availableMb = Math.round(os.freemem() / 1024 / 1024);
  const usedMb = Math.max(0, totalMb - availableMb);
  return {
    totalMb,
    usedMb,
    availableMb,
    usedPct: totalMb > 0 ? Math.round((usedMb / totalMb) * 100) : 0,
    swapTotalMb: 0,
    swapUsedMb: 0,
    swapPct: 0,
  };
}

function pruneErrors(now: number) {
  const cutoff = now - ERROR_WINDOW_MS;
  while (errorTimestamps.length > 0 && errorTimestamps[0] < cutoff) {
    errorTimestamps.shift();
  }
}

export function recordServerError(err: unknown, contextPath?: string): void {
  const now = Date.now();
  errorTimestamps.push(now);
  pruneErrors(now);
  const msg = err instanceof Error ? err.message : String(err || 'Unknown error');
  lastErrorSample = `${contextPath ? `[${contextPath}] ` : ''}${msg}`.slice(0, 260);
}

async function deliverAlertEmail(subject: string, html: string, text: string): Promise<boolean> {
  const to = getAlertRecipient();
  if (!to) return false;

  // Primary: reuse existing Brevo integration
  if (isEmailConfigured()) {
    const res = await sendEmail({ to, subject, html, text });
    if (res.ok) return true;
    console.warn('[Watchdog] Brevo alert failed:', res.error);
  }

  // Fallback: optional Resend API key (package already installed)
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const from = (process.env.EMAIL_FROM || 'Gullycast Alerts <onboarding@resend.dev>').trim();
  if (resendKey) {
    try {
      const resend = new Resend(resendKey);
      const { error } = await resend.emails.send({ from, to, subject, html, text });
      if (!error) return true;
      console.warn('[Watchdog] Resend alert failed:', error.message);
    } catch (e: any) {
      console.warn('[Watchdog] Resend exception:', e?.message || e);
    }
  }

  return false;
}

async function maybeSendAlert(key: string, subject: string, summaryLines: string[]) {
  const now = Date.now();
  const prev = lastAlertSentAt.get(key) || 0;
  if (now - prev < COOLDOWN_MS) return;

  lastAlertSentAt.set(key, now);
  const timeStr = new Date(now).toISOString();
  const text = `${subject}\nTime: ${timeStr}\n\n${summaryLines.join('\n')}`;
  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;padding:18px;border:1px solid #e5e7eb;border-radius:12px;color:#111827">
      <h2 style="margin:0 0 8px;font-size:18px">${subject}</h2>
      <p style="margin:0 0 12px;font-size:12px;color:#6b7280">Host: ${os.hostname()} · ${timeStr}</p>
      <ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.6">
        ${summaryLines.map((l) => `<li>${l.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</li>`).join('')}
      </ul>
      <p style="margin:14px 0 0;font-size:12px;color:#6b7280">Gullycast EC2 Watchdog · Next identical alert suppressed for 30 min.</p>
    </div>
  `;

  const sent = await deliverAlertEmail(subject, html, text);
  if (!sent) {
    console.warn(`[Watchdog] Alert "${key}" logged (set BREVO_API_KEY + EMAIL_FROM or RESEND_API_KEY for emails): ${summaryLines.join(' | ')}`);
  } else {
    console.log(`[Watchdog] Alert email sent (${key}) to ${getAlertRecipient()}`);
  }
}

export function getWatchdogSnapshot(connectedClients = 0): WatchdogSnapshot {
  const safeClients = Math.max(0, connectedClients);
  if (safeClients > peakClients) peakClients = safeClients;
  pruneErrors(Date.now());
  const lastAlertAt: Record<string, string> = {};
  lastAlertSentAt.forEach((ts, key) => {
    lastAlertAt[key] = new Date(ts).toISOString();
  });
  return {
    memory: readMemorySnapshot(),
    connectedClients: safeClients,
    peakClients,
    recent5xxCount: errorTimestamps.length,
    uptimeSec: Math.round(process.uptime()),
    alertsEnabled: isEmailConfigured() || Boolean(process.env.RESEND_API_KEY?.trim()),
    lastAlertAt,
  };
}

export function getLastErrorSample(): string {
  return lastErrorSample;
}

export function startWatchdog(getConnectedClients: () => number): void {
  if (timer) return;

  const runCheck = () => {
    try {
      const mem = readMemorySnapshot();
      const connected = Math.max(0, getConnectedClients());
      if (connected > peakClients) peakClients = connected;
      pruneErrors(Date.now());
      const { ramPct, swapPct, errBurst } = getThresholds();

      if (mem.usedPct >= ramPct) {
        void maybeSendAlert(
          'high_ram',
          `[Gullycast EC2] High RAM Usage: ${mem.usedPct}%`,
          [
            `RAM used: ${mem.usedMb} MiB / ${mem.totalMb} MiB (${mem.usedPct}%)`,
            `Available RAM: ${mem.availableMb} MiB`,
            `Swap used: ${mem.swapUsedMb} MiB / ${mem.swapTotalMb} MiB (${mem.swapPct}%)`,
            `Active viewers (Socket.IO): ${connected} (Peak: ${peakClients})`,
          ],
        );
      }

      if (mem.swapTotalMb > 0 && mem.swapPct >= swapPct) {
        void maybeSendAlert(
          'high_swap',
          `[Gullycast EC2] High Swap Pressure: ${mem.swapPct}%`,
          [
            `Swap used: ${mem.swapUsedMb} MiB / ${mem.swapTotalMb} MiB (${mem.swapPct}%)`,
            `RAM used: ${mem.usedMb} MiB / ${mem.totalMb} MiB (${mem.usedPct}%)`,
            `Active viewers (Socket.IO): ${connected} (Peak: ${peakClients})`,
          ],
        );
      }

      if (errorTimestamps.length >= errBurst) {
        void maybeSendAlert(
          'error_spike',
          `[Gullycast EC2] Error Spike: ${errorTimestamps.length} errors in 5m`,
          [
            `5xx / uncaught errors in last 5 min: ${errorTimestamps.length}`,
            `Latest error: ${lastErrorSample || 'See PM2 / Sentry logs'}`,
            `RAM used: ${mem.usedPct}% · Active viewers: ${connected}`,
          ],
        );
      }

      for (const milestone of VIEWER_MILESTONES) {
        if (connected >= milestone && !firedMilestones.has(milestone)) {
          firedMilestones.add(milestone);
          void maybeSendAlert(
            `viewers_${milestone}`,
            `[Gullycast Traffic] ${milestone}+ Concurrent Viewers!`,
            [
              `Current connected viewers: ${connected}`,
              `Peak viewers since restart: ${peakClients}`,
              `RAM used: ${mem.usedMb}/${mem.totalMb} MiB (${mem.usedPct}%)`,
              `Swap used: ${mem.swapUsedMb}/${mem.swapTotalMb} MiB (${mem.swapPct}%)`,
            ],
          );
        }
      }
    } catch (e: any) {
      console.warn('[Watchdog] check failed:', e?.message || e);
    }
  };

  timer = setInterval(runCheck, CHECK_INTERVAL_MS);
  if (typeof timer.unref === 'function') timer.unref();
  console.log(`[Watchdog] EC2 load monitor started (alerts -> ${getAlertRecipient()})`);
}
