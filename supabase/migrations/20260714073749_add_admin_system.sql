
/*
# Admin System

## Summary
Adds role-based admin access so designated users can manage the spa from
an /admin panel without needing direct database access.

## Changes

### Modified Tables
- `profiles`: adds `is_admin boolean NOT NULL DEFAULT false` column.

### New RLS Policies

#### profiles
- `admin_select_all_profiles` — authenticated admin can read any profile
  (used for the customer list in the admin panel).

#### bookings
- `admin_select_all_bookings` — admin can read all bookings across all users.
- `admin_update_all_bookings` — admin can update any booking (e.g. mark completed).

#### services
- `admin_insert_services` — admin can create new services.
- `admin_update_services` — admin can edit existing services.
- `admin_delete_services` — admin can delete services (blocked at DB level if bookings exist).

#### loyalty_transactions
- `admin_select_all_loyalty` — admin can view the full loyalty transaction ledger.

## Security Notes
1. `is_admin` defaults to false for all new users. Promote a user to admin
   by running: `UPDATE profiles SET is_admin = true WHERE id = '<user_uuid>';`
2. Admin check uses a secure subquery `EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)`
   which leverages the existing `select_own_profile` policy — users can always
   read their own profile row, so the subquery resolves correctly without recursion.
3. Non-admin users are completely unaffected by these new policies; their existing
   owner-scoped policies continue to apply normally.
*/

-- ============================================================
-- ADD is_admin TO PROFILES
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'profiles' AND column_name = 'is_admin'
  ) THEN
    ALTER TABLE profiles ADD COLUMN is_admin boolean NOT NULL DEFAULT false;
  END IF;
END $$;

-- ============================================================
-- ADMIN POLICIES — PROFILES
-- ============================================================
DROP POLICY IF EXISTS "admin_select_all_profiles" ON profiles;
CREATE POLICY "admin_select_all_profiles" ON profiles FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================
-- ADMIN POLICIES — BOOKINGS
-- ============================================================
DROP POLICY IF EXISTS "admin_select_all_bookings" ON bookings;
CREATE POLICY "admin_select_all_bookings" ON bookings FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "admin_update_all_bookings" ON bookings;
CREATE POLICY "admin_update_all_bookings" ON bookings FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

-- ============================================================
-- ADMIN POLICIES — SERVICES
-- ============================================================
DROP POLICY IF EXISTS "admin_insert_services" ON services;
CREATE POLICY "admin_insert_services" ON services FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

DROP POLICY IF EXISTS "admin_update_services" ON services;
CREATE POLICY "admin_update_services" ON services FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true));

DROP POLICY IF EXISTS "admin_delete_services" ON services;
CREATE POLICY "admin_delete_services" ON services FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================
-- ADMIN POLICIES — LOYALTY TRANSACTIONS
-- ============================================================
DROP POLICY IF EXISTS "admin_select_all_loyalty" ON loyalty_transactions;
CREATE POLICY "admin_select_all_loyalty" ON loyalty_transactions FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );
