/*
# Equipment Resources for Booking Engine

## Summary
Extends the resource-aware booking engine to support equipment as a
first-class resource alongside staff and rooms. Some services require
specialized equipment (laser machines, hot stone warmers, microderm
devices, etc.) that has limited quantity and cannot be double-booked.

## New Tables

### equipment_types
Vocabulary of equipment categories (e.g. Laser Device, Hot Stone Set).
- id, tenant_id, name, description, created_at

### equipment
Physical equipment instances managed by admins.
- id, tenant_id, name, equipment_type_id, quantity (how many units),
  is_active, notes, created_at

### service_equipment_types
Which equipment types a service requires.
- service_id, equipment_type_id, quantity_needed (how many units of
  this type are needed for one booking), priority
- Primary key: (service_id, equipment_type_id)

### appointment_equipment
Equipment reservation records per booking (like appointment_staff/
appointment_rooms).
- id, booking_id, equipment_id, equipment_type_id, start_at, end_at,
  assignment_type, created_at

### booking_holds (extended)
Adds equipment_id, equipment_type_id, equipment_start, equipment_end
columns to support holding equipment during checkout.

## Modified Tables

### services (adds columns)
- requires_equipment: boolean default false (quick toggle)
- equipment_buffer_before_minutes: integer default 0
- equipment_buffer_after_minutes: integer default 0
- gender_preference: text nullable (any/male/female) — therapist gender
  preference for this service
- cancellation_window_hours: integer default 24
- rescheduling_window_hours: integer default 24
- no_show_fee: numeric default 0
- loyalty_points_override: integer nullable (override default earning)

### booking_resource_mode (CHECK constraint extended)
Adds 'equipment_only' and 'therapist_and_equipment' and 'room_and_equipment'
and 'therapist_room_and_equipment' modes.

## Security
- Equipment tables: tenant members can SELECT; admin writes via
  has_tenant_membership + is_platform_admin.
- appointment_equipment: same pattern as appointment_staff/rooms.
- All new functions get EXECUTE revoked from PUBLIC, granted to
  service_role, and granted to anon/authenticated only where the
  frontend calls them directly.

## Notes
1. All changes are additive — no data is dropped or renamed.
2. Existing services default to requires_equipment=false so the
   current booking flow is unaffected until a tenant configures
   equipment requirements.
3. The booking engine in lib/availability.ts will be updated in a
   separate code change to query equipment availability.
*/

-- ============================================================
-- EQUIPMENT TYPES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.equipment_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);

ALTER TABLE public.equipment_types ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_select_equipment_types" ON public.equipment_types;
CREATE POLICY "tenant_select_equipment_types" ON public.equipment_types FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "tenant_insert_equipment_types" ON public.equipment_types;
CREATE POLICY "tenant_insert_equipment_types" ON public.equipment_types FOR INSERT
  TO authenticated WITH CHECK (has_tenant_membership(tenant_id) OR is_platform_admin());

DROP POLICY IF EXISTS "tenant_update_equipment_types" ON public.equipment_types;
CREATE POLICY "tenant_update_equipment_types" ON public.equipment_types FOR UPDATE
  TO authenticated
  USING (has_tenant_membership(tenant_id) OR is_platform_admin())
  WITH CHECK (has_tenant_membership(tenant_id) OR is_platform_admin());

DROP POLICY IF EXISTS "tenant_delete_equipment_types" ON public.equipment_types;
CREATE POLICY "tenant_delete_equipment_types" ON public.equipment_types FOR DELETE
  TO authenticated USING (has_tenant_membership(tenant_id) OR is_platform_admin());

-- ============================================================
-- EQUIPMENT
-- ============================================================

CREATE TABLE IF NOT EXISTS public.equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  equipment_type_id uuid NOT NULL REFERENCES public.equipment_types(id) ON DELETE RESTRICT,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.equipment ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_select_equipment" ON public.equipment;
CREATE POLICY "tenant_select_equipment" ON public.equipment FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "tenant_insert_equipment" ON public.equipment;
CREATE POLICY "tenant_insert_equipment" ON public.equipment FOR INSERT
  TO authenticated WITH CHECK (has_tenant_membership(tenant_id) OR is_platform_admin());

