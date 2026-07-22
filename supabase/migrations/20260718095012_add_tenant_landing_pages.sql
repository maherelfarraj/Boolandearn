/*
# Tenant Landing Page Builder

## What this does
Adds a per-tenant customizable landing page system. Each tenant can have one
landing page configuration (blocks + theme + SEO overrides) that the public
storefront renders dynamically. Industry-specific templates pre-configure the
default block layout for new tenants so the onboarding wizard can offer a
"generate a landing page?" prompt.

## New Tables

### 1. landing_page_templates
Catalog of industry-specific default templates seeded at provisioning time.
Each template defines a default ordered list of blocks, a default theme, and
default hero copy. Read-only reference data.
- id (uuid pk)
- template_key (text, unique) — e.g. 'spa', 'salon', 'clinic', 'gym_studio', 'universal'
- name (text)
- description (text)
- business_type (text) — matches tenants.business_type, nullable for 'universal'
- default_blocks (jsonb) — ordered array of block configs
- default_theme (jsonb) — colors, fonts, layout
- default_seo (jsonb) — default seo_title / seo_description patterns
- is_active (boolean)
- sort_order (int)
- created_at (timestamptz)

### 2. tenant_landing_pages
One row per tenant storing their active landing page configuration.
- id (uuid pk)
- tenant_id (uuid, fk tenants, unique)
- template_key (text) — which template it was created from
- is_published (boolean, default true)
- blocks (jsonb) — ordered array of block configs (type, enabled, config)
- theme (jsonb) — primary_color, accent_color, hero_layout, font_family, button_style, spacing
- seo_overrides (jsonb) — seo_title, seo_description, og_image_url
- created_at (timestamptz)
- updated_at (timestamptz)

## Modified Tables
- tenants: add landing_page_enabled boolean default false

## Security (RLS)
- landing_page_templates: public read (TO anon, authenticated), no writes via API
- tenant_landing_pages:
  - SELECT published pages: TO anon, authenticated (so storefront renders for
    visitors without login) WHERE is_published = true
  - SELECT own (draft + published): TO authenticated, tenant membership check
  - INSERT/UPDATE/DELETE: TO authenticated, tenant membership check

## Template Seed Data
Inserts 5 templates (spa, salon, clinic, gym_studio, universal) with distinct
default block orders and hero copy appropriate to each industry.
*/

-- ============================================================
-- 1. landing_page_templates
-- ============================================================
CREATE TABLE IF NOT EXISTS landing_page_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_key text UNIQUE NOT NULL,
  name text NOT NULL,
  description text,
  business_type text,
  default_blocks jsonb NOT NULL DEFAULT '[]'::jsonb,
  default_theme jsonb NOT NULL DEFAULT '{}'::jsonb,
  default_seo jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE landing_page_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_landing_page_templates" ON landing_page_templates;
CREATE POLICY "public_read_landing_page_templates" ON landing_page_templates FOR SELECT
  TO anon, authenticated USING (true);

-- ============================================================
-- 2. tenant_landing_pages
-- ============================================================
CREATE TABLE IF NOT EXISTS tenant_landing_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  template_key text,
  is_published boolean NOT NULL DEFAULT true,
  blocks jsonb NOT NULL DEFAULT '[]'::jsonb,
  theme jsonb NOT NULL DEFAULT '{}'::jsonb,
  seo_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id)
);

ALTER TABLE tenant_landing_pages ENABLE ROW LEVEL SECURITY;

-- Public can read published landing pages (storefront rendering for visitors)
DROP POLICY IF EXISTS "public_read_published_landing_pages" ON tenant_landing_pages;
CREATE POLICY "public_read_published_landing_pages" ON tenant_landing_pages FOR SELECT
  TO anon, authenticated USING (is_published = true);

-- Tenant members can read their own landing page (draft + published)
DROP POLICY IF EXISTS "members_select_landing_page" ON tenant_landing_pages;
CREATE POLICY "members_select_landing_page" ON tenant_landing_pages FOR SELECT
  TO authenticated USING (
    tenant_id IN (SELECT tm.tenant_id FROM tenant_memberships tm WHERE tm.profile_id = auth.uid())
  );

-- Platform admins can read all landing pages
DROP POLICY IF EXISTS "admin_select_landing_pages" ON tenant_landing_pages;
CREATE POLICY "admin_select_landing_pages" ON tenant_landing_pages FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- Tenant members can insert their own landing page
DROP POLICY IF EXISTS "members_insert_landing_page" ON tenant_landing_pages;
CREATE POLICY "members_insert_landing_page" ON tenant_landing_pages FOR INSERT
  TO authenticated WITH CHECK (
    tenant_id IN (SELECT tm.tenant_id FROM tenant_memberships tm WHERE tm.profile_id = auth.uid())
  );

