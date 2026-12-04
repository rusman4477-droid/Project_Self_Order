BEGIN;

SELECT set_config('makankuy_test.admin_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.staff_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.table_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.category_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.product_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.order_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.cash_order_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.qris_order_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.feedback_id', gen_random_uuid()::text, true);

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
    'admin-' || current_setting('makankuy_test.admin_id') || '@rls.test',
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
    'staff-' || current_setting('makankuy_test.staff_id') || '@rls.test',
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

INSERT INTO public.cafe_settings (
  singleton,
  display_name,
  tax_basis_points,
  service_fee_basis_points
)
VALUES (true, 'Makan Kuy RLS Test', 0, 0)
ON CONFLICT (singleton) DO UPDATE
SET display_name = EXCLUDED.display_name;

DO $$
DECLARE
  v_code text;
BEGIN
  LOOP
    SELECT string_agg(
      substr(
        '23456789abcdefghjkmnpqrstuvwxyz',
        floor(random() * 31)::integer + 1,
        1
      ),
      '' ORDER BY code_position.position
    )
    INTO v_code
    FROM generate_series(1, 8) AS code_position(position);

    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.dining_tables WHERE public_code = v_code
    );
  END LOOP;

  PERFORM set_config('makankuy_test.table_code', v_code, true);
END;
$$;

INSERT INTO public.dining_tables (id, public_code, label)
VALUES (
  current_setting('makankuy_test.table_id')::uuid,
  current_setting('makankuy_test.table_code'),
  'Meja RLS Test'
);

INSERT INTO public.categories (id, name)
VALUES (
  current_setting('makankuy_test.category_id')::uuid,
  'Kategori RLS Test'
);

INSERT INTO public.products (id, category_id, name, price_rupiah)
VALUES (
  current_setting('makankuy_test.product_id')::uuid,
  current_setting('makankuy_test.category_id')::uuid,
  'Produk RLS Test',
  25000
);

INSERT INTO public.orders (
  id,
  token,
  order_number,
  customer_name,
  table_id,
  kitchen_status,
  payment_status,
  payment_method,
  fulfillment_mode,
  subtotal_rupiah,
  total_rupiah,
  expires_at,
  paid_at,
  paid_marked_by
)
VALUES (
  current_setting('makankuy_test.order_id')::uuid,
  gen_random_uuid(),
  'MK-181126-991',
  'Pengujian RLS',
  current_setting('makankuy_test.table_id')::uuid,
  'baru',
  'lunas',
  'kasir',
  'antar',
  25000,
  25000,
  now() + interval '15 minutes',
  now(),
  current_setting('makankuy_test.staff_id')::uuid
);

INSERT INTO public.orders (
  id,
  token,
  order_number,
  customer_name,
  table_id,
  payment_status,
  payment_method,
  fulfillment_mode,
  subtotal_rupiah,
  total_rupiah,
  expires_at
)
VALUES
  (
    current_setting('makankuy_test.cash_order_id')::uuid,
    gen_random_uuid(),
    'MK-181126-992',
    'Uji pembayaran kasir',
    current_setting('makankuy_test.table_id')::uuid,
    'menunggu_pembayaran',
    'kasir',
    'antar',
    25000,
    25000,
    now() + interval '15 minutes'
  ),
  (
    current_setting('makankuy_test.qris_order_id')::uuid,
    gen_random_uuid(),
    'MK-181126-993',
    'Uji pembayaran QRIS',
    current_setting('makankuy_test.table_id')::uuid,
    'menunggu_pembayaran',
    'qris',
    'antar',
    25000,
    25000,
    now() + interval '15 minutes'
  );

INSERT INTO public.feedback (id, order_id, rating, private_comment)
VALUES (
  current_setting('makankuy_test.feedback_id')::uuid,
  current_setting('makankuy_test.order_id')::uuid,
  4,
  'Komentar privat uji RLS'
);

DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count
  FROM pg_class AS relation
  JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relname IN (
      'cafe_settings',
      'dining_tables',
      'categories',
      'products',
      'option_groups',
      'option_choices',
      'product_option_groups',
      'staff_profiles',
      'orders',
      'order_items',
      'payment_attempts',
      'feedback',
      'waiter_calls',
      'order_number_counters'
    )
    AND relation.relrowsecurity;

  IF v_count <> 14 THEN
    RAISE EXCEPTION 'GAGAL: RLS tidak aktif pada semua tabel aplikasi';
  END IF;
END;
$$;

SET LOCAL ROLE anon;

DO $$
DECLARE
  v_found boolean;
  v_table text;
BEGIN
  BEGIN
    PERFORM 1 FROM public.orders;
    IF FOUND THEN
      RAISE EXCEPTION 'GAGAL: anon dapat membaca order';
    END IF;
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  BEGIN
    PERFORM public_code FROM public.dining_tables;
    IF FOUND THEN
      RAISE EXCEPTION 'GAGAL: anon dapat membaca kode publik meja';
    END IF;
  EXCEPTION
    WHEN insufficient_privilege THEN
      NULL;
  END;

  FOREACH v_table IN ARRAY ARRAY[
    'categories',
    'products',
    'option_groups',
    'option_choices',
    'product_option_groups'
  ]
  LOOP
    BEGIN
      EXECUTE format('SELECT 1 FROM public.%I LIMIT 1', v_table);
      RAISE EXCEPTION 'GAGAL: anon dapat membaca tabel %', v_table;
    EXCEPTION
      WHEN insufficient_privilege THEN
        NULL;
    END;
  END LOOP;

  SELECT EXISTS (
    SELECT 1
    FROM public.get_public_menu()
    WHERE product_id = current_setting('makankuy_test.product_id')::uuid
  )
  INTO v_found;
  IF NOT v_found THEN
    RAISE EXCEPTION 'GAGAL: RPC katalog tidak mengembalikan menu aktif';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.validate_table_code(
      current_setting('makankuy_test.table_code')
    )
    WHERE is_valid
  )
  INTO v_found;
  IF NOT v_found THEN
    RAISE EXCEPTION 'GAGAL: validasi kode meja aktif';
  END IF;
END;
$$;

RESET ROLE;
SET LOCAL ROLE service_role;

DO $$
DECLARE
  v_first text;
  v_second text;
  v_prefix text;
  v_expected integer;
  v_first_suffix text;
  v_second_suffix text;
BEGIN
  SELECT coalesce((
    SELECT next_number
    FROM public.order_number_counters
    WHERE local_order_date =
      (statement_timestamp() AT TIME ZONE 'Asia/Makassar')::date
  ), 1)
  INTO v_expected;
  v_first_suffix := v_expected::text;
  v_second_suffix := (v_expected + 1)::text;
  IF v_expected < 1000 THEN
    v_first_suffix := lpad(v_first_suffix, 3, '0');
  END IF;
  IF v_expected + 1 < 1000 THEN
    v_second_suffix := lpad(v_second_suffix, 3, '0');
  END IF;

  v_first := public.next_order_number();
  v_second := public.next_order_number();
  v_prefix := 'MK-' || to_char(
    (statement_timestamp() AT TIME ZONE 'Asia/Makassar')::date,
    'DDMMYY'
  ) || '-';

  IF v_first <> v_prefix || v_first_suffix
     OR v_second <> v_prefix || v_second_suffix THEN
    RAISE EXCEPTION 'GAGAL: nomor pesanan tidak berurutan atau format salah';
  END IF;
END;
$$;

RESET ROLE;
INSERT INTO public.order_number_counters (local_order_date, next_number)
VALUES (
  (statement_timestamp() AT TIME ZONE 'Asia/Makassar')::date,
  1000
)
ON CONFLICT (local_order_date) DO UPDATE SET next_number = 1000;
SET LOCAL ROLE service_role;

DO $$
DECLARE
  v_number text;
  v_prefix text;