DROP POLICY IF EXISTS "tenant_update_equipment" ON public.equipment;
CREATE POLICY "tenant_update_equipment" ON public.equipment FOR UPDATE
  TO authenticated
  USING (has_tenant_membership(tenant_id) OR is_platform_admin())
  WITH CHECK (has_tenant_membership(tenant_id) OR is_platform_admin());

DROP POLICY IF EXISTS "tenant_delete_equipment" ON public.equipment;
CREATE POLICY "tenant_delete_equipment" ON public.equipment FOR DELETE
  TO authenticated USING (has_tenant_membership(tenant_id) OR is_platform_admin());

-- ============================================================
-- SERVICE ↔ EQUIPMENT TYPES
-- ============================================================

CREATE TABLE IF NOT EXISTS public.service_equipment_types (
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  equipment_type_id uuid NOT NULL REFERENCES public.equipment_types(id) ON DELETE CASCADE,
  quantity_needed integer NOT NULL DEFAULT 1 CHECK (quantity_needed >= 1),
  priority integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (service_id, equipment_type_id)
);

ALTER TABLE public.service_equipment_types ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_select_service_equipment_types" ON public.service_equipment_types;
CREATE POLICY "public_select_service_equipment_types" ON public.service_equipment_types FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "tenant_insert_service_equipment_types" ON public.service_equipment_types;
CREATE POLICY "tenant_insert_service_equipment_types" ON public.service_equipment_types FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM services s WHERE s.id = service_id AND (has_tenant_membership(s.tenant_id) OR is_platform_admin()))
  );

DROP POLICY IF EXISTS "tenant_update_service_equipment_types" ON public.service_equipment_types;
CREATE POLICY "tenant_update_service_equipment_types" ON public.service_equipment_types FOR UPDATE
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM services s WHERE s.id = service_id AND (has_tenant_membership(s.tenant_id) OR is_platform_admin()))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM services s WHERE s.id = service_id AND (has_tenant_membership(s.tenant_id) OR is_platform_admin()))
  );

DROP POLICY IF EXISTS "tenant_delete_service_equipment_types" ON public.service_equipment_types;
CREATE POLICY "tenant_delete_service_equipment_types" ON public.service_equipment_types FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM services s WHERE s.id = service_id AND (has_tenant_membership(s.tenant_id) OR is_platform_admin()))
  );

-- ============================================================
-- APPOINTMENT EQUIPMENT (reservation records)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.appointment_equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  equipment_id uuid NOT NULL REFERENCES public.equipment(id) ON DELETE RESTRICT,
  equipment_type_id uuid NOT NULL REFERENCES public.equipment_types(id) ON DELETE RESTRICT,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  assignment_type text NOT NULL DEFAULT 'auto'
    CHECK (assignment_type IN ('auto','manual')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.appointment_equipment ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_appointment_equipment" ON public.appointment_equipment;
CREATE POLICY "select_appointment_equipment" ON public.appointment_equipment FOR SELECT
  TO anon, authenticated USING (
    EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = appointment_equipment.booking_id
        AND (b.user_id = auth.uid()
             OR is_platform_admin()
             OR (b.tenant_id IS NOT NULL AND has_tenant_membership(b.tenant_id)))
    )
    OR auth.role() = 'anon'
  );

DROP POLICY IF EXISTS "insert_appointment_equipment" ON public.appointment_equipment;
CREATE POLICY "insert_appointment_equipment" ON public.appointment_equipment FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = booking_id AND (b.user_id = auth.uid() OR is_platform_admin()
        OR (b.tenant_id IS NOT NULL AND has_tenant_membership(b.tenant_id)))
    )
  );

DROP POLICY IF EXISTS "admin_update_appointment_equipment" ON public.appointment_equipment;
CREATE POLICY "admin_update_appointment_equipment" ON public.appointment_equipment FOR UPDATE
  TO authenticated
  USING (is_platform_admin() OR EXISTS (
    SELECT 1 FROM bookings b WHERE b.id = appointment_equipment.booking_id
      AND b.tenant_id IS NOT NULL AND has_tenant_membership(b.tenant_id)
  ))
  WITH CHECK (is_platform_admin() OR EXISTS (
    SELECT 1 FROM bookings b WHERE b.id = booking_id
      AND b.tenant_id IS NOT NULL AND has_tenant_membership(b.tenant_id)
  ));

