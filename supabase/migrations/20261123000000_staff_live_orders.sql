CREATE OR REPLACE FUNCTION public.guard_staff_order_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_old jsonb := to_jsonb(OLD);
  v_new jsonb := to_jsonb(NEW);
BEGIN
  IF (SELECT auth.role()) = 'service_role'
     OR (SELECT auth.uid()) IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.payment_status IS DISTINCT FROM OLD.payment_status THEN
    IF OLD.payment_status = 'menunggu_pembayaran'
       AND NEW.payment_status = 'kedaluwarsa' THEN
      IF OLD.expires_at > clock_timestamp()
         OR v_old - ARRAY['payment_status', 'updated_at']
            IS DISTINCT FROM
            v_new - ARRAY['payment_status', 'updated_at'] THEN
        RAISE EXCEPTION 'Pesanan hanya dapat ditandai kedaluwarsa setelah batas pembayaran';
      END IF;
      RETURN NEW;
    END IF;

    IF OLD.payment_status = 'menunggu_pembayaran'
       AND NEW.payment_status = 'lunas' THEN
      NEW.paid_at := now();
      IF OLD.payment_method <> 'kasir'
         OR OLD.expires_at <= now()
         OR NEW.paid_marked_by IS DISTINCT FROM (SELECT auth.uid())
         OR NEW.kitchen_status IS DISTINCT FROM 'baru'
         OR v_old - ARRAY['payment_status', 'paid_at', 'paid_marked_by', 'kitchen_status', 'updated_at']
            IS DISTINCT FROM
            v_new - ARRAY['payment_status', 'paid_at', 'paid_marked_by', 'kitchen_status', 'updated_at'] THEN
        RAISE EXCEPTION 'Pembayaran hanya dapat ditandai lunas untuk kasir yang belum kedaluwarsa';
      END IF;
      RETURN NEW;
    END IF;

    IF OLD.payment_status = 'lunas'
       AND NEW.payment_status = 'perlu_dikembalikan' THEN
      IF OLD.kitchen_status NOT IN ('baru', 'sedang_disiapkan', 'siap')
         OR NEW.kitchen_status <> 'dibatalkan'
         OR NEW.cancel_reason IS NULL
         OR v_old - ARRAY['payment_status', 'kitchen_status', 'cancel_reason', 'cancel_note', 'updated_at']
            IS DISTINCT FROM
            v_new - ARRAY['payment_status', 'kitchen_status', 'cancel_reason', 'cancel_note', 'updated_at'] THEN
        RAISE EXCEPTION 'Pesanan hanya dapat dibatalkan sampai status siap dan dengan alasan';
      END IF;
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Perubahan status pembayaran harus berasal dari server atau pembayaran kasir';
  END IF;

  IF NEW.paid_at IS DISTINCT FROM OLD.paid_at
     OR NEW.paid_marked_by IS DISTINCT FROM OLD.paid_marked_by THEN
    RAISE EXCEPTION 'Informasi pelunasan hanya dapat diubah saat pembayaran tervalidasi';
  END IF;

  IF public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NOT public.is_staf() THEN
    RAISE EXCEPTION 'Pengguna tidak berwenang mengubah pesanan';
  END IF;

  IF OLD.payment_status = 'lunas'
     AND NEW.payment_status = OLD.payment_status
     AND NEW.kitchen_status IS DISTINCT FROM OLD.kitchen_status THEN
    IF NOT (
      (OLD.kitchen_status = 'baru' AND NEW.kitchen_status = 'sedang_disiapkan')
      OR (OLD.kitchen_status = 'sedang_disiapkan' AND NEW.kitchen_status = 'siap')
      OR (OLD.kitchen_status = 'siap' AND NEW.kitchen_status = 'selesai')
    )
       OR v_old - ARRAY['kitchen_status', 'updated_at']
          IS DISTINCT FROM
          v_new - ARRAY['kitchen_status', 'updated_at'] THEN
      RAISE EXCEPTION 'Perubahan status dapur tidak valid';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Staf tidak berwenang mengubah kolom pesanan tersebut';
END;
$$;

REVOKE ALL ON FUNCTION public.guard_staff_order_update() FROM PUBLIC;
REVOKE INSERT, UPDATE, DELETE ON public.orders FROM authenticated;

