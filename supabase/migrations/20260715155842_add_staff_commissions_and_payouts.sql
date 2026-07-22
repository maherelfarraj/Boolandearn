/*
# Staff Commissions & Payouts

Compute what each staff member earns on services and product sales for a period,
then generate payouts for approval + paid status.

1. New Tables
   - `commission_rules` — flexible rule set: tenant default, per-staff override, per-service override, or staff+service specific.
     Precedence when computing (most specific wins):
       1. staff_id + service_id
       2. staff_id + null service
       3. null staff + service_id
       4. null staff + null service (tenant default)
     Columns: id, tenant_id, staff_id (nullable), service_id (nullable),
       kind ('service' | 'product' | 'both'), rate_type ('percent' | 'fixed'),
       rate_value numeric(12,4), is_active, timestamps, created_by.

   - `payouts` — a period payout record per staff member.
     Columns: id, tenant_id, staff_id, period_start date, period_end date,
       service_revenue, product_revenue, service_commission, product_commission,
       tips_total, adjustments, gross_total, net_total,
       status ('draft'|'approved'|'paid'), notes, paid_at, created_by, timestamps.

   - `payout_line_items` — every commissionable revenue line contributing to the payout.
     Columns: id, payout_id, tenant_id, source ('booking' | 'pos_order_item'),
       source_id uuid, service_id (nullable), description, revenue, commission_rate,
       commission_amount, created_at.

2. RLS: tenant members read/write on their tenant; platform admins full access.
*/

CREATE TABLE IF NOT EXISTS public.commission_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  staff_id uuid REFERENCES public.staff(id) ON DELETE CASCADE,
  service_id uuid REFERENCES public.services(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'both' CHECK (kind IN ('service','product','both')),
  rate_type text NOT NULL CHECK (rate_type IN ('percent','fixed')),
  rate_value numeric(12,4) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_commission_rules_tenant ON public.commission_rules (tenant_id, is_active);
CREATE INDEX IF NOT EXISTS idx_commission_rules_staff ON public.commission_rules (staff_id) WHERE staff_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_commission_rules_service ON public.commission_rules (service_id) WHERE service_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE RESTRICT,
  period_start date NOT NULL,
  period_end date NOT NULL,
  service_revenue numeric(12,2) NOT NULL DEFAULT 0,
  product_revenue numeric(12,2) NOT NULL DEFAULT 0,
  service_commission numeric(12,2) NOT NULL DEFAULT 0,
  product_commission numeric(12,2) NOT NULL DEFAULT 0,
  tips_total numeric(12,2) NOT NULL DEFAULT 0,
  adjustments numeric(12,2) NOT NULL DEFAULT 0,
  gross_total numeric(12,2) NOT NULL DEFAULT 0,
  net_total numeric(12,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','paid')),
  notes text,
  paid_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payouts_tenant ON public.payouts (tenant_id, period_end DESC);
CREATE INDEX IF NOT EXISTS idx_payouts_staff ON public.payouts (staff_id, period_end DESC);

CREATE TABLE IF NOT EXISTS public.payout_line_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_id uuid NOT NULL REFERENCES public.payouts(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('booking','pos_order_item')),
  source_id uuid NOT NULL,
  service_id uuid REFERENCES public.services(id) ON DELETE SET NULL,
  description text NOT NULL,
  revenue numeric(12,2) NOT NULL DEFAULT 0,
  commission_rate numeric(12,4) NOT NULL DEFAULT 0,
  commission_amount numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payout_line_items_payout ON public.payout_line_items (payout_id);
CREATE INDEX IF NOT EXISTS idx_payout_line_items_tenant ON public.payout_line_items (tenant_id);

ALTER TABLE public.commission_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payout_line_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "commission_rules_select" ON public.commission_rules;
CREATE POLICY "commission_rules_select" ON public.commission_rules FOR SELECT TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
DROP POLICY IF EXISTS "commission_rules_insert" ON public.commission_rules;
CREATE POLICY "commission_rules_insert" ON public.commission_rules FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
DROP POLICY IF EXISTS "commission_rules_update" ON public.commission_rules;
CREATE POLICY "commission_rules_update" ON public.commission_rules FOR UPDATE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
DROP POLICY IF EXISTS "commission_rules_delete" ON public.commission_rules;
CREATE POLICY "commission_rules_delete" ON public.commission_rules FOR DELETE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "payouts_select" ON public.payouts;
CREATE POLICY "payouts_select" ON public.payouts FOR SELECT TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
DROP POLICY IF EXISTS "payouts_insert" ON public.payouts;
CREATE POLICY "payouts_insert" ON public.payouts FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
DROP POLICY IF EXISTS "payouts_update" ON public.payouts;
CREATE POLICY "payouts_update" ON public.payouts FOR UPDATE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
DROP POLICY IF EXISTS "payouts_delete" ON public.payouts;
CREATE POLICY "payouts_delete" ON public.payouts FOR DELETE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "payout_line_items_select" ON public.payout_line_items;
CREATE POLICY "payout_line_items_select" ON public.payout_line_items FOR SELECT TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
DROP POLICY IF EXISTS "payout_line_items_insert" ON public.payout_line_items;
CREATE POLICY "payout_line_items_insert" ON public.payout_line_items FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
DROP POLICY IF EXISTS "payout_line_items_delete" ON public.payout_line_items;
CREATE POLICY "payout_line_items_delete" ON public.payout_line_items FOR DELETE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());