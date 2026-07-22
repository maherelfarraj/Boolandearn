CREATE OR REPLACE FUNCTION play_loyalty_game(
  p_game_campaign_id UUID,
  p_profile_id UUID
)
RETURNS TABLE(
  success BOOLEAN,
  prize_id UUID,
  prize_name TEXT,
  prize_points INTEGER,
  prize_is_win BOOLEAN,
  points_awarded INTEGER,
  plays_remaining INTEGER,
  error_message TEXT
)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_campaign RECORD;
  v_prizes JSONB;
  v_total_weight NUMERIC := 0;
  v_random NUMERIC;
  v_won_prize RECORD;
  v_current_points INTEGER;
  v_new_balance INTEGER;
  v_play_count INTEGER;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  SELECT * INTO v_campaign FROM loyalty_game_campaigns WHERE id = p_game_campaign_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::UUID, NULL::TEXT, NULL::INTEGER, NULL::BOOLEAN, NULL::INTEGER, NULL::INTEGER, 'game_not_found';
    RETURN;
  END IF;

  IF NOT v_campaign.is_active OR v_campaign.status != 'active' THEN
    RETURN QUERY SELECT false, NULL::UUID, NULL::TEXT, NULL::INTEGER, NULL::BOOLEAN, NULL::INTEGER, NULL::INTEGER, 'game_inactive';
    RETURN;
  END IF;

  IF v_campaign.start_date IS NOT NULL AND v_campaign.end_date IS NOT NULL THEN
    IF v_now < v_campaign.start_date OR v_now > v_campaign.end_date THEN
      RETURN QUERY SELECT false, NULL::UUID, NULL::TEXT, NULL::INTEGER, NULL::BOOLEAN, NULL::INTEGER, NULL::INTEGER, 'game_not_in_date_range';
      RETURN;
    END IF;
  END IF;

  IF v_campaign.max_plays IS NOT NULL THEN
    SELECT count(*) INTO v_play_count FROM loyalty_game_plays
      WHERE game_campaign_id = p_game_campaign_id AND profile_id = p_profile_id;
    IF v_play_count >= v_campaign.max_plays THEN
      RETURN QUERY SELECT false, NULL::UUID, NULL::TEXT, NULL::INTEGER, NULL::BOOLEAN, NULL::INTEGER, 0, 'max_plays_reached';
      RETURN;
    END IF;
  END IF;

  SELECT jsonb_agg(to_jsonb(p)) INTO v_prizes FROM loyalty_game_prizes p
    WHERE p.game_campaign_id = p_game_campaign_id;
  IF v_prizes IS NULL OR jsonb_array_length(v_prizes) = 0 THEN
    RETURN QUERY SELECT false, NULL::UUID, NULL::TEXT, NULL::INTEGER, NULL::BOOLEAN, NULL::INTEGER, NULL::INTEGER, 'no_prizes_configured';
    RETURN;
  END IF;

  -- Weighted random selection
  SELECT sum((p->>'weight')::NUMERIC) INTO v_total_weight FROM jsonb_array_elements(v_prizes) AS p;
  v_random := random() * v_total_weight;
  FOR i IN 0..jsonb_array_length(v_prizes) - 1 LOOP
    v_random := v_random - (v_prizes[i]->>'weight')::NUMERIC;
    IF v_random <= 0 THEN
      SELECT (v_prizes[i]->>'id')::UUID, (v_prizes[i]->>'name')::TEXT, (v_prizes[i]->>'points')::INTEGER, (v_prizes[i]->>'is_win')::BOOLEAN
        INTO v_won_prize.id, v_won_prize.name, v_won_prize.points, v_won_prize.is_win;
      EXIT;
    END IF;
  END LOOP;

  IF v_won_prize.id IS NULL THEN
    SELECT (v_prizes[0]->>'id')::UUID, (v_prizes[0]->>'name')::TEXT, (v_prizes[0]->>'points')::INTEGER, (v_prizes[0]->>'is_win')::BOOLEAN
      INTO v_won_prize.id, v_won_prize.name, v_won_prize.points, v_won_prize.is_win;
  END IF;

  -- Record the play
  INSERT INTO loyalty_game_plays (game_campaign_id, profile_id, prize_id, tenant_id, won_points, played_at)
    VALUES (p_game_campaign_id, p_profile_id, v_won_prize.id, v_campaign.tenant_id, v_won_prize.points, v_now);

  -- Award points atomically
  IF v_won_prize.points > 0 THEN
    SELECT loyalty_points INTO v_current_points FROM profiles WHERE id = p_profile_id;
    v_new_balance := COALESCE(v_current_points, 0) + v_won_prize.points;

    UPDATE profiles SET loyalty_points = v_new_balance WHERE id = p_profile_id;

    INSERT INTO loyalty_ledger (tenant_id, profile_id, kind, points, reason, status, balance_after, reference_type, reference_id)
      VALUES (v_campaign.tenant_id, p_profile_id, 'earn', v_won_prize.points, 'Game prize: ' || v_won_prize.name, 'posted', v_new_balance, 'game_play', p_game_campaign_id);
  END IF;

  -- Compute plays remaining
  IF v_campaign.max_plays IS NOT NULL THEN
    SELECT count(*) INTO v_play_count FROM loyalty_game_plays
      WHERE game_campaign_id = p_game_campaign_id AND profile_id = p_profile_id;
    RETURN QUERY SELECT true, v_won_prize.id, v_won_prize.name, v_won_prize.points, v_won_prize.is_win, v_won_prize.points, v_campaign.max_plays - v_play_count, NULL::TEXT;
  ELSE
    RETURN QUERY SELECT true, v_won_prize.id, v_won_prize.name, v_won_prize.points, v_won_prize.is_win, v_won_prize.points, NULL::INTEGER, NULL::TEXT;
  END IF;
END;
$$;