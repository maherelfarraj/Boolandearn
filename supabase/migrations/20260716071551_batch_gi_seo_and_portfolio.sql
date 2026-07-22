/*
# Tenants SEO metadata + storefront portfolio table

- tenants.seo_title / seo_description / og_image_url — nullable, feeds
  `<title>` / `<meta og:*>` on the public storefront when set.
- portfolio_items table lets an admin curate before/after or gallery
  imagery per tenant, optionally tied to a service. Storefront renders
  the section only when at least one active item exists.
*/

ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS seo_title text,
  ADD COLUMN IF NOT EXISTS seo_description text,
  ADD COLUMN IF NOT EXISTS og_image_url text;

CREATE TABLE IF NOT EXISTS public.portfolio_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  service_id uuid REFERENCES public.services(id) ON DELETE SET NULL,
  image_url text NOT NULL,
  caption text,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS portfolio_items_tenant_active_idx
  ON public.portfolio_items(tenant_id, is_active, sort_order);

ALTER TABLE public.portfolio_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "portfolio_public_select" ON public.portfolio_items;
CREATE POLICY "portfolio_public_select" ON public.portfolio_items FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "portfolio_member_insert" ON public.portfolio_items;
CREATE POLICY "portfolio_member_insert" ON public.portfolio_items FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships tm
      WHERE tm.tenant_id = portfolio_items.tenant_id
        AND tm.profile_id = auth.uid()
        AND tm.membership_status = 'active'
    )
  );

DROP POLICY IF EXISTS "portfolio_member_update" ON public.portfolio_items;
CREATE POLICY "portfolio_member_update" ON public.portfolio_items FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships tm
      WHERE tm.tenant_id = portfolio_items.tenant_id
        AND tm.profile_id = auth.uid()
        AND tm.membership_status = 'active'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships tm
      WHERE tm.tenant_id = portfolio_items.tenant_id
        AND tm.profile_id = auth.uid()
        AND tm.membership_status = 'active'
    )
  );

DROP POLICY IF EXISTS "portfolio_member_delete" ON public.portfolio_items;
CREATE POLICY "portfolio_member_delete" ON public.portfolio_items FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships tm
      WHERE tm.tenant_id = portfolio_items.tenant_id
        AND tm.profile_id = auth.uid()
        AND tm.membership_status = 'active'
    )
  );
