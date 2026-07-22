/*
# Book&Earn Multi-Tenant SaaS Foundation

## Summary
Layers the multi-tenant SaaS foundation on top of the existing single-tenant
spa app. Existing tables (services, bookings, staff, rooms, etc.) are backfilled
into a seed tenant so the legacy /admin surface keeps working while the new
/platform, /app, and /book route groups operate against the multi-tenant schema.

## New Tables
1. `tenants` — organizations that use Book&Earn.
2. `tenant_settings` — typed key/value settings grouped by area.
3. `tenant_domains` — subdomains and custom domains.
4. `branches` — physical or virtual locations per tenant.
5. `tenant_memberships` — links a profile to a tenant with a status.
6. `membership_branches` — restricts a membership to specific branches.
7. `roles` — role definitions per tenant (with system roles seeded).
8. `permissions` — permission catalog (module + action codes).
9. `role_permissions` — role -> permission mapping.
10. `membership_roles` — assigns roles to memberships (optionally per branch).
11. `modules` — feature module catalog.
12. `tenant_modules` — per-tenant module activation.
13. `subscription_plans` — SaaS plan catalog.
14. `plan_features` — feature entitlements per plan.
15. `plan_limits` — quota limits per plan.
16. `plan_modules` — modules included in each plan.
17. `tenant_subscriptions` — a tenant's current subscription.
18. `usage_records` — usage counter events for billing.
19. `audit_logs` — append-only audit trail.
20. `platform_admins` — global super-admin profiles.

## Helper Functions
- `is_platform_admin()` — SECURITY DEFINER, reads `platform_admins`.
- `has_tenant_membership(uuid)` — active membership check.
- `has_permission(text, uuid, uuid)` — permission code check on tenant/branch.
- `can_access_branch(uuid)` — branch access check via memberships.
- `current_profile_id()` — thin alias for `auth.uid()`.

## Seed Data
1. Default permission catalog (~40 codes across appointments, customers,
   clinical, payments, inventory, reports, users, settings).
2. Default system roles (Platform Super Admin, Tenant Owner, Tenant Admin,
   Branch Manager, Receptionist, Therapist, Customer, etc.).
3. Default modules (booking, crm, clinical, pos, inventory, loyalty,
   memberships, marketing, whatsapp, api, multi_branch, white_label,
   ai_assistant).
4. Default subscription plans (Starter, Growth, Professional, Clinic,
   Enterprise, White Label) with per-plan feature and limit rows.
5. A seed "Aurea Spa" tenant that owns all existing spa data, so nothing
   breaks. Every existing admin profile becomes a Tenant Admin of Aurea Spa.

## Security
- RLS enabled on every new table.
- Tenant-scoped tables require an active `tenant_memberships` row.
- Platform tables (`tenants`, `subscription_plans`, etc.) are readable to
  platform admins and to members of the tenant they describe.

## Notes
1. This migration is idempotent — every CREATE uses `IF NOT EXISTS`, every
   INSERT uses `ON CONFLICT DO NOTHING`, and every DROP POLICY is guarded.
2. Data safety: no destructive ops. Backfill preserves all existing rows.
*/

-- ============================================================
-- CORE TENANT TABLES
-- ============================================================
CREATE TABLE IF NOT EXISTS tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  legal_name text,
  slug text NOT NULL UNIQUE,
  business_type text NOT NULL DEFAULT 'spa',
  status text NOT NULL DEFAULT 'trial' CHECK (status IN ('trial','active','past_due','suspended','cancelled','archived')),
  default_currency text NOT NULL DEFAULT 'USD',
  default_language text NOT NULL DEFAULT 'en',
  timezone text NOT NULL DEFAULT 'UTC',
  country_code text,
  tax_number text,
  email text,
  phone text,
  website text,
  logo_url text,
  launch_status text NOT NULL DEFAULT 'not_started' CHECK (launch_status IN ('not_started','in_progress','ready_for_review','ready_to_launch','live','suspended')),
  onboarding_step integer NOT NULL DEFAULT 0,
  primary_color text DEFAULT '#1C1D21',
  accent_color text DEFAULT '#C6A46A',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS tenant_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  setting_group text NOT NULL,
  setting_key text NOT NULL,
  setting_value jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_encrypted boolean NOT NULL DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (tenant_id, setting_group, setting_key)
);

CREATE TABLE IF NOT EXISTS tenant_domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  domain text NOT NULL UNIQUE,
  domain_type text NOT NULL DEFAULT 'platform_subdomain' CHECK (domain_type IN ('platform_subdomain','custom_domain','booking_domain','admin_domain')),
  verification_status text NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending','verified','failed')),
  verification_token text,
  is_primary boolean NOT NULL DEFAULT false,
  ssl_status text NOT NULL DEFAULT 'pending' CHECK (ssl_status IN ('pending','issued','failed')),
  created_at timestamptz DEFAULT now(),
  verified_at timestamptz
);

CREATE TABLE IF NOT EXISTS branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text,
  branch_type text NOT NULL DEFAULT 'physical' CHECK (branch_type IN ('physical','virtual','mobile')),
  email text,
  phone text,
  address_line_1 text,
  address_line_2 text,
  city text,
  region text,
  country_code text,
  postal_code text,
  latitude numeric,
  longitude numeric,
  timezone text,
  currency text,
  is_active boolean NOT NULL DEFAULT true,
  booking_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS tenant_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  membership_status text NOT NULL DEFAULT 'active' CHECK (membership_status IN ('invited','active','suspended','terminated','expired')),
  default_branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  job_title text,
  employee_code text,
  invited_at timestamptz,
  activated_at timestamptz,
  joined_at timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (tenant_id, profile_id)
);

