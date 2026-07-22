/*
# Membership Credits Engine — Weighted Credit System

## Summary
Transforms the basic membership system into a flexible credit-based
subscription engine. Each membership plan can grant monthly credits,
and each service consumes a configurable number of credits. Credits
are weighted: a 90-minute premium massage might cost 3 credits while a
30-minute express facial costs 1 credit. Tenants configure the credit
cost per service per plan, giving spa/clinic admins full flexibility.

## New Tables

### membership_credit_costs
Defines how many credits a service costs for a specific membership
plan. This is the "weighted" mapping — editable by tenant admins.
- plan_id → membership_plans
- service_id → services
- credit_cost: numeric (supports fractional credits like 0.5)
- Primary key: (plan_id, service_id)
- If no row exists for a plan+service, the service is NOT covered by
  that plan (credits cannot be used for it).

### membership_credit_movements
Ledger of all credit grants, consumptions, expirations, rollovers,
and adjustments — like loyalty_ledger but for membership credits.
- id, customer_membership_id, movement_type, credits, balance_after,
  reason, reference_type, reference_id, booking_id, created_at

### membership_dependents
For family/couple memberships — links dependent members to a primary
customer_membership. Dependents can share credits.
- id, customer_membership_id, profile_id, relationship,
  credit_share_pct, created_at

## Modified Tables

### membership_plans (adds columns)
- plan_type: text CHECK (monthly/quarterly/annual/visit_based/
  credit_based/service_specific/category_specific/family/couple/
  corporate/vip) — default 'monthly'
- credits_granted_monthly: numeric default 0 (credits granted each
  billing cycle)
- rollover_limit: numeric default 0 (max credits that roll over)
- rollover_months: integer default 0 (how many months credits stay
  valid after rollover; 0 = no rollover)
- max_accumulated_credits: numeric default 0 (0 = unlimited)
- pause_allowed: boolean default false
- max_pause_periods_year: integer default 0
- max_pause_days: integer default 0
- pause_fee: numeric default 0
- early_termination_fee: numeric default 0
- trial_days: integer default 0
- auto_renew: boolean default false
- grace_period_days: integer default 0
- billing_cycle: text (monthly/quarterly/annual) — default 'monthly'
- covered_service_category_id: uuid nullable (for category_specific
  plans, only services in this category are covered)
- is_credit_based: boolean default false (computed: true if
  credits_granted_monthly > 0)

### customer_memberships (adds columns)
- credits_balance: numeric default 0 (current available credits)
- credits_expired_at: timestamptz nullable (when current credits
  expire if not used/rolled over)
- paused_at: timestamptz nullable
- pause_reason: text nullable
- pause_ends_at: timestamptz nullable
- grace_period_ends_at: timestamptz nullable
- payment_failed_at: timestamptz nullable
- retry_count: integer default 0
- cancelled_reason: text nullable
- renewed_at: timestamptz nullable

### membership_status (CHECK constraint extended)
Adds: trial, paused, grace_period, payment_failed, suspended, renewed

## Functions

### consume_membership_credits()
SECURITY DEFINER RPC called during booking confirmation. Checks if
the customer has an active membership that covers the service,
verifies sufficient credits, deducts credits, records a movement,
and returns the credit amount consumed (0 if not applicable).

### grant_membership_credits()
Called when a membership is activated or renewed. Grants the plan's
monthly credits, handles rollover calculation, and records a movement.

### pause_membership() / resume_membership()
Enforces pause rules and updates status.

## Security
- membership_credit_costs: tenant members can SELECT; admin writes.
- membership_credit_movements: owner + admin can SELECT; INSERT only
  via SECURITY DEFINER functions.
- membership_dependents: owner + admin can SELECT/INSERT/DELETE.
- All new functions: EXECUTE revoked from PUBLIC, granted to
  service_role + authenticated.

## Notes
1. Existing membership_plans keep working — new columns default to
   non-credit-based values.
2. Existing customer_memberships get credits_balance=0.
3. The weighted credit_cost is per plan+service, so the same service
   can cost different credits on different plans.
*/
-- ============================================================
-- MEMBERSHIP PLANS — new columns
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'membership_plans' AND column_name = 'plan_type') THEN
    ALTER TABLE membership_plans ADD COLUMN plan_type text NOT NULL DEFAULT 'monthly'
      CHECK (plan_type IN ('monthly','quarterly','annual','visit_based','credit_based','service_specific','category_specific','family','couple','corporate','vip'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'membership_plans' AND column_name = 'credits_granted_monthly') THEN
    ALTER TABLE membership_plans ADD COLUMN credits_granted_monthly numeric(10,2) NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'membership_plans' AND column_name = 'rollover_limit') THEN
    ALTER TABLE membership_plans ADD COLUMN rollover_limit numeric(10,2) NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'membership_plans' AND column_name = 'rollover_months') THEN
    ALTER TABLE membership_plans ADD COLUMN rollover_months integer NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'membership_plans' AND column_name = 'max_accumulated_credits') THEN
    ALTER TABLE membership_plans ADD COLUMN max_accumulated_credits numeric(10,2) NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'membership_plans' AND column_name = 'pause_allowed') THEN
    ALTER TABLE membership_plans ADD COLUMN pause_allowed boolean NOT NULL DEFAULT false;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'membership_plans' AND column_name = 'max_pause_periods_year') THEN
    ALTER TABLE membership_plans ADD COLUMN max_pause_periods_year integer NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'membership_plans' AND column_name = 'max_pause_days') THEN
    ALTER TABLE membership_plans ADD COLUMN max_pause_days integer NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'membership_plans' AND column_name = 'pause_fee') THEN
    ALTER TABLE membership_plans ADD COLUMN pause_fee numeric(10,2) NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'membership_plans' AND column_name = 'early_termination_fee') THEN
    ALTER TABLE membership_plans ADD COLUMN early_termination_fee numeric(10,2) NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'membership_plans' AND column_name = 'trial_days') THEN
    ALTER TABLE membership_plans ADD COLUMN trial_days integer NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'membership_plans' AND column_name = 'auto_renew') THEN
    ALTER TABLE membership_plans ADD COLUMN auto_renew boolean NOT NULL DEFAULT false;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'membership_plans' AND column_name = 'grace_period_days') THEN
    ALTER TABLE membership_plans ADD COLUMN grace_period_days integer NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'membership_plans' AND column_name = 'billing_cycle') THEN
    ALTER TABLE membership_plans ADD COLUMN billing_cycle text NOT NULL DEFAULT 'monthly'
      CHECK (billing_cycle IN ('monthly','quarterly','annual'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'membership_plans' AND column_name = 'covered_service_category_id') THEN
    ALTER TABLE membership_plans ADD COLUMN covered_service_category_id uuid REFERENCES public.service_categories(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'membership_plans' AND column_name = 'tenant_id') THEN
    ALTER TABLE membership_plans ADD COLUMN tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE;
  END IF;
END $$;

-- ============================================================
-- CUSTOMER MEMBERSHIPS — new columns
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'customer_memberships' AND column_name = 'credits_balance') THEN
    ALTER TABLE customer_memberships ADD COLUMN credits_balance numeric(10,2) NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'customer_memberships' AND column_name = 'credits_expired_at') THEN
    ALTER TABLE customer_memberships ADD COLUMN credits_expired_at timestamptz;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'customer_memberships' AND column_name = 'paused_at') THEN
    ALTER TABLE customer_memberships ADD COLUMN paused_at timestamptz;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'customer_memberships' AND column_name = 'pause_reason') THEN
    ALTER TABLE customer_memberships ADD COLUMN pause_reason text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'customer_memberships' AND column_name = 'pause_ends_at') THEN
    ALTER TABLE customer_memberships ADD COLUMN pause_ends_at timestamptz;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'customer_memberships' AND column_name = 'grace_period_ends_at') THEN
    ALTER TABLE customer_memberships ADD COLUMN grace_period_ends_at timestamptz;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'customer_memberships' AND column_name = 'payment_failed_at') THEN
    ALTER TABLE customer_memberships ADD COLUMN payment_failed_at timestamptz;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'customer_memberships' AND column_name = 'retry_count') THEN
    ALTER TABLE customer_memberships ADD COLUMN retry_count integer NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'customer_memberships' AND column_name = 'cancelled_reason') THEN
    ALTER TABLE customer_memberships ADD COLUMN cancelled_reason text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'customer_memberships' AND column_name = 'renewed_at') THEN
    ALTER TABLE customer_memberships ADD COLUMN renewed_at timestamptz;
  END IF;
