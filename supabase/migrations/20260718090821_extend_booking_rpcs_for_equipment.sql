/*
# Extend Booking Hold + Confirm RPCs for Equipment

## Summary
Updates `create_booking_hold` and `confirm_booking_from_hold` to
accept and lock equipment reservations alongside staff and rooms.

## Changes

### create_booking_hold
Adds optional parameters:
- p_equipment_id uuid
- p_equipment_type_id uuid
- p_equipment_start timestamptz
- p_equipment_end timestamptz

Checks equipment conflicts against:
1. Existing appointment_equipment rows (confirmed bookings)
2. Active booking_holds with equipment windows

Raises 'equipment_conflict' / 'equipment_hold_conflict' on clash.

### confirm_booking_from_hold
Reads the equipment fields from the hold and creates an
appointment_equipment row when equipment was reserved.

### booking_holds columns
Already added in the equipment schema migration:
- equipment_id, equipment_type_id, equipment_start, equipment_end
*/

-- ============================================================
-- UPDATE: create_booking_hold
-- ============================================================

CREATE OR REPLACE FUNCTION public.create_booking_hold(
  p_session_token text,
  p_service_id uuid,
  p_customer_start timestamptz,
  p_customer_end timestamptz,
  p_staff_id uuid DEFAULT NULL,
  p_staff_start timestamptz DEFAULT NULL,
  p_staff_end timestamptz DEFAULT NULL,
  p_room_id uuid DEFAULT NULL,
  p_room_start timestamptz DEFAULT NULL,
  p_room_end timestamptz DEFAULT NULL,
  p_equipment_id uuid DEFAULT NULL,
  p_equipment_type_id uuid DEFAULT NULL,
  p_equipment_start timestamptz DEFAULT NULL,
  p_equipment_end timestamptz DEFAULT NULL
) RETURNS booking_holds
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hold booking_holds;
  v_conflict boolean;
BEGIN
  DELETE FROM booking_holds WHERE expires_at < now();

  -- Staff conflict check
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

  -- Room conflict check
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

  -- Equipment conflict check
  IF p_equipment_id IS NOT NULL AND p_equipment_start IS NOT NULL AND p_equipment_end IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM appointment_equipment ae
      JOIN bookings b ON b.id = ae.booking_id
      WHERE ae.equipment_id = p_equipment_id
        AND b.status <> 'cancelled'
        AND ae.start_at < p_equipment_end
        AND ae.end_at > p_equipment_start
    ) INTO v_conflict;
    IF v_conflict THEN
      RAISE EXCEPTION 'equipment_conflict' USING ERRCODE = 'P0001';
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM booking_holds h
      WHERE h.equipment_id = p_equipment_id
        AND h.expires_at > now()
        AND h.equipment_start < p_equipment_end
        AND h.equipment_end > p_equipment_start
    ) INTO v_conflict;
    IF v_conflict THEN
      RAISE EXCEPTION 'equipment_hold_conflict' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  INSERT INTO booking_holds (
    session_token, user_id, service_id, staff_id, room_id,
    customer_start, customer_end,
    staff_start, staff_end, room_start, room_end,
    equipment_id, equipment_type_id, equipment_start, equipment_end
  ) VALUES (
    p_session_token, auth.uid(), p_service_id, p_staff_id, p_room_id,
    p_customer_start, p_customer_end,
    p_staff_start, p_staff_end, p_room_start, p_room_end,
    p_equipment_id, p_equipment_type_id, p_equipment_start, p_equipment_end
  ) RETURNING * INTO v_hold;

  RETURN v_hold;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_booking_hold(text, uuid, timestamptz, timestamptz, uuid, timestamptz, timestamptz, uuid, timestamptz, timestamptz, uuid, uuid, timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_booking_hold(text, uuid, timestamptz, timestamptz, uuid, timestamptz, timestamptz, uuid, timestamptz, timestamptz, uuid, uuid, timestamptz, timestamptz) TO anon, authenticated;

-- ============================================================
-- UPDATE: confirm_booking_from_hold
-- ============================================================

CREATE OR REPLACE FUNCTION public.confirm_booking_from_hold(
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

  -- Re-check staff conflicts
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

  -- Re-check room conflicts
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

  -- Re-check equipment conflicts
  IF v_hold.equipment_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM appointment_equipment ae
    JOIN bookings b ON b.id = ae.booking_id
    WHERE ae.equipment_id = v_hold.equipment_id
      AND b.status <> 'cancelled'
      AND ae.start_at < v_hold.equipment_end
      AND ae.end_at > v_hold.equipment_start
  ) THEN
    RAISE EXCEPTION 'equipment_conflict' USING ERRCODE = 'P0001';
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
  IF v_hold.equipment_id IS NOT NULL THEN
    INSERT INTO appointment_equipment (booking_id, equipment_id, equipment_type_id, start_at, end_at, assignment_type)
    VALUES (v_booking.id, v_hold.equipment_id, v_hold.equipment_type_id, v_hold.equipment_start, v_hold.equipment_end, 'auto');
  END IF;

  DELETE FROM booking_holds WHERE id = p_hold_id;

  RETURN v_booking;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.confirm_booking_from_hold(uuid, text, numeric, text, integer, integer, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirm_booking_from_hold(uuid, text, numeric, text, integer, integer, uuid) TO authenticated;
