-- ============================================================================
-- GullyCast: Cloudinary Video Assets, Durable Highlight Jobs, Reels Social,
-- Creator Monetization & Usage Tracking
--
-- Backward-compatible, idempotent migration. Safe to run multiple times.
-- Preserves existing matches, highlights, match_summaries, and reel_clips.
-- Run in Supabase Dashboard -> SQL Editor (or migration runner).
-- ============================================================================

-- 1) Safely extend existing highlights table (preserves legacy rows & columns)
ALTER TABLE public.highlights
  ADD COLUMN IF NOT EXISTS processing_version INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS video_asset_id UUID,
  ADD COLUMN IF NOT EXISTS clip_url TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Allow NB/WD highlight types in legacy schemas that enforced CHECK (type IN ('4','6','W'))
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'highlights_type_check'
      AND conrelid = 'public.highlights'::regclass
  ) THEN
    ALTER TABLE public.highlights DROP CONSTRAINT highlights_type_check;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'highlights_type_allowed_check'
      AND conrelid = 'public.highlights'::regclass
  ) THEN
    ALTER TABLE public.highlights
      ADD CONSTRAINT highlights_type_allowed_check
      CHECK (type IN ('4', '6', 'W', 'NB', 'WD'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_highlights_match_created
  ON public.highlights (match_id, created_at ASC);

-- 2) Persistent video assets (Cloudinary primary + fallback reference tracking)
CREATE TABLE IF NOT EXISTS public.video_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_id TEXT UNIQUE,
  secure_url TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT 'cloudinary'
    CHECK (provider IN ('cloudinary', 'youtube_embed', 'supabase_storage')),
  resource_type TEXT NOT NULL DEFAULT 'video',
  format TEXT DEFAULT 'mp4',
  duration_sec NUMERIC(10, 2) NOT NULL DEFAULT 0,
  width INT NOT NULL DEFAULT 0,
  height INT NOT NULL DEFAULT 0,
  bytes BIGINT NOT NULL DEFAULT 0,
  checksum_sha256 TEXT DEFAULT '',
  aspect_ratio TEXT NOT NULL DEFAULT '16:9'
    CHECK (aspect_ratio IN ('16:9', '9:16', '1:1', 'original')),
  match_id UUID REFERENCES public.matches(id) ON DELETE SET NULL,
  highlight_id UUID REFERENCES public.highlights(id) ON DELETE SET NULL,
  clip_id TEXT NOT NULL,
  owner_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  processing_version INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'UPLOADING', 'VERIFYING', 'READY', 'FAILED', 'FALLBACK', 'DELETED')),
  is_published BOOLEAN NOT NULL DEFAULT false,
  is_manual BOOLEAN NOT NULL DEFAULT false,
  yt_video_id TEXT DEFAULT '',
  start_sec NUMERIC(10, 2) DEFAULT 0,
  end_sec NUMERIC(10, 2) DEFAULT 0,
  failure_reason TEXT DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_video_assets_match_clip
  ON public.video_assets (match_id, clip_id, processing_version DESC);
CREATE INDEX IF NOT EXISTS idx_video_assets_highlight
  ON public.video_assets (highlight_id, processing_version DESC);