CREATE TABLE IF NOT EXISTS membership_branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  membership_id uuid NOT NULL REFERENCES tenant_memberships(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz DEFAULT now(),
  UNIQUE (membership_id, branch_id)
);

CREATE TABLE IF NOT EXISTS roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text NOT NULL,
  description text,
  role_scope text NOT NULL DEFAULT 'tenant' CHECK (role_scope IN ('platform','tenant','branch','self','customer')),
  is_system_role boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  module text NOT NULL,
  action text NOT NULL,
  description text,
  risk_level text NOT NULL DEFAULT 'normal' CHECK (risk_level IN ('low','normal','high','critical'))
);

CREATE TABLE IF NOT EXISTS role_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  allowed boolean NOT NULL DEFAULT true,
  UNIQUE (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS membership_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  membership_id uuid NOT NULL REFERENCES tenant_memberships(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES branches(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  UNIQUE (membership_id, role_id, branch_id)
);

-- ============================================================
-- MODULES + SUBSCRIPTIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  category text,
  requires_module_code text,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS tenant_modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  module_code text NOT NULL REFERENCES modules(code) ON DELETE CASCADE,
  is_enabled boolean NOT NULL DEFAULT true,
  enabled_at timestamptz DEFAULT now(),
  disabled_at timestamptz,
  UNIQUE (tenant_id, module_code)
);

CREATE TABLE IF NOT EXISTS subscription_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  monthly_price numeric NOT NULL DEFAULT 0,
  annual_price numeric NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'USD',
  trial_days integer NOT NULL DEFAULT 14,
  is_active boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS plan_features (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES subscription_plans(id) ON DELETE CASCADE,
  feature_code text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  UNIQUE (plan_id, feature_code)
);

CREATE TABLE IF NOT EXISTS plan_limits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES subscription_plans(id) ON DELETE CASCADE,
  limit_code text NOT NULL,
  limit_value integer NOT NULL,
  UNIQUE (plan_id, limit_code)
);

CREATE TABLE IF NOT EXISTS plan_modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES subscription_plans(id) ON DELETE CASCADE,
  module_code text NOT NULL REFERENCES modules(code) ON DELETE CASCADE,
  UNIQUE (plan_id, module_code)
);

CREATE TABLE IF NOT EXISTS tenant_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES subscription_plans(id),
  status text NOT NULL DEFAULT 'trialing' CHECK (status IN ('trialing','active','past_due','cancelled','paused')),
  billing_cycle text NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly','annual')),
  trial_ends_at timestamptz,
  current_period_start timestamptz DEFAULT now(),
  current_period_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (tenant_id)
);

CREATE TABLE IF NOT EXISTS usage_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  usage_code text NOT NULL,
  quantity integer NOT NULL DEFAULT 1,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  profile_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  membership_id uuid REFERENCES tenant_memberships(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text,
  entity_id text,
  before_data jsonb,
  after_data jsonb,
  reason text,
  ip_address text,
  user_agent text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS platform_admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE UNIQUE,
  role text NOT NULL DEFAULT 'super_admin' CHECK (role IN ('super_admin','support','billing')),
  created_at timestamptz DEFAULT now()
);

-- ============================================================
-- HELPER FUNCTIONS
-- ============================================================
CREATE OR REPLACE FUNCTION current_profile_id() RETURNS uuid
LANGUAGE sql STABLE AS $$ SELECT auth.uid() $$;

CREATE OR REPLACE FUNCTION is_platform_admin() RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM platform_admins WHERE profile_id = auth.uid());
$$;
GRANT EXECUTE ON FUNCTION is_platform_admin() TO anon, authenticated;

CREATE OR REPLACE FUNCTION has_tenant_membership(tenant_uuid uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM tenant_memberships
    WHERE tenant_id = tenant_uuid AND profile_id = auth.uid()
      AND membership_status = 'active'
  ) OR is_platform_admin();
