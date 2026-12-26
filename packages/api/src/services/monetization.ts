import crypto from 'crypto';
import { isSupabaseConfigured, supabase } from './supabase';

export type PlanCode = 'free' | 'starter' | 'plus';

export interface CreatorPlanConfig {
  plan_code: PlanCode;
  display_name: string;
  price_inr: number;
  monthly_credits: number;
  max_clip_duration_sec: number;
  allow_vertical_crop: boolean;
  allow_download: boolean;
  is_active: boolean;
}

export interface CreatorEntitlements {
  userId: string;
  plan: CreatorPlanConfig;
  subscriptionStatus: 'active' | 'past_due' | 'cancelled' | 'expired' | 'pending_payment';
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  creditBalance: number;
  monthlyAllowance: number;
  usedThisPeriod: number;
  periodKey: string;
  dbReady: boolean;
}

export const DEFAULT_PLANS: Record<PlanCode, CreatorPlanConfig> = {
  free: {
    plan_code: 'free',
    display_name: 'Free',
    price_inr: 0,
    monthly_credits: 2,
    max_clip_duration_sec: 30,
    allow_vertical_crop: true,
    allow_download: false,
    is_active: true,
  },
  starter: {
    plan_code: 'starter',
    display_name: 'Starter',
    price_inr: 49,
    monthly_credits: 15,
    max_clip_duration_sec: 45,
    allow_vertical_crop: true,
    allow_download: true,
    is_active: true,
  },
  plus: {
    plan_code: 'plus',
    display_name: 'Plus',
    price_inr: 99,
    monthly_credits: 40,
    max_clip_duration_sec: 60,
    allow_vertical_crop: true,
    allow_download: true,
    is_active: true,
  },
};

