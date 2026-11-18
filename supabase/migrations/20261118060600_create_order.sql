CREATE TABLE public.order_idempotency_keys (
  idempotency_key uuid PRIMARY KEY CHECK (
    substring(idempotency_key::text FROM 15 FOR 1) = '4'
    AND substring(idempotency_key::text FROM 20 FOR 1) IN ('8', '9', 'a', 'b')
  ),
  request_hash text NOT NULL CHECK (length(request_hash) = 64),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  response jsonb NOT NULL CHECK (jsonb_typeof(response) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.order_idempotency_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.order_idempotency_keys FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.create_order(
  p_table_id uuid,
  p_table_code text,
  p_customer_name text,
  p_items jsonb,
  p_payment_method text,
  p_idempotency_key uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_customer_name text;
  v_fingerprint jsonb;
  v_request_hash text;
  v_existing_hash text;
  v_existing_response jsonb;
  v_table public.dining_tables%ROWTYPE;
  v_settings public.cafe_settings%ROWTYPE;
  v_active_order_count integer;
  v_item jsonb;
  v_product_id uuid;
  v_product public.products%ROWTYPE;
  v_quantity integer;
  v_option_ids uuid[];
  v_option_count integer;
  v_group record;
  v_selected_count integer;
  v_option_total numeric;
  v_selected_options jsonb;
  v_note text;
  v_line_subtotal numeric;
  v_subtotal numeric := 0;
  v_tax numeric;
  v_service_fee numeric;
  v_total numeric;
  v_snapshots jsonb := '[]'::jsonb;
  v_snapshot jsonb;
  v_now timestamptz;
  v_expires_at timestamptz;
  v_order_id uuid;
  v_token uuid;
  v_order_number text;
  v_response jsonb;
BEGIN
  IF p_idempotency_key IS NULL
     OR substring(p_idempotency_key::text FROM 15 FOR 1) <> '4'
     OR substring(p_idempotency_key::text FROM 20 FOR 1) NOT IN ('8', '9', 'a', 'b') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_REQUEST');
  END IF;

  v_customer_name := btrim(coalesce(p_customer_name, ''));
  v_fingerprint := jsonb_build_object(
    'table_id', p_table_id,
    'table_code', CASE
      WHEN p_table_code IS NULL THEN NULL
      ELSE lower(btrim(p_table_code))
    END,
    'customer_name', v_customer_name,
    'items', coalesce(p_items, 'null'::jsonb),
    'payment_method', p_payment_method
  );
  v_request_hash := encode(
    sha256(convert_to(v_fingerprint::text, 'UTF8')),
    'hex'
  );

  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));

  SELECT request.request_hash, request.response
  INTO v_existing_hash, v_existing_response
  FROM public.order_idempotency_keys AS request
  WHERE request.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing_hash <> v_request_hash THEN
      RETURN jsonb_build_object('ok', false, 'code', 'IDEMPOTENCY_KEY_REUSED');
    END IF;

    RETURN jsonb_build_object(
      'ok', true,
      'response', v_existing_response,
      'replayed', true
    );
  END IF;

  IF (p_table_id IS NULL) = (p_table_code IS NULL)
     OR p_payment_method IS NULL
     OR p_payment_method NOT IN ('qris', 'kasir')
     OR p_items IS NULL
     OR jsonb_typeof(p_items) <> 'array' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_REQUEST');
  END IF;

  IF char_length(v_customer_name) NOT BETWEEN 1 AND 40 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_NAME');
  END IF;
  IF jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'EMPTY_CART');
  END IF;

  IF p_table_id IS NOT NULL THEN
    SELECT dining_table.*
    INTO v_table
    FROM public.dining_tables AS dining_table
    WHERE dining_table.id = p_table_id
    FOR UPDATE;
  ELSE
    SELECT dining_table.*
    INTO v_table
    FROM public.dining_tables AS dining_table
    WHERE dining_table.public_code = lower(btrim(p_table_code))
    FOR UPDATE;
  END IF;

  IF NOT FOUND OR NOT v_table.is_active THEN
    RETURN jsonb_build_object('ok', false, 'code', 'TABLE_UNAVAILABLE');
  END IF;

  SELECT settings.*
  INTO v_settings
  FROM public.cafe_settings AS settings
  WHERE settings.singleton
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cafe settings are missing';
  END IF;

  IF (p_payment_method = 'qris' AND NOT v_settings.qris_enabled)
     OR (p_payment_method = 'kasir' AND NOT v_settings.cash_enabled) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'PAYMENT_METHOD_DISABLED');
  END IF;

  v_now := statement_timestamp();
  UPDATE public.orders AS overdue_order
  SET payment_status = 'kedaluwarsa'
  WHERE overdue_order.table_id = v_table.id
    AND overdue_order.payment_status = 'menunggu_pembayaran'
    AND overdue_order.expires_at <= v_now;

  SELECT count(*)
  INTO v_active_order_count
  FROM public.orders AS active_order
  WHERE active_order.table_id = v_table.id
    AND (
      active_order.payment_status = 'menunggu_pembayaran'
      OR (
        active_order.payment_status = 'lunas'
        AND active_order.kitchen_status IN ('baru', 'sedang_disiapkan', 'siap')
      )
    );

  IF v_active_order_count >= 3 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ACTIVE_ORDER_LIMIT');
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_item) <> 'object'
       OR NOT (v_item ? 'product_id')
       OR NOT (v_item ? 'quantity')
       OR NOT (v_item ? 'option_ids')
       OR jsonb_typeof(v_item -> 'product_id') <> 'string'
       OR jsonb_typeof(v_item -> 'quantity') <> 'number'
       OR jsonb_typeof(v_item -> 'option_ids') <> 'array'
       OR (
         v_item ? 'note'
         AND jsonb_typeof(v_item -> 'note') NOT IN ('string', 'null')
       ) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'INVALID_REQUEST');
    END IF;

    BEGIN
      v_product_id := (v_item ->> 'product_id')::uuid;
      IF (v_item ->> 'quantity') !~ '^[0-9]+$' THEN
        RETURN jsonb_build_object('ok', false, 'code', 'INVALID_QUANTITY');
      END IF;
      v_quantity := (v_item ->> 'quantity')::integer;
    EXCEPTION
      WHEN invalid_text_representation OR numeric_value_out_of_range THEN
        RETURN jsonb_build_object('ok', false, 'code', 'INVALID_REQUEST');
    END;

    IF v_quantity NOT BETWEEN 1 AND 100 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'INVALID_QUANTITY');
    END IF;

    v_note := nullif(btrim(v_item ->> 'note'), '');
    IF char_length(coalesce(v_note, '')) > 140 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'NOTE_TOO_LONG');
    END IF;

    SELECT product.*
    INTO v_product
    FROM public.products AS product
    JOIN public.categories AS category
      ON category.id = product.category_id
    WHERE product.id = v_product_id
      AND product.is_active
      AND product.is_available
      AND category.is_active
    FOR SHARE OF product, category;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'code', 'PRODUCT_UNAVAILABLE');
    END IF;

    BEGIN
      SELECT coalesce(
        array_agg(selected.value::uuid ORDER BY selected.value::uuid),
        ARRAY[]::uuid[]
      )
      INTO v_option_ids
      FROM jsonb_array_elements_text(v_item -> 'option_ids') AS selected(value);
    EXCEPTION
      WHEN invalid_text_representation THEN
        RETURN jsonb_build_object('ok', false, 'code', 'INVALID_OPTIONS');
    END;

    SELECT count(*)
    INTO v_option_count
    FROM jsonb_array_elements_text(v_item -> 'option_ids') AS selected(value);

    IF cardinality(v_option_ids) <> v_option_count
       OR cardinality(v_option_ids) <> (
         SELECT count(DISTINCT option_id)
         FROM unnest(v_option_ids) AS supplied(option_id)
       ) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'INVALID_OPTIONS');
    END IF;

    PERFORM 1
    FROM public.product_option_groups AS product_group
    JOIN public.option_groups AS option_group
      ON option_group.id = product_group.group_id
    WHERE product_group.product_id = v_product_id
    FOR SHARE OF product_group, option_group;

    PERFORM 1
    FROM public.option_choices AS option_choice
    WHERE option_choice.id = ANY(v_option_ids)
    FOR SHARE OF option_choice;

    SELECT count(*)
    INTO v_selected_count
    FROM unnest(v_option_ids) AS supplied(option_id)
    JOIN public.option_choices AS option_choice
      ON option_choice.id = supplied.option_id
    JOIN public.option_groups AS option_group
      ON option_group.id = option_choice.group_id
    JOIN public.product_option_groups AS product_group
      ON product_group.group_id = option_group.id
      AND product_group.product_id = v_product_id
    WHERE option_choice.is_active
      AND option_group.is_active;

    IF v_selected_count <> cardinality(v_option_ids) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'INVALID_OPTIONS');
    END IF;

    FOR v_group IN
      SELECT
        product_group.group_id,
        product_group.min_selections,
        product_group.max_selections
      FROM public.product_option_groups AS product_group
      JOIN public.option_groups AS option_group
        ON option_group.id = product_group.group_id
      WHERE product_group.product_id = v_product_id
        AND option_group.is_active
    LOOP
      SELECT count(*)
      INTO v_selected_count
      FROM unnest(v_option_ids) AS supplied(option_id)
      JOIN public.option_choices AS option_choice
        ON option_choice.id = supplied.option_id
        AND option_choice.group_id = v_group.group_id
        AND option_choice.is_active;

      IF v_selected_count NOT BETWEEN v_group.min_selections AND v_group.max_selections THEN
        RETURN jsonb_build_object('ok', false, 'code', 'INVALID_OPTIONS');
      END IF;
    END LOOP;

    SELECT
      coalesce(sum(option_choice.price_delta_rupiah), 0),
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'group', option_group.name,
            'choice', option_choice.name,
            'price_delta_rupiah', option_choice.price_delta_rupiah
          )
          ORDER BY product_group.sort_order, option_group.sort_order, option_choice.sort_order, option_choice.name
        ),
        '[]'::jsonb
      )
    INTO v_option_total, v_selected_options
    FROM unnest(v_option_ids) AS supplied(option_id)
    JOIN public.option_choices AS option_choice
      ON option_choice.id = supplied.option_id
    JOIN public.option_groups AS option_group
      ON option_group.id = option_choice.group_id
    JOIN public.product_option_groups AS product_group
      ON product_group.group_id = option_group.id
      AND product_group.product_id = v_product_id;

    v_line_subtotal := v_quantity::numeric * (v_product.price_rupiah + v_option_total);
    v_subtotal := v_subtotal + v_line_subtotal;
    IF v_subtotal > 2147483647 THEN
      RETURN jsonb_build_object('ok', false, 'code', 'INVALID_REQUEST');
    END IF;

    v_snapshots := v_snapshots || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'product_name_snapshot', v_product.name,
        'unit_price_rupiah', v_product.price_rupiah,
        'options_total_rupiah', v_option_total,
        'quantity', v_quantity,
        'selected_options_snapshot', v_selected_options,
        'note', v_note,
        'subtotal_rupiah', v_line_subtotal
      )
    );
  END LOOP;

  v_tax := round(v_subtotal * v_settings.tax_basis_points / 10000.0);
  v_service_fee := round(v_subtotal * v_settings.service_fee_basis_points / 10000.0);
  v_total := v_subtotal + v_tax + v_service_fee;

  IF v_total > 2147483647 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_REQUEST');
  END IF;

  v_expires_at := v_now + make_interval(mins => v_settings.payment_timeout_minutes);
  v_order_number := public.next_order_number();

  INSERT INTO public.orders (
    order_number,
    customer_name,
    table_id,
    payment_status,
    payment_method,
    fulfillment_mode,
    subtotal_rupiah,
    tax_rupiah,
    service_fee_rupiah,
    total_rupiah,
    created_at,
    expires_at
  )
  VALUES (
    v_order_number,
    v_customer_name,
    v_table.id,
    'menunggu_pembayaran',
    p_payment_method::public.payment_method,
    v_settings.fulfillment_mode,
    v_subtotal::integer,
    v_tax::integer,
    v_service_fee::integer,
    v_total::integer,
    v_now,
    v_expires_at
  )
  RETURNING id, token
  INTO v_order_id, v_token;

  FOR v_snapshot IN SELECT value FROM jsonb_array_elements(v_snapshots)
  LOOP
    INSERT INTO public.order_items (
      order_id,
      product_id,
      product_name_snapshot,
      unit_price_rupiah,
      options_total_rupiah,
      quantity,
      selected_options_snapshot,
      note,
      subtotal_rupiah
    )
    VALUES (
      v_order_id,
      (v_snapshot ->> 'product_id')::uuid,
      v_snapshot ->> 'product_name_snapshot',
      (v_snapshot ->> 'unit_price_rupiah')::integer,
      (v_snapshot ->> 'options_total_rupiah')::integer,
      (v_snapshot ->> 'quantity')::integer,
      v_snapshot -> 'selected_options_snapshot',
      v_snapshot ->> 'note',
      (v_snapshot ->> 'subtotal_rupiah')::integer
    );
  END LOOP;

  v_response := jsonb_build_object(
    'order_number', v_order_number,
    'token', v_token,
    'total_rupiah', v_total::integer,
    'expires_at', to_char(v_expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'payment_method', p_payment_method
  );

  INSERT INTO public.order_idempotency_keys (
    idempotency_key,
    request_hash,
    order_id,
    response
  )
  VALUES (
    p_idempotency_key,
    v_request_hash,
    v_order_id,
    v_response
  );

  RETURN jsonb_build_object(
    'ok', true,
    'response', v_response,
    'replayed', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_order(uuid, text, text, jsonb, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order(uuid, text, text, jsonb, text, uuid) TO service_role;
