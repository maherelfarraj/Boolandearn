/*
# Batch B (money loop): POS refund side effects

Refunds already record a negative `pos_payments` row and update
`pos_orders.refunded_total` / `status`, but the inventory and loyalty
ledgers were not being reversed. This adds an atomic side-effects trigger
plus a dedicated refund audit ledger so refund history is first-class.

1. New table
- `pos_refunds` — one row per refund event with tenant, order, method,
  amount, reason, actor, timestamp. RLS scoped to tenant members.

2. New trigger
- `trg_apply_pos_full_refund` on `pos_orders` AFTER UPDATE fires when the
  order transitions into `status = 'refunded'` (from any non-refunded state).
  For each original sale `stock_movements` row that referenced this order,
  an offsetting `return` entry restocks the product. For any linked
  `bookings.points_earned`, a matching negative `loyalty_ledger` adjustment
  reverses the customer's points.

3. Safety
- Trigger runs only on the transition, so re-saving a refunded order does
  nothing extra. Reversal rows carry `reason = 'POS refund reversal'` so
  they're distinguishable in the ledgers.
- Loyalty reversal only fires if `bookings.points_earned > 0` and there is
  actually a linked booking — no-op for standalone product sales.
*/

CREATE TABLE IF NOT EXISTS public.pos_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.pos_orders(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  method text NOT NULL,
  reason text,
  reference text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pos_refunds_order_id_idx ON public.pos_refunds(order_id);
CREATE INDEX IF NOT EXISTS pos_refunds_tenant_created_idx ON public.pos_refunds(tenant_id, created_at DESC);

ALTER TABLE public.pos_refunds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pos_refunds_tenant_select" ON public.pos_refunds;
CREATE POLICY "pos_refunds_tenant_select" ON public.pos_refunds FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships tm
      WHERE tm.tenant_id = pos_refunds.tenant_id
        AND tm.profile_id = auth.uid()
        AND tm.membership_status = 'active'
    )
  );

DROP POLICY IF EXISTS "pos_refunds_tenant_insert" ON public.pos_refunds;
CREATE POLICY "pos_refunds_tenant_insert" ON public.pos_refunds FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships tm
      WHERE tm.tenant_id = pos_refunds.tenant_id
        AND tm.profile_id = auth.uid()
        AND tm.membership_status = 'active'
    )
  );

DROP POLICY IF EXISTS "pos_refunds_tenant_update" ON public.pos_refunds;
CREATE POLICY "pos_refunds_tenant_update" ON public.pos_refunds FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships tm
      WHERE tm.tenant_id = pos_refunds.tenant_id
        AND tm.profile_id = auth.uid()
        AND tm.membership_status = 'active'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships tm
      WHERE tm.tenant_id = pos_refunds.tenant_id
        AND tm.profile_id = auth.uid()
        AND tm.membership_status = 'active'
    )
  );

DROP POLICY IF EXISTS "pos_refunds_tenant_delete" ON public.pos_refunds;
CREATE POLICY "pos_refunds_tenant_delete" ON public.pos_refunds FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_memberships tm
      WHERE tm.tenant_id = pos_refunds.tenant_id
        AND tm.profile_id = auth.uid()
        AND tm.membership_status = 'active'
    )
  );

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

DROP TRIGGER IF EXISTS trg_apply_pos_full_refund ON public.pos_orders;
CREATE TRIGGER trg_apply_pos_full_refund
AFTER UPDATE OF status ON public.pos_orders
FOR EACH ROW
WHEN (NEW.status = 'refunded' AND OLD.status IS DISTINCT FROM 'refunded')
EXECUTE FUNCTION public.apply_pos_full_refund_side_effects();
