/*
# Align staff_commissions_ledger.rate_type with commission_rules ('fixed', not 'flat').
*/

ALTER TABLE public.staff_commissions_ledger
  DROP CONSTRAINT IF EXISTS staff_commissions_ledger_rate_type_check;

ALTER TABLE public.staff_commissions_ledger
  ALTER COLUMN rate_type SET DEFAULT 'fixed',
  ADD CONSTRAINT staff_commissions_ledger_rate_type_check
    CHECK (rate_type IN ('percent','fixed'));

CREATE OR REPLACE FUNCTION public.accrue_pos_order_commissions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  itm RECORD;
  rule RECORD;
  earned numeric(12,2);
  service_lines_total numeric(12,2);
  tip_share numeric(12,2);
BEGIN
  IF NEW.status <> 'paid' OR COALESCE(OLD.status, '') = 'paid' THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(SUM(total), 0) INTO service_lines_total
  FROM public.pos_order_items
  WHERE order_id = NEW.id AND kind = 'service' AND staff_id IS NOT NULL;

  FOR itm IN
    SELECT id, service_id, staff_id, total
    FROM public.pos_order_items
    WHERE order_id = NEW.id AND kind = 'service' AND staff_id IS NOT NULL
  LOOP
    SELECT rate_type, rate_value INTO rule
    FROM public.pick_commission_rule(NEW.tenant_id, itm.staff_id, itm.service_id)
    LIMIT 1;

    IF rule.rate_type IS NOT NULL THEN
      earned := CASE
        WHEN rule.rate_type = 'percent' THEN ROUND((itm.total * rule.rate_value) / 100.0, 2)
        ELSE rule.rate_value
      END;

      IF earned > 0 THEN
        INSERT INTO public.staff_commissions_ledger (
          tenant_id, staff_id, source_type, source_id,
          base_amount, rate_type, rate_value, amount
        ) VALUES (
          NEW.tenant_id, itm.staff_id, 'pos_service', itm.id,
          itm.total, rule.rate_type, rule.rate_value, earned
        );
      END IF;
    END IF;

    IF COALESCE(NEW.tip_total, 0) > 0 AND service_lines_total > 0 THEN
      tip_share := ROUND((itm.total / service_lines_total) * NEW.tip_total, 2);
      IF tip_share > 0 THEN
        INSERT INTO public.staff_commissions_ledger (
          tenant_id, staff_id, source_type, source_id,
          base_amount, rate_type, rate_value, amount, notes
        ) VALUES (
          NEW.tenant_id, itm.staff_id, 'pos_tip', itm.id,
          tip_share, 'fixed', tip_share, tip_share,
          'Tip distributed from order ' || NEW.id
        );
      END IF;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;