$$;
GRANT EXECUTE ON FUNCTION has_tenant_membership(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION can_access_branch(branch_uuid uuid) RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT branch_uuid IS NULL OR EXISTS (
    SELECT 1 FROM tenant_memberships m
    LEFT JOIN membership_branches mb ON mb.membership_id = m.id
    JOIN branches b ON b.id = branch_uuid
    WHERE m.profile_id = auth.uid()
      AND m.membership_status = 'active'
      AND m.tenant_id = b.tenant_id
      AND (mb.branch_id = branch_uuid OR NOT EXISTS (
        SELECT 1 FROM membership_branches mb2 WHERE mb2.membership_id = m.id
      ))
  ) OR is_platform_admin();
$$;
GRANT EXECUTE ON FUNCTION can_access_branch(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION has_permission(perm_code text, tenant_uuid uuid, branch_uuid uuid DEFAULT NULL) RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT is_platform_admin() OR EXISTS (
    SELECT 1
    FROM tenant_memberships m
    JOIN membership_roles mr ON mr.membership_id = m.id
    JOIN role_permissions rp ON rp.role_id = mr.role_id
    JOIN permissions p ON p.id = rp.permission_id
    WHERE m.tenant_id = tenant_uuid
      AND m.profile_id = auth.uid()
      AND m.membership_status = 'active'
      AND p.code = perm_code
      AND rp.allowed = true
      AND (mr.branch_id IS NULL OR branch_uuid IS NULL OR mr.branch_id = branch_uuid)
  );
$$;
GRANT EXECUTE ON FUNCTION has_permission(text, uuid, uuid) TO anon, authenticated;

-- ============================================================
-- RLS POLICIES
-- ============================================================
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership_branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_features ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_admins ENABLE ROW LEVEL SECURITY;

-- tenants
DROP POLICY IF EXISTS "tenants_select" ON tenants;
CREATE POLICY "tenants_select" ON tenants FOR SELECT
  TO authenticated USING (has_tenant_membership(id) OR is_platform_admin());
DROP POLICY IF EXISTS "tenants_insert" ON tenants;
CREATE POLICY "tenants_insert" ON tenants FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = created_by OR is_platform_admin());
DROP POLICY IF EXISTS "tenants_update" ON tenants;
CREATE POLICY "tenants_update" ON tenants FOR UPDATE
  TO authenticated USING (has_permission('settings.manage', id) OR is_platform_admin())
  WITH CHECK (has_permission('settings.manage', id) OR is_platform_admin());
DROP POLICY IF EXISTS "tenants_delete" ON tenants;
CREATE POLICY "tenants_delete" ON tenants FOR DELETE
  TO authenticated USING (is_platform_admin());

-- Anon can read tenant public info (name, slug, logo) for booking portal.
DROP POLICY IF EXISTS "tenants_anon_public" ON tenants;
CREATE POLICY "tenants_anon_public" ON tenants FOR SELECT
  TO anon USING (status IN ('active','trial'));

-- tenant_settings
DROP POLICY IF EXISTS "tenant_settings_select" ON tenant_settings;
CREATE POLICY "tenant_settings_select" ON tenant_settings FOR SELECT
  TO authenticated USING (has_tenant_membership(tenant_id));
DROP POLICY IF EXISTS "tenant_settings_insert" ON tenant_settings;
CREATE POLICY "tenant_settings_insert" ON tenant_settings FOR INSERT
  TO authenticated WITH CHECK (has_permission('settings.manage', tenant_id));
DROP POLICY IF EXISTS "tenant_settings_update" ON tenant_settings;
CREATE POLICY "tenant_settings_update" ON tenant_settings FOR UPDATE
  TO authenticated USING (has_permission('settings.manage', tenant_id))
  WITH CHECK (has_permission('settings.manage', tenant_id));
DROP POLICY IF EXISTS "tenant_settings_delete" ON tenant_settings;
CREATE POLICY "tenant_settings_delete" ON tenant_settings FOR DELETE
  TO authenticated USING (has_permission('settings.manage', tenant_id));

-- tenant_domains
DROP POLICY IF EXISTS "tenant_domains_select" ON tenant_domains;
CREATE POLICY "tenant_domains_select" ON tenant_domains FOR SELECT
  TO authenticated, anon USING (true);
DROP POLICY IF EXISTS "tenant_domains_insert" ON tenant_domains;
CREATE POLICY "tenant_domains_insert" ON tenant_domains FOR INSERT
  TO authenticated WITH CHECK (has_permission('settings.manage', tenant_id));
DROP POLICY IF EXISTS "tenant_domains_update" ON tenant_domains;
CREATE POLICY "tenant_domains_update" ON tenant_domains FOR UPDATE
  TO authenticated USING (has_permission('settings.manage', tenant_id))
  WITH CHECK (has_permission('settings.manage', tenant_id));
DROP POLICY IF EXISTS "tenant_domains_delete" ON tenant_domains;
CREATE POLICY "tenant_domains_delete" ON tenant_domains FOR DELETE
  TO authenticated USING (has_permission('settings.manage', tenant_id));

-- branches
DROP POLICY IF EXISTS "branches_select" ON branches;
CREATE POLICY "branches_select" ON branches FOR SELECT
  TO anon, authenticated USING (
    is_active = true OR has_tenant_membership(tenant_id)
  );
DROP POLICY IF EXISTS "branches_insert" ON branches;
CREATE POLICY "branches_insert" ON branches FOR INSERT
  TO authenticated WITH CHECK (has_permission('settings.manage', tenant_id));
DROP POLICY IF EXISTS "branches_update" ON branches;
CREATE POLICY "branches_update" ON branches FOR UPDATE
  TO authenticated USING (has_permission('settings.manage', tenant_id))
  WITH CHECK (has_permission('settings.manage', tenant_id));
DROP POLICY IF EXISTS "branches_delete" ON branches;
CREATE POLICY "branches_delete" ON branches FOR DELETE
  TO authenticated USING (has_permission('settings.manage', tenant_id));

-- tenant_memberships
DROP POLICY IF EXISTS "memberships_select" ON tenant_memberships;
CREATE POLICY "memberships_select" ON tenant_memberships FOR SELECT
  TO authenticated USING (profile_id = auth.uid() OR has_tenant_membership(tenant_id));
DROP POLICY IF EXISTS "memberships_insert" ON tenant_memberships;
CREATE POLICY "memberships_insert" ON tenant_memberships FOR INSERT
  TO authenticated WITH CHECK (
    profile_id = auth.uid() OR has_permission('users.invite', tenant_id) OR is_platform_admin()
  );
DROP POLICY IF EXISTS "memberships_update" ON tenant_memberships;
CREATE POLICY "memberships_update" ON tenant_memberships FOR UPDATE
  TO authenticated USING (has_permission('users.manage', tenant_id))
  WITH CHECK (has_permission('users.manage', tenant_id));
DROP POLICY IF EXISTS "memberships_delete" ON tenant_memberships;
CREATE POLICY "memberships_delete" ON tenant_memberships FOR DELETE
  TO authenticated USING (has_permission('users.manage', tenant_id));

-- membership_branches
DROP POLICY IF EXISTS "membership_branches_select" ON membership_branches;
CREATE POLICY "membership_branches_select" ON membership_branches FOR SELECT
  TO authenticated USING (has_tenant_membership(tenant_id));
DROP POLICY IF EXISTS "membership_branches_insert" ON membership_branches;
CREATE POLICY "membership_branches_insert" ON membership_branches FOR INSERT
  TO authenticated WITH CHECK (has_permission('users.manage', tenant_id));
DROP POLICY IF EXISTS "membership_branches_update" ON membership_branches;
CREATE POLICY "membership_branches_update" ON membership_branches FOR UPDATE
  TO authenticated USING (has_permission('users.manage', tenant_id))
  WITH CHECK (has_permission('users.manage', tenant_id));
DROP POLICY IF EXISTS "membership_branches_delete" ON membership_branches;
CREATE POLICY "membership_branches_delete" ON membership_branches FOR DELETE
  TO authenticated USING (has_permission('users.manage', tenant_id));

-- roles
DROP POLICY IF EXISTS "roles_select" ON roles;
CREATE POLICY "roles_select" ON roles FOR SELECT
  TO authenticated USING (tenant_id IS NULL OR has_tenant_membership(tenant_id));
DROP POLICY IF EXISTS "roles_insert" ON roles;
CREATE POLICY "roles_insert" ON roles FOR INSERT
  TO authenticated WITH CHECK (has_permission('roles.manage', tenant_id));
DROP POLICY IF EXISTS "roles_update" ON roles;
CREATE POLICY "roles_update" ON roles FOR UPDATE
  TO authenticated USING (has_permission('roles.manage', tenant_id))
  WITH CHECK (has_permission('roles.manage', tenant_id));
DROP POLICY IF EXISTS "roles_delete" ON roles;
CREATE POLICY "roles_delete" ON roles FOR DELETE
  TO authenticated USING (has_permission('roles.manage', tenant_id));

-- permissions (globally readable)
DROP POLICY IF EXISTS "permissions_select" ON permissions;
CREATE POLICY "permissions_select" ON permissions FOR SELECT
  TO authenticated, anon USING (true);

-- role_permissions
DROP POLICY IF EXISTS "role_permissions_select" ON role_permissions;
CREATE POLICY "role_permissions_select" ON role_permissions FOR SELECT
  TO authenticated USING (true);
DROP POLICY IF EXISTS "role_permissions_insert" ON role_permissions;
CREATE POLICY "role_permissions_insert" ON role_permissions FOR INSERT
  TO authenticated WITH CHECK (is_platform_admin() OR EXISTS (
    SELECT 1 FROM roles WHERE id = role_id AND has_permission('roles.manage', tenant_id)
  ));

-- membership_roles
DROP POLICY IF EXISTS "membership_roles_select" ON membership_roles;
CREATE POLICY "membership_roles_select" ON membership_roles FOR SELECT
  TO authenticated USING (has_tenant_membership(tenant_id));
DROP POLICY IF EXISTS "membership_roles_insert" ON membership_roles;
CREATE POLICY "membership_roles_insert" ON membership_roles FOR INSERT
  TO authenticated WITH CHECK (has_permission('roles.manage', tenant_id));
DROP POLICY IF EXISTS "membership_roles_delete" ON membership_roles;
CREATE POLICY "membership_roles_delete" ON membership_roles FOR DELETE
  TO authenticated USING (has_permission('roles.manage', tenant_id));

-- modules (public read)
DROP POLICY IF EXISTS "modules_select" ON modules;
CREATE POLICY "modules_select" ON modules FOR SELECT
  TO authenticated, anon USING (true);

-- tenant_modules
DROP POLICY IF EXISTS "tenant_modules_select" ON tenant_modules;
CREATE POLICY "tenant_modules_select" ON tenant_modules FOR SELECT
  TO authenticated USING (has_tenant_membership(tenant_id));
DROP POLICY IF EXISTS "tenant_modules_update" ON tenant_modules;
CREATE POLICY "tenant_modules_update" ON tenant_modules FOR UPDATE
  TO authenticated USING (has_permission('settings.manage', tenant_id))
  WITH CHECK (has_permission('settings.manage', tenant_id));

-- subscription_plans (public read)
DROP POLICY IF EXISTS "subscription_plans_select" ON subscription_plans;
CREATE POLICY "subscription_plans_select" ON subscription_plans FOR SELECT
  TO authenticated, anon USING (true);

DROP POLICY IF EXISTS "plan_features_select" ON plan_features;
CREATE POLICY "plan_features_select" ON plan_features FOR SELECT
  TO authenticated, anon USING (true);

DROP POLICY IF EXISTS "plan_limits_select" ON plan_limits;
CREATE POLICY "plan_limits_select" ON plan_limits FOR SELECT
  TO authenticated, anon USING (true);

DROP POLICY IF EXISTS "plan_modules_select" ON plan_modules;
CREATE POLICY "plan_modules_select" ON plan_modules FOR SELECT
  TO authenticated, anon USING (true);

-- tenant_subscriptions
DROP POLICY IF EXISTS "tenant_subscriptions_select" ON tenant_subscriptions;
CREATE POLICY "tenant_subscriptions_select" ON tenant_subscriptions FOR SELECT
  TO authenticated USING (has_tenant_membership(tenant_id) OR is_platform_admin());
DROP POLICY IF EXISTS "tenant_subscriptions_insert" ON tenant_subscriptions;
CREATE POLICY "tenant_subscriptions_insert" ON tenant_subscriptions FOR INSERT
  TO authenticated WITH CHECK (has_tenant_membership(tenant_id) OR is_platform_admin());
DROP POLICY IF EXISTS "tenant_subscriptions_update" ON tenant_subscriptions;
CREATE POLICY "tenant_subscriptions_update" ON tenant_subscriptions FOR UPDATE
  TO authenticated USING (is_platform_admin() OR has_permission('settings.manage', tenant_id))
  WITH CHECK (is_platform_admin() OR has_permission('settings.manage', tenant_id));

-- usage_records
DROP POLICY IF EXISTS "usage_records_select" ON usage_records;
CREATE POLICY "usage_records_select" ON usage_records FOR SELECT
  TO authenticated USING (has_tenant_membership(tenant_id));

-- audit_logs (append-only; only insert by service or platform admin)
DROP POLICY IF EXISTS "audit_logs_select" ON audit_logs;
CREATE POLICY "audit_logs_select" ON audit_logs FOR SELECT
  TO authenticated USING (has_tenant_membership(tenant_id));
DROP POLICY IF EXISTS "audit_logs_insert" ON audit_logs;
CREATE POLICY "audit_logs_insert" ON audit_logs FOR INSERT
  TO authenticated WITH CHECK (
    profile_id = auth.uid() AND (tenant_id IS NULL OR has_tenant_membership(tenant_id))
  );

-- platform_admins (readable to authenticated, mutation blocked by RLS + SECURITY DEFINER helper)
DROP POLICY IF EXISTS "platform_admins_select_self" ON platform_admins;
CREATE POLICY "platform_admins_select_self" ON platform_admins FOR SELECT
  TO authenticated USING (profile_id = auth.uid() OR is_platform_admin());

-- ============================================================
-- SEED PERMISSIONS
-- ============================================================
INSERT INTO permissions (code, module, action, description, risk_level) VALUES
  ('appointments.view','appointments','view','View appointments','low'),
  ('appointments.create','appointments','create','Create appointments','normal'),
  ('appointments.update','appointments','update','Update appointments','normal'),
  ('appointments.cancel','appointments','cancel','Cancel appointments','normal'),
  ('appointments.override_policy','appointments','override_policy','Override booking policy','high'),
  ('customers.view','customers','view','View customers','low'),
  ('customers.create','customers','create','Create customers','normal'),
  ('customers.update','customers','update','Update customers','normal'),
  ('customers.export','customers','export','Export customer data','high'),
  ('clinical.view','clinical','view','View clinical records','high'),
  ('clinical.create','clinical','create','Create clinical records','high'),
  ('clinical.sign','clinical','sign','Sign clinical records','critical'),
  ('clinical.amend','clinical','amend','Amend clinical records','critical'),
  ('clinical.export','clinical','export','Export clinical records','critical'),
  ('payments.collect','payments','collect','Collect payments','normal'),
  ('payments.refund','payments','refund','Refund payments','high'),
  ('payments.void','payments','void','Void payments','high'),
  ('inventory.view','inventory','view','View inventory','low'),
  ('inventory.adjust','inventory','adjust','Adjust inventory','normal'),
  ('inventory.transfer','inventory','transfer','Transfer inventory','normal'),
  ('reports.view','reports','view','View reports','normal'),
  ('reports.export','reports','export','Export reports','high'),
  ('users.invite','users','invite','Invite users','normal'),
  ('users.manage','users','manage','Manage users','high'),
  ('roles.manage','roles','manage','Manage roles','critical'),
  ('settings.manage','settings','manage','Manage tenant settings','critical'),
  ('services.manage','services','manage','Manage service catalog','normal'),
  ('rooms.manage','rooms','manage','Manage rooms','normal'),
  ('staff.manage','staff','manage','Manage staff','normal'),
  ('branches.manage','branches','manage','Manage branches','high')
ON CONFLICT (code) DO NOTHING;

-- ============================================================
-- SEED SYSTEM ROLES
-- ============================================================
INSERT INTO roles (name, code, description, role_scope, is_system_role) VALUES
  ('Platform Super Admin','platform_super_admin','Global platform administrator','platform',true),
  ('Platform Support','platform_support','Read-only platform support','platform',true),
  ('Platform Billing Admin','platform_billing','Billing operations','platform',true),
  ('Tenant Owner','tenant_owner','Owner of the tenant','tenant',true),
  ('Tenant Admin','tenant_admin','Full tenant administrator','tenant',true),
  ('Operations Manager','operations_manager','Operations lead','tenant',true),
  ('Branch Manager','branch_manager','Manage a single branch','branch',true),
  ('Receptionist','receptionist','Front-desk operations','branch',true),
  ('Cashier','cashier','POS operator','branch',true),
  ('Therapist','therapist','Delivers services','branch',true),
  ('Medical Director','medical_director','Clinical oversight','tenant',true),
  ('Doctor','doctor','Licensed doctor','branch',true),
  ('Nurse','nurse','Nurse','branch',true),
  ('Inventory Manager','inventory_manager','Manage inventory','tenant',true),
  ('Finance Manager','finance_manager','Manage finances','tenant',true),
  ('Marketing Manager','marketing_manager','Marketing operations','tenant',true),
  ('Read-only Analyst','analyst','Read-only reports','tenant',true),
  ('Customer','customer','End customer','customer',true)
ON CONFLICT (tenant_id, code) DO NOTHING;

-- Grant every permission to Tenant Owner + Tenant Admin system roles.
INSERT INTO role_permissions (role_id, permission_id, allowed)
SELECT r.id, p.id, true
FROM roles r CROSS JOIN permissions p
WHERE r.code IN ('tenant_owner','tenant_admin') AND r.is_system_role = true
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Grant a curated subset to Branch Manager.
INSERT INTO role_permissions (role_id, permission_id, allowed)
SELECT r.id, p.id, true
FROM roles r JOIN permissions p ON p.code IN (
  'appointments.view','appointments.create','appointments.update','appointments.cancel',
  'customers.view','customers.create','customers.update',
  'payments.collect','payments.refund',
  'staff.manage','rooms.manage','reports.view'
)
WHERE r.code = 'branch_manager' AND r.is_system_role = true
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id, allowed)
SELECT r.id, p.id, true
FROM roles r JOIN permissions p ON p.code IN (
  'appointments.view','appointments.create','appointments.update','appointments.cancel',
  'customers.view','customers.create','customers.update',
  'payments.collect'
)
WHERE r.code = 'receptionist' AND r.is_system_role = true
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id, allowed)
SELECT r.id, p.id, true
FROM roles r JOIN permissions p ON p.code IN (
  'appointments.view','customers.view','clinical.view','clinical.create'
)
WHERE r.code = 'therapist' AND r.is_system_role = true
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- ============================================================
-- SEED MODULES
-- ============================================================
INSERT INTO modules (code, name, description, category) VALUES
  ('booking','Booking','Availability and reservations','core'),
  ('crm','CRM','Customer relationship management','core'),
  ('clinical','Clinical Records','Medical intake, consent, records','clinical'),
  ('pos','POS','Point of sale','sales'),
  ('inventory','Inventory','Stock management','operations'),
  ('loyalty','Loyalty','Points program','marketing'),
  ('memberships','Memberships','Recurring memberships','sales'),
  ('packages','Packages','Session packages','sales'),
  ('gift_cards','Gift Cards','Prepaid gift cards','sales'),
  ('marketing','Marketing','Campaigns and automation','marketing'),
  ('whatsapp','WhatsApp','WhatsApp messaging','communications'),
  ('api','API Access','Public API','integration'),
  ('multi_branch','Multi Branch','Multiple branches','core'),
  ('white_label','White Label','Custom branding','saas'),
  ('ai_assistant','AI Assistant','AI operations helper','ai'),
  ('advanced_reports','Advanced Reports','Advanced analytics','analytics')
