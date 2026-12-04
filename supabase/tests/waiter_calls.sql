BEGIN;

SELECT set_config('makankuy_test.staff_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.table_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.active_order_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.inactive_order_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.active_token', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.inactive_token', gen_random_uuid()::text, true);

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
  'waiter-' || current_setting('makankuy_test.staff_id') || '@calls.test',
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
  'Meja waiter test'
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
  expires_at
)
VALUES
  (
    current_setting('makankuy_test.active_order_id')::uuid,
    current_setting('makankuy_test.active_token')::uuid,
    'MK-041226-991',
    'Pesanan aktif',
    current_setting('makankuy_test.table_id')::uuid,
    NULL,
    'menunggu_pembayaran',
    'qris',
    'antar',
    18000,
    18000,
    now(),
    now() + interval '15 minutes'
  ),
  (
    current_setting('makankuy_test.inactive_order_id')::uuid,
    current_setting('makankuy_test.inactive_token')::uuid,
    'MK-041226-992',
    'Pesanan kedaluwarsa',
    current_setting('makankuy_test.table_id')::uuid,
    NULL,
    'menunggu_pembayaran',
    'qris',
    'antar',
    18000,
    18000,
    now() - interval '20 minutes',
    now() - interval '5 minutes'
  );

DO $$
DECLARE
  v_first jsonb;
  v_duplicate jsonb;
  v_cooldown jsonb;
  v_after_cooldown jsonb;
  v_inactive jsonb;
  v_call_id uuid;
  v_calls jsonb;
BEGIN
  v_first := public.create_waiter_call(
    current_setting('makankuy_test.active_token')::uuid
  );
  IF v_first ->> 'outcome' <> 'created'
     OR v_first ->> 'retry_after_seconds' <> '120' THEN
    RAISE EXCEPTION 'GAGAL: panggilan pertama tidak dibuat dengan jeda 2 menit';
  END IF;

  v_duplicate := public.create_waiter_call(
    current_setting('makankuy_test.active_token')::uuid
  );
  IF v_duplicate ->> 'outcome' <> 'already_active'
     OR (
       SELECT count(*)
       FROM public.waiter_calls
       WHERE table_id = current_setting('makankuy_test.table_id')::uuid
     ) <> 1 THEN
    RAISE EXCEPTION 'GAGAL: permintaan aktif digandakan';
  END IF;

  SELECT waiter_calls.id
  INTO v_call_id
  FROM public.waiter_calls AS waiter_calls
  WHERE waiter_calls.table_id =
    current_setting('makankuy_test.table_id')::uuid;

  UPDATE public.waiter_calls
  SET status = 'selesai'
  WHERE id = v_call_id;

  v_cooldown := public.create_waiter_call(
    current_setting('makankuy_test.active_token')::uuid
  );
  IF v_cooldown ->> 'outcome' <> 'cooldown'
     OR (v_cooldown ->> 'retry_after_seconds')::integer NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'GAGAL: panggilan selesai tidak menerapkan cooldown';
  END IF;

  UPDATE public.waiter_calls
  SET created_at = now() - interval '2 minutes 1 second'
  WHERE id = v_call_id;

  v_after_cooldown := public.create_waiter_call(
    current_setting('makankuy_test.active_token')::uuid
  );
  IF v_after_cooldown ->> 'outcome' <> 'created'
     OR (
       SELECT count(*)
       FROM public.waiter_calls
       WHERE table_id = current_setting('makankuy_test.table_id')::uuid
     ) <> 2 THEN
    RAISE EXCEPTION 'GAGAL: panggilan baru tidak dapat dibuat setelah cooldown';
  END IF;

  v_inactive := public.create_waiter_call(
    current_setting('makankuy_test.inactive_token')::uuid
  );
  IF v_inactive ->> 'code' <> 'ORDER_NOT_ACTIVE' THEN
    RAISE EXCEPTION 'GAGAL: pesanan kedaluwarsa dapat memanggil pelayan';
  END IF;

  SELECT waiter_calls.id
  INTO v_call_id
  FROM public.waiter_calls AS waiter_calls
  WHERE waiter_calls.table_id =
    current_setting('makankuy_test.table_id')::uuid
    AND waiter_calls.status = 'baru';

  PERFORM set_config('makankuy_test.call_id', v_call_id::text, true);
END;
$$;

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
  v_call_id uuid := current_setting('makankuy_test.call_id')::uuid;
  v_calls jsonb;
BEGIN
  IF has_table_privilege('authenticated', 'public.waiter_calls', 'UPDATE') THEN
    RAISE EXCEPTION 'GAGAL: klien dapat mengubah panggilan langsung';
  END IF;

  v_calls := public.get_staff_waiter_calls();
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_calls) AS item
    WHERE item ->> 'table_label' = 'Meja waiter test'
      AND item ->> 'order_number' = 'MK-041226-991'
  ) THEN
    RAISE EXCEPTION 'GAGAL: daftar staf tidak menampilkan meja dan pesanan';
  END IF;

  PERFORM public.transition_waiter_call(v_call_id, 'diterima');
  IF NOT EXISTS (
    SELECT 1
    FROM public.waiter_calls
    WHERE id = v_call_id
      AND status = 'diterima'
      AND handled_by = current_setting('makankuy_test.staff_id')::uuid
      AND handled_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'GAGAL: aksi Terima tidak mencatat staf dan waktu';
  END IF;

  PERFORM public.transition_waiter_call(v_call_id, 'selesai');
  IF NOT EXISTS (
    SELECT 1
    FROM public.waiter_calls
    WHERE id = v_call_id
      AND status = 'selesai'
      AND handled_by = current_setting('makankuy_test.staff_id')::uuid
      AND handled_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'GAGAL: aksi Selesai tidak menyimpan status akhir';
  END IF;
END;
$$;

ROLLBACK;
