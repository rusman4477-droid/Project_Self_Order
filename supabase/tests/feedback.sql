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
    'staf@contoh.test',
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
    'admin@contoh.test',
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
     OR has_function_privilege('anon', 'public.dismiss_feedback_prompt_by_token(uuid)', 'EXECUTE')
     OR has_function_privilege(
       'anon',
       'public.get_admin_feedback_summary(date,date)',
       'EXECUTE'
     ) THEN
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
  v_prompt := public.get_feedback_prompt_by_token(v_token);
  IF v_prompt ? 'followup_status'
     OR v_prompt ? 'internal_note'
     OR v_prompt ? 'private_comment' THEN
    RAISE EXCEPTION 'GAGAL: status prompt pelanggan membuka kolom admin';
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
  v_read_denied boolean := false;
  v_write_denied boolean := false;
BEGIN
  IF has_table_privilege('anon', 'public.feedback', 'SELECT')
     OR has_table_privilege('anon', 'public.feedback', 'INSERT')
     OR has_table_privilege('anon', 'public.feedback', 'UPDATE')
     OR has_table_privilege('anon', 'public.feedback', 'DELETE') THEN
    RAISE EXCEPTION 'GAGAL: anon memiliki grant langsung ke feedback';
  END IF;

  BEGIN
    SELECT count(*) INTO v_feedback_count
    FROM public.feedback
    WHERE order_id = current_setting('test.feedback_order_id')::uuid;
    IF v_feedback_count <> 0 THEN
      RAISE EXCEPTION 'GAGAL: anon dapat membaca komentar privat';
    END IF;
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_read_denied := true;
  END;

  IF NOT v_read_denied AND v_feedback_count <> 0 THEN
    RAISE EXCEPTION 'GAGAL: anon dapat membaca komentar privat';
  END IF;

  BEGIN
    INSERT INTO public.feedback (order_id, rating, private_comment)
    VALUES (
      current_setting('test.feedback_order_id')::uuid,
      1,
      'Tidak boleh ditulis anon'
    );
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_write_denied := true;
  END;
  IF NOT v_write_denied THEN
    RAISE EXCEPTION 'GAGAL: anon dapat menulis feedback';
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
  v_rows integer;
  v_summary record;
BEGIN
  SELECT count(*) INTO v_feedback_count
  FROM public.feedback
  WHERE order_id = current_setting('test.feedback_order_id')::uuid;
  IF v_feedback_count <> 0 THEN
    RAISE EXCEPTION 'GAGAL: staf@contoh.test dapat membaca feedback';
  END IF;

  UPDATE public.feedback
  SET followup_status = 'sudah_dibaca',
      internal_note = 'Tidak boleh ditulis staf'
  WHERE order_id = current_setting('test.feedback_order_id')::uuid;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'GAGAL: staf@contoh.test dapat mengubah tindak lanjut';
  END IF;

  SELECT * INTO v_summary
  FROM public.get_admin_feedback_summary(NULL, NULL);
  IF v_summary.rating_count <> 0 OR v_summary.rating_average IS NOT NULL THEN
    RAISE EXCEPTION 'GAGAL: ringkasan feedback tidak dibatasi oleh RLS staf';
  END IF;

  IF has_table_privilege('authenticated', 'public.feedback', 'INSERT')
     OR has_table_privilege('authenticated', 'public.feedback', 'DELETE')
     OR has_column_privilege(
       'authenticated',
       'public.feedback',
       'private_comment',
       'UPDATE'
     )
     OR has_column_privilege(
       'authenticated',
       'public.feedback',
       'rating',
       'UPDATE'
     )
     OR has_column_privilege(
       'authenticated',
       'public.feedback',
       'order_id',
       'UPDATE'
     ) THEN
    RAISE EXCEPTION 'GAGAL: akun staf memiliki grant tulis di luar tindak lanjut';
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
  v_feedback_id uuid;
  v_feedback_date date;
  v_expected_count bigint;
  v_expected_average numeric;
  v_actual_count bigint;
  v_actual_average numeric;
  v_rows integer;
  v_followup_updated_at timestamptz;
  v_rejected boolean;
