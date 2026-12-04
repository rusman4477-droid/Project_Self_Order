CREATE OR REPLACE FUNCTION public.mark_order_paid(p_order_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_actor uuid := auth.uid();
  v_is_service_role boolean := coalesce(auth.role() = 'service_role', false);
  v_now timestamptz;
BEGIN
  IF v_is_service_role THEN
    NULL;
  ELSIF v_actor IS NULL OR NOT (public.is_admin() OR public.is_staf()) THEN
    RAISE EXCEPTION 'User is not allowed to mark orders paid'
      USING ERRCODE = '42501';
  END IF;

  SELECT orders.*
  INTO v_order
  FROM public.orders
  WHERE orders.id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order was not found'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_order.payment_status = 'lunas' THEN
    RETURN true;
  END IF;

  IF v_is_service_role AND v_order.payment_method <> 'qris' THEN
    RAISE EXCEPTION 'Server payment confirmation is restricted to QRIS orders'
      USING ERRCODE = '42501';
  ELSIF NOT v_is_service_role AND v_order.payment_method <> 'kasir' THEN
    RAISE EXCEPTION 'Staff can only mark cashier orders paid'
      USING ERRCODE = '42501';
  END IF;

  IF v_order.payment_status NOT IN ('menunggu_pembayaran', 'kedaluwarsa') THEN
    RETURN false;
  END IF;

  IF v_order.payment_status = 'kedaluwarsa' AND NOT v_is_service_role THEN
    RETURN false;
  END IF;

  v_now := clock_timestamp();
  IF v_order.payment_status = 'menunggu_pembayaran'
     AND v_order.expires_at <= v_now THEN
    IF NOT v_is_service_role THEN
      UPDATE public.orders
      SET payment_status = 'kedaluwarsa'
      WHERE id = p_order_id
        AND payment_status = 'menunggu_pembayaran';
      RETURN false;
    END IF;
  END IF;

  UPDATE public.orders
  SET payment_status = 'lunas',
      kitchen_status = 'baru',
      paid_at = v_now,
      paid_marked_by = CASE WHEN v_is_service_role THEN NULL ELSE v_actor END
  WHERE id = p_order_id;

  RETURN true;
END;
$$;