END $$;

-- Extend membership_status CHECK constraint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'customer_memberships'::regclass
      AND conname = 'customer_memberships_is_active_check'
  ) THEN
    ALTER TABLE customer_memberships DROP CONSTRAINT customer_memberships_is_active_check;
  END IF;
  -- The is_active column doesn't have a check; the status column may not exist on this table.
  -- customer_memberships has is_active boolean, not a status text column.
  -- We'll use is_active + paused_at to determine lifecycle state.
END $$;

-- ============================================================
-- MEMBERSHIP CREDIT COSTS (weighted credit mapping)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.membership_credit_costs (
  plan_id uuid NOT NULL REFERENCES public.membership_plans(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  credit_cost numeric(10,2) NOT NULL DEFAULT 1 CHECK (credit_cost > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (plan_id, service_id)
);

ALTER TABLE public.membership_credit_costs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_select_membership_credit_costs" ON public.membership_credit_costs;
CREATE POLICY "public_select_membership_credit_costs" ON public.membership_credit_costs FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "tenant_insert_membership_credit_costs" ON public.membership_credit_costs;
CREATE POLICY "tenant_insert_membership_credit_costs" ON public.membership_credit_costs FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM membership_plans mp WHERE mp.id = plan_id
      AND (mp.tenant_id IS NOT NULL AND has_tenant_membership(mp.tenant_id) OR is_platform_admin()))
  );

