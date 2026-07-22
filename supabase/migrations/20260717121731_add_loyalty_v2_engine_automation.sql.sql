-- ============================================================
-- Loyalty v2 Engine Automation
-- Tier re-evaluation, challenge progress, streaks, transfers,
-- badge auto-awarding, fraud detection, referral tracking
-- ============================================================

-- 1. Auto tier upgrade/downgrade on points change
CREATE OR REPLACE FUNCTION reevaluate_member_tier(p_profile_id UUID, p_tenant_id UUID)
RETURNS TABLE(new_tier_id UUID, new_tier_name TEXT, upgraded BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_points INTEGER;
  v_tiers RECORD;
  v_current_tier UUID;
  v_new_tier UUID;
  v_new_tier_name TEXT;
  v_upgraded BOOLEAN := false;
BEGIN
  SELECT loyalty_points INTO v_points FROM profiles WHERE id = p_profile_id;
  SELECT tier_id INTO v_current_tier FROM loyalty_member_tiers WHERE profile_id = p_profile_id AND tenant_id = p_tenant_id;

  SELECT id, name INTO v_new_tier, v_new_tier_name
  FROM loyalty_tiers
  WHERE tenant_id = p_tenant_id AND min_points <= v_points
  ORDER BY min_points DESC
  LIMIT 1;

  IF v_new_tier IS NULL THEN
    SELECT id, name INTO v_new_tier, v_new_tier_name
    FROM loyalty_tiers WHERE tenant_id = p_tenant_id ORDER BY min_points ASC LIMIT 1;
  END IF;

  IF v_new_tier IS NOT NULL AND (v_current_tier IS NULL OR v_new_tier != v_current_tier) THEN
    SELECT min_points > COALESCE((SELECT min_points FROM loyalty_tiers WHERE id = v_current_tier), 0)
      INTO v_upgraded FROM loyalty_tiers WHERE id = v_new_tier;

    INSERT INTO loyalty_member_tiers (profile_id, tenant_id, tier_id, qualified_at)
    VALUES (p_profile_id, p_tenant_id, v_new_tier, NOW())
    ON CONFLICT (profile_id, tenant_id) DO UPDATE SET tier_id = excluded.tier_id, qualified_at = excluded.qualified_at;

    INSERT INTO loyalty_audit_logs (tenant_id, profile_id, action, entity_type, entity_id, after_data)
    VALUES (p_tenant_id, p_profile_id,
      CASE WHEN v_upgraded THEN 'tier.upgraded' ELSE 'tier.downgraded' END,
      'tier', v_new_tier,
      jsonb_build_object('new_tier', v_new_tier_name, 'old_tier_id', v_current_tier));
  END IF;

  RETURN QUERY SELECT v_new_tier, v_new_tier_name, v_upgraded;
END;
$$;

-- 2. Challenge progress increment on booking completion
CREATE OR REPLACE FUNCTION increment_challenge_progress(p_profile_id UUID, p_tenant_id UUID, p_booking_id UUID, p_service_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ch RECORD;
  v_target INTEGER;
  v_new_progress INTEGER;
  v_completed BOOLEAN;
BEGIN
  FOR ch IN
    SELECT c.id, c.name, c.bonus_points, c.target_visits, c.target_spend,
           c.challenge_type, c.start_date, c.end_date
    FROM loyalty_challenges c
    WHERE c.tenant_id = p_tenant_id
      AND c.is_active = true
      AND c.status = 'active'
      AND NOW() BETWEEN c.start_date AND c.end_date
  LOOP
    v_target := COALESCE(ch.target_visits, 1);

    INSERT INTO loyalty_challenge_progress (profile_id, challenge_id, progress, target, is_completed)
    VALUES (p_profile_id, ch.id, 1, v_target, false)
    ON CONFLICT (profile_id, challenge_id) DO UPDATE
      SET progress = loyalty_challenge_progress.progress + 1;

    SELECT progress >= target INTO v_completed FROM loyalty_challenge_progress
      WHERE profile_id = p_profile_id AND challenge_id = ch.id;

    IF v_completed THEN
      UPDATE loyalty_challenge_progress SET is_completed = true, completed_at = NOW()
        WHERE profile_id = p_profile_id AND challenge_id = ch.id;

      INSERT INTO loyalty_ledger (tenant_id, profile_id, booking_id, kind, points, reason, status, balance_after)
      SELECT p_tenant_id, p_profile_id, p_booking_id, 'earn', ch.bonus_points,
        'Challenge completed: ' || ch.name, 'posted',
        COALESCE((SELECT loyalty_points FROM profiles WHERE id = p_profile_id), 0) + ch.bonus_points;

      UPDATE profiles SET loyalty_points = loyalty_points + ch.bonus_points WHERE id = p_profile_id;
    END IF;
  END LOOP;
END;
$$;

-- 3. Streak calculation + award
CREATE OR REPLACE FUNCTION evaluate_streaks(p_profile_id UUID, p_tenant_id UUID)
RETURNS TABLE(streak_id UUID, streak_name TEXT, bonus_awarded INTEGER)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  st RECORD;
  v_count INTEGER;
  v_existing UUID;
BEGIN
  FOR st IN
    SELECT id, name, streak_type, qualifying_periods, min_visits_per_period, bonus_points
    FROM loyalty_streaks
    WHERE tenant_id = p_tenant_id AND is_active = true
  LOOP
    SELECT count(*) INTO v_count
    FROM bookings b
    WHERE b.customer_id = p_profile_id
      AND b.status = 'completed'
      AND b.booking_date >= NOW() - (st.qualifying_periods * INTERVAL '1 day');

    IF v_count >= st.min_visits_per_period THEN
      SELECT id INTO v_existing FROM loyalty_member_streaks
        WHERE profile_id = p_profile_id AND streak_id = st.id AND streak_type = st.streak_type;

      IF v_existing IS NULL THEN
        INSERT INTO loyalty_member_streaks (profile_id, tenant_id, streak_id, streak_type, current_count, longest_count, last_visit_at, status)
        VALUES (p_profile_id, p_tenant_id, st.id, st.streak_type, v_count, v_count, NOW(), 'active')
        ON CONFLICT (profile_id, streak_id) DO UPDATE
          SET current_count = excluded.current_count, last_visit_at = NOW(), status = 'active';

        INSERT INTO loyalty_ledger (tenant_id, profile_id, kind, points, reason, status, balance_after)
        SELECT p_tenant_id, p_profile_id, 'earn', st.bonus_points,
          'Streak bonus: ' || st.name, 'posted',
          COALESCE((SELECT loyalty_points FROM profiles WHERE id = p_profile_id), 0) + st.bonus_points;

        UPDATE profiles SET loyalty_points = loyalty_points + st.bonus_points WHERE id = p_profile_id;

        RETURN QUERY SELECT st.id, st.name, st.bonus_points;
      ELSE
        UPDATE loyalty_member_streaks
          SET current_count = current_count + 1, longest_count = GREATEST(longest_count, current_count + 1), last_visit_at = NOW()
          WHERE profile_id = p_profile_id AND streak_id = st.id;
      END IF;
    END IF;
  END LOOP;
END;
$$;

-- 4. Point transfer execution on approval
CREATE OR REPLACE FUNCTION execute_point_transfer(p_transfer_id UUID)
RETURNS TABLE(success BOOLEAN, message TEXT)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_transfer RECORD;
  v_fee INTEGER;
  v_sender_bal INTEGER;
  v_recipient_bal INTEGER;
BEGIN
  SELECT * INTO v_transfer FROM loyalty_point_transfers WHERE id = p_transfer_id;
  IF NOT FOUND THEN RETURN QUERY SELECT false, 'Transfer not found'; RETURN; END IF;
  IF v_transfer.status != 'pending' THEN RETURN QUERY SELECT false, 'Transfer already processed'; RETURN; END IF;

  v_fee := LEAST(v_transfer.points * COALESCE(v_transfer.transfer_fee_pct, 0) / 100, v_transfer.points);
  v_sender_bal := COALESCE((SELECT loyalty_points FROM profiles WHERE id = v_transfer.sender_id), 0);
  v_recipient_bal := COALESCE((SELECT loyalty_points FROM profiles WHERE id = v_transfer.recipient_id), 0);

  IF v_sender_bal < v_transfer.points THEN
    UPDATE loyalty_point_transfers SET status = 'rejected', processed_at = NOW() WHERE id = p_transfer_id;
    RETURN QUERY SELECT false, 'Insufficient balance';
    RETURN;
  END IF;

  UPDATE profiles SET loyalty_points = loyalty_points - v_transfer.points WHERE id = v_transfer.sender_id;
  UPDATE profiles SET loyalty_points = loyalty_points + (v_transfer.points - v_fee) WHERE id = v_transfer.recipient_id;

  INSERT INTO loyalty_ledger (tenant_id, profile_id, kind, points, reason, status, balance_after)
  VALUES (v_transfer.tenant_id, v_transfer.sender_id, 'transfer_out', -v_transfer.points, 'Transfer to another member', 'posted', v_sender_bal - v_transfer.points);

  INSERT INTO loyalty_ledger (tenant_id, profile_id, kind, points, reason, status, balance_after)
  VALUES (v_transfer.tenant_id, v_transfer.recipient_id, 'transfer_in', v_transfer.points - v_fee, 'Transfer from another member', 'posted', v_recipient_bal + (v_transfer.points - v_fee));

  UPDATE loyalty_point_transfers SET status = 'completed', processed_at = NOW(), fee_charged = v_fee WHERE id = p_transfer_id;

  RETURN QUERY SELECT true, 'Transfer completed';
END;
$$;

-- 5. Badge auto-awarding based on qualification conditions
CREATE OR REPLACE FUNCTION evaluate_badges(p_profile_id UUID, p_tenant_id UUID, p_event_type TEXT, p_event_data JSONB DEFAULT NULL)
RETURNS TABLE(badge_id UUID, badge_name TEXT, bonus_awarded INTEGER)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b RECORD;
  v_existing UUID;
  v_visit_count INTEGER;
  v_total_spend NUMERIC;
  v_points INTEGER;
BEGIN
  SELECT count(*) INTO v_visit_count
    FROM bookings WHERE customer_id = p_profile_id AND status = 'completed' AND tenant_id = p_tenant_id;

  SELECT COALESCE(SUM(total_price), 0) INTO v_total_spend
    FROM bookings WHERE customer_id = p_profile_id AND status = 'completed' AND tenant_id = p_tenant_id;

  SELECT loyalty_points INTO v_points FROM profiles WHERE id = p_profile_id;

  FOR b IN
    SELECT id, name, bonus_points, qualification_condition, is_repeatable
    FROM loyalty_badges
    WHERE tenant_id = p_tenant_id AND is_active = true AND is_hidden = false
  LOOP
    SELECT id INTO v_existing FROM loyalty_member_badges
      WHERE profile_id = p_profile_id AND badge_id = b.id;

    IF v_existing IS NOT NULL AND NOT b.is_repeatable THEN CONTINUE; END IF;

    IF b.qualification_condition = 'first_visit' AND v_visit_count >= 1
    OR b.qualification_condition = 'ten_visits' AND v_visit_count >= 10
    OR b.qualification_condition = 'fifty_visits' AND v_visit_count >= 50
    OR b.qualification_condition = 'hundred_visits' AND v_visit_count >= 100
    OR b.qualification_condition = 'spend_100' AND v_total_spend >= 100
    OR b.qualification_condition = 'spend_500' AND v_total_spend >= 500
    OR b.qualification_condition = 'spend_1000' AND v_total_spend >= 1000
    OR b.qualification_condition = 'points_1000' AND v_points >= 1000
    OR b.qualification_condition = 'points_5000' AND v_points >= 5000
    THEN
      INSERT INTO loyalty_member_badges (profile_id, tenant_id, badge_id, awarded_at)
      VALUES (p_profile_id, p_tenant_id, b.id, NOW())
      ON CONFLICT DO NOTHING;

      IF b.bonus_points > 0 THEN
        INSERT INTO loyalty_ledger (tenant_id, profile_id, kind, points, reason, status, balance_after)
        SELECT p_tenant_id, p_profile_id, 'earn', b.bonus_points,
          'Badge earned: ' || b.name, 'posted',
          COALESCE((SELECT loyalty_points FROM profiles WHERE id = p_profile_id), 0) + b.bonus_points;

        UPDATE profiles SET loyalty_points = loyalty_points + b.bonus_points WHERE id = p_profile_id;
      END IF;

      RETURN QUERY SELECT b.id, b.name, b.bonus_points;
    END IF;
  END LOOP;
END;
$$;

-- 6. Fraud detection trigger on rapid point accumulation
CREATE OR REPLACE FUNCTION check_loyalty_fraud()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recent_count INTEGER;
  v_tenant_id UUID;
BEGIN
  v_tenant_id := NEW.tenant_id;

  SELECT count(*) INTO v_recent_count
    FROM loyalty_ledger
    WHERE profile_id = NEW.profile_id
      AND kind = 'earn'
      AND created_at > NOW() - INTERVAL '1 hour';

  IF v_recent_count > 10 THEN
    INSERT INTO loyalty_fraud_flags (tenant_id, profile_id, risk_status, rule_triggered, description, flagged_at)
    VALUES (v_tenant_id, NEW.profile_id, 'pending', 'rapid_earn', 'More than 10 earn transactions in 1 hour', NOW())
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS loyalty_fraud_detection ON loyalty_ledger;
CREATE TRIGGER loyalty_fraud_detection
  AFTER INSERT ON loyalty_ledger
  FOR EACH ROW
  WHEN (NEW.kind = 'earn')
  EXECUTE FUNCTION check_loyalty_fraud();

-- 7. Referral code generation
CREATE OR REPLACE FUNCTION generate_referral_code(p_profile_id UUID, p_tenant_id UUID)
RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code TEXT;
  v_existing TEXT;
BEGIN
  SELECT referral_code INTO v_existing FROM profiles WHERE id = p_profile_id;
  IF v_existing IS NOT NULL THEN RETURN v_existing; END IF;

  v_code := upper(substring(MD5(p_profile_id::text || NOW()::text), 1, 8));

  UPDATE profiles SET referral_code = v_code WHERE id = p_profile_id;
  RETURN v_code;
END;
$$;

-- 8. Referral reward on first booking by referred customer
CREATE OR REPLACE FUNCTION award_referral_bonus(p_referred_id UUID, p_tenant_id UUID, p_booking_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_referrer_id UUID;
  v_referrer_bonus INTEGER;
  v_referred_bonus INTEGER;
  v_program_id UUID;
BEGIN
  SELECT referred_by INTO v_referrer_id FROM profiles WHERE id = p_referred_id;
  IF v_referrer_id IS NULL THEN RETURN; END IF;

  SELECT id, referral_bonus_points INTO v_program_id, v_referrer_bonus
    FROM loyalty_programs WHERE tenant_id = p_tenant_id LIMIT 1;

  v_referred_bonus := COALESCE(v_referrer_bonus / 2, 0);

  IF v_referrer_bonus > 0 THEN
    INSERT INTO loyalty_ledger (tenant_id, profile_id, booking_id, kind, points, reason, status, balance_after)
    SELECT p_tenant_id, v_referrer_id, p_booking_id, 'earn', v_referrer_bonus,
      'Referral bonus: friend made first booking', 'posted',
      COALESCE((SELECT loyalty_points FROM profiles WHERE id = v_referrer_id), 0) + v_referrer_bonus;

    UPDATE profiles SET loyalty_points = loyalty_points + v_referrer_bonus WHERE id = v_referrer_id;
  END IF;

  IF v_referred_bonus > 0 THEN
    INSERT INTO loyalty_ledger (tenant_id, profile_id, booking_id, kind, points, reason, status, balance_after)
    SELECT p_tenant_id, p_referred_id, p_booking_id, 'earn', v_referred_bonus,
      'Referral welcome bonus', 'posted',
      COALESCE((SELECT loyalty_points FROM profiles WHERE id = p_referred_id), 0) + v_referred_bonus;

    UPDATE profiles SET loyalty_points = loyalty_points + v_referred_bonus WHERE id = p_referred_id;
  END IF;
END;
$$;

-- 9. Booking completion trigger: run tier, challenge, streak, badge, referral evaluation
CREATE OR REPLACE FUNCTION on_booking_complete_loyalty()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant_id UUID;
BEGIN
  IF NEW.status != 'completed' OR (OLD.status = 'completed') THEN RETURN NEW; END IF;

  SELECT tenant_id INTO v_tenant_id FROM bookings WHERE id = NEW.id;
  IF v_tenant_id IS NULL THEN RETURN NEW; END IF;

  PERFORM reevaluate_member_tier(NEW.customer_id, v_tenant_id);
  PERFORM increment_challenge_progress(NEW.customer_id, v_tenant_id, NEW.id, NEW.service_id);
  PERFORM evaluate_streaks(NEW.customer_id, v_tenant_id);
  PERFORM evaluate_badges(NEW.customer_id, v_tenant_id, 'booking_completed', jsonb_build_object('booking_id', NEW.id));
  PERFORM award_referral_bonus(NEW.customer_id, v_tenant_id, NEW.id);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS booking_complete_loyalty_trigger ON bookings;
CREATE TRIGGER booking_complete_loyalty_trigger
  AFTER UPDATE ON bookings
  FOR EACH ROW
  WHEN (NEW.status = 'completed' AND OLD.status != 'completed')
  EXECUTE FUNCTION on_booking_complete_loyalty();

-- 10. Add referred_by column if not exists
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'referred_by') THEN
    ALTER TABLE profiles ADD COLUMN referred_by UUID REFERENCES profiles(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'profiles' AND column_name = 'referral_code') THEN
    ALTER TABLE profiles ADD COLUMN referral_code TEXT;
  END IF;
END $$;

-- 11. Add referral_bonus_points to loyalty_programs if not exists
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'loyalty_programs' AND column_name = 'referral_bonus_points') THEN
    ALTER TABLE loyalty_programs ADD COLUMN referral_bonus_points INTEGER DEFAULT 100;
  END IF;
END $$;

-- 12. Add loyalty_member_tiers table if not exists
CREATE TABLE IF NOT EXISTS loyalty_member_tiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  tier_id UUID REFERENCES loyalty_tiers(id) ON DELETE SET NULL,
  qualified_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  UNIQUE(profile_id, tenant_id)
);
ALTER TABLE loyalty_member_tiers ENABLE ROW LEVEL SECURITY;

