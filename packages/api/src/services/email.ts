import { Resend } from 'resend';

const resend = new Resend(process.env.RESEND_API_KEY);

export async function sendVerificationEmail(email: string, verifyUrl: string) {
  console.log(`[email] sending to ${email}`);
  const { data, error } = await resend.emails.send({
    from: 'CricketLive <onboarding@resend.dev>',
    to: email,
    subject: 'Verify your CricketLive account',
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;background:#0a0a0f;color:#fff;padding:32px;border-radius:16px;">
        <h2 style="margin:0 0 8px;font-size:20px;">🏏 Verify your CricketLive email</h2>
        <p style="color:#a1a1aa;margin:0 0 24px;font-size:14px;">Click below to verify your email and start watching live cricket.</p>
        <a href="${verifyUrl}" style="display:inline-block;background:#22c55e;color:#fff;font-weight:600;padding:12px 28px;border-radius:10px;text-decoration:none;font-size:14px;">Verify Email</a>
        <p style="color:#52525b;font-size:12px;margin-top:24px;">Link expires in 24 hours.</p>
      </div>
    `,
  });
  if (error) throw new Error(error.message);
  console.log(`[email] sent OK, id=${data?.id}`);
}
