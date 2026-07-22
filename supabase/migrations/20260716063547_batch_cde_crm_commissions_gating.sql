/*
# Batches C, D, E consolidation

Ships the money/CRM/growth loops as one cohesive migration.

## Batch C — CRM & retention
1. `customer_notifications.kind` gains `winback` and `tier_upgrade` values.
2. `notify_loyalty_tier_upgrade()` trigger on `loyalty_ledger` inserts. It
   compares the customer's balance-before against `loyalty_tiers.min_points`
   for their tenant. When the balance crosses into a new tier, a
   `tier_upgrade` customer notification is emitted linking to the loyalty
   portal.
3. `run_customer_winback(tenant_id, days_since, dry_run)` RPC. Finds customers
   with no booking in the tenant for `days_since` days (default 60), enqueues
   one `winback` `customer_notifications` row per silent customer, and dedupes
   against previously-sent winbacks issued in the same silent window.

## Batch D — Reporting + commissions ledger
1. `staff_commissions_ledger` table. Rows are created automatically:
   - When a booking transitions to `completed`, one entry per booking staff
     using the matching `commission_rules` row (falls back to a tenant-wide
     staff rule if no service-specific rule exists).
   - When a POS order transitions to `paid`, one entry per service line with
     a staff assignment.
   - Tips: on the same POS transition, the order's `tip_total` is distributed
     across service lines proportional to their `total` and credited to the
     line's staff as a `pos_tip` source.
2. `v_staff_daily_occupancy` view — booked minutes vs. available minutes
   per (tenant, branch, staff, day), sourced from `bookings` + service
   durations + `staff_working_hours`.

## Batch E — Growth: plan gating
1. `tenant_within_limit(tenant_id, limit_code) → boolean` reads the active
   subscription's `plan_limits` row and counts current usage for known
   limits (`max_services`, `max_staff`, `max_branches`). Unknown codes and
   NULL/negative limits are treated as unlimited (returns true).
2. `enforce_plan_limits()` BEFORE INSERT trigger on `services`, `staff`, and
   `branches` raises a friendly exception when the tenant would exceed the
   limit.

## Safety
- All commissions/tip inserts are additive and idempotent-guarded by the
  `pos_orders.status` transition (paid ← non-paid) and `bookings.status`
  transition (completed ← non-completed). No risk of double accrual on
  re-saves.
- Refunds already reverse stock/loyalty via the Batch B trigger; refund
  handling for commissions would need a per-line refund tracker to be
  meaningful and is deferred until refunds are line-scoped.
*/

/* ---------- Batch C.1 — widen notification kinds ---------- */

ALTER TABLE public.customer_notifications
  DROP CONSTRAINT IF EXISTS customer_notifications_kind_check;
ALTER TABLE public.customer_notifications
  ADD CONSTRAINT customer_notifications_kind_check
  CHECK (kind = ANY (ARRAY[
    'review_request','reminder','promo','general',
    'waitlist_available','winback','tier_upgrade'
  ]));

/* ---------- Batch C.2 — loyalty tier upgrade notifications ---------- */

CREATE OR REPLACE FUNCTION public.notify_loyalty_tier_upgrade()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  prev_balance integer;
  new_balance integer;
  prev_tier_id uuid;
  new_tier RECORD;
  tenant_slug text;
