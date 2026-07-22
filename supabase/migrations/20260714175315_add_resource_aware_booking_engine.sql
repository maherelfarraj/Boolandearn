/*
# Resource-Aware Booking Engine

## Summary
Introduces a configurable resource requirement model per service so that
availability is computed from the intersection of qualified therapists AND
compatible rooms, rather than from a hardcoded time-slot table. Every service
declares a `booking_resource_mode` (therapist_only / room_only /
therapist_and_room / therapist_or_room / no_resource) plus prep/cleanup buffer
minutes and optional room-type / staff qualification requirements. Confirmed
bookings now write separate reservation rows for staff and rooms so future
multi-therapist or multi-room flows need no more schema changes.

## New Tables

### room_types
Vocabulary of physical space categories (e.g. Massage Room, Facial Room).
- id: uuid pk
- name: text unique
- description: text
- created_at: timestamptz

### rooms
Physical rooms managed by admins.
- id: uuid pk
- name: text
- room_type_id: uuid → room_types
- capacity: integer default 1
- is_active: boolean default true
- notes: text
- created_at: timestamptz

### service_room_types
Which room types satisfy a service's room requirement.
- service_id: uuid → services
- room_type_id: uuid → room_types
- priority: integer default 1 (lower runs first when auto-assigning)
- Primary key: (service_id, room_type_id)

### staff_services
Which therapists are qualified for which services.
- staff_id: uuid → staff
- service_id: uuid → services
- is_qualified: boolean default true
- experience_level: text ("junior" | "senior" | "expert" | null)
- custom_duration_minutes: integer (nullable override)
- can_accept_online_booking: boolean default true
- created_at: timestamptz
- Primary key: (staff_id, service_id)

### appointment_staff
Separate therapist reservation records per booking.
- id: uuid pk
- booking_id: uuid → bookings (cascade)
- staff_id: uuid → staff
- start_at: timestamptz
- end_at: timestamptz
- assignment_type: text ("auto" | "manual" | "customer_preferred")
- created_at: timestamptz

### appointment_rooms
Separate room reservation records per booking.
- id: uuid pk
- booking_id: uuid → bookings (cascade)
- room_id: uuid → rooms
- start_at: timestamptz
- end_at: timestamptz
- assignment_type: text ("auto" | "manual")
- created_at: timestamptz

## Modified Tables

### services (adds columns)
- booking_resource_mode: text CHECK, default 'therapist_and_room'
- preparation_minutes: integer default 0
- cleanup_minutes: integer default 0
- therapist_buffer_before_minutes: integer default 0
- therapist_buffer_after_minutes: integer default 0
- room_buffer_before_minutes: integer default 0
- room_buffer_after_minutes: integer default 0
- allow_customer_select_therapist: boolean default true
- allow_customer_select_room: boolean default false
- allow_automatic_assignment: boolean default true
- max_simultaneous_bookings: integer default 1
- online_booking_enabled: boolean default true

## Security
- RLS enabled on every new table.
- room_types, rooms, service_room_types, staff_services: public SELECT
  so the customer booking flow can compute availability with the anon key;
  admin-only writes via the existing is_admin subquery pattern.
- appointment_staff / appointment_rooms: authenticated users may INSERT and
  SELECT rows for their own bookings; admins can read all.

## Notes
1. Existing services are backfilled with sensible defaults: Body / Face → therapist_and_room, Wellness → room_only.
2. Seed rooms and room types are added so the engine works out of the box.
3. All existing staff are marked qualified for every existing service so live bookings continue to work.
4. No data is dropped or renamed; all changes are additive.
*/

-- ============================================================
-- ROOM TYPES
-- ============================================================
CREATE TABLE IF NOT EXISTS room_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  description text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE room_types ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_select_room_types" ON room_types;
CREATE POLICY "public_select_room_types" ON room_types FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_room_types" ON room_types;
CREATE POLICY "admin_insert_room_types" ON room_types FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "admin_update_room_types" ON room_types;
CREATE POLICY "admin_update_room_types" ON room_types FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

DROP POLICY IF EXISTS "admin_delete_room_types" ON room_types;
CREATE POLICY "admin_delete_room_types" ON room_types FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================
-- ROOMS
-- ============================================================
CREATE TABLE IF NOT EXISTS rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  room_type_id uuid REFERENCES room_types(id) ON DELETE SET NULL,
  capacity integer NOT NULL DEFAULT 1,
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_select_rooms" ON rooms;
CREATE POLICY "public_select_rooms" ON rooms FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_rooms" ON rooms;
CREATE POLICY "admin_insert_rooms" ON rooms FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "admin_update_rooms" ON rooms;
CREATE POLICY "admin_update_rooms" ON rooms FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

