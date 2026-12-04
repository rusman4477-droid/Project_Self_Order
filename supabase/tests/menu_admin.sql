BEGIN;

SELECT set_config('makankuy_test.admin_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.staff_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.category_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.product_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.option_group_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.option_choice_id', gen_random_uuid()::text, true);

INSERT INTO auth.users (
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
VALUES
  (
    current_setting('makankuy_test.admin_id')::uuid,
    'authenticated',
    'authenticated',
    'admin-' || current_setting('makankuy_test.admin_id') || '@menu.test',
    '',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  ),
  (
    current_setting('makankuy_test.staff_id')::uuid,
    'authenticated',
    'authenticated',
    'staff-' || current_setting('makankuy_test.staff_id') || '@menu.test',
    '',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  );

INSERT INTO public.staff_profiles (user_id, role)
VALUES
  (current_setting('makankuy_test.admin_id')::uuid, 'admin'),
  (current_setting('makankuy_test.staff_id')::uuid, 'staf');

INSERT INTO public.categories (id, name)
VALUES (
  current_setting('makankuy_test.category_id')::uuid,
  'Kategori menu-admin test'
);

INSERT INTO public.products (id, category_id, name, price_rupiah)
VALUES (
  current_setting('makankuy_test.product_id')::uuid,
  current_setting('makankuy_test.category_id')::uuid,
  'Produk menu-admin test',
  25000
);

INSERT INTO public.option_groups (id, name)
VALUES (
  current_setting('makankuy_test.option_group_id')::uuid,
  'Grup menu-admin test'
);

INSERT INTO public.option_choices (id, group_id, name, price_delta_rupiah)
VALUES (
  current_setting('makankuy_test.option_choice_id')::uuid,
  current_setting('makankuy_test.option_group_id')::uuid,
  'Pilihan menu-admin test',
  1000
);

INSERT INTO public.product_option_groups (product_id, group_id)
VALUES (
  current_setting('makankuy_test.product_id')::uuid,
  current_setting('makankuy_test.option_group_id')::uuid
);

INSERT INTO storage.objects (bucket_id, name, owner_id, metadata)
VALUES (
  'menu-photos',
  'products/admin-created.jpg',
  current_setting('makankuy_test.admin_id'),
  '{}'::jsonb
);

DO $$
DECLARE
  v_limit bigint;
  v_mime_types text[];
  v_policy_count integer;
  v_insert_check text;
  v_update_check text;
  v_delete_using text;
BEGIN
  SELECT file_size_limit, allowed_mime_types
  INTO v_limit, v_mime_types
  FROM storage.buckets
  WHERE id = 'menu-photos';

  IF v_limit <> 2097152
     OR NOT v_mime_types @> ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
     OR cardinality(v_mime_types) <> 3 THEN
    RAISE EXCEPTION 'GAGAL: batas ukuran atau format bucket foto menu tidak sesuai';
  END IF;

  SELECT count(*) INTO v_policy_count
  FROM pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND policyname IN (
      'menu_photos_public_read',
      'menu_photos_admin_insert',
      'menu_photos_admin_update',
      'menu_photos_admin_delete'
    );

  SELECT with_check INTO v_insert_check
  FROM pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND policyname = 'menu_photos_admin_insert';
  SELECT with_check INTO v_update_check
  FROM pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND policyname = 'menu_photos_admin_update';
  SELECT qual INTO v_delete_using
  FROM pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND policyname = 'menu_photos_admin_delete';

  IF v_policy_count <> 4
     OR position('is_admin' IN coalesce(v_insert_check, '')) = 0
     OR position('is_admin' IN coalesce(v_update_check, '')) = 0
     OR position('is_admin' IN coalesce(v_delete_using, '')) = 0 THEN
    RAISE EXCEPTION 'GAGAL: policy foto menu tidak membatasi perubahan ke admin';
  END IF;
END;
$$;

SELECT set_config(
  'request.jwt.claim.sub',
  current_setting('makankuy_test.staff_id'),
  true
);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_rows integer;
  v_rejected boolean;
BEGIN
  v_rejected := false;
  BEGIN
    INSERT INTO storage.objects (bucket_id, name, owner_id, metadata)
    VALUES (
      'menu-photos',
      'products/staff-created.jpg',
      current_setting('makankuy_test.staff_id'),
      '{}'::jsonb
    );
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'GAGAL: staf dapat mengunggah foto menu';
  END IF;

  UPDATE storage.objects
  SET name = 'products/staff-renamed.jpg'
  WHERE bucket_id = 'menu-photos'
    AND name = 'products/admin-created.jpg';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'GAGAL: staf dapat mengubah foto menu';
  END IF;

  BEGIN
    DELETE FROM storage.objects
    WHERE bucket_id = 'menu-photos'
      AND name = 'products/admin-created.jpg';
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  EXCEPTION
    WHEN insufficient_privilege OR raise_exception THEN
      NULL;
  END;
  IF v_rows <> 0 OR NOT EXISTS (
    SELECT 1 FROM storage.objects
    WHERE bucket_id = 'menu-photos'
      AND name = 'products/admin-created.jpg'
  ) THEN
    RAISE EXCEPTION 'GAGAL: staf dapat menghapus foto menu';
  END IF;

  UPDATE public.products
  SET is_available = false
  WHERE id = current_setting('makankuy_test.product_id')::uuid;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'GAGAL: staf tidak dapat mengubah ketersediaan produk';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.products
    SET price_rupiah = price_rupiah + 1000
    WHERE id = current_setting('makankuy_test.product_id')::uuid;
  EXCEPTION
    WHEN insufficient_privilege OR raise_exception THEN
      v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'GAGAL: perubahan harga produk oleh staf tidak ditolak';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.products
    SET name = 'Nama diubah staf'
    WHERE id = current_setting('makankuy_test.product_id')::uuid;
  EXCEPTION
    WHEN insufficient_privilege OR raise_exception THEN
      v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'GAGAL: perubahan nama produk oleh staf tidak ditolak';
  END IF;

  UPDATE public.categories
  SET name = 'Kategori diubah staf'
  WHERE id = current_setting('makankuy_test.category_id')::uuid;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'GAGAL: staf dapat mengubah kategori';
  END IF;

  UPDATE public.option_groups
  SET name = 'Grup diubah staf'
  WHERE id = current_setting('makankuy_test.option_group_id')::uuid;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'GAGAL: staf dapat mengubah grup opsi';
  END IF;

  UPDATE public.option_choices
  SET price_delta_rupiah = price_delta_rupiah + 100
  WHERE id = current_setting('makankuy_test.option_choice_id')::uuid;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'GAGAL: staf dapat mengubah harga pilihan opsi';
  END IF;

  UPDATE public.product_option_groups
  SET max_selections = max_selections + 1
  WHERE product_id = current_setting('makankuy_test.product_id')::uuid
    AND group_id = current_setting('makankuy_test.option_group_id')::uuid;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'GAGAL: staf dapat mengubah relasi dan batas opsi produk';
  END IF;
END;
$$;

ROLLBACK;
