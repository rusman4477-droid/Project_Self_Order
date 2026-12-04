BEGIN;

SELECT set_config('makankuy_test.table_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.category_id', gen_random_uuid()::text, true);
SELECT set_config('makankuy_test.product_id', gen_random_uuid()::text, true);

INSERT INTO public.cafe_settings (
  singleton,
  display_name,
  tax_basis_points,
  service_fee_basis_points,
  payment_timeout_minutes,
  qris_enabled,
  cash_enabled
)
VALUES (true, 'Makan Kuy menu snapshot test', 0, 0, 15, true, true)
ON CONFLICT (singleton) DO UPDATE
SET display_name = EXCLUDED.display_name,
    tax_basis_points = EXCLUDED.tax_basis_points,
    service_fee_basis_points = EXCLUDED.service_fee_basis_points,
    payment_timeout_minutes = EXCLUDED.payment_timeout_minutes,
    qris_enabled = EXCLUDED.qris_enabled,
    cash_enabled = EXCLUDED.cash_enabled;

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

INSERT INTO public.dining_tables (id, public_code, label, is_active)
VALUES (
  current_setting('makankuy_test.table_id')::uuid,
  current_setting('makankuy_test.table_code'),
  'Meja menu snapshot test',
  true
);

INSERT INTO public.categories (id, name)
VALUES (
  current_setting('makankuy_test.category_id')::uuid,
  'Kategori menu snapshot test'
);

INSERT INTO public.products (id, category_id, name, price_rupiah)
VALUES (
  current_setting('makankuy_test.product_id')::uuid,
  current_setting('makankuy_test.category_id')::uuid,
  'Produk menu snapshot test',
  25000
);

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', true);

DO $$
DECLARE
  v_result jsonb;
  v_order_id uuid;
BEGIN
  v_result := public.create_order(
    current_setting('makankuy_test.table_id')::uuid,
    NULL,
    'Uji snapshot',
    jsonb_build_array(
      jsonb_build_object(
        'product_id', current_setting('makankuy_test.product_id'),
        'quantity', 1,
        'option_ids', '[]'::jsonb,
        'note', NULL
      )
    ),
    'kasir',
    gen_random_uuid()
  );

  IF v_result ->> 'ok' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'GAGAL: order snapshot untuk menu tidak berhasil dibuat';
  END IF;

  SELECT id INTO v_order_id
  FROM public.orders
  WHERE order_number = v_result #>> '{response,order_number}';

  IF NOT EXISTS (
    SELECT 1
    FROM public.order_items
    WHERE order_id = v_order_id
      AND product_name_snapshot = 'Produk menu snapshot test'
      AND unit_price_rupiah = 25000
  ) THEN
    RAISE EXCEPTION 'GAGAL: order tidak menyimpan snapshot nama dan harga menu';
  END IF;

  UPDATE public.products
  SET name = 'Produk menu setelah perubahan',
      price_rupiah = 27000
  WHERE id = current_setting('makankuy_test.product_id')::uuid;

  IF NOT EXISTS (
    SELECT 1
    FROM public.order_items
    WHERE order_id = v_order_id
      AND product_name_snapshot = 'Produk menu snapshot test'
      AND unit_price_rupiah = 25000
  ) THEN
    RAISE EXCEPTION 'GAGAL: perubahan katalog mengubah item pada order lama';
  END IF;
END;
$$;

ROLLBACK;