CREATE FUNCTION public.get_staff_orders()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_orders jsonb;
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated'
     OR (SELECT auth.uid()) IS NULL
     OR NOT (public.is_admin() OR public.is_staf()) THEN
    RAISE EXCEPTION 'Active staff login is required'
      USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', orders.id,
        'order_number', orders.order_number,
        'customer_name', orders.customer_name,
        'table_id', orders.table_id,
        'table_label', dining_table.label,
        'kitchen_status', orders.kitchen_status,
        'payment_status', orders.payment_status,
        'payment_method', orders.payment_method,
        'fulfillment_mode', orders.fulfillment_mode,
        'subtotal_rupiah', orders.subtotal_rupiah,
        'tax_rupiah', orders.tax_rupiah,
        'service_fee_rupiah', orders.service_fee_rupiah,
        'total_rupiah', orders.total_rupiah,
        'created_at', to_char(
          orders.created_at AT TIME ZONE 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
        ),
        'expires_at', to_char(
          orders.expires_at AT TIME ZONE 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
        ),
        'paid_at', CASE
          WHEN orders.paid_at IS NULL THEN NULL
          ELSE to_char(
            orders.paid_at AT TIME ZONE 'UTC',
            'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
          )
        END,
        'cancel_reason', orders.cancel_reason,
        'cancel_note', orders.cancel_note,
        'items', coalesce((
          SELECT jsonb_agg(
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
          )
          FROM public.order_items AS order_item
          WHERE order_item.order_id = orders.id
        ), '[]'::jsonb)
      )
      ORDER BY orders.created_at, orders.id
    ),
    '[]'::jsonb
  )
  INTO v_orders
  FROM public.orders AS orders
  JOIN public.dining_tables AS dining_table
    ON dining_table.id = orders.table_id
  WHERE (
      orders.payment_status = 'lunas'
      AND orders.kitchen_status IN ('baru', 'sedang_disiapkan', 'siap')
    )
    OR (
      orders.payment_method = 'kasir'
      AND orders.payment_status = 'menunggu_pembayaran'
    );

  RETURN v_orders;
END;
$$;

REVOKE ALL ON FUNCTION public.get_staff_orders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_staff_orders() TO authenticated;

CREATE FUNCTION public.transition_order_kitchen_status(
  p_order_id uuid,
  p_next_status public.kitchen_status
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated'
     OR (SELECT auth.uid()) IS NULL
     OR NOT (public.is_admin() OR public.is_staf()) THEN
    RAISE EXCEPTION 'Active staff login is required'
      USING ERRCODE = '42501';
  END IF;
  IF p_order_id IS NULL OR p_next_status IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_REQUEST');
  END IF;

  SELECT orders.*
  INTO v_order
  FROM public.orders AS orders
  WHERE orders.id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_FOUND');
  END IF;
  IF v_order.payment_status <> 'lunas' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_PAID');
  END IF;
  IF NOT (
    (v_order.kitchen_status = 'baru' AND p_next_status = 'sedang_disiapkan')
    OR (
      v_order.kitchen_status = 'sedang_disiapkan'
      AND p_next_status = 'siap'
    )
    OR (v_order.kitchen_status = 'siap' AND p_next_status = 'selesai')
  ) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'INVALID_TRANSITION',
      'kitchen_status', v_order.kitchen_status
    );
  END IF;

  UPDATE public.orders
  SET kitchen_status = p_next_status
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'ok', true,
    'kitchen_status', p_next_status
  );
END;
$$;

CREATE FUNCTION public.cancel_order(
  p_order_id uuid,
  p_reason public.cancellation_reason,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_note text := nullif(trim(p_note), '');
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated'
     OR (SELECT auth.uid()) IS NULL
     OR NOT (public.is_admin() OR public.is_staf()) THEN
    RAISE EXCEPTION 'Active staff login is required'
      USING ERRCODE = '42501';
  END IF;
  IF p_order_id IS NULL
     OR p_reason IS NULL
     OR length(coalesce(v_note, '')) > 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_REQUEST');
  END IF;

  SELECT orders.*
  INTO v_order
  FROM public.orders AS orders
  WHERE orders.id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_FOUND');
  END IF;
  IF v_order.payment_status <> 'lunas'
     OR v_order.kitchen_status NOT IN ('baru', 'sedang_disiapkan', 'siap') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_CANCELLABLE');
  END IF;

  UPDATE public.orders
  SET kitchen_status = 'dibatalkan',
      payment_status = 'perlu_dikembalikan',
      cancel_reason = p_reason,
      cancel_note = v_note
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'ok', true,
    'payment_status', 'perlu_dikembalikan',
    'kitchen_status', 'dibatalkan'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.transition_order_kitchen_status(
  uuid,
  public.kitchen_status
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_order(
  uuid,
  public.cancellation_reason,
  text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transition_order_kitchen_status(
  uuid,
  public.kitchen_status
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order(
  uuid,
  public.cancellation_reason,
  text
) TO authenticated;
