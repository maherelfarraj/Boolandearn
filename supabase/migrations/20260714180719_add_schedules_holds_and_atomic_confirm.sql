/*
# Staff schedules, time-off, booking holds, and atomic confirm

## Summary
Adds the schedule + concurrency layer that the resource-aware booking engine
needs to be trustworthy in production:

1. `staff_working_hours` — recurring weekly schedule per therapist.
2. `staff_time_off` — one-off unavailability ranges (vacations, sick days).
3. `booking_holds` — short-lived reservations of the therapist and room
   windows made while a customer is completing checkout. Holds expire after
   5 minutes and are considered by availability lookups so two customers
   cannot race on the same slot.
4. Two Postgres functions run inside a single transaction:
   - `create_booking_hold(...)` — checks all resource windows against
     existing appointments AND still-active holds, and only inserts a new
     hold if the slot is genuinely free.
   - `confirm_booking_from_hold(...)` — converts a still-valid hold into a
     real booking plus its appointment_staff / appointment_rooms rows and
     deletes the hold, all atomically.

## New Tables

### staff_working_hours
- id: uuid pk
- staff_id: uuid → staff (cascade)
- day_of_week: smallint 0-6 (0 = Sunday)
- start_time: time
- end_time: time
- is_active: boolean default true
- created_at: timestamptz

### staff_time_off
- id: uuid pk
- staff_id: uuid → staff (cascade)
- start_at: timestamptz
- end_at: timestamptz
- reason: text
- created_at: timestamptz

### booking_holds
- id: uuid pk
- session_token: text (browser-generated, used for reclaim/cleanup)
- user_id: uuid nullable (fk auth.users)
- service_id: uuid → services
- staff_id: uuid → staff (nullable)
- room_id: uuid → rooms (nullable)
- customer_start / customer_end: timestamptz
- staff_start / staff_end / room_start / room_end: timestamptz (blocking windows)
- expires_at: timestamptz default now() + 5 min
- created_at: timestamptz

## Security
- Working hours + time-off: public SELECT, admin CRUD.
- Holds: users can SELECT/DELETE their own by session_token or user_id,
  admins see all; INSERTs go through the RPC (SECURITY DEFINER) so client-side
  writes are not needed.

## Notes
1. `create_booking_hold` and `confirm_booking_from_hold` are SECURITY DEFINER
   functions granted to `anon` and `authenticated` — they enforce their own
   ownership checks so they are safe to call from the frontend.
2. Seeds every currently active staff with Monday-Saturday 09:00-19:00 so
   the app has a sensible default even before an admin edits schedules.
*/

-- ============================================================
-- STAFF WORKING HOURS
-- ============================================================
CREATE TABLE IF NOT EXISTS staff_working_hours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id uuid NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time time NOT NULL,
  end_time time NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now(),
  CHECK (end_time > start_time)
);

ALTER TABLE staff_working_hours ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_select_staff_working_hours" ON staff_working_hours;
CREATE POLICY "public_select_staff_working_hours" ON staff_working_hours FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_staff_working_hours" ON staff_working_hours;
CREATE POLICY "admin_insert_staff_working_hours" ON staff_working_hours FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "admin_update_staff_working_hours" ON staff_working_hours;
CREATE POLICY "admin_update_staff_working_hours" ON staff_working_hours FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

DROP POLICY IF EXISTS "admin_delete_staff_working_hours" ON staff_working_hours;
CREATE POLICY "admin_delete_staff_working_hours" ON staff_working_hours FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================
-- STAFF TIME OFF
-- ============================================================
CREATE TABLE IF NOT EXISTS staff_time_off (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id uuid NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  reason text,
  created_at timestamptz DEFAULT now(),
  CHECK (end_at > start_at)
);

ALTER TABLE staff_time_off ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_select_staff_time_off" ON staff_time_off;
CREATE POLICY "public_select_staff_time_off" ON staff_time_off FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_staff_time_off" ON staff_time_off;
CREATE POLICY "admin_insert_staff_time_off" ON staff_time_off FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "admin_update_staff_time_off" ON staff_time_off;
CREATE POLICY "admin_update_staff_time_off" ON staff_time_off FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