-- Tenant members can update their own landing page
DROP POLICY IF EXISTS "members_update_landing_page" ON tenant_landing_pages;
CREATE POLICY "members_update_landing_page" ON tenant_landing_pages FOR UPDATE
  TO authenticated
  USING (tenant_id IN (SELECT tm.tenant_id FROM tenant_memberships tm WHERE tm.profile_id = auth.uid()))
  WITH CHECK (tenant_id IN (SELECT tm.tenant_id FROM tenant_memberships tm WHERE tm.profile_id = auth.uid()));

-- Tenant members can delete their own landing page
DROP POLICY IF EXISTS "members_delete_landing_page" ON tenant_landing_pages;
CREATE POLICY "members_delete_landing_page" ON tenant_landing_pages FOR DELETE
  TO authenticated USING (
    tenant_id IN (SELECT tm.tenant_id FROM tenant_memberships tm WHERE tm.profile_id = auth.uid())
  );

-- Platform admins can update any landing page
DROP POLICY IF EXISTS "admin_update_landing_pages" ON tenant_landing_pages;
CREATE POLICY "admin_update_landing_pages" ON tenant_landing_pages FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

-- ============================================================
-- 3. Add landing_page_enabled to tenants
-- ============================================================
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'tenants' AND column_name = 'landing_page_enabled') THEN
    ALTER TABLE tenants ADD COLUMN landing_page_enabled boolean NOT NULL DEFAULT false;
  END IF;
END $$;

-- ============================================================
-- 4. updated_at trigger for tenant_landing_pages
-- ============================================================
CREATE OR REPLACE FUNCTION touch_landing_page_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_landing_page_updated_at ON tenant_landing_pages;
CREATE TRIGGER trg_landing_page_updated_at
  BEFORE UPDATE ON tenant_landing_pages
  FOR EACH ROW EXECUTE FUNCTION touch_landing_page_updated_at();

-- ============================================================
-- 5. Seed template data
-- ============================================================

-- Universal template (fallback for any business type)
INSERT INTO landing_page_templates (template_key, name, description, business_type, sort_order, default_theme, default_seo, default_blocks)
VALUES (
  'universal',
  'Universal',
  'A clean, versatile layout that works for any service business.',
  NULL,
  0,
  '{"hero_layout":"split","button_style":"pill","font_family":"system","spacing":"comfortable"}'::jsonb,
  '{}'::jsonb,
  '[
    {"type":"hero","enabled":true,"config":{"headline":"A visit worth coming back for.","subheadline":"Browse services, pick a time, and we''ll take care of the rest.","show_rating":true}},
    {"type":"services_grid","enabled":true,"config":{"show_categories":true,"max_items":12}},
    {"type":"gift_card_banner","enabled":true,"config":{"headline":"Give the gift of a great visit.","subheadline":"Instant delivery. Redeemable at checkout for any service."}},
    {"type":"team","enabled":true,"config":{"headline":"Meet your practitioners.","max_items":8}},
    {"type":"testimonials","enabled":true,"config":{"headline":"Loved by our clients.","max_items":6}},
    {"type":"gallery","enabled":false,"config":{"headline":"Recent work.","max_items":12}},
    {"type":"contact","enabled":true,"config":{"headline":"Find your closest location."}}
  ]'::jsonb
)
ON CONFLICT (template_key) DO NOTHING;

-- Spa template
INSERT INTO landing_page_templates (template_key, name, description, business_type, sort_order, default_theme, default_seo, default_blocks)
VALUES (
  'spa',
  'Spa',
  'Relaxation-focused layout with calming hero, treatment showcase, and ambiance gallery.',
  'spa',
  1,
  '{"hero_layout":"full_bleed","button_style":"pill","font_family":"serif","spacing":"spacious"}'::jsonb,
  '{}'::jsonb,
  '[
    {"type":"hero","enabled":true,"config":{"headline":"Your sanctuary of calm.","subheadline":"Escape the everyday with treatments designed to restore body and mind.","show_rating":true}},
    {"type":"services_grid","enabled":true,"config":{"show_categories":true,"max_items":12}},
    {"type":"about","enabled":true,"config":{"headline":"A place to unwind.","body":"Our spa blends traditional techniques with modern wellness science to deliver an experience that lingers long after you leave."}},
    {"type":"gallery","enabled":true,"config":{"headline":"Step inside our sanctuary.","max_items":8}},
    {"type":"gift_card_banner","enabled":true,"config":{"headline":"The gift of relaxation.","subheadline":"Instant delivery. Redeemable for any treatment."}},
    {"type":"team","enabled":true,"config":{"headline":"Meet your therapists.","max_items":8}},
    {"type":"testimonials","enabled":true,"config":{"headline":"Pure bliss, every time.","max_items":6}},
    {"type":"contact","enabled":true,"config":{"headline":"Visit our sanctuary."}}
  ]'::jsonb
)
ON CONFLICT (template_key) DO NOTHING;

