/*
# Fix booking notification trigger

1. Changes
   - Adjust fanout_booking_notification() to use the actual bookings columns:
     - `status` (not `booking_status`)
     - Drop reference to non-existent `customer_name`; look up the guest's name via profiles.full_name when user_id is set.

2. Notes
   - Idempotent replacement of the trigger function.
*/

CREATE OR REPLACE FUNCTION public.fanout_booking_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_service_name text;
  v_customer text;
  v_title text;
  v_body text;
  v_kind text;
  v_severity text;
BEGIN
  SELECT COALESCE(s.name, 'a service') INTO v_service_name
  FROM services s WHERE s.id = NEW.service_id;

  SELECT COALESCE(NULLIF(p.full_name, ''), 'A guest') INTO v_customer
  FROM profiles p WHERE p.id = NEW.user_id;
  IF v_customer IS NULL THEN v_customer := 'A guest'; END IF;

  IF (TG_OP = 'INSERT') THEN
    v_kind := 'booking.created';
    v_title := 'New booking';
    v_body := v_customer || ' booked ' || v_service_name;
    v_severity := 'success';
  ELSIF (TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status) THEN
    v_kind := 'booking.status_changed';
    v_title := 'Booking ' || NEW.status;
    v_body := v_customer || ' · ' || v_service_name;
    v_severity := CASE NEW.status
      WHEN 'cancelled' THEN 'warning'
      WHEN 'completed' THEN 'success'
      ELSE 'info'
    END;
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (tenant_id, branch_id, profile_id, kind, title, body, entity_type, entity_id, href, severity)
  SELECT NEW.tenant_id,
         NEW.branch_id,
         tm.profile_id,
         v_kind,
         v_title,
         v_body,
         'booking',
         NEW.id,
         '/t/' || t.slug || '/bookings',
         v_severity
  FROM tenant_memberships tm
  JOIN tenants t ON t.id = tm.tenant_id
  WHERE tm.tenant_id = NEW.tenant_id
    AND tm.membership_status = 'active';

  RETURN NEW;
END;
$$;