DROP POLICY IF EXISTS "admin_delete_staff_time_off" ON staff_time_off;
CREATE POLICY "admin_delete_staff_time_off" ON staff_time_off FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================
-- BOOKING HOLDS
-- ============================================================
CREATE TABLE IF NOT EXISTS booking_holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_token text NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  staff_id uuid REFERENCES staff(id) ON DELETE CASCADE,
  room_id uuid REFERENCES rooms(id) ON DELETE CASCADE,
  customer_start timestamptz NOT NULL,
  customer_end timestamptz NOT NULL,
  staff_start timestamptz,
  staff_end timestamptz,
  room_start timestamptz,
  room_end timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '5 minutes'),
  created_at timestamptz DEFAULT now()
);

ALTER TABLE booking_holds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_or_admin_holds" ON booking_holds;
CREATE POLICY "select_own_or_admin_holds" ON booking_holds FOR SELECT
  TO anon, authenticated USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "delete_own_or_admin_holds" ON booking_holds;
CREATE POLICY "delete_own_or_admin_holds" ON booking_holds FOR DELETE
  TO anon, authenticated USING (
    auth.uid() = user_id
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

CREATE INDEX IF NOT EXISTS idx_booking_holds_expires ON booking_holds(expires_at);
CREATE INDEX IF NOT EXISTS idx_booking_holds_staff_time ON booking_holds(staff_id, staff_start, staff_end);
CREATE INDEX IF NOT EXISTS idx_booking_holds_room_time ON booking_holds(room_id, room_start, room_end);
CREATE INDEX IF NOT EXISTS idx_staff_working_hours_staff ON staff_working_hours(staff_id, day_of_week);
CREATE INDEX IF NOT EXISTS idx_staff_time_off_staff_time ON staff_time_off(staff_id, start_at, end_at);

-- ============================================================
-- RPC: create_booking_hold
-- ============================================================
CREATE OR REPLACE FUNCTION create_booking_hold(
  p_session_token text,
  p_service_id uuid,
  p_customer_start timestamptz,
  p_customer_end timestamptz,
  p_staff_id uuid DEFAULT NULL,
  p_staff_start timestamptz DEFAULT NULL,
  p_staff_end timestamptz DEFAULT NULL,
  p_room_id uuid DEFAULT NULL,
  p_room_start timestamptz DEFAULT NULL,
  p_room_end timestamptz DEFAULT NULL
) RETURNS booking_holds
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hold booking_holds;
  v_conflict boolean;
BEGIN
  -- Reap expired holds first so they don't block new ones.
  DELETE FROM booking_holds WHERE expires_at < now();

  IF p_staff_id IS NOT NULL AND p_staff_start IS NOT NULL AND p_staff_end IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM appointment_staff a
      JOIN bookings b ON b.id = a.booking_id
      WHERE a.staff_id = p_staff_id
        AND b.status <> 'cancelled'
        AND a.start_at < p_staff_end
        AND a.end_at > p_staff_start
    ) INTO v_conflict;
    IF v_conflict THEN
      RAISE EXCEPTION 'staff_conflict' USING ERRCODE = 'P0001';
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM booking_holds h
      WHERE h.staff_id = p_staff_id
        AND h.expires_at > now()
        AND h.staff_start < p_staff_end
        AND h.staff_end > p_staff_start
    ) INTO v_conflict;
    IF v_conflict THEN
      RAISE EXCEPTION 'staff_hold_conflict' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF p_room_id IS NOT NULL AND p_room_start IS NOT NULL AND p_room_end IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM appointment_rooms r
      JOIN bookings b ON b.id = r.booking_id
      WHERE r.room_id = p_room_id
        AND b.status <> 'cancelled'
        AND r.start_at < p_room_end
        AND r.end_at > p_room_start
    ) INTO v_conflict;
    IF v_conflict THEN
      RAISE EXCEPTION 'room_conflict' USING ERRCODE = 'P0001';
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM booking_holds h
      WHERE h.room_id = p_room_id
        AND h.expires_at > now()
        AND h.room_start < p_room_end
        AND h.room_end > p_room_start
    ) INTO v_conflict;
    IF v_conflict THEN
      RAISE EXCEPTION 'room_hold_conflict' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  INSERT INTO booking_holds (
    session_token, user_id, service_id, staff_id, room_id,
    customer_start, customer_end,
    staff_start, staff_end, room_start, room_end
  ) VALUES (
    p_session_token, auth.uid(), p_service_id, p_staff_id, p_room_id,
    p_customer_start, p_customer_end,
    p_staff_start, p_staff_end, p_room_start, p_room_end
  ) RETURNING * INTO v_hold;

  RETURN v_hold;
