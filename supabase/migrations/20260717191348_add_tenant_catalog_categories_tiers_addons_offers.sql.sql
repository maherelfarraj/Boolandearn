/*
# Tenant catalog: categories, pricing tiers, add-on scoping, and offers

## Purpose
Give each tenant a managed catalog admin: structured service categories,
multi-duration pricing tiers, tenant-scoped add-ons, and tenant-scoped
promotions + promo codes (both automatic and code-based offers).

## 1. New tables
- `service_categories` — tenant-owned taxonomy for services.
- `service_pricing_tiers` — multiple price/duration options per service.
- `promotion_scope` — many-to-many link from a promotion to specific
  services and/or categories so offers can be precisely scoped.

## 2. Modified tables (additive only — no data loss)
- `services` — add service_category_id, sort_order, is_active.
- `service_addons` — add tenant_id (backfilled from parent service), branch_id.
- `promotions` — add tenant_id, branch_id.
- `promo_codes` — add tenant_id, branch_id.

## 3. Security (RLS)
- Enable RLS on all new tables.
- Tenant-scoped policies via has_tenant_membership() for authenticated writes;
  anon public SELECT where parent tenant is active/trial (storefront).
- Tenant-scoped policies added to services, service_addons, promotions,
  promo_codes alongside existing admin policies.

## 4. Notes
- Idempotent (IF NOT EXISTS / DO blocks). No destructive operations.
*/

-- ===========================================================================
-- 1. service_categories
-- ===========================================================================
CREATE TABLE IF NOT EXISTS service_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL,
  description text,
  color text,
  cover_image_url text,
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS service_categories_tenant_slug_uniq
  ON service_categories (tenant_id, slug);
CREATE INDEX IF NOT EXISTS service_categories_tenant_idx
  ON service_categories (tenant_id);

ALTER TABLE service_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_select_service_categories" ON service_categories;
CREATE POLICY "tenant_select_service_categories"
ON service_categories FOR SELECT
TO authenticated
USING (has_tenant_membership(tenant_id) OR is_platform_admin());

DROP POLICY IF EXISTS "anon_select_service_categories" ON service_categories;
CREATE POLICY "anon_select_service_categories"
ON service_categories FOR SELECT
TO anon, authenticated
USING (
  is_active AND EXISTS (
    SELECT 1 FROM tenants t
    WHERE t.id = service_categories.tenant_id
      AND t.status IN ('active','trial')
      AND t.deleted_at IS NULL
  )
);

DROP POLICY IF EXISTS "tenant_insert_service_categories" ON service_categories;
CREATE POLICY "tenant_insert_service_categories"
ON service_categories FOR INSERT
TO authenticated
WITH CHECK (has_tenant_membership(tenant_id) OR is_platform_admin());

DROP POLICY IF EXISTS "tenant_update_service_categories" ON service_categories;
CREATE POLICY "tenant_update_service_categories"
ON service_categories FOR UPDATE
TO authenticated
USING (has_tenant_membership(tenant_id) OR is_platform_admin())
WITH CHECK (has_tenant_membership(tenant_id) OR is_platform_admin());

DROP POLICY IF EXISTS "tenant_delete_service_categories" ON service_categories;
CREATE POLICY "tenant_delete_service_categories"
ON service_categories FOR DELETE
TO authenticated
USING (has_tenant_membership(tenant_id) OR is_platform_admin());

-- ===========================================================================
-- 2. service_pricing_tiers
-- ===========================================================================
CREATE TABLE IF NOT EXISTS service_pricing_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  label text NOT NULL,
  duration_minutes int NOT NULL,
  price numeric NOT NULL DEFAULT 0,
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS service_pricing_tiers_tenant_idx ON service_pricing_tiers (tenant_id);
CREATE INDEX IF NOT EXISTS service_pricing_tiers_service_idx ON service_pricing_tiers (service_id);

ALTER TABLE service_pricing_tiers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_select_pricing_tiers" ON service_pricing_tiers;
CREATE POLICY "tenant_select_pricing_tiers"
ON service_pricing_tiers FOR SELECT
TO authenticated
USING (has_tenant_membership(tenant_id) OR is_platform_admin());

