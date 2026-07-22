/*
# Notification email delivery infrastructure

Wires the customer_notifications queue to an outbound email pipeline.

1. Extensions
- Enable `pg_net` so pg_cron can trigger the delivery edge function.

2. Schema changes on `customer_notifications`
- `email_sent_at` (timestamptz) — set when a delivery attempt succeeds.
- `email_error` (text) — last error message when a delivery attempt fails.
- `email_attempts` (int, default 0) — number of delivery attempts made.
- `email_last_attempt_at` (timestamptz) — most recent attempt.
- Partial index on unsent rows so the drain query is O(log n) even at scale.

3. Cron
- Job `drain-notification-email-queue` runs every 5 minutes and posts to the
  `send-notifications` edge function so it can drain pending rows and dispatch
  them via Resend.

4. Notes
- The edge function no-ops safely when `RESEND_API_KEY` is not configured (rows
  are left untouched until a key is dropped).
- The edge function is deployed with `verify_jwt: false` so the cron job can
  reach it without exchanging a service-role token. The function itself is
  idempotent and only sends to the notification's owning profile — nothing to
  leak from a stray invocation.
*/

CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customer_notifications' AND column_name='email_sent_at') THEN
    ALTER TABLE public.customer_notifications ADD COLUMN email_sent_at timestamptz;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customer_notifications' AND column_name='email_error') THEN
    ALTER TABLE public.customer_notifications ADD COLUMN email_error text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customer_notifications' AND column_name='email_attempts') THEN
    ALTER TABLE public.customer_notifications ADD COLUMN email_attempts integer NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customer_notifications' AND column_name='email_last_attempt_at') THEN
    ALTER TABLE public.customer_notifications ADD COLUMN email_last_attempt_at timestamptz;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_customer_notifications_email_queue
  ON public.customer_notifications (created_at DESC)
  WHERE email_sent_at IS NULL AND email_attempts < 3;

DO $$
BEGIN
  PERFORM cron.unschedule('drain-notification-email-queue');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'drain-notification-email-queue',
  '*/5 * * * *',
  $cron$
    SELECT net.http_post(
      url := 'https://ypzwzpfqalrbnqbeszkk.supabase.co/functions/v1/send-notifications',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{}'::jsonb,
      timeout_milliseconds := 30000
    );
  $cron$
);
