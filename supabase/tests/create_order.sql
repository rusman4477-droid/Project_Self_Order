BEGIN;

INSERT INTO public.cafe_settings (
  singleton,
  display_name,
  tax_basis_points,
  service_fee_basis_points,
  payment_timeout_minutes,
  qris_enabled,
  cash_enabled
)
VALUES (true, 'Makan Kuy create-order test', 1000, 500, 15, true, true)
ON CONFLICT (singleton) DO UPDATE
SET display_name = EXCLUDED.display_name,
    tax_basis_points = EXCLUDED.tax_basis_points,
    service_fee_basis_points = EXCLUDED.service_fee_basis_points,
    payment_timeout_minutes = EXCLUDED.payment_timeout_minutes,
    qris_enabled = EXCLUDED.qris_enabled,
    cash_enabled = EXCLUDED.cash_enabled;

INSERT INTO public.dining_tables (id, public_code, label, is_active)
VALUES
  ('a9000000-0000-4000-8000-000000000001', '23456789', 'Meja create-order aktif', true),
  ('a9000000-0000-4000-8000-000000000002', '2345678a', 'Meja create-order limit', true),
  ('a9000000-0000-4000-8000-000000000003', '2345678b', 'Meja create-order nonaktif', false),
  ('a9000000-0000-4000-8000-000000000004', '2345678c', 'Meja create-order kedaluwarsa', true);

INSERT INTO public.categories (id, name)
VALUES ('b9000000-0000-4000-8000-000000000001', 'Kategori create-order test');

INSERT INTO public.products (id, category_id, name, price_rupiah)
VALUES
  ('c9000000-0000-4000-8000-000000000001', 'b9000000-0000-4000-8000-000000000001', 'Produk opsi wajib', 10000),
  ('c9000000-0000-4000-8000-000000000002', 'b9000000-0000-4000-8000-000000000001', 'Produk tanpa opsi', 5000);

INSERT INTO public.option_groups (id, name)
VALUES
  ('d9000000-0000-4000-8000-000000000001', 'Grup opsi wajib test'),
  ('d9000000-0000-4000-8000-000000000002', 'Grup opsi lain test');

INSERT INTO public.option_choices (id, group_id, name, price_delta_rupiah)
VALUES
  ('e9000000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-000000000001', 'Pilihan berbayar', 1500),
  ('e9000000-0000-4000-8000-000000000002', 'd9000000-0000-4000-8000-000000000002', 'Pilihan produk lain', 900);

INSERT INTO public.product_option_groups (
  product_id,
  group_id,
  is_required,
  min_selections,
  max_selections
)
VALUES ('c9000000-0000-4000-8000-000000000001', 'd9000000-0000-4000-8000-000000000001', true, 1, 1);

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
VALUES (
  'f9000000-0000-4000-8000-000000000001',
  'authenticated',
  'authenticated',
  'create-order-cashier@tests.invalid',
  '',
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
);

INSERT INTO public.staff_profiles (user_id, role, is_active)
VALUES ('f9000000-0000-4000-8000-000000000001', 'staf', true);

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', true);

DO $$
DECLARE
  v_result jsonb;
  v_retry jsonb;
  v_order_number text;
  v_next_order_number text;
  v_order_id uuid;
  v_cash_order_id uuid;
  v_expired_cash_order_id uuid;
  v_cancelled_cash_order_id uuid;
  v_count integer;
