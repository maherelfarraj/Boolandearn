/*
# Notifications system

1. New Tables
   - `notifications`
     - `id` (uuid, primary key)
     - `tenant_id` (uuid, FK → tenants.id)
     - `branch_id` (uuid, nullable, FK → branches.id) — scope for filtering per branch
     - `profile_id` (uuid, FK → profiles.id) — recipient (single user)
     - `kind` (text) — booking.created / booking.updated / booking.cancelled / invitation.accepted / domain.verified / staff.assigned / generic
     - `title` (text)
     - `body` (text, nullable)
     - `entity_type` (text, nullable) — booking / invitation / domain / member
     - `entity_id` (uuid, nullable)
     - `href` (text, nullable) — deep link path for the click action
     - `severity` (text, default 'info') — info / success / warning / error
     - `read_at` (timestamptz, nullable)
     - `created_at` (timestamptz, default now())

2. Indexes
   - Unread-first per profile: (profile_id, read_at, created_at DESC).
   - Per tenant: (tenant_id, created_at DESC).

3. Triggers
   - `notify_booking_created` fires AFTER INSERT on `bookings`: for each active tenant member whose `notifications.*` role permission includes the tenant, insert a notification. Simpler v1: insert one row for the booking creator (profile_id from bookings.customer_profile_id if present) AND for each active tenant admin/staff member. To avoid heavy joins, we insert one notification per active tenant_membership.

4. Security
   - RLS enabled. Recipients (profile_id) can select their own notifications, update to mark read, and delete. Platform admins can read all.
   - INSERT policy allows any active tenant member (via has_tenant_membership) so triggers running as authenticated users still succeed, and lets our edge functions insert rows via service role (bypasses RLS anyway).
*/

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL,
  title text NOT NULL,
  body text,
  entity_type text,
  entity_id uuid,
  href text,
  severity text NOT NULL DEFAULT 'info',
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_profile_unread
  ON public.notifications (profile_id, read_at NULLS FIRST, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_tenant_created
  ON public.notifications (tenant_id, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_notifications" ON public.notifications;
CREATE POLICY "select_own_notifications"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (profile_id = auth.uid() OR public.is_platform_admin());

DROP POLICY IF EXISTS "insert_notifications" ON public.notifications;
CREATE POLICY "insert_notifications"
  ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (public.has_tenant_membership(tenant_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "update_own_notifications" ON public.notifications;
CREATE POLICY "update_own_notifications"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (profile_id = auth.uid())
  WITH CHECK (profile_id = auth.uid());

DROP POLICY IF EXISTS "delete_own_notifications" ON public.notifications;
CREATE POLICY "delete_own_notifications"
  ON public.notifications FOR DELETE
  TO authenticated
  USING (profile_id = auth.uid() OR public.is_platform_admin());

CREATE OR REPLACE FUNCTION public.fanout_booking_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_service_name text;
  v_title text;
  v_body text;
  v_kind text;
  v_severity text;
BEGIN
  SELECT COALESCE(s.name, 'a service') INTO v_service_name
  FROM services s WHERE s.id = NEW.service_id;

  IF (TG_OP = 'INSERT') THEN
    v_kind := 'booking.created';
    v_title := 'New booking';
    v_body := COALESCE(NEW.customer_name, 'Guest') || ' booked ' || v_service_name;
    v_severity := 'success';
  ELSIF (TG_OP = 'UPDATE' AND OLD.booking_status IS DISTINCT FROM NEW.booking_status) THEN
    v_kind := 'booking.status_changed';
    v_title := 'Booking ' || NEW.booking_status;
    v_body := COALESCE(NEW.customer_name, 'Guest') || ' · ' || v_service_name;
    v_severity := CASE NEW.booking_status
      WHEN 'cancelled' THEN 'warning'
      WHEN 'completed' THEN 'success'
      ELSE 'info'
    END;
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (tenant_id, branch_id, profile_id, kind, title, body, entity_type, entity_id, href, severity)
  SELECT NEW.tenant_id,
         NEW.branch_id,
         tm.profile_id,
         v_kind,
         v_title,
         v_body,
         'booking',
         NEW.id,
         '/t/' || t.slug || '/bookings',
         v_severity
  FROM tenant_memberships tm
  JOIN tenants t ON t.id = tm.tenant_id
  WHERE tm.tenant_id = NEW.tenant_id
    AND tm.membership_status = 'active';

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bookings_notify_insert ON public.bookings;
CREATE TRIGGER trg_bookings_notify_insert
  AFTER INSERT ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.fanout_booking_notification();

DROP TRIGGER IF EXISTS trg_bookings_notify_update ON public.bookings;
CREATE TRIGGER trg_bookings_notify_update
  AFTER UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.fanout_booking_notification();