BEGIN
  SELECT count(*) INTO v_feedback_count
  FROM public.feedback
  WHERE order_id = current_setting('test.feedback_order_id')::uuid;
  IF v_feedback_count <> 1 THEN
    RAISE EXCEPTION 'GAGAL: admin tidak dapat membaca feedback';
  END IF;

  SELECT feedback.id,
         (feedback.created_at AT TIME ZONE 'Asia/Makassar')::date
  INTO v_feedback_id, v_feedback_date
  FROM public.feedback AS feedback
  WHERE feedback.order_id =
    current_setting('test.feedback_order_id')::uuid;

  SELECT count(*)::bigint, avg(feedback.rating)::numeric
  INTO v_expected_count, v_expected_average
  FROM public.feedback AS feedback
  WHERE (feedback.created_at AT TIME ZONE 'Asia/Makassar')::date =
    v_feedback_date;

  SELECT summary.rating_count, summary.rating_average
  INTO v_actual_count, v_actual_average
  FROM public.get_admin_feedback_summary(v_feedback_date, v_feedback_date)
    AS summary;
  IF v_actual_count IS DISTINCT FROM v_expected_count
     OR v_actual_average IS DISTINCT FROM v_expected_average THEN
    RAISE EXCEPTION 'GAGAL: ringkasan tidak cocok dengan rating dalam rentang WITA';
  END IF;

  UPDATE public.feedback
  SET followup_status = 'ditangani',
      internal_note = 'Pesanan sudah ditindaklanjuti.'
  WHERE id = v_feedback_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'GAGAL: admin tidak dapat memperbarui tindak lanjut';
  END IF;
  SELECT feedback.followup_updated_at
  INTO v_followup_updated_at
  FROM public.feedback AS feedback
  WHERE feedback.id = v_feedback_id;
  IF v_followup_updated_at IS NULL THEN
    RAISE EXCEPTION 'GAGAL: waktu tindak lanjut tidak dibuat server';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.feedback SET rating = 1 WHERE id = v_feedback_id;
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'GAGAL: admin dapat mengubah rating pelanggan';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.feedback
    SET private_comment = 'Komentar diubah'
    WHERE id = v_feedback_id;
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'GAGAL: admin dapat mengubah komentar pelanggan';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.feedback
    SET order_id = gen_random_uuid()
    WHERE id = v_feedback_id;
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'GAGAL: admin dapat mengubah order_id feedback';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.feedback
    SET followup_updated_at = now()
    WHERE id = v_feedback_id;
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'GAGAL: admin dapat menulis timestamp tindak lanjut langsung';
  END IF;

  IF NOT has_column_privilege(
       'authenticated',
       'public.feedback',
       'followup_status',
       'UPDATE'
     )
     OR NOT has_column_privilege(
       'authenticated',
       'public.feedback',
       'internal_note',
       'UPDATE'
     )
     OR has_column_privilege(
       'authenticated',
       'public.feedback',
       'followup_updated_at',
       'UPDATE'
     ) THEN
    RAISE EXCEPTION 'GAGAL: grant kolom tindak lanjut tidak sesuai';
  END IF;

  IF has_table_privilege('authenticated', 'public.feedback', 'INSERT')
     OR has_table_privilege('authenticated', 'public.feedback', 'DELETE') THEN
    RAISE EXCEPTION 'GAGAL: admin dapat menambah atau menghapus feedback';
  END IF;

  v_rejected := false;
  BEGIN
    UPDATE public.feedback
    SET internal_note = repeat('a', 501)
    WHERE id = v_feedback_id;
  EXCEPTION
    WHEN check_violation THEN
      v_rejected := true;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'GAGAL: server tidak membatasi catatan internal 500 karakter';
  END IF;
END;
$$;

ROLLBACK;