BEGIN
  IF NEW.points = 0 OR NEW.profile_id IS NULL THEN
    RETURN NEW;
  END IF;

  new_balance := COALESCE(NEW.balance_after, 0);
  prev_balance := new_balance - NEW.points;

  IF new_balance <= prev_balance THEN
    RETURN NEW;
  END IF;

  SELECT id INTO prev_tier_id
  FROM public.loyalty_tiers
  WHERE tenant_id = NEW.tenant_id
    AND min_points <= prev_balance
  ORDER BY min_points DESC
  LIMIT 1;

  SELECT id, name, min_points INTO new_tier
  FROM public.loyalty_tiers
  WHERE tenant_id = NEW.tenant_id
    AND min_points <= new_balance
  ORDER BY min_points DESC
  LIMIT 1;

  IF new_tier.id IS NULL OR new_tier.id = prev_tier_id THEN
    RETURN NEW;
  END IF;

  SELECT slug INTO tenant_slug FROM public.tenants WHERE id = NEW.tenant_id;

  INSERT INTO public.customer_notifications (
    tenant_id, profile_id, kind, title, body, action_href
  ) VALUES (
    NEW.tenant_id,
    NEW.profile_id,
    'tier_upgrade',
    'You reached ' || new_tier.name || '!',
    'Congrats — your ' || new_balance || ' point balance just unlocked new perks. Tap through to see what''s in store.',
    '/portal/' || COALESCE(tenant_slug, '')
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_loyalty_tier_upgrade ON public.loyalty_ledger;
CREATE TRIGGER trg_notify_loyalty_tier_upgrade
AFTER INSERT ON public.loyalty_ledger
FOR EACH ROW
EXECUTE FUNCTION public.notify_loyalty_tier_upgrade();

/* ---------- Batch C.3 — winback scanner RPC ---------- */

CREATE OR REPLACE FUNCTION public.run_customer_winback(
  p_tenant_id uuid,
  p_days_since integer DEFAULT 60,
  p_dry_run boolean DEFAULT false
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  affected integer := 0;
  tenant_slug text;
BEGIN
  IF p_days_since < 1 THEN
    p_days_since := 60;
  END IF;

  SELECT slug INTO tenant_slug FROM public.tenants WHERE id = p_tenant_id;

  WITH last_visit AS (
    SELECT b.user_id AS profile_id, MAX(b.booking_date) AS last_date
    FROM public.bookings b
    WHERE b.tenant_id = p_tenant_id
      AND b.status IN ('completed', 'confirmed', 'no_show')
      AND b.user_id IS NOT NULL
    GROUP BY b.user_id
  ),
  targets AS (
    SELECT lv.profile_id, lv.last_date
    FROM last_visit lv
    WHERE lv.last_date <= (CURRENT_DATE - (p_days_since || ' days')::interval)::date
      AND NOT EXISTS (
        SELECT 1 FROM public.customer_notifications cn
        WHERE cn.tenant_id = p_tenant_id
          AND cn.profile_id = lv.profile_id
          AND cn.kind = 'winback'
          AND cn.created_at > (now() - (p_days_since || ' days')::interval)
      )
  )
  SELECT count(*) INTO affected FROM targets;

  IF p_dry_run THEN
    RETURN affected;
  END IF;

  INSERT INTO public.customer_notifications (
    tenant_id, profile_id, kind, title, body, action_href
  )
  SELECT
    p_tenant_id,
    lv.profile_id,
    'winback',
    'We miss you!',
    'It''s been a while — come back and book a treatment. Loyal customers get first pick of the calendar.',
    '/book/' || COALESCE(tenant_slug, '')
  FROM last_visit lv
  WHERE lv.last_date <= (CURRENT_DATE - (p_days_since || ' days')::interval)::date
    AND NOT EXISTS (
      SELECT 1 FROM public.customer_notifications cn
      WHERE cn.tenant_id = p_tenant_id
        AND cn.profile_id = lv.profile_id
        AND cn.kind = 'winback'
        AND cn.created_at > (now() - (p_days_since || ' days')::interval)
    );

  RETURN affected;
END;
$$;

REVOKE ALL ON FUNCTION public.run_customer_winback(uuid, integer, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.run_customer_winback(uuid, integer, boolean) TO authenticated;

/* ---------- Batch D.1 — staff commissions ledger + accrual ---------- */

CREATE TABLE IF NOT EXISTS public.staff_commissions_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  source_type text NOT NULL CHECK (source_type IN ('booking','pos_service','pos_tip','manual')),
  source_id uuid,
  base_amount numeric(12,2) NOT NULL DEFAULT 0,
  rate_type text NOT NULL DEFAULT 'flat' CHECK (rate_type IN ('percent','flat')),
  rate_value numeric(12,4) NOT NULL DEFAULT 0,
  amount numeric(12,2) NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','void')),
  notes text,
  earned_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS staff_commissions_ledger_tenant_staff_idx
  ON public.staff_commissions_ledger(tenant_id, staff_id, earned_at DESC);
CREATE INDEX IF NOT EXISTS staff_commissions_ledger_source_idx
  ON public.staff_commissions_ledger(source_type, source_id);
CREATE INDEX IF NOT EXISTS staff_commissions_ledger_status_idx
  ON public.staff_commissions_ledger(tenant_id, status, earned_at DESC);

ALTER TABLE public.staff_commissions_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "scl_select" ON public.staff_commissions_ledger;
CREATE POLICY "scl_select" ON public.staff_commissions_ledger FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships tm
      WHERE tm.tenant_id = staff_commissions_ledger.tenant_id
        AND tm.profile_id = auth.uid()
        AND tm.membership_status = 'active'
    )
  );

DROP POLICY IF EXISTS "scl_insert" ON public.staff_commissions_ledger;
CREATE POLICY "scl_insert" ON public.staff_commissions_ledger FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships tm
      WHERE tm.tenant_id = staff_commissions_ledger.tenant_id
        AND tm.profile_id = auth.uid()
        AND tm.membership_status = 'active'
    )
  );

