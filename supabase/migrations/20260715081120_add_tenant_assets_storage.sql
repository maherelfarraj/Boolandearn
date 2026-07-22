/*
# Tenant assets storage bucket

1. New Storage Bucket
   - `tenant-assets` public bucket for logos, service images, staff photos, customer avatars.

2. Storage Policies (on storage.objects for this bucket)
   - Public read for everyone (logos and images displayed on public pages).
   - Signed-in tenant members can upload/update/delete only files under paths beginning with `<tenant_id>/`.
   - Platform admins can manage any object in the bucket.

3. Notes
   - File paths follow `<tenant_id>/<category>/<uuid>.<ext>` — the RLS predicate uses `split_part(name, '/', 1)::uuid` to enforce that the leading segment matches a tenant the user is a member of.
*/

INSERT INTO storage.buckets (id, name, public)
VALUES ('tenant-assets', 'tenant-assets', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "tenant_assets_public_read" ON storage.objects;
CREATE POLICY "tenant_assets_public_read"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'tenant-assets');

DROP POLICY IF EXISTS "tenant_assets_member_insert" ON storage.objects;
CREATE POLICY "tenant_assets_member_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'tenant-assets'
    AND (
      public.is_platform_admin()
      OR (
        split_part(name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND public.has_tenant_membership((split_part(name, '/', 1))::uuid)
      )
    )
  );

DROP POLICY IF EXISTS "tenant_assets_member_update" ON storage.objects;
CREATE POLICY "tenant_assets_member_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'tenant-assets'
    AND (
      public.is_platform_admin()
      OR (
        split_part(name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND public.has_tenant_membership((split_part(name, '/', 1))::uuid)
      )
    )
  )
  WITH CHECK (
    bucket_id = 'tenant-assets'
    AND (
      public.is_platform_admin()
      OR (
        split_part(name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND public.has_tenant_membership((split_part(name, '/', 1))::uuid)
      )
    )
  );

DROP POLICY IF EXISTS "tenant_assets_member_delete" ON storage.objects;
CREATE POLICY "tenant_assets_member_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'tenant-assets'
    AND (
      public.is_platform_admin()
      OR (
        split_part(name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND public.has_tenant_membership((split_part(name, '/', 1))::uuid)
      )
    )
  );