import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { z } from 'zod';
import { supabase, isSupabaseConfigured, supabaseConfigIssue } from '../services/supabase';
import { authMiddleware } from '../middleware/auth';
import { removeAllTokensForUser } from '../notifications/redis';
import { sendEmail, isEmailConfigured } from '../services/email';
import { webBaseUrl } from '../services/webUrl';
import { parseCookieHeader } from '../services/youtubeOAuth';
import { getJwtSecret } from '../services/jwtSecret';

const OAUTH_HANDOFF_COOKIE = 'gc_oauth_handoff';
const OAUTH_HANDOFF_TTL_MS = 2 * 60 * 1000;
const MAX_OAUTH_HANDOFFS = 1000;

interface OAuthHandoffEntry {
  token: string;
  user: { id: string; email: string; role: string; email_verified: boolean };
  expiresAt: number;
}

const oauthGlobal = globalThis as typeof globalThis & {
  __gcOAuthHandoffs?: Map<string, OAuthHandoffEntry>;
};
const oauthHandoffs = (oauthGlobal.__gcOAuthHandoffs ??= new Map());

function createOAuthHandoff(entry: Omit<OAuthHandoffEntry, 'expiresAt'>): string {
  const now = Date.now();
  for (const [k, v] of oauthHandoffs.entries()) {
    if (v.expiresAt <= now) oauthHandoffs.delete(k);
  }
  while (oauthHandoffs.size >= MAX_OAUTH_HANDOFFS) {
    const oldest = oauthHandoffs.keys().next().value;
    if (!oldest) break;
    oauthHandoffs.delete(oldest);
  }
  const code = crypto.randomBytes(32).toString('hex');
  oauthHandoffs.set(code, { ...entry, expiresAt: now + OAUTH_HANDOFF_TTL_MS });
  return code;
}

function consumeOAuthHandoff(code: string | undefined): OAuthHandoffEntry | null {
  if (!code) return null;
  const entry = oauthHandoffs.get(code);
  if (!entry) return null;
  oauthHandoffs.delete(code);
  if (entry.expiresAt <= Date.now()) return null;
  return entry;
}

const router = Router();

// Rate limiting map: email -> { count, resetAt }
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_LOGIN_ATTEMPTS_KEYS = 5000;

function checkRateLimit(key: string, max = 5, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now();
  if (loginAttempts.size > MAX_LOGIN_ATTEMPTS_KEYS / 2) {
    for (const [k, v] of loginAttempts) {
      if (now > v.resetAt) loginAttempts.delete(k);
    }
    if (loginAttempts.size > MAX_LOGIN_ATTEMPTS_KEYS) loginAttempts.clear();
  }
  const entry = loginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= max) return false;
  entry.count++;
  return true;
}

const authSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).regex(/[A-Z]/, 'Need uppercase').regex(/[0-9]/, 'Need number'),
  role: z.enum(['viewer', 'admin']).optional().default('viewer'),
  inviteCode: z.string().optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

const resetPasswordSchema = z.object({
  token: z.string().min(20),
  password: z.string().min(8).regex(/[A-Z]/, 'Need uppercase').regex(/[0-9]/, 'Need number'),
});

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function resetSecretFor(passwordHash: string): string {
  return `${getJwtSecret()}:reset:${passwordHash || ''}`;
}

function signResetToken(userId: string, email: string, passwordHash: string): string {
  return jwt.sign(
    { sub: userId, email, purpose: 'password_reset' },
    resetSecretFor(passwordHash),
    {
      expiresIn: '30m',
      algorithm: 'HS256',
      issuer: 'cricket-live-reset',
      audience: 'cricket-live-client',
    }
  );
}