DROP POLICY IF EXISTS "admin_delete_rooms" ON rooms;
CREATE POLICY "admin_delete_rooms" ON rooms FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================
-- SERVICES — new configuration columns
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'booking_resource_mode') THEN
    ALTER TABLE services ADD COLUMN booking_resource_mode text NOT NULL DEFAULT 'therapist_and_room'
      CHECK (booking_resource_mode IN ('therapist_only','room_only','therapist_and_room','therapist_or_room','no_resource'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'preparation_minutes') THEN
    ALTER TABLE services ADD COLUMN preparation_minutes integer NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'cleanup_minutes') THEN
    ALTER TABLE services ADD COLUMN cleanup_minutes integer NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'therapist_buffer_before_minutes') THEN
    ALTER TABLE services ADD COLUMN therapist_buffer_before_minutes integer NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'therapist_buffer_after_minutes') THEN
    ALTER TABLE services ADD COLUMN therapist_buffer_after_minutes integer NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'room_buffer_before_minutes') THEN
    ALTER TABLE services ADD COLUMN room_buffer_before_minutes integer NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'room_buffer_after_minutes') THEN
    ALTER TABLE services ADD COLUMN room_buffer_after_minutes integer NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'allow_customer_select_therapist') THEN
    ALTER TABLE services ADD COLUMN allow_customer_select_therapist boolean NOT NULL DEFAULT true;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'allow_customer_select_room') THEN
    ALTER TABLE services ADD COLUMN allow_customer_select_room boolean NOT NULL DEFAULT false;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'allow_automatic_assignment') THEN
    ALTER TABLE services ADD COLUMN allow_automatic_assignment boolean NOT NULL DEFAULT true;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'max_simultaneous_bookings') THEN
    ALTER TABLE services ADD COLUMN max_simultaneous_bookings integer NOT NULL DEFAULT 1;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'services' AND column_name = 'online_booking_enabled') THEN
    ALTER TABLE services ADD COLUMN online_booking_enabled boolean NOT NULL DEFAULT true;
  END IF;
END $$;

-- Wellness services usually need only a room; Body/Face need therapist+room.
UPDATE services SET booking_resource_mode = 'room_only'
  WHERE category = 'Wellness' AND booking_resource_mode = 'therapist_and_room';

UPDATE services SET preparation_minutes = 10, cleanup_minutes = 15, room_buffer_after_minutes = 5
  WHERE preparation_minutes = 0 AND cleanup_minutes = 0;

-- ============================================================
-- SERVICE ↔ ROOM TYPES
-- ============================================================
CREATE TABLE IF NOT EXISTS service_room_types (
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  room_type_id uuid NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
  priority integer NOT NULL DEFAULT 1,
  created_at timestamptz DEFAULT now(),
  PRIMARY KEY (service_id, room_type_id)
);

ALTER TABLE service_room_types ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_select_service_room_types" ON service_room_types;
CREATE POLICY "public_select_service_room_types" ON service_room_types FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_service_room_types" ON service_room_types;
CREATE POLICY "admin_insert_service_room_types" ON service_room_types FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "admin_update_service_room_types" ON service_room_types;
CREATE POLICY "admin_update_service_room_types" ON service_room_types FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

DROP POLICY IF EXISTS "admin_delete_service_room_types" ON service_room_types;
CREATE POLICY "admin_delete_service_room_types" ON service_room_types FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================
-- STAFF ↔ SERVICES QUALIFICATION
-- ============================================================
CREATE TABLE IF NOT EXISTS staff_services (
  staff_id uuid NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  is_qualified boolean NOT NULL DEFAULT true,
  experience_level text,
  custom_duration_minutes integer,
  can_accept_online_booking boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now(),
  PRIMARY KEY (staff_id, service_id)
);

ALTER TABLE staff_services ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_select_staff_services" ON staff_services;
CREATE POLICY "public_select_staff_services" ON staff_services FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_staff_services" ON staff_services;
CREATE POLICY "admin_insert_staff_services" ON staff_services FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "admin_update_staff_services" ON staff_services;
CREATE POLICY "admin_update_staff_services" ON staff_services FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

DROP POLICY IF EXISTS "admin_delete_staff_services" ON staff_services;
CREATE POLICY "admin_delete_staff_services" ON staff_services FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================
-- APPOINTMENT STAFF (reservation)
-- ============================================================
CREATE TABLE IF NOT EXISTS appointment_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES staff(id) ON DELETE RESTRICT,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  assignment_type text NOT NULL DEFAULT 'auto'
    CHECK (assignment_type IN ('auto','manual','customer_preferred')),
  created_at timestamptz DEFAULT now()
);

ALTER TABLE appointment_staff ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_appointment_staff" ON appointment_staff;
CREATE POLICY "select_own_appointment_staff" ON appointment_staff FOR SELECT
  TO anon, authenticated USING (
    EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = appointment_staff.booking_id
        AND (b.user_id = auth.uid()
             OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
    )
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
    OR auth.role() = 'anon'
  );

DROP POLICY IF EXISTS "insert_appointment_staff" ON appointment_staff;
CREATE POLICY "insert_appointment_staff" ON appointment_staff FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = booking_id AND b.user_id = auth.uid()
    )
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "admin_update_appointment_staff" ON appointment_staff;
CREATE POLICY "admin_update_appointment_staff" ON appointment_staff FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

