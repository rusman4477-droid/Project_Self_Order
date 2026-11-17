CREATE FUNCTION public.next_order_number()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_prefix text;
  v_timezone text;
  v_local_date date;
  v_sequence integer;
BEGIN
  SELECT settings.order_prefix, settings.timezone_name
    INTO STRICT v_prefix, v_timezone
    FROM public.cafe_settings AS settings
    WHERE settings.singleton;

  v_local_date := (statement_timestamp() AT TIME ZONE v_timezone)::date;

  INSERT INTO public.order_number_counters (local_order_date, next_number)
  VALUES (v_local_date, 2)
  ON CONFLICT (local_order_date)
  DO UPDATE
    SET next_number = public.order_number_counters.next_number + 1
  RETURNING next_number - 1 INTO v_sequence;

  RETURN v_prefix
    || '-'
    || to_char(v_local_date, 'DDMMYY')
    || '-'
    || CASE
      WHEN v_sequence < 1000 THEN lpad(v_sequence::text, 3, '0')
      ELSE v_sequence::text
    END;
END;
$$;

REVOKE ALL ON FUNCTION public.next_order_number() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.next_order_number() TO service_role;
