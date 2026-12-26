import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { authMiddleware, type AuthRequest } from '../middleware/auth';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import {
  activatePaidPlanAfterVerification,
  getCreatorEntitlements,
  getCreatorRazorpayConfig,
  getPlanConfig,
  listActivePlanConfigs,
  listCreditTransactions,
  razorpayCreatorFetch,
  recordWebhookEventOnce,
  verifyRazorpayOrderPaymentSignature,
  verifyRazorpayWebhookHmac,
  type PlanCode,
} from '../services/monetization';

const router = Router();

// Simple per-user/IP rate limiter for payment endpoints
const payHits = new Map<string, { count: number; resetAt: number }>();
function limitPaymentRequests(req: AuthRequest, res: Response, max = 12, windowMs = 60_000): boolean {
  const key = req.user?.id || req.ip || 'anon';
  const now = Date.now();
  const cur = payHits.get(key);
  if (!cur || now > cur.resetAt) {
    if (payHits.size > 5000) payHits.clear();
    payHits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (cur.count >= max) {
    res.status(429).json({ error: 'Too many payment requests. Please wait a moment.' });
    return false;
  }
  cur.count += 1;
  return true;
}

// GET /api/monetization/plans — public configurable plans
router.get('/plans', async (_req: Request, res: Response) => {
  const plans = await listActivePlanConfigs();
  const rz = getCreatorRazorpayConfig();
  return res.json({
    plans,
    paymentProvider: rz.configured ? 'razorpay' : 'unconfigured',
  });
});

// GET /api/monetization/me — server-authoritative plan, subscription & credit balance
router.get('/me', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  const entitlements = await getCreatorEntitlements(userId);
  const rz = getCreatorRazorpayConfig();
  return res.json({
    ...entitlements,
    paymentProviderConfigured: rz.apiReady,
    webhookConfigured: Boolean(rz.webhookSecret),
  });
});

// GET /api/monetization/transactions — cursor-paginated immutable credit ledger
router.get('/transactions', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 25));
  const before = typeof req.query.before === 'string' ? req.query.before.trim() : undefined;
  const items = await listCreditTransactions(userId, limit, before);
  const nextCursor = items.length === limit ? items[items.length - 1]?.created_at || null : null;
  return res.json({ transactions: items, nextCursor });
});

// POST /api/monetization/checkout — creates a real Razorpay order (never fakes payment)
router.post('/checkout', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!limitPaymentRequests(req, res, 10)) return;

  const planCodeRaw = String(req.body?.planCode || '').trim().toLowerCase();
  if (planCodeRaw !== 'starter' && planCodeRaw !== 'plus') {
    return res.status(400).json({ error: 'Valid paid planCode ("starter" or "plus") is required.' });
  }
  const planCode = planCodeRaw as Exclude<PlanCode, 'free'>;

  const rz = getCreatorRazorpayConfig();
  if (!rz.apiReady) {
    return res.status(503).json({
      error: 'Payments are not configured yet. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET on the server.',
      code: 'payment_provider_unconfigured',
    });
  }

  const plan = await getPlanConfig(planCode);
  const amountPaise = Math.max(100, Math.round(plan.price_inr * 100));
  const receipt = `gc_plan_${planCode}_${userId.slice(0, 8)}_${Date.now().toString(36)}`.slice(0, 40);

  try {
    const order = await razorpayCreatorFetch<any>('/orders', {
      method: 'POST',
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt,
        notes: {
          purpose: 'creator_subscription',
          user_id: userId,
          plan_code: planCode,
        },
      }),
    });

    if (isSupabaseConfigured) {
      await supabase.from('creator_subscriptions').upsert(
        {
          user_id: userId,
          provider: 'razorpay',
          provider_order_id: String(order.id),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
    }

    return res.json({
      orderId: order.id,
      amountPaise: order.amount,
      currency: order.currency || 'INR',
      keyId: rz.keyId,
      plan,
    });
  } catch (err: any) {
    return res.status(502).json({
      error: String(err?.message || 'Unable to create Razorpay order').slice(0, 200),
    });
  }
});

