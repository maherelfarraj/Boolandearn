/*
# Point of sale (POS)

1. New Tables
   - `pos_orders` — order header for any walk-in checkout or booking payment.
     - `id`, `tenant_id`, `branch_id` (nullable), `booking_id` (nullable), `customer_profile_id` (nullable), `staff_id` (nullable, references staff.id)
     - `subtotal`, `discount_total`, `tax_total`, `tip_total`, `total`, `paid_total`, `balance_due` numerics
     - `currency` text, defaults to tenant currency (set by app)
     - `status` text: 'open' | 'paid' | 'void' | 'refunded'
     - `notes` text, `created_by` uuid, timestamps
   - `pos_order_items` — line items
     - `id`, `order_id`, `kind` ('service'|'product'|'package'|'membership'|'giftcard'|'adjustment'|'discount')
     - `name`, `service_id` (nullable), `staff_id` (nullable), `quantity`, `unit_price`, `discount`, `tax`, `total`
     - `sort_order` int for ordering rows
   - `pos_payments` — one row per tender applied
     - `id`, `order_id`, `method` ('cash'|'card'|'wallet'|'gift_card'|'points'|'online'|'other')
     - `amount`, `reference` (last-4/txid), `gift_card_id` (nullable), `promo_code_id` (nullable), `points_used` int
     - `created_at`, `created_by`

2. Indexes
   - Per-tenant recency and search: (tenant_id, created_at DESC), (tenant_id, status).

3. Security
   - RLS enabled. Active tenant members and platform admins can SELECT/INSERT/UPDATE. Only platform admins can DELETE (soft-void via status is preferred).

4. Notifications
   - When an order transitions to `paid`, fan out a `pos.sale_completed` notification to active tenant members.
   - When an order is created and linked to a booking, mark the booking as paid via a trigger updating bookings.status if the order total_paid >= total.
*/

CREATE TABLE IF NOT EXISTS public.pos_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  customer_profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  staff_id uuid REFERENCES public.staff(id) ON DELETE SET NULL,
  currency text NOT NULL DEFAULT 'USD',
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  discount_total numeric(12,2) NOT NULL DEFAULT 0,
  tax_total numeric(12,2) NOT NULL DEFAULT 0,
  tip_total numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL DEFAULT 0,
  paid_total numeric(12,2) NOT NULL DEFAULT 0,
  balance_due numeric(12,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','paid','void','refunded')),
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_pos_orders_tenant_created ON public.pos_orders (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pos_orders_tenant_status ON public.pos_orders (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_pos_orders_booking ON public.pos_orders (booking_id);

CREATE TABLE IF NOT EXISTS public.pos_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.pos_orders(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('service','product','package','membership','giftcard','adjustment','discount')),
  name text NOT NULL,
  service_id uuid REFERENCES public.services(id) ON DELETE SET NULL,
  staff_id uuid REFERENCES public.staff(id) ON DELETE SET NULL,
  quantity numeric(12,3) NOT NULL DEFAULT 1,
  unit_price numeric(12,2) NOT NULL DEFAULT 0,
  discount numeric(12,2) NOT NULL DEFAULT 0,
  tax numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL DEFAULT 0,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pos_order_items_order ON public.pos_order_items (order_id, sort_order);

CREATE TABLE IF NOT EXISTS public.pos_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.pos_orders(id) ON DELETE CASCADE,
  method text NOT NULL CHECK (method IN ('cash','card','wallet','gift_card','points','online','other')),
  amount numeric(12,2) NOT NULL,
  reference text,
  gift_card_id uuid REFERENCES public.gift_cards(id) ON DELETE SET NULL,
  promo_code_id uuid REFERENCES public.promo_codes(id) ON DELETE SET NULL,
  points_used integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pos_payments_order ON public.pos_payments (order_id);

ALTER TABLE public.pos_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pos_orders_select" ON public.pos_orders;
CREATE POLICY "pos_orders_select" ON public.pos_orders FOR SELECT
  TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "pos_orders_insert" ON public.pos_orders;
CREATE POLICY "pos_orders_insert" ON public.pos_orders FOR INSERT
  TO authenticated
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "pos_orders_update" ON public.pos_orders;
CREATE POLICY "pos_orders_update" ON public.pos_orders FOR UPDATE
  TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "pos_orders_delete" ON public.pos_orders;
CREATE POLICY "pos_orders_delete" ON public.pos_orders FOR DELETE
  TO authenticated
  USING (public.is_platform_admin());

DROP POLICY IF EXISTS "pos_order_items_select" ON public.pos_order_items;
CREATE POLICY "pos_order_items_select" ON public.pos_order_items FOR SELECT
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.pos_orders o WHERE o.id = order_id AND (public.has_tenant_membership(o.tenant_id) OR public.is_platform_admin())));

DROP POLICY IF EXISTS "pos_order_items_insert" ON public.pos_order_items;
CREATE POLICY "pos_order_items_insert" ON public.pos_order_items FOR INSERT
  TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.pos_orders o WHERE o.id = order_id AND (public.has_tenant_membership(o.tenant_id) OR public.is_platform_admin())));

