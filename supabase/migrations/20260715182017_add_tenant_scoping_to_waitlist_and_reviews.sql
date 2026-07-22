/*
# Waitlist + Reviews Tenant-Scoping

Extend legacy `waitlist` and `reviews` tables with tenant context, status,
and response fields. Adds indexes and RLS policies scoped to tenant members.

1. Additive columns only — no drops or renames.
2. Backfill tenant_id from bookings or services where possible.
3. RLS policies for tenant admins + owning customer.
*/

-- Reviews additions
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS staff_id uuid REFERENCES public.staff(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','hidden')),
  ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS response text,
  ADD COLUMN IF NOT EXISTS response_at timestamptz,
  ADD COLUMN IF NOT EXISTS response_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

UPDATE public.reviews r
   SET tenant_id = b.tenant_id
  FROM public.bookings b
 WHERE r.tenant_id IS NULL AND r.booking_id = b.id AND b.tenant_id IS NOT NULL;

UPDATE public.reviews r
   SET tenant_id = s.tenant_id
  FROM public.services s
 WHERE r.tenant_id IS NULL AND r.service_id = s.id AND s.tenant_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_reviews_tenant ON public.reviews (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_status ON public.reviews (status);

-- Waitlist additions
ALTER TABLE public.waitlist
  ADD COLUMN IF NOT EXISTS tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS staff_id uuid REFERENCES public.staff(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS priority integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','notified','converted','cancelled')),
  ADD COLUMN IF NOT EXISTS notified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS converted_booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

UPDATE public.waitlist w
   SET tenant_id = s.tenant_id
  FROM public.services s
 WHERE w.tenant_id IS NULL AND w.service_id = s.id AND s.tenant_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_waitlist_tenant ON public.waitlist (tenant_id, status, booking_date);
CREATE INDEX IF NOT EXISTS idx_waitlist_user ON public.waitlist (user_id);

-- RLS
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waitlist ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reviews_tenant_select" ON public.reviews;
CREATE POLICY "reviews_tenant_select" ON public.reviews FOR SELECT TO authenticated
  USING (
    (tenant_id IS NOT NULL AND public.has_tenant_membership(tenant_id))
    OR public.is_platform_admin()
    OR user_id = auth.uid()
    OR (status = 'approved')
  );
DROP POLICY IF EXISTS "reviews_tenant_insert" ON public.reviews;
CREATE POLICY "reviews_tenant_insert" ON public.reviews FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    OR (tenant_id IS NOT NULL AND public.has_tenant_membership(tenant_id))
    OR public.is_platform_admin()
  );
DROP POLICY IF EXISTS "reviews_tenant_update" ON public.reviews;
CREATE POLICY "reviews_tenant_update" ON public.reviews FOR UPDATE TO authenticated
  USING (
    (tenant_id IS NOT NULL AND public.has_tenant_membership(tenant_id))
    OR public.is_platform_admin()
    OR user_id = auth.uid()
  )
  WITH CHECK (
    (tenant_id IS NOT NULL AND public.has_tenant_membership(tenant_id))
    OR public.is_platform_admin()
    OR user_id = auth.uid()
  );
DROP POLICY IF EXISTS "reviews_tenant_delete" ON public.reviews;
CREATE POLICY "reviews_tenant_delete" ON public.reviews FOR DELETE TO authenticated
  USING (
    (tenant_id IS NOT NULL AND public.has_tenant_membership(tenant_id))
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "waitlist_tenant_select" ON public.waitlist;
CREATE POLICY "waitlist_tenant_select" ON public.waitlist FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR (tenant_id IS NOT NULL AND public.has_tenant_membership(tenant_id))
    OR public.is_platform_admin()
  );
DROP POLICY IF EXISTS "waitlist_tenant_insert" ON public.waitlist;
CREATE POLICY "waitlist_tenant_insert" ON public.waitlist FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    OR (tenant_id IS NOT NULL AND public.has_tenant_membership(tenant_id))
    OR public.is_platform_admin()
  );
DROP POLICY IF EXISTS "waitlist_tenant_update" ON public.waitlist;
CREATE POLICY "waitlist_tenant_update" ON public.waitlist FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid()
    OR (tenant_id IS NOT NULL AND public.has_tenant_membership(tenant_id))
    OR public.is_platform_admin()
  )
  WITH CHECK (
    user_id = auth.uid()
    OR (tenant_id IS NOT NULL AND public.has_tenant_membership(tenant_id))
    OR public.is_platform_admin()
  );
DROP POLICY IF EXISTS "waitlist_tenant_delete" ON public.waitlist;
CREATE POLICY "waitlist_tenant_delete" ON public.waitlist FOR DELETE TO authenticated
  USING (
    user_id = auth.uid()
    OR (tenant_id IS NOT NULL AND public.has_tenant_membership(tenant_id))
    OR public.is_platform_admin()
  );