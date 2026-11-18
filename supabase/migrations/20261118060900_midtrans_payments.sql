ALTER TABLE public.payment_attempts
  ADD COLUMN IF NOT EXISTS qr_code_url text;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS last_payment_status_check_at timestamptz;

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

CREATE OR REPLACE FUNCTION public.begin_qris_payment(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_attempt public.payment_attempts%ROWTYPE;
  v_attempt_number integer;
  v_provider_order_id text;
  v_now timestamptz := clock_timestamp();
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Service role is required'
      USING ERRCODE = '42501';
  END IF;

  SELECT orders.*
  INTO v_order
  FROM public.orders
  WHERE orders.token = p_token
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_FOUND');
  END IF;
  IF v_order.payment_method <> 'qris' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_QRIS_ORDER');
  END IF;
  IF v_order.payment_status <> 'menunggu_pembayaran' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_PAYABLE');
  END IF;
  IF v_order.expires_at <= v_now THEN
    UPDATE public.orders
    SET payment_status = 'kedaluwarsa'
    WHERE id = v_order.id
      AND payment_status = 'menunggu_pembayaran';
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_EXPIRED');
  END IF;

  SELECT attempts.*
  INTO v_attempt
  FROM public.payment_attempts AS attempts
  WHERE attempts.order_id = v_order.id
    AND attempts.status = 'menunggu_pembayaran'
  ORDER BY attempts.created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    IF v_attempt.qr_code_url IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'code', 'ATTEMPT_IN_PROGRESS');
    END IF;

    RETURN jsonb_build_object(
      'ok', true,
      'reused', true,
      'attempt_id', v_attempt.id,
      'provider_order_id', v_attempt.provider_order_id,
      'amount_rupiah', v_attempt.amount_rupiah,
      'qr_code_url', v_attempt.qr_code_url,
      'expires_at', v_order.expires_at
    );
  END IF;

  SELECT coalesce(
    max(substring(
      attempts.provider_order_id
      FROM char_length(v_order.order_number) + 2
    )::integer),
    0
  ) + 1
  INTO v_attempt_number
  FROM public.payment_attempts AS attempts
  WHERE attempts.order_id = v_order.id
    AND attempts.provider_order_id LIKE v_order.order_number || '-%'
    AND substring(
      attempts.provider_order_id
      FROM char_length(v_order.order_number) + 2
    ) ~ '^[1-9][0-9]{0,8}$';

  v_provider_order_id := v_order.order_number || '-' || v_attempt_number::text;

  INSERT INTO public.payment_attempts (
    order_id,
    provider_order_id,
    status,
    amount_rupiah
  )
  VALUES (
    v_order.id,
    v_provider_order_id,
    'menunggu_pembayaran',
    v_order.total_rupiah
  )
  RETURNING *
  INTO v_attempt;

  RETURN jsonb_build_object(
    'ok', true,
    'reused', false,
    'attempt_id', v_attempt.id,
    'provider_order_id', v_attempt.provider_order_id,
    'amount_rupiah', v_attempt.amount_rupiah,
    'expires_at', v_order.expires_at,
    'created_at', v_order.created_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_qris_payment_attempt(
  p_attempt_id uuid,
  p_provider_transaction_id text,
  p_provider_status text,
  p_qr_code_url text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_attempt public.payment_attempts%ROWTYPE;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Service role is required'
      USING ERRCODE = '42501';
  END IF;
  IF p_provider_transaction_id IS NULL
     OR length(p_provider_transaction_id) NOT BETWEEN 1 AND 128
     OR p_provider_status IS NULL
     OR length(p_provider_status) NOT BETWEEN 1 AND 40
     OR p_qr_code_url IS NULL
     OR length(p_qr_code_url) NOT BETWEEN 1 AND 2048 THEN
    RAISE EXCEPTION 'Invalid Midtrans payment response';
  END IF;

  SELECT attempts.*
  INTO v_attempt
  FROM public.payment_attempts AS attempts
  WHERE attempts.id = p_attempt_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment attempt was not found'
      USING ERRCODE = 'P0002';
  END IF;
  IF v_attempt.status <> 'menunggu_pembayaran' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ATTEMPT_TERMINAL');
  END IF;

  UPDATE public.payment_attempts
  SET provider_transaction_id = coalesce(
        provider_transaction_id,
        p_provider_transaction_id
      ),
      provider_status = CASE
        WHEN status = 'menunggu_pembayaran' THEN p_provider_status
        ELSE provider_status
      END,
      qr_code_url = coalesce(qr_code_url, p_qr_code_url)
  WHERE id = p_attempt_id
  RETURNING *
  INTO v_attempt;

  RETURN jsonb_build_object(
    'ok', true,
    'attempt_status', v_attempt.status,
    'provider_order_id', v_attempt.provider_order_id,
    'qr_code_url', v_attempt.qr_code_url
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.fail_qris_payment_attempt(
  p_attempt_id uuid,
  p_provider_status text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Service role is required'
      USING ERRCODE = '42501';
  END IF;
  IF p_provider_status IS NULL OR length(p_provider_status) NOT BETWEEN 1 AND 40 THEN
    RAISE EXCEPTION 'Invalid Midtrans payment status';
  END IF;

  UPDATE public.payment_attempts
  SET status = CASE
        WHEN p_provider_status = 'expire' THEN 'kedaluwarsa'::public.payment_status
        ELSE 'gagal'::public.payment_status
      END,
      provider_status = p_provider_status
  WHERE id = p_attempt_id
    AND status = 'menunggu_pembayaran';

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_midtrans_payment_status(
  p_provider_order_id text,
  p_provider_transaction_id text,
  p_provider_status text,
  p_amount_rupiah integer,
  p_notification_summary jsonb,
  p_fingerprint text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order_id uuid;
  v_order public.orders%ROWTYPE;
  v_attempt public.payment_attempts%ROWTYPE;
  v_events jsonb;
  v_duplicate boolean;
  v_paid boolean;
  v_next_attempt_status public.payment_status;
  v_next_provider_status text;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Service role is required'
      USING ERRCODE = '42501';
  END IF;
  IF p_provider_order_id IS NULL
     OR length(p_provider_order_id) NOT BETWEEN 1 AND 64
     OR p_amount_rupiah IS NULL
     OR p_amount_rupiah < 0
     OR p_notification_summary IS NULL
     OR jsonb_typeof(p_notification_summary) <> 'object'
     OR p_fingerprint IS NULL
     OR p_fingerprint !~ '^[0-9a-f]{64}$' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_REQUEST');
  END IF;

  SELECT attempts.order_id
  INTO v_order_id
  FROM public.payment_attempts AS attempts
  WHERE attempts.provider_order_id = p_provider_order_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNKNOWN_ORDER');
  END IF;

  SELECT orders.*
  INTO v_order
  FROM public.orders
  WHERE orders.id = v_order_id
  FOR UPDATE;

  SELECT attempts.*
  INTO v_attempt
  FROM public.payment_attempts AS attempts
  WHERE attempts.provider_order_id = p_provider_order_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.payment_method <> 'qris' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'UNKNOWN_ORDER');
  END IF;
  IF v_attempt.amount_rupiah <> p_amount_rupiah
     OR v_order.total_rupiah <> p_amount_rupiah THEN
    RETURN jsonb_build_object('ok', false, 'code', 'AMOUNT_MISMATCH');
  END IF;

  v_events := coalesce(v_attempt.notification_summary -> 'events', '[]'::jsonb);
  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_events) AS event(value)
    WHERE event.value ->> 'fingerprint' = p_fingerprint
  )
  INTO v_duplicate;

  IF v_duplicate THEN
    RETURN jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'attempt_status', v_attempt.status,
      'payment_status', v_order.payment_status
    );
  END IF;

  v_next_attempt_status := v_attempt.status;
  v_next_provider_status := v_attempt.provider_status;

  IF p_provider_status IN ('settlement', 'capture') THEN
    v_paid := public.mark_order_paid(v_order_id);
    IF NOT v_paid THEN
      RETURN jsonb_build_object('ok', false, 'code', 'ORDER_CANNOT_BE_PAID');
    END IF;
    v_next_attempt_status := 'lunas';
    v_next_provider_status := p_provider_status;
  ELSIF p_provider_status = 'pending' THEN
    IF v_attempt.status = 'menunggu_pembayaran' THEN
      v_next_provider_status := p_provider_status;
    END IF;
  ELSIF p_provider_status IN ('deny', 'cancel', 'failure') THEN
    IF v_attempt.status = 'menunggu_pembayaran' THEN
      v_next_attempt_status := 'gagal';
      v_next_provider_status := p_provider_status;
    END IF;
  ELSIF p_provider_status = 'expire' THEN
    IF v_attempt.status = 'menunggu_pembayaran' THEN
      v_next_attempt_status := 'kedaluwarsa';
      v_next_provider_status := p_provider_status;
    END IF;
  END IF;

  v_events := v_events || jsonb_build_array(
    p_notification_summary || jsonb_build_object('fingerprint', p_fingerprint)
  );

  UPDATE public.payment_attempts
  SET status = v_next_attempt_status,
      provider_status = v_next_provider_status,
      provider_transaction_id = coalesce(
        provider_transaction_id,
        p_provider_transaction_id
      ),
      notification_summary = jsonb_build_object(
        'events', v_events,
        'latest', p_notification_summary
      )
  WHERE id = v_attempt.id;

  RETURN jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'attempt_status', v_next_attempt_status,
    'payment_status', (
      SELECT orders.payment_status
      FROM public.orders
      WHERE orders.id = v_order_id
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_midtrans_status_check(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_attempt public.payment_attempts%ROWTYPE;
  v_now timestamptz := clock_timestamp();
  v_retry_after integer;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Service role is required'
      USING ERRCODE = '42501';
  END IF;

  SELECT orders.*
  INTO v_order
  FROM public.orders
  WHERE orders.token = p_token
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_FOUND');
  END IF;
  IF v_order.payment_method <> 'qris' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NOT_QRIS_ORDER');
  END IF;
  IF v_order.payment_status = 'lunas' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'should_check', false,
      'payment_status', v_order.payment_status
    );
  END IF;
  IF v_order.payment_status NOT IN ('menunggu_pembayaran', 'kedaluwarsa') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_CHECKABLE');
  END IF;

  SELECT attempts.*
  INTO v_attempt
  FROM public.payment_attempts AS attempts
  WHERE attempts.order_id = v_order.id
  ORDER BY attempts.created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NO_PAYMENT_ATTEMPT');
  END IF;
  IF v_attempt.status = 'lunas' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'should_check', false,
      'payment_status', v_order.payment_status
    );
  END IF;

  IF v_order.last_payment_status_check_at IS NOT NULL
     AND v_order.last_payment_status_check_at > v_now - interval '10 seconds' THEN
    v_retry_after := greatest(
      1,
      ceil(extract(epoch FROM (
        v_order.last_payment_status_check_at + interval '10 seconds' - v_now
      )))::integer
    );
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'RATE_LIMITED',
      'retry_after_seconds', v_retry_after
    );
  END IF;

  UPDATE public.orders
  SET last_payment_status_check_at = v_now
  WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'ok', true,
    'should_check', true,
    'provider_order_id', v_attempt.provider_order_id,
    'amount_rupiah', v_attempt.amount_rupiah,
    'attempt_status', v_attempt.status,
    'expires_at', v_order.expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.begin_qris_payment(uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_qris_payment_attempt(uuid, text, text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_qris_payment_attempt(uuid, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_midtrans_payment_status(text, text, text, integer, jsonb, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_midtrans_status_check(uuid)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.begin_qris_payment(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_qris_payment_attempt(uuid, text, text, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_qris_payment_attempt(uuid, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.apply_midtrans_payment_status(text, text, text, integer, jsonb, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_midtrans_status_check(uuid)
  TO service_role;
