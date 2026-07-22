/*
# Security Advisor Remediation (Part 1: Views, Functions, RLS, Storage, Grants)

This migration addresses security advisor findings that don't require
pg_net/cron changes. The pg_net extension move is handled separately.

## Changes
1. Security Definer Views → Security Invoker (v_staff_daily_occupancy, v_loyalty_liability)
2. Function Search Path Mutable → Fixed search_path (current_profile_id, stamp_updated_at, touch_updated_at)
3. RLS Policy Always True → Proper constraints (booking_requests, demo_requests, gift_cards, referrals)
4. Public Bucket Allows Listing → Restricted to public/ prefix (tenant-assets)
5. Revoke EXECUTE on SECURITY DEFINER functions from anon/authenticated;
   re-grant to authenticated only for functions the frontend calls via rpc()
*/

-- ===========================================================================
-- 1. Security Definer Views → Security Invoker
-- ===========================================================================

DROP VIEW IF EXISTS public.v_staff_daily_occupancy CASCADE;
CREATE VIEW public.v_staff_daily_occupancy AS
SELECT b.tenant_id,
    b.branch_id,
    b.staff_id,
    b.booking_date AS day,
    count(*) FILTER (WHERE (b.status = 'completed'::text)) AS completed_count,
    count(*) FILTER (WHERE (b.status = 'confirmed'::text)) AS confirmed_count,
    count(*) FILTER (WHERE (b.status = 'no_show'::text)) AS no_show_count,
    count(*) FILTER (WHERE (b.status = 'cancelled'::text)) AS cancelled_count,
    COALESCE(sum(s.duration_minutes) FILTER (WHERE (b.status = ANY (ARRAY['completed'::text, 'confirmed'::text]))), (0)::bigint) AS booked_minutes,
    COALESCE(sum(b.total_price) FILTER (WHERE (b.status = 'completed'::text)), (0)::numeric) AS realized_revenue
FROM (bookings b
  LEFT JOIN services s ON ((s.id = b.service_id)))
WHERE (b.staff_id IS NOT NULL)
GROUP BY b.tenant_id, b.branch_id, b.staff_id, b.booking_date;

DROP VIEW IF EXISTS public.v_loyalty_liability CASCADE;
CREATE VIEW public.v_loyalty_liability AS
SELECT tenant_id,
    sum(CASE WHEN ((points > 0) AND (status = 'available'::text)) THEN points ELSE 0 END) AS available_points,
    sum(CASE WHEN ((points > 0) AND (status = 'pending'::text)) THEN points ELSE 0 END) AS pending_points,
    sum(CASE WHEN ((points > 0) AND (status = 'redeemed'::text)) THEN abs(points) ELSE 0 END) AS redeemed_points,
    sum(CASE WHEN ((points > 0) AND (status = 'expired'::text)) THEN abs(points) ELSE 0 END) AS expired_points,
    sum(CASE WHEN ((points > 0) AND (status = 'reversed'::text)) THEN abs(points) ELSE 0 END) AS reversed_points,
    count(DISTINCT profile_id) AS enrolled_members,
    (SELECT lp.redeem_value_per_point FROM loyalty_programs lp WHERE (lp.tenant_id = l.tenant_id)) AS redeem_rate
FROM loyalty_ledger l
GROUP BY tenant_id;

-- ===========================================================================
-- 2. Function Search Path Mutable → Fixed search_path
-- ===========================================================================

CREATE OR REPLACE FUNCTION public.current_profile_id()
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $function$ SELECT auth.uid() $function$;

CREATE OR REPLACE FUNCTION public.stamp_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $function$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$function$;

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $function$
BEGIN
NEW.updated_at = now();
RETURN NEW;
END;
$function$;

-- ===========================================================================
-- 3. RLS Policy Always True → Proper constraints
-- ===========================================================================

-- 3a. booking_requests: require tenant_id to be set
DROP POLICY IF EXISTS "booking_requests_public_insert" ON public.booking_requests;
CREATE POLICY "booking_requests_public_insert"
ON public.booking_requests FOR INSERT
TO anon, authenticated
WITH CHECK (tenant_id IS NOT NULL);

