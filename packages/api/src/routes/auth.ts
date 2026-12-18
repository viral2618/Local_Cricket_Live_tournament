import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { z } from 'zod';
import { supabase, isLocalSupabaseFallback } from '../services/supabase';
import { getJwtSecret } from '../services/jwtSecret';
import { authMiddleware } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import { removeAllTokensForUser } from '../notifications/redis';
import { sendEmail } from '../services/email';
import { webBaseUrl } from '../services/webUrl';

const router = Router();

const authIpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyPrefix: 'auth_ip',
  message: 'Too many authentication requests, please try again later.',
});

// Rate limiting map: email -> { count, resetAt } (bounded)
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, max = 5, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    if (loginAttempts.size >= 2000) {
      const oldest = loginAttempts.keys().next().value;
      if (oldest !== undefined) loginAttempts.delete(oldest);
    }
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
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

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
router.post('/register', authIpLimiter, async (req, res) => {
  const parsed = authSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { email, password, role } = parsed.data;
  if (!checkRateLimit(`register:${email}`, 5, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'Too many attempts. Try again later.' });
  }

  // Check duplicate
  const { data: existing, error: existingErr } = await supabase.from('users').select('id').eq('email', email).maybeSingle();
  if (existingErr) return res.status(500).json({ error: existingErr.message });
  if (existing) return res.status(409).json({ error: 'Email already registered' });

  const password_hash = await bcrypt.hash(password, 12);
  const verification_token = crypto.randomBytes(32).toString('hex');
  const verification_expires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  const autoVerify = isLocalSupabaseFallback;
  const { data, error } = await supabase
    .from('users')
    .insert({
      email,
      password_hash,
      role,
      email_verified: autoVerify,
      verification_token: autoVerify ? null : verification_token,
      verification_expires: autoVerify ? null : verification_expires,
    })
    .select('id, email, role, email_verified')
    .single();

  if (error || !data) return res.status(400).json({ error: error?.message || 'Registration failed' });

  if (autoVerify) {
    const token = signToken(data);
    return res.status(201).json({
      message: 'Account created and verified.',
      token,
      user: data,
      emailSent: true,
    });
  }

  const verifyUrl = `${webBaseUrl(req)}/verify-email?token=${verification_token}`;
  const emailResult = await sendVerificationEmail(email, verifyUrl);

  res.status(201).json({
    message: 'Registration successful. Please verify your email.',
    user: data,
    emailSent: emailResult.ok,
  });
});

// POST /api/auth/login
router.post('/login', authIpLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid input' });

  const { email, password } = parsed.data;

  if (!checkRateLimit(email)) {
    return res.status(429).json({ error: 'Too many login attempts. Try again in 15 minutes.' });
  }

  const { data: user, error } = await supabase
    .from('users')
    .select('id, email, role, password_hash, email_verified')
    .eq('email', email)
    .maybeSingle();

  // Constant-time: always compare even if user not found
  const dummyHash = '$2b$12$invalidhashfortimingattackprevention000000000000000000';
  const valid = await bcrypt.compare(password, user?.password_hash || dummyHash);

  if (error) {
    return res.status(500).json({ error: 'Authentication service temporarily unavailable' });
  }
  if (!user || !valid) {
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
    .maybeSingle();

  if (error) return res.status(500).json({ error: error.message });
  if (!user) return res.status(400).json({ error: 'Invalid or expired verification link' });
  if (user.email_verified) return res.json({ message: 'Email already verified' });
  if (new Date(user.verification_expires) < new Date()) {
    return res.status(400).json({ error: 'Verification link expired. Please register again.' });
  }

  const { error: updateErr } = await supabase
    .from('users')
    .update({ email_verified: true, verification_token: null, verification_expires: null })
    .eq('id', user.id);
  if (updateErr) return res.status(500).json({ error: updateErr.message });

  res.json({ message: 'Email verified successfully. You can now log in.' });
});

// POST /api/auth/resend-verification
router.post('/resend-verification', authIpLimiter, async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Email required' });
  if (!checkRateLimit(`resend:${String(email).toLowerCase()}`, 5, 15 * 60 * 1000)) {
    return res.status(200).json({ message: 'If that email exists and is unverified, a new link has been sent.' });
  }

  const { data: user, error: userErr } = await supabase
    .from('users')
    .select('id, email_verified')
    .eq('email', email)
    .maybeSingle();

  if (userErr) return res.status(500).json({ error: userErr.message });
  // Always return success to prevent email enumeration
  if (!user || user.email_verified) {
    return res.json({ message: 'If that email exists and is unverified, a new link has been sent.' });
  }

  const verification_token = crypto.randomBytes(32).toString('hex');
  const verification_expires = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  const { error: updateErr } = await supabase
    .from('users')
    .update({ verification_token, verification_expires })
    .eq('id', user.id);
  if (updateErr) return res.status(500).json({ error: updateErr.message });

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

  const email = sbUser.email;
  if (!email) return res.status(400).json({ error: 'Google account has no verified email address' });

  // Upsert user in our users table
  const { data: user, error: upsertErr } = await supabase
    .from('users')
    .upsert(
      { email, password_hash: '', role: 'viewer', email_verified: true, oauth_provider: 'google' },
      { onConflict: 'email', ignoreDuplicates: false }
    )
    .select('id, email, role, email_verified')
    .single();

  if (upsertErr || !user) return res.status(500).json({ error: upsertErr?.message || 'Failed to create user' });

  const token = signToken({ id: user.id, email: user.email, role: user.role });
  res.json({ token, user });
});

// POST /api/auth/logout — delete all FCM tokens for this user
router.post('/logout', authMiddleware, async (req, res) => {
  const userId = (req as any).user?.id as string;
  if (userId) await removeAllTokensForUser(userId);
  res.json({ success: true });
});

export default router;
