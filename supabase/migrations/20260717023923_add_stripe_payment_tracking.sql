-- Stripe payment tracking for packages, memberships, and bookings
CREATE TABLE IF NOT EXISTS stripe_checkout_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stripe_session_id text UNIQUE NOT NULL,
  stripe_payment_intent_id text,
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  item_type text NOT NULL CHECK (item_type IN ('package', 'membership', 'booking')),
  item_id uuid NOT NULL,
  amount_cents integer NOT NULL,
  currency text NOT NULL DEFAULT 'usd',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'expired')),
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);

ALTER TABLE stripe_checkout_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "select_own_checkout_sessions" ON stripe_checkout_sessions FOR SELECT
  TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "insert_own_checkout_sessions" ON stripe_checkout_sessions FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "update_own_checkout_sessions" ON stripe_checkout_sessions FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_stripe_sessions_user ON stripe_checkout_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_stripe_sessions_status ON stripe_checkout_sessions(status);
CREATE INDEX IF NOT EXISTS idx_stripe_sessions_item ON stripe_checkout_sessions(item_type, item_id);
