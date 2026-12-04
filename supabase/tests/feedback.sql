BEGIN;

INSERT INTO public.cafe_settings (
  singleton,
  display_name,
  cash_enabled,
  qris_enabled,
  payment_timeout_minutes
)
VALUES (true, 'Makan Kuy feedback test', true, true, 15)
ON CONFLICT (singleton) DO UPDATE
SET display_name = EXCLUDED.display_name,
    cash_enabled = EXCLUDED.cash_enabled,
    qris_enabled = EXCLUDED.qris_enabled,
    payment_timeout_minutes = EXCLUDED.payment_timeout_minutes;

INSERT INTO public.dining_tables (id, public_code, label, is_active)
VALUES ('a9200000-0000-4000-8000-000000000001', 'abcdefgh', 'Meja feedback test', true);

INSERT INTO public.categories (id, name)
VALUES ('b9200000-0000-4000-8000-000000000001', 'Kategori feedback test');

INSERT INTO public.products (id, category_id, name, price_rupiah)
VALUES (
  'c9200000-0000-4000-8000-000000000001',
  'b9200000-0000-4000-8000-000000000001',
  'Produk feedback test',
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
VALUES
  (
    'f9200000-0000-4000-8000-000000000001',
    'authenticated',
    'authenticated',
    'feedback-staff@tests.invalid',
    '',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  ),
  (
    'f9200000-0000-4000-8000-000000000002',
    'authenticated',
    'authenticated',
    'feedback-admin@tests.invalid',
    '',
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
  );

INSERT INTO public.staff_profiles (user_id, role, is_active)
VALUES
  ('f9200000-0000-4000-8000-000000000001', 'staf', true),
  ('f9200000-0000-4000-8000-000000000002', 'admin', true);

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', true);

DO $$
DECLARE
  v_created jsonb;
  v_incomplete jsonb;
  v_token uuid;
  v_incomplete_token uuid;
  v_order_id uuid;
  v_feedback jsonb;
  v_prompt jsonb;
BEGIN
  IF has_function_privilege('anon', 'public.submit_feedback(uuid,smallint,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.get_feedback_prompt_by_token(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.dismiss_feedback_prompt_by_token(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'GAGAL: role publik dapat membaca feedback atau memanggil fungsi token';
  END IF;

  v_created := public.create_order(
    'a9200000-0000-4000-8000-000000000001',
    NULL,
    'Rani',
    '[{"product_id":"c9200000-0000-4000-8000-000000000001","quantity":1,"option_ids":[],"note":null}]'::jsonb,
    'qris',
    '92000000-0000-4000-8000-000000000001'
  );
  v_token := (v_created #>> '{response,token}')::uuid;
  SELECT orders.id INTO v_order_id
  FROM public.orders AS orders
  WHERE orders.token = v_token;
  IF NOT public.mark_order_paid(v_order_id) THEN
    RAISE EXCEPTION 'GAGAL: order feedback tidak dapat dilunasi';
  END IF;
  UPDATE public.orders
  SET kitchen_status = 'selesai'
  WHERE id = v_order_id;

  v_prompt := public.get_feedback_prompt_by_token(v_token);
  IF v_prompt #>> '{show_prompt}' <> 'true' THEN
    RAISE EXCEPTION 'GAGAL: prompt pertama tidak tersedia';
  END IF;

  IF public.dismiss_feedback_prompt_by_token(v_token) #>> '{dismissed}' <> 'true' THEN
    RAISE EXCEPTION 'GAGAL: penutupan prompt tidak tersimpan';
  END IF;
  IF public.get_feedback_prompt_by_token(v_token) #>> '{show_prompt}' <> 'true' THEN
    RAISE EXCEPTION 'GAGAL: prompt tidak muncul sekali setelah dibuka kembali';
  END IF;
  IF public.get_feedback_prompt_by_token(v_token) #>> '{show_prompt}' <> 'false' THEN
    RAISE EXCEPTION 'GAGAL: prompt tampil lebih dari satu kali setelah ditutup';
  END IF;

  v_feedback := public.submit_feedback(v_token, 5::smallint, 'Pelayan ramah');
  IF v_feedback #>> '{submitted}' <> 'true' THEN
    RAISE EXCEPTION 'GAGAL: feedback yang valid tidak tersimpan';
  END IF;
  IF public.submit_feedback(v_token, 1::smallint, 'Pengiriman kedua') #>> '{code}'
     <> 'FEEDBACK_ALREADY_SUBMITTED' THEN
    RAISE EXCEPTION 'GAGAL: pengiriman feedback kedua tidak ditolak';
  END IF;
  IF public.get_feedback_prompt_by_token(v_token) #>> '{show_prompt}' <> 'false'
     OR public.get_feedback_prompt_by_token(v_token) #>> '{feedback_submitted}' <> 'true' THEN
    RAISE EXCEPTION 'GAGAL: feedback terkirim masih menampilkan prompt';
  END IF;

  v_incomplete := public.create_order(
    'a9200000-0000-4000-8000-000000000001',
    NULL,
    'Rani',
    '[{"product_id":"c9200000-0000-4000-8000-000000000001","quantity":1,"option_ids":[],"note":null}]'::jsonb,
    'qris',
    '92000000-0000-4000-8000-000000000002'
  );
  v_incomplete_token := (v_incomplete #>> '{response,token}')::uuid;
  IF public.submit_feedback(v_incomplete_token, 4::smallint, '') #>> '{code}'
     <> 'ORDER_NOT_COMPLETE' THEN
    RAISE EXCEPTION 'GAGAL: feedback sebelum pesanan selesai tidak ditolak';
  END IF;
  PERFORM set_config('test.feedback_order_id', v_order_id::text, true);
END;
$$;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.role', 'anon', true);

DO $$
DECLARE
  v_feedback_count integer;
BEGIN
  SELECT count(*) INTO v_feedback_count
  FROM public.feedback
  WHERE order_id = current_setting('test.feedback_order_id')::uuid;
  IF v_feedback_count <> 0 THEN
    RAISE EXCEPTION 'GAGAL: anon dapat membaca komentar privat';
  END IF;
END;
$$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.role', 'authenticated', true);
SELECT set_config(
  'request.jwt.claim.sub',
  'f9200000-0000-4000-8000-000000000001',
  true
);

DO $$
DECLARE
  v_feedback_count integer;
BEGIN
  SELECT count(*) INTO v_feedback_count
  FROM public.feedback
  WHERE order_id = current_setting('test.feedback_order_id')::uuid;
  IF v_feedback_count <> 0 THEN
    RAISE EXCEPTION 'GAGAL: staf dapat membaca komentar privat';
  END IF;
END;
$$;

SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claim.sub',
  'f9200000-0000-4000-8000-000000000002',
  true
);

DO $$
DECLARE
  v_feedback_count integer;
BEGIN
  SELECT count(*) INTO v_feedback_count
  FROM public.feedback
  WHERE order_id = current_setting('test.feedback_order_id')::uuid;
  IF v_feedback_count <> 1 THEN
    RAISE EXCEPTION 'GAGAL: admin tidak dapat membaca feedback';
  END IF;
END;
$$;

ROLLBACK;
