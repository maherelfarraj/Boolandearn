/*
# POS bundle sales — gift cards, packages, memberships

Extends the POS to sell prepaid bundles (gift cards, service packages, and
recurring memberships) at checkout, and adds the RLS + traceability columns
needed for tenant staff to provision them on behalf of customers.

1. Schema changes
- `gift_cards`: add `tenant_id`, `pos_order_id`, `recipient_profile_id`.
- `customer_packages`: add `tenant_id`, `pos_order_id`.
- `customer_memberships`: add `tenant_id`, `pos_order_id`.

2. RLS additions
- New INSERT policy `tenant_insert_gift_cards` — tenant members can issue
  tenant-scoped gift cards from POS.
- New INSERT policy `tenant_insert_customer_packages` — tenant members can
  provision packages on behalf of a customer at POS.
- New INSERT policy `tenant_insert_customer_memberships` — tenant members can
  provision memberships on behalf of a customer at POS.
- No SELECT policy changes: legacy owner/admin SELECT policies remain in
  effect, so a customer still only sees their own packages/memberships and
  tenant admins see everything they administer.

3. Notes
- The new columns are all nullable to keep existing legacy rows untouched;
  new inserts from POS will populate `tenant_id` + `pos_order_id`.
- Nothing in this migration drops, renames, or retypes existing columns.
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='gift_cards' AND column_name='tenant_id') THEN
    ALTER TABLE public.gift_cards ADD COLUMN tenant_id uuid REFERENCES public.tenants(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='gift_cards' AND column_name='pos_order_id') THEN
    ALTER TABLE public.gift_cards ADD COLUMN pos_order_id uuid REFERENCES public.pos_orders(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='gift_cards' AND column_name='recipient_profile_id') THEN
    ALTER TABLE public.gift_cards ADD COLUMN recipient_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customer_packages' AND column_name='tenant_id') THEN
    ALTER TABLE public.customer_packages ADD COLUMN tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customer_packages' AND column_name='pos_order_id') THEN
    ALTER TABLE public.customer_packages ADD COLUMN pos_order_id uuid REFERENCES public.pos_orders(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customer_memberships' AND column_name='tenant_id') THEN
    ALTER TABLE public.customer_memberships ADD COLUMN tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customer_memberships' AND column_name='pos_order_id') THEN
    ALTER TABLE public.customer_memberships ADD COLUMN pos_order_id uuid REFERENCES public.pos_orders(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_gift_cards_tenant ON public.gift_cards (tenant_id) WHERE tenant_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_customer_packages_tenant ON public.customer_packages (tenant_id);
CREATE INDEX IF NOT EXISTS idx_customer_memberships_tenant ON public.customer_memberships (tenant_id);

DROP POLICY IF EXISTS "tenant_insert_gift_cards" ON public.gift_cards;
CREATE POLICY "tenant_insert_gift_cards" ON public.gift_cards FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IS NOT NULL
    AND (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())
  );

DROP POLICY IF EXISTS "tenant_insert_customer_packages" ON public.customer_packages;
CREATE POLICY "tenant_insert_customer_packages" ON public.customer_packages FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IS NOT NULL
    AND (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())
  );

DROP POLICY IF EXISTS "tenant_insert_customer_memberships" ON public.customer_memberships;
CREATE POLICY "tenant_insert_customer_memberships" ON public.customer_memberships FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IS NOT NULL
    AND (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())
  );
