/*
# Fix recursive admin check on profiles

The `admin_select_all_profiles` policy on `profiles` was defined as:
  EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
Since `profiles` also has RLS enabled, checking that subquery triggers the same
policy recursively, causing Postgres to raise 42P17 "infinite recursion detected
in policy for relation profiles" on every profile fetch.

## Fix
1. Introduce `is_current_user_admin()` — SECURITY DEFINER function that reads
   `profiles.is_admin` directly, bypassing RLS.
2. Replace the recursive admin policy on `profiles` with one that calls this
   helper.

## Notes
No data changes. The helper is granted to anon+authenticated because it
inspects only the caller's own row via `auth.uid()`.
*/

CREATE OR REPLACE FUNCTION is_current_user_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT COALESCE((SELECT is_admin FROM profiles WHERE id = auth.uid()), false);
$$;

GRANT EXECUTE ON FUNCTION is_current_user_admin() TO anon, authenticated;

DROP POLICY IF EXISTS "admin_select_all_profiles" ON profiles;
CREATE POLICY "admin_select_all_profiles" ON profiles FOR SELECT
  TO authenticated
  USING (is_current_user_admin());
