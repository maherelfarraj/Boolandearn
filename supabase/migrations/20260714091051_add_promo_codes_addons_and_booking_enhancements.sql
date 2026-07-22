/*
# Promo Codes, Service Add-ons, and Booking Enhancements

## Overview
Adds promotional discount codes, optional service add-ons that customers can
attach to bookings, and two nullable columns on bookings to track which
therapist and promo code were used.

## New Tables

### promo_codes
Admin-created discount codes applied at checkout.
- id (uuid, PK)
- code (text, unique) — customer-facing code e.g. SPA20
- type ('percent' | 'fixed') — percentage or flat dollar discount
- value (numeric) — percentage (0-100) or dollar amount off
- min_purchase (numeric, default 0) — minimum subtotal required
- max_uses (integer, nullable) — null = unlimited
- used_count (integer, default 0) — incremented on each use
- expires_at (timestamptz, nullable)
- is_active (boolean, default true)
- created_at (timestamptz)

### service_addons
Optional extras belonging to a specific service.
- id (uuid, PK)
- service_id (uuid, FK → services)
- name (text) — e.g. "Aromatherapy", "Hot Stone Upgrade"
- price (numeric) — additional charge on top of service price
- duration_minutes (integer, default 0) — extra minutes added to appointment
- is_active (boolean, default true)
- created_at (timestamptz)

### booking_addons
Junction table recording which add-ons were selected for a booking.
- id (uuid, PK)
- booking_id (uuid, FK → bookings ON DELETE CASCADE)
- addon_id (uuid, FK → service_addons)
- price_at_booking (numeric) — price snapshot at time of booking
- created_at (timestamptz)

## Modified Tables

### bookings
- ADD staff_id (uuid, nullable, FK → staff) — preferred / assigned therapist
- ADD promo_code_id (uuid, nullable, FK → promo_codes) — applied promo code

## Security
- promo_codes: SELECT to anon+authenticated (anyone can validate a code);
  INSERT/UPDATE/DELETE restricted to admins only.
- service_addons: SELECT to anon+authenticated; admin-only writes.
- booking_addons: SELECT scoped to booking owner; INSERT for authenticated;
  UPDATE/DELETE for admins.
*/

-- ─── promo_codes ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS promo_codes (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  code         text        UNIQUE NOT NULL,
  type         text        NOT NULL CHECK (type IN ('percent', 'fixed')),
  value        numeric     NOT NULL CHECK (value > 0),
  min_purchase numeric     NOT NULL DEFAULT 0,
  max_uses     integer,
  used_count   integer     NOT NULL DEFAULT 0,
  expires_at   timestamptz,
  is_active    boolean     NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE promo_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_promo_codes" ON promo_codes;
CREATE POLICY "select_promo_codes" ON promo_codes FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_promo_codes" ON promo_codes;
CREATE POLICY "admin_insert_promo_codes" ON promo_codes FOR INSERT
TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

DROP POLICY IF EXISTS "admin_update_promo_codes" ON promo_codes;
CREATE POLICY "admin_update_promo_codes" ON promo_codes FOR UPDATE
TO authenticated USING (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
) WITH CHECK (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

DROP POLICY IF EXISTS "admin_delete_promo_codes" ON promo_codes;
CREATE POLICY "admin_delete_promo_codes" ON promo_codes FOR DELETE
TO authenticated USING (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

-- ─── service_addons ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS service_addons (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id        uuid        NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  name              text        NOT NULL,
  price             numeric     NOT NULL DEFAULT 0,
  duration_minutes  integer     NOT NULL DEFAULT 0,
  is_active         boolean     NOT NULL DEFAULT true,
  created_at        timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE service_addons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_service_addons" ON service_addons;
CREATE POLICY "select_service_addons" ON service_addons FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_service_addons" ON service_addons;
CREATE POLICY "admin_insert_service_addons" ON service_addons FOR INSERT
TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

DROP POLICY IF EXISTS "admin_update_service_addons" ON service_addons;
CREATE POLICY "admin_update_service_addons" ON service_addons FOR UPDATE
TO authenticated USING (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
) WITH CHECK (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

DROP POLICY IF EXISTS "admin_delete_service_addons" ON service_addons;
CREATE POLICY "admin_delete_service_addons" ON service_addons FOR DELETE
TO authenticated USING (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

-- ─── booking_addons ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS booking_addons (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id       uuid        NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  addon_id         uuid        NOT NULL REFERENCES service_addons(id),
  price_at_booking numeric     NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE booking_addons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_booking_addons" ON booking_addons;
CREATE POLICY "select_own_booking_addons" ON booking_addons FOR SELECT
TO authenticated USING (
  EXISTS (SELECT 1 FROM bookings WHERE bookings.id = booking_addons.booking_id AND bookings.user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

DROP POLICY IF EXISTS "insert_own_booking_addons" ON booking_addons;
CREATE POLICY "insert_own_booking_addons" ON booking_addons FOR INSERT
TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM bookings WHERE bookings.id = booking_addons.booking_id AND bookings.user_id = auth.uid())
);

DROP POLICY IF EXISTS "admin_update_booking_addons" ON booking_addons;
CREATE POLICY "admin_update_booking_addons" ON booking_addons FOR UPDATE
TO authenticated USING (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
) WITH CHECK (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

DROP POLICY IF EXISTS "admin_delete_booking_addons" ON booking_addons;
CREATE POLICY "admin_delete_booking_addons" ON booking_addons FOR DELETE
TO authenticated USING (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

-- ─── Alter bookings ──────────────────────────────────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'bookings' AND column_name = 'staff_id'
  ) THEN
    ALTER TABLE bookings ADD COLUMN staff_id uuid REFERENCES staff(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'bookings' AND column_name = 'promo_code_id'
  ) THEN
    ALTER TABLE bookings ADD COLUMN promo_code_id uuid REFERENCES promo_codes(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_service_addons_service_id ON service_addons(service_id);
CREATE INDEX IF NOT EXISTS idx_booking_addons_booking_id ON booking_addons(booking_id);
CREATE INDEX IF NOT EXISTS idx_promo_codes_code ON promo_codes(code);
CREATE INDEX IF NOT EXISTS idx_bookings_staff_id ON bookings(staff_id);
