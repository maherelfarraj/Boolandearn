/*
  # Schedule the notification email worker

  Runs the `send-notifications` edge function every minute via pg_cron + pg_net.
  Configuration lives in `app_config`; missing/empty rows make the wrapper a no-op
  so the migration is safe on any project.
*/

CREATE TABLE IF NOT EXISTS public.app_config (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admins_select_app_config" ON public.app_config;
CREATE POLICY "admins_select_app_config" ON public.app_config
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_admin = true));

DROP POLICY IF EXISTS "admins_insert_app_config" ON public.app_config;
CREATE POLICY "admins_insert_app_config" ON public.app_config
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_admin = true));

DROP POLICY IF EXISTS "admins_update_app_config" ON public.app_config;
CREATE POLICY "admins_update_app_config" ON public.app_config
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_admin = true));

DROP POLICY IF EXISTS "admins_delete_app_config" ON public.app_config;
CREATE POLICY "admins_delete_app_config" ON public.app_config
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_admin = true));

CREATE OR REPLACE FUNCTION public.trigger_notification_worker()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  base_url text;
  service_key text;
  req_id bigint;
BEGIN
  SELECT value INTO base_url FROM public.app_config WHERE key = 'supabase_url';
  SELECT value INTO service_key FROM public.app_config WHERE key = 'service_role_key';

  IF base_url IS NULL OR service_key IS NULL OR base_url = '' OR service_key = '' THEN
    RETURN;
  END IF;

  SELECT net.http_post(
    url := base_url || '/functions/v1/send-notifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || service_key
    ),
    body := jsonb_build_object('source', 'pg_cron', 'ts', extract(epoch from now()))
  ) INTO req_id;
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'send_customer_notifications') THEN
    PERFORM cron.unschedule('send_customer_notifications');
  END IF;
  PERFORM cron.schedule(
    'send_customer_notifications',
    '* * * * *',
    'SELECT public.trigger_notification_worker();'
  );
END $$;