CREATE INDEX IF NOT EXISTS idx_video_assets_owner_created
  ON public.video_assets (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_video_assets_published_feed
  ON public.video_assets (is_published, status, created_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_video_assets_public_id_active
  ON public.video_assets (public_id)
  WHERE deleted_at IS NULL AND public_id IS NOT NULL;

-- Link highlights.video_asset_id softly when column exists (safe if re-run)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'fk_highlights_video_asset'
      AND conrelid = 'public.highlights'::regclass
  ) THEN
    ALTER TABLE public.highlights
      ADD CONSTRAINT fk_highlights_video_asset
      FOREIGN KEY (video_asset_id) REFERENCES public.video_assets(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 3) Durable background highlight/clip processing jobs
CREATE TABLE IF NOT EXISTS public.highlight_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_key TEXT NOT NULL UNIQUE,
  match_id UUID REFERENCES public.matches(id) ON DELETE CASCADE,
  highlight_id UUID REFERENCES public.highlights(id) ON DELETE SET NULL,
  clip_id TEXT NOT NULL,
  requested_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  processing_version INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'PROCESSING', 'GENERATED', 'UPLOADING', 'READY', 'FAILED', 'CANCELLED', 'FALLBACK')),
  progress_pct INT NOT NULL DEFAULT 0 CHECK (progress_pct >= 0 AND progress_pct <= 100),
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 3,
  next_retry_at TIMESTAMPTZ,
  locked_by TEXT,
  locked_at TIMESTAMPTZ,
  source_type TEXT NOT NULL DEFAULT 'youtube'
    CHECK (source_type IN ('youtube', 'hls', 'upload', 'recording')),
  source_url TEXT DEFAULT '',
  yt_video_id TEXT DEFAULT '',
  start_sec NUMERIC(10, 2) NOT NULL DEFAULT 0,
  end_sec NUMERIC(10, 2) NOT NULL DEFAULT 0,
  target_duration_sec INT NOT NULL DEFAULT 15 CHECK (target_duration_sec BETWEEN 3 AND 60),
  aspect_ratio TEXT NOT NULL DEFAULT '16:9' CHECK (aspect_ratio IN ('16:9', '9:16', 'original')),
  output_mode TEXT NOT NULL DEFAULT 'window' CHECK (output_mode IN ('window', 'copy', 'transcode')),
  is_manual BOOLEAN NOT NULL DEFAULT false,
  is_draft BOOLEAN NOT NULL DEFAULT false,
  asset_id UUID REFERENCES public.video_assets(id) ON DELETE SET NULL,
  clip_url TEXT DEFAULT '',
  fallback_url TEXT DEFAULT '',
  error_code TEXT DEFAULT '',
  error_message TEXT DEFAULT '',
  credit_deducted BOOLEAN NOT NULL DEFAULT false,
  credit_refunded BOOLEAN NOT NULL DEFAULT false,
  dead_lettered BOOLEAN NOT NULL DEFAULT false,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_highlight_jobs_queue_poll
  ON public.highlight_jobs (status, next_retry_at, created_at ASC)
  WHERE status IN ('PENDING', 'PROCESSING', 'GENERATED', 'UPLOADING');
CREATE INDEX IF NOT EXISTS idx_highlight_jobs_match
  ON public.highlight_jobs (match_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_highlight_jobs_highlight_ver
  ON public.highlight_jobs (highlight_id, processing_version DESC);
CREATE INDEX IF NOT EXISTS idx_highlight_jobs_failed
  ON public.highlight_jobs (status, dead_lettered, updated_at DESC)
  WHERE status = 'FAILED';

-- 4) Creator subscriptions & configurable packages
CREATE TABLE IF NOT EXISTS public.creator_plan_configs (
  plan_code TEXT PRIMARY KEY CHECK (plan_code IN ('free', 'starter', 'plus')),
  display_name TEXT NOT NULL,
  price_inr INT NOT NULL DEFAULT 0 CHECK (price_inr >= 0),
  monthly_credits INT NOT NULL DEFAULT 0 CHECK (monthly_credits >= 0),
  max_clip_duration_sec INT NOT NULL DEFAULT 30 CHECK (max_clip_duration_sec BETWEEN 5 AND 60),
  allow_vertical_crop BOOLEAN NOT NULL DEFAULT true,
  allow_download BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.creator_plan_configs (plan_code, display_name, price_inr, monthly_credits, max_clip_duration_sec, allow_vertical_crop, allow_download)
VALUES
  ('free', 'Free', 0, 2, 30, true, false),
  ('starter', 'Starter', 49, 15, 45, true, true),
  ('plus', 'Plus', 99, 40, 60, true, true)
ON CONFLICT (plan_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.creator_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  plan_code TEXT NOT NULL REFERENCES public.creator_plan_configs(plan_code) DEFAULT 'free',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'past_due', 'cancelled', 'expired', 'pending_payment')),
  provider TEXT NOT NULL DEFAULT 'none'
    CHECK (provider IN ('none', 'razorpay', 'manual_upi')),
  provider_subscription_id TEXT,
  provider_order_id TEXT,
  monthly_credits INT NOT NULL DEFAULT 2,
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_period_end TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
  last_payment_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_creator_subscriptions_status_end
  ON public.creator_subscriptions (status, current_period_end);

