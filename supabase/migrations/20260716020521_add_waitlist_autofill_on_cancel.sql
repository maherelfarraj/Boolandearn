/*
# Waitlist auto-fill on booking cancellation

When an existing booking transitions to `status = 'cancelled'`, automatically
notify the top-priority waitlist entry for the same tenant + service on that
date (or a flexible-date waitlist entry) so the newly-freed slot can be
claimed before another customer sees the reopened availability.

1. Enum widening
- `customer_notifications.kind` gains `'waitlist_available'` so the trigger can
  write a first-class notification kind.

2. New function
- `public.notify_waitlist_on_booking_cancel()` — SECURITY DEFINER PL/pgSQL
  function that finds the top matching waitlist row (priority DESC, created_at
  ASC), inserts a `customer_notifications` row for its owning profile, and
  flips the waitlist row to `status = 'notified'` with `notified_at = now()`.

3. New trigger
- `trg_notify_waitlist_on_booking_cancel` — AFTER UPDATE OF status ON bookings,
  fires only on the confirmed → cancelled transition.

4. Behavior notes
- Only one waitlist entry is notified per cancellation. If that customer
  doesn't rebook, staff can flip additional waitlist rows manually or repeat
  the cancellation flow.
- If no eligible waitlist row exists, the trigger is a no-op.
- Waitlist entries with `booking_date IS NULL` (flexible date) are eligible
  regardless of the cancelled booking's date.
*/

ALTER TABLE public.customer_notifications DROP CONSTRAINT IF EXISTS customer_notifications_kind_check;
ALTER TABLE public.customer_notifications ADD CONSTRAINT customer_notifications_kind_check
  CHECK (kind = ANY (ARRAY['review_request','reminder','promo','general','waitlist_available']));

CREATE OR REPLACE FUNCTION public.notify_waitlist_on_booking_cancel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  wl RECORD;
  svc_name text;
  body_text text;
BEGIN
  IF NEW.status IS DISTINCT FROM 'cancelled' OR COALESCE(OLD.status, '') = 'cancelled' THEN
    RETURN NEW;
  END IF;

  SELECT w.* INTO wl
  FROM public.waitlist w
  WHERE w.tenant_id = NEW.tenant_id
    AND w.service_id = NEW.service_id
    AND w.status = 'waiting'
    AND w.notified_at IS NULL
    AND (w.booking_date IS NULL OR w.booking_date = NEW.booking_date)
  ORDER BY COALESCE(w.priority, 0) DESC, w.created_at ASC
  LIMIT 1;

  IF wl.id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT s.name INTO svc_name FROM public.services s WHERE s.id = NEW.service_id;

  body_text := 'A booking on ' || to_char(NEW.booking_date, 'FMMon FMDD') ||
               COALESCE(' at ' || NEW.time_slot, '') ||
               ' just opened up. Grab it before someone else does.';

  INSERT INTO public.customer_notifications (tenant_id, profile_id, kind, title, body, action_href)
  VALUES (
    NEW.tenant_id,
    wl.user_id,
    'waitlist_available',
    'A spot just opened for ' || COALESCE(svc_name, 'your waitlisted service'),
    body_text,
    '/booking'
  );

  UPDATE public.waitlist
  SET notified_at = now(),
      status = 'notified',
      updated_at = now()
  WHERE id = wl.id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_waitlist_on_booking_cancel ON public.bookings;
CREATE TRIGGER trg_notify_waitlist_on_booking_cancel
AFTER UPDATE OF status ON public.bookings
FOR EACH ROW
WHEN (NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled')
EXECUTE FUNCTION public.notify_waitlist_on_booking_cancel();