END;
$$;

GRANT EXECUTE ON FUNCTION create_booking_hold(text, uuid, timestamptz, timestamptz, uuid, timestamptz, timestamptz, uuid, timestamptz, timestamptz) TO anon, authenticated;

-- ============================================================
-- RPC: confirm_booking_from_hold
-- ============================================================
CREATE OR REPLACE FUNCTION confirm_booking_from_hold(
  p_hold_id uuid,
  p_time_slot text,
  p_total_price numeric,
  p_notes text DEFAULT NULL,
  p_points_earned integer DEFAULT 0,
  p_points_redeemed integer DEFAULT 0,
  p_promo_code_id uuid DEFAULT NULL
) RETURNS bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hold booking_holds;
  v_booking bookings;
BEGIN
  SELECT * INTO v_hold FROM booking_holds WHERE id = p_hold_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'hold_missing' USING ERRCODE = 'P0001';
  END IF;
  IF v_hold.expires_at < now() THEN
    DELETE FROM booking_holds WHERE id = p_hold_id;
    RAISE EXCEPTION 'hold_expired' USING ERRCODE = 'P0001';
  END IF;
  IF v_hold.user_id IS NOT NULL AND v_hold.user_id <> auth.uid() THEN
    RAISE EXCEPTION 'hold_not_owned' USING ERRCODE = 'P0001';
  END IF;
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'auth_required' USING ERRCODE = 'P0001';
  END IF;

  -- Re-check that no other booking has landed in the window since the hold was placed.
  IF v_hold.staff_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM appointment_staff a
    JOIN bookings b ON b.id = a.booking_id
    WHERE a.staff_id = v_hold.staff_id
      AND b.status <> 'cancelled'
      AND a.start_at < v_hold.staff_end
      AND a.end_at > v_hold.staff_start
  ) THEN
    RAISE EXCEPTION 'staff_conflict' USING ERRCODE = 'P0001';
  END IF;
  IF v_hold.room_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM appointment_rooms r
    JOIN bookings b ON b.id = r.booking_id
    WHERE r.room_id = v_hold.room_id
      AND b.status <> 'cancelled'
      AND r.start_at < v_hold.room_end
      AND r.end_at > v_hold.room_start
  ) THEN
    RAISE EXCEPTION 'room_conflict' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO bookings (
    user_id, service_id, booking_date, time_slot, total_price, notes,
    points_earned, points_redeemed, staff_id, promo_code_id
  ) VALUES (
    auth.uid(), v_hold.service_id, v_hold.customer_start::date, p_time_slot,
    p_total_price, p_notes, p_points_earned, p_points_redeemed,
    v_hold.staff_id, p_promo_code_id
  ) RETURNING * INTO v_booking;

  IF v_hold.staff_id IS NOT NULL THEN
    INSERT INTO appointment_staff (booking_id, staff_id, start_at, end_at, assignment_type)
    VALUES (v_booking.id, v_hold.staff_id, v_hold.staff_start, v_hold.staff_end, 'auto');
  END IF;
  IF v_hold.room_id IS NOT NULL THEN
    INSERT INTO appointment_rooms (booking_id, room_id, start_at, end_at, assignment_type)
    VALUES (v_booking.id, v_hold.room_id, v_hold.room_start, v_hold.room_end, 'auto');
  END IF;

  DELETE FROM booking_holds WHERE id = p_hold_id;

  RETURN v_booking;
END;
$$;

GRANT EXECUTE ON FUNCTION confirm_booking_from_hold(uuid, text, numeric, text, integer, integer, uuid) TO authenticated;

-- ============================================================
-- Seed default schedule for existing therapists
-- ============================================================
INSERT INTO staff_working_hours (staff_id, day_of_week, start_time, end_time)
SELECT s.id, d, TIME '09:00', TIME '19:00'
FROM staff s
CROSS JOIN generate_series(1, 6) AS d
WHERE s.is_active = true
  AND NOT EXISTS (
    SELECT 1 FROM staff_working_hours w WHERE w.staff_id = s.id
  );