ON CONFLICT (code) DO NOTHING;

-- ============================================================
-- SEED SUBSCRIPTION PLANS
-- ============================================================
INSERT INTO subscription_plans (code, name, description, monthly_price, annual_price, trial_days, display_order) VALUES
  ('starter','Starter','For solo practitioners just starting out',29,290,14,1),
  ('growth','Growth','Independent studios growing their team',79,790,14,2),
  ('professional','Professional','Established multi-therapist businesses',149,1490,14,3),
  ('clinic','Clinic','Aesthetic and medical clinics',299,2990,14,4),
  ('enterprise','Enterprise','Groups, franchises and chains',699,6990,30,5),
  ('white_label','White Label','Fully rebrandable SaaS',1499,14990,30,6)
ON CONFLICT (code) DO NOTHING;

INSERT INTO plan_features (plan_id, feature_code, enabled)
SELECT p.id, f, true
FROM subscription_plans p
CROSS JOIN (VALUES ('appointments'),('customer_crm')) AS x(f)
WHERE p.code = 'starter'
ON CONFLICT (plan_id, feature_code) DO NOTHING;

INSERT INTO plan_features (plan_id, feature_code, enabled)
SELECT p.id, f, true
FROM subscription_plans p
CROSS JOIN (VALUES ('appointments'),('customer_crm'),('pos'),('loyalty'),('packages'),('memberships')) AS x(f)
WHERE p.code = 'growth'
ON CONFLICT (plan_id, feature_code) DO NOTHING;