export function currentUtcPeriodKey(now = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getCreatorRazorpayConfig() {
  const keyId = String(process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = String(process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  const apiReady = Boolean(keyId && keySecret);
  return {
    keyId,
    keySecret,
    webhookSecret,
    apiReady,
    configured: Boolean(apiReady && webhookSecret),
  };
}

/** Constant-time HMAC-SHA256 verification for Razorpay webhook raw body. */
export function verifyRazorpayWebhookHmac(rawBody: Buffer, signatureHeader: string, secret: string): boolean {
  if (!rawBody?.length || !signatureHeader || !secret) return false;
  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const provided = Buffer.from(signatureHeader.trim(), 'utf8');
  const expected = Buffer.from(expectedHex, 'utf8');
  if (provided.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(expected, provided);
  } catch {
    return false;
  }
}

/** Constant-time HMAC-SHA256 verification for Razorpay checkout order payment signature. */
export function verifyRazorpayOrderPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  keySecret: string
): boolean {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const expectedHex = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  const provided = Buffer.from(signature.trim(), 'utf8');
  const expected = Buffer.from(expectedHex, 'utf8');
  if (provided.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(expected, provided);
  } catch {
    return false;
  }
}

export async function razorpayCreatorFetch<T = any>(pathname: string, init: RequestInit = {}): Promise<T> {
  const { keyId, keySecret, apiReady } = getCreatorRazorpayConfig();
  if (!apiReady) {
    throw new Error('RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are not configured on the server.');
  }
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(`https://api.razorpay.com/v1${pathname}`, {
      ...init,
      signal: controller.signal,
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const msg = String(json?.error?.description || json?.error?.reason || `Razorpay HTTP ${res.status}`);
      throw new Error(msg.slice(0, 200));
    }
    return json as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function listActivePlanConfigs(): Promise<CreatorPlanConfig[]> {
  if (!isSupabaseConfigured) {
    return [DEFAULT_PLANS.free, DEFAULT_PLANS.starter, DEFAULT_PLANS.plus];
  }
  try {
    const { data, error } = await supabase
      .from('creator_plan_configs')
      .select('*')
      .eq('is_active', true)
      .order('price_inr', { ascending: true });
    if (error || !Array.isArray(data) || data.length === 0) {
      return [DEFAULT_PLANS.free, DEFAULT_PLANS.starter, DEFAULT_PLANS.plus];
    }
    return data as CreatorPlanConfig[];
  } catch {
    return [DEFAULT_PLANS.free, DEFAULT_PLANS.starter, DEFAULT_PLANS.plus];
  }
}

export async function getPlanConfig(planCode: PlanCode): Promise<CreatorPlanConfig> {
  const plans = await listActivePlanConfigs();
  return plans.find((p) => p.plan_code === planCode) || DEFAULT_PLANS[planCode] || DEFAULT_PLANS.free;
}

/**
 * Loads server-authoritative subscription & credit balance for a creator.
 * Automatically handles expiry downgrade and idempotent monthly credit reset.
 */
export async function getCreatorEntitlements(userId: string): Promise<CreatorEntitlements> {
  const periodKey = currentUtcPeriodKey();
  const freePlan = await getPlanConfig('free');

  if (!isSupabaseConfigured || !userId) {
    return {
      userId,
      plan: freePlan,
      subscriptionStatus: 'active',
      cancelAtPeriodEnd: false,
      currentPeriodEnd: null,
      creditBalance: 0,
      monthlyAllowance: freePlan.monthly_credits,
      usedThisPeriod: 0,
      periodKey,
      dbReady: false,
    };
  }

  try {
    // 1) Load or initialize subscription
    let { data: sub, error: subErr } = await supabase
      .from('creator_subscriptions')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (subErr) {
      return {
        userId,
        plan: freePlan,
        subscriptionStatus: 'active',
        cancelAtPeriodEnd: false,
        currentPeriodEnd: null,
        creditBalance: 0,
        monthlyAllowance: freePlan.monthly_credits,
        usedThisPeriod: 0,
        periodKey,
        dbReady: false,
      };
    }

    if (!sub) {
      const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const { data: created } = await supabase
        .from('creator_subscriptions')
        .insert({
          user_id: userId,
          plan_code: 'free',
          status: 'active',
          provider: 'none',
          monthly_credits: freePlan.monthly_credits,
          current_period_end: periodEnd,
        })
        .select('*')
        .single();
      sub = created;
    }

    let planCode: PlanCode = (sub?.plan_code === 'starter' || sub?.plan_code === 'plus') ? sub.plan_code : 'free';
    let subStatus = (sub?.status || 'active') as CreatorEntitlements['subscriptionStatus'];

    // 2) Check paid subscription expiry
    if (planCode !== 'free' && sub?.current_period_end) {
      const endMs = Date.parse(String(sub.current_period_end));
      if (Number.isFinite(endMs) && endMs < Date.now()) {
        planCode = 'free';
        subStatus = 'expired';
        await supabase
          .from('creator_subscriptions')
          .update({
            plan_code: 'free',
            status: 'expired',
            monthly_credits: freePlan.monthly_credits,
            updated_at: new Date().toISOString(),
          })
          .eq('user_id', userId);
      }
    }

    const plan = await getPlanConfig(planCode);

    // 3) Idempotent monthly credit reset via PostgreSQL RPC
    await supabase.rpc('gc_reset_monthly_credits', {
      p_user_id: userId,
      p_period_key: periodKey,
      p_allowance: plan.monthly_credits,
    });

    const { data: wallet } = await supabase
      .from('creator_credits')
      .select('balance, monthly_allowance, used_this_period, period_key')
      .eq('user_id', userId)
      .maybeSingle();

    return {
      userId,
      plan,
      subscriptionStatus: subStatus,
      cancelAtPeriodEnd: Boolean(sub?.cancel_at_period_end),
      currentPeriodEnd: sub?.current_period_end ? String(sub.current_period_end) : null,
      creditBalance: Math.max(0, Number(wallet?.balance ?? 0)),
      monthlyAllowance: Math.max(0, Number(wallet?.monthly_allowance ?? plan.monthly_credits)),
      usedThisPeriod: Math.max(0, Number(wallet?.used_this_period ?? 0)),
      periodKey: String(wallet?.period_key || periodKey),
      dbReady: true,
    };
  } catch {
    return {
      userId,
      plan: freePlan,
      subscriptionStatus: 'active',
      cancelAtPeriodEnd: false,
      currentPeriodEnd: null,
      creditBalance: 0,
      monthlyAllowance: freePlan.monthly_credits,
      usedThisPeriod: 0,
      periodKey,
      dbReady: false,
    };
  }
}

/**
 * Atomic, idempotent credit deduction via DB RPC.
 * Prevents negative balances and double-charges under concurrent requests.
 */
export async function deductCreditForJob(params: {
  userId: string;
  amount?: number;
  idempotencyKey: string;
  jobId?: string | null;
  reason?: string;
}): Promise<{ ok: boolean; balanceAfter: number; alreadyApplied: boolean; errorCode: string }> {
  if (!isSupabaseConfigured) {
    return { ok: false, balanceAfter: 0, alreadyApplied: false, errorCode: 'db_unconfigured' };
  }
  const amount = Math.max(1, Math.floor(params.amount ?? 1));
  try {
    const { data, error } = await supabase.rpc('gc_deduct_creator_credit', {
      p_user_id: params.userId,
      p_amount: amount,
      p_idempotency_key: params.idempotencyKey,
      p_job_id: params.jobId || null,
      p_reason: params.reason || 'Highlight clip generation',
    });
    if (error) {
      return { ok: false, balanceAfter: 0, alreadyApplied: false, errorCode: error.message || 'deduction_failed' };
    }
    const row = Array.isArray(data) ? data[0] : data;
    return {
      ok: Boolean(row?.ok),
      balanceAfter: Math.max(0, Number(row?.balance_after ?? 0)),
      alreadyApplied: Boolean(row?.already_applied),
      errorCode: String(row?.error_code || ''),
    };
  } catch (err: any) {
    return { ok: false, balanceAfter: 0, alreadyApplied: false, errorCode: String(err?.message || 'rpc_error') };
  }
}

/**
 * Atomic, idempotent credit refund (never refunds twice for the same job).
 */
export async function refundCreditForJob(params: {
  userId: string;
  amount?: number;
  idempotencyKey: string;
  jobId?: string | null;
  reason?: string;
}): Promise<{ ok: boolean; balanceAfter: number; alreadyApplied: boolean; errorCode: string }> {
  if (!isSupabaseConfigured) {
    return { ok: false, balanceAfter: 0, alreadyApplied: false, errorCode: 'db_unconfigured' };
  }
  const amount = Math.max(1, Math.floor(params.amount ?? 1));
  try {
    const { data, error } = await supabase.rpc('gc_grant_creator_credit', {
      p_user_id: params.userId,
      p_amount: amount,
      p_idempotency_key: params.idempotencyKey,
      p_tx_type: 'refund',
      p_payment_provider: '',
      p_payment_ref: '',
      p_amount_inr: 0,
      p_reason: params.reason || 'Highlight generation failed — automatic refund',
      p_job_id: params.jobId || null,
    });
    if (error) {
      return { ok: false, balanceAfter: 0, alreadyApplied: false, errorCode: error.message || 'refund_failed' };
    }
    const row = Array.isArray(data) ? data[0] : data;
    return {
      ok: Boolean(row?.ok),
      balanceAfter: Math.max(0, Number(row?.balance_after ?? 0)),
      alreadyApplied: Boolean(row?.already_applied),
      errorCode: String(row?.error_code || ''),
    };
  } catch (err: any) {
    return { ok: false, balanceAfter: 0, alreadyApplied: false, errorCode: String(err?.message || 'rpc_error') };
  }
}

/**
 * Activates a paid subscription and grants monthly credits idempotently
 * ONLY after server-side payment verification.
 */
export async function activatePaidPlanAfterVerification(params: {
  userId: string;
  planCode: Exclude<PlanCode, 'free'>;
  provider: 'razorpay' | 'manual_upi';
  orderId: string;
  paymentId: string;
  amountInr: number;
}): Promise<{ ok: boolean; alreadyApplied: boolean; balanceAfter: number; error?: string }> {
  if (!isSupabaseConfigured) {
    return { ok: false, alreadyApplied: false, balanceAfter: 0, error: 'Database is not configured.' };
  }
  const plan = await getPlanConfig(params.planCode);
  if (params.amountInr < plan.price_inr) {
    return { ok: false, alreadyApplied: false, balanceAfter: 0, error: 'Paid amount is less than plan price.' };
  }

  const idemKey = `pay:${params.provider}:${params.paymentId}`;
  const grant = await supabase.rpc('gc_grant_creator_credit', {
    p_user_id: params.userId,
    p_amount: plan.monthly_credits,
    p_idempotency_key: idemKey,
    p_tx_type: 'purchase',
    p_payment_provider: params.provider,
    p_payment_ref: params.paymentId,
    p_amount_inr: params.amountInr,
    p_reason: `${plan.display_name} plan activation (${params.orderId})`,
    p_job_id: null,
  });

  if (grant.error) {
    return { ok: false, alreadyApplied: false, balanceAfter: 0, error: grant.error.message };
  }
  const row = Array.isArray(grant.data) ? grant.data[0] : grant.data;
  const alreadyApplied = Boolean(row?.already_applied);

  const now = new Date();
  const nextEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  await supabase.from('creator_subscriptions').upsert(
    {
      user_id: params.userId,
      plan_code: plan.plan_code,
      status: 'active',
      provider: params.provider,
      provider_order_id: params.orderId,
      monthly_credits: plan.monthly_credits,
      current_period_start: now.toISOString(),
      current_period_end: nextEnd.toISOString(),
      cancel_at_period_end: false,
      last_payment_at: now.toISOString(),
      updated_at: now.toISOString(),
    },
    { onConflict: 'user_id' }
  );

  await supabase
    .from('creator_credits')
    .update({ monthly_allowance: plan.monthly_credits, updated_at: now.toISOString() })
    .eq('user_id', params.userId);

  return {
    ok: true,
    alreadyApplied,
    balanceAfter: Math.max(0, Number(row?.balance_after ?? 0)),
  };
}

export async function recordWebhookEventOnce(params: {
  provider: string;
  eventId: string;
  eventType: string;
  payloadHash: string;
}): Promise<{ duplicate: boolean; ok: boolean }> {
  if (!isSupabaseConfigured || !params.eventId) {
    return { duplicate: false, ok: false };
  }
  try {
    const { error } = await supabase.from('payment_webhook_events').insert({
      provider: params.provider,
      event_id: params.eventId,
      event_type: params.eventType,
      status: 'processed',
      payload_hash: params.payloadHash,
    });
    if (error) {
      if (error.code === '23505' || String(error.message || '').toLowerCase().includes('duplicate')) {
        return { duplicate: true, ok: true };
      }
      return { duplicate: false, ok: false };
    }
    return { duplicate: false, ok: true };
  } catch {
    return { duplicate: false, ok: false };
  }
}

export async function listCreditTransactions(
  userId: string,
  limit = 25,
  beforeIso?: string
): Promise<any[]> {
  if (!isSupabaseConfigured || !userId) return [];
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit || 25)));
  try {
    let query = supabase
      .from('credit_transactions')
      .select('id, job_id, delta, balance_after, tx_type, payment_provider, payment_ref, amount_inr, reason, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(safeLimit);
    if (beforeIso && Number.isFinite(Date.parse(beforeIso))) {
      query = query.lt('created_at', beforeIso);
    }
    const { data, error } = await query;
    if (error || !Array.isArray(data)) return [];
    return data;
  } catch {
    return [];
  }
}
