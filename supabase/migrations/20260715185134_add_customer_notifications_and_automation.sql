/*
# Customer notifications, review-request trigger, reminder cron

1. `customer_notifications` table — inbox for customers (review requests,
   appointment reminders, general messages).
2. Trigger on `bookings` when status becomes `completed` -> insert a
   `review_request` notification (idempotent).
3. Function `enqueue_appointment_reminders()` inserts reminder rows for
   confirmed bookings ~24h away; scheduled via pg_cron every 15 minutes.
*/

CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE TABLE IF NOT EXISTS public.customer_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('review_request','reminder','promo','general')),
  title text NOT NULL,
  body text,
  action_href text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS customer_notifications_profile_idx
  ON public.customer_notifications (profile_id, read_at, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS customer_notifications_booking_kind_unique
  ON public.customer_notifications (booking_id, kind)
  WHERE booking_id IS NOT NULL;

ALTER TABLE public.customer_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "customer_notifications_owner_select" ON public.customer_notifications;
CREATE POLICY "customer_notifications_owner_select" ON public.customer_notifications
  FOR SELECT TO authenticated
  USING (profile_id = auth.uid());

DROP POLICY IF EXISTS "customer_notifications_owner_update" ON public.customer_notifications;
CREATE POLICY "customer_notifications_owner_update" ON public.customer_notifications
  FOR UPDATE TO authenticated
  USING (profile_id = auth.uid())
  WITH CHECK (profile_id = auth.uid());

DROP POLICY IF EXISTS "customer_notifications_tenant_select" ON public.customer_notifications;
CREATE POLICY "customer_notifications_tenant_select" ON public.customer_notifications
  FOR SELECT TO authenticated
  USING (has_tenant_membership(tenant_id) OR is_platform_admin());

-- Trigger: booking completed -> review request notification
CREATE OR REPLACE FUNCTION public.enqueue_review_request()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  svc_name text;
BEGIN
  IF NEW.status = 'completed'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'completed')
     AND NEW.user_id IS NOT NULL
     AND NEW.tenant_id IS NOT NULL THEN
    SELECT name INTO svc_name FROM public.services WHERE id = NEW.service_id;
    INSERT INTO public.customer_notifications (tenant_id, profile_id, booking_id, kind, title, body, action_href)
    VALUES (
      NEW.tenant_id,
      NEW.user_id,
      NEW.id,
      'review_request',
      'How was your visit?',
      COALESCE('Share your experience with ' || svc_name, 'Share your experience'),
      '/portal/' || (SELECT slug FROM public.tenants WHERE id = NEW.tenant_id)
    )
    ON CONFLICT (booking_id, kind) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_enqueue_review_request ON public.bookings;
CREATE TRIGGER trg_enqueue_review_request
  AFTER INSERT OR UPDATE OF status ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_review_request();

-- Cron: enqueue appointment reminders (~24h out)
CREATE OR REPLACE FUNCTION public.enqueue_appointment_reminders()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  inserted_count integer;
BEGIN
  WITH candidates AS (
    SELECT b.*, s.name AS service_name, t.slug AS tenant_slug
    FROM public.bookings b
    JOIN public.tenants t ON t.id = b.tenant_id
    LEFT JOIN public.services s ON s.id = b.service_id
    WHERE b.user_id IS NOT NULL
      AND b.tenant_id IS NOT NULL
      AND b.status IN ('confirmed','pending')
      AND (b.booking_date + b.time_slot::time) BETWEEN (now() + interval '23 hours') AND (now() + interval '25 hours')
  ), inserted AS (
    INSERT INTO public.customer_notifications (tenant_id, profile_id, booking_id, kind, title, body, action_href)
    SELECT
      tenant_id, user_id, id, 'reminder',
      'Reminder: your appointment tomorrow',
      COALESCE('Your ' || service_name || ' visit is scheduled for tomorrow at ' || time_slot,
               'Your visit is scheduled for tomorrow at ' || time_slot),
      '/portal/' || tenant_slug
    FROM candidates
    ON CONFLICT (booking_id, kind) DO NOTHING
    RETURNING 1
  )
  SELECT count(*) INTO inserted_count FROM inserted;
  RETURN inserted_count;
END $$;

-- Schedule every 15 minutes
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname='pg_cron') THEN
    PERFORM cron.unschedule('enqueue_appointment_reminders')
      WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname='enqueue_appointment_reminders');
    PERFORM cron.schedule(
      'enqueue_appointment_reminders',
      '*/15 * * * *',
      'SELECT public.enqueue_appointment_reminders();'
    );
  END IF;
END $$;