BEGIN
  v_result := public.create_order(
    NULL,
    '23456789',
    '  Rani  ',
    '[{
      "product_id":"c9000000-0000-4000-8000-000000000001",
      "quantity":2,
      "option_ids":["e9000000-0000-4000-8000-000000000001"],
      "note":"Es sedikit",
      "unit_price_rupiah":1,
      "total_rupiah":1
    }]'::jsonb,
    'qris',
    '90000000-0000-4000-8000-000000000001'
  );

  IF v_result ->> 'ok' IS DISTINCT FROM 'true'
     OR (v_result #>> '{response,total_rupiah}')::integer <> 26450
     OR v_result #>> '{response,payment_method}' <> 'qris'
     OR v_result #>> '{response,order_number}' !~ '^MK-[0-9]{6}-[0-9]{3,}$'
     OR v_result #>> '{response,expires_at}' !~ 'Z$'
     OR v_result #> '{response}' ? 'id' THEN
    RAISE EXCEPTION 'GAGAL: harga server, format respons, atau data publik tidak sesuai';
  END IF;

  v_order_number := v_result #>> '{response,order_number}';
  SELECT id INTO v_order_id
  FROM public.orders
  WHERE order_number = v_order_number;

  IF NOT EXISTS (
    SELECT 1
    FROM public.orders
    WHERE id = v_order_id
      AND customer_name = 'Rani'
      AND subtotal_rupiah = 23000
      AND tax_rupiah = 2300
      AND service_fee_rupiah = 1150
      AND total_rupiah = 26450
      AND payment_status = 'menunggu_pembayaran'
      AND kitchen_status IS NULL
  ) THEN
    RAISE EXCEPTION 'GAGAL: order tidak memakai harga server atau masuk dapur sebelum lunas';
  END IF;
  PERFORM set_config('makankuy_test.qris_order_id', v_order_id::text, true);

  IF NOT EXISTS (
    SELECT 1
    FROM public.order_items
    WHERE order_id = v_order_id
      AND unit_price_rupiah = 10000
      AND options_total_rupiah = 1500
      AND quantity = 2
      AND subtotal_rupiah = 23000
      AND selected_options_snapshot @> '[{"choice":"Pilihan berbayar","price_delta_rupiah":1500}]'::jsonb
  ) THEN
    RAISE EXCEPTION 'GAGAL: snapshot item dan opsi tidak sesuai';
  END IF;

  v_retry := public.create_order(
    NULL,
    '23456789',
    'Rani',
    '[{
      "product_id":"c9000000-0000-4000-8000-000000000001",
      "quantity":2,
      "option_ids":["e9000000-0000-4000-8000-000000000001"],
      "note":"Es sedikit",
      "unit_price_rupiah":1,
      "total_rupiah":1
    }]'::jsonb,
    'qris',
    '90000000-0000-4000-8000-000000000001'
  );

  IF v_retry ->> 'replayed' IS DISTINCT FROM 'true'
     OR v_retry -> 'response' <> v_result -> 'response' THEN
    RAISE EXCEPTION 'GAGAL: kunci idempotensi tidak mengembalikan order yang sama';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.orders
  WHERE table_id = 'a9000000-0000-4000-8000-000000000001';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'GAGAL: retry dengan kunci sama membuat order ganda';
  END IF;

  v_retry := public.create_order(
    'a9000000-0000-4000-8000-000000000001',
    NULL,
    'Nama berbeda',
    '[{"product_id":"c9000000-0000-4000-8000-000000000001","quantity":2,"option_ids":["e9000000-0000-4000-8000-000000000001"],"note":"Es sedikit"}]'::jsonb,
    'qris',
    '90000000-0000-4000-8000-000000000001'
  );
  IF v_retry ->> 'code' <> 'IDEMPOTENCY_KEY_REUSED' THEN
    RAISE EXCEPTION 'GAGAL: kunci idempotensi yang dipakai untuk payload berbeda tidak ditolak';
  END IF;

  v_result := public.create_order(
    'a9000000-0000-4000-8000-000000000001',
    NULL,
    'Rani',
    '[{"product_id":"c9000000-0000-4000-8000-000000000001","quantity":1,"option_ids":[],"note":null}]'::jsonb,
    'qris',
    '90000000-0000-4000-8000-000000000002'
  );
  IF v_result ->> 'code' <> 'INVALID_OPTIONS' THEN
    RAISE EXCEPTION 'GAGAL: opsi wajib yang tidak dipilih tidak ditolak';
  END IF;

  v_result := public.create_order(
    'a9000000-0000-4000-8000-000000000001',
    NULL,
    'Rani',
    '[{"product_id":"c9000000-0000-4000-8000-000000000001","quantity":1,"option_ids":["e9000000-0000-4000-8000-000000000002"],"note":null}]'::jsonb,
    'qris',
    '90000000-0000-4000-8000-000000000003'
  );
  IF v_result ->> 'code' <> 'INVALID_OPTIONS' THEN
    RAISE EXCEPTION 'GAGAL: opsi yang bukan milik produk tidak ditolak';
  END IF;

  v_result := public.create_order(
    'a9000000-0000-4000-8000-000000000003',
    NULL,
    'Rani',
    '[{"product_id":"c9000000-0000-4000-8000-000000000002","quantity":1,"option_ids":[],"note":null}]'::jsonb,
    'qris',
    '90000000-0000-4000-8000-000000000004'
  );
  IF v_result ->> 'code' <> 'TABLE_UNAVAILABLE' THEN
    RAISE EXCEPTION 'GAGAL: meja nonaktif tidak ditolak';
  END IF;

  UPDATE public.products
  SET is_available = false
  WHERE id = 'c9000000-0000-4000-8000-000000000002';

  v_result := public.create_order(
    'a9000000-0000-4000-8000-000000000001',
    NULL,
    'Rani',
    '[{"product_id":"c9000000-0000-4000-8000-000000000002","quantity":1,"option_ids":[],"note":null}]'::jsonb,
    'qris',
    '90000000-0000-4000-8000-000000000005'
  );
  IF v_result ->> 'code' <> 'PRODUCT_UNAVAILABLE' THEN
    RAISE EXCEPTION 'GAGAL: produk habis tidak ditolak';
  END IF;

  UPDATE public.products
  SET is_available = true
  WHERE id = 'c9000000-0000-4000-8000-000000000002';

  UPDATE public.cafe_settings SET qris_enabled = false WHERE singleton;
  v_result := public.create_order(
    'a9000000-0000-4000-8000-000000000001',
    NULL,
    'Rani',
    '[{"product_id":"c9000000-0000-4000-8000-000000000002","quantity":1,"option_ids":[],"note":null}]'::jsonb,
    'qris',
    '90000000-0000-4000-8000-000000000013'
  );
  IF v_result ->> 'code' <> 'PAYMENT_METHOD_DISABLED' THEN
    RAISE EXCEPTION 'GAGAL: metode pembayaran nonaktif tidak ditolak';
  END IF;
  UPDATE public.cafe_settings SET qris_enabled = true WHERE singleton;

  v_result := public.create_order(
    'a9000000-0000-4000-8000-000000000002',
    NULL,
    'Rani',
    '[{"product_id":"c9000000-0000-4000-8000-000000000002","quantity":1,"option_ids":[],"note":null}]'::jsonb,
    'qris',
    '90000000-0000-4000-8000-000000000006'
  );
  v_order_number := v_result #>> '{response,order_number}';
  IF v_result ->> 'ok' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'GAGAL: order pertama untuk uji batas tidak dibuat';
  END IF;

  v_result := public.create_order(
    'a9000000-0000-4000-8000-000000000002',
    NULL,
    'Rani',
    '[{"product_id":"c9000000-0000-4000-8000-000000000002","quantity":1,"option_ids":[],"note":null}]'::jsonb,
    'qris',
    '90000000-0000-4000-8000-000000000007'
  );
  v_next_order_number := v_result #>> '{response,order_number}';
  IF v_result ->> 'ok' IS DISTINCT FROM 'true'
     OR split_part(v_next_order_number, '-', 3)::integer
        <> split_part(v_order_number, '-', 3)::integer + 1 THEN
    RAISE EXCEPTION 'GAGAL: nomor order tidak berurutan';
  END IF;

  v_result := public.create_order(
    'a9000000-0000-4000-8000-000000000002',
    NULL,
    'Rani',
    '[{"product_id":"c9000000-0000-4000-8000-000000000002","quantity":1,"option_ids":[],"note":null}]'::jsonb,
    'qris',
    '90000000-0000-4000-8000-000000000008'
  );
  IF v_result ->> 'ok' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'GAGAL: order ketiga untuk uji batas tidak dibuat';
  END IF;

  v_result := public.create_order(
    'a9000000-0000-4000-8000-000000000002',
    NULL,
    'Rani',
    '[{"product_id":"c9000000-0000-4000-8000-000000000002","quantity":1,"option_ids":[],"note":null}]'::jsonb,
    'qris',
    '90000000-0000-4000-8000-000000000009'
  );
  IF v_result ->> 'code' <> 'ACTIVE_ORDER_LIMIT' THEN
    RAISE EXCEPTION 'GAGAL: order keempat pada meja yang sama tidak ditolak';
  END IF;

  v_result := public.create_order(
    'a9000000-0000-4000-8000-000000000004',
    NULL,
    'Rani',
    '[{"product_id":"c9000000-0000-4000-8000-000000000002","quantity":1,"option_ids":[],"note":null}]'::jsonb,
    'kasir',
    '90000000-0000-4000-8000-000000000010'
  );
  SELECT id INTO v_cash_order_id
  FROM public.orders
  WHERE order_number = v_result #>> '{response,order_number}';
  IF v_result ->> 'ok' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'GAGAL: order kasir untuk pengujian tidak dibuat';
  END IF;
  PERFORM set_config('makankuy_test.cash_order_id', v_cash_order_id::text, true);

  v_result := public.create_order(
    'a9000000-0000-4000-8000-000000000004',
    NULL,
    'Rani',
    '[{"product_id":"c9000000-0000-4000-8000-000000000002","quantity":1,"option_ids":[],"note":null}]'::jsonb,
    'kasir',
    '90000000-0000-4000-8000-000000000011'
  );
  SELECT id INTO v_expired_cash_order_id
  FROM public.orders
  WHERE order_number = v_result #>> '{response,order_number}';
  IF v_result ->> 'ok' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'GAGAL: order kasir kedaluwarsa untuk pengujian tidak dibuat';
  END IF;
  PERFORM set_config('makankuy_test.expired_cash_order_id', v_expired_cash_order_id::text, true);

  UPDATE public.orders
  SET created_at = statement_timestamp() - interval '20 minutes',
      expires_at = statement_timestamp() - interval '1 minute'
  WHERE id = v_expired_cash_order_id;

  v_result := public.create_order(
    'a9000000-0000-4000-8000-000000000004',
    NULL,
    'Rani',
    '[{"product_id":"c9000000-0000-4000-8000-000000000002","quantity":1,"option_ids":[],"note":null}]'::jsonb,
    'kasir',
    '90000000-0000-4000-8000-000000000014'
  );
  SELECT id INTO v_cancelled_cash_order_id
  FROM public.orders
  WHERE order_number = v_result #>> '{response,order_number}';
  IF v_result ->> 'ok' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'GAGAL: order kasir untuk uji pembatalan tidak dibuat';
  END IF;
  PERFORM set_config('makankuy_test.cancelled_cash_order_id', v_cancelled_cash_order_id::text, true);

  UPDATE public.orders
  SET payment_status = 'dibatalkan',
      kitchen_status = 'dibatalkan',
      cancel_reason = 'lainnya'
  WHERE id = v_cancelled_cash_order_id;

  v_result := public.create_order(
    'a9000000-0000-4000-8000-000000000003',
    NULL,
    'Rani',
    '[{"product_id":"c9000000-0000-4000-8000-000000000002","quantity":1,"option_ids":[],"note":null}]'::jsonb,
    'qris',
    '90000000-0000-4000-8000-000000000012'
  );
  IF v_result ->> 'code' <> 'TABLE_UNAVAILABLE' THEN
    RAISE EXCEPTION 'GAGAL: meja nonaktif tidak ditolak';
  END IF;
