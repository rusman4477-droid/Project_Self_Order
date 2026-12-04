ALTER TABLE public.orders
  ADD COLUMN feedback_prompt_dismissed_at timestamptz,
  ADD COLUMN feedback_prompt_reopened_at timestamptz,
  ADD CONSTRAINT orders_feedback_prompt_reopened_requires_dismissal
    CHECK (
      feedback_prompt_reopened_at IS NULL
      OR feedback_prompt_dismissed_at IS NOT NULL
    );

CREATE FUNCTION public.submit_feedback(
  p_token uuid,
  p_rating smallint,
  p_private_comment text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_feedback_id uuid;
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Service role is required'
      USING ERRCODE = '42501';
  END IF;
  IF p_token IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_FOUND');
  END IF;
  IF p_rating IS NULL OR p_rating NOT BETWEEN 1 AND 5 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_RATING');
  END IF;
  IF p_private_comment IS NOT NULL
     AND char_length(p_private_comment) > 500 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'COMMENT_TOO_LONG');
  END IF;

  SELECT orders.*
  INTO v_order
  FROM public.orders AS orders
  WHERE orders.token = p_token
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_FOUND');
  END IF;
  IF v_order.payment_status <> 'lunas'
     OR v_order.kitchen_status <> 'selesai' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_COMPLETE');
  END IF;

  INSERT INTO public.feedback (order_id, rating, private_comment)
  VALUES (
    v_order.id,
    p_rating,
    nullif(btrim(p_private_comment), '')
  )
  ON CONFLICT (order_id) DO NOTHING
  RETURNING id INTO v_feedback_id;

  IF v_feedback_id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'FEEDBACK_ALREADY_SUBMITTED'
    );
  END IF;

  RETURN jsonb_build_object('ok', true, 'submitted', true);
END;
$$;

CREATE FUNCTION public.get_feedback_prompt_by_token(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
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
  IF v_order.payment_status <> 'lunas'
     OR v_order.kitchen_status <> 'selesai' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'show_prompt', false,
      'feedback_submitted', false
    );
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.feedback AS feedback
    WHERE feedback.order_id = v_order.id
  ) THEN
    RETURN jsonb_build_object(
      'ok', true,
      'show_prompt', false,
      'feedback_submitted', true
    );
  END IF;
  IF v_order.feedback_prompt_dismissed_at IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'show_prompt', true,
      'feedback_submitted', false
    );
  END IF;
  IF v_order.feedback_prompt_reopened_at IS NULL THEN
    UPDATE public.orders
    SET feedback_prompt_reopened_at = clock_timestamp()
    WHERE id = v_order.id;

    RETURN jsonb_build_object(
      'ok', true,
      'show_prompt', true,
      'feedback_submitted', false
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'show_prompt', false,
    'feedback_submitted', false
  );
END;
$$;

CREATE FUNCTION public.dismiss_feedback_prompt_by_token(p_token uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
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
  IF v_order.payment_status <> 'lunas'
     OR v_order.kitchen_status <> 'selesai' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ORDER_NOT_COMPLETE');
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.feedback AS feedback
    WHERE feedback.order_id = v_order.id
  ) THEN
    RETURN jsonb_build_object('ok', true, 'feedback_submitted', true);
  END IF;

  UPDATE public.orders
  SET feedback_prompt_dismissed_at = coalesce(
    feedback_prompt_dismissed_at,
    clock_timestamp()
  )
  WHERE id = v_order.id;

  RETURN jsonb_build_object('ok', true, 'dismissed', true);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_feedback(uuid, smallint, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_feedback_prompt_by_token(uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dismiss_feedback_prompt_by_token(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_feedback(uuid, smallint, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.get_feedback_prompt_by_token(uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.dismiss_feedback_prompt_by_token(uuid)
  TO service_role;
