/*
# Batch A: fulfillment closure

1. Bookings gain a `no_show` terminal status alongside completed / cancelled.
2. The waitlist auto-notify trigger fires on both cancelled and no_show
   transitions, so a missed appointment also releases the seat.
3. A `finalize_stale_bookings(tenant_id, cutoff_time)` helper flips still-
   confirmed bookings whose end time is in the past into `completed`. Safe to
   call repeatedly; it only touches confirmed rows.
*/

ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_status_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_status_check
  CHECK (status = ANY (ARRAY['confirmed'::text, 'cancelled'::text, 'completed'::text, 'no_show'::text]));

DROP TRIGGER IF EXISTS trg_notify_waitlist_on_booking_cancel ON public.bookings;
CREATE TRIGGER trg_notify_waitlist_on_booking_cancel
AFTER UPDATE OF status ON public.bookings
FOR EACH ROW
WHEN (NEW.status IN ('cancelled','no_show') AND OLD.status NOT IN ('cancelled','no_show'))
EXECUTE FUNCTION public.notify_waitlist_on_booking_cancel();

CREATE OR REPLACE FUNCTION public.finalize_stale_bookings(
  p_tenant_id uuid,
  p_cutoff timestamptz DEFAULT now()
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  affected integer;
BEGIN
  WITH candidates AS (
    SELECT b.id
    FROM public.bookings b
    JOIN public.services s ON s.id = b.service_id
    WHERE b.tenant_id = p_tenant_id
      AND b.status = 'confirmed'
      AND (
        b.booking_date < (p_cutoff AT TIME ZONE 'UTC')::date
        OR (
          b.booking_date = (p_cutoff AT TIME ZONE 'UTC')::date
          AND (
            (b.booking_date::timestamp + b.time_slot::interval + (COALESCE(s.duration_minutes, 60) || ' minutes')::interval)
              AT TIME ZONE 'UTC'
          ) < p_cutoff
        )
      )
  )
  UPDATE public.bookings
  SET status = 'completed', updated_at = now()
  WHERE id IN (SELECT id FROM candidates);

  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_stale_bookings(uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_stale_bookings(uuid, timestamptz) TO authenticated;
