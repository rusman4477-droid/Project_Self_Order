CREATE OR REPLACE FUNCTION public.create_waiter_call(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order_id uuid;
  v_table_id uuid;
  v_payment_status public.payment_status;
  v_kitchen_status public.kitchen_status;
  v_active_call public.waiter_calls%ROWTYPE;
  v_latest_call_at timestamptz;
  v_retry_after integer;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Service role is required'
      USING ERRCODE = '42501';
  END IF;
  IF p_token IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_FOUND');
  END IF;

  SELECT orders.id, orders.table_id
  INTO v_order_id, v_table_id
  FROM public.orders AS orders
  WHERE orders.token = p_token
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_FOUND');
  END IF;

  PERFORM 1
  FROM public.dining_tables AS dining_table
  WHERE dining_table.id = v_table_id
  FOR UPDATE;

  PERFORM public.expire_order_if_overdue(v_order_id);

  SELECT orders.payment_status, orders.kitchen_status
  INTO v_payment_status, v_kitchen_status
  FROM public.orders AS orders
  WHERE orders.id = v_order_id;

  IF v_payment_status IN ('gagal', 'kedaluwarsa', 'dibatalkan', 'perlu_dikembalikan')
     OR v_kitchen_status IN ('selesai', 'dibatalkan') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_ACTIVE');
  END IF;

  SELECT waiter_calls.*
  INTO v_active_call
  FROM public.waiter_calls AS waiter_calls
  WHERE waiter_calls.table_id = v_table_id
    AND waiter_calls.status IN ('baru', 'diterima')
  ORDER BY waiter_calls.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'outcome', 'already_active',
      'status', v_active_call.status
    );
  END IF;

  SELECT waiter_calls.created_at
  INTO v_latest_call_at
  FROM public.waiter_calls AS waiter_calls
  WHERE waiter_calls.table_id = v_table_id
  ORDER BY waiter_calls.created_at DESC
  LIMIT 1;

  IF FOUND AND v_latest_call_at > clock_timestamp() - interval '2 minutes' THEN
    v_retry_after := greatest(
      1,
      ceil(extract(epoch FROM (
        v_latest_call_at + interval '2 minutes' - clock_timestamp()
      )))::integer
    );
    RETURN jsonb_build_object(
      'ok', true,
      'outcome', 'cooldown',
      'retry_after_seconds', v_retry_after
    );
  END IF;

  INSERT INTO public.waiter_calls (order_id, table_id)
  VALUES (v_order_id, v_table_id)
  RETURNING * INTO v_active_call;

  RETURN jsonb_build_object(
    'ok', true,
    'outcome', 'created',
    'status', v_active_call.status,
    'retry_after_seconds', 120
  );
END;
$$;

CREATE FUNCTION public.get_staff_waiter_calls()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated'
     OR (SELECT auth.uid()) IS NULL
     OR NOT (public.is_admin() OR public.is_staf()) THEN
    RAISE EXCEPTION 'Active staff login is required'
      USING ERRCODE = '42501';
  END IF;

  RETURN coalesce((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', waiter_calls.id,
        'order_number', orders.order_number,
        'table_label', dining_table.label,
        'status', waiter_calls.status,
        'created_at', to_char(
          waiter_calls.created_at AT TIME ZONE 'UTC',
          'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
        ),
        'handled_by', waiter_calls.handled_by,
        'handled_at', CASE
          WHEN waiter_calls.handled_at IS NULL THEN NULL
          ELSE to_char(
            waiter_calls.handled_at AT TIME ZONE 'UTC',
            'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
          )
        END
      )
      ORDER BY waiter_calls.created_at DESC, waiter_calls.id
    )
    FROM public.waiter_calls AS waiter_calls
    JOIN public.orders AS orders ON orders.id = waiter_calls.order_id
    JOIN public.dining_tables AS dining_table
      ON dining_table.id = waiter_calls.table_id
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.transition_waiter_call(
  p_call_id uuid,
  p_next_status public.waiter_call_status
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_call public.waiter_calls%ROWTYPE;
BEGIN
  IF coalesce(auth.role(), '') <> 'authenticated'
     OR (SELECT auth.uid()) IS NULL
     OR NOT (public.is_admin() OR public.is_staf()) THEN
    RAISE EXCEPTION 'Active staff login is required'
      USING ERRCODE = '42501';
  END IF;
  IF p_call_id IS NULL OR p_next_status IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_REQUEST');
  END IF;

  SELECT waiter_calls.*
  INTO v_call
  FROM public.waiter_calls AS waiter_calls
  WHERE waiter_calls.id = p_call_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CALL_NOT_FOUND');
  END IF;

  IF v_call.status = 'baru' AND p_next_status = 'diterima' THEN
    UPDATE public.waiter_calls
    SET status = 'diterima',
        handled_by = (SELECT auth.uid()),
        handled_at = now()
    WHERE id = p_call_id;

    RETURN jsonb_build_object('ok', true, 'status', 'diterima');
  END IF;

  IF v_call.status = 'diterima' AND p_next_status = 'selesai' THEN
    IF v_call.handled_by IS DISTINCT FROM (SELECT auth.uid()) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'CALL_HANDLED_BY_OTHER');
    END IF;

    UPDATE public.waiter_calls
    SET status = 'selesai',
        handled_at = now()
    WHERE id = p_call_id;

    RETURN jsonb_build_object('ok', true, 'status', 'selesai');
  END IF;

  RETURN jsonb_build_object('ok', false, 'code', 'INVALID_TRANSITION');
END;
$$;

REVOKE INSERT, UPDATE, DELETE ON public.waiter_calls FROM authenticated;
REVOKE ALL ON FUNCTION public.create_waiter_call(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_staff_waiter_calls() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.transition_waiter_call(
  uuid,
  public.waiter_call_status
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_waiter_call(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_staff_waiter_calls() TO authenticated;
GRANT EXECUTE ON FUNCTION public.transition_waiter_call(
  uuid,
  public.waiter_call_status
) TO authenticated;
