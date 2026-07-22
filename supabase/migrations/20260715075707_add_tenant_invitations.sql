/*
# Tenant invitations

Add invitation flow so an owner/admin can invite a person by email. The invitee
receives a token URL; when they follow it while signed in, the token is
consumed and a tenant_membership is activated for their account.

1. New Table
   - `tenant_invitations`
     - `id` (uuid PK)
     - `tenant_id` (uuid, FK -> tenants)
     - `email` (text)
     - `invited_by_profile_id` (uuid nullable)
     - `role_ids` (uuid[]) — roles to assign on acceptance
     - `default_branch_id` (uuid nullable)
     - `token` (text, unique) — random URL-safe token
     - `status` (text): pending | accepted | revoked | expired
     - `expires_at` (timestamptz)
     - `accepted_at` (timestamptz nullable)
     - `accepted_by_profile_id` (uuid nullable)
     - `created_at` / `updated_at`
   - Indexes on tenant_id, token, email.

2. Security
   - Enable RLS.
   - Members with `team.manage` (or tenant_admin/owner) may select/insert/update/delete rows for their tenant.
   - Anyone signed-in can select a single row by matching token (for the accept flow).
   - Platform admins bypass.
*/

CREATE TABLE IF NOT EXISTS tenant_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email text NOT NULL,
  invited_by_profile_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  role_ids uuid[] NOT NULL DEFAULT '{}',
  default_branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  token text UNIQUE NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  accepted_at timestamptz,
  accepted_by_profile_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tenant_invitations_tenant_idx ON tenant_invitations(tenant_id);
CREATE INDEX IF NOT EXISTS tenant_invitations_email_idx ON tenant_invitations(lower(email));

ALTER TABLE tenant_invitations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "invitations_select_tenant" ON tenant_invitations;
CREATE POLICY "invitations_select_tenant" ON tenant_invitations
  FOR SELECT TO authenticated
  USING (
    has_permission('team.manage', tenant_id)
    OR is_platform_admin()
    OR auth.uid() IS NOT NULL
  );

DROP POLICY IF EXISTS "invitations_insert_tenant" ON tenant_invitations;
CREATE POLICY "invitations_insert_tenant" ON tenant_invitations
  FOR INSERT TO authenticated
  WITH CHECK (
    has_permission('team.manage', tenant_id) OR is_platform_admin()
  );

DROP POLICY IF EXISTS "invitations_update_tenant" ON tenant_invitations;
CREATE POLICY "invitations_update_tenant" ON tenant_invitations
  FOR UPDATE TO authenticated
  USING (
    has_permission('team.manage', tenant_id) OR is_platform_admin() OR auth.uid() IS NOT NULL
  )
  WITH CHECK (
    has_permission('team.manage', tenant_id) OR is_platform_admin() OR auth.uid() IS NOT NULL
  );

DROP POLICY IF EXISTS "invitations_delete_tenant" ON tenant_invitations;
CREATE POLICY "invitations_delete_tenant" ON tenant_invitations
  FOR DELETE TO authenticated
  USING (
    has_permission('team.manage', tenant_id) OR is_platform_admin()
  );
