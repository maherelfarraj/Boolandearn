/*
  # Platform settings + default tenant subdomains

  1. New table: `platform_settings` (single-row key/value store for platform
     configuration such as the apex domain and default tenant subdomain suffix).
  2. Seeds the apex to `bookandearn.com` and the tenant subdomain suffix to
     `bookandearn.com` (so `<slug>.bookandearn.com` routes to `/t/<slug>`).

  Safe to run repeatedly.
*/

CREATE TABLE IF NOT EXISTS public.platform_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_group text NOT NULL,
  setting_key text NOT NULL,
  setting_value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid,
  updated_at timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now(),
  UNIQUE (setting_group, setting_key)
);

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='platform_settings' AND policyname='select_platform_settings_public') THEN
    CREATE POLICY "select_platform_settings_public" ON public.platform_settings
      FOR SELECT TO anon, authenticated USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='platform_settings' AND policyname='insert_platform_settings_super_admin') THEN
    CREATE POLICY "insert_platform_settings_super_admin" ON public.platform_settings
      FOR INSERT TO authenticated
      WITH CHECK (EXISTS (SELECT 1 FROM public.platform_admins pa WHERE pa.profile_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='platform_settings' AND policyname='update_platform_settings_super_admin') THEN
    CREATE POLICY "update_platform_settings_super_admin" ON public.platform_settings
      FOR UPDATE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.platform_admins pa WHERE pa.profile_id = auth.uid()))
      WITH CHECK (EXISTS (SELECT 1 FROM public.platform_admins pa WHERE pa.profile_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='platform_settings' AND policyname='delete_platform_settings_super_admin') THEN
    CREATE POLICY "delete_platform_settings_super_admin" ON public.platform_settings
      FOR DELETE TO authenticated
      USING (EXISTS (SELECT 1 FROM public.platform_admins pa WHERE pa.profile_id = auth.uid()));
  END IF;
END $$;

INSERT INTO public.platform_settings (setting_group, setting_key, setting_value)
VALUES
  ('domain', 'apex', jsonb_build_object('host', 'bookandearn.com', 'www_alias', true, 'protocol', 'https')),
  ('domain', 'tenant_subdomain', jsonb_build_object('suffix', 'bookandearn.com', 'reserved', jsonb_build_array('www','app','admin','api','static','cdn','platform','superadmin','auth','status','docs','marketing')))
ON CONFLICT (setting_group, setting_key) DO UPDATE
  SET setting_value = EXCLUDED.setting_value, updated_at = now();