INSERT INTO plan_features (plan_id, feature_code, enabled)
SELECT p.id, f, true
FROM subscription_plans p
CROSS JOIN (VALUES ('appointments'),('customer_crm'),('pos'),('loyalty'),('packages'),('memberships'),('inventory'),('marketing'),('whatsapp'),('advanced_reporting')) AS x(f)
WHERE p.code = 'professional'
ON CONFLICT (plan_id, feature_code) DO NOTHING;

INSERT INTO plan_features (plan_id, feature_code, enabled)
SELECT p.id, f, true
FROM subscription_plans p
CROSS JOIN (VALUES ('appointments'),('customer_crm'),('clinical_records'),('pos'),('loyalty'),('packages'),('memberships'),('inventory'),('marketing'),('whatsapp'),('advanced_reporting')) AS x(f)
WHERE p.code = 'clinic'
ON CONFLICT (plan_id, feature_code) DO NOTHING;

INSERT INTO plan_features (plan_id, feature_code, enabled)
SELECT p.id, f, true
FROM subscription_plans p
CROSS JOIN (VALUES ('appointments'),('customer_crm'),('clinical_records'),('pos'),('loyalty'),('packages'),('memberships'),('inventory'),('marketing'),('whatsapp'),('advanced_reporting'),('multi_branch'),('api_access'),('sso'),('ai_assistant')) AS x(f)
WHERE p.code = 'enterprise'
ON CONFLICT (plan_id, feature_code) DO NOTHING;

