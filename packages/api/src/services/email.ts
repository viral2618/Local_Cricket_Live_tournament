import { Resend } from 'resend';
import nodemailer from 'nodemailer';

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface SendEmailResult {
  ok: boolean;
  provider?: 'resend' | 'brevo' | 'smtp';
  error?: string;
}

export function isEmailConfigured(): boolean {
  return !!(process.env.RESEND_API_KEY || process.env.BREVO_API_KEY || process.env.SMTP_HOST);
}

const DEFAULT_FROM = 'Gullycast <onboarding@resend.dev>';

function parseSender(raw: string | undefined): { name?: string; email: string } {
  const value = (raw || '').trim();
  const m = /^(.*?)\s*<([^>]+)>$/.exec(value);
  if (m) return { name: m[1].replace(/^"|"$/g, '').trim() || undefined, email: m[2].trim() };
  return { email: value };
}

async function sendWithResend(input: SendEmailInput): Promise<SendEmailResult> {
  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: process.env.EMAIL_FROM || DEFAULT_FROM,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });
    if (error) return { ok: false, provider: 'resend', error: error.message };
    return { ok: true, provider: 'resend' };
  } catch (e: any) {
    return { ok: false, provider: 'resend', error: e?.message || 'Resend send failed' };
  }
}

// Brevo's HTTP API works over HTTPS, so it sends even where the host blocks
// SMTP ports (Render free, Railway Hobby). Sender email must be verified in
// Brevo; a Gmail address is enough when you don't own a domain.
async function sendWithBrevo(input: SendEmailInput): Promise<SendEmailResult> {
  const sender = parseSender(process.env.EMAIL_FROM);
  if (!sender.email) {
    return { ok: false, provider: 'brevo', error: 'EMAIL_FROM is required for Brevo' };
  }
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY || '',
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender,
        to: [{ email: input.to }],
        subject: input.subject,
        htmlContent: input.html,
        textContent: input.text,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { ok: false, provider: 'brevo', error: `Brevo ${res.status}: ${body.slice(0, 180)}` };
    }
    return { ok: true, provider: 'brevo' };
  } catch (e: any) {
    return { ok: false, provider: 'brevo', error: e?.message || 'Brevo send failed' };
  }
}

async function sendWithSmtp(input: SendEmailInput): Promise<SendEmailResult> {
  try {
    const port = Number(process.env.SMTP_PORT || 587);
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE === 'true' || port === 465,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    });
    await transport.sendMail({
      from: process.env.SMTP_FROM || process.env.EMAIL_FROM || DEFAULT_FROM,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });
    return { ok: true, provider: 'smtp' };
  } catch (e: any) {
    return { ok: false, provider: 'smtp', error: e?.message || 'SMTP send failed' };
  }
}

// HTTPS APIs first (work on every host), SMTP last. If nothing is configured
// the caller gets email_not_configured so the admin UI can show a copyable invite.
export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  if (process.env.RESEND_API_KEY) return sendWithResend(input);
  if (process.env.BREVO_API_KEY) return sendWithBrevo(input);
  if (process.env.SMTP_HOST) return sendWithSmtp(input);
  return { ok: false, error: 'email_not_configured' };
}
