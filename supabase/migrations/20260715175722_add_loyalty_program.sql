/*
# Loyalty Program (tenant-scoped)

Older single-tenant table `loyalty_transactions` exists from the legacy booking flow;
this migration adds NEW tenant-aware tables and a separate ledger `loyalty_ledger`.

1. New Tables
   - loyalty_programs — one row per tenant with earning rules.
   - loyalty_tiers — customer tiers ranked by min points.
   - loyalty_rewards — redeemable rewards catalog.
   - loyalty_ledger — tenant-scoped points ledger (kind: earn/redeem/adjust/expire/welcome).

2. Trigger: every insert into loyalty_ledger updates profiles.loyalty_points and stamps balance_after.

3. RLS: tenant members read/write. Platform admins full access.
*/

CREATE TABLE IF NOT EXISTS public.loyalty_programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL UNIQUE REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT 'Loyalty rewards',
  is_active boolean NOT NULL DEFAULT true,
  points_per_currency numeric(12,4) NOT NULL DEFAULT 1,
  points_per_visit integer NOT NULL DEFAULT 0,
  welcome_bonus integer NOT NULL DEFAULT 0,
  expiry_days integer NOT NULL DEFAULT 0,
  redeem_value_per_point numeric(12,4) NOT NULL DEFAULT 0.01,
  terms_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.loyalty_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs(id) ON DELETE CASCADE,
  name text NOT NULL,
  min_points integer NOT NULL DEFAULT 0,
  multiplier numeric(6,3) NOT NULL DEFAULT 1,
  perks jsonb NOT NULL DEFAULT '[]'::jsonb,
  color text NOT NULL DEFAULT '#f5f5f4',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_loyalty_tiers_program ON public.loyalty_tiers (program_id, min_points);

CREATE TABLE IF NOT EXISTS public.loyalty_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.loyalty_programs(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  cost_points integer NOT NULL DEFAULT 0,
  kind text NOT NULL CHECK (kind IN ('discount_percent','discount_amount','free_service','free_product','gift','upgrade')),
  value numeric(12,2),
  service_id uuid REFERENCES public.services(id) ON DELETE SET NULL,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  redemption_limit integer,
  is_active boolean NOT NULL DEFAULT true,
  image_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_loyalty_rewards_program ON public.loyalty_rewards (program_id, is_active);

CREATE TABLE IF NOT EXISTS public.loyalty_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('earn','redeem','adjust','expire','welcome')),
  points integer NOT NULL,
  balance_after integer,
  reason text,
  reference_type text,
  reference_id uuid,
  reward_id uuid REFERENCES public.loyalty_rewards(id) ON DELETE SET NULL,
  booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_loyalty_ledger_tenant ON public.loyalty_ledger (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_loyalty_ledger_profile ON public.loyalty_ledger (profile_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.apply_loyalty_ledger_entry()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  new_balance integer;
BEGIN
  UPDATE public.profiles
     SET loyalty_points = COALESCE(loyalty_points, 0) + NEW.points
   WHERE id = NEW.profile_id
   RETURNING loyalty_points INTO new_balance;

  NEW.balance_after := COALESCE(new_balance, NEW.points);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_loyalty_ledger_apply ON public.loyalty_ledger;
CREATE TRIGGER trg_loyalty_ledger_apply
  BEFORE INSERT ON public.loyalty_ledger
  FOR EACH ROW EXECUTE FUNCTION public.apply_loyalty_ledger_entry();

ALTER TABLE public.loyalty_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_ledger ENABLE ROW LEVEL SECURITY;

CREATE POLICY "loyalty_programs_select" ON public.loyalty_programs FOR SELECT TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
CREATE POLICY "loyalty_programs_insert" ON public.loyalty_programs FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
CREATE POLICY "loyalty_programs_update" ON public.loyalty_programs FOR UPDATE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
CREATE POLICY "loyalty_programs_delete" ON public.loyalty_programs FOR DELETE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());

CREATE POLICY "loyalty_tiers_select" ON public.loyalty_tiers FOR SELECT TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
CREATE POLICY "loyalty_tiers_insert" ON public.loyalty_tiers FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
CREATE POLICY "loyalty_tiers_update" ON public.loyalty_tiers FOR UPDATE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
CREATE POLICY "loyalty_tiers_delete" ON public.loyalty_tiers FOR DELETE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());

CREATE POLICY "loyalty_rewards_select" ON public.loyalty_rewards FOR SELECT TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
CREATE POLICY "loyalty_rewards_insert" ON public.loyalty_rewards FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
CREATE POLICY "loyalty_rewards_update" ON public.loyalty_rewards FOR UPDATE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
CREATE POLICY "loyalty_rewards_delete" ON public.loyalty_rewards FOR DELETE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());

CREATE POLICY "loyalty_ledger_select" ON public.loyalty_ledger FOR SELECT TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin() OR profile_id = auth.uid());
CREATE POLICY "loyalty_ledger_insert" ON public.loyalty_ledger FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
CREATE POLICY "loyalty_ledger_delete" ON public.loyalty_ledger FOR DELETE TO authenticated
  USING (public.is_platform_admin());