CREATE TABLE IF NOT EXISTS public.creator_credits (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  balance INT NOT NULL DEFAULT 2 CHECK (balance >= 0),
  monthly_allowance INT NOT NULL DEFAULT 2 CHECK (monthly_allowance >= 0),
  used_this_period INT NOT NULL DEFAULT 0 CHECK (used_this_period >= 0),
  period_key TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Immutable credit transaction ledger (never update/delete existing entries)
CREATE TABLE IF NOT EXISTS public.credit_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  job_id UUID REFERENCES public.highlight_jobs(id) ON DELETE SET NULL,
  delta INT NOT NULL,
  balance_after INT NOT NULL CHECK (balance_after >= 0),
  tx_type TEXT NOT NULL
    CHECK (tx_type IN ('monthly_grant', 'purchase', 'deduction', 'refund', 'admin_adjustment', 'plan_upgrade')),
  idempotency_key TEXT NOT NULL UNIQUE,
  payment_provider TEXT DEFAULT '',
  payment_ref TEXT DEFAULT '',
  amount_inr INT NOT NULL DEFAULT 0,
  reason TEXT DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_credit_tx_user_created
  ON public.credit_transactions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_credit_tx_payment_ref
  ON public.credit_transactions (payment_provider, payment_ref)
  WHERE payment_ref <> '';

-- Replay/duplicate protection for payment webhooks
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  event_type TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'processed'
    CHECK (status IN ('processed', 'ignored', 'failed')),
  payload_hash TEXT DEFAULT '',
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, event_id)
);