END;
$$;

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'f9000000-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_cash_order_id uuid := current_setting('makankuy_test.cash_order_id')::uuid;
  v_expired_order_id uuid := current_setting('makankuy_test.expired_cash_order_id')::uuid;
  v_cancelled_order_id uuid := current_setting('makankuy_test.cancelled_cash_order_id')::uuid;
  v_paid_at timestamptz;
  v_result boolean;
BEGIN
  v_result := public.mark_order_paid(v_cash_order_id);
  IF NOT v_result THEN
    RAISE EXCEPTION 'GAGAL: pelunasan kasir yang valid ditolak';
  END IF;

  SELECT paid_at INTO v_paid_at
  FROM public.orders
  WHERE id = v_cash_order_id;

  IF NOT EXISTS (
    SELECT 1
    FROM public.orders
    WHERE id = v_cash_order_id
      AND payment_status = 'lunas'
      AND kitchen_status = 'baru'
      AND paid_marked_by = auth.uid()
      AND paid_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'GAGAL: pelunasan kasir tidak atomik atau tidak mencatat staf';
  END IF;

  IF NOT public.mark_order_paid(v_cash_order_id)
     OR (SELECT paid_at FROM public.orders WHERE id = v_cash_order_id) <> v_paid_at THEN
    RAISE EXCEPTION 'GAGAL: pelunasan kasir tidak idempoten';
  END IF;

  v_result := public.mark_order_paid(v_expired_order_id);
  IF v_result
     OR NOT EXISTS (
       SELECT 1
       FROM public.orders
       WHERE id = v_expired_order_id
         AND payment_status = 'kedaluwarsa'
         AND kitchen_status IS NULL
     ) THEN
    RAISE EXCEPTION 'GAGAL: pelunasan order kedaluwarsa tidak ditolak';
  END IF;

  IF public.mark_order_paid(v_cancelled_order_id) THEN
    RAISE EXCEPTION 'GAGAL: pelunasan order dibatalkan tidak ditolak';
  END IF;
END;
$$;

RESET ROLE;
SELECT set_config('request.jwt.claim.role', 'service_role', true);
SET LOCAL ROLE service_role;

DO $$
DECLARE
  v_qris_order_id uuid := current_setting('makankuy_test.qris_order_id')::uuid;
  v_qris_paid_at timestamptz;
  v_read_expired_order_id uuid;
  v_expired_count integer;
BEGIN
  IF NOT public.mark_order_paid(v_qris_order_id)
     OR NOT public.mark_order_paid(v_qris_order_id) THEN
    RAISE EXCEPTION 'GAGAL: konfirmasi QRIS server tidak idempoten';
  END IF;

  SELECT paid_at INTO v_qris_paid_at
  FROM public.orders
  WHERE id = v_qris_order_id;
  IF NOT EXISTS (
    SELECT 1
    FROM public.orders
    WHERE id = v_qris_order_id
      AND payment_status = 'lunas'
      AND kitchen_status = 'baru'
      AND paid_at = v_qris_paid_at
      AND paid_marked_by IS NULL
  ) THEN
    RAISE EXCEPTION 'GAGAL: konfirmasi QRIS tidak mengaktifkan order secara atomik';
  END IF;

  UPDATE public.orders
  SET created_at = statement_timestamp() - interval '20 minutes',
      expires_at = statement_timestamp() - interval '1 minute'
  WHERE table_id = 'a9000000-0000-4000-8000-000000000002'
    AND payment_status = 'menunggu_pembayaran';

  SELECT id INTO v_read_expired_order_id
  FROM public.orders
  WHERE table_id = 'a9000000-0000-4000-8000-000000000002'
    AND payment_status = 'menunggu_pembayaran'
  ORDER BY order_number
  LIMIT 1;

  IF NOT public.expire_order_if_overdue(v_read_expired_order_id) THEN
    RAISE EXCEPTION 'GAGAL: helper kedaluwarsa tidak mengubah order %', v_read_expired_order_id;
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.orders
    WHERE id = v_read_expired_order_id
      AND payment_status = 'kedaluwarsa'
  ) THEN
    RAISE EXCEPTION 'GAGAL: status order % tidak menjadi kedaluwarsa', v_read_expired_order_id;
  END IF;

  v_expired_count := public.expire_overdue_orders();
  IF v_expired_count < 1
     OR EXISTS (
       SELECT 1
       FROM public.orders
       WHERE table_id = 'a9000000-0000-4000-8000-000000000002'
         AND payment_status = 'menunggu_pembayaran'
     ) THEN
    RAISE EXCEPTION 'GAGAL: sweep order kedaluwarsa tidak mengubah order yang melewati batas waktu';
  END IF;

END;
$$;

RESET ROLE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM cron.job
    WHERE jobname = 'makankuy-expire-overdue-orders'
      AND schedule = '* * * * *'
  ) THEN
    RAISE EXCEPTION 'GAGAL: jadwal pg_cron untuk kedaluwarsa tidak ditemukan';
  END IF;
END;
$$;

ROLLBACK;
