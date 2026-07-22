-- ============================================================
-- Loyalty v2: Atomic redemption processing + points expiry
-- ============================================================

-- 1. Atomic redemption approval: deduct points + ledger + status in one transaction
CREATE OR REPLACE FUNCTION process_redemption_approval(p_redemption_id UUID, p_tenant_id UUID)
RETURNS TABLE(success BOOLEAN, message TEXT)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_redemption RECORD;
  v_reward_name TEXT;
  v_current_points INTEGER;
  v_new_balance INTEGER;
BEGIN
  SELECT * INTO v_redemption FROM loyalty_redemptions WHERE id = p_redemption_id AND tenant_id = p_tenant_id;
  IF NOT FOUND THEN RETURN QUERY SELECT false, 'Redemption not found'; RETURN; END IF;
  IF v_redemption.status != 'pending' THEN RETURN QUERY SELECT false, 'Redemption already processed'; RETURN; END IF;

  SELECT name INTO v_reward_name FROM loyalty_rewards WHERE id = v_redemption.reward_id;
  IF v_reward_name IS NULL THEN v_reward_name := 'Unknown reward'; END IF;

  SELECT loyalty_points INTO v_current_points FROM profiles WHERE id = v_redemption.profile_id;
  IF v_current_points IS NULL THEN RETURN QUERY SELECT false, 'Profile not found'; RETURN; END IF;
  IF v_current_points < v_redemption.cost_points THEN
    UPDATE loyalty_redemptions SET status = 'rejected', approval_status = 'rejected', approved_at = NOW() WHERE id = p_redemption_id;
    RETURN QUERY SELECT false, 'Insufficient points balance';
    RETURN;
  END IF;

  v_new_balance := v_current_points - v_redemption.cost_points;

  UPDATE profiles SET loyalty_points = v_new_balance WHERE id = v_redemption.profile_id;

  INSERT INTO loyalty_ledger (tenant_id, profile_id, kind, points, reason, status, balance_after, reference_type, reference_id)
  VALUES (
    p_tenant_id,
    v_redemption.profile_id,
    'burn',
    -v_redemption.cost_points,
    'Redeemed: ' || v_reward_name,
    'posted',
    v_new_balance,
    'redemption',
    p_redemption_id
  );

  UPDATE loyalty_redemptions
    SET status = 'approved', approval_status = 'approved', approved_at = NOW()
    WHERE id = p_redemption_id;

  -- Re-evaluate tier after points deduction
  PERFORM reevaluate_member_tier(v_redemption.profile_id, p_tenant_id);

  RETURN QUERY SELECT true, 'Redemption approved and points deducted';
END;
$$;

-- 2. Points expiry function for scheduled edge function
CREATE OR REPLACE FUNCTION expire_loyalty_points(p_batch_size INTEGER DEFAULT 100)
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_expired_count INTEGER := 0;
  v_row RECORD;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  FOR v_row IN
    SELECT l.id, l.tenant_id, l.profile_id, l.points, l.created_at,
           p.expiry_rule, p.expiry_months
    FROM loyalty_ledger l
    JOIN loyalty_programs p ON p.tenant_id = l.tenant_id
    WHERE l.kind = 'earn'
      AND l.status = 'posted'
      AND l.expiry_date IS NOT NULL
      AND l.expiry_date <= v_now
      AND NOT EXISTS (
        SELECT 1 FROM loyalty_ledger e
        WHERE e.reference_type = 'expiry'
          AND e.reference_id = l.id::text
      )
    LIMIT p_batch_size
  LOOP
    INSERT INTO loyalty_ledger (tenant_id, profile_id, kind, points, reason, status, balance_after, reference_type, reference_id)
    VALUES (
      v_row.tenant_id,
      v_row.profile_id,
      'expire',
      -v_row.points,
      'Points expired',
      'posted',
      GREATEST(0, COALESCE((SELECT loyalty_points FROM profiles WHERE id = v_row.profile_id), 0) - v_row.points),
      'expiry',
      v_row.id::text
    );

    UPDATE profiles
      SET loyalty_points = GREATEST(0, loyalty_points - v_row.points)
      WHERE id = v_row.profile_id;

    v_expired_count := v_expired_count + 1;
  END LOOP;

  RETURN v_expired_count;
END;
$$;

-- 3. Add expiry_date column to loyalty_ledger if not exists
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'loyalty_ledger' AND column_name = 'expiry_date') THEN
    ALTER TABLE loyalty_ledger ADD COLUMN expiry_date TIMESTAMPTZ;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'loyalty_ledger' AND column_name = 'reference_type') THEN
    ALTER TABLE loyalty_ledger ADD COLUMN reference_type TEXT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'loyalty_ledger' AND column_name = 'reference_id') THEN
    ALTER TABLE loyalty_ledger ADD COLUMN reference_id TEXT;
  END IF;
END $$;

-- 4. Add expiry_rule and expiry_months to loyalty_programs if not exists
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'loyalty_programs' AND column_name = 'expiry_rule') THEN
    ALTER TABLE loyalty_programs ADD COLUMN expiry_rule TEXT DEFAULT 'rolling';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'loyalty_programs' AND column_name = 'expiry_months') THEN
    ALTER TABLE loyalty_programs ADD COLUMN expiry_months INTEGER DEFAULT 12;
  END IF;
END $$;

-- 5. Auto-set expiry_date on earn transactions based on program config
CREATE OR REPLACE FUNCTION set_earn_expiry_date()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rule TEXT;
  v_months INTEGER;
BEGIN
  IF NEW.kind != 'earn' OR NEW.expiry_date IS NOT NULL THEN RETURN NEW; END IF;

  SELECT expiry_rule, expiry_months INTO v_rule, v_months
    FROM loyalty_programs WHERE tenant_id = NEW.tenant_id LIMIT 1;

  IF v_rule = 'rolling' AND v_months IS NOT NULL THEN
    NEW.expiry_date := NOW() + (v_months || ' months')::INTERVAL;
  ELSIF v_rule = 'fixed_end_of_year' THEN
    NEW.expiry_date := DATE_TRUNC('year', NOW()) + INTERVAL '1 year' - INTERVAL '1 day';
  ELSIF v_rule = 'never' THEN
    NEW.expiry_date := NULL;
  ELSIF v_months IS NOT NULL THEN
    NEW.expiry_date := NOW() + (v_months || ' months')::INTERVAL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_earn_expiry_trigger ON loyalty_ledger;
CREATE TRIGGER set_earn_expiry_trigger
  BEFORE INSERT ON loyalty_ledger
  FOR EACH ROW
  WHEN (NEW.kind = 'earn')
  EXECUTE FUNCTION set_earn_expiry_date();
