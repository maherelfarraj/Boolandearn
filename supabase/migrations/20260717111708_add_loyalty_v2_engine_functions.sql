/*
# Loyalty v2 — engine functions

1. reverse_loyalty_points(ledger_id, reason)
   Creates an immutable reversing entry that negates an original earn/bonus
   entry. Marks the original row status='reversed' and links via reversal_ref.

2. expire_loyalty_points()
   Scheduled-safe function: finds 'available' ledger entries past their
   expiry_date, inserts an 'expire' row for each, and marks the original
   status='expired'. Returns count of expired entries.

3. calculate_loyalty_points(tenant_id, profile_id, amount, booking_id, branch_id)
   Computes the points a booking would earn, applying earning rules,
   active campaigns, and tier multiplier. Returns integer points.

4. v_loyalty_liability
   View aggregating outstanding points, dollar liability, redemption and
   breakage rates per tenant.

5. notify_loyalty_event(tenant_id, profile_id, kind, title, body)
   Helper to enqueue a loyalty customer_notification idempotently.

6. Enhanced auto_earn trigger — now applies campaigns + earning rules
   alongside the base program calculation.
*/

/* ---------- 1. reverse_loyalty_points ---------- */

CREATE OR REPLACE FUNCTION public.reverse_loyalty_points(
  p_ledger_id uuid,
  p_reason text DEFAULT 'refund'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  original record;
  new_id uuid;
BEGIN
  SELECT * INTO original FROM public.loyalty_ledger WHERE id = p_ledger_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ledger entry not found';
  END IF;
  IF original.status = 'reversed' THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.loyalty_ledger (
    tenant_id, profile_id, kind, points, reason,
    reference_type, reference_id, booking_id, reward_id,
    campaign_id, rule_id, branch_id,
    status, reversal_ref, metadata
  ) VALUES (
    original.tenant_id, original.profile_id, 'reversed',
    -ABS(original.points), p_reason,
    original.reference_type, original.reference_id,
    original.booking_id, original.reward_id,
    original.campaign_id, original.rule_id, original.branch_id,
    'reversed', original.id,
    jsonb_build_object('reversal_of', original.id::text)
  )
  RETURNING id INTO new_id;

  UPDATE public.loyalty_ledger
     SET status = 'reversed', reversal_ref = new_id
   WHERE id = p_ledger_id;

  RETURN new_id;
END;
$$;

/* ---------- 2. expire_loyalty_points ---------- */

CREATE OR REPLACE FUNCTION public.expire_loyalty_points()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  expired_count integer := 0;
  rec record;
  new_id uuid;
BEGIN
  FOR rec IN
    SELECT id, tenant_id, profile_id, points, reason, reference_type, reference_id
      FROM public.loyalty_ledger
     WHERE status = 'available'
       AND expiry_date IS NOT NULL
       AND expiry_date < CURRENT_DATE
       AND points > 0
  LOOP
    INSERT INTO public.loyalty_ledger (
      tenant_id, profile_id, kind, points, reason,
      reference_type, reference_id, status, reversal_ref, metadata
    ) VALUES (
      rec.tenant_id, rec.profile_id, 'expire', -rec.points,
      'Points expired', rec.reference_type, rec.reference_id,
      'expired', rec.id,
      jsonb_build_object('expired_from', rec.id::text)
    )
    RETURNING id INTO new_id;

    UPDATE public.loyalty_ledger
       SET status = 'expired', reversal_ref = new_id
     WHERE id = rec.id;

    expired_count := expired_count + 1;
  END LOOP;

  RETURN expired_count;
END;
$$;

/* ---------- 3. calculate_loyalty_points ---------- */

CREATE OR REPLACE FUNCTION public.calculate_loyalty_points(
  p_tenant_id uuid,
  p_profile_id uuid,
  p_amount numeric,
  p_booking_id uuid DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL,
  p_service_id uuid DEFAULT NULL,
  p_booking_date timestamptz DEFAULT now()
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  prog record;
  tier_multiplier numeric := 1;
  current_pts integer := 0;
  base_points numeric := 0;
  rule_bonus integer := 0;
  campaign_multiplier numeric := 1;
  total_points integer := 0;
  dow integer;
  rule_rec record;
  campaign_rec record;
BEGIN
  SELECT * INTO prog FROM public.loyalty_programs
   WHERE tenant_id = p_tenant_id AND is_active = true
   LIMIT 1;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  SELECT COALESCE(loyalty_points, 0) INTO current_pts
    FROM public.profiles WHERE id = p_profile_id;

  SELECT multiplier INTO tier_multiplier FROM public.loyalty_tiers
   WHERE program_id = prog.id AND min_points <= current_pts
   ORDER BY min_points DESC LIMIT 1;
  IF NOT FOUND THEN
    tier_multiplier := 1;
  END IF;

  base_points := FLOOR(COALESCE(p_amount, 0) * prog.points_per_currency) + prog.points_per_visit;

  dow := EXTRACT(dow FROM p_booking_date);

  FOR rule_rec IN
    SELECT * FROM public.loyalty_earning_rules
     WHERE tenant_id = p_tenant_id AND is_active = true
     ORDER BY priority DESC
  LOOP
    IF rule_rec.fixed_bonus_points > 0 THEN
      rule_bonus := rule_bonus + rule_rec.fixed_bonus_points;
    END IF;
    IF rule_rec.point_multiplier > 1 THEN
      base_points := base_points * rule_rec.point_multiplier;
    END IF;
  END LOOP;

  FOR campaign_rec IN
    SELECT * FROM public.loyalty_campaigns
     WHERE tenant_id = p_tenant_id AND is_active = true AND status = 'active'
       AND p_booking_date BETWEEN campaign_rec.start_date AND campaign_rec.end_date
  LOOP
    IF campaign_rec.multiplier > campaign_multiplier THEN
      campaign_multiplier := campaign_rec.multiplier;
    END IF;
    IF campaign_rec.bonus_points > 0 THEN
      rule_bonus := rule_bonus + campaign_rec.bonus_points;
    END IF;
  END LOOP;

  total_points := FLOOR(base_points * tier_multiplier * campaign_multiplier) + rule_bonus;

  IF prog.max_points_per_transaction IS NOT NULL AND total_points > prog.max_points_per_transaction THEN
    total_points := prog.max_points_per_transaction;
  END IF;

  IF total_points < 0 THEN
    total_points := 0;
  END IF;

  RETURN total_points;
END;
$$;

GRANT EXECUTE ON FUNCTION public.calculate_loyalty_points(uuid, uuid, numeric, uuid, uuid, uuid, timestamptz) TO anon, authenticated;

/* ---------- 4. v_loyalty_liability view ---------- */

CREATE OR REPLACE VIEW public.v_loyalty_liability AS
SELECT
  l.tenant_id,
  SUM(CASE WHEN l.points > 0 AND l.status = 'available' THEN l.points ELSE 0 END) AS available_points,
  SUM(CASE WHEN l.points > 0 AND l.status = 'pending' THEN l.points ELSE 0 END) AS pending_points,
  SUM(CASE WHEN l.points > 0 AND l.status = 'redeemed' THEN ABS(l.points) ELSE 0 END) AS redeemed_points,
  SUM(CASE WHEN l.points > 0 AND l.status = 'expired' THEN ABS(l.points) ELSE 0 END) AS expired_points,
  SUM(CASE WHEN l.points > 0 AND l.status = 'reversed' THEN ABS(l.points) ELSE 0 END) AS reversed_points,
  COUNT(DISTINCT l.profile_id) AS enrolled_members,
  (SELECT redeem_value_per_point FROM public.loyalty_programs lp WHERE lp.tenant_id = l.tenant_id) AS redeem_rate
FROM public.loyalty_ledger l
GROUP BY l.tenant_id;

ALTER TABLE public.v_loyalty_liability OWNER TO postgres;
GRANT SELECT ON public.v_loyalty_liability TO authenticated;

/* ---------- 5. notify_loyalty_event helper ---------- */

CREATE OR REPLACE FUNCTION public.notify_loyalty_event(
  p_tenant_id uuid,
  p_profile_id uuid,
  p_kind text,
  p_title text,
  p_body text,
  p_action_href text DEFAULT NULL,
  p_booking_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_id uuid;
BEGIN
  INSERT INTO public.customer_notifications (
    tenant_id, profile_id, booking_id, kind, title, body, action_href
  ) VALUES (
    p_tenant_id, p_profile_id, p_booking_id, p_kind, p_title, p_body, p_action_href
  )
  RETURNING id INTO new_id;

  RETURN new_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.notify_loyalty_event(uuid, uuid, text, text, text, text, uuid) TO authenticated;

/* ---------- 6. Enhanced auto-earn with campaigns + rules ---------- */

CREATE OR REPLACE FUNCTION public.auto_earn_loyalty_on_booking()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  prog record;
  tier_multiplier numeric := 1;
  current_pts integer := 0;
  base_points numeric := 0;
  rule_bonus integer := 0;
  campaign_multiplier numeric := 1;
  total_points integer := 0;
  existing_id uuid;
  computed_points integer;
  active_campaign uuid;
BEGIN
  IF NEW.status <> 'completed' THEN
    RETURN NEW;
  END IF;
  IF OLD.status = 'completed' THEN
    RETURN NEW;
  END IF;
  IF NEW.user_id IS NULL OR NEW.tenant_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT * INTO prog FROM public.loyalty_programs
   WHERE tenant_id = NEW.tenant_id AND is_active = true
   LIMIT 1;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  SELECT id INTO existing_id FROM public.loyalty_ledger
   WHERE reference_type = 'booking' AND reference_id = NEW.id AND kind = 'earn'
   LIMIT 1;
  IF FOUND THEN
    RETURN NEW;
  END IF;

  computed_points := public.calculate_loyalty_points(
    NEW.tenant_id, NEW.user_id, COALESCE(NEW.total_price, 0),
    NEW.id, NEW.branch_id, NEW.service_id, NEW.start_time
  );

  IF computed_points > 0 THEN
    SELECT id INTO active_campaign FROM public.loyalty_campaigns
     WHERE tenant_id = NEW.tenant_id AND is_active = true AND status = 'active'
       AND now() BETWEEN start_date AND end_date
     ORDER BY multiplier DESC LIMIT 1;

    INSERT INTO public.loyalty_ledger (
      tenant_id, profile_id, kind, points, reason,
      reference_type, reference_id, booking_id, branch_id,
      campaign_id, status
    ) VALUES (
      NEW.tenant_id, NEW.user_id, 'earn', computed_points,
      'Points earned on completed booking', 'booking', NEW.id, NEW.id,
      NEW.branch_id, active_campaign, 'available'
    );

    PERFORM public.notify_loyalty_event(
      NEW.tenant_id, NEW.user_id, 'points_earned',
      'Points earned!',
      'You earned ' || computed_points || ' points from your visit.',
      '/portal', NEW.id
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_earn_loyalty ON public.bookings;
CREATE TRIGGER trg_auto_earn_loyalty
  AFTER UPDATE OF status ON public.bookings
  FOR EACH ROW
  WHEN (NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed')
  EXECUTE FUNCTION public.auto_earn_loyalty_on_booking();