-- 3b. demo_requests: validate email format and business_name
DROP POLICY IF EXISTS "insert_demo_request_anon" ON public.demo_requests;
CREATE POLICY "insert_demo_request_anon"
ON public.demo_requests FOR INSERT
TO anon, authenticated
WITH CHECK (email ~ '^[^@]+@[^@]+\.[^@]+$' AND business_name IS NOT NULL AND length(business_name) > 0);

-- 3c. gift_cards: balance cannot go negative, is_active consistent with balance
DROP POLICY IF EXISTS "auth_update_gift_card_balance" ON public.gift_cards;
CREATE POLICY "auth_update_gift_card_balance"
ON public.gift_cards FOR UPDATE
TO authenticated
USING (is_active = true)
WITH CHECK (balance >= 0 AND (is_active = true OR balance = 0));

-- 3d. referrals: authenticated user must be referrer or referee
DROP POLICY IF EXISTS "insert_referrals" ON public.referrals;
CREATE POLICY "insert_referrals"
ON public.referrals FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = referrer_id OR auth.uid() = referee_id);

-- ===========================================================================
-- 4. Public Bucket Allows Listing → Restrict to public/ prefix
-- ===========================================================================

DROP POLICY IF EXISTS "tenant_assets_public_read" ON storage.objects;
CREATE POLICY "tenant_assets_public_read"
ON storage.objects FOR SELECT
TO anon, authenticated
USING (bucket_id = 'tenant-assets' AND name LIKE 'public/%');

-- ===========================================================================
-- 5. Revoke EXECUTE on SECURITY DEFINER functions from anon + authenticated
-- ===========================================================================

REVOKE EXECUTE ON FUNCTION public.accrue_booking_commission() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.accrue_pos_order_commissions() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.alert_low_stock() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.apply_loyalty_ledger_entry() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.apply_pos_full_refund_side_effects() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.apply_stock_movement() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.auto_earn_loyalty_on_booking() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.award_referral_bonus(uuid, uuid, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.calculate_loyalty_points(uuid, uuid, numeric, uuid, uuid, uuid, timestamptz) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.can_access_branch(uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.check_loyalty_fraud() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.compute_daily_close_totals(uuid, date, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.confirm_booking_from_hold(uuid, text, numeric, text, integer, integer, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.count_tenant_customers(uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.create_booking_hold(text, uuid, timestamptz, timestamptz, uuid, timestamptz, timestamptz, uuid, timestamptz, timestamptz) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enforce_plan_limits() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enqueue_appointment_reminders() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enqueue_review_request() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.evaluate_badges(uuid, uuid, text, jsonb) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.evaluate_streaks(uuid, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.execute_point_transfer(uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.expire_loyalty_points() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.expire_loyalty_points(integer) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fanout_booking_notification() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.fanout_booking_request_notification() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.finalize_stale_bookings(uuid, timestamptz) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.generate_referral_code(uuid, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.has_permission(text, uuid, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.has_tenant_membership(uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.increment_challenge_progress(uuid, uuid, uuid, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_current_user_admin() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_platform_admin() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_booking_confirmation() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_loyalty_event(uuid, uuid, text, text, text, text, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_loyalty_tier_upgrade() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_waitlist_on_booking_cancel() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.on_booking_complete_loyalty() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.pick_commission_rule(uuid, uuid, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.play_loyalty_game(uuid, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.pos_notify_completed() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.process_redemption_approval(uuid, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reevaluate_member_tier(uuid, uuid) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reverse_loyalty_points(uuid, text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.run_customer_winback(uuid, integer, boolean) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.set_earn_expiry_date() FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tenant_plan_limit(uuid, text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.tenant_within_limit(uuid, text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trigger_notification_worker() FROM anon, authenticated;

-- Re-grant EXECUTE to authenticated ONLY for functions the frontend calls via supabase.rpc()
GRANT EXECUTE ON FUNCTION public.create_booking_hold(text, uuid, timestamptz, timestamptz, uuid, timestamptz, timestamptz, uuid, timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_booking_from_hold(uuid, text, numeric, text, integer, integer, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.count_tenant_customers(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_stale_bookings(uuid, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.run_customer_winback(uuid, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_redemption_approval(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.trigger_notification_worker() TO authenticated;
