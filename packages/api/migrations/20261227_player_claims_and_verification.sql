-- ============================================================================
-- Gullycast: Player Card Verification, 1-Time Invites, Disputes & Super Admins
--
-- Fixes PostgREST schema-cache errors such as:
--   - "Could not find the function public.claim_by_email in the schema cache"
--   - "Could not find the function public.claim_invite in the schema cache"
--   - "Could not find the function public.file_dispute in the schema cache"
--   - "Could not find the function public.is_super_admin in the schema cache"
--   - "Could not find the table public.disputes / payment_flags in the schema cache"
--
-- Safe & idempotent: can be run multiple times in Supabase -> SQL Editor.
-- After running, it automatically triggers `NOTIFY pgrst, 'reload schema'`.
-- ============================================================================

-- 1) Required extension for cryptographic invite tokens (gen_random_bytes / digest)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2) Private schema for super-admin registry (never exposed to PostgREST API)
CREATE SCHEMA IF NOT EXISTS private;

CREATE TABLE IF NOT EXISTS private.super_admins (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE
);

-- Lock down private schema
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

-- Helper: checks whether current signed-in Supabase user is a super admin
CREATE OR REPLACE FUNCTION private.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = private, public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM private.super_admins sa
    WHERE sa.user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION private.is_super_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_super_admin() TO authenticated;

-- Public RPC wrapper used by Dev Console
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = private, public, auth
AS $$
  SELECT private.is_super_admin();
$$;

REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;

-- 3) Ensure public.players exists and has verification columns (1 account = 1 card)
CREATE TABLE IF NOT EXISTS public.players (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID,
  name VARCHAR(100),
  role VARCHAR(50),
  jersey_number INT
);

ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS email TEXT;

-- Enforce 1 verified card per Google account
CREATE UNIQUE INDEX IF NOT EXISTS players_user_id_unique
  ON public.players (user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS players_email_lower_idx
  ON public.players (lower(email))
  WHERE email IS NOT NULL;

ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS players_public_read ON public.players;
CREATE POLICY players_public_read
  ON public.players
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Prevent exposing raw email column directly via browser anon/authenticated SELECT
-- (must revoke table-level SELECT first since column-level REVOKE does not override it).
REVOKE SELECT ON public.players FROM anon, authenticated;
GRANT SELECT (id, name, user_id, team_id, role, jersey_number) ON public.players TO anon, authenticated;

-- 4) 1-time invite links table (tokens stored strictly as SHA-256 hashes)
CREATE TABLE IF NOT EXISTS public.player_invites (
  id BIGSERIAL PRIMARY KEY,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  used_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS player_invites_player_id_idx
  ON public.player_invites (player_id);

ALTER TABLE public.player_invites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS player_invites_super_admin_all ON public.player_invites;
CREATE POLICY player_invites_super_admin_all
  ON public.player_invites
  FOR ALL
  TO authenticated
  USING (private.is_super_admin())
  WITH CHECK (private.is_super_admin());

-- 5) Player card disputes queue
CREATE TABLE IF NOT EXISTS public.disputes (
  id BIGSERIAL PRIMARY KEY,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE (player_id, user_id)
);

CREATE INDEX IF NOT EXISTS disputes_status_idx ON public.disputes (status, id DESC);

ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS disputes_read_own_or_admin ON public.disputes;
CREATE POLICY disputes_read_own_or_admin
  ON public.disputes
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR private.is_super_admin());

DROP POLICY IF EXISTS disputes_admin_update ON public.disputes;
CREATE POLICY disputes_admin_update
  ON public.disputes
  FOR UPDATE
  TO authenticated
  USING (private.is_super_admin())
  WITH CHECK (private.is_super_admin());

-- 6) Payment flags table (Dev Console review queue)
CREATE TABLE IF NOT EXISTS public.payment_flags (
  id BIGSERIAL PRIMARY KEY,
  player_id UUID NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  resolved BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.payment_flags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payment_flags_super_admin_all ON public.payment_flags;
CREATE POLICY payment_flags_super_admin_all
  ON public.payment_flags
  FOR ALL
  TO authenticated
  USING (private.is_super_admin())
  WITH CHECK (private.is_super_admin());

-- 7) RPC: Auto-claim a player card matching the signed-in Google email
CREATE OR REPLACE FUNCTION public.claim_by_email()
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT;
  v_existing UUID;
  v_player_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in with Google first.';
  END IF;

  -- If this account already holds a verified card, return it immediately
  SELECT p.id INTO v_existing
  FROM public.players p
  WHERE p.user_id = v_uid
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  -- Read verified email from auth.users (fallback to JWT email claim)
  SELECT lower(trim(u.email)) INTO v_email
  FROM auth.users u
  WHERE u.id = v_uid
    AND u.email IS NOT NULL
    AND (u.email_confirmed_at IS NOT NULL OR u.raw_app_meta_data ->> 'provider' = 'google');

  IF v_email IS NULL OR v_email = '' THEN
    v_email := lower(trim(COALESCE(auth.jwt() ->> 'email', '')));
  END IF;

  IF v_email IS NULL OR v_email = '' THEN
    RETURN NULL;
  END IF;

  -- Atomically lock the first matching unclaimed player row
  UPDATE public.players p
  SET user_id = v_uid
  WHERE p.id = (
    SELECT p2.id
    FROM public.players p2
    WHERE p2.user_id IS NULL
      AND p2.email IS NOT NULL
      AND lower(trim(p2.email)) = v_email
    ORDER BY p2.id
    FOR UPDATE SKIP LOCKED
    LIMIT 1
  )
  RETURNING p.id INTO v_player_id;

  RETURN v_player_id;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_by_email() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_by_email() TO authenticated;

