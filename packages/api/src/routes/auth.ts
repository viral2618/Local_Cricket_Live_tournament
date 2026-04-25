import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { z } from 'zod';
import { supabase } from '../services/supabase';
import { sendVerificationEmail } from '../services/email';
import { authMiddleware } from '../middleware/auth';
import { removeAllTokensForUser } from '../notifications/redis';

const router = Router();

// Rate limiting map: email -> { count, resetAt }
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, max = 5, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now();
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
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function signToken(payload: object) {
  return jwt.sign(payload, process.env.JWT_SECRET!, {
    expiresIn: '10d',
    algorithm: 'HS256',
    issuer: 'cricket-live',
    audience: 'cricket-live-client',
  });
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
  const parsed = authSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const { email, password, role } = parsed.data;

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

  const verifyUrl = `${process.env.WEB_URL}/verify-email?token=${verification_token}`;
  try { await sendVerificationEmail(email, verifyUrl); } catch (e) { console.error('SMTP error:', e); }

  res.status(201).json({
    message: 'Registration successful. Please verify your email.',
    user: data,
  });
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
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
    .single();

  // Constant-time: always compare even if user not found
  const dummyHash = '$2b$12$invalidhashfortimingattackprevention000000000000000000';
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
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Email required' });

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

  const verifyUrl = `${process.env.WEB_URL}/verify-email?token=${verification_token}`;
  await sendVerificationEmail(email, verifyUrl);

  res.json({ message: 'If that email exists and is unverified, a new link has been sent.' });
});

// POST /api/auth/oauth/google  — exchange Supabase OAuth session
router.post('/oauth/google', async (req, res) => {
  const { access_token } = req.body;
  if (!access_token) return res.status(400).json({ error: 'access_token required' });

  // Use anon client to verify user token (service role client can't verify user JWTs)
  const { createClient: create } = await import('@supabase/supabase-js');
  const anonClient = create(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!);
  const { data: { user: sbUser }, error } = await anonClient.auth.getUser(access_token);
  if (error || !sbUser) return res.status(401).json({ error: 'Invalid OAuth token' });

  const email = sbUser.email!;

  // Upsert user in our users table
  const { data: user } = await supabase
    .from('users')
    .upsert(
      { email, password_hash: '', role: 'viewer', email_verified: true, oauth_provider: 'google' },
      { onConflict: 'email', ignoreDuplicates: false }
    )
    .select('id, email, role, email_verified')
    .single();

  if (!user) return res.status(500).json({ error: 'Failed to create user' });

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