function resetEmailHtml(resetUrl: string): string {
  return `<!doctype html>
<html>
<body style="margin:0;padding:0;background:#1a2140;font-family:Arial,Helvetica,sans-serif;color:#1a2140;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efece2;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid rgba(26,33,64,0.12);border-radius:16px;padding:32px;">
        <tr><td style="font-size:20px;font-weight:700;letter-spacing:-0.02em;padding-bottom:20px;">Gullycast</td></tr>
        <tr><td style="font-size:16px;line-height:1.6;padding-bottom:16px;">We received a request to reset your Gullycast password. Tap the button below to choose a new password.</td></tr>
        <tr><td style="padding-bottom:24px;">
          <a href="${resetUrl}" style="display:inline-block;background:#1a2140;color:#f2f6ff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px;">Reset password</a>
        </td></tr>
        <tr><td style="font-size:13px;line-height:1.6;color:#6b7390;padding-bottom:8px;">This link expires in 30 minutes and can only be used once. If you didn&rsquo;t request this, you can safely ignore this email.</td></tr>
        <tr><td style="font-size:12px;line-height:1.6;color:#a9acc4;word-break:break-all;">${resetUrl}</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function signToken(payload: object) {
  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: '10d',
    algorithm: 'HS256',
    issuer: 'cricket-live',
    audience: 'cricket-live-client',
  });
}

function verificationEmailHtml(verifyUrl: string): string {
  return `<!doctype html>
<html>
<body style="margin:0;padding:0;background:#efece2;font-family:Arial,Helvetica,sans-serif;color:#1a2140;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efece2;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid rgba(26,33,64,0.12);border-radius:16px;padding:32px;">
        <tr><td style="font-size:20px;font-weight:700;letter-spacing:-0.02em;padding-bottom:24px;">Gullycast</td></tr>
        <tr><td style="font-size:16px;line-height:1.6;padding-bottom:16px;">Confirm your email address to finish setting up your account.</td></tr>
        <tr><td style="padding-bottom:24px;">
          <a href="${verifyUrl}" style="display:inline-block;background:#2f9e63;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px;">Verify email</a>
        </td></tr>
        <tr><td style="font-size:13px;line-height:1.6;color:#6b7390;padding-bottom:8px;">This link is valid for 24 hours. If you did not create a Gullycast account, you can ignore this email.</td></tr>
        <tr><td style="font-size:12px;line-height:1.6;color:#a9acc4;word-break:break-all;">${verifyUrl}</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

async function sendVerificationEmail(to: string, verifyUrl: string) {
  const result = await sendEmail({
    to,
    subject: 'Verify your Gullycast email',
    html: verificationEmailHtml(verifyUrl),
    text: `Confirm your email address for Gullycast: ${verifyUrl}\n\nThis link is valid for 24 hours. If you did not create an account, you can ignore this email.`,
  });
  if (!result.ok) {
    console.warn(`[Email] verification email to ${to} failed:`, result.error);
  }
  return result;
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
  if (!isSupabaseConfigured) {
    return res.status(503).json({
      error: `Database not configured: ${supabaseConfigIssue}. Update SUPABASE_URL and SUPABASE_SERVICE_KEY in environment variables.`,
    });
  }
  const parsed = authSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { password, role, inviteCode } = parsed.data;
  const email = normalizeEmail(parsed.data.email);
  if (role === 'admin') {
    const expected = (process.env.ADMIN_INVITE_CODE || '').trim();
    if (!expected) {
      return res.status(503).json({ error: 'Admin registration is disabled (ADMIN_INVITE_CODE not configured).' });
    }
    const provided = typeof inviteCode === 'string' ? inviteCode.trim() : '';
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(403).json({ error: 'Invalid admin invite code.' });
    }
  }
  if (!checkRateLimit(`register:${email}`, 5, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'Too many attempts. Try again later.' });
  }

  // Check duplicate
  const { data: existing } = await supabase.from('users').select('id').eq('email', email).single();
  if (existing) return res.status(409).json({ error: 'Email already registered' });

  const password_hash = await bcrypt.hash(password, 12);
  const verification_token = crypto.randomBytes(32).toString('hex');
  const verification_expires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from('users')
    .insert({ email, password_hash, role, email_verified: false, verification_token, verification_expires })
    .select('id, email, role, email_verified')
    .single();

  if (error) return res.status(400).json({ error: error.message });

  const verifyUrl = `${webBaseUrl(req)}/verify-email?token=${verification_token}`;
  const emailResult = await sendVerificationEmail(email, verifyUrl);

  res.status(201).json({
    message: 'Registration successful. Please verify your email.',
    user: data,
    emailSent: emailResult.ok,
  });
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  if (!isSupabaseConfigured) {
    return res.status(503).json({
      error: `Database not configured: ${supabaseConfigIssue}. Update SUPABASE_URL and SUPABASE_SERVICE_KEY in environment variables.`,
    });
  }
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input' });

  const { password } = parsed.data;
  const email = normalizeEmail(parsed.data.email);

  if (!checkRateLimit(email)) {
    return res.status(429).json({ error: 'Too many login attempts. Try again in 15 minutes.' });
  }

  const { data: user, error } = await supabase
    .from('users')
    .select('id, email, role, password_hash, email_verified')
    .eq('email', email)
    .single();

  // Constant-time: always compare against a valid 60-char bcrypt hash even if user not found
  const dummyHash = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8uW7kO8sL2jM8mB1qC5oN4pR6sT7uV';
  const valid = await bcrypt.compare(password, user?.password_hash || dummyHash);

  if (error || !user || !valid) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  if (!user.email_verified) {
    return res.status(403).json({ error: 'Please verify your email before logging in.', code: 'EMAIL_NOT_VERIFIED' });
  }

  loginAttempts.delete(email); // reset on success
  const { password_hash: _, ...userPayload } = user;
  const token = signToken(userPayload);
  res.json({ token, user: userPayload });
});

