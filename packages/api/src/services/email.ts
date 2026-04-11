import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export async function sendVerificationEmail(email: string, verifyUrl: string) {
  await transporter.sendMail({
    from: process.env.SMTP_FROM,
    to: email,
    subject: 'Verify your CricketLive account',
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:0 auto;background:#0a0a0f;color:#fff;padding:32px;border-radius:16px;">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:24px;">
          <span style="font-size:24px;">🏏</span>
          <span style="font-weight:700;font-size:18px;">CricketLive</span>
        </div>
        <h2 style="margin:0 0 8px;font-size:20px;">Verify your email</h2>
        <p style="color:#a1a1aa;margin:0 0 24px;font-size:14px;">Click the button below to verify your email and start watching live cricket.</p>
        <a href="${verifyUrl}" style="display:inline-block;background:#22c55e;color:#fff;font-weight:600;padding:12px 28px;border-radius:10px;text-decoration:none;font-size:14px;">Verify Email</a>
        <p style="color:#52525b;font-size:12px;margin-top:24px;">Link expires in 24 hours. If you didn't sign up, ignore this email.</p>
      </div>
    `,
  });
}
