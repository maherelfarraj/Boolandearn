
/*
# Spa Booking App — Full Schema

## Summary
Creates all tables required for the Serenity Spa booking application:
profiles, services, bookings, and loyalty_transactions.

## New Tables

### profiles
Stores user profile data linked to Supabase auth.users.
- id: uuid, primary key, references auth.users
- full_name: text
- phone: text (optional)
- loyalty_points: integer, default 0
- created_at: timestamp

### services
Catalog of spa treatments offered.
- id: uuid, primary key
- name: text, not null
- description: text
- duration_minutes: integer
- price: numeric(10,2)
- category: text (Body | Face | Wellness)
- image_url: text
- created_at: timestamp

### bookings
Customer appointment bookings.
- id: uuid, primary key
- user_id: uuid, references auth.users (owner, defaults to auth.uid())
- service_id: uuid, references services
- booking_date: date
- time_slot: text (e.g. "10:00 AM")
- status: text (confirmed | cancelled | completed), default 'confirmed'
- notes: text (optional)
- total_price: numeric(10,2)
- points_earned: integer, default 0
- points_redeemed: integer, default 0
- created_at: timestamp

### loyalty_transactions
Audit log of all loyalty point changes.
- id: uuid, primary key
- user_id: uuid, references auth.users (owner)
- booking_id: uuid, references bookings (optional)
- points: integer (positive = earned, negative = redeemed)
- transaction_type: text (earned | redeemed)
- description: text
- created_at: timestamp

## Security
- RLS enabled on all 4 tables.
- profiles: users manage only their own profile.
- services: readable by everyone (anon + authenticated); write restricted (no policy = nobody writes from client, seed via migration).
- bookings: owner-scoped CRUD for authenticated users.
- loyalty_transactions: owner-scoped read; insert allowed so the frontend can log points.

## Notes
1. Services are seeded directly in this migration so they are available immediately.
2. Bookings use DEFAULT auth.uid() on user_id so frontend can omit it on insert.
3. loyalty_transactions user_id also defaults to auth.uid().
*/

-- ============================================================
-- PROFILES
-- ============================================================
CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text,
  phone text,
  loyalty_points integer NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_profile" ON profiles;
CREATE POLICY "select_own_profile" ON profiles FOR SELECT
  TO authenticated USING (auth.uid() = id);

DROP POLICY IF EXISTS "insert_own_profile" ON profiles;
CREATE POLICY "insert_own_profile" ON profiles FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "update_own_profile" ON profiles;
CREATE POLICY "update_own_profile" ON profiles FOR UPDATE
  TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "delete_own_profile" ON profiles;
CREATE POLICY "delete_own_profile" ON profiles FOR DELETE
  TO authenticated USING (auth.uid() = id);

-- ============================================================
-- SERVICES
-- ============================================================
CREATE TABLE IF NOT EXISTS services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  duration_minutes integer NOT NULL DEFAULT 60,
  price numeric(10,2) NOT NULL,
  category text NOT NULL CHECK (category IN ('Body', 'Face', 'Wellness')),
  image_url text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE services ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_services" ON services;
CREATE POLICY "anon_select_services" ON services FOR SELECT
  TO anon, authenticated USING (true);

-- ============================================================
-- BOOKINGS
-- ============================================================
CREATE TABLE IF NOT EXISTS bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
  booking_date date NOT NULL,
  time_slot text NOT NULL,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled', 'completed')),
  notes text,
  total_price numeric(10,2) NOT NULL,
  points_earned integer NOT NULL DEFAULT 0,
  points_redeemed integer NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_bookings" ON bookings;
CREATE POLICY "select_own_bookings" ON bookings FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_bookings" ON bookings;
CREATE POLICY "insert_own_bookings" ON bookings FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_bookings" ON bookings;
CREATE POLICY "update_own_bookings" ON bookings FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_bookings" ON bookings;
CREATE POLICY "delete_own_bookings" ON bookings FOR DELETE
  TO authenticated USING (auth.uid() = user_id);

-- ============================================================
-- LOYALTY TRANSACTIONS
-- ============================================================
CREATE TABLE IF NOT EXISTS loyalty_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  booking_id uuid REFERENCES bookings(id) ON DELETE SET NULL,
  points integer NOT NULL,
  transaction_type text NOT NULL CHECK (transaction_type IN ('earned', 'redeemed')),
  description text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE loyalty_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_loyalty" ON loyalty_transactions;
CREATE POLICY "select_own_loyalty" ON loyalty_transactions FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_loyalty" ON loyalty_transactions;
CREATE POLICY "insert_own_loyalty" ON loyalty_transactions FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

-- ============================================================
-- INDEXES
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings(user_id);
CREATE INDEX IF NOT EXISTS idx_bookings_booking_date ON bookings(booking_date);
CREATE INDEX IF NOT EXISTS idx_bookings_service_id ON bookings(service_id);
CREATE INDEX IF NOT EXISTS idx_loyalty_user_id ON loyalty_transactions(user_id);

-- ============================================================
-- SEED SERVICES
-- ============================================================
INSERT INTO services (name, description, duration_minutes, price, category, image_url)
VALUES
  ('Swedish Massage',
   'A gentle, relaxing full-body massage using long strokes and kneading techniques to ease tension and promote deep relaxation.',
   60, 90.00, 'Body',
   'https://images.unsplash.com/photo-1544161515-4ab6ce6db874?w=600&q=80'),

  ('Deep Tissue Massage',
   'Targets the deeper layers of muscle and connective tissue to relieve chronic pain, muscle tightness, and postural problems.',
   90, 130.00, 'Body',
   'https://images.unsplash.com/photo-1600334129128-685c5582fd35?w=600&q=80'),

  ('Hot Stone Therapy',
   'Smooth, heated basalt stones are placed on key points of the body while your therapist uses them to massage tight muscles.',
   75, 120.00, 'Body',
   'https://images.unsplash.com/photo-1519823551278-64ac92734fb1?w=600&q=80'),

  ('Hydrating Facial',
   'A deeply nourishing treatment that replenishes moisture levels, leaving skin plump, radiant, and perfectly balanced.',
   60, 85.00, 'Face',
   'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?w=600&q=80'),

  ('Anti-Aging Treatment',
   'Advanced peptide-infused therapy targeting fine lines and loss of firmness, revealing visibly younger-looking skin.',
   75, 110.00, 'Face',
   'https://images.unsplash.com/photo-1512290923902-8a9f81dc236c?w=600&q=80'),

  ('Brightening Facial',
   'A vitamin C and exfoliation ritual that fades dark spots and dullness, restoring an even, luminous complexion.',
   60, 95.00, 'Face',
   'https://images.unsplash.com/photo-1616394584738-fc6e612e71b9?w=600&q=80'),

  ('Infrared Sauna',
   'Experience the healing power of infrared heat that penetrates deeply to detoxify, improve circulation, and melt away stress.',
   45, 65.00, 'Wellness',
   'https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=600&q=80'),

  ('Aromatherapy Session',
   'A bespoke blend of essential oils is used in a full-body massage to balance mind, body, and spirit.',
   60, 80.00, 'Wellness',
   'https://images.unsplash.com/photo-1599447421416-3414500d18a5?w=600&q=80'),

  ('Detox Body Wrap',
   'Marine algae and mineral-rich clays draw out impurities while deeply hydrating the skin from head to toe.',
   90, 125.00, 'Wellness',
   'https://images.unsplash.com/photo-1540555700478-4be289fbecef?w=600&q=80')
ON CONFLICT DO NOTHING;