-- Salon template
INSERT INTO landing_page_templates (template_key, name, description, business_type, sort_order, default_theme, default_seo, default_blocks)
VALUES (
  'salon',
  'Salon',
  'Bold, energetic layout with portfolio gallery front and center.',
  'salon',
  2,
  '{"hero_layout":"split","button_style":"rounded","font_family":"system","spacing":"comfortable"}'::jsonb,
  '{}'::jsonb,
  '[
    {"type":"hero","enabled":true,"config":{"headline":"Look your best self.","subheadline":"Book your next cut, color, or style with our expert team.","show_rating":true}},
    {"type":"gallery","enabled":true,"config":{"headline":"Our recent work.","max_items":12}},
    {"type":"services_grid","enabled":true,"config":{"show_categories":true,"max_items":12}},
    {"type":"team","enabled":true,"config":{"headline":"Meet your stylists.","max_items":8}},
    {"type":"gift_card_banner","enabled":true,"config":{"headline":"Treat someone special.","subheadline":"Instant delivery. Redeemable for any service."}},
    {"type":"testimonials","enabled":true,"config":{"headline":"Our clients love us.","max_items":6}},
    {"type":"contact","enabled":true,"config":{"headline":"Find your closest salon."}}
  ]'::jsonb
)
ON CONFLICT (template_key) DO NOTHING;

-- Clinic template
INSERT INTO landing_page_templates (template_key, name, description, business_type, sort_order, default_theme, default_seo, default_blocks)
VALUES (
  'clinic',
  'Clinic',
  'Professional, trust-focused layout emphasizing expertise and team credentials.',
  'clinic',
  3,
  '{"hero_layout":"centered","button_style":"rounded","font_family":"system","spacing":"comfortable"}'::jsonb,
  '{}'::jsonb,
  '[
    {"type":"hero","enabled":true,"config":{"headline":"Expert care, booked your way.","subheadline":"Schedule appointments with qualified practitioners in minutes.","show_rating":true}},
    {"type":"services_grid","enabled":true,"config":{"show_categories":true,"max_items":12}},
    {"type":"team","enabled":true,"config":{"headline":"Meet our practitioners.","max_items":8}},
    {"type":"about","enabled":true,"config":{"headline":"Committed to your wellbeing.","body":"Our clinic brings together experienced practitioners and modern facilities to deliver care you can trust."}},
    {"type":"testimonials","enabled":true,"config":{"headline":"What our patients say.","max_items":6}},
    {"type":"contact","enabled":true,"config":{"headline":"Visit our clinic."}}
  ]'::jsonb
)
ON CONFLICT (template_key) DO NOTHING;

-- Gym / Fitness studio template
INSERT INTO landing_page_templates (template_key, name, description, business_type, sort_order, default_theme, default_seo, default_blocks)
VALUES (
  'gym_studio',
  'Gym & Fitness Studio',
  'Dynamic layout with class schedule CTA and community-focused testimonials.',
  'gym_studio',
  4,
  '{"hero_layout":"full_bleed","button_style":"square","font_family":"system","spacing":"compact"}'::jsonb,
  '{}'::jsonb,
  '[
    {"type":"hero","enabled":true,"config":{"headline":"Move with purpose.","subheadline":"Book classes and sessions that fit your goals and your schedule.","show_rating":true}},
    {"type":"services_grid","enabled":true,"config":{"show_categories":true,"max_items":12}},
    {"type":"cta_banner","enabled":true,"config":{"headline":"Ready to get started?","subheadline":"Book your first session today."}},
    {"type":"team","enabled":true,"config":{"headline":"Meet your coaches.","max_items":8}},
    {"type":"gallery","enabled":true,"config":{"headline":"Inside the studio.","max_items":8}},
    {"type":"testimonials","enabled":true,"config":{"headline":"Our community.","max_items":6}},
    {"type":"contact","enabled":true,"config":{"headline":"Find your studio."}}
  ]'::jsonb
)
ON CONFLICT (template_key) DO NOTHING;
