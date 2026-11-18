CREATE FUNCTION public.expire_order_if_overdue(p_order_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_updated integer;
BEGIN
  UPDATE public.orders
  SET payment_status = 'kedaluwarsa'
  WHERE id = p_order_id
    AND payment_status = 'menunggu_pembayaran'
    AND expires_at <= clock_timestamp();

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated = 1;
END;
$$;

CREATE FUNCTION public.expire_overdue_orders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_updated integer;
BEGIN
  UPDATE public.orders
  SET payment_status = 'kedaluwarsa'
  WHERE payment_status = 'menunggu_pembayaran'
    AND expires_at <= clock_timestamp();

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.expire_order_if_overdue(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.expire_overdue_orders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_order_if_overdue(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.expire_overdue_orders() TO service_role;

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;

DO $$
DECLARE
  v_job_id bigint;
BEGIN
  FOR v_job_id IN
    SELECT job.jobid
    FROM cron.job AS job
    WHERE job.jobname = 'makankuy-expire-overdue-orders'
  LOOP
    PERFORM cron.unschedule(v_job_id);
  END LOOP;

  PERFORM cron.schedule(
    'makankuy-expire-overdue-orders',
    '* * * * *',
    'SELECT public.expire_overdue_orders();'
  );
END;
$$;