// GET /api/auth/verify-email?token=...
router.get('/verify-email', async (req, res) => {
  const { token } = req.query;
  if (!token || typeof token !== 'string') {
    return res.status(400).json({ error: 'Invalid token' });
  }

  const { data: user, error } = await supabase
    .from('users')
    .select('id, email_verified, verification_expires')
    .eq('verification_token', token)
    .single();

  if (error || !user) return res.status(400).json({ error: 'Invalid or expired verification link' });
  if (user.email_verified) return res.json({ message: 'Email already verified' });
  if (new Date(user.verification_expires) < new Date()) {
    return res.status(400).json({ error: 'Verification link expired. Please register again.' });
  }

  await supabase
    .from('users')
    .update({ email_verified: true, verification_token: null, verification_expires: null })
    .eq('id', user.id);

  res.json({ message: 'Email verified successfully. You can now log in.' });
});

// POST /api/auth/resend-verification
router.post('/resend-verification', async (req, res) => {
  const rawEmail = typeof req.body?.email === 'string' ? normalizeEmail(req.body.email) : '';
  if (!rawEmail) return res.status(400).json({ error: 'Email required' });
  const email = rawEmail;
  if (!checkRateLimit(`resend:${email}`, 5, 15 * 60 * 1000)) {
    return res.status(200).json({ message: 'If that email exists and is unverified, a new link has been sent.' });
  }

  const { data: user } = await supabase
    .from('users')
    .select('id, email_verified')
    .eq('email', email)
    .single();

  // Always return success to prevent email enumeration
  if (!user || user.email_verified) {
    return res.json({ message: 'If that email exists and is unverified, a new link has been sent.' });
  }

  const verification_token = crypto.randomBytes(32).toString('hex');
  const verification_expires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  await supabase
    .from('users')
    .update({ verification_token, verification_expires })
    .eq('id', user.id);

  const verifyUrl = `${webBaseUrl(req)}/verify-email?token=${verification_token}`;
  const emailResult = await sendVerificationEmail(email, verifyUrl);

  res.json({
    message: 'If that email exists and is unverified, a new link has been sent.',
    emailSent: emailResult.ok,
  });
});

// POST /api/auth/oauth/google  — exchange Supabase OAuth session
router.post('/oauth/google', async (req, res) => {
  const { access_token } = req.body;
  if (!access_token) return res.status(400).json({ error: 'access_token required' });

  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_ANON_KEY) {
    return res.status(503).json({ error: 'OAuth is not configured on the server' });
  }
  // Use anon client to verify user token (service role client can't verify user JWTs)
  const { createClient: create } = await import('@supabase/supabase-js');
  const anonClient = create(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);
  const { data: { user: sbUser }, error } = await anonClient.auth.getUser(access_token);
  if (error || !sbUser) return res.status(401).json({ error: 'Invalid OAuth token' });

  const email = sbUser.email ? normalizeEmail(sbUser.email) : '';
  if (!email) return res.status(400).json({ error: 'Google account did not return an email' });

  // Look up existing user first so signing in with Google never wipes an existing
  // password_hash or demotes an admin/organiser back to viewer.
  const { data: existingUser } = await supabase
    .from('users')
    .select('id, email, role, email_verified')
    .eq('email', email)
    .maybeSingle();

  let user = existingUser;
  if (!user) {
    const { data: created } = await supabase
      .from('users')
      .insert({ email, password_hash: '', role: 'viewer', email_verified: true, oauth_provider: 'google' })
      .select('id, email, role, email_verified')
      .single();
    user = created;
  } else if (!user.email_verified) {
    const { data: updated } = await supabase
      .from('users')
      .update({ email_verified: true })
      .eq('id', user.id)
      .select('id, email, role, email_verified')
      .single();
    if (updated) user = updated;
  }

  if (!user) return res.status(500).json({ error: 'Failed to create user' });

  const token = signToken({ id: user.id, email: user.email, role: user.role });
  const handoffCode = createOAuthHandoff({ token, user });
  res.json({ token, user, handoffCode });
});