BEGIN
  v_number := public.next_order_number();
  v_prefix := 'MK-' || to_char(
    (statement_timestamp() AT TIME ZONE 'Asia/Makassar')::date,
    'DDMMYY'
  ) || '-';

  IF v_number <> v_prefix || '1000' THEN
    RAISE EXCEPTION 'GAGAL: nomor pesanan empat digit tidak terbentuk';
  END IF;
END;
$$;

RESET ROLE;
SELECT set_config(
  'request.jwt.claim.sub',
  current_setting('makankuy_test.staff_id'),
  true
);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_count integer;
  v_rows integer;
  v_rejected boolean := false;
  v_paid boolean;
BEGIN
  SELECT count(*) INTO v_count FROM public.feedback;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'GAGAL: staf dapat membaca feedback privat';
  END IF;

  SELECT count(*) INTO v_count FROM public.cafe_settings;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'GAGAL: staf dapat membaca pengaturan kafe';
  END IF;

  IF public.is_admin() OR NOT public.is_staf() THEN
    RAISE EXCEPTION 'GAGAL: peran staf tidak dibaca dari profil yang benar';
  END IF;

  UPDATE public.cafe_settings
  SET display_name = 'Perubahan oleh staf'
  WHERE singleton;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'GAGAL: staf dapat mengubah pengaturan kafe';
  END IF;

  UPDATE public.products
  SET is_available = false
  WHERE id = current_setting('makankuy_test.product_id')::uuid;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'GAGAL: staf tidak dapat mengubah ketersediaan produk';
  END IF;

  BEGIN
    UPDATE public.products
    SET price_rupiah = price_rupiah + 1000
    WHERE id = current_setting('makankuy_test.product_id')::uuid;
  EXCEPTION
    WHEN insufficient_privilege OR raise_exception THEN
      v_rejected := true;
  END;

  IF NOT v_rejected THEN
    SELECT price_rupiah INTO v_rows
    FROM public.products
    WHERE id = current_setting('makankuy_test.product_id')::uuid;
    IF v_rows <> 25000 THEN
      RAISE EXCEPTION 'GAGAL: staf dapat mengubah harga produk';
    END IF;
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.orders
    SET payment_status = 'lunas',
        kitchen_status = 'baru',
        paid_at = now(),
        paid_marked_by = current_setting('makankuy_test.staff_id')::uuid
    WHERE id = current_setting('makankuy_test.cash_order_id')::uuid;
  EXCEPTION
    WHEN insufficient_privilege OR raise_exception THEN
      v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'GAGAL: staf dapat mengubah order secara langsung tanpa RPC';
  END IF;

  v_paid := public.mark_order_paid(
    current_setting('makankuy_test.cash_order_id')::uuid
  );
  IF NOT v_paid THEN
    RAISE EXCEPTION 'GAGAL: RPC tidak dapat melunasi pembayaran kasir staf';
  END IF;

  v_rejected := false;
  BEGIN
    PERFORM public.mark_order_paid(
      current_setting('makankuy_test.qris_order_id')::uuid
    );
  EXCEPTION
    WHEN insufficient_privilege OR raise_exception THEN
      v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'GAGAL: staf dapat menandai QRIS lunas tanpa verifikasi server';
  END IF;
END;
$$;

RESET ROLE;
SELECT set_config(
  'request.jwt.claim.sub',
  current_setting('makankuy_test.admin_id'),
  true
);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_count integer;
  v_rows integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.feedback;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'GAGAL: admin tidak dapat membaca feedback';
  END IF;

  IF NOT public.is_admin() OR public.is_staf() THEN
    RAISE EXCEPTION 'GAGAL: peran admin tidak dibaca dari profil yang benar';
  END IF;

  UPDATE public.cafe_settings
  SET display_name = 'Pengaturan diubah admin'
  WHERE singleton;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'GAGAL: admin tidak dapat mengubah pengaturan kafe';
  END IF;

  UPDATE public.products
  SET price_rupiah = price_rupiah + 1000
  WHERE id = current_setting('makankuy_test.product_id')::uuid;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'GAGAL: admin tidak dapat mengubah harga produk';
  END IF;
END;
$$;

ROLLBACK;