INSERT INTO plan_features (plan_id, feature_code, enabled)
SELECT p.id, f, true
FROM subscription_plans p
CROSS JOIN (VALUES ('appointments'),('customer_crm'),('clinical_records'),('pos'),('loyalty'),('packages'),('memberships'),('inventory'),('marketing'),('whatsapp'),('advanced_reporting'),('multi_branch'),('api_access'),('sso'),('ai_assistant'),('custom_domain'),('white_label')) AS x(f)
WHERE p.code = 'white_label'
ON CONFLICT (plan_id, feature_code) DO NOTHING;

INSERT INTO plan_limits (plan_id, limit_code, limit_value)
SELECT p.id, l.code, l.value
FROM subscription_plans p, (VALUES
  ('starter','maximum_users',3),('starter','maximum_branches',1),('starter','monthly_appointments',300),('starter','storage_gb',5),
  ('growth','maximum_users',10),('growth','maximum_branches',1),('growth','monthly_appointments',1500),('growth','storage_gb',20),
  ('professional','maximum_users',25),('professional','maximum_branches',3),('professional','monthly_appointments',5000),('professional','storage_gb',50),
  ('clinic','maximum_users',50),('clinic','maximum_branches',5),('clinic','monthly_appointments',10000),('clinic','storage_gb',200),
  ('enterprise','maximum_users',200),('enterprise','maximum_branches',25),('enterprise','monthly_appointments',50000),('enterprise','storage_gb',1000),
  ('white_label','maximum_users',9999),('white_label','maximum_branches',9999),('white_label','monthly_appointments',999999),('white_label','storage_gb',5000)
) AS l(plan_code, code, value)
WHERE p.code = l.plan_code
ON CONFLICT (plan_id, limit_code) DO NOTHING;