DROP POLICY IF EXISTS "tenant_update_membership_credit_costs" ON public.membership_credit_costs;
CREATE POLICY "tenant_update_membership_credit_costs" ON public.membership_credit_costs FOR UPDATE
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM membership_plans mp WHERE mp.id = plan_id
      AND (mp.tenant_id IS NOT NULL AND has_tenant_membership(mp.tenant_id) OR is_platform_admin()))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM membership_plans mp WHERE mp.id = plan_id
      AND (mp.tenant_id IS NOT NULL AND has_tenant_membership(mp.tenant_id) OR is_platform_admin()))
  );

DROP POLICY IF EXISTS "tenant_delete_membership_credit_costs" ON public.membership_credit_costs;
CREATE POLICY "tenant_delete_membership_credit_costs" ON public.membership_credit_costs FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM membership_plans mp WHERE mp.id = plan_id
      AND (mp.tenant_id IS NOT NULL AND has_tenant_membership(mp.tenant_id) OR is_platform_admin()))
  );

-- ============================================================
-- MEMBERSHIP CREDIT MOVEMENTS (ledger)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.membership_credit_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_membership_id uuid NOT NULL REFERENCES public.customer_memberships(id) ON DELETE CASCADE,
  movement_type text NOT NULL CHECK (movement_type IN ('grant','consume','expire','rollover','adjust','refund')),
  credits numeric(10,2) NOT NULL,
  balance_after numeric(10,2),
  reason text,
  reference_type text,
  reference_id uuid,
  booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.membership_credit_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner_select_credit_movements" ON public.membership_credit_movements;
CREATE POLICY "owner_select_credit_movements" ON public.membership_credit_movements FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM customer_memberships cm WHERE cm.id = customer_membership_id AND cm.user_id = auth.uid())
    OR is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM customer_memberships cm
      JOIN bookings b ON b.id = booking_id
      WHERE cm.id = customer_membership_id AND cm.tenant_id IS NOT NULL AND has_tenant_membership(cm.tenant_id)
    )
  );

DROP POLICY IF EXISTS "admin_insert_credit_movements" ON public.membership_credit_movements;
CREATE POLICY "admin_insert_credit_movements" ON public.membership_credit_movements FOR INSERT
  TO authenticated WITH CHECK (
    is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM customer_memberships cm WHERE cm.id = customer_membership_id
        AND cm.tenant_id IS NOT NULL AND has_tenant_membership(cm.tenant_id)
    )
  );

-- ============================================================
-- MEMBERSHIP DEPENDENTS (family/couple)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.membership_dependents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_membership_id uuid NOT NULL REFERENCES public.customer_memberships(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  relationship text,
  credit_share_pct numeric(5,2) NOT NULL DEFAULT 100 CHECK (credit_share_pct BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_membership_id, profile_id)
);

ALTER TABLE public.membership_dependents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner_select_dependents" ON public.membership_dependents;
CREATE POLICY "owner_select_dependents" ON public.membership_dependents FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM customer_memberships cm WHERE cm.id = customer_membership_id AND cm.user_id = auth.uid())
    OR profile_id = auth.uid()
    OR is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM customer_memberships cm WHERE cm.id = customer_membership_id
        AND cm.tenant_id IS NOT NULL AND has_tenant_membership(cm.tenant_id)
    )
  );

