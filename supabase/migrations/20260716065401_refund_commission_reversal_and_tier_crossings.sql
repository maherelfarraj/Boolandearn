/*
# Residuals: refund→commission reversal, tier crossings on any ledger delta,
# daily-close aggregator RPC.

1. `apply_pos_full_refund_side_effects` now also voids matching rows in
   `staff_commissions_ledger` — every ledger row whose `source_id` points at
   a `pos_order_items` line belonging to the refunded order (types
   `pos_service` and `pos_tip`) flips to `status = 'void'` if still pending.
   Already-paid commissions are left alone (the payout has been made).

2. `notify_loyalty_tier_upgrade` widened to `notify_loyalty_tier_crossing`
   — fires on redemption / expire / negative adjust as well as earn. A
   downward crossing emits a `general` notification acknowledging the
   redeemed points balance; upward crossings continue to emit `tier_upgrade`
   as before. Same idempotency guard: only when the tier id actually
   changes.

3. `compute_daily_close_totals(tenant, close_date, branch)` RPC returns a
   ready-to-write snapshot of gross/net sales, refunds, tips, tax, discount,
   booking + order counts, and `payments_by_method` for the given day so the
   close-out UI can pre-fill everything.
*/

/* ---------- 1. Commission reversal on full refund ---------- */

