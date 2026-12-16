export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface SendEmailResult {
  ok: boolean;
  provider?: 'brevo';
  error?: string;
}

export function isEmailConfigured(): boolean {
  return !!process.env.BREVO_API_KEY;
}

function parseSender(raw: string | undefined): { name?: string; email: string } {
  const value = (raw || '').trim();
  const m = /^(.*?)\s*<([^>]+)>$/.exec(value);
  if (m) return { name: m[1].replace(/^"|"$/g, '').trim() || undefined, email: m[2].trim() };
  return { email: value };
}

// Brevo's HTTP API works over HTTPS, so it sends even where the host blocks
// SMTP ports. Sender email must be verified in Brevo.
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

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  if (!process.env.BREVO_API_KEY) {
    return { ok: false, error: 'email_not_configured' };
  }
  return sendWithBrevo(input);
}