// POST /api/monetization/verify-payment — verifies Razorpay payment signature + order server-side
router.post('/verify-payment', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!limitPaymentRequests(req, res, 15)) return;

  const orderId = String(req.body?.razorpay_order_id || '').trim();
  const paymentId = String(req.body?.razorpay_payment_id || '').trim();
  const signature = String(req.body?.razorpay_signature || '').trim();
  if (!orderId || !paymentId || !signature) {
    return res.status(400).json({ error: 'Missing payment verification fields.' });
  }

  const rz = getCreatorRazorpayConfig();
  if (!rz.apiReady) {
    return res.status(503).json({ error: 'Payment provider is not configured.' });
  }

  if (!verifyRazorpayOrderPaymentSignature(orderId, paymentId, signature, rz.keySecret)) {
    return res.status(401).json({ error: 'Invalid payment signature.' });
  }

  try {
    // Re-fetch authoritative order & payment directly from Razorpay API
    const [order, payment] = await Promise.all([
      razorpayCreatorFetch<any>(`/orders/${encodeURIComponent(orderId)}`),
      razorpayCreatorFetch<any>(`/payments/${encodeURIComponent(paymentId)}`),
    ]);

    const noteUserId = String(order?.notes?.user_id || '');
    const notePlan = String(order?.notes?.plan_code || '');
    if (noteUserId !== userId || (notePlan !== 'starter' && notePlan !== 'plus')) {
      return res.status(403).json({ error: 'Payment order does not belong to this account or plan.' });
    }
    if (payment?.order_id !== orderId || payment?.status !== 'captured') {
      return res.status(400).json({ error: `Payment status is ${payment?.status || 'unknown'} (not captured yet).` });
    }

    const amountInr = Math.floor(Number(payment?.amount || 0) / 100);
    const result = await activatePaidPlanAfterVerification({
      userId,
      planCode: notePlan as Exclude<PlanCode, 'free'>,
      provider: 'razorpay',
      orderId,
      paymentId,
      amountInr,
    });

    if (!result.ok) {
      return res.status(400).json({ error: result.error || 'Could not activate subscription.' });
    }

    return res.json({
      ok: true,
      alreadyApplied: result.alreadyApplied,
      balanceAfter: result.balanceAfter,
      planCode: notePlan,
    });
  } catch (err: any) {
    return res.status(502).json({ error: String(err?.message || 'Payment verification failed').slice(0, 200) });
  }
});

// POST /api/monetization/cancel — schedules cancellation at period end
router.post('/cancel', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Unauthorized' });
  if (!isSupabaseConfigured) return res.status(503).json({ error: 'Database is not configured.' });
  const { error } = await supabase
    .from('creator_subscriptions')
    .update({ cancel_at_period_end: true, updated_at: new Date().toISOString() })
    .eq('user_id', userId);
  if (error) return res.status(500).json({ error: error.message });
  return res.json({ ok: true, cancelAtPeriodEnd: true });
});

// POST /api/monetization/webhook/razorpay — authenticated server-to-server webhook with replay dedupe
router.post('/webhook/razorpay', async (req: any, res: Response) => {
  const rz = getCreatorRazorpayConfig();
  if (!rz.webhookSecret) {
    return res.status(503).json({ error: 'RAZORPAY_WEBHOOK_SECRET is not configured' });
  }

  const signature = String(req.headers['x-razorpay-signature'] || '');
  const rawBody: Buffer | undefined = req.rawBody;
  if (!rawBody || !verifyRazorpayWebhookHmac(rawBody, signature, rz.webhookSecret)) {
    return res.status(401).json({ error: 'Invalid Razorpay webhook signature' });
  }

  const eventId = String(req.headers['x-razorpay-event-id'] || '').trim();
  const eventType = String(req.body?.event || '').trim();
  const payloadHash = crypto.createHash('sha256').update(rawBody).digest('hex');

  if (eventId) {
    const dedupe = await recordWebhookEventOnce({
      provider: 'razorpay',
      eventId,
      eventType,
      payloadHash,
    });
    if (dedupe.duplicate) {
      return res.json({ ok: true, duplicate: true });
    }
  }

  try {
    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const payment = req.body?.payload?.payment?.entity;
      const orderId = String(payment?.order_id || req.body?.payload?.order?.entity?.id || '').trim();
      const paymentId = String(payment?.id || '').trim();
      const notes = payment?.notes || req.body?.payload?.order?.entity?.notes || {};
      if (notes?.purpose === 'creator_subscription' && notes?.user_id && (notes?.plan_code === 'starter' || notes?.plan_code === 'plus') && paymentId && orderId) {
        await activatePaidPlanAfterVerification({
          userId: String(notes.user_id),
          planCode: notes.plan_code as Exclude<PlanCode, 'free'>,
          provider: 'razorpay',
          orderId,
          paymentId,
          amountInr: Math.floor(Number(payment?.amount || 0) / 100),
        });
      }
    } else if (eventType === 'payment.failed') {
      const notes = req.body?.payload?.payment?.entity?.notes || {};
      if (notes?.purpose === 'creator_subscription' && notes?.user_id && isSupabaseConfigured) {
        await supabase
          .from('creator_subscriptions')
          .update({ status: 'past_due', updated_at: new Date().toISOString() })
          .eq('user_id', String(notes.user_id));
      }
    } else if (eventType === 'refund.processed') {
      // Idempotent audit marker — admin decides whether to adjust credits for refunded subscriptions
      const refundEntity = req.body?.payload?.refund?.entity;
      console.log('[Monetization] refund processed:', String(refundEntity?.id || 'unknown'));
    }

    return res.json({ ok: true });
  } catch (err: any) {
    console.error('[Monetization] webhook error:', String(err?.message || err).slice(0, 200));
    return res.status(500).json({ error: 'Webhook processing error' });
  }
});

export default router;