DROP POLICY IF EXISTS "anon_select_pricing_tiers" ON service_pricing_tiers;
CREATE POLICY "anon_select_pricing_tiers"
ON service_pricing_tiers FOR SELECT
TO anon, authenticated
USING (
  is_active AND EXISTS (
    SELECT 1 FROM tenants t
    WHERE t.id = service_pricing_tiers.tenant_id
      AND t.status IN ('active','trial')
      AND t.deleted_at IS NULL
  )
);

DROP POLICY IF EXISTS "tenant_insert_pricing_tiers" ON service_pricing_tiers;
CREATE POLICY "tenant_insert_pricing_tiers"
ON service_pricing_tiers FOR INSERT
TO authenticated
WITH CHECK (has_tenant_membership(tenant_id) OR is_platform_admin());

DROP POLICY IF EXISTS "tenant_update_pricing_tiers" ON service_pricing_tiers;
CREATE POLICY "tenant_update_pricing_tiers"
ON service_pricing_tiers FOR UPDATE
TO authenticated
USING (has_tenant_membership(tenant_id) OR is_platform_admin())
WITH CHECK (has_tenant_membership(tenant_id) OR is_platform_admin());

DROP POLICY IF EXISTS "tenant_delete_pricing_tiers" ON service_pricing_tiers;
CREATE POLICY "tenant_delete_pricing_tiers"
ON service_pricing_tiers FOR DELETE
TO authenticated
USING (has_tenant_membership(tenant_id) OR is_platform_admin());

-- ===========================================================================
-- 3. Add columns to existing tables (BEFORE promotion_scope so FK/policies work)
-- ===========================================================================
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='services' AND column_name='service_category_id') THEN
    ALTER TABLE services ADD COLUMN service_category_id uuid REFERENCES service_categories(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='services' AND column_name='sort_order') THEN
    ALTER TABLE services ADD COLUMN sort_order int NOT NULL DEFAULT 0;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='services' AND column_name='is_active') THEN
    ALTER TABLE services ADD COLUMN is_active boolean NOT NULL DEFAULT true;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS services_category_idx ON services (service_category_id);
CREATE INDEX IF NOT EXISTS services_sort_idx ON services (tenant_id, sort_order);

-- service_addons: add tenant_id + branch_id
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='service_addons' AND column_name='tenant_id') THEN
    ALTER TABLE service_addons ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='service_addons' AND column_name='branch_id') THEN
    ALTER TABLE service_addons ADD COLUMN branch_id uuid;
  END IF;
END $$;

UPDATE service_addons sa
SET tenant_id = s.tenant_id
FROM services s
WHERE sa.service_id = s.id AND sa.tenant_id IS NULL;

CREATE INDEX IF NOT EXISTS service_addons_tenant_idx ON service_addons (tenant_id);

-- promotions: add tenant_id + branch_id
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='promotions' AND column_name='tenant_id') THEN
    ALTER TABLE promotions ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='promotions' AND column_name='branch_id') THEN
    ALTER TABLE promotions ADD COLUMN branch_id uuid;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS promotions_tenant_idx ON promotions (tenant_id);

-- promo_codes: add tenant_id + branch_id
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='promo_codes' AND column_name='tenant_id') THEN
    ALTER TABLE promo_codes ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='promo_codes' AND column_name='branch_id') THEN
    ALTER TABLE promo_codes ADD COLUMN branch_id uuid;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS promo_codes_tenant_idx ON promo_codes (tenant_id);