// POST /api/auth/forgot-password — send single-use stateless reset link (no DB migration required)
router.post('/forgot-password', async (req, res) => {
  if (!isSupabaseConfigured) {
    return res.status(503).json({
      error: `Database not configured: ${supabaseConfigIssue}. Update SUPABASE_URL and SUPABASE_SERVICE_KEY in environment variables.`,
    });
  }
  if (!isEmailConfigured()) {
    return res.status(503).json({
      error: 'Password reset emails are not configured on the server yet. Please sign in with Google or contact the organiser.',
    });
  }
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const email = normalizeEmail(parsed.data.email);
  const ip = req.ip || 'unknown';
  const neutralMsg = 'If an account exists for that email, we sent a password reset link.';

  if (!checkRateLimit(`forgot-ip:${ip}`, 15, 15 * 60 * 1000) || !checkRateLimit(`forgot:${email}`, 5, 15 * 60 * 1000)) {
    return res.json({ message: neutralMsg });
  }

  const { data: user } = await supabase
    .from('users')
    .select('id, email, password_hash')
    .eq('email', email)
    .maybeSingle();

  if (!user) {
    return res.json({ message: neutralMsg });
  }

  const resetToken = signResetToken(user.id, user.email, user.password_hash || '');
  const resetUrl = `${webBaseUrl(req)}/reset-password?token=${encodeURIComponent(resetToken)}`;
  const emailResult = await sendEmail({
    to: user.email,
    subject: 'Reset your Gullycast password',
    html: resetEmailHtml(resetUrl),
    text: `Reset your Gullycast password using this link (valid for 30 minutes, single use): ${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
  });

  if (!emailResult.ok) {
    console.warn(`[Email] password reset email failed for ${user.email.replace(/[\r\n]/g, '')}:`, emailResult.error);
  }

  return res.json({ message: neutralMsg });
});

// POST /api/auth/reset-password — verify single-use reset JWT & update password hash
router.post('/reset-password', async (req, res) => {
  if (!isSupabaseConfigured) {
    return res.status(503).json({
      error: `Database not configured: ${supabaseConfigIssue}. Update SUPABASE_URL and SUPABASE_SERVICE_KEY in environment variables.`,
    });
  }
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(`reset-ip:${ip}`, 10, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.' });
  }

  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Password must be at least 8 characters and include 1 uppercase letter and 1 number.' });
  }

  const { token, password } = parsed.data;
  const decoded = jwt.decode(token) as { sub?: string; purpose?: string } | null;
  if (!decoded || typeof decoded.sub !== 'string' || decoded.purpose !== 'password_reset') {
    return res.status(400).json({ error: 'Invalid or expired reset link. Please request a new one.' });
  }

  const { data: user, error: userErr } = await supabase
    .from('users')
    .select('id, email, password_hash')
    .eq('id', decoded.sub)
    .maybeSingle();

  if (userErr || !user) {
    return res.status(400).json({ error: 'Invalid or expired reset link. Please request a new one.' });
  }

  try {
    jwt.verify(token, resetSecretFor(user.password_hash || ''), {
      algorithms: ['HS256'],
      issuer: 'cricket-live-reset',
      audience: 'cricket-live-client',
    });
  } catch {
    return res.status(400).json({ error: 'Invalid or expired reset link. Please request a new one.' });
  }

  const newHash = await bcrypt.hash(password, 12);
  const { error: updateErr } = await supabase
    .from('users')
    .update({ password_hash: newHash, email_verified: true })
    .eq('id', user.id);

  if (updateErr) {
    return res.status(500).json({ error: 'Failed to update password. Please try again.' });
  }

  loginAttempts.delete(normalizeEmail(user.email));
  return res.json({ message: 'Password updated! You can now sign in with your new password.' });
});

// GET /api/auth/oauth/session — consume single-use HttpOnly handoff cookie after popup OAuth
router.get('/oauth/session', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const cookies = parseCookieHeader(req.headers.cookie);
  const code = cookies[OAUTH_HANDOFF_COOKIE];
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const isHttps = (process.env.APP_URL || '').startsWith('https://') || req.secure || forwardedProto === 'https';
  res.clearCookie(OAUTH_HANDOFF_COOKIE, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    path: '/',
  });

  const entry = consumeOAuthHandoff(code);
  if (!entry) {
    return res.status(401).json({ error: 'OAuth session expired or already used' });
  }
  return res.json({ token: entry.token, user: entry.user });
});

// POST /api/auth/logout — delete all FCM tokens for this user
router.post('/logout', authMiddleware, async (req, res) => {
  const userId = (req as any).user?.id as string;
  if (userId) await removeAllTokensForUser(userId);
  res.json({ success: true });
});

export default router;
