CREATE FUNCTION public.build_order_receipt(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_cafe public.cafe_settings%ROWTYPE;
  v_table_label text;
  v_payment_reference text;
  v_items jsonb;
BEGIN
  SELECT orders.*
  INTO v_order
  FROM public.orders AS orders
  WHERE orders.id = p_order_id;

  IF NOT FOUND OR v_order.paid_at IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT settings.*
  INTO v_cafe
  FROM public.cafe_settings AS settings
  WHERE settings.singleton;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT dining_table.label
  INTO v_table_label
  FROM public.dining_tables AS dining_table
  WHERE dining_table.id = v_order.table_id;

  SELECT attempts.provider_transaction_id
  INTO v_payment_reference
  FROM public.payment_attempts AS attempts
  WHERE attempts.order_id = v_order.id
  ORDER BY attempts.created_at DESC
  LIMIT 1;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'product_id', order_item.product_id,
        'name', order_item.product_name_snapshot,
        'unit_price_rupiah', order_item.unit_price_rupiah,
        'options_total_rupiah', order_item.options_total_rupiah,
        'unit_total_rupiah',
          order_item.unit_price_rupiah + order_item.options_total_rupiah,
        'quantity', order_item.quantity,
        'options', order_item.selected_options_snapshot,
        'note', order_item.note,
        'subtotal_rupiah', order_item.subtotal_rupiah
      )
      ORDER BY order_item.id
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.order_items AS order_item
  WHERE order_item.order_id = v_order.id;

  RETURN jsonb_build_object(
    'cafe_name', v_cafe.display_name,
    'logo_url', v_cafe.logo_url,
    'address', v_cafe.address,
    'contact', v_cafe.contact,
    'customer_name', v_order.customer_name,
    'table_label', v_table_label,
    'created_at', to_char(
      v_order.created_at AT TIME ZONE 'UTC',
      'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
    ),
    'paid_at', to_char(
      v_order.paid_at AT TIME ZONE 'UTC',
      'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
    ),
    'subtotal_rupiah', v_order.subtotal_rupiah,
    'tax_rupiah', v_order.tax_rupiah,
    'service_fee_rupiah', v_order.service_fee_rupiah,
    'total_rupiah', v_order.total_rupiah,
    'payment_method', v_order.payment_method,
    'payment_reference', CASE
      WHEN v_order.payment_method = 'kasir' THEN 'Diterima kasir'
      WHEN v_payment_reference IS NULL THEN NULL
      WHEN length(v_payment_reference) > 8
        THEN left(v_payment_reference, 8) || '...'
      ELSE v_payment_reference
    END,
    'items', v_items
  );
END;
$$;

REVOKE ALL ON FUNCTION public.build_order_receipt(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_order_by_token(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_table_label text;
  v_cash_enabled boolean;
  v_attempt_status public.payment_status;
  v_qr_code_url text;
  v_items jsonb;
  v_receipt jsonb;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Service role is required'
      USING ERRCODE = '42501';
  END IF;
  IF p_token IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_FOUND');
  END IF;

  SELECT orders.*
  INTO v_order
  FROM public.orders AS orders
  WHERE orders.token = p_token
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_FOUND');
  END IF;

  PERFORM public.expire_order_if_overdue(v_order.id);
  SELECT orders.*
  INTO v_order
  FROM public.orders AS orders
  WHERE orders.id = v_order.id;

  SELECT dining_table.label
  INTO v_table_label
  FROM public.dining_tables AS dining_table
  WHERE dining_table.id = v_order.table_id;

  SELECT settings.cash_enabled
  INTO v_cash_enabled
  FROM public.cafe_settings AS settings
  WHERE settings.singleton;

  SELECT attempts.status, attempts.qr_code_url
  INTO v_attempt_status, v_qr_code_url
  FROM public.payment_attempts AS attempts
  WHERE attempts.order_id = v_order.id
  ORDER BY attempts.created_at DESC
  LIMIT 1;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'product_id', order_item.product_id,
        'name', order_item.product_name_snapshot,
        'unit_price_rupiah', order_item.unit_price_rupiah,
        'options_total_rupiah', order_item.options_total_rupiah,
        'unit_total_rupiah',
          order_item.unit_price_rupiah + order_item.options_total_rupiah,
        'quantity', order_item.quantity,
        'options', order_item.selected_options_snapshot,
        'note', order_item.note,
        'subtotal_rupiah', order_item.subtotal_rupiah
      )
      ORDER BY order_item.id
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.order_items AS order_item
  WHERE order_item.order_id = v_order.id;

  IF v_order.paid_at IS NOT NULL THEN
    v_receipt := public.build_order_receipt(v_order.id);
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'order', jsonb_build_object(
      'order_number', v_order.order_number,
      'payment_status', v_order.payment_status,
      'kitchen_status', v_order.kitchen_status,
      'payment_method', v_order.payment_method,
      'fulfillment_mode', v_order.fulfillment_mode,
      'expires_at', to_char(
        v_order.expires_at AT TIME ZONE 'UTC',
        'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
      ),
      'cancel_reason', v_order.cancel_reason,
      'cancel_note', v_order.cancel_note,
      'total_rupiah', v_order.total_rupiah,
      'subtotal_rupiah', v_order.subtotal_rupiah,
      'tax_rupiah', v_order.tax_rupiah,
      'service_fee_rupiah', v_order.service_fee_rupiah,
      'created_at', to_char(
        v_order.created_at AT TIME ZONE 'UTC',
        'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
      ),
      'paid_at', CASE
        WHEN v_order.paid_at IS NULL THEN NULL
        ELSE to_char(
          v_order.paid_at AT TIME ZONE 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
        )
      END,
      'customer_name', v_order.customer_name,
      'table_id', v_order.table_id,
      'table_label', v_table_label,
      'cash_enabled', coalesce(v_cash_enabled, false),
      'latest_attempt_status', v_attempt_status,
      'qr_code_url', CASE
        WHEN v_order.payment_method = 'qris'
          AND v_order.payment_status = 'menunggu_pembayaran'
          AND v_attempt_status = 'menunggu_pembayaran'
        THEN v_qr_code_url
        ELSE NULL
      END,
      'items', v_items,
      'receipt', v_receipt
    )
  );
END;
$$;

CREATE FUNCTION public.get_order_receipt_for_staff(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_receipt jsonb;
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated'
     OR (SELECT auth.uid()) IS NULL
     OR NOT (public.is_admin() OR public.is_staf()) THEN
    RAISE EXCEPTION 'Active staff login is required'
      USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_FOUND');
  END IF;

  SELECT orders.*
  INTO v_order
  FROM public.orders AS orders
  WHERE orders.id = p_order_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_FOUND');
  END IF;
  IF v_order.paid_at IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RECEIPT_NOT_AVAILABLE');
  END IF;

  v_receipt := public.build_order_receipt(v_order.id);
  IF v_receipt IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'RECEIPT_NOT_AVAILABLE');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'order', jsonb_build_object(
      'order_number', v_order.order_number,
      'payment_status', v_order.payment_status,
      'kitchen_status', v_order.kitchen_status,
      'cancel_reason', v_order.cancel_reason,
      'cancel_note', v_order.cancel_note,
      'receipt', v_receipt
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_order_receipt_for_staff(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_order_receipt_for_staff(uuid)
  TO authenticated;
