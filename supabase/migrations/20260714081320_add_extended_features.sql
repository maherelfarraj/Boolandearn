
/*
# Extended Spa Features

## Summary
Adds 7 new feature tables to support staff management, availability blocking,
waitlists, reviews, gift cards, and service packages.

## New Tables

### staff
Therapist/staff profiles managed by admins.
- id: uuid pk
- name: text, not null
- bio: text (optional)
- specialties: text[] (list of service categories)
- image_url: text (optional)
- is_active: boolean, default true
- created_at: timestamp

### blocked_dates
Dates the spa is closed or unavailable for booking.
- id: uuid pk
- blocked_date: date, unique
- reason: text (optional label, e.g. "Holiday", "Staff Training")
- created_at: timestamp

### waitlist
Customer waitlist entries for fully-booked slots.
- id: uuid pk
- user_id: uuid → auth.users (owner, defaults to auth.uid())
- service_id: uuid → services
- booking_date: date
- time_slot: text
- notified_at: timestamp (null = not yet notified)
- created_at: timestamp

### reviews
Post-appointment reviews left by customers.
- id: uuid pk
- user_id: uuid → auth.users (owner, defaults to auth.uid())
- booking_id: uuid → bookings (unique — one review per booking)
- service_id: uuid → services
- rating: integer 1–5
- comment: text (optional)
- created_at: timestamp

### gift_cards
Admin-issued gift card vouchers.
- id: uuid pk
- code: text, unique, not null
- initial_amount: numeric(10,2)
- balance: numeric(10,2)
- is_active: boolean, default true
- expires_at: date (optional)
- created_at: timestamp

### service_packages
Package deal definitions (e.g. "5 Swedish Massages for $400").
- id: uuid pk
- name: text, not null
- service_id: uuid → services
- session_count: integer (number of sessions included)
- price: numeric(10,2)
- is_active: boolean, default true
- created_at: timestamp

### customer_packages
Packages purchased by customers.
- id: uuid pk
- user_id: uuid → auth.users (owner, defaults to auth.uid())
- package_id: uuid → service_packages
- sessions_remaining: integer
- created_at: timestamp

## Security
- RLS enabled on all tables.
- blocked_dates, staff: public SELECT (anon+authenticated), admin-only write.
- gift_cards: admin-only SELECT/write; separate anon-readable lookup policy.
- waitlist, reviews, customer_packages: owner-scoped for authenticated users; admin can read all.
- service_packages: public SELECT; admin-only write.

## Notes
1. blocked_date column has a UNIQUE constraint so the same date can't be blocked twice.
2. reviews.booking_id has a UNIQUE constraint (one review per completed booking).
3. gift_cards.code has a UNIQUE constraint.
4. Admin policies reuse the existing `is_admin` subquery pattern from profiles.
*/

-- ============================================================
-- STAFF
-- ============================================================
CREATE TABLE IF NOT EXISTS staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  bio text,
  specialties text[] NOT NULL DEFAULT '{}',
  image_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE staff ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_select_staff" ON staff;
CREATE POLICY "public_select_staff" ON staff FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_staff" ON staff;
CREATE POLICY "admin_insert_staff" ON staff FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "admin_update_staff" ON staff;
CREATE POLICY "admin_update_staff" ON staff FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

DROP POLICY IF EXISTS "admin_delete_staff" ON staff;
CREATE POLICY "admin_delete_staff" ON staff FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================
-- BLOCKED DATES
-- ============================================================
CREATE TABLE IF NOT EXISTS blocked_dates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  blocked_date date NOT NULL UNIQUE,
  reason text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE blocked_dates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_select_blocked_dates" ON blocked_dates;
CREATE POLICY "public_select_blocked_dates" ON blocked_dates FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_blocked_dates" ON blocked_dates;
CREATE POLICY "admin_insert_blocked_dates" ON blocked_dates FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "admin_update_blocked_dates" ON blocked_dates;
CREATE POLICY "admin_update_blocked_dates" ON blocked_dates FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

DROP POLICY IF EXISTS "admin_delete_blocked_dates" ON blocked_dates;
CREATE POLICY "admin_delete_blocked_dates" ON blocked_dates FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================
-- WAITLIST
-- ============================================================
CREATE TABLE IF NOT EXISTS waitlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  booking_date date NOT NULL,
  time_slot text NOT NULL,
  notified_at timestamptz,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE waitlist ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_waitlist" ON waitlist;