-- 5) Reels social engagement tables
CREATE TABLE IF NOT EXISTS public.reel_likes (
  reel_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (reel_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_reel_likes_reel ON public.reel_likes (reel_id);

CREATE TABLE IF NOT EXISTS public.reel_bookmarks (
  reel_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (reel_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_reel_bookmarks_user ON public.reel_bookmarks (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.reel_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reel_id TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  status TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden', 'deleted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reel_comments_reel_created
  ON public.reel_comments (reel_id, created_at DESC, id DESC)
  WHERE status = 'visible';

-- Window-bucketed unique views (prevents duplicate view inflation)
CREATE TABLE IF NOT EXISTS public.reel_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reel_id TEXT NOT NULL,
  viewer_key TEXT NOT NULL,
  window_bucket TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (reel_id, viewer_key, window_bucket)
);

CREATE INDEX IF NOT EXISTS idx_reel_views_reel ON public.reel_views (reel_id);

CREATE TABLE IF NOT EXISTS public.creator_follows (
  follower_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (follower_id, creator_id),
  CHECK (follower_id <> creator_id)
);

CREATE INDEX IF NOT EXISTS idx_creator_follows_creator ON public.creator_follows (creator_id);

-- 6) Video usage logs & moderation reports
CREATE TABLE IF NOT EXISTS public.video_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  metric_source TEXT NOT NULL DEFAULT 'estimated'
    CHECK (metric_source IN ('provider', 'estimated')),
  operation TEXT NOT NULL
    CHECK (operation IN ('upload', 'upload_failed', 'transform', 'bandwidth', 'delete', 'orphan_cleanup', 'retry')),
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  match_id UUID REFERENCES public.matches(id) ON DELETE SET NULL,
  asset_id UUID REFERENCES public.video_assets(id) ON DELETE SET NULL,
  bytes BIGINT NOT NULL DEFAULT 0,
  duration_sec NUMERIC(10, 2) NOT NULL DEFAULT 0,
  transform_count INT NOT NULL DEFAULT 0,
  estimated_cost_inr NUMERIC(12, 4) NOT NULL DEFAULT 0,
  month_key TEXT NOT NULL DEFAULT TO_CHAR(NOW() AT TIME ZONE 'UTC', 'YYYY-MM'),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_video_usage_month_op
  ON public.video_usage_logs (month_key, operation, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_video_usage_user_month
  ON public.video_usage_logs (user_id, month_key);

CREATE TABLE IF NOT EXISTS public.content_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type TEXT NOT NULL CHECK (target_type IN ('reel', 'comment')),
  target_id TEXT NOT NULL,
  reporter_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reason TEXT NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 300),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'removed', 'dismissed')),
  reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_content_reports_status
  ON public.content_reports (status, created_at DESC);

-- 7) Atomic transactional RPC helpers for credit ledger integrity
CREATE OR REPLACE FUNCTION public.gc_deduct_creator_credit(
  p_user_id UUID,
  p_amount INT,
  p_idempotency_key TEXT,
  p_job_id UUID DEFAULT NULL,
  p_reason TEXT DEFAULT 'Highlight generation'
)
RETURNS TABLE (ok BOOLEAN, balance_after INT, already_applied BOOLEAN, error_code TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing INT;
  v_new_balance INT;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN QUERY SELECT false, 0, false, 'invalid_amount';
    RETURN;
  END IF;

  -- Idempotency check
  SELECT ct.balance_after INTO v_existing
  FROM public.credit_transactions ct
  WHERE ct.idempotency_key = p_idempotency_key
  LIMIT 1;

  IF FOUND THEN
    RETURN QUERY SELECT true, v_existing, true, '';
    RETURN;
  END IF;

  -- Ensure credit wallet exists
  INSERT INTO public.creator_credits (user_id, balance, monthly_allowance, used_this_period)
  VALUES (p_user_id, 2, 2, 0)
  ON CONFLICT (user_id) DO NOTHING;

  -- Lock row and atomically deduct only if sufficient balance
  UPDATE public.creator_credits
  SET balance = balance - p_amount,
      used_this_period = used_this_period + p_amount,
      updated_at = NOW()
  WHERE user_id = p_user_id
    AND balance >= p_amount
  RETURNING balance INTO v_new_balance;

  IF NOT FOUND THEN
    SELECT balance INTO v_new_balance FROM public.creator_credits WHERE user_id = p_user_id;
    RETURN QUERY SELECT false, COALESCE(v_new_balance, 0), false, 'insufficient_credits';
    RETURN;
  END IF;

  INSERT INTO public.credit_transactions (
    user_id, job_id, delta, balance_after, tx_type, idempotency_key, reason
  ) VALUES (
    p_user_id, p_job_id, -p_amount, v_new_balance, 'deduction', p_idempotency_key, COALESCE(p_reason, 'Highlight generation')
  );

  RETURN QUERY SELECT true, v_new_balance, false, '';
END;
$$;

CREATE OR REPLACE FUNCTION public.gc_grant_creator_credit(
  p_user_id UUID,
  p_amount INT,
  p_idempotency_key TEXT,
  p_tx_type TEXT DEFAULT 'purchase',
  p_payment_provider TEXT DEFAULT '',
  p_payment_ref TEXT DEFAULT '',
  p_amount_inr INT DEFAULT 0,
  p_reason TEXT DEFAULT '',
  p_job_id UUID DEFAULT NULL
)
RETURNS TABLE (ok BOOLEAN, balance_after INT, already_applied BOOLEAN, error_code TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing INT;
  v_new_balance INT;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN QUERY SELECT false, 0, false, 'invalid_amount';
    RETURN;
  END IF;

  IF p_tx_type NOT IN ('monthly_grant', 'purchase', 'refund', 'admin_adjustment', 'plan_upgrade') THEN
    RETURN QUERY SELECT false, 0, false, 'invalid_tx_type';
    RETURN;
  END IF;

  SELECT ct.balance_after INTO v_existing
  FROM public.credit_transactions ct
  WHERE ct.idempotency_key = p_idempotency_key
  LIMIT 1;

  IF FOUND THEN
    RETURN QUERY SELECT true, v_existing, true, '';
    RETURN;
  END IF;

  INSERT INTO public.creator_credits (user_id, balance, monthly_allowance, used_this_period)
  VALUES (p_user_id, 0, 2, 0)
  ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.creator_credits
  SET balance = balance + p_amount,
      updated_at = NOW()
  WHERE user_id = p_user_id
  RETURNING balance INTO v_new_balance;

  INSERT INTO public.credit_transactions (
    user_id, job_id, delta, balance_after, tx_type, idempotency_key,
    payment_provider, payment_ref, amount_inr, reason
  ) VALUES (
    p_user_id, p_job_id, p_amount, v_new_balance, p_tx_type, p_idempotency_key,
    COALESCE(p_payment_provider, ''), COALESCE(p_payment_ref, ''), COALESCE(p_amount_inr, 0), COALESCE(p_reason, '')
  );

  RETURN QUERY SELECT true, v_new_balance, false, '';
END;
$$;

CREATE OR REPLACE FUNCTION public.gc_reset_monthly_credits(
  p_user_id UUID,
  p_period_key TEXT,
  p_allowance INT
)
RETURNS TABLE (ok BOOLEAN, balance_after INT, already_reset BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_cur_period TEXT;
  v_new_balance INT;
  v_idem_key TEXT;
BEGIN
  v_idem_key := 'monthly:' || p_user_id::TEXT || ':' || p_period_key;

  INSERT INTO public.creator_credits (user_id, balance, monthly_allowance, used_this_period, period_key)
  VALUES (p_user_id, GREATEST(0, p_allowance), GREATEST(0, p_allowance), 0, p_period_key)
  ON CONFLICT (user_id) DO NOTHING
  RETURNING balance INTO v_new_balance;

  IF FOUND THEN
    INSERT INTO public.credit_transactions (
      user_id, delta, balance_after, tx_type, idempotency_key, reason
    ) VALUES (
      p_user_id, GREATEST(0, p_allowance), v_new_balance, 'monthly_grant', v_idem_key,
      'Monthly allowance for ' || p_period_key
    )
    ON CONFLICT (idempotency_key) DO NOTHING;
    RETURN QUERY SELECT true, v_new_balance, false;
    RETURN;
  END IF;

  SELECT period_key INTO v_cur_period
  FROM public.creator_credits
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_cur_period = p_period_key THEN
    SELECT balance INTO v_new_balance FROM public.creator_credits WHERE user_id = p_user_id;
    RETURN QUERY SELECT true, v_new_balance, true;
    RETURN;
  END IF;

  UPDATE public.creator_credits
  SET balance = GREATEST(0, p_allowance),
      monthly_allowance = GREATEST(0, p_allowance),
      used_this_period = 0,
      period_key = p_period_key,
      updated_at = NOW()
  WHERE user_id = p_user_id
  RETURNING balance INTO v_new_balance;

  INSERT INTO public.credit_transactions (
    user_id, delta, balance_after, tx_type, idempotency_key, reason
  ) VALUES (
    p_user_id, GREATEST(0, p_allowance), v_new_balance, 'monthly_grant', v_idem_key,
    'Monthly allowance reset for ' || p_period_key
  )
  ON CONFLICT (idempotency_key) DO NOTHING;

  RETURN QUERY SELECT true, v_new_balance, false;
END;
$$;

-- 8) Row Level Security (server uses service_role key; public gets read-only where appropriate)
ALTER TABLE public.video_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.highlight_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_plan_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reel_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reel_bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reel_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reel_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creator_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'video_assets' AND policyname = 'video_assets_public_read') THEN
    CREATE POLICY "video_assets_public_read" ON public.video_assets
      FOR SELECT USING (is_published = true AND status = 'READY' AND deleted_at IS NULL);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'creator_plan_configs' AND policyname = 'creator_plan_configs_public_read') THEN
    CREATE POLICY "creator_plan_configs_public_read" ON public.creator_plan_configs
      FOR SELECT USING (is_active = true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'reel_comments' AND policyname = 'reel_comments_public_read') THEN
    CREATE POLICY "reel_comments_public_read" ON public.reel_comments
      FOR SELECT USING (status = 'visible');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'reel_likes' AND policyname = 'reel_likes_public_read') THEN
    CREATE POLICY "reel_likes_public_read" ON public.reel_likes
      FOR SELECT USING (true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'creator_follows' AND policyname = 'creator_follows_public_read') THEN
    CREATE POLICY "creator_follows_public_read" ON public.creator_follows
      FOR SELECT USING (true);
  END IF;
END $$;