DROP POLICY IF EXISTS "pos_order_items_update" ON public.pos_order_items;
CREATE POLICY "pos_order_items_update" ON public.pos_order_items FOR UPDATE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.pos_orders o WHERE o.id = order_id AND (public.has_tenant_membership(o.tenant_id) OR public.is_platform_admin())))
  WITH CHECK (EXISTS (SELECT 1 FROM public.pos_orders o WHERE o.id = order_id AND (public.has_tenant_membership(o.tenant_id) OR public.is_platform_admin())));

DROP POLICY IF EXISTS "pos_order_items_delete" ON public.pos_order_items;
CREATE POLICY "pos_order_items_delete" ON public.pos_order_items FOR DELETE
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.pos_orders o WHERE o.id = order_id AND (public.has_tenant_membership(o.tenant_id) OR public.is_platform_admin())));

DROP POLICY IF EXISTS "pos_payments_select" ON public.pos_payments;
CREATE POLICY "pos_payments_select" ON public.pos_payments FOR SELECT
  TO authenticated
  USING (EXISTS (SELECT 1 FROM public.pos_orders o WHERE o.id = order_id AND (public.has_tenant_membership(o.tenant_id) OR public.is_platform_admin())));

DROP POLICY IF EXISTS "pos_payments_insert" ON public.pos_payments;
CREATE POLICY "pos_payments_insert" ON public.pos_payments FOR INSERT
  TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.pos_orders o WHERE o.id = order_id AND (public.has_tenant_membership(o.tenant_id) OR public.is_platform_admin())));

DROP POLICY IF EXISTS "pos_payments_delete" ON public.pos_payments;
CREATE POLICY "pos_payments_delete" ON public.pos_payments FOR DELETE
  TO authenticated
  USING (public.is_platform_admin());

CREATE OR REPLACE FUNCTION public.pos_notify_completed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slug text;
BEGIN
  IF (OLD.status IS DISTINCT FROM NEW.status) AND NEW.status = 'paid' THEN
    SELECT slug INTO v_slug FROM tenants WHERE id = NEW.tenant_id;
    INSERT INTO public.notifications (tenant_id, branch_id, profile_id, kind, title, body, entity_type, entity_id, href, severity)
    SELECT NEW.tenant_id,
           NEW.branch_id,
           tm.profile_id,
           'pos.sale_completed',
           'Sale completed',
           'Order ' || substring(NEW.id::text FROM 1 FOR 8) || ' · ' || to_char(NEW.total, 'FM999,990.00') || ' ' || NEW.currency,
           'pos_order',
           NEW.id,
           '/t/' || v_slug || '/pos/' || NEW.id,
           'success'
    FROM tenant_memberships tm
    WHERE tm.tenant_id = NEW.tenant_id AND tm.membership_status = 'active';

    IF NEW.booking_id IS NOT NULL THEN
      UPDATE public.bookings SET status = 'confirmed'
      WHERE id = NEW.booking_id AND status IN ('pending', 'awaiting_payment');
    END IF;

    IF NEW.customer_profile_id IS NOT NULL AND NEW.total > 0 THEN
      INSERT INTO public.loyalty_transactions (user_id, booking_id, points, transaction_type, description)
      VALUES (NEW.customer_profile_id, NEW.booking_id, FLOOR(NEW.total)::int, 'earned', 'POS sale ' || substring(NEW.id::text FROM 1 FOR 8));
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_pos_orders_notify ON public.pos_orders;
CREATE TRIGGER trg_pos_orders_notify
  AFTER UPDATE ON public.pos_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.pos_notify_completed();