-- ===========================================================================
-- 4. promotion_scope (now promotions.tenant_id exists)
-- ===========================================================================
CREATE TABLE IF NOT EXISTS promotion_scope (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  promotion_id uuid NOT NULL REFERENCES promotions(id) ON DELETE CASCADE,
  service_id uuid REFERENCES services(id) ON DELETE CASCADE,
  service_category_id uuid REFERENCES service_categories(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT promotion_scope_has_target CHECK (
    service_id IS NOT NULL OR service_category_id IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS promotion_scope_promo_idx ON promotion_scope (promotion_id);

ALTER TABLE promotion_scope ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_select_promotion_scope" ON promotion_scope;
CREATE POLICY "tenant_select_promotion_scope"
ON promotion_scope FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM promotions p
    WHERE p.id = promotion_scope.promotion_id
      AND p.tenant_id IS NOT NULL
      AND (has_tenant_membership(p.tenant_id) OR is_platform_admin())
  )
);

DROP POLICY IF EXISTS "tenant_insert_promotion_scope" ON promotion_scope;
CREATE POLICY "tenant_insert_promotion_scope"
ON promotion_scope FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM promotions p
    WHERE p.id = promotion_scope.promotion_id
      AND p.tenant_id IS NOT NULL
      AND (has_tenant_membership(p.tenant_id) OR is_platform_admin())
  )
);

DROP POLICY IF EXISTS "tenant_delete_promotion_scope" ON promotion_scope;
CREATE POLICY "tenant_delete_promotion_scope"
ON promotion_scope FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM promotions p
    WHERE p.id = promotion_scope.promotion_id
      AND p.tenant_id IS NOT NULL
      AND (has_tenant_membership(p.tenant_id) OR is_platform_admin())
  )
);

-- ===========================================================================
-- 5. Tenant-scoped RLS on existing tables (alongside existing admin policies)
-- ===========================================================================
-- service_addons
DROP POLICY IF EXISTS "tenant_select_service_addons" ON service_addons;
CREATE POLICY "tenant_select_service_addons"
ON service_addons FOR SELECT
TO authenticated
USING (tenant_id IS NOT NULL AND (has_tenant_membership(tenant_id) OR is_platform_admin()));

DROP POLICY IF EXISTS "tenant_insert_service_addons" ON service_addons;
CREATE POLICY "tenant_insert_service_addons"
ON service_addons FOR INSERT
TO authenticated
WITH CHECK (tenant_id IS NOT NULL AND (has_tenant_membership(tenant_id) OR is_platform_admin()));

DROP POLICY IF EXISTS "tenant_update_service_addons" ON service_addons;
CREATE POLICY "tenant_update_service_addons"
ON service_addons FOR UPDATE
TO authenticated
USING (tenant_id IS NOT NULL AND (has_tenant_membership(tenant_id) OR is_platform_admin()))
WITH CHECK (tenant_id IS NOT NULL AND (has_tenant_membership(tenant_id) OR is_platform_admin()));

DROP POLICY IF EXISTS "tenant_delete_service_addons" ON service_addons;
CREATE POLICY "tenant_delete_service_addons"
ON service_addons FOR DELETE
TO authenticated
USING (tenant_id IS NOT NULL AND (has_tenant_membership(tenant_id) OR is_platform_admin()));

DROP POLICY IF EXISTS "anon_select_service_addons" ON service_addons;
CREATE POLICY "anon_select_service_addons"
ON service_addons FOR SELECT
TO anon, authenticated
USING (
  is_active AND tenant_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM tenants t
    WHERE t.id = service_addons.tenant_id
      AND t.status IN ('active','trial') AND t.deleted_at IS NULL
  )
);

-- promotions
DROP POLICY IF EXISTS "tenant_select_promotions" ON promotions;
CREATE POLICY "tenant_select_promotions"
ON promotions FOR SELECT
TO authenticated
USING (tenant_id IS NOT NULL AND (has_tenant_membership(tenant_id) OR is_platform_admin()));

DROP POLICY IF EXISTS "tenant_insert_promotions" ON promotions;
CREATE POLICY "tenant_insert_promotions"
ON promotions FOR INSERT
TO authenticated
WITH CHECK (tenant_id IS NOT NULL AND (has_tenant_membership(tenant_id) OR is_platform_admin()));

