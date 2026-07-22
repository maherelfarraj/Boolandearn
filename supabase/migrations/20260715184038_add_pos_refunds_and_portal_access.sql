/*
# POS refunds + customer portal read access

- Add refund tracking columns on `pos_orders`.
- Extend tenants SELECT policy so any authenticated user can read active/trial
  tenants for the portal / storefront.
- Extend loyalty_ledger SELECT so a profile can read their own point history.
*/

ALTER TABLE public.pos_orders
  ADD COLUMN IF NOT EXISTS refunded_total numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz,
  ADD COLUMN IF NOT EXISTS refunded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS refund_reason text;

DROP POLICY IF EXISTS "tenants_public_authenticated" ON public.tenants;
CREATE POLICY "tenants_public_authenticated" ON public.tenants FOR SELECT TO authenticated
  USING (status = ANY (ARRAY['active','trial']));

DROP POLICY IF EXISTS "loyalty_ledger_owner_select" ON public.loyalty_ledger;
CREATE POLICY "loyalty_ledger_owner_select" ON public.loyalty_ledger FOR SELECT TO authenticated
  USING (profile_id = auth.uid());