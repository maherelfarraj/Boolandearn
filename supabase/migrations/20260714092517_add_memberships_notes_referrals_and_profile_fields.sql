/*
# Memberships, Customer Notes, Referrals, and Profile Enrichment

## New Tables
- membership_plans: tiered subscription catalog
- customer_memberships: user → active plan link
- customer_notes: admin-authored notes per customer
- referrals: tracks referral relationships + bonus points

## Modified Tables
### profiles: referral_code, skin_type, allergies, medical_notes, preferences_notes

## Security
- membership_plans: public SELECT; admin writes
- customer_memberships: owner SELECT/INSERT/UPDATE; admin full access
- customer_notes: admin-only
- referrals: SELECT to parties involved; INSERT to authenticated

## Seed Data
Three default membership tiers (Silver/Gold/Platinum) if not yet inserted.
*/

-- ─── membership_plans ───────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS membership_plans (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name                  text        NOT NULL,
  tagline               text,
  price_monthly         numeric     NOT NULL CHECK (price_monthly >= 0),
  discount_percent      integer     NOT NULL DEFAULT 0,
  priority_booking      boolean     NOT NULL DEFAULT false,
  free_sessions_monthly integer     NOT NULL DEFAULT 0,
  color                 text        NOT NULL DEFAULT '#8B7355',
  is_active             boolean     NOT NULL DEFAULT true,
  created_at            timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE membership_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_membership_plans" ON membership_plans;
CREATE POLICY "select_membership_plans" ON membership_plans FOR SELECT
TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_membership_plans" ON membership_plans;
CREATE POLICY "admin_insert_membership_plans" ON membership_plans FOR INSERT
TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

DROP POLICY IF EXISTS "admin_update_membership_plans" ON membership_plans;
CREATE POLICY "admin_update_membership_plans" ON membership_plans FOR UPDATE
TO authenticated USING (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
) WITH CHECK (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

DROP POLICY IF EXISTS "admin_delete_membership_plans" ON membership_plans;
CREATE POLICY "admin_delete_membership_plans" ON membership_plans FOR DELETE
TO authenticated USING (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

-- ─── customer_memberships ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS customer_memberships (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid        NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id      uuid        NOT NULL REFERENCES membership_plans(id),
  started_at   timestamptz NOT NULL DEFAULT now(),
  membership_status text   NOT NULL DEFAULT 'active',
  cancelled_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE customer_memberships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_memberships" ON customer_memberships;
CREATE POLICY "select_own_memberships" ON customer_memberships FOR SELECT
TO authenticated USING (
  auth.uid() = user_id
  OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

DROP POLICY IF EXISTS "insert_own_memberships" ON customer_memberships;
CREATE POLICY "insert_own_memberships" ON customer_memberships FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_memberships" ON customer_memberships;
CREATE POLICY "update_own_memberships" ON customer_memberships FOR UPDATE
TO authenticated USING (
  auth.uid() = user_id
  OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
) WITH CHECK (
  auth.uid() = user_id
  OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

DROP POLICY IF EXISTS "admin_delete_memberships" ON customer_memberships;
CREATE POLICY "admin_delete_memberships" ON customer_memberships FOR DELETE
TO authenticated USING (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

-- ─── customer_notes ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS customer_notes (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  admin_id    uuid        NOT NULL DEFAULT auth.uid() REFERENCES profiles(id),
  note        text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE customer_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_select_customer_notes" ON customer_notes;
CREATE POLICY "admin_select_customer_notes" ON customer_notes FOR SELECT
TO authenticated USING (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

DROP POLICY IF EXISTS "admin_insert_customer_notes" ON customer_notes;
CREATE POLICY "admin_insert_customer_notes" ON customer_notes FOR INSERT
TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

DROP POLICY IF EXISTS "admin_delete_customer_notes" ON customer_notes;
CREATE POLICY "admin_delete_customer_notes" ON customer_notes FOR DELETE
TO authenticated USING (
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

-- ─── referrals ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS referrals (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id  uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  referee_id   uuid        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  bonus_points integer     NOT NULL DEFAULT 500,
  created_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE referrals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_referrals" ON referrals;
CREATE POLICY "select_own_referrals" ON referrals FOR SELECT
TO authenticated USING (
  auth.uid() = referrer_id OR auth.uid() = referee_id
  OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
);

DROP POLICY IF EXISTS "insert_referrals" ON referrals;
CREATE POLICY "insert_referrals" ON referrals FOR INSERT
TO authenticated WITH CHECK (true);

-- ─── Alter profiles ──────────────────────────────────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='profiles' AND column_name='referral_code') THEN
    ALTER TABLE profiles ADD COLUMN referral_code text UNIQUE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='profiles' AND column_name='skin_type') THEN
    ALTER TABLE profiles ADD COLUMN skin_type text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='profiles' AND column_name='allergies') THEN
    ALTER TABLE profiles ADD COLUMN allergies text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='profiles' AND column_name='medical_notes') THEN
    ALTER TABLE profiles ADD COLUMN medical_notes text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='profiles' AND column_name='preferences_notes') THEN
    ALTER TABLE profiles ADD COLUMN preferences_notes text;
  END IF;
END $$;

-- ─── Indexes ─────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_customer_memberships_user_id ON customer_memberships(user_id);
CREATE INDEX IF NOT EXISTS idx_customer_notes_customer_id ON customer_notes(customer_id);
CREATE INDEX IF NOT EXISTS idx_referrals_referrer_id ON referrals(referrer_id);
CREATE INDEX IF NOT EXISTS idx_profiles_referral_code ON profiles(referral_code);

-- ─── Seed default membership plans ──────────────────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM membership_plans WHERE name = 'Silver') THEN
    INSERT INTO membership_plans (name, tagline, price_monthly, discount_percent, priority_booking, free_sessions_monthly, color)
    VALUES ('Silver', 'Your wellness journey starts here', 29, 10, true, 0, '#94a3b8');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM membership_plans WHERE name = 'Gold') THEN
    INSERT INTO membership_plans (name, tagline, price_monthly, discount_percent, priority_booking, free_sessions_monthly, color)
    VALUES ('Gold', 'The complete wellness experience', 59, 20, true, 1, '#d97706');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM membership_plans WHERE name = 'Platinum') THEN
    INSERT INTO membership_plans (name, tagline, price_monthly, discount_percent, priority_booking, free_sessions_monthly, color)
    VALUES ('Platinum', 'Unlimited luxury, unmatched care', 99, 30, true, 2, '#7c3aed');
  END IF;
END $$;
