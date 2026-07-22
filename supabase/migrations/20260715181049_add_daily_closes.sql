/*
# End-of-Day Close / Financial Reports

1. New Table
   - `daily_closes` — one row per tenant per close_date.
     Columns: id, tenant_id, branch_id (nullable), close_date, gross_sales,
       discount_total, tax_total, tip_total, refunds_total, net_sales,
       payments_by_method jsonb, expected_cash, counted_cash, cash_variance,
       booking_count, order_count, notes, closed_by, closed_at, timestamps.
   - Unique constraint on (tenant_id, close_date, coalesce(branch_id, uuid_nil)).

2. RLS: tenant members read/write; platform admins full access.
*/

CREATE TABLE IF NOT EXISTS public.daily_closes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  close_date date NOT NULL,
  gross_sales numeric(12,2) NOT NULL DEFAULT 0,
  discount_total numeric(12,2) NOT NULL DEFAULT 0,
  tax_total numeric(12,2) NOT NULL DEFAULT 0,
  tip_total numeric(12,2) NOT NULL DEFAULT 0,
  refunds_total numeric(12,2) NOT NULL DEFAULT 0,
  net_sales numeric(12,2) NOT NULL DEFAULT 0,
  payments_by_method jsonb NOT NULL DEFAULT '{}'::jsonb,
  expected_cash numeric(12,2) NOT NULL DEFAULT 0,
  counted_cash numeric(12,2) NOT NULL DEFAULT 0,
  cash_variance numeric(12,2) NOT NULL DEFAULT 0,
  booking_count integer NOT NULL DEFAULT 0,
  order_count integer NOT NULL DEFAULT 0,
  notes text,
  closed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  closed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_daily_close_tenant_date_branch
  ON public.daily_closes (tenant_id, close_date, COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX IF NOT EXISTS idx_daily_closes_tenant ON public.daily_closes (tenant_id, close_date DESC);

ALTER TABLE public.daily_closes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "daily_closes_select" ON public.daily_closes FOR SELECT TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
CREATE POLICY "daily_closes_insert" ON public.daily_closes FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
CREATE POLICY "daily_closes_update" ON public.daily_closes FOR UPDATE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
CREATE POLICY "daily_closes_delete" ON public.daily_closes FOR DELETE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());