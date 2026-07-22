/*
# Helper function: count_tenant_customers

Adds `count_tenant_customers(p_tenant_id)` returning the number of distinct
customer contacts (by email fallback to phone) in the bookings table for a
tenant. This powers the tenant dashboard's customer count without needing a
dedicated customers table.

1. New Function
   - `count_tenant_customers(p_tenant_id uuid) RETURNS bigint`
   - SECURITY DEFINER so signed-in tenant members can call it. The function
     internally checks `has_tenant_membership(p_tenant_id)` or `is_platform_admin()`
     before returning a value.

2. Security
   - GRANT EXECUTE to anon+authenticated (guarded internally).
   - Zero-side-effect read-only.
*/

CREATE OR REPLACE FUNCTION public.count_tenant_customers(p_tenant_id uuid)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_allowed boolean;
  v_count bigint;
BEGIN
  SELECT (public.has_tenant_membership(p_tenant_id) OR public.is_platform_admin())
    INTO v_allowed;
  IF NOT v_allowed THEN
    RETURN 0;
  END IF;

  SELECT COUNT(DISTINCT COALESCE(NULLIF(lower(customer_email), ''), NULLIF(customer_phone, '')))
    INTO v_count
  FROM bookings
  WHERE tenant_id = p_tenant_id
    AND (customer_email IS NOT NULL OR customer_phone IS NOT NULL);

  RETURN COALESCE(v_count, 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.count_tenant_customers(uuid) TO anon, authenticated;
