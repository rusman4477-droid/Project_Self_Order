CREATE FUNCTION public.get_public_product_options(p_product_id uuid)
RETURNS TABLE (
  group_id uuid,
  group_name text,
  is_required boolean,
  min_selections integer,
  max_selections integer,
  sort_order integer,
  choice_id uuid,
  choice_name text,
  price_delta_rupiah integer,
  choice_sort_order integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    option_group.id,
    option_group.name,
    product_group.is_required,
    product_group.min_selections,
    product_group.max_selections,
    product_group.sort_order,
    option_choice.id,
    option_choice.name,
    option_choice.price_delta_rupiah,
    option_choice.sort_order
  FROM public.product_option_groups AS product_group
  JOIN public.option_groups AS option_group
    ON option_group.id = product_group.group_id
  JOIN public.option_choices AS option_choice
    ON option_choice.group_id = option_group.id
  JOIN public.products AS product
    ON product.id = product_group.product_id
  WHERE product_group.product_id = p_product_id
    AND product.is_active
    AND product.is_available
    AND public.is_public_option_group(option_group.id)
    AND option_choice.is_active
  ORDER BY product_group.sort_order, option_group.sort_order, option_choice.sort_order, option_choice.name;
$$;

CREATE FUNCTION public.get_public_cart_preview(p_items jsonb)
RETURNS TABLE (
  is_valid boolean,
  issue_code text,
  issue_message text,
  subtotal_rupiah integer,
  tax_rupiah integer,
  service_fee_rupiah integer,
  total_rupiah integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_item jsonb;
  v_product_id uuid;
  v_quantity integer;
  v_choice_ids jsonb;
  v_note text;
  v_subtotal integer := 0;
  v_tax_basis_points integer := 0;
  v_service_basis_points integer := 0;
  v_tax integer := 0;
  v_service integer := 0;
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RETURN QUERY SELECT false, 'empty_cart', 'Keranjang masih kosong.', 0, 0, 0, 0;
    RETURN;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_item) <> 'object'
      OR NOT (v_item ? 'product_id')
      OR NOT (v_item ? 'choice_ids')
      OR NOT (v_item ? 'quantity')
      OR NOT (v_item ? 'note') THEN
      RETURN QUERY SELECT false, 'invalid_cart', 'Data keranjang tidak valid.', 0, 0, 0, 0;
      RETURN;
    END IF;

    BEGIN
      v_product_id := (v_item ->> 'product_id')::uuid;
      v_quantity := (v_item ->> 'quantity')::integer;
    EXCEPTION WHEN others THEN
      RETURN QUERY SELECT false, 'invalid_cart', 'Data keranjang tidak valid.', 0, 0, 0, 0;
      RETURN;
    END;

    v_choice_ids := v_item -> 'choice_ids';
    v_note := v_item ->> 'note';

    IF v_quantity IS NULL OR v_quantity < 1 OR v_quantity > 100 THEN
      RETURN QUERY SELECT false, 'invalid_quantity', 'Jumlah item tidak valid.', 0, 0, 0, 0;
      RETURN;
    END IF;
    IF char_length(COALESCE(v_note, '')) > 140 THEN
      RETURN QUERY SELECT false, 'note_too_long', 'Catatan per item maksimal 140 karakter.', 0, 0, 0, 0;
      RETURN;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.products AS product
      WHERE product.id = v_product_id
        AND product.is_active
        AND product.is_available
    ) THEN
      RETURN QUERY SELECT false, 'product_unavailable',
        'Ada produk yang sudah habis atau tidak tersedia. Hapus atau ganti item tersebut.',
        0, 0, 0, 0;
      RETURN;
    END IF;

    SELECT v_subtotal + (
      product.price_rupiah
      + COALESCE((
        SELECT sum(option_choice.price_delta_rupiah)
        FROM public.option_choices AS option_choice
        WHERE option_choice.id IN (
          SELECT (choice_id.value #>> '{}')::uuid
          FROM jsonb_array_elements(v_choice_ids) AS choice_id(value)
        )
        AND option_choice.is_active
      ), 0)
    ) * v_quantity
    INTO v_subtotal
    FROM public.products AS product
    WHERE product.id = v_product_id;

    IF EXISTS (
      SELECT 1
      FROM public.product_option_groups AS product_group
      JOIN public.option_groups AS option_group
        ON option_group.id = product_group.group_id
      WHERE product_group.product_id = v_product_id
        AND public.is_public_option_group(option_group.id)
        AND (
          (
            SELECT count(*)
            FROM jsonb_array_elements(v_choice_ids) AS choice_id(value)
            JOIN public.option_choices AS option_choice
              ON option_choice.id = (choice_id.value #>> '{}')::uuid
            JOIN public.product_option_groups AS choice_group
              ON choice_group.product_id = v_product_id
              AND choice_group.group_id = option_choice.group_id
            WHERE choice_group.group_id = product_group.group_id
          )
          NOT BETWEEN product_group.min_selections AND product_group.max_selections
        )
    ) THEN
      RETURN QUERY SELECT false, 'invalid_options',
        'Ada pilihan produk yang wajib dipilih atau melewati batas pilihan. Periksa item tersebut.',
        0, 0, 0, 0;
      RETURN;
    END IF;
  END LOOP;

  SELECT settings.tax_basis_points, settings.service_fee_basis_points
  INTO v_tax_basis_points, v_service_basis_points
  FROM public.cafe_settings AS settings
  WHERE settings.singleton;

  v_tax := round(v_subtotal * COALESCE(v_tax_basis_points, 0) / 10000.0)::integer;
  v_service := round(v_subtotal * COALESCE(v_service_basis_points, 0) / 10000.0)::integer;
  RETURN QUERY SELECT true, NULL::text, NULL::text,
    v_subtotal, v_tax, v_service, v_subtotal + v_tax + v_service;
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_product_options(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_cart_preview(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_product_options(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_cart_preview(jsonb) TO anon, authenticated;