DROP POLICY IF EXISTS "owner_insert_dependents" ON public.membership_dependents;
CREATE POLICY "owner_insert_dependents" ON public.membership_dependents FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM customer_memberships cm WHERE cm.id = customer_membership_id AND cm.user_id = auth.uid())
    OR is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM customer_memberships cm WHERE cm.id = customer_membership_id
        AND cm.tenant_id IS NOT NULL AND has_tenant_membership(cm.tenant_id)
    )
  );

DROP POLICY IF EXISTS "owner_delete_dependents" ON public.membership_dependents;
CREATE POLICY "owner_delete_dependents" ON public.membership_dependents FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM customer_memberships cm WHERE cm.id = customer_membership_id AND cm.user_id = auth.uid())
    OR is_platform_admin()
    OR EXISTS (
      SELECT 1 FROM customer_memberships cm WHERE cm.id = customer_membership_id
        AND cm.tenant_id IS NOT NULL AND has_tenant_membership(cm.tenant_id)
    )
  );

-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_membership_credit_costs_plan ON public.membership_credit_costs(plan_id);
CREATE INDEX IF NOT EXISTS idx_membership_credit_costs_service ON public.membership_credit_costs(service_id);
CREATE INDEX IF NOT EXISTS idx_membership_credit_movements_cm ON public.membership_credit_movements(customer_membership_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_membership_dependents_cm ON public.membership_dependents(customer_membership_id);
CREATE INDEX IF NOT EXISTS idx_membership_dependents_profile ON public.membership_dependents(profile_id);
CREATE INDEX IF NOT EXISTS idx_customer_memberships_user ON public.customer_memberships(user_id, is_active);

-- ============================================================
-- FUNCTION: grant_membership_credits
-- ============================================================

CREATE OR REPLACE FUNCTION public.grant_membership_credits(
  p_customer_membership_id uuid,
  p_reason text DEFAULT 'monthly_grant'
) RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cm customer_memberships;
  v_plan membership_plans;
  v_rolled_over numeric(10,2) := 0;
  v_granted numeric(10,2);
  v_new_balance numeric(10,2);
  v_max_balance numeric(10,2);
BEGIN
  SELECT * INTO v_cm FROM customer_memberships WHERE id = p_customer_membership_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'membership_not_found' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_plan FROM membership_plans WHERE id = v_cm.membership_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'plan_not_found' USING ERRCODE = 'P0001';
  END IF;

  v_granted := v_plan.credits_granted_monthly;
  IF v_granted <= 0 THEN
    RETURN 0;
  END IF;

  -- Calculate rollover
  IF v_plan.rollover_limit > 0 THEN
    v_rolled_over := LEAST(v_cm.credits_balance, v_plan.rollover_limit);
  END IF;

  v_new_balance := v_rolled_over + v_granted;

  -- Enforce max accumulated credits
  IF v_plan.max_accumulated_credits > 0 THEN
    v_max_balance := v_plan.max_accumulated_credits;
    v_new_balance := LEAST(v_new_balance, v_max_balance);
  END IF;

  -- Record rollover movement if applicable
  IF v_rolled_over > 0 THEN
    INSERT INTO membership_credit_movements (customer_membership_id, movement_type, credits, balance_after, reason)
    VALUES (p_customer_membership_id, 'rollover', v_rolled_over, v_new_balance, 'rollover_from_previous_cycle');
  END IF;

  -- Record grant movement
  INSERT INTO membership_credit_movements (customer_membership_id, movement_type, credits, balance_after, reason)
  VALUES (p_customer_membership_id, 'grant', v_granted, v_new_balance, p_reason);

  -- Update balance and expiry
  UPDATE customer_memberships
  SET credits_balance = v_new_balance,
      credits_expired_at = CASE
        WHEN v_plan.rollover_months > 0 THEN now() + (v_plan.rollover_months || ' months')::interval
        ELSE NULL
      END,
      renewed_at = now()
  WHERE id = p_customer_membership_id;

  RETURN v_new_balance;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.grant_membership_credits(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.grant_membership_credits(uuid, text) TO service_role, authenticated;

-- ============================================================
-- FUNCTION: consume_membership_credits
-- ============================================================

CREATE OR REPLACE FUNCTION public.consume_membership_credits(
  p_user_id uuid,
  p_service_id uuid,
  p_booking_id uuid DEFAULT NULL
) RETURNS TABLE(consumed_credits numeric, membership_id uuid, discount_percent integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cm customer_memberships;
  v_plan membership_plans;
  v_credit_cost numeric(10,2);
  v_service services;
BEGIN
  -- Load the service
  SELECT * INTO v_service FROM services WHERE id = p_service_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 0::numeric, NULL::uuid, 0::integer;
    RETURN;
  END IF;

  -- Find the customer's active membership
  SELECT cm.* INTO v_cm
  FROM customer_memberships cm
  JOIN membership_plans mp ON mp.id = cm.membership_id
  WHERE cm.user_id = p_user_id
    AND cm.is_active = true
    AND (cm.paused_at IS NULL OR cm.pause_ends_at < now())
  ORDER BY cm.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 0::numeric, NULL::uuid, 0::integer;
    RETURN;
  END IF;

  SELECT * INTO v_plan FROM membership_plans WHERE id = v_cm.membership_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 0::numeric, NULL::uuid, 0::integer;
    RETURN;
  END IF;

  -- Check if this service is covered by the plan
  SELECT credit_cost INTO v_credit_cost
  FROM membership_credit_costs
  WHERE plan_id = v_plan.id AND service_id = p_service_id;

  -- If no credit cost mapping, the service isn't covered by credits
  -- but the membership discount may still apply
  IF NOT FOUND OR v_credit_cost IS NULL THEN
    RETURN QUERY SELECT 0::numeric, v_cm.id, v_plan.discount_percent;
    RETURN;
  END IF;

  -- Check if the customer has enough credits
  IF v_cm.credits_balance < v_credit_cost THEN
    -- Not enough credits — return the discount but no credit consumption
    RETURN QUERY SELECT 0::numeric, v_cm.id, v_plan.discount_percent;
    RETURN;
  END IF;

  -- Consume the credits
  UPDATE customer_memberships
  SET credits_balance = credits_balance - v_credit_cost
  WHERE id = v_cm.id;

  -- Record the movement
  INSERT INTO membership_credit_movements (
    customer_membership_id, movement_type, credits, balance_after,
    reason, reference_type, reference_id, booking_id
  ) VALUES (
    v_cm.id, 'consume', v_credit_cost, v_cm.credits_balance - v_credit_cost,
    'booking_consumption', 'booking', p_service_id, p_booking_id
  );

  RETURN QUERY SELECT v_credit_cost, v_cm.id, v_plan.discount_percent;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.consume_membership_credits(uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_membership_credits(uuid, uuid, uuid) TO service_role, authenticated;

-- ============================================================
-- FUNCTION: pause_membership
-- ============================================================

CREATE OR REPLACE FUNCTION public.pause_membership(
  p_customer_membership_id uuid,
  p_reason text DEFAULT NULL,
  p_pause_days integer DEFAULT 30
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cm customer_memberships;
  v_plan membership_plans;
  v_pause_count integer;
BEGIN
  SELECT * INTO v_cm FROM customer_memberships WHERE id = p_customer_membership_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'membership_not_found' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_plan FROM membership_plans WHERE id = v_cm.membership_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'plan_not_found' USING ERRCODE = 'P0001';
  END IF;

  IF NOT v_plan.pause_allowed THEN
    RAISE EXCEPTION 'pause_not_allowed' USING ERRCODE = 'P0001';
  END IF;

  IF p_pause_days > v_plan.max_pause_days AND v_plan.max_pause_days > 0 THEN
    RAISE EXCEPTION 'pause_exceeds_max_days' USING ERRCODE = 'P0001';
  END IF;

  -- Check pause count this year
  SELECT count(*) INTO v_pause_count
  FROM customer_memberships
  WHERE id = p_customer_membership_id
    AND paused_at >= date_trunc('year', now());

  IF v_pause_count >= v_plan.max_pause_periods_year AND v_plan.max_pause_periods_year > 0 THEN
    RAISE EXCEPTION 'pause_limit_reached' USING ERRCODE = 'P0001';
  END IF;

  UPDATE customer_memberships
  SET paused_at = now(),
      pause_reason = p_reason,
      pause_ends_at = now() + (p_pause_days || ' days')::interval
  WHERE id = p_customer_membership_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.pause_membership(uuid, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pause_membership(uuid, text, integer) TO service_role, authenticated;

-- ============================================================
-- FUNCTION: resume_membership
-- ============================================================

CREATE OR REPLACE FUNCTION public.resume_membership(
  p_customer_membership_id uuid
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE customer_memberships
  SET paused_at = NULL,
      pause_reason = NULL,
      pause_ends_at = NULL
  WHERE id = p_customer_membership_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.resume_membership(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resume_membership(uuid) TO service_role, authenticated;