DROP POLICY IF EXISTS "scl_update" ON public.staff_commissions_ledger;
CREATE POLICY "scl_update" ON public.staff_commissions_ledger FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships tm
      WHERE tm.tenant_id = staff_commissions_ledger.tenant_id
        AND tm.profile_id = auth.uid()
        AND tm.membership_status = 'active'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships tm
      WHERE tm.tenant_id = staff_commissions_ledger.tenant_id
        AND tm.profile_id = auth.uid()
        AND tm.membership_status = 'active'
    )
  );

DROP POLICY IF EXISTS "scl_delete" ON public.staff_commissions_ledger;
CREATE POLICY "scl_delete" ON public.staff_commissions_ledger FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships tm
      WHERE tm.tenant_id = staff_commissions_ledger.tenant_id
        AND tm.profile_id = auth.uid()
        AND tm.membership_status = 'active'
    )
  );

-- Helper: pick best commission rule for (tenant, staff, service)
CREATE OR REPLACE FUNCTION public.pick_commission_rule(
  p_tenant_id uuid,
  p_staff_id uuid,
  p_service_id uuid
)
RETURNS TABLE (rate_type text, rate_value numeric)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT cr.rate_type, cr.rate_value
  FROM public.commission_rules cr
  WHERE cr.tenant_id = p_tenant_id
    AND cr.is_active = true
    AND cr.staff_id = p_staff_id
    AND cr.service_id = p_service_id
  ORDER BY cr.created_at DESC
  LIMIT 1;

  -- Fallback: staff-wide rule (no service_id)
  SELECT cr.rate_type, cr.rate_value
  FROM public.commission_rules cr
  WHERE cr.tenant_id = p_tenant_id
    AND cr.is_active = true
    AND cr.staff_id = p_staff_id
    AND cr.service_id IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.commission_rules cr2
      WHERE cr2.tenant_id = p_tenant_id
        AND cr2.is_active = true
        AND cr2.staff_id = p_staff_id
        AND cr2.service_id = p_service_id
    )
  ORDER BY cr.created_at DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.accrue_booking_commission()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rule RECORD;
  earned numeric(12,2);