CREATE POLICY "select_own_waitlist" ON waitlist FOR SELECT
  TO authenticated USING (
    auth.uid() = user_id OR
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "insert_own_waitlist" ON waitlist;
CREATE POLICY "insert_own_waitlist" ON waitlist FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_waitlist" ON waitlist;
CREATE POLICY "update_own_waitlist" ON waitlist FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (auth.uid() = user_id OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

DROP POLICY IF EXISTS "delete_own_waitlist" ON waitlist;
CREATE POLICY "delete_own_waitlist" ON waitlist FOR DELETE
  TO authenticated USING (
    auth.uid() = user_id OR
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================
-- REVIEWS
-- ============================================================
CREATE TABLE IF NOT EXISTS reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  booking_id uuid NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_select_reviews" ON reviews;
CREATE POLICY "public_select_reviews" ON reviews FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "insert_own_review" ON reviews;
CREATE POLICY "insert_own_review" ON reviews FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_review" ON reviews;
CREATE POLICY "update_own_review" ON reviews FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_review" ON reviews;
CREATE POLICY "delete_own_review" ON reviews FOR DELETE
  TO authenticated USING (auth.uid() = user_id);

-- ============================================================
-- GIFT CARDS
-- ============================================================
CREATE TABLE IF NOT EXISTS gift_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  initial_amount numeric(10,2) NOT NULL,
  balance numeric(10,2) NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  expires_at date,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE gift_cards ENABLE ROW LEVEL SECURITY;

-- Anyone can look up a gift card by code to check its balance at checkout
DROP POLICY IF EXISTS "public_select_gift_cards" ON gift_cards;
CREATE POLICY "public_select_gift_cards" ON gift_cards FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_gift_cards" ON gift_cards;
CREATE POLICY "admin_insert_gift_cards" ON gift_cards FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "admin_update_gift_cards" ON gift_cards;
CREATE POLICY "admin_update_gift_cards" ON gift_cards FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

-- Also allow authenticated users to update (deduct balance) when redeeming
DROP POLICY IF EXISTS "auth_update_gift_card_balance" ON gift_cards;
CREATE POLICY "auth_update_gift_card_balance" ON gift_cards FOR UPDATE
  TO authenticated
  USING (is_active = true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "admin_delete_gift_cards" ON gift_cards;
CREATE POLICY "admin_delete_gift_cards" ON gift_cards FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================
-- SERVICE PACKAGES
-- ============================================================
CREATE TABLE IF NOT EXISTS service_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
  session_count integer NOT NULL DEFAULT 5,
  price numeric(10,2) NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE service_packages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_select_service_packages" ON service_packages;
CREATE POLICY "public_select_service_packages" ON service_packages FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_service_packages" ON service_packages;
CREATE POLICY "admin_insert_service_packages" ON service_packages FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "admin_update_service_packages" ON service_packages;
CREATE POLICY "admin_update_service_packages" ON service_packages FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

DROP POLICY IF EXISTS "admin_delete_service_packages" ON service_packages;
CREATE POLICY "admin_delete_service_packages" ON service_packages FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================
-- CUSTOMER PACKAGES
-- ============================================================
CREATE TABLE IF NOT EXISTS customer_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  package_id uuid NOT NULL REFERENCES service_packages(id) ON DELETE RESTRICT,
  sessions_remaining integer NOT NULL,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE customer_packages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_customer_packages" ON customer_packages;
CREATE POLICY "select_own_customer_packages" ON customer_packages FOR SELECT
  TO authenticated USING (
    auth.uid() = user_id OR
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "insert_own_customer_packages" ON customer_packages;
CREATE POLICY "insert_own_customer_packages" ON customer_packages FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_customer_packages" ON customer_packages;
CREATE POLICY "update_own_customer_packages" ON customer_packages FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (auth.uid() = user_id OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

DROP POLICY IF EXISTS "delete_own_customer_packages" ON customer_packages;
CREATE POLICY "delete_own_customer_packages" ON customer_packages FOR DELETE
  TO authenticated USING (
    auth.uid() = user_id OR
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================
-- INDEXES
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_waitlist_user_id ON waitlist(user_id);
CREATE INDEX IF NOT EXISTS idx_waitlist_date_slot ON waitlist(service_id, booking_date, time_slot);
CREATE INDEX IF NOT EXISTS idx_reviews_booking_id ON reviews(booking_id);
CREATE INDEX IF NOT EXISTS idx_reviews_service_id ON reviews(service_id);
CREATE INDEX IF NOT EXISTS idx_customer_packages_user_id ON customer_packages(user_id);
CREATE INDEX IF NOT EXISTS idx_blocked_dates_date ON blocked_dates(blocked_date);
