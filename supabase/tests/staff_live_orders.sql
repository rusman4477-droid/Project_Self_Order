BEGIN;

SELECT set_config('makankuy_test.staff_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.table_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.unpaid_order_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.paid_order_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.expired_order_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.cancelled_order_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.completed_order_id', gen_random_uuid()::text, true);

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
  current_setting('makankuy_test.staff_id')::uuid,
  'authenticated',
  'authenticated',
  'staff-' || current_setting('makankuy_test.staff_id') || '@live-orders.test',
  '',
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
);

INSERT INTO public.staff_profiles (user_id, role)
VALUES (current_setting('makankuy_test.staff_id')::uuid, 'staf');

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
  'Meja live orders test'
);

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', true);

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
  created_at,
  expires_at,
  paid_at,
  paid_marked_by
)
VALUES
  (
    current_setting('makankuy_test.unpaid_order_id')::uuid,
    gen_random_uuid(),
    'MK-231126-991',
    'Pesanan belum lunas',
    current_setting('makankuy_test.table_id')::uuid,
    NULL,
    'menunggu_pembayaran',
    'kasir',
    'antar',
    18000,
    18000,
    now(),
    now() + interval '15 minutes',
    NULL,
    NULL
  ),
  (
    current_setting('makankuy_test.paid_order_id')::uuid,
    gen_random_uuid(),
    'MK-231126-992',
    'Pesanan lunas',
    current_setting('makankuy_test.table_id')::uuid,
    'baru',
    'lunas',
    'qris',
    'counter',
    18000,
    18000,
    now(),
    now() + interval '15 minutes',
    now(),
    NULL
  ),
  (
    current_setting('makankuy_test.expired_order_id')::uuid,
    gen_random_uuid(),
    'MK-231126-993',
    'Pesanan kedaluwarsa',
    current_setting('makankuy_test.table_id')::uuid,
    NULL,
    'menunggu_pembayaran',
    'kasir',
    'antar',
    18000,
    18000,
    now() - interval '16 minutes',
    now() - interval '1 minute',
    NULL,
    NULL
  );

INSERT INTO public.order_items (
  order_id,
  product_name_snapshot,
  unit_price_rupiah,
  quantity,
  note,
  subtotal_rupiah
)
VALUES (
  current_setting('makankuy_test.paid_order_id')::uuid,
  'Kopi uji',
  9000,
  2,
  'Es sedikit',
  18000
);

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config(
  'request.jwt.claim.sub',
  current_setting('makankuy_test.staff_id'),
  true
);

DO $$
DECLARE
  v_orders jsonb;
  v_result jsonb;
  v_fixture_count integer;
  v_order_id uuid := current_setting('makankuy_test.paid_order_id')::uuid;
  v_unpaid_id uuid := current_setting('makankuy_test.unpaid_order_id')::uuid;
  v_expired_id uuid := current_setting('makankuy_test.expired_order_id')::uuid;