-- 8) RPC: Super admin generates a 1-time invite token (valid for 3 days)
CREATE OR REPLACE FUNCTION public.create_invite(p_player UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_player RECORD;
  v_token TEXT;
  v_hash TEXT;
BEGIN
  IF NOT private.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden: super admin access required.';
  END IF;

  SELECT id, user_id INTO v_player
  FROM public.players
  WHERE id = p_player;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Player card not found.';
  END IF;

  IF v_player.user_id IS NOT NULL THEN
    RAISE EXCEPTION 'This player card is already claimed.';
  END IF;

  v_token := encode(gen_random_bytes(24), 'hex');
  v_hash := encode(digest(v_token, 'sha256'), 'hex');

  INSERT INTO public.player_invites (player_id, token_hash, created_by, expires_at)
  VALUES (p_player, v_hash, v_uid, now() + interval '3 days');

  RETURN v_token;
END;
$$;

REVOKE ALL ON FUNCTION public.create_invite(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_invite(UUID) TO authenticated;

-- 9) RPC: Redeem a 1-time invite token and lock the card to auth.uid()
CREATE OR REPLACE FUNCTION public.claim_invite(p_token TEXT)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean TEXT := trim(COALESCE(p_token, ''));
  v_hash TEXT;
  v_inv RECORD;
  v_existing UUID;
  v_player_owner UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in with Google first.';
  END IF;

  IF v_clean = '' THEN
    RAISE EXCEPTION 'Invite token is missing.';
  END IF;

  v_hash := encode(digest(v_clean, 'sha256'), 'hex');

  SELECT * INTO v_inv
  FROM public.player_invites
  WHERE token_hash = v_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid invite link.';
  END IF;

  IF v_inv.used_at IS NOT NULL THEN
    RAISE EXCEPTION 'This invite link has already been used.';
  END IF;

  IF v_inv.expires_at <= now() THEN
    RAISE EXCEPTION 'This invite link has expired.';
  END IF;

  SELECT id INTO v_existing
  FROM public.players
  WHERE user_id = v_uid
  LIMIT 1;

  IF v_existing IS NOT NULL AND v_existing <> v_inv.player_id THEN
    RAISE EXCEPTION 'Your Google account is already linked to another player card.';
  END IF;

  SELECT user_id INTO v_player_owner
  FROM public.players
  WHERE id = v_inv.player_id
  FOR UPDATE;

  IF v_player_owner IS NOT NULL AND v_player_owner <> v_uid THEN
    RAISE EXCEPTION 'This player card has already been claimed by another account.';
  END IF;

  UPDATE public.players
  SET user_id = v_uid
  WHERE id = v_inv.player_id;

  UPDATE public.player_invites
  SET used_at = now(), used_by = v_uid
  WHERE id = v_inv.id;

  RETURN v_inv.player_id;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_invite(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_invite(TEXT) TO authenticated;

-- 10) RPC: File a card ownership dispute for super-admin review
CREATE OR REPLACE FUNCTION public.file_dispute(p_player UUID, p_note TEXT DEFAULT '')
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_id BIGINT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in with Google first.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.players WHERE id = p_player) THEN
    RAISE EXCEPTION 'Selected player card does not exist.';
  END IF;

  INSERT INTO public.disputes (player_id, user_id, note, status)
  VALUES (p_player, v_uid, left(trim(COALESCE(p_note, '')), 500), 'pending')
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.file_dispute(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.file_dispute(UUID, TEXT) TO authenticated;

-- 11) RPC: Super admin approves or rejects a dispute (transfers card atomically)
CREATE OR REPLACE FUNCTION public.resolve_dispute(p_id BIGINT, p_approve BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private, auth, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_dispute RECORD;
BEGIN
  IF NOT private.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden: super admin access required.';
  END IF;

  SELECT * INTO v_dispute
  FROM public.disputes
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dispute not found.';
  END IF;

  IF v_dispute.status <> 'pending' THEN
    RAISE EXCEPTION 'This dispute has already been resolved.';
  END IF;

  IF p_approve THEN
    -- Keep 1-account-1-card invariant before transferring ownership
    UPDATE public.players
    SET user_id = NULL
    WHERE user_id = v_dispute.user_id
      AND id <> v_dispute.player_id;

    UPDATE public.players
    SET user_id = v_dispute.user_id
    WHERE id = v_dispute.player_id;

    UPDATE public.disputes
    SET status = 'approved', resolved_at = now(), resolved_by = v_uid
    WHERE id = p_id;

    -- Auto-reject any other competing pending disputes for the same card
    UPDATE public.disputes
    SET status = 'rejected', resolved_at = now(), resolved_by = v_uid
    WHERE player_id = v_dispute.player_id
      AND id <> p_id
      AND status = 'pending';
  ELSE
    UPDATE public.disputes
    SET status = 'rejected', resolved_at = now(), resolved_by = v_uid
    WHERE id = p_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_dispute(BIGINT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_dispute(BIGINT, BOOLEAN) TO authenticated;

-- 12) Immediately refresh PostgREST schema cache so RPCs & tables work right away
NOTIFY pgrst, 'reload schema';