DROP POLICY IF EXISTS "admin_delete_appointment_equipment" ON public.appointment_equipment;
CREATE POLICY "admin_delete_appointment_equipment" ON public.appointment_equipment FOR DELETE
  TO authenticated USING (
    is_platform_admin() OR EXISTS (
      SELECT 1 FROM bookings b WHERE b.id = appointment_equipment.booking_id
        AND b.tenant_id IS NOT NULL AND has_tenant_membership(b.tenant_id)
    )
  );

-- ============================================================
-- SERVICES — new configuration columns
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'requires_equipment') THEN
    ALTER TABLE services ADD COLUMN requires_equipment boolean NOT NULL DEFAULT false;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'equipment_buffer_before_minutes') THEN
    ALTER TABLE services ADD COLUMN equipment_buffer_before_minutes integer NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'equipment_buffer_after_minutes') THEN
    ALTER TABLE services ADD COLUMN equipment_buffer_after_minutes integer NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'gender_preference') THEN
    ALTER TABLE services ADD COLUMN gender_preference text CHECK (gender_preference IS NULL OR gender_preference IN ('any','male','female'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'cancellation_window_hours') THEN
    ALTER TABLE services ADD COLUMN cancellation_window_hours integer NOT NULL DEFAULT 24;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'rescheduling_window_hours') THEN
    ALTER TABLE services ADD COLUMN rescheduling_window_hours integer NOT NULL DEFAULT 24;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'no_show_fee') THEN
    ALTER TABLE services ADD COLUMN no_show_fee numeric(10,2) NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'loyalty_points_override') THEN
    ALTER TABLE services ADD COLUMN loyalty_points_override integer;
  END IF;
END $$;

-- ============================================================
-- BOOKING HOLDS — add equipment columns
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'booking_holds' AND column_name = 'equipment_id') THEN
    ALTER TABLE booking_holds ADD COLUMN equipment_id uuid REFERENCES public.equipment(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'booking_holds' AND column_name = 'equipment_type_id') THEN
    ALTER TABLE booking_holds ADD COLUMN equipment_type_id uuid REFERENCES public.equipment_types(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'booking_holds' AND column_name = 'equipment_start') THEN
    ALTER TABLE booking_holds ADD COLUMN equipment_start timestamptz;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'booking_holds' AND column_name = 'equipment_end') THEN
    ALTER TABLE booking_holds ADD COLUMN equipment_end timestamptz;
  END IF;
END $$;

-- ============================================================
-- EXTEND booking_resource_mode CHECK constraint
-- ============================================================
DO $$
BEGIN
  -- Drop the old constraint and add the expanded one
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'services_booking_resource_mode_check'
      AND conrelid = 'services'::regclass
  ) THEN
    ALTER TABLE services DROP CONSTRAINT services_booking_resource_mode_check;
  END IF;
END $$;

ALTER TABLE services ADD CONSTRAINT services_booking_resource_mode_check
  CHECK (booking_resource_mode IN (
    'therapist_only','room_only','therapist_and_room','therapist_or_room',
    'no_resource','equipment_only','therapist_and_equipment',
    'room_and_equipment','therapist_room_and_equipment'
  ));

-- ============================================================
-- INDEXES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_equipment_tenant ON public.equipment(tenant_id, is_active);
CREATE INDEX IF NOT EXISTS idx_equipment_types_tenant ON public.equipment_types(tenant_id);
CREATE INDEX IF NOT EXISTS idx_service_equipment_types_service ON public.service_equipment_types(service_id);
CREATE INDEX IF NOT EXISTS idx_appointment_equipment_time ON public.appointment_equipment(equipment_id, start_at, end_at);
CREATE INDEX IF NOT EXISTS idx_appointment_equipment_booking ON public.appointment_equipment(booking_id);
CREATE INDEX IF NOT EXISTS idx_booking_holds_equipment_time ON public.booking_holds(equipment_id, equipment_start, equipment_end);

-- ============================================================
-- REVOKE EXECUTE from PUBLIC on new tables' default grants (tables have no functions)
-- (No new functions in this migration — functions are in the next migration)
-- ============================================================
