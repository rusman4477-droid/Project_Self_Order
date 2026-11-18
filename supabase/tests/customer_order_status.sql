BEGIN;

INSERT INTO public.cafe_settings (
  singleton,
  display_name,
  cash_enabled,
  qris_enabled,
  payment_timeout_minutes
)
VALUES (true, 'Makan Kuy order status test', true, true, 15)
ON CONFLICT (singleton) DO UPDATE
SET display_name = EXCLUDED.display_name,
    cash_enabled = EXCLUDED.cash_enabled,
    qris_enabled = EXCLUDED.qris_enabled,
    payment_timeout_minutes = EXCLUDED.payment_timeout_minutes;

INSERT INTO public.dining_tables (id, public_code, label, is_active)
VALUES ('a9100000-0000-4000-8000-000000000001', '23456789', 'Meja status test', true);

INSERT INTO public.categories (id, name)
VALUES ('b9100000-0000-4000-8000-000000000001', 'Kategori status test');

INSERT INTO public.products (id, category_id, name, price_rupiah)
VALUES (
  'c9100000-0000-4000-8000-000000000001',
  'b9100000-0000-4000-8000-000000000001',
  'Produk status test',
  12000
);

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
  'f9100000-0000-4000-8000-000000000001',
  'authenticated',
  'authenticated',
  'receipt-staff@tests.invalid',
  '',
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
);

INSERT INTO public.staff_profiles (user_id, role, is_active)
VALUES ('f9100000-0000-4000-8000-000000000001', 'staf', true);

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', true);

DO $$
DECLARE
  v_created jsonb;
  v_order jsonb;
  v_switch jsonb;
  v_token uuid;
  v_order_id uuid;
  v_paid_created jsonb;
  v_paid_order jsonb;
BEGIN
  IF has_function_privilege('anon', 'public.get_order_by_token(uuid)', 'EXECUTE')
     OR has_function_privilege(
       'authenticated',
       'public.switch_order_to_cashier(uuid)',
       'EXECUTE'
     )
     OR has_function_privilege(
       'anon',
       'public.get_order_receipt_for_staff(uuid)',
       'EXECUTE'
     )
     OR has_function_privilege(
       'anon',
       'public.build_order_receipt(uuid)',
       'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'GAGAL: fungsi order pelanggan dapat dipanggil langsung tanpa service role';
  END IF;

  v_created := public.create_order(
    'a9100000-0000-4000-8000-000000000001',
    NULL,
    'Rani',
    '[{"product_id":"c9100000-0000-4000-8000-000000000001","quantity":1,"option_ids":[],"note":"Es sedikit"}]'::jsonb,
    'qris',
    '91000000-0000-4000-8000-000000000001'
  );
  v_token := (v_created #>> '{response,token}')::uuid;
  SELECT orders.id
  INTO v_order_id
  FROM public.orders AS orders
  WHERE orders.token = v_token;

  v_order := public.get_order_by_token(v_token);
  IF v_order #>> '{order,payment_status}' <> 'menunggu_pembayaran'
     OR v_order #>> '{order,kitchen_status}' IS NOT NULL
     OR v_order #> '{order,receipt}' IS DISTINCT FROM 'null'::jsonb
     OR v_order #>> '{order,items,0,name}' <> 'Produk status test' THEN
    RAISE EXCEPTION 'GAGAL: lookup token mengembalikan status atau snapshot yang keliru';
  END IF;

  INSERT INTO public.payment_attempts (
    order_id,
    provider_order_id,
    status,
    amount_rupiah
  )
  VALUES (
    v_order_id,
    'MK-STATUS-TEST-1',
    'menunggu_pembayaran',
    12000
  );

  v_switch := public.switch_order_to_cashier(v_token);
  IF v_switch ->> 'ok' <> 'false'
     OR v_switch ->> 'code' <> 'ATTEMPT_IN_PROGRESS' THEN
    RAISE EXCEPTION 'GAGAL: metode pindah ke kasir saat QRIS pending tidak ditolak';
  END IF;

  UPDATE public.payment_attempts
  SET status = 'gagal',
      provider_status = 'deny'
  WHERE order_id = v_order_id;

  v_switch := public.switch_order_to_cashier(v_token);
  IF v_switch ->> 'ok' <> 'true'
     OR v_switch ->> 'payment_method' <> 'kasir' THEN
    RAISE EXCEPTION 'GAGAL: metode kasir tidak dapat dipilih setelah QRIS terminal';
  END IF;

  v_paid_created := public.create_order(
    'a9100000-0000-4000-8000-000000000001',
    NULL,
    'Rani',
    '[{"product_id":"c9100000-0000-4000-8000-000000000001","quantity":2,"option_ids":[],"note":null}]'::jsonb,
    'qris',
    '91000000-0000-4000-8000-000000000002'
  );
  v_token := (v_paid_created #>> '{response,token}')::uuid;
  SELECT orders.id
  INTO v_order_id
  FROM public.orders AS orders
  WHERE orders.token = v_token;

  IF NOT public.mark_order_paid(v_order_id) THEN
    RAISE EXCEPTION 'GAGAL: fixture order QRIS tidak dapat dilunasi';
  END IF;

  v_paid_order := public.get_order_by_token(v_token);
  IF v_paid_order #>> '{order,payment_status}' <> 'lunas'
     OR v_paid_order #>> '{order,kitchen_status}' <> 'baru'
     OR v_paid_order #> '{order,receipt}' IS NULL
     OR v_paid_order #>> '{order,receipt,total_rupiah}' <> '24000'
     OR v_paid_order #>> '{order,receipt,cafe_name}' <> 'Makan Kuy order status test'
     OR v_paid_order #>> '{order,receipt,items,0,unit_total_rupiah}' <> '12000' THEN
    RAISE EXCEPTION 'GAGAL: data nota tidak tersedia hanya setelah pembayaran lunas';
  END IF;

  PERFORM set_config('test.receipt_order_id', v_order_id::text, true);
END;
$$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config(
  'request.jwt.claim.sub',
  'f9100000-0000-4000-8000-000000000001',
  true
);

DO $$
DECLARE
  v_receipt jsonb;
BEGIN
  v_receipt := public.get_order_receipt_for_staff(
    current_setting('test.receipt_order_id')::uuid
  );
  IF v_receipt #>> '{ok}' <> 'true'
     OR v_receipt #>> '{order,order_number}' !~ '^MK-[0-9]{6}-[0-9]{3,}$'
     OR v_receipt #>> '{order,receipt,cafe_name}' <> 'Makan Kuy order status test'
     OR v_receipt #> '{order,token}' IS NOT NULL THEN
    RAISE EXCEPTION 'GAGAL: endpoint nota staf tidak mengembalikan snapshot aman';
  END IF;
END;
$$;

ROLLBACK;
