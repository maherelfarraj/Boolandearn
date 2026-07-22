/*
# Booking requests (public storefront)

1. New Tables
   - `booking_requests`
     - `id` (uuid, primary key)
     - `tenant_id` (uuid, FK → tenants.id) — who receives the request
     - `service_id` (uuid, FK → services.id, nullable)
     - `contact_name` (text)
     - `contact_email` (text)
     - `contact_phone` (text, nullable)
     - `notes` (text, nullable)
     - `status` (text, default 'new') — new / contacted / converted / dismissed
     - `created_at` (timestamptz, default now())

2. Security (RLS enabled)
   - INSERT: `anon` and `authenticated` can insert requests for any tenant (public storefront form).
   - SELECT/UPDATE/DELETE: tenant members and platform admins only.

3. Notifications
   - Trigger fans out a notification to every active tenant member on INSERT so the front desk sees new leads immediately.
*/

CREATE TABLE IF NOT EXISTS public.booking_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  service_id uuid REFERENCES public.services(id) ON DELETE SET NULL,
  contact_name text NOT NULL,
  contact_email text NOT NULL,
  contact_phone text,
  notes text,
  status text NOT NULL DEFAULT 'new',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_booking_requests_tenant_created
  ON public.booking_requests (tenant_id, created_at DESC);

ALTER TABLE public.booking_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "booking_requests_public_insert" ON public.booking_requests;
CREATE POLICY "booking_requests_public_insert"
  ON public.booking_requests FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "booking_requests_member_select" ON public.booking_requests;
CREATE POLICY "booking_requests_member_select"
  ON public.booking_requests FOR SELECT
  TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "booking_requests_member_update" ON public.booking_requests;
CREATE POLICY "booking_requests_member_update"
  ON public.booking_requests FOR UPDATE
  TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin())
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "booking_requests_member_delete" ON public.booking_requests;
CREATE POLICY "booking_requests_member_delete"
  ON public.booking_requests FOR DELETE
  TO authenticated
  USING (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());

CREATE OR REPLACE FUNCTION public.fanout_booking_request_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_service_name text;
BEGIN
  SELECT COALESCE(s.name, 'a service') INTO v_service_name
  FROM services s WHERE s.id = NEW.service_id;

  INSERT INTO public.notifications (tenant_id, profile_id, kind, title, body, entity_type, entity_id, href, severity)
  SELECT NEW.tenant_id,
         tm.profile_id,
         'booking_request.created',
         'New booking request',
         NEW.contact_name || ' is interested in ' || v_service_name,
         'booking_request',
         NEW.id,
         '/t/' || t.slug || '/bookings',
         'info'
  FROM tenant_memberships tm
  JOIN tenants t ON t.id = tm.tenant_id
  WHERE tm.tenant_id = NEW.tenant_id
    AND tm.membership_status = 'active';

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_booking_requests_notify ON public.booking_requests;
CREATE TRIGGER trg_booking_requests_notify
  AFTER INSERT ON public.booking_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.fanout_booking_request_notification();