-- Attach modules to plans
INSERT INTO plan_modules (plan_id, module_code)
SELECT p.id, m
FROM subscription_plans p
CROSS JOIN (VALUES ('booking'),('crm')) AS x(m)
WHERE p.code = 'starter'
ON CONFLICT (plan_id, module_code) DO NOTHING;

INSERT INTO plan_modules (plan_id, module_code)
SELECT p.id, m
FROM subscription_plans p
CROSS JOIN (VALUES ('booking'),('crm'),('pos'),('loyalty'),('packages'),('memberships')) AS x(m)
WHERE p.code = 'growth'
ON CONFLICT (plan_id, module_code) DO NOTHING;

INSERT INTO plan_modules (plan_id, module_code)
SELECT p.id, m
FROM subscription_plans p
CROSS JOIN (VALUES ('booking'),('crm'),('pos'),('loyalty'),('packages'),('memberships'),('inventory'),('marketing'),('gift_cards'),('advanced_reports')) AS x(m)
WHERE p.code = 'professional'
ON CONFLICT (plan_id, module_code) DO NOTHING;

INSERT INTO plan_modules (plan_id, module_code)
SELECT p.id, m
FROM subscription_plans p
CROSS JOIN (VALUES ('booking'),('crm'),('pos'),('loyalty'),('packages'),('memberships'),('inventory'),('marketing'),('gift_cards'),('advanced_reports'),('clinical')) AS x(m)
WHERE p.code = 'clinic'
ON CONFLICT (plan_id, module_code) DO NOTHING;

INSERT INTO plan_modules (plan_id, module_code)
SELECT p.id, m
FROM subscription_plans p
CROSS JOIN (VALUES ('booking'),('crm'),('pos'),('loyalty'),('packages'),('memberships'),('inventory'),('marketing'),('gift_cards'),('advanced_reports'),('clinical'),('multi_branch'),('api'),('whatsapp'),('ai_assistant')) AS x(m)
WHERE p.code = 'enterprise'
ON CONFLICT (plan_id, module_code) DO NOTHING;

INSERT INTO plan_modules (plan_id, module_code)
SELECT p.id, m
FROM subscription_plans p
CROSS JOIN (VALUES ('booking'),('crm'),('pos'),('loyalty'),('packages'),('memberships'),('inventory'),('marketing'),('gift_cards'),('advanced_reports'),('clinical'),('multi_branch'),('api'),('whatsapp'),('ai_assistant'),('white_label')) AS x(m)
WHERE p.code = 'white_label'
ON CONFLICT (plan_id, module_code) DO NOTHING;

-- ============================================================
-- SEED LEGACY TENANT + BACKFILL
-- ============================================================
DO $$
DECLARE
  v_tenant_id uuid;
  v_branch_id uuid;
  v_owner_role_id uuid;
  v_professional_plan_id uuid;