DROP POLICY IF EXISTS "tenant_update_promotions" ON promotions;
CREATE POLICY "tenant_update_promotions"
ON promotions FOR UPDATE
TO authenticated
USING (tenant_id IS NOT NULL AND (has_tenant_membership(tenant_id) OR is_platform_admin()))
WITH CHECK (tenant_id IS NOT NULL AND (has_tenant_membership(tenant_id) OR is_platform_admin()));

DROP POLICY IF EXISTS "tenant_delete_promotions" ON promotions;
CREATE POLICY "tenant_delete_promotions"
ON promotions FOR DELETE
TO authenticated
USING (tenant_id IS NOT NULL AND (has_tenant_membership(tenant_id) OR is_platform_admin()));

DROP POLICY IF EXISTS "anon_select_promotions" ON promotions;
CREATE POLICY "anon_select_promotions"
ON promotions FOR SELECT
TO anon, authenticated
USING (
  is_active AND tenant_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM tenants t
    WHERE t.id = promotions.tenant_id
      AND t.status IN ('active','trial') AND t.deleted_at IS NULL
  )
);

-- promo_codes
DROP POLICY IF EXISTS "tenant_select_promo_codes" ON promo_codes;
CREATE POLICY "tenant_select_promo_codes"
ON promo_codes FOR SELECT
TO authenticated
USING (tenant_id IS NOT NULL AND (has_tenant_membership(tenant_id) OR is_platform_admin()));

DROP POLICY IF EXISTS "tenant_insert_promo_codes" ON promo_codes;
CREATE POLICY "tenant_insert_promo_codes"
ON promo_codes FOR INSERT
TO authenticated
WITH CHECK (tenant_id IS NOT NULL AND (has_tenant_membership(tenant_id) OR is_platform_admin()));

DROP POLICY IF EXISTS "tenant_update_promo_code" ON promo_codes;
CREATE POLICY "tenant_update_promo_code"
ON promo_codes FOR UPDATE
TO authenticated
USING (tenant_id IS NOT NULL AND (has_tenant_membership(tenant_id) OR is_platform_admin()))
WITH CHECK (tenant_id IS NOT NULL AND (has_tenant_membership(tenant_id) OR is_platform_admin()));

DROP POLICY IF EXISTS "tenant_delete_promo_codes" ON promo_codes;
CREATE POLICY "tenant_delete_promo_codes"
ON promo_codes FOR DELETE
TO authenticated
USING (tenant_id IS NOT NULL AND (has_tenant_membership(tenant_id) OR is_platform_admin()));

-- services: tenant-scoped policies (alongside existing admin + anon policies)
DROP POLICY IF EXISTS "tenant_select_services" ON services;
CREATE POLICY "tenant_select_services"
ON services FOR SELECT
TO authenticated
USING (has_tenant_membership(tenant_id) OR is_platform_admin());

DROP POLICY IF EXISTS "tenant_insert_services" ON services;
CREATE POLICY "tenant_insert_services"
ON services FOR INSERT
TO authenticated
WITH CHECK (has_tenant_membership(tenant_id) OR is_platform_admin());

DROP POLICY IF EXISTS "tenant_update_services" ON services;
CREATE POLICY "tenant_update_services"
ON services FOR UPDATE
TO authenticated
USING (has_tenant_membership(tenant_id) OR is_platform_admin())
WITH CHECK (has_tenant_membership(tenant_id) OR is_platform_admin());

DROP POLICY IF EXISTS "tenant_delete_services" ON services;
CREATE POLICY "tenant_delete_services"
ON services FOR DELETE
TO authenticated
USING (has_tenant_membership(tenant_id) OR is_platform_admin());

-- ===========================================================================
-- 6. updated_at triggers
-- ===========================================================================
CREATE OR REPLACE FUNCTION touch_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS service_categories_touch ON service_categories;
CREATE TRIGGER service_categories_touch BEFORE UPDATE ON service_categories
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

DROP TRIGGER IF EXISTS service_pricing_tiers_touch ON service_pricing_tiers;
CREATE TRIGGER service_pricing_tiers_touch BEFORE UPDATE ON service_pricing_tiers
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
