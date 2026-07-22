/*
# Fix SECURITY DEFINER Function EXECUTE Grants

## Problem
The previous migration revoked EXECUTE from `anon` and `authenticated`
roles, but SECURITY DEFINER functions default to `GRANT EXECUTE TO
PUBLIC`. Since `anon` and `authenticated` inherit from PUBLIC, the
revokes had no effect — both roles could still execute every SECURITY
DEFINER function via the PostgREST RPC API.

## Fix
1. `REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC` to
   remove the broad default grant.
2. `GRANT EXECUTE` to `authenticated` for the 7 functions the frontend
   calls directly via `supabase.rpc()`.
3. `GRANT EXECUTE` to `service_role` for all functions, ensuring edge
   functions using the service role key continue to work.
4. The RLS helper functions (has_tenant_membership, has_permission,
   is_current_user_admin, etc.) do NOT need explicit grants — they
   are called from within RLS policy expressions, which execute as
   the table owner (postgres), not as the requesting role.

## Functions re-granted to authenticated (frontend rpc calls)
- create_booking_hold (booking flow)
- confirm_booking_from_hold (confirm-booking edge function — uses
  service_role, but also called from the edge function with user token)
- count_tenant_customers (dashboard stats)
- finalize_stale_bookings (bookings admin)
- run_customer_winback (marketing admin)
- process_redemption_approval (loyalty redemptions admin)
- trigger_notification_worker (platform system health)
*/

-- Step 1: Revoke EXECUTE from PUBLIC on all functions in public schema
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;

-- Step 2: Re-grant EXECUTE to service_role for ALL functions (edge functions)
-- This covers all SECURITY DEFINER functions called from edge functions.
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- Step 3: Re-grant EXECUTE to authenticated ONLY for frontend-called functions
-- Also re-grant to anon for create_booking_hold since the booking flow can be
-- used before sign-in (the hold is placed before auth is required)
GRANT EXECUTE ON FUNCTION public.create_booking_hold(text, uuid, timestamptz, timestamptz, uuid, timestamptz, timestamptz, uuid, timestamptz, timestamptz) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.confirm_booking_from_hold(uuid, text, numeric, text, integer, integer, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.count_tenant_customers(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_stale_bookings(uuid, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.run_customer_winback(uuid, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_redemption_approval(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.trigger_notification_worker() TO authenticated;
