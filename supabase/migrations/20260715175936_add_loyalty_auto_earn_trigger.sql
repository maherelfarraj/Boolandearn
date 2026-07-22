/*
# Auto-earn loyalty points on booking completion

Trigger on bookings status change → 'completed':
- Look up active loyalty_programs for the tenant.
- If found, compute earned points = floor(total_price * points_per_currency) + points_per_visit
  (applying the customer's current tier multiplier).
- Insert an 'earn' row into loyalty_ledger idempotently (skip if a row already
  references_type='booking' + reference_id = booking.id).
*/

CREATE OR REPLACE FUNCTION public.auto_earn_loyalty_on_booking()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  prog record;
  tier_multiplier numeric := 1;
  current_pts integer := 0;
  base_points integer := 0;
  total_points integer := 0;
  existing_id uuid;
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

  SELECT COALESCE(loyalty_points, 0) INTO current_pts FROM public.profiles WHERE id = NEW.user_id;

  SELECT multiplier INTO tier_multiplier FROM public.loyalty_tiers
   WHERE program_id = prog.id AND min_points <= current_pts
   ORDER BY min_points DESC LIMIT 1;
  IF NOT FOUND THEN
    tier_multiplier := 1;
  END IF;

  base_points := FLOOR(COALESCE(NEW.total_price, 0) * prog.points_per_currency) + prog.points_per_visit;
  total_points := FLOOR(base_points * tier_multiplier);

  IF total_points > 0 THEN
    INSERT INTO public.loyalty_ledger (
      tenant_id, profile_id, kind, points, reason, reference_type, reference_id, booking_id
    ) VALUES (
      NEW.tenant_id, NEW.user_id, 'earn', total_points,
      'Points earned on completed booking', 'booking', NEW.id, NEW.id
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