-- 13. Add loyalty_member_streaks table if not exists
CREATE TABLE IF NOT EXISTS loyalty_member_streaks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  streak_id UUID REFERENCES loyalty_streaks(id) ON DELETE CASCADE,
  streak_type TEXT NOT NULL DEFAULT 'visit',
  current_count INTEGER DEFAULT 0,
  longest_count INTEGER DEFAULT 0,
  last_visit_at TIMESTAMPTZ,
  status TEXT DEFAULT 'active',
  UNIQUE(profile_id, streak_id)
);
ALTER TABLE loyalty_member_streaks ENABLE ROW LEVEL SECURITY;

-- RLS policies for member_tiers
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'loyalty_member_tiers' AND policyname = 'select_own_member_tier') THEN
    CREATE POLICY "select_own_member_tier" ON loyalty_member_tiers FOR SELECT TO authenticated USING (auth.uid() = profile_id OR tenant_id IN (SELECT tm.tenant_id FROM tenant_memberships tm WHERE tm.profile_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'loyalty_member_tiers' AND policyname = 'insert_own_member_tier') THEN
    CREATE POLICY "insert_own_member_tier" ON loyalty_member_tiers FOR INSERT TO authenticated WITH CHECK (auth.uid() = profile_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'loyalty_member_tiers' AND policyname = 'update_tenant_member_tier') THEN
    CREATE POLICY "update_tenant_member_tier" ON loyalty_member_tiers FOR UPDATE TO authenticated USING (tenant_id IN (SELECT tm.tenant_id FROM tenant_memberships tm WHERE tm.profile_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'loyalty_member_tiers' AND policyname = 'delete_tenant_member_tier') THEN
    CREATE POLICY "delete_tenant_member_tier" ON loyalty_member_tiers FOR DELETE TO authenticated USING (tenant_id IN (SELECT tm.tenant_id FROM tenant_memberships tm WHERE tm.profile_id = auth.uid()));
  END IF;
END $$;

-- RLS policies for member_streaks
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'loyalty_member_streaks' AND policyname = 'select_own_member_streak') THEN
    CREATE POLICY "select_own_member_streak" ON loyalty_member_streaks FOR SELECT TO authenticated USING (auth.uid() = profile_id OR tenant_id IN (SELECT tm.tenant_id FROM tenant_memberships tm WHERE tm.profile_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'loyalty_member_streaks' AND policyname = 'insert_own_member_streak') THEN
    CREATE POLICY "insert_own_member_streak" ON loyalty_member_streaks FOR INSERT TO authenticated WITH CHECK (auth.uid() = profile_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'loyalty_member_streaks' AND policyname = 'update_tenant_member_streak') THEN
    CREATE POLICY "update_tenant_member_streak" ON loyalty_member_streaks FOR UPDATE TO authenticated USING (tenant_id IN (SELECT tm.tenant_id FROM tenant_memberships tm WHERE tm.profile_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'loyalty_member_streaks' AND policyname = 'delete_tenant_member_streak') THEN
    CREATE POLICY "delete_tenant_member_streak" ON loyalty_member_streaks FOR DELETE TO authenticated USING (tenant_id IN (SELECT tm.tenant_id FROM tenant_memberships tm WHERE tm.profile_id = auth.uid()));
  END IF;
END $$;