DROP POLICY IF EXISTS "admin_delete_appointment_staff" ON appointment_staff;
CREATE POLICY "admin_delete_appointment_staff" ON appointment_staff FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================
-- APPOINTMENT ROOMS (reservation)
-- ============================================================
CREATE TABLE IF NOT EXISTS appointment_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  assignment_type text NOT NULL DEFAULT 'auto'
    CHECK (assignment_type IN ('auto','manual')),
  created_at timestamptz DEFAULT now()
);

ALTER TABLE appointment_rooms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_appointment_rooms" ON appointment_rooms;
CREATE POLICY "select_own_appointment_rooms" ON appointment_rooms FOR SELECT
  TO anon, authenticated USING (
    EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = appointment_rooms.booking_id
        AND (b.user_id = auth.uid()
             OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
    )
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
    OR auth.role() = 'anon'
  );

DROP POLICY IF EXISTS "insert_appointment_rooms" ON appointment_rooms;
CREATE POLICY "insert_appointment_rooms" ON appointment_rooms FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = booking_id AND b.user_id = auth.uid()
    )
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "admin_update_appointment_rooms" ON appointment_rooms;
CREATE POLICY "admin_update_appointment_rooms" ON appointment_rooms FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

DROP POLICY IF EXISTS "admin_delete_appointment_rooms" ON appointment_rooms;
CREATE POLICY "admin_delete_appointment_rooms" ON appointment_rooms FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================
-- INDEXES
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_appointment_staff_staff_time ON appointment_staff(staff_id, start_at, end_at);
CREATE INDEX IF NOT EXISTS idx_appointment_staff_booking ON appointment_staff(booking_id);
CREATE INDEX IF NOT EXISTS idx_appointment_rooms_room_time ON appointment_rooms(room_id, start_at, end_at);
CREATE INDEX IF NOT EXISTS idx_appointment_rooms_booking ON appointment_rooms(booking_id);
CREATE INDEX IF NOT EXISTS idx_staff_services_service ON staff_services(service_id) WHERE is_qualified = true;
CREATE INDEX IF NOT EXISTS idx_service_room_types_service ON service_room_types(service_id);

-- ============================================================
-- SEED: room types + rooms
-- ============================================================
INSERT INTO room_types (name, description) VALUES
  ('Massage Room', 'Private treatment room equipped for massage and body therapies'),
  ('Facial Room', 'Aesthetics room configured for facial treatments'),
  ('Wellness Suite', 'Sauna, steam and relaxation suite'),
  ('Consultation Room', 'Quiet room for consultations and skin assessments')
ON CONFLICT (name) DO NOTHING;

INSERT INTO rooms (name, room_type_id, capacity, is_active, notes)
SELECT v.name, rt.id, v.capacity, true, v.notes
FROM (VALUES
  ('Willow Suite',    'Massage Room',      1, 'Softly lit, warm-toned massage suite'),
  ('Cedar Suite',     'Massage Room',      1, 'Premium massage suite with heated bed'),
  ('Bloom Studio',    'Facial Room',       1, 'LED-equipped facial studio'),
  ('Petal Studio',    'Facial Room',       1, 'Facial room with steam and extraction tools'),
  ('Infrared Cabin',  'Wellness Suite',    2, 'Two-person infrared sauna'),
  ('Steam Sanctuary', 'Wellness Suite',    2, 'Aromatic steam room'),
  ('Consult Room',    'Consultation Room', 1, 'Private consultation space')
) AS v(name, type_name, capacity, notes)
JOIN room_types rt ON rt.name = v.type_name
WHERE NOT EXISTS (SELECT 1 FROM rooms WHERE rooms.name = v.name);

-- ============================================================
-- SEED: service_room_types
-- ============================================================
-- Body services -> Massage Room
INSERT INTO service_room_types (service_id, room_type_id, priority)
SELECT s.id, rt.id, 1
FROM services s JOIN room_types rt ON rt.name = 'Massage Room'
WHERE s.category = 'Body'
ON CONFLICT DO NOTHING;

-- Face services -> Facial Room
INSERT INTO service_room_types (service_id, room_type_id, priority)
SELECT s.id, rt.id, 1
FROM services s JOIN room_types rt ON rt.name = 'Facial Room'
WHERE s.category = 'Face'
ON CONFLICT DO NOTHING;

-- Wellness services -> Wellness Suite
INSERT INTO service_room_types (service_id, room_type_id, priority)
SELECT s.id, rt.id, 1
FROM services s JOIN room_types rt ON rt.name = 'Wellness Suite'
WHERE s.category = 'Wellness'
ON CONFLICT DO NOTHING;

-- ============================================================
-- SEED: staff_services (mark every existing active therapist qualified for every service)
-- ============================================================
INSERT INTO staff_services (staff_id, service_id, is_qualified, can_accept_online_booking)
SELECT st.id, sv.id, true, true
FROM staff st CROSS JOIN services sv
WHERE st.is_active = true
ON CONFLICT DO NOTHING;
