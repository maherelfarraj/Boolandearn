/*
# CRM Segments + Automations

1. New Tables
   - `customer_segments` — saved audience definitions per tenant.
     - `id`, `tenant_id`, `name`, `description`
     - `criteria` jsonb — rule object: { min_visits?, days_since_last_visit_gt?, total_spend_gt?, loyalty_points_gt?, birthday_month? (1-12) }
     - `is_active`, timestamps, created_by
   - `automations` — rules that fire when triggers hit; MVP just logs a notification event when manually run.
     - `id`, `tenant_id`, `name`, `description`
     - `trigger` text: 'manual'|'birthday'|'win_back'|'no_show'|'review_request'|'membership_expiring'
     - `segment_id` (nullable), `channel` text ('email'|'sms'|'push'|'in_app')
     - `template_subject`, `template_body`
     - `is_active`, `last_run_at`, timestamps
   - `automation_runs` — log of each execution for auditability.
     - `id`, `tenant_id`, `automation_id`, `run_at`, `audience_count`, `notes`, `run_by`

2. RLS: tenant members read/write for their tenant. Platform admins full access.
*/

CREATE TABLE IF NOT EXISTS public.customer_segments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  criteria jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_segments_tenant ON public.customer_segments (tenant_id, is_active);

CREATE TABLE IF NOT EXISTS public.automations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  trigger text NOT NULL DEFAULT 'manual' CHECK (trigger IN ('manual','birthday','win_back','no_show','review_request','membership_expiring')),
  segment_id uuid REFERENCES public.customer_segments(id) ON DELETE SET NULL,
  channel text NOT NULL DEFAULT 'email' CHECK (channel IN ('email','sms','push','in_app')),
  template_subject text,
  template_body text,
  is_active boolean NOT NULL DEFAULT true,
  last_run_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_automations_tenant ON public.automations (tenant_id, is_active);

CREATE TABLE IF NOT EXISTS public.automation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  automation_id uuid NOT NULL REFERENCES public.automations(id) ON DELETE CASCADE,
  audience_count integer NOT NULL DEFAULT 0,
  notes text,
  run_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  run_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_automation_runs_tenant ON public.automation_runs (tenant_id, run_at DESC);
CREATE INDEX IF NOT EXISTS idx_automation_runs_automation ON public.automation_runs (automation_id, run_at DESC);

ALTER TABLE public.customer_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "segments_select" ON public.customer_segments;
CREATE POLICY "segments_select" ON public.customer_segments FOR SELECT TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
DROP POLICY IF EXISTS "segments_insert" ON public.customer_segments;
CREATE POLICY "segments_insert" ON public.customer_segments FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
DROP POLICY IF EXISTS "segments_update" ON public.customer_segments;
CREATE POLICY "segments_update" ON public.customer_segments FOR UPDATE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
DROP POLICY IF EXISTS "segments_delete" ON public.customer_segments;
CREATE POLICY "segments_delete" ON public.customer_segments FOR DELETE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "automations_select" ON public.automations;
CREATE POLICY "automations_select" ON public.automations FOR SELECT TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
DROP POLICY IF EXISTS "automations_insert" ON public.automations;
CREATE POLICY "automations_insert" ON public.automations FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
DROP POLICY IF EXISTS "automations_update" ON public.automations;
CREATE POLICY "automations_update" ON public.automations FOR UPDATE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
DROP POLICY IF EXISTS "automations_delete" ON public.automations;
CREATE POLICY "automations_delete" ON public.automations FOR DELETE TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "automation_runs_select" ON public.automation_runs;
CREATE POLICY "automation_runs_select" ON public.automation_runs FOR SELECT TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());
DROP POLICY IF EXISTS "automation_runs_insert" ON public.automation_runs;
CREATE POLICY "automation_runs_insert" ON public.automation_runs FOR INSERT TO authenticated
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());