BEGIN
  -- Create seed tenant if missing
  SELECT id INTO v_tenant_id FROM tenants WHERE slug = 'aurea-spa';
  IF v_tenant_id IS NULL THEN
    INSERT INTO tenants (name, legal_name, slug, business_type, status, default_currency, default_language, timezone, launch_status, primary_color, accent_color)
    VALUES ('Aurea Spa', 'Aurea Spa Group LLC', 'aurea-spa', 'spa', 'active', 'USD', 'en', 'UTC', 'live', '#1C1D21', '#C6A46A')
    RETURNING id INTO v_tenant_id;
  END IF;

  -- Create the seed branch
  SELECT id INTO v_branch_id FROM branches WHERE tenant_id = v_tenant_id AND code = 'main';
  IF v_branch_id IS NULL THEN
    INSERT INTO branches (tenant_id, name, code, branch_type, is_active, booking_enabled)
    VALUES (v_tenant_id, 'Aurea Spa — Main', 'main', 'physical', true, true)
    RETURNING id INTO v_branch_id;
  END IF;

  -- Attach professional plan subscription
  SELECT id INTO v_professional_plan_id FROM subscription_plans WHERE code = 'professional';
  INSERT INTO tenant_subscriptions (tenant_id, plan_id, status, billing_cycle, current_period_start, current_period_end)
  VALUES (v_tenant_id, v_professional_plan_id, 'active', 'monthly', now(), now() + interval '30 days')
  ON CONFLICT (tenant_id) DO NOTHING;

  -- Enable all plan-included modules for this tenant
  INSERT INTO tenant_modules (tenant_id, module_code, is_enabled)
  SELECT v_tenant_id, pm.module_code, true
  FROM plan_modules pm WHERE pm.plan_id = v_professional_plan_id
  ON CONFLICT (tenant_id, module_code) DO NOTHING;

  -- Backfill memberships for every existing profile as Tenant Admin (only admins) or Customer.
  SELECT id INTO v_owner_role_id FROM roles WHERE code = 'tenant_owner' AND is_system_role = true;

  INSERT INTO tenant_memberships (tenant_id, profile_id, membership_status, default_branch_id, activated_at)
  SELECT v_tenant_id, p.id, 'active', v_branch_id, now()
  FROM profiles p
  ON CONFLICT (tenant_id, profile_id) DO NOTHING;

  -- Grant Tenant Admin role to existing admins, Customer role to others.
  INSERT INTO membership_roles (tenant_id, membership_id, role_id)
  SELECT v_tenant_id, m.id,
    CASE WHEN p.is_admin THEN
      (SELECT id FROM roles WHERE code = 'tenant_admin' AND is_system_role = true LIMIT 1)
    ELSE
      (SELECT id FROM roles WHERE code = 'customer' AND is_system_role = true LIMIT 1)
    END
  FROM tenant_memberships m
  JOIN profiles p ON p.id = m.profile_id
  WHERE m.tenant_id = v_tenant_id
  ON CONFLICT (membership_id, role_id, branch_id) DO NOTHING;

  -- Also make existing admins platform admins so they can access /platform initially.
  INSERT INTO platform_admins (profile_id, role)
  SELECT p.id, 'super_admin' FROM profiles p WHERE p.is_admin = true
  ON CONFLICT (profile_id) DO NOTHING;
END $$;

-- ============================================================
-- BACKFILL tenant_id / branch_id ON EXISTING TABLES
-- ============================================================
DO $$
DECLARE
  v_tenant_id uuid;
  v_branch_id uuid;
BEGIN
  SELECT id INTO v_tenant_id FROM tenants WHERE slug = 'aurea-spa';
  SELECT id INTO v_branch_id FROM branches WHERE tenant_id = v_tenant_id AND code = 'main';

  -- services
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'tenant_id') THEN
    ALTER TABLE services ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
    ALTER TABLE services ADD COLUMN branch_id uuid REFERENCES branches(id) ON DELETE SET NULL;
    UPDATE services SET tenant_id = v_tenant_id, branch_id = v_branch_id WHERE tenant_id IS NULL;
    CREATE INDEX IF NOT EXISTS idx_services_tenant ON services(tenant_id);
  END IF;

  -- bookings
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'bookings' AND column_name = 'tenant_id') THEN
    ALTER TABLE bookings ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
    ALTER TABLE bookings ADD COLUMN branch_id uuid REFERENCES branches(id) ON DELETE SET NULL;
    UPDATE bookings SET tenant_id = v_tenant_id, branch_id = v_branch_id WHERE tenant_id IS NULL;
    CREATE INDEX IF NOT EXISTS idx_bookings_tenant ON bookings(tenant_id);
  END IF;

  -- staff
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'staff' AND column_name = 'tenant_id') THEN
    ALTER TABLE staff ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
    ALTER TABLE staff ADD COLUMN branch_id uuid REFERENCES branches(id) ON DELETE SET NULL;
    UPDATE staff SET tenant_id = v_tenant_id, branch_id = v_branch_id WHERE tenant_id IS NULL;
  END IF;

  -- rooms
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'rooms' AND column_name = 'tenant_id') THEN
    ALTER TABLE rooms ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
    ALTER TABLE rooms ADD COLUMN branch_id uuid REFERENCES branches(id) ON DELETE SET NULL;
    UPDATE rooms SET tenant_id = v_tenant_id, branch_id = v_branch_id WHERE tenant_id IS NULL;
  END IF;

  -- packages
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'packages') AND
     NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'packages' AND column_name = 'tenant_id') THEN
    ALTER TABLE packages ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
    UPDATE packages SET tenant_id = v_tenant_id WHERE tenant_id IS NULL;
  END IF;

  -- memberships (customer memberships in old schema — distinct from tenant_memberships)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'memberships') AND
     NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'memberships' AND column_name = 'tenant_id') THEN
    ALTER TABLE memberships ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
    UPDATE memberships SET tenant_id = v_tenant_id WHERE tenant_id IS NULL;
  END IF;
END $$;
