/*
  # Demo Requests

  1. New Tables
    - `demo_requests`
      - `id` (uuid, primary key)
      - `full_name` (text)
      - `business_name` (text)
      - `business_type` (text)  -- spa, clinic, salon, wellness_center, other
      - `email` (text)
      - `phone` (text, nullable)
      - `team_size` (text)  -- 1-5, 6-15, 16-50, 50+
      - `message` (text, nullable)
      - `plan_interest` (text, nullable) -- starter, growth, enterprise
      - `status` (text, default 'new') -- new, contacted, qualified, closed
      - `created_at` (timestamptz)

  2. Security
    - Enable RLS
    - Allow anyone (anon + authenticated) to INSERT their own demo request
    - Only admins can SELECT / UPDATE / DELETE
*/

CREATE TABLE IF NOT EXISTS demo_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  business_name text NOT NULL,
  business_type text NOT NULL DEFAULT 'other',
  email text NOT NULL,
  phone text,
  team_size text NOT NULL DEFAULT '1-5',
  message text,
  plan_interest text,
  status text NOT NULL DEFAULT 'new',
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS demo_requests_created_at_idx ON demo_requests(created_at DESC);
CREATE INDEX IF NOT EXISTS demo_requests_status_idx ON demo_requests(status);

ALTER TABLE demo_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "insert_demo_request_anon"
  ON demo_requests FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY "select_demo_request_admin"
  ON demo_requests FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.is_admin = true
    )
  );

CREATE POLICY "update_demo_request_admin"
  ON demo_requests FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.is_admin = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.is_admin = true
    )
  );

CREATE POLICY "delete_demo_request_admin"
  ON demo_requests FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.is_admin = true
    )
  );
