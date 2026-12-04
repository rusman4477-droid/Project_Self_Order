INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'menu-photos',
  'menu-photos',
  true,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS menu_photos_public_read ON storage.objects;
CREATE POLICY menu_photos_public_read
  ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'menu-photos');

DROP POLICY IF EXISTS menu_photos_admin_insert ON storage.objects;
CREATE POLICY menu_photos_admin_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'menu-photos' AND public.is_admin());

DROP POLICY IF EXISTS menu_photos_admin_update ON storage.objects;
CREATE POLICY menu_photos_admin_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'menu-photos' AND public.is_admin())
  WITH CHECK (bucket_id = 'menu-photos' AND public.is_admin());

DROP POLICY IF EXISTS menu_photos_admin_delete ON storage.objects;
CREATE POLICY menu_photos_admin_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'menu-photos' AND public.is_admin());
