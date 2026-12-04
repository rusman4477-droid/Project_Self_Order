BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.cafe_settings
    WHERE singleton
  ) THEN
    RAISE EXCEPTION 'GAGAL: pengaturan kafe seed tidak ditemukan';
  END IF;

  BEGIN
    UPDATE public.cafe_settings
    SET qris_enabled = false,
        cash_enabled = false
    WHERE singleton;
    RAISE EXCEPTION 'GAGAL: semua metode pembayaran dapat dimatikan';
  EXCEPTION
    WHEN check_violation THEN
      NULL;
  END;
END;
$$;

DO $$
DECLARE
  v_table_id uuid;
  v_old_code text;
  v_new_code text;
  v_is_valid boolean;
  v_alphabet constant text := '23456789abcdefghjkmnpqrstuvwxyz';
BEGIN
  SELECT id, public_code
  INTO v_table_id, v_old_code
  FROM public.dining_tables
  WHERE is_active
  ORDER BY id
  LIMIT 1;

  IF v_table_id IS NULL THEN
    RAISE EXCEPTION 'GAGAL: meja aktif untuk pengujian kode tidak ditemukan';
  END IF;

  LOOP
    SELECT string_agg(
      substr(v_alphabet, floor(random() * length(v_alphabet) + 1)::integer, 1),
      ''
    )
    INTO v_new_code
    FROM generate_series(1, 8);

    EXIT WHEN v_new_code <> v_old_code
      AND NOT EXISTS (
        SELECT 1
        FROM public.dining_tables
        WHERE public_code = v_new_code
      );
  END LOOP;

  UPDATE public.dining_tables
  SET public_code = v_new_code
  WHERE id = v_table_id;

  SELECT is_valid
  INTO v_is_valid
  FROM public.validate_table_code(v_old_code);
  IF COALESCE(v_is_valid, false) THEN
    RAISE EXCEPTION 'GAGAL: kode meja lama masih dapat divalidasi';
  END IF;

  SELECT is_valid
  INTO v_is_valid
  FROM public.validate_table_code(v_new_code);
  IF NOT COALESCE(v_is_valid, false) THEN
    RAISE EXCEPTION 'GAGAL: kode meja baru tidak dapat divalidasi';
  END IF;
END;
$$;

ROLLBACK;