BEGIN
  IF has_table_privilege('authenticated', 'public.orders', 'INSERT')
     OR has_table_privilege('authenticated', 'public.orders', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.orders', 'DELETE') THEN
    RAISE EXCEPTION 'GAGAL: klien dapat mengubah data order langsung';
  END IF;

  v_orders := public.get_staff_orders();
  SELECT count(*)
  INTO v_fixture_count
  FROM jsonb_array_elements(v_orders) AS item
  WHERE item ->> 'id' IN (
    current_setting('makankuy_test.unpaid_order_id'),
    current_setting('makankuy_test.expired_order_id'),
    current_setting('makankuy_test.paid_order_id')
  );
  IF v_fixture_count <> 3
     OR NOT EXISTS (
       SELECT 1
       FROM jsonb_array_elements(v_orders) AS item
       WHERE item ->> 'id' = current_setting('makankuy_test.unpaid_order_id')
         AND item ->> 'payment_method' = 'kasir'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM jsonb_array_elements(v_orders) AS item
       WHERE item ->> 'id' = current_setting('makankuy_test.expired_order_id')
         AND item ->> 'payment_status' = 'menunggu_pembayaran'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM jsonb_array_elements(v_orders) AS item
       WHERE item ->> 'id' = current_setting('makankuy_test.paid_order_id')
         AND item ->> 'kitchen_status' = 'baru'
         AND item #>> '{items,0,note}' = 'Es sedikit'
         AND item ->> 'table_label' = 'Meja live orders test'
     ) THEN
    RAISE EXCEPTION 'GAGAL: antrean staf salah menyaring atau kehilangan snapshot order';
  END IF;

  IF NOT public.mark_order_paid(v_unpaid_id) THEN
    RAISE EXCEPTION 'GAGAL: pembayaran kasir aktif tidak dapat ditandai lunas';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.orders AS orders
    WHERE orders.id = v_unpaid_id
      AND orders.payment_status = 'lunas'
      AND orders.kitchen_status = 'baru'
      AND orders.paid_at IS NOT NULL
      AND orders.paid_marked_by =
        current_setting('makankuy_test.staff_id')::uuid
  ) THEN
    RAISE EXCEPTION 'GAGAL: staf atau waktu pelunasan tidak tercatat';
  END IF;
  IF public.mark_order_paid(v_expired_id) THEN
    RAISE EXCEPTION 'GAGAL: pembayaran kasir kedaluwarsa berhasil dilunasi';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.orders AS orders
    WHERE orders.id = v_expired_id
      AND orders.payment_status = 'kedaluwarsa'
      AND orders.kitchen_status IS NULL
  ) THEN
    RAISE EXCEPTION 'GAGAL: pesanan kedaluwarsa tidak ditandai dengan benar';
  END IF;

  v_result := public.transition_order_kitchen_status(v_order_id, 'siap');
  IF v_result ->> 'ok' <> 'false'
     OR v_result ->> 'code' <> 'INVALID_TRANSITION' THEN
    RAISE EXCEPTION 'GAGAL: transisi status dapur dapat melompat';
  END IF;

  v_result := public.transition_order_kitchen_status(
    v_order_id,
    'sedang_disiapkan'
  );
  IF v_result ->> 'ok' <> 'true' THEN
    RAISE EXCEPTION 'GAGAL: transisi valid ke sedang disiapkan ditolak';
  END IF;

  v_result := public.transition_order_kitchen_status(
    v_order_id,
    'sedang_disiapkan'
  );
  IF v_result ->> 'ok' <> 'false'
     OR v_result ->> 'code' <> 'INVALID_TRANSITION' THEN
    RAISE EXCEPTION 'GAGAL: permintaan staf kedua mengulang transisi yang sudah berubah';
  END IF;

  v_result := public.cancel_order(
    v_order_id,
    'stok_habis',
    'Bahan tidak tersedia'
  );
  IF v_result ->> 'ok' <> 'true'
     OR v_result ->> 'payment_status' <> 'perlu_dikembalikan' THEN
    RAISE EXCEPTION 'GAGAL: pembatalan order lunas tidak mencatat refund';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.orders AS orders
    WHERE orders.id = v_order_id
      AND orders.kitchen_status = 'dibatalkan'
      AND orders.payment_status = 'perlu_dikembalikan'
      AND orders.cancel_reason = 'stok_habis'
      AND orders.cancel_note = 'Bahan tidak tersedia'
      AND orders.paid_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'GAGAL: catatan pembatalan atau data pelunasan berubah';
  END IF;
END;
$$;

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', true);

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
  created_at,
  expires_at,
  paid_at
)
VALUES (
  current_setting('makankuy_test.cancelled_order_id')::uuid,
  gen_random_uuid(),
  'MK-231126-994',
  'Pesanan siap',
  current_setting('makankuy_test.table_id')::uuid,
  'siap',
  'lunas',
  'qris',
  'antar',
  18000,
  18000,
  now() - interval '10 minutes',
  now() + interval '5 minutes',
  now() - interval '10 minutes'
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
  created_at,
  expires_at,
  paid_at
)
VALUES (
  current_setting('makankuy_test.completed_order_id')::uuid,
  gen_random_uuid(),
  'MK-231126-995',
  'Pesanan selesai',
  current_setting('makankuy_test.table_id')::uuid,
  'selesai',
  'lunas',
  'qris',
  'antar',
  18000,
  18000,
  now() - interval '10 minutes',
  now() + interval '5 minutes',
  now() - interval '10 minutes'
);

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config(
  'request.jwt.claim.sub',
  current_setting('makankuy_test.staff_id'),
  true
);

DO $$
DECLARE
  v_result jsonb;
BEGIN
  v_result := public.cancel_order(
    current_setting('makankuy_test.cancelled_order_id')::uuid,
    'lainnya',
    NULL
  );
  IF v_result ->> 'ok' <> 'true' THEN
    RAISE EXCEPTION 'GAGAL: pesanan berstatus siap tidak dapat dibatalkan';
  END IF;

  v_result := public.cancel_order(
    current_setting('makankuy_test.completed_order_id')::uuid,
    'lainnya',
    NULL
  );
  IF v_result ->> 'ok' <> 'false'
     OR v_result ->> 'code' <> 'ORDER_NOT_CANCELLABLE' THEN
    RAISE EXCEPTION 'GAGAL: pesanan selesai dapat dibatalkan';
  END IF;
END;
$$;

ROLLBACK;