CREATE OR REPLACE FUNCTION public.apply_pos_full_refund_side_effects()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  linked_booking RECORD;
BEGIN
  IF NEW.status <> 'refunded' OR COALESCE(OLD.status, '') = 'refunded' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.stock_movements (tenant_id, product_id, kind, quantity, reason, reference_type, reference_id, created_by)
  SELECT sm.tenant_id, sm.product_id, 'return', -sm.quantity, 'POS refund reversal', 'pos_order', NEW.id, NEW.refunded_by
  FROM public.stock_movements sm
  WHERE sm.reference_type = 'pos_order'
    AND sm.reference_id = NEW.id
    AND sm.kind = 'sale';

  UPDATE public.staff_commissions_ledger
  SET status = 'void',
      notes = COALESCE(notes || ' | ', '') || 'Voided by refund on order ' || NEW.id
  WHERE status = 'pending'
    AND source_type IN ('pos_service','pos_tip')
    AND source_id IN (
      SELECT id FROM public.pos_order_items WHERE order_id = NEW.id
    );

  IF NEW.booking_id IS NOT NULL THEN
    SELECT b.user_id, b.points_earned, b.tenant_id INTO linked_booking
    FROM public.bookings b
    WHERE b.id = NEW.booking_id;

    IF linked_booking.user_id IS NOT NULL AND COALESCE(linked_booking.points_earned, 0) > 0 THEN
      INSERT INTO public.loyalty_ledger (
        tenant_id, profile_id, kind, points, reason,
        reference_type, reference_id, booking_id, created_by
      ) VALUES (
        linked_booking.tenant_id,
        linked_booking.user_id,
        'adjust',
        -linked_booking.points_earned,
        'POS refund reversal',
        'pos_order',
        NEW.id,
        NEW.booking_id,
        NEW.refunded_by
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

/* ---------- 2. Loyalty tier crossing (both directions) ---------- */

CREATE OR REPLACE FUNCTION public.notify_loyalty_tier_upgrade()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  prev_balance integer;
  new_balance integer;
  prev_tier RECORD;
  new_tier RECORD;
  tenant_slug text;
  is_upgrade boolean;
  title_text text;
  body_text text;
  kind_text text;
BEGIN
  IF NEW.points = 0 OR NEW.profile_id IS NULL THEN
    RETURN NEW;
  END IF;

  new_balance := COALESCE(NEW.balance_after, 0);
  prev_balance := new_balance - NEW.points;

  SELECT id, name, min_points INTO prev_tier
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

  IF new_tier.id IS NULL OR new_tier.id IS NOT DISTINCT FROM prev_tier.id THEN
    RETURN NEW;
  END IF;

  is_upgrade := NEW.points > 0;
  SELECT slug INTO tenant_slug FROM public.tenants WHERE id = NEW.tenant_id;

  IF is_upgrade THEN
    kind_text := 'tier_upgrade';
    title_text := 'You reached ' || new_tier.name || '!';
    body_text := 'Congrats — your ' || new_balance || ' point balance just unlocked new perks. Tap through to see what''s in store.';
  ELSE
    kind_text := 'general';
    title_text := 'Your loyalty tier is now ' || new_tier.name;
    body_text := 'After your recent redemption your balance is ' || new_balance || ' points. Keep booking to climb back up!';
  END IF;

  INSERT INTO public.customer_notifications (
    tenant_id, profile_id, kind, title, body, action_href
  ) VALUES (
    NEW.tenant_id,
    NEW.profile_id,
    kind_text,
    title_text,
    body_text,
    '/portal/' || COALESCE(tenant_slug, '')
  );

  RETURN NEW;
END;
$$;

/* ---------- 3. Daily-close snapshot RPC ---------- */

CREATE OR REPLACE FUNCTION public.compute_daily_close_totals(
  p_tenant_id uuid,
  p_close_date date,
  p_branch_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  totals RECORD;
  by_method jsonb;
  booking_ct integer;
  refunds numeric;
BEGIN
  SELECT
    COALESCE(SUM(po.subtotal), 0)        AS gross_sales,
    COALESCE(SUM(po.discount_total), 0)  AS discount_total,
    COALESCE(SUM(po.tax_total), 0)       AS tax_total,
    COALESCE(SUM(po.tip_total), 0)       AS tip_total,
    COALESCE(SUM(po.total), 0)           AS total_sales,
    COALESCE(SUM(po.paid_total), 0)      AS paid_total,
    COUNT(*)                             AS order_count
  INTO totals
  FROM public.pos_orders po
  WHERE po.tenant_id = p_tenant_id
    AND (p_branch_id IS NULL OR po.branch_id = p_branch_id)
    AND po.status IN ('paid','refunded')
    AND date_trunc('day', COALESCE(po.closed_at, po.updated_at, po.created_at)) = p_close_date::timestamptz;

  SELECT COALESCE(SUM(po.refunded_total), 0) INTO refunds
  FROM public.pos_orders po
  WHERE po.tenant_id = p_tenant_id
    AND (p_branch_id IS NULL OR po.branch_id = p_branch_id)
    AND po.status = 'refunded'
    AND date_trunc('day', COALESCE(po.refunded_at, po.updated_at)) = p_close_date::timestamptz;

  SELECT jsonb_object_agg(method, amt) INTO by_method
  FROM (
    SELECT pp.method, COALESCE(SUM(pp.amount), 0) AS amt
    FROM public.pos_payments pp
    JOIN public.pos_orders po ON po.id = pp.order_id
    WHERE po.tenant_id = p_tenant_id
      AND (p_branch_id IS NULL OR po.branch_id = p_branch_id)
      AND date_trunc('day', pp.created_at) = p_close_date::timestamptz
    GROUP BY pp.method
  ) t;

  SELECT COUNT(*) INTO booking_ct
  FROM public.bookings b
  WHERE b.tenant_id = p_tenant_id
    AND (p_branch_id IS NULL OR b.branch_id = p_branch_id)
    AND b.booking_date = p_close_date
    AND b.status IN ('completed','confirmed');

  RETURN jsonb_build_object(
    'close_date', p_close_date,
    'gross_sales', totals.gross_sales,
    'discount_total', totals.discount_total,
    'tax_total', totals.tax_total,
    'tip_total', totals.tip_total,
    'refunds_total', COALESCE(refunds, 0),
    'net_sales', totals.total_sales - COALESCE(refunds, 0),
    'order_count', totals.order_count,
    'booking_count', COALESCE(booking_ct, 0),
    'payments_by_method', COALESCE(by_method, '{}'::jsonb),
    'expected_cash', COALESCE((by_method->>'cash')::numeric, 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.compute_daily_close_totals(uuid, date, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.compute_daily_close_totals(uuid, date, uuid) TO authenticated;