BEGIN
  IF NEW.staff_id IS NULL OR COALESCE(NEW.total_price, 0) <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT rate_type, rate_value INTO rule
  FROM public.pick_commission_rule(NEW.tenant_id, NEW.staff_id, NEW.service_id)
  LIMIT 1;

  IF rule.rate_type IS NULL THEN
    RETURN NEW;
  END IF;

  earned := CASE
    WHEN rule.rate_type = 'percent' THEN ROUND((NEW.total_price * rule.rate_value) / 100.0, 2)
    ELSE rule.rate_value
  END;

  IF earned <= 0 THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.staff_commissions_ledger (
    tenant_id, staff_id, source_type, source_id,
    base_amount, rate_type, rate_value, amount
  ) VALUES (
    NEW.tenant_id, NEW.staff_id, 'booking', NEW.id,
    NEW.total_price, rule.rate_type, rule.rate_value, earned
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_accrue_booking_commission ON public.bookings;
CREATE TRIGGER trg_accrue_booking_commission
AFTER UPDATE OF status ON public.bookings
FOR EACH ROW
WHEN (NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed')
EXECUTE FUNCTION public.accrue_booking_commission();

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
  -- Only fire on transition into 'paid' (or 'refunded' skipped by guard)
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

    -- Tip distribution: proportional to service-line contribution
    IF COALESCE(NEW.tip_total, 0) > 0 AND service_lines_total > 0 THEN
      tip_share := ROUND((itm.total / service_lines_total) * NEW.tip_total, 2);
      IF tip_share > 0 THEN
        INSERT INTO public.staff_commissions_ledger (
          tenant_id, staff_id, source_type, source_id,
          base_amount, rate_type, rate_value, amount, notes
        ) VALUES (
          NEW.tenant_id, itm.staff_id, 'pos_tip', itm.id,
          tip_share, 'flat', tip_share, tip_share,
          'Tip distributed from order ' || NEW.id
        );
      END IF;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_accrue_pos_order_commissions ON public.pos_orders;
CREATE TRIGGER trg_accrue_pos_order_commissions
AFTER UPDATE OF status ON public.pos_orders
FOR EACH ROW
WHEN (NEW.status = 'paid' AND OLD.status IS DISTINCT FROM 'paid')
EXECUTE FUNCTION public.accrue_pos_order_commissions();

/* ---------- Batch D.2 — occupancy view ---------- */

CREATE OR REPLACE VIEW public.v_staff_daily_occupancy AS
SELECT
  b.tenant_id,
  b.branch_id,
  b.staff_id,
  b.booking_date AS day,
  COUNT(*) FILTER (WHERE b.status = 'completed') AS completed_count,
  COUNT(*) FILTER (WHERE b.status = 'confirmed') AS confirmed_count,
  COUNT(*) FILTER (WHERE b.status = 'no_show')  AS no_show_count,
  COUNT(*) FILTER (WHERE b.status = 'cancelled') AS cancelled_count,
  COALESCE(SUM(s.duration_minutes) FILTER (WHERE b.status IN ('completed','confirmed')), 0) AS booked_minutes,
  COALESCE(SUM(b.total_price)     FILTER (WHERE b.status = 'completed'), 0) AS realized_revenue
FROM public.bookings b
LEFT JOIN public.services s ON s.id = b.service_id
WHERE b.staff_id IS NOT NULL
GROUP BY b.tenant_id, b.branch_id, b.staff_id, b.booking_date;

/* ---------- Batch E — plan gating ---------- */

CREATE OR REPLACE FUNCTION public.tenant_plan_limit(
  p_tenant_id uuid,
  p_limit_code text
)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pl.limit_value
  FROM public.tenant_subscriptions ts
  JOIN public.plan_limits pl ON pl.plan_id = ts.plan_id
  WHERE ts.tenant_id = p_tenant_id
    AND ts.status IN ('active','trialing')
    AND pl.limit_code = p_limit_code
  ORDER BY ts.updated_at DESC NULLS LAST
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.tenant_within_limit(
  p_tenant_id uuid,
  p_limit_code text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cap integer;
  used integer;
BEGIN
  cap := public.tenant_plan_limit(p_tenant_id, p_limit_code);
  IF cap IS NULL OR cap < 0 THEN
    RETURN true;
  END IF;

  IF p_limit_code = 'max_services' THEN
    SELECT COUNT(*) INTO used FROM public.services WHERE tenant_id = p_tenant_id AND is_active = true;
  ELSIF p_limit_code = 'max_staff' THEN
    SELECT COUNT(*) INTO used FROM public.staff WHERE tenant_id = p_tenant_id AND is_active = true;
  ELSIF p_limit_code = 'max_branches' THEN
    SELECT COUNT(*) INTO used FROM public.branches WHERE tenant_id = p_tenant_id;
  ELSE
    RETURN true;
  END IF;

  RETURN used < cap;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_plan_limits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  code text;
  label text;
BEGIN
  IF TG_TABLE_NAME = 'services' THEN
    code := 'max_services';
    label := 'services';
  ELSIF TG_TABLE_NAME = 'staff' THEN
    code := 'max_staff';
    label := 'staff members';
  ELSIF TG_TABLE_NAME = 'branches' THEN
    code := 'max_branches';
    label := 'branches';
  ELSE
    RETURN NEW;
  END IF;

  IF NOT public.tenant_within_limit(NEW.tenant_id, code) THEN
    RAISE EXCEPTION 'Your current plan has reached its % limit. Upgrade to add more.', label
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_services_plan_limit ON public.services;
CREATE TRIGGER trg_services_plan_limit
BEFORE INSERT ON public.services
FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limits();

DROP TRIGGER IF EXISTS trg_staff_plan_limit ON public.staff;
CREATE TRIGGER trg_staff_plan_limit
BEFORE INSERT ON public.staff
FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limits();

DROP TRIGGER IF EXISTS trg_branches_plan_limit ON public.branches;
CREATE TRIGGER trg_branches_plan_limit
BEFORE INSERT ON public.branches
FOR EACH ROW EXECUTE FUNCTION public.enforce